/**
 * Frameless desktop titlebar (Windows): a solid, full-width first grid row.
 * The native titlebar is gone (`frame: false`), so the page owns the window
 * chrome: the strip paints the composited page background, its empty surface
 * drags the window, and the self-drawn caption buttons stay in its right end.
 * Pure component: everything arrives via the preload bridge, zero cordis
 * imports. Renders null outside the desktop shell (plain browsers / other
 * platforms).
 */
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import css from './WindowControls.module.css'

/** The desktop titlebar occupies one explicit AppFrame grid row. */
export const TITLEBAR_HEIGHT = 40

function MinimizeIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M0 4.5h10v1H0z" fill="currentColor" />
    </svg>
  )
}

function MaximizeIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M0 0h10v10H0z" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}

function RestoreIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      {/* Back box: only the visible top/right edges; front box: full square. */}
      <path d="M2.5 2.5v-2h7v7h-2" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M0.5 2.5h7v7h-7z" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}

function CaptionButton(props: { label: string; className?: string | undefined; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className={props.className ?? css.button}
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  )
}

/** Frameless desktop titlebar with self-drawn caption buttons; null unless win32. */
export function WindowControls() {
  const shell = window.deepseekApp
  const controls = shell?.windowControls
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    if (!controls) return
    return controls.onStateChange((state) => {
      setMaximized(state.maximized)
    })
  }, [controls])

  if (shell?.platform !== 'win32' || !controls) return null

  return (
    <div className={css.titlebar} data-maximized={maximized || undefined}>
      <div className={css.dragRegion} data-window-drag-region aria-hidden="true" />
      <div className={css.controls}>
        <CaptionButton label="最小化" onClick={() => {
          controls.minimize()
        }}>
          <MinimizeIcon />
        </CaptionButton>
        <CaptionButton
          label={maximized ? '还原' : '最大化'}
          onClick={() => {
            controls.toggleMaximize()
          }}
        >
          {maximized ? <RestoreIcon /> : <MaximizeIcon />}
        </CaptionButton>
        <CaptionButton label="关闭" className={css.close} onClick={() => {
          controls.close()
        }}>
          <CloseIcon />
        </CaptionButton>
      </div>
    </div>
  )
}
