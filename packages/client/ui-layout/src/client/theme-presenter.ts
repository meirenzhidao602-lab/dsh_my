/**
 * Global theme DOM applier: projects the resolved ThemeSnapshot onto the
 * document — `html { color-scheme }` for native UA chrome (scrollbars, form
 * controls), `body[data-ds-dark-theme]` for the token palette, the active
 * theme's alias-token overrides as inline CSS variables on body, and one
 * presenter-owned `meta[name="theme-color"]` for surrounding browser UI. Pure
 * DOM writes, no React involvement; the presenter only ever retracts what it
 * wrote itself, so foreign attributes, metadata, and inline styles survive.
 */
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import type {} from './desktop-shell.ts'

/** Body attribute selecting the dark base palette in the token stylesheets. */
export const DARK_ATTRIBUTE = 'data-ds-dark-theme'

/** Fallback overlay ink for the native titlebar controls when no token is computed yet. */
const SYMBOL_FALLBACK = { light: '#0f1115', dark: '#f9fafb' } as const

/**
 * Body variable carrying the composited (opaque) page background for the
 * desktop titlebar strip: the strip must paint a solid bar over whatever the
 * page background image/gradient shows through, so it follows the computed
 * body fill rather than any single token. Tracked in the retraction set.
 */
export const TITLEBAR_BG_VARIABLE = '--dsh-desktop-titlebar-bg'

/** Applies theme snapshots to the document; one instance per plugin fiber. */
export class ThemePresenter {
  /** Token names this presenter wrote in the last apply (its retraction set). */
  private appliedTokens: string[] = []
  /** The single metadata node this presenter inserts and removes. */
  private readonly themeColorMeta: HTMLMetaElement

  /** Create the presenter-owned metadata node before the first snapshot arrives. */
  constructor() {
    this.themeColorMeta = document.createElement('meta')
    this.themeColorMeta.name = 'theme-color'
  }

  /**
   * Project a snapshot onto the document: set root `color-scheme` and the body
   * palette attribute from `active.colorScheme` (never the id — `system` is
   * resolved upstream), then replace the previously applied token variables
   * with `active.tokens`. Browser theme-color metadata follows the computed
   * body background after those writes, so the rendered palette remains the
   * color authority.
   * @param snapshot - resolved theme snapshot from ctx.theme.
   */
  apply(snapshot: ThemeSnapshot): void {
    const scheme = snapshot.active.colorScheme
    document.documentElement.style.colorScheme = scheme
    const body = document.body
    if (scheme === 'dark') body.setAttribute(DARK_ATTRIBUTE, '')
    else body.removeAttribute(DARK_ATTRIBUTE)
    for (const name of this.appliedTokens) body.style.removeProperty(name)
    this.appliedTokens = []
    for (const [name, value] of Object.entries(snapshot.active.tokens)) {
      body.style.setProperty(name, value)
      this.appliedTokens.push(name)
    }
    const computed = getComputedStyle(body)
    const background = computed.backgroundColor
    this.themeColorMeta.content = background
    if (!this.themeColorMeta.isConnected) document.head.append(this.themeColorMeta)
    // The desktop titlebar strip paints the composited background so the bar
    // reads solid above any background art; tracked for retraction like a token.
    if (!this.appliedTokens.includes(TITLEBAR_BG_VARIABLE)) this.appliedTokens.push(TITLEBAR_BG_VARIABLE)
    body.style.setProperty(TITLEBAR_BG_VARIABLE, background)
    // Desktop shell sync: supported native overlays and the frameless window
    // backing surface follow the rendered body fill. The computed background
    // is authoritative only after the theme tokens are applied. No-op in
    // plain browsers.
    const symbolColor = computed.getPropertyValue('--dsw-alias-label-primary').trim()
      || SYMBOL_FALLBACK[scheme]
    window.deepseekApp?.setOverlayColor?.(background, symbolColor)
    window.deepseekApp?.setBackgroundColor?.(background)
  }

  /** Retract root color-scheme, the palette attribute, token variables, and the owned metadata node. */
  dispose(): void {
    document.documentElement.style.removeProperty('color-scheme')
    const body = document.body
    body.removeAttribute(DARK_ATTRIBUTE)
    for (const name of this.appliedTokens) body.style.removeProperty(name)
    this.appliedTokens = []
    this.themeColorMeta.remove()
  }
}
