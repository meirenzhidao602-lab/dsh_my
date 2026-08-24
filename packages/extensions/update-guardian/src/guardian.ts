/** Git and profile update transaction controller. */

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { satisfies, validRange } from 'semver'
import type { CommandRunnerConfig } from './command.ts'
import { CommandFailure, CommandRunner } from './command.ts'
import type {
  GuardianStatus, ProfilePeerIssue, UpdateAudit, UpdatePlanId, ValidationResult,
} from './wire.ts'

/** Fully resolved controller settings. */
export interface GuardianConfig extends CommandRunnerConfig {
  repository: string
  remote: string
  branch: string
  profileDir?: string
  validationCommands: readonly (readonly string[])[]
  backupBranchPrefix: string
}

interface PnpmListNode {
  name?: string
  version?: string
  path?: string
  dependencies?: Record<string, PnpmListNode>
  devDependencies?: Record<string, PnpmListNode>
  optionalDependencies?: Record<string, PnpmListNode>
}

interface PackageManifest {
  name?: string
  version?: string
  peerDependencies?: Record<string, string>
}

/** Serializes scan, validation, and application against one repository. */
export class UpdateGuardian {
  private readonly runner: CommandRunner
  private operation: { controller: AbortController; done: Promise<unknown> } | undefined
  private statusValue: GuardianStatus = { phase: 'idle', validation: [], restartRequired: false }
  private disposed = false

  constructor(
    ctx: Context,
    private readonly config: GuardianConfig,
  ) {
    this.runner = new CommandRunner(ctx, config)
  }

  /**
   * Read the current transaction state without exposing mutable controller data.
   * @returns the current immutable JSON projection.
   */
  status(): GuardianStatus {
    return structuredClone(this.statusValue)
  }

  /**
   * Run the complete unattended path while preserving every ordinary safety gate.
   * A blocked, failed, or already-current scan returns without validation or mutation.
   * @returns the last state reached by the automatic transaction.
   */
  async updateIfSafe(): Promise<GuardianStatus> {
    let status = await this.scan()
    if (status.phase !== 'review-required') return status
    status = await this.prepare()
    if (status.phase !== 'ready' || status.planId === undefined) return status
    return await this.apply(status.planId)
  }

  /**
   * Fetch and compare the configured upstream without changing the worktree.
   * @returns the fetched comparison.
   */
  scan(): Promise<GuardianStatus> {
    return this.exclusive('scanning', async (signal) => {
      const git = (...args: string[]) => this.runner.run(['git', ...args], this.config.repository, signal)
      await git('fetch', '--no-tags', this.config.remote, this.config.branch)
      const remoteRef = `refs/remotes/${this.config.remote}/${this.config.branch}`
      const localSha = (await git('rev-parse', 'HEAD')).output.trim()
      const upstreamSha = (await git('rev-parse', remoteRef)).output.trim()
      const counts = (await git('rev-list', '--left-right', '--count', `HEAD...${remoteRef}`)).output.trim().split(/\s+/)
      const dirty = (await git('status', '--porcelain=v1', '--untracked-files=all')).output
        .split(/\r?\n/u).filter(Boolean).map(line => line.slice(3))
      const merge = await git('merge-tree', '--write-tree', '--messages', 'HEAD', remoteRef).catch((error: unknown) => {
        if (error instanceof CommandFailure && error.result.exitCode === 1) return error.result
        throw error
      })
      const conflictPaths = [...new Set(merge.output.split(/\r?\n/u).flatMap((line) => {
        const match = /^\d{6} [0-9a-f]+ [123]\t(.+)$/u.exec(line)
        return match?.[1] === undefined ? [] : [match[1]]
      }))]
      const candidateManifest = await this.gitManifest(upstreamSha, signal)
      const profilePeerIssues = candidateManifest.version === undefined
        ? []
        : await this.profileIssues(candidateManifest.version, signal)
      const audit: UpdateAudit = {
        localSha,
        upstreamSha,
        remote: this.config.remote,
        branch: this.config.branch,
        ahead: Number(counts[0] ?? 0),
        behind: Number(counts[1] ?? 0),
        dirtyPaths: dirty,
        conflictPaths,
        profilePeerIssues,
        ...(candidateManifest.version === undefined ? {} : { candidateVersion: candidateManifest.version }),
        scannedAt: new Date().toISOString(),
      }
      const blocked = dirty.length > 0 || conflictPaths.length > 0 || profilePeerIssues.length > 0
      const alreadyIncludesUpstream = audit.behind === 0
      const message = blocked
        ? 'The candidate requires human review before validation.'
        : alreadyIncludesUpstream ? 'The repository already includes the fetched upstream commit.' : undefined
      this.statusValue = {
        phase: blocked ? 'blocked' : alreadyIncludesUpstream ? 'ready' : 'review-required',
        audit,
        validation: [],
        restartRequired: false,
        ...(message === undefined ? {} : { message }),
      }
      return this.status()
    })
  }

  /**
   * Merge the fixed candidate in a detached worktree and run every configured check.
   * @returns the fixed candidate after every configured check succeeds.
   */
  async prepare(): Promise<GuardianStatus> {
    const audit = this.requireAuditableCandidate()
    return await this.exclusive('validating', async (signal) => {
      const temporaryRoot = await mkdtemp(join(tmpdir(), 'dsh-update-guardian-'))
      const worktree = join(temporaryRoot, 'candidate')
      const results: ValidationResult[] = []
      let worktreeAdded = false
      try {
        await this.runner.run(['git', 'worktree', 'add', '--detach', worktree, audit.localSha], this.config.repository, signal)
        worktreeAdded = true
        await this.runner.run(['git', '-c', 'user.name=DSH Update Guardian', '-c', 'user.email=update-guardian@localhost', 'merge', '--no-commit', '--no-ff', audit.upstreamSha], worktree, signal)
        for (const argv of this.config.validationCommands) {
          results.push(await this.runner.run(argv, worktree, signal))
        }
      } catch (error) {
        if (error instanceof CommandFailure) results.push(error.result)
        throw error
      } finally {
        if (worktreeAdded) {
          await this.runner.run(['git', 'worktree', 'remove', '--force', worktree], this.config.repository, AbortSignal.timeout(this.config.timeoutMs)).catch(() => undefined)
        }
        await rm(temporaryRoot, { recursive: true, force: true })
      }
      this.statusValue = {
        phase: 'ready',
        audit,
        planId: randomUUID() as UpdatePlanId,
        validation: results,
        restartRequired: false,
        message: 'The fixed candidate passed every configured validation command.',
      }
      return this.status()
    })
  }

  /**
   * Apply the previously validated commit pair after rechecking every mutable Git fact.
   * @param planId - opaque approval id returned by the latest successful validation.
   * @returns the applied state with the recovery branch and restart requirement.
   */
  apply(planId: UpdatePlanId): Promise<GuardianStatus> {
    const prepared = this.statusValue
    if (prepared.phase !== 'ready' || prepared.planId !== planId || prepared.audit === undefined) {
      return Promise.reject(new Error('update-guardian: approval does not name the current validated plan'))
    }
    const audit = prepared.audit
    return this.exclusive('applying', async (signal) => {
      const git = (...args: string[]) => this.runner.run(['git', ...args], this.config.repository, signal)
      const localSha = (await git('rev-parse', 'HEAD')).output.trim()
      const upstreamSha = (await git('rev-parse', `refs/remotes/${audit.remote}/${audit.branch}`)).output.trim()
      const dirty = (await git('status', '--porcelain=v1', '--untracked-files=all')).output.trim()
      if (localSha !== audit.localSha || upstreamSha !== audit.upstreamSha || dirty.length > 0) {
        throw new Error('update-guardian: repository changed after validation; scan again')
      }
      const backupBranch = `${this.config.backupBranchPrefix}${new Date().toISOString().replace(/[:.]/gu, '-')}`
      await git('branch', backupBranch, audit.localSha)
      try {
        await git('-c', 'user.name=DSH Update Guardian', '-c', 'user.email=update-guardian@localhost', 'merge', '--no-ff', '--no-edit', audit.upstreamSha)
      } catch (error) {
        await git('merge', '--abort').catch(() => undefined)
        throw error
      }
      this.statusValue = {
        phase: 'applied',
        audit,
        validation: prepared.validation,
        backupBranch,
        restartRequired: true,
        message: 'The validated candidate was merged. Restart DSH to load the new build.',
      }
      return this.status()
    })
  }

  /** Abort one live operation and wait for its subprocess tree to settle. */
  async dispose(): Promise<void> {
    this.disposed = true
    const operation = this.operation
    if (operation === undefined) return
    operation.controller.abort(new Error('update-guardian disposed'))
    await operation.done.catch(() => undefined)
  }

  private requireAuditableCandidate(): UpdateAudit {
    const audit = this.statusValue.audit
    if (this.statusValue.phase !== 'review-required' || audit === undefined) {
      throw new Error('update-guardian: scan must produce a conflict-free candidate before validation')
    }
    if (audit.dirtyPaths.length > 0 || audit.conflictPaths.length > 0 || audit.profilePeerIssues.length > 0) {
      throw new Error('update-guardian: blocked candidates require human resolution')
    }
    return audit
  }

  private exclusive(phase: GuardianStatus['phase'], task: (signal: AbortSignal) => Promise<GuardianStatus>): Promise<GuardianStatus> {
    if (this.disposed) return Promise.reject(new Error('update-guardian: controller is disposed'))
    if (this.operation !== undefined) return Promise.reject(new Error('update-guardian: another operation is active'))
    const controller = new AbortController()
    const { message: _message, ...previous } = this.statusValue
    this.statusValue = { ...previous, phase }
    const done = task(controller.signal).catch((error: unknown) => {
      this.statusValue = {
        ...this.statusValue,
        phase: 'failed',
        message: error instanceof Error ? error.message : String(error),
      }
      throw error
    }).finally(() => {
      if (this.operation?.done === done) this.operation = undefined
    })
    this.operation = { controller, done }
    return done
  }

  private async gitManifest(sha: string, signal: AbortSignal): Promise<PackageManifest> {
    const result = await this.runner.run(['git', 'show', `${sha}:package.json`], this.config.repository, signal)
    return JSON.parse(result.output) as PackageManifest
  }

  private async profileIssues(candidateVersion: string, signal: AbortSignal): Promise<ProfilePeerIssue[]> {
    if (this.config.profileDir === undefined) return []
    const listed = await this.runner.run(['pnpm', 'list', '--json', '--depth', 'Infinity'], this.config.profileDir, signal)
    const roots = JSON.parse(listed.output) as PnpmListNode[]
    const paths = new Set<string>()
    const visit = (node: PnpmListNode): void => {
      if (node.path !== undefined) paths.add(node.path)
      for (const table of [node.dependencies, node.devDependencies, node.optionalDependencies]) {
        for (const child of Object.values(table ?? {})) visit(child)
      }
    }
    for (const root of roots) visit(root)
    const issues: ProfilePeerIssue[] = []
    for (const path of paths) {
      let manifest: PackageManifest
      try {
        manifest = JSON.parse(await readFile(join(path, 'package.json'), 'utf8')) as PackageManifest
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
        throw error
      }
      if (manifest.name === undefined || manifest.version === undefined) continue
      for (const [peerName, peerRange] of Object.entries(manifest.peerDependencies ?? {})) {
        if (!peerName.startsWith('@deepseek-ai/dsh-') || validRange(peerRange) === null) continue
        if (satisfies(candidateVersion, peerRange, { includePrerelease: true })) continue
        issues.push({
          packageName: manifest.name,
          packageVersion: manifest.version,
          peerName,
          peerRange,
          candidateVersion,
        })
      }
    }
    return issues.sort((a, b) => a.packageName.localeCompare(b.packageName) || a.peerName.localeCompare(b.peerName))
  }
}
