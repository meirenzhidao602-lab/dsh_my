import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { SubprocessHandle, SubprocessSpawnSpec } from '@deepseek-ai/dsh-subprocess'
import { UpdateGuardian, type GuardianConfig } from '../src/guardian.ts'
import type { UpdatePlanId } from '../src/wire.ts'

interface ScriptRow {
  argv: readonly string[]
  output?: string
  exitCode?: number
}

function scriptedContext(rows: ScriptRow[]): { ctx: Context; seen: SubprocessSpawnSpec[] } {
  const seen: SubprocessSpawnSpec[] = []
  const subprocess = {
    resolveExecutable: async (command: string) => command,
    spawn: (spec: SubprocessSpawnSpec): SubprocessHandle => {
      seen.push(spec)
      const row = rows.shift()
      expect(spec.argv).toEqual(row?.argv)
      const output = row?.output ?? ''
      return {
        pid: 1,
        stdin: undefined,
        stdout: undefined,
        stderr: undefined,
        collected: {
          stdout: { readFrom: () => ({ text: output, nextOffset: output.length, lossy: false }) },
          stderr: { readFrom: () => ({ text: '', nextOffset: 0, lossy: false }) },
        },
        done: Promise.resolve({ exitCode: row?.exitCode ?? 0, signal: null }),
        terminate() {},
        waitForExit: async () => true,
      }
    },
  }
  return { ctx: { subprocess } as unknown as Context, seen }
}

function config(): GuardianConfig {
  return {
    repository: 'C:\\repo',
    remote: 'origin',
    branch: 'master',
    validationCommands: [['pnpm', 'run', 'build']],
    backupBranchPrefix: 'guardian/backup-',
    maxOutputBytes: 4096,
    graceMs: 100,
    timeoutMs: 10_000,
  }
}

const LOCAL = '1111111111111111111111111111111111111111'
const UPSTREAM = '2222222222222222222222222222222222222222'

function cleanScanRows(mergeOutput = 'tree\n'): ScriptRow[] {
  return [
    { argv: ['git', 'fetch', '--no-tags', 'origin', 'master'] },
    { argv: ['git', 'rev-parse', 'HEAD'], output: `${LOCAL}\n` },
    { argv: ['git', 'rev-parse', 'refs/remotes/origin/master'], output: `${UPSTREAM}\n` },
    { argv: ['git', 'rev-list', '--left-right', '--count', 'HEAD...refs/remotes/origin/master'], output: '3\t8\n' },
    { argv: ['git', 'status', '--porcelain=v1', '--untracked-files=all'] },
    { argv: ['git', 'merge-tree', '--write-tree', '--messages', 'HEAD', 'refs/remotes/origin/master'], output: mergeOutput },
    { argv: ['git', 'show', `${UPSTREAM}:package.json`], output: '{"version":"0.1.1-rc.2"}' },
  ]
}

describe('UpdateGuardian', () => {
  it('reports merge-tree conflict paths and refuses validation', async () => {
    const conflict = 'tree\n100644 abcdef 1\tpackages/a.ts\n100644 bcdefa 2\tpackages/a.ts\n100644 cdefab 3\tpackages/a.ts\nCONFLICT (content): Merge conflict in packages/a.ts\n'
    const rows = cleanScanRows(conflict)
    rows[5] = { ...rows[5]!, exitCode: 1 }
    const { ctx } = scriptedContext(rows)
    const guardian = new UpdateGuardian(ctx, config())

    const status = await guardian.scan()

    expect(status.phase).toBe('blocked')
    expect(status.audit?.conflictPaths).toEqual(['packages/a.ts'])
    await expect(guardian.prepare()).rejects.toThrow('conflict-free candidate')
  })

  it('validates a fixed pair, rechecks it, creates recovery, and merges the SHA', async () => {
    const rows = [
      ...cleanScanRows(),
      { argv: ['git', 'worktree', 'add', '--detach', expect.any(String) as unknown as string, LOCAL] },
      { argv: ['git', '-c', 'user.name=DSH Update Guardian', '-c', 'user.email=update-guardian@localhost', 'merge', '--no-commit', '--no-ff', UPSTREAM] },
      { argv: ['pnpm', 'run', 'build'], output: 'built\n' },
      { argv: ['git', 'worktree', 'remove', '--force', expect.any(String) as unknown as string] },
      { argv: ['git', 'rev-parse', 'HEAD'], output: `${LOCAL}\n` },
      { argv: ['git', 'rev-parse', 'refs/remotes/origin/master'], output: `${UPSTREAM}\n` },
      { argv: ['git', 'status', '--porcelain=v1', '--untracked-files=all'] },
      { argv: ['git', 'branch', expect.stringMatching(/^guardian\/backup-/u) as unknown as string, LOCAL] },
      { argv: ['git', '-c', 'user.name=DSH Update Guardian', '-c', 'user.email=update-guardian@localhost', 'merge', '--no-ff', '--no-edit', UPSTREAM] },
    ]
    const { ctx, seen } = scriptedContext(rows)
    const guardian = new UpdateGuardian(ctx, config())

    expect((await guardian.scan()).phase).toBe('review-required')
    const prepared = await guardian.prepare()
    expect(prepared.phase).toBe('ready')
    expect(prepared.validation[0]?.output).toContain('built')
    const applied = await guardian.apply(prepared.planId as UpdatePlanId)

    expect(applied.phase).toBe('applied')
    expect(applied.restartRequired).toBe(true)
    expect(applied.backupBranch).toMatch(/^guardian\/backup-/u)
    expect(seen.at(-1)?.argv.at(-1)).toBe(UPSTREAM)
    expect(rows).toHaveLength(0)
  })

  it('automatically applies only the same conflict-free transaction the manual path accepts', async () => {
    const rows = [
      ...cleanScanRows(),
      { argv: ['git', 'worktree', 'add', '--detach', expect.any(String) as unknown as string, LOCAL] },
      { argv: ['git', '-c', 'user.name=DSH Update Guardian', '-c', 'user.email=update-guardian@localhost', 'merge', '--no-commit', '--no-ff', UPSTREAM] },
      { argv: ['pnpm', 'run', 'build'], output: 'built\n' },
      { argv: ['git', 'worktree', 'remove', '--force', expect.any(String) as unknown as string] },
      { argv: ['git', 'rev-parse', 'HEAD'], output: `${LOCAL}\n` },
      { argv: ['git', 'rev-parse', 'refs/remotes/origin/master'], output: `${UPSTREAM}\n` },
      { argv: ['git', 'status', '--porcelain=v1', '--untracked-files=all'] },
      { argv: ['git', 'branch', expect.stringMatching(/^guardian\/backup-/u) as unknown as string, LOCAL] },
      { argv: ['git', '-c', 'user.name=DSH Update Guardian', '-c', 'user.email=update-guardian@localhost', 'merge', '--no-ff', '--no-edit', UPSTREAM] },
    ]
    const { ctx } = scriptedContext(rows)
    const guardian = new UpdateGuardian(ctx, config())

    const status = await guardian.updateIfSafe()

    expect(status.phase).toBe('applied')
    expect(status.restartRequired).toBe(true)
    expect(status.validation[0]?.output).toContain('built')
    expect(rows).toHaveLength(0)
  })

  it('stops automatic updates at the ordinary blocked verdict', async () => {
    const rows = cleanScanRows()
    rows[4] = { ...rows[4]!, output: ' M packages/local.ts\n' }
    const { ctx } = scriptedContext(rows)
    const guardian = new UpdateGuardian(ctx, config())

    const status = await guardian.updateIfSafe()

    expect(status.phase).toBe('blocked')
    expect(status.audit?.dirtyPaths).toEqual(['packages/local.ts'])
    expect(rows).toHaveLength(0)
  })

  it('does not reapply an upstream commit already contained by local work', async () => {
    const rows = cleanScanRows()
    rows[3] = { ...rows[3]!, output: '3\t0\n' }
    const { ctx } = scriptedContext(rows)
    const guardian = new UpdateGuardian(ctx, config())

    const status = await guardian.updateIfSafe()

    expect(status.phase).toBe('ready')
    expect(status.message).toContain('already includes')
    expect(rows).toHaveLength(0)
  })

  it('rejects approval after repository movement', async () => {
    const rows = [
      ...cleanScanRows(),
      { argv: ['git', 'worktree', 'add', '--detach', expect.any(String) as unknown as string, LOCAL] },
      { argv: ['git', '-c', 'user.name=DSH Update Guardian', '-c', 'user.email=update-guardian@localhost', 'merge', '--no-commit', '--no-ff', UPSTREAM] },
      { argv: ['pnpm', 'run', 'build'] },
      { argv: ['git', 'worktree', 'remove', '--force', expect.any(String) as unknown as string] },
      { argv: ['git', 'rev-parse', 'HEAD'], output: '3333333333333333333333333333333333333333\n' },
      { argv: ['git', 'rev-parse', 'refs/remotes/origin/master'], output: `${UPSTREAM}\n` },
      { argv: ['git', 'status', '--porcelain=v1', '--untracked-files=all'] },
    ]
    const { ctx } = scriptedContext(rows)
    const guardian = new UpdateGuardian(ctx, config())
    await guardian.scan()
    const prepared = await guardian.prepare()

    await expect(guardian.apply(prepared.planId as UpdatePlanId)).rejects.toThrow('repository changed after validation')
    expect(guardian.status().phase).toBe('failed')
  })
})
