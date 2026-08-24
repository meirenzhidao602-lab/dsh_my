/**
 * Update guardian, Host half: loopback-only audit routes over a single Git
 * update transaction. The browser half lives in `src/client/`.
 * @module @deepseek-ai/dsh-update-guardian
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-subprocess'
import { UpdateGuardian, type GuardianConfig } from './guardian.ts'
import type { UpdatePlanId } from './wire.ts'

/** Cordis plugin name. */
export const name = 'update-guardian'

/** Host services required for HTTP registration and managed process trees. */
export const inject = ['webServer', 'subprocess']

/** User-configurable update policy. */
export interface Config {
  /** Git repository to audit; defaults explicitly to the launch working directory. */
  repository?: string
  /** Remote name fetched by each scan. */
  remote?: string
  /** Remote branch compared with HEAD. */
  branch?: string
  /** Installed DSH profile whose packages are checked against the candidate version. */
  profileDir?: string
  /** Literal argv commands run in order inside the isolated candidate worktree. */
  validationCommands?: string[][]
  /** Prefix for the recovery branch created immediately before a merge. */
  backupBranchPrefix?: string
  /** Per-command stdout and stderr retention cap. */
  maxOutputBytes?: number
  /** Grace period for subprocess-tree termination. */
  graceMs?: number
  /** Maximum duration of one subprocess command. */
  timeoutMs?: number
  /** Maximum JSON request body size. */
  requestMaxBytes?: number
  /** Run scan, isolated validation, and exact-SHA application without button clicks when every gate passes. */
  automatic?: boolean
  /** Delay before the first automatic transaction after Host startup. */
  automaticStartupDelayMs?: number
  /** Interval between later automatic transactions. */
  automaticIntervalMs?: number
}

/** Schemastery config validator. */
export const Config: z<Config> = z.object({
  repository: z.string(),
  remote: z.string().default('origin'),
  branch: z.string().default('master'),
  profileDir: z.string(),
  validationCommands: z.array(z.array(z.string()).min(1)).min(1).default([
    ['pnpm', 'install', '--frozen-lockfile'],
    ['pnpm', 'run', 'build'],
  ]),
  backupBranchPrefix: z.string().default('update-guardian/backup-'),
  maxOutputBytes: z.natural().min(1024).default(8 * 1024 * 1024),
  graceMs: z.natural().min(1).default(5_000),
  timeoutMs: z.natural().min(1).default(30 * 60_000),
  requestMaxBytes: z.natural().min(2).default(16 * 1024),
  automatic: z.boolean().default(false),
  automaticStartupDelayMs: z.natural().min(1).default(30_000),
  automaticIntervalMs: z.natural().min(60_000).default(6 * 60 * 60_000),
})

interface ApplyBody {
  planId: UpdatePlanId
}

function resolveConfig(config: Config): GuardianConfig & {
  requestMaxBytes: number
  automatic: boolean
  automaticStartupDelayMs: number
  automaticIntervalMs: number
} {
  return {
    repository: config.repository ?? process.cwd(),
    remote: config.remote as string,
    branch: config.branch as string,
    ...(config.profileDir === undefined ? {} : { profileDir: config.profileDir }),
    validationCommands: config.validationCommands as string[][],
    backupBranchPrefix: config.backupBranchPrefix as string,
    maxOutputBytes: config.maxOutputBytes as number,
    graceMs: config.graceMs as number,
    timeoutMs: config.timeoutMs as number,
    requestMaxBytes: config.requestMaxBytes as number,
    automatic: config.automatic ?? false,
    automaticStartupDelayMs: config.automaticStartupDelayMs ?? 30_000,
    automaticIntervalMs: config.automaticIntervalMs ?? 6 * 60 * 60_000,
  }
}

function writeJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify(value))
}

function isLoopback(request: IncomingMessage): boolean {
  const address = request.socket.remoteAddress
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

function isSameOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin
  if (origin === undefined) return request.headers['sec-fetch-site'] !== 'cross-site'
  const host = request.headers.host
  if (host === undefined) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

async function readJson(request: IncomingMessage, maxBytes: number): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk as Uint8Array)
    size += buffer.byteLength
    if (size > maxBytes) throw new Error('request body exceeds configured limit')
    chunks.push(buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return text.length === 0 ? {} : JSON.parse(text) as unknown
}

function applyBody(value: unknown): ApplyBody {
  if (typeof value !== 'object' || value === null || typeof (value as { planId?: unknown }).planId !== 'string') {
    throw new Error('apply request requires a planId string')
  }
  return value as ApplyBody
}

/**
 * Mount the loopback HTTP controller.
 * @param ctx - Host context carrying webServer and subprocess.
 * @param config - validated plugin config.
 */
export function apply(ctx: Context, config: Config): void {
  const resolved = resolveConfig(config)
  const guardian = new UpdateGuardian(ctx, resolved)

  ctx.effect(() => {
    let disposed = false
    let automaticRun: Promise<unknown> | undefined
    const runAutomatic = (): void => {
      if (disposed || automaticRun !== undefined) return
      automaticRun = guardian.updateIfSafe().catch(() => undefined).finally(() => {
        automaticRun = undefined
      })
    }
    const startupTimer = resolved.automatic
      ? setTimeout(runAutomatic, resolved.automaticStartupDelayMs)
      : undefined
    const intervalTimer = resolved.automatic
      ? setInterval(runAutomatic, resolved.automaticIntervalMs)
      : undefined
    const unregister = ctx.webServer.register({
      kind: 'prefix',
      path: '/update-guardian',
      handler: async (request, response) => {
        if (!isLoopback(request) || !isSameOrigin(request)) {
          writeJson(response, 403, { error: 'update guardian is available only to a same-origin loopback client' })
          return
        }
        const pathname = new URL(request.url ?? '/', 'http://localhost').pathname
        if (request.method === 'GET' && pathname === '/update-guardian/status') {
          writeJson(response, 200, guardian.status())
          return
        }
        if (request.method !== 'POST') {
          writeJson(response, 405, { error: 'method not allowed' })
          return
        }
        if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
          writeJson(response, 415, { error: 'content-type must be application/json' })
          return
        }
        try {
          const body = await readJson(request, resolved.requestMaxBytes)
          const status = pathname === '/update-guardian/scan'
            ? await guardian.scan()
            : pathname === '/update-guardian/prepare'
              ? await guardian.prepare()
              : pathname === '/update-guardian/apply'
                ? await guardian.apply(applyBody(body).planId)
                : undefined
          if (status === undefined) {
            writeJson(response, 404, { error: 'route not found' })
            return
          }
          writeJson(response, 200, status)
        } catch (error) {
          writeJson(response, 409, { error: error instanceof Error ? error.message : String(error), status: guardian.status() })
        }
      },
    })
    return async () => {
      disposed = true
      if (startupTimer !== undefined) clearTimeout(startupTimer)
      if (intervalTimer !== undefined) clearInterval(intervalTimer)
      unregister()
      await guardian.dispose()
      await automaticRun?.catch(() => undefined)
    }
  }, 'update-guardian: loopback controller')
}

export type {
  GuardianPhase, GuardianStatus, ProfilePeerIssue, UpdateAudit, UpdatePlanId, ValidationResult,
} from './wire.ts'
