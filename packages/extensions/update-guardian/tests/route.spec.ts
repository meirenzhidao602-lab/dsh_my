import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver'
import { apply } from '../src/index.ts'
import { UpdateGuardian } from '../src/guardian.ts'

function mountedRoute(): WebRoute {
  let route: WebRoute | undefined
  const ctx = {
    webServer: {
      register: (value: WebRoute) => { route = value; return () => {} },
    },
    effect: (setup: () => unknown) => { setup() },
  } as unknown as Context
  apply(ctx, {
    repository: 'C:\\repo',
    remote: 'origin',
    branch: 'master',
    validationCommands: [['pnpm', 'run', 'build']],
    backupBranchPrefix: 'guardian/backup-',
    maxOutputBytes: 4096,
    graceMs: 100,
    timeoutMs: 10_000,
    requestMaxBytes: 1024,
  })
  return route as WebRoute
}

function request(overrides: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    method: 'GET',
    url: '/update-guardian/status',
    headers: { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080' },
    socket: { remoteAddress: '127.0.0.1' },
    ...overrides,
  } as unknown as IncomingMessage
}

function response(): { value: ServerResponse; status: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> } {
  const status = vi.fn()
  const end = vi.fn()
  return {
    status,
    end,
    value: { writeHead: status, end } as unknown as ServerResponse,
  }
}

describe('update guardian route fence', () => {
  it('serves status to a same-origin loopback request', async () => {
    const route = mountedRoute()
    const res = response()

    await route.handler(request(), res.value)

    expect(res.status).toHaveBeenCalledWith(200, expect.objectContaining({ 'cache-control': 'no-store' }))
    expect(JSON.parse(res.end.mock.calls[0]?.[0] as string)).toMatchObject({ phase: 'idle' })
  })

  it('rejects cross-origin and non-loopback callers before dispatch', async () => {
    const route = mountedRoute()
    const crossOrigin = response()
    await route.handler(request({ headers: { host: '127.0.0.1:3080', origin: 'https://attacker.test' } }), crossOrigin.value)
    expect(crossOrigin.status).toHaveBeenCalledWith(403, expect.any(Object))

    const lan = response()
    await route.handler(request({ socket: { remoteAddress: '192.168.1.5' } as IncomingMessage['socket'] }), lan.value)
    expect(lan.status).toHaveBeenCalledWith(403, expect.any(Object))
  })

  it('owns the configured automatic schedule for exactly its effect lifetime', async () => {
    vi.useFakeTimers()
    const automatic = vi.spyOn(UpdateGuardian.prototype, 'updateIfSafe').mockResolvedValue({
      phase: 'ready',
      validation: [],
      restartRequired: false,
    })
    const dispose = vi.spyOn(UpdateGuardian.prototype, 'dispose').mockResolvedValue()
    let cleanup: (() => Promise<void>) | undefined
    const ctx = {
      webServer: { register: () => () => {} },
      effect: (setup: () => unknown) => { cleanup = setup() as () => Promise<void> },
    } as unknown as Context

    try {
      apply(ctx, {
        repository: 'C:\\repo',
        remote: 'origin',
        branch: 'master',
        validationCommands: [['pnpm', 'run', 'build']],
        backupBranchPrefix: 'guardian/backup-',
        maxOutputBytes: 4096,
        graceMs: 100,
        timeoutMs: 10_000,
        requestMaxBytes: 1024,
        automatic: true,
        automaticStartupDelayMs: 5,
        automaticIntervalMs: 20,
      })
      await vi.advanceTimersByTimeAsync(25)
      expect(automatic).toHaveBeenCalledTimes(2)

      await cleanup?.()
      await vi.advanceTimersByTimeAsync(100)
      expect(automatic).toHaveBeenCalledTimes(2)
      expect(dispose).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
      vi.restoreAllMocks()
    }
  })
})
