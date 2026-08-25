/**
 * Preload 脚本：给桌面端提供默认皮肤注入与基础能力暴露。
 *
 * dsh-neu-theme 插件的选择只存在各端自己的 localStorage（浏览器和
 * Electron 各存各的），所以桌面端首次打开时默认就是 Default。这里在
 * 页面加载前做一次性注入：仅当本 App 从未初始化过皮肤选择时，默认写
 * 入 neu-light；之后用户在 App 设置里的手动选择（含切回 Default）都会
 * 被尊重，不会被再次覆盖。
 */
const { contextBridge, ipcRenderer } = require('electron')

/** Mark portal nodes created by dsh-pet so the main window can suppress them. */
function suppressEmbeddedPet() {
  const markSurfaces = () => {
    for (const node of document.body?.children ?? []) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue
      if (node.style?.zIndex !== '2147483000') continue
      if (node.querySelector('[role="button"]') === null) continue
      node.dataset.dshPetSurface = ''
    }
  }
  const start = () => {
    const style = document.createElement('style')
    style.textContent = `
      [data-dsh-pet-root],
      [data-dsh-pet-surface],
      body > div[style*="z-index: 2147483000"] {
        display: none !important;
      }
    `
    document.documentElement.appendChild(style)
    markSurfaces()
    new MutationObserver(markSurfaces).observe(document.body, { childList: true, subtree: true })
  }
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start, { once: true })
  else start()
}

try {
  const initKey = 'dsh-neu:app-init'
  if (typeof window !== 'undefined' && window.localStorage) {
    if (!window.localStorage.getItem(initKey)) {
      window.localStorage.setItem(initKey, '1')
      if (!window.localStorage.getItem('dsh-neu:skin')) {
        window.localStorage.setItem('dsh-neu:skin', 'neu-light')
      }
    }
  }
} catch {
  // 存储不可用时保持默认，不影响页面加载
}

contextBridge.exposeInMainWorld('deepseekApp', {
  platform: process.platform,
  version: '1.0.0',
  desktopPet: { role: 'main' },
  /** Retry checkout preparation and the owned Web service from the offline page. */
  retryServer() {
    ipcRenderer.send('dsh:retry-server')
  },
  /** 页面插件把顶栏 overlay 颜色推给主进程（跟随主题）。 */
  setOverlayColor(color, symbolColor) {
    ipcRenderer.send('dsh:set-overlay', { color, symbolColor })
  },
  /** 页面插件把 CSS 背景色推给主进程（Windows 无边框下防边缘闪白）。 */
  setBackgroundColor(color) {
    ipcRenderer.send('dsh:set-background', color)
  },
  /** 自绘窗口控制（Windows 无边框模式）。 */
  windowControls: {
    startMove(x, y) {
      ipcRenderer.send('dsh:window-drag-start', { x, y })
    },
    moveWindow(x, y) {
      ipcRenderer.send('dsh:window-drag-move', { x, y })
    },
    endMove() {
      ipcRenderer.send('dsh:window-drag-end')
    },
    minimize() {
      ipcRenderer.send('dsh:window-minimize')
    },
    toggleMaximize() {
      ipcRenderer.send('dsh:window-maximize')
    },
    close() {
      ipcRenderer.send('dsh:window-close')
    },
    /** 订阅最大化状态变化，返回取消订阅函数。 */
    onStateChange(callback) {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('dsh:window-state', listener)
      return () => ipcRenderer.removeListener('dsh:window-state', listener)
    },
  },
})

suppressEmbeddedPet()
