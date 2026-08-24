// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-runtime/client'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots'
import { usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import { apply, inject, NS } from '../src/client/index.ts'
import { UpdateGuardianTab, type UpdateGuardianTabInjected } from '../src/client/UpdateGuardianTab.tsx'

usePinnedBrowserLanguages('zh-CN')
afterEach(() => { vi.unstubAllGlobals() })

async function bench() {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  const locale = new LocaleRuntime(ctx)
  ctx.provide('locale', locale)
  const slots = ctx.get('slots') as SlotRegistry
  slots.register({
    name: 'root',
    children: { 'settings.plugins.tab': { kind: 'list', scope: 'root' } },
  } as never, () => null)
  return { ctx, slots, locale }
}

describe('update guardian browser plugin', () => {
  it('registers a localized lazy tab and binds same-origin routes', async () => {
    expect(inject).toEqual(['slots', 'locale'])
    const b = await bench()
    await b.ctx.plugin({ inject: [...inject], apply }).await()

    const entry = b.slots.entries('settings.plugins.tab')[0]!
    expect(entry.component).toBe(UpdateGuardianTab)
    expect(entry.options).toMatchObject({ id: 'update-guardian', order: 20 })
    expect(entry.locale).toBe(NS)
    expect(resolveSlotLabel(entry.options.label)).toBe('更新审核')

    const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({
      phase: 'idle', validation: [], restartRequired: false,
    }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetch)
    const injected = (entry.inject as unknown as () => UpdateGuardianTabInjected)()
    await injected.load()
    await injected.scan()

    expect(fetch.mock.calls[0]?.[0]).toBe('/update-guardian/status')
    expect(fetch.mock.calls[0]?.[1]).toBeUndefined()
    expect(fetch.mock.calls[1]?.[0]).toBe('/update-guardian/scan')
    expect(fetch.mock.calls[1]?.[1]).toMatchObject({ method: 'POST' })

    b.locale.setLocale('en')
    expect(resolveSlotLabel(entry.options.label)).toBe('Update audit')
    await b.ctx.fiber.dispose()
    expect(b.slots.entries('settings.plugins.tab')).toHaveLength(0)
  })
})
