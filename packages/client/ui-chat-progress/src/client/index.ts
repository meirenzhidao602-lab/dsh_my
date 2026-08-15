/**
 * Browser half: a vertical conversation-progress bar fixed on the right edge
 * of the viewport. It tracks the active conversation scrollport
 * (`[data-conversation-scroll]`, the ui-conversation scroll contract) and
 * jumps the transcript to any earlier point on click/drag, so previous
 * messages stay one gesture away. Plain-DOM widget: no slot, store, or
 * locale dependencies; all teardown is owned by the plugin fiber.
 * @module @deepseek-ai/dsh-client-ui-chat-progress/client
 */

import type { Context } from '@deepseek-ai/cordis'

export const name = 'ui-chat-progress'

/** The ui-conversation scrollport contract attribute. */
const SCROLL_SELECTOR = '[data-conversation-scroll]'
const WIDGET_ID = 'dsh-chat-progress'

const STYLE = `
#${WIDGET_ID} {
  position: fixed;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  height: min(58vh, 480px);
  width: 18px;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  user-select: none;
  -webkit-user-select: none;
}
#${WIDGET_ID}[hidden] { display: none; }
#${WIDGET_ID} .dsh-cp-track {
  position: relative;
  flex: 1;
  width: 10px;
  background: rgba(127, 127, 127, .18);
  border-radius: 999px;
  cursor: pointer;
  touch-action: none;
}
#${WIDGET_ID} .dsh-cp-fill {
  position: absolute;
  left: 0; right: 0; top: 0;
  height: 0%;
  background: linear-gradient(180deg, #60a5fa, #2563eb);
  border-radius: 999px;
  pointer-events: none;
  transition: height .15s ease;
}
#${WIDGET_ID} .dsh-cp-knob {
  position: absolute;
  left: 50%;
  width: 16px; height: 16px;
  border-radius: 50%;
  background: #fff;
  border: 3px solid #2563eb;
  transform: translate(-50%, -50%);
  box-shadow: 0 1px 4px rgba(0,0,0,.3);
  pointer-events: none;
  transition: top .15s ease;
}
#${WIDGET_ID} .dsh-cp-label {
  font: 11px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #6b7280;
  background: rgba(255,255,255,.85);
  border: 1px solid rgba(0,0,0,.08);
  border-radius: 999px;
  padding: 1px 7px;
  white-space: nowrap;
}
#${WIDGET_ID} .dsh-cp-latest {
  font: 10px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #2563eb;
  background: #fff;
  border: 1px solid #dbe4ff;
  border-radius: 999px;
  padding: 3px 6px;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 1px 3px rgba(0,0,0,.12);
}
#${WIDGET_ID} .dsh-cp-latest:hover { background: #eff6ff; }
`

export function apply(ctx: Context): void {
  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.pluginCss = WIDGET_ID
    style.textContent = STYLE
    document.head.appendChild(style)

    const root = document.createElement('div')
    root.id = WIDGET_ID
    root.hidden = true
    root.innerHTML = [
      '<div class="dsh-cp-track">',
      '  <div class="dsh-cp-fill"></div>',
      '  <div class="dsh-cp-knob"></div>',
      '</div>',
      '<div class="dsh-cp-label">0%</div>',
      '<div class="dsh-cp-latest">最新</div>',
    ].join('')
    document.body.appendChild(root)

    const track = root.querySelector<HTMLElement>('.dsh-cp-track')!
    const fill = root.querySelector<HTMLElement>('.dsh-cp-fill')!
    const knob = root.querySelector<HTMLElement>('.dsh-cp-knob')!
    const label = root.querySelector<HTMLElement>('.dsh-cp-label')!
    const latest = root.querySelector<HTMLElement>('.dsh-cp-latest')!

    let scroller: HTMLElement | null = null

    const findScroller = (): HTMLElement | null =>
      document.querySelector<HTMLElement>(SCROLL_SELECTOR)

    const update = (): void => {
      if (scroller !== null && !document.contains(scroller)) scroller = null
      if (scroller === null) scroller = findScroller()
      if (scroller === null) {
        root.hidden = true
        return
      }
      root.hidden = false
      const max = scroller.scrollHeight - scroller.clientHeight
      const frac = max <= 0 ? 1 : Math.min(1, Math.max(0, scroller.scrollTop / max))
      fill.style.height = `${frac * 100}%`
      knob.style.top = `${frac * 100}%`
      // Write the label only on change: an unconditional textContent write
      // replaces child nodes, which lands in the observed body subtree and
      // re-triggers the MutationObserver below — a self-sustaining microtask
      // loop that starves the main thread (the page appears frozen).
      const pct = `${Math.round(frac * 100)}%`
      if (label.textContent !== pct) label.textContent = pct
    }

    const onScroll = (): void => update()

    const attach = (): void => {
      const next = findScroller()
      if (next !== scroller) {
        scroller?.removeEventListener('scroll', onScroll)
        scroller = next
        scroller?.addEventListener('scroll', onScroll, { passive: true })
      }
    }

    const jump = (clientY: number): void => {
      if (scroller === null) return
      const rect = track.getBoundingClientRect()
      const frac = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))
      scroller.scrollTop = frac * (scroller.scrollHeight - scroller.clientHeight)
      update()
    }

    const beginDrag = (e: MouseEvent): void => {
      e.preventDefault()
      jump(e.clientY)
      const move = (ev: MouseEvent): void => jump(ev.clientY)
      const up = (): void => {
        document.removeEventListener('mousemove', move)
        document.removeEventListener('mouseup', up)
      }
      document.addEventListener('mousemove', move)
      document.addEventListener('mouseup', up)
    }

    track.addEventListener('mousedown', beginDrag)
    latest.addEventListener('click', () => {
      if (scroller === null) return
      scroller.scrollTop = scroller.scrollHeight
      update()
    })
    window.addEventListener('resize', update)

    // Re-resolve the scrollport as conversations mount, switch, or unmount.
    // Ignore mutations inside the widget's own subtree: the label update
    // writes land there and would otherwise self-trigger this callback.
    const observer = new MutationObserver((mutations) => {
      if (mutations.some((m) => root.contains(m.target))) return
      attach()
      update()
    })
    observer.observe(document.body, { childList: true, subtree: true })
    // Fallback poll for attribute-level scrollport changes.
    const timer = window.setInterval(() => {
      attach()
      update()
    }, 800)

    attach()
    update()

    return () => {
      window.clearInterval(timer)
      observer.disconnect()
      window.removeEventListener('resize', update)
      scroller?.removeEventListener('scroll', onScroll)
      track.removeEventListener('mousedown', beginDrag)
      root.remove()
      style.remove()
    }
  })
}
