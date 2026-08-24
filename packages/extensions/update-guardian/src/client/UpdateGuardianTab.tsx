/** Human-gated source update view. */

import { useEffect, useState } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { GuardianStatus, UpdatePlanId } from '../wire.ts'
import type { UpdateGuardianLocaleKey } from './locales.ts'
import css from './UpdateGuardianTab.module.css'

/** Browser operations supplied by the plugin registration. */
export interface UpdateGuardianTabInjected {
  load: () => Promise<GuardianStatus>
  scan: () => Promise<GuardianStatus>
  prepare: () => Promise<GuardianStatus>
  apply: (planId: UpdatePlanId) => Promise<GuardianStatus>
  confirm: (message: string) => boolean
}

/** Props supplied by the slot renderer and the registration. */
export type UpdateGuardianTabProps =
  PropsRuntime<'settings.plugins.tab'>
  & PropsLocale<'settings.updateGuardian'>
  & InjectFace<UpdateGuardianTabInjected>

const PHASE_KEYS = {
  idle: 'idle',
  scanning: 'scanning',
  blocked: 'blocked',
  'review-required': 'reviewRequired',
  validating: 'validating',
  ready: 'ready',
  applying: 'applying',
  applied: 'applied',
  failed: 'failed',
} as const satisfies Record<GuardianStatus['phase'], UpdateGuardianLocaleKey>

const NEXT_KEYS = {
  idle: 'idleNext',
  scanning: 'scanningNext',
  blocked: 'blockedNext',
  'review-required': 'reviewRequiredNext',
  validating: 'validatingNext',
  ready: 'readyNext',
  applying: 'applyingNext',
  applied: 'appliedNext',
  failed: 'failedNext',
} as const satisfies Record<GuardianStatus['phase'], UpdateGuardianLocaleKey>

/** Render the current audit and the next permitted action. */
export function UpdateGuardianTab({ t, load, scan, prepare, apply, confirm }: UpdateGuardianTabProps) {
  const [status, setStatus] = useState<GuardianStatus>({ phase: 'idle', validation: [], restartRequired: false })
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string>()

  const invoke = async (operation: () => Promise<GuardianStatus>): Promise<void> => {
    setRunning(true)
    setError(undefined)
    try {
      setStatus(await operation())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('error'))
      await load().then(setStatus).catch(() => undefined)
    } finally {
      setRunning(false)
    }
  }

  useEffect(() => {
    let live = true
    setRunning(true)
    void load().then((value) => {
      if (live) setStatus(value)
    }).catch((cause: unknown) => {
      if (live) setError(cause instanceof Error ? cause.message : t('error'))
    }).finally(() => {
      if (live) setRunning(false)
    })
    return () => { live = false }
  }, [])

  const audit = status.audit
  const blockingCount = (audit?.dirtyPaths.length ?? 0)
    + (audit?.conflictPaths.length ?? 0)
    + (audit?.profilePeerIssues.length ?? 0)
  const auditSummary = audit === undefined
    ? undefined
    : t('auditSummary')
      .replace('{dirty}', String(audit.dirtyPaths.length))
      .replace('{conflicts}', String(audit.conflictPaths.length))
      .replace('{peers}', String(audit.profilePeerIssues.length))

  return (
    <section className={css.root}>
      <header className={css.header}>
        <h2 className={css.title}>{t('title')}</h2>
        <p className={css.intro}>{t('intro')}</p>
      </header>

      <div className={css.status} data-phase={status.phase} role="status" aria-live="polite">
        <strong className={css.verdict}>{running ? t('busy') : t(PHASE_KEYS[status.phase])}</strong>
        <p className={css.next}>{running ? t('busyNext') : t(NEXT_KEYS[status.phase])}</p>
        {auditSummary === undefined ? null : <p className={css.summary}>{auditSummary}</p>}
      </div>

      <p className={css.safety}>{t('safety')}</p>

      {audit === undefined && status.validation.length === 0 && status.message === undefined ? null : (
        <details className={css.technical}>
          <summary>{t('technical')}</summary>
          <div className={css.technicalBody}>
            {status.message === undefined ? null : <p className={css.muted}>{status.message}</p>}
            {audit === undefined ? null : (
              <>
                <dl className={css.facts}>
                  <dt>{t('local')}</dt><dd>{audit.localSha}</dd>
                  <dt>{t('upstream')}</dt><dd>{audit.upstreamSha}</dd>
                  <dt>{t('version')}</dt><dd>{audit.candidateVersion ?? '—'}</dd>
                  <dt>{t('divergence')}</dt>
                  <dd>{t('divergenceValue').replace('{ahead}', String(audit.ahead)).replace('{behind}', String(audit.behind))}</dd>
                  {status.backupBranch === undefined ? null : <><dt>{t('backup')}</dt><dd>{status.backupBranch}</dd></>}
                </dl>

                {blockingCount === 0 ? <p>{t('clean')}</p> : null}
                {audit.dirtyPaths.length === 0 ? null : (
                  <div className={css.group}><h3>{t('dirty')}</h3><ul className={css.list}>{audit.dirtyPaths.map(path => <li key={path}>{path}</li>)}</ul></div>
                )}
                {audit.conflictPaths.length === 0 ? null : (
                  <div className={css.group}><h3>{t('conflicts')}</h3><ul className={css.list}>{audit.conflictPaths.map(path => <li key={path}>{path}</li>)}</ul></div>
                )}
                {audit.profilePeerIssues.length === 0 ? null : (
                  <div className={css.group}>
                    <h3>{t('peers')}</h3>
                    <ul className={css.list}>{audit.profilePeerIssues.map(issue => (
                      <li key={`${issue.packageName}:${issue.peerName}`}>
                        {issue.packageName}@{issue.packageVersion}: {issue.peerName} {issue.peerRange} ≠ {issue.candidateVersion}
                      </li>
                    ))}</ul>
                  </div>
                )}
              </>
            )}

            {status.validation.length === 0 ? null : (
              <div className={css.group}>
                <h3>{t('validation')}</h3>
                {status.validation.map((result, index) => (
                  <details className={css.command} key={`${result.argv.join(' ')}:${index}`}>
                    <summary>{result.argv.join(' ')} — {String(result.exitCode ?? result.signal)}</summary>
                    <pre>{result.output}</pre>
                  </details>
                ))}
              </div>
            )}
          </div>
        </details>
      )}

      {status.restartRequired ? <p>{t('restart')}</p> : null}
      {error === undefined ? null : <p className={css.error} role="alert">{error}</p>}

      <div className={css.actions}>
        <button className={css.button} type="button" disabled={running} onClick={() => { void invoke(load) }}>{t('load')}</button>
        {status.phase === 'idle' || status.phase === 'blocked' || status.phase === 'failed' ? (
          <button className={`${css.button} ${css.primary}`} type="button" disabled={running} onClick={() => { void invoke(scan) }}>{t('scan')}</button>
        ) : null}
        {status.phase === 'review-required' || status.phase === 'validating' ? (
          <button className={`${css.button} ${css.primary}`} type="button" disabled={running} onClick={() => { void invoke(prepare) }}>{t('prepare')}</button>
        ) : null}
        {status.phase === 'ready' || status.phase === 'applying' ? (
          <button
            className={`${css.button} ${css.primary}`}
            type="button"
            disabled={running || status.planId === undefined || status.audit?.localSha === status.audit?.upstreamSha}
            onClick={() => {
              if (status.planId !== undefined && confirm(t('confirm'))) void invoke(() => apply(status.planId as UpdatePlanId))
            }}
          >{t('apply')}</button>
        ) : null}
      </div>
    </section>
  )
}
