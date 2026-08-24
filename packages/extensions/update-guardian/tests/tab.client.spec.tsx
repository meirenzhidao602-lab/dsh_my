// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UpdateGuardianTab } from '../src/client/UpdateGuardianTab.tsx'
import type { UpdateGuardianTabInjected, UpdateGuardianTabProps } from '../src/client/UpdateGuardianTab.tsx'
import { en, type UpdateGuardianLocaleKey } from '../src/client/locales.ts'
import type { GuardianStatus, UpdatePlanId } from '../src/wire.ts'

afterEach(cleanup)

const t = ((key: UpdateGuardianLocaleKey): string => en[key]) as UpdateGuardianTabProps['t']
const ID = 'plan-1' as UpdatePlanId
const AUDIT = {
  localSha: '1111111',
  upstreamSha: '2222222',
  remote: 'origin',
  branch: 'master',
  ahead: 3,
  behind: 8,
  dirtyPaths: [],
  conflictPaths: [],
  profilePeerIssues: [],
  candidateVersion: '0.1.1-rc.2',
  scannedAt: '2026-08-22T00:00:00.000Z',
} as const

function status(phase: GuardianStatus['phase'], rest: Partial<GuardianStatus> = {}): GuardianStatus {
  return { phase, validation: [], restartRequired: false, ...rest }
}

function props(overrides: Partial<UpdateGuardianTabInjected> = {}): UpdateGuardianTabProps {
  return {
    t,
    load: vi.fn(async () => status('idle')),
    scan: vi.fn(async () => status('review-required', { audit: AUDIT })),
    prepare: vi.fn(async () => status('ready', { audit: AUDIT, planId: ID })),
    apply: vi.fn(async () => status('applied', { audit: AUDIT, restartRequired: true, backupBranch: 'guardian/backup-now' })),
    confirm: vi.fn(() => true),
    ...overrides,
  } as UpdateGuardianTabProps
}

describe('UpdateGuardianTab', () => {
  it('keeps validation and merge gated by the returned phase', async () => {
    const value = props()
    render(<UpdateGuardianTab {...value} />)
    await act(async () => {})

    expect(screen.queryByRole('button', { name: en.prepare })).toBeNull()
    expect(screen.queryByRole('button', { name: en.apply })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en.scan }))
    await act(async () => {})
    expect(screen.getByText('2222222')).toBeTruthy()
    expect(screen.getByRole('button', { name: en.prepare })).toHaveProperty('disabled', false)

    fireEvent.click(screen.getByRole('button', { name: en.prepare }))
    await act(async () => {})
    expect(screen.getByRole('button', { name: en.apply })).toHaveProperty('disabled', false)

    fireEvent.click(screen.getByRole('button', { name: en.apply }))
    await act(async () => {})
    expect(value.confirm).toHaveBeenCalledWith(en.confirm)
    expect(value.apply).toHaveBeenCalledWith(ID)
    expect(screen.getByText(en.restart)).toBeTruthy()
    expect(screen.getByText('guardian/backup-now')).toBeTruthy()
  })

  it('leads with a plain blocked verdict and keeps technical evidence collapsed', async () => {
    const blocked = status('blocked', {
      audit: {
        ...AUDIT,
        dirtyPaths: ['local.ts'],
        conflictPaths: ['conflict.ts'],
        profilePeerIssues: [{
          packageName: '@vendor/plugin',
          packageVersion: '1.0.0',
          peerName: '@deepseek-ai/dsh-agent',
          peerRange: '^0.1.0',
          candidateVersion: '0.2.0',
        }],
      },
    })
    render(<UpdateGuardianTab {...props({ load: async () => blocked })} />)
    expect(await screen.findByText(en.blocked)).toBeTruthy()
    expect(screen.getByText(en.blockedNext)).toBeTruthy()
    expect(screen.getByText('Found 1 local changes, 1 overlapping changes, and 1 plugin compatibility issues.')).toBeTruthy()
    const details = screen.getByText(en.technical).closest('details')
    expect(details).not.toBeNull()
    expect(details?.hasAttribute('open')).toBe(false)
    expect(screen.getByText('local.ts')).toBeTruthy()
    expect(screen.getByText('conflict.ts')).toBeTruthy()
    expect(screen.getByText(/@vendor\/plugin@1\.0\.0/u)).toBeTruthy()
    expect(screen.queryByRole('button', { name: en.prepare })).toBeNull()
  })
})
