/** Register the update guardian as one Plugins settings tab. */

import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { GuardianStatus, UpdatePlanId } from '../wire.ts'
import { UpdateGuardianTab, type UpdateGuardianTabInjected } from './UpdateGuardianTab.tsx'
import { en, zh, type UpdateGuardianLocaleKey } from './locales.ts'

export type { UpdateGuardianTabInjected, UpdateGuardianTabProps } from './UpdateGuardianTab.tsx'
export type { UpdateGuardianLocaleKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Update guardian settings copy. */
    'settings.updateGuardian': UpdateGuardianLocaleKey
  }
}

/** Dictionary namespace owned by this plugin. */
export const NS = 'settings.updateGuardian'

/** Browser services required by the Settings registration. */
export const inject = ['slots', 'locale']

async function request(path: string, body?: unknown): Promise<GuardianStatus> {
  const response = await fetch(`/update-guardian/${path}`, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const value = await response.json() as GuardianStatus | { error: string }
  if (!response.ok) throw new Error('error' in value ? value.error : `update guardian request failed (${response.status})`)
  return value as GuardianStatus
}

/** Contribute the lazy update audit tab. */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'update-guardian: dictionaries')
  const t = ctx.locale.bind(NS)
  const injected = (): UpdateGuardianTabInjected => ({
    load: () => request('status'),
    scan: () => request('scan', {}),
    prepare: () => request('prepare', {}),
    apply: (planId: UpdatePlanId) => request('apply', { planId }),
    confirm: message => window.confirm(message),
  })
  ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
    name: 'settings.plugins.tab',
    id: 'update-guardian',
    order: 20,
    label: () => t('tab'),
    locale: NS,
    inject: injected,
  }, UpdateGuardianTab))
}
