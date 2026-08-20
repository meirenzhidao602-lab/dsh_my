/**
 * Preload for the detached desktop-pet window.
 *
 * The window loads the ordinary DSH Web composition so the installed dsh-pet
 * plugin retains its animations, APIs, settings, and interactions. This file
 * hides every non-pet node, identifies the plugin's React portal, and toggles
 * Electron hit testing only while the pointer is over visible pet UI.
 */
const { contextBridge, ipcRenderer } = require('electron')

let interactive = false

function setInteractive(next) {
  if (interactive === next) return
  interactive = next
  if (document.documentElement) document.documentElement.dataset.dshPetInteractive = String(next)
  ipcRenderer.send('dsh:pet-interactive', next)
}

function installPetIsolation() {
  const markSurfaces = () => {
    for (const node of document.body?.children ?? []) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue
      if (node.style?.zIndex !== '2147483000') continue
      if (node.querySelector('[role="button"]') === null) continue
      node.dataset.dshPetSurface = ''
    }
  }
  const targetIsPet = (target) => {
    if (!(target instanceof Element)) return false
    return target.closest('[data-dsh-pet-surface], [data-dsh-part="summon-button"], body > div[style*="z-index: 2147483000"]') !== null
  }
  const updateHitTest = (event) => setInteractive(targetIsPet(event.target))
  const wakeMainForSessionBubble = (event) => {
    const button = event.target instanceof Element ? event.target.closest('button[title]') : null
    if (!button) return
    const title = button.getAttribute('title')
    if (title === '点击跳转到对应会话' || title === 'Click to jump to this session') {
      ipcRenderer.send('dsh:pet-open-main')
    }
  }
  const start = () => {
    const style = document.createElement('style')
    style.textContent = `
      html,
      body {
        width: 100%;
        height: 100%;
        margin: 0;
        overflow: hidden;
        background: transparent !important;
      }

      body > * {
        display: none !important;
        pointer-events: none !important;
      }

      body > [data-dsh-pet-root] {
        display: block !important;
        visibility: visible !important;
      }

      body > [data-dsh-pet-surface],
      body > div[style*="z-index: 2147483000"] {
        display: flex !important;
        visibility: visible !important;
      }

      [data-dsh-pet-surface] *,
      body > div[style*="z-index: 2147483000"] *,
      [data-dsh-part="summon-button"] {
        pointer-events: auto !important;
      }
    `
    document.documentElement.appendChild(style)
    markSurfaces()
    new MutationObserver(markSurfaces).observe(document.body, { childList: true, subtree: true })
    document.addEventListener('mousemove', updateHitTest, true)
    document.addEventListener('pointerover', updateHitTest, true)
    document.addEventListener('click', wakeMainForSessionBubble, true)
    window.addEventListener('blur', () => setInteractive(false))
    document.documentElement.dataset.dshPetWindow = ''
    document.documentElement.dataset.dshPetInteractive = 'false'
  }
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start, { once: true })
  else start()
}

installPetIsolation()

contextBridge.exposeInMainWorld('deepseekApp', {
  platform: process.platform,
  version: '1.0.0',
  desktopPet: { role: 'pet' },
})
