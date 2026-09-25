/**
 * DeepSeek Harness 桌面封装入口（独立应用版）
 *
 * 行为：
 * 1. 启动时先核对当前 Git 提交的构建记录，再检测本机 DeepSeek Harness Web 服务；
 *    未运行则自动拉起仓库内的 `dsh web` 子进程，就绪后加载界面，无需手动开网页。
 * 2. 常驻 Windows 系统托盘：托盘图标 + 提示文字，右键菜单可打开主界面或退出；
 *    提示文字实时显示服务在线/离线状态，后台任务在窗口关闭后继续运行。
 * 3. 安全更新应用完成后，只重启本应用拥有的 Web 子进程；点击窗口关闭按钮时最小化到托盘；从托盘菜单“退出”才真正结束应用，
 *    并且只结束由本应用拉起的服务，外部已存在的服务不受影响。
 */
const { app, BrowserWindow, Tray, Menu, shell, nativeImage, ipcMain, screen } = require('electron')
const path = require('path')
const http = require('http')
const os = require('os')
const { createWriteStream, statSync, truncateSync } = require('fs')
const { spawn } = require('child_process')
const { clearStaleTaskBoardLock, ensureRepositoryReady } = require('./update-bootstrap')
const { mainWindowChrome } = require('./window-chrome')
const { createWindowDragController } = require('./window-drag')

// 首次启动时自动生成鲸鱼卡通图标
const { ensureIcon } = require('./generate-icon')
ensureIcon()

// Windows 任务栏分组/图标归属
app.setAppUserModelId('com.deepseek.harness')

// 默认指向本机 DeepSeek Harness 服务
const APP_URL = process.env.DEEPSEEK_APP_URL || 'http://127.0.0.1:3080/'
const APP_TARGET = new URL(APP_URL)
const ICON_PATH = path.join(__dirname, 'icon.png')
const OFFLINE_PATH = path.join(__dirname, 'offline.html')
const BOOTSTRAP_PATH = path.join(__dirname, 'bootstrap.html')
const PET_PRELOAD_PATH = path.join(__dirname, 'pet-preload.js')
const PET_WINDOW_TITLE = 'DeepSeek Harness Pet Overlay'

// 初始窗口背景（页面渲染前兜底；页面加载后由前端插件按当前皮肤推色覆盖）
const INITIAL_BACKGROUND = '#151517'
// Web 服务子进程启动参数（与手动 `dsh web` 一致）
const REPO_DIR = path.resolve(__dirname, '..')
const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
const TASK_BOARD_LOCK_PATH = path.join(DSH_HOME, 'task-board', 'ledger-v2.lock')
const SERVER_LOG_PATH = path.join(DSH_HOME, 'desktop-server.log')
const NODE_BIN = process.env.DSH_NODE_BIN || 'node'
const WEB_ARGS = [
  '--import', 'tsx/esm', 'apps/cli/src/bin.ts', 'web',
  '--host', APP_TARGET.hostname,
  '--port', APP_TARGET.port || '80',
  '--no-open',
]
const UPDATE_POLL_MS = Number(process.env.DEEPSEEK_UPDATE_POLL_MS || 10_000)
const SERVER_STOP_TIMEOUT_MS = Number(process.env.DEEPSEEK_SERVER_STOP_TIMEOUT_MS || 10_000)
// The Web service settles its Loader tree only after loading every profile
// plugin through the tsx source launcher, which exceeds two minutes on a cold
// start; the readiness budget has to cover that rather than report a failure for
// a healthy boot. A crashed child still ends the wait immediately.
const SERVER_READY_TIMEOUT_MS = Number(process.env.DEEPSEEK_SERVER_READY_TIMEOUT_MS || 300_000)

let mainWindow = null
let petWindow = null
let tray = null
let serverChild = null
let quitting = false
let serverOnline = false
let updatePoll = null
let restartingForUpdate = false
let updateCheckRunning = false
let startupRun = null
let serverFailureMessage = null
const windowDrag = createWindowDragController()

/** 判断本机服务是否活着 */
function isServerAlive(url, timeout = 1500) {
  return new Promise((resolve) => {
    let target
    try {
      target = new URL(url)
    } catch {
      resolve(false)
      return
    }
    const req = http.get(
      {
        hostname: target.hostname,
        port: target.port || 80,
        path: target.pathname || '/',
        timeout,
      },
      (res) => {
        res.resume()
        resolve(true)
      },
    )
    req.on('timeout', () => {
      req.destroy()
      resolve(false)
    })
    req.on('error', () => resolve(false))
  })
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 拉起本机 dsh web 服务（仅当当前没有服务时由 ensureServer 调用） */
function spawnServer() {
  if (serverChild) return serverChild
  try {
    // Append, so a failed attempt survives the retry that follows it; rotate at
    // spawn so the file still cannot grow without bound.
    try {
      if (statSync(SERVER_LOG_PATH).size > 1_000_000) truncateSync(SERVER_LOG_PATH, 0)
    } catch {
      // Absent log: the stream below creates it.
    }
    const log = createWriteStream(SERVER_LOG_PATH, { flags: 'a' })
    log.write(`\n[dsh-desktop] ${new Date().toISOString()} spawn ${NODE_BIN} ${WEB_ARGS.join(' ')}\n`)
    log.on('error', (error) => {
      serverFailureMessage = `无法写入诊断日志：${error.message}`
    })
    let stderr = ''
    const child = spawn(NODE_BIN, WEB_ARGS, {
      cwd: REPO_DIR,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    })
    serverChild = child
    serverFailureMessage = null
    child.stdout.pipe(log, { end: false })
    child.stderr.on('data', (chunk) => {
      log.write(chunk)
      stderr = `${stderr}${chunk.toString('utf8')}`.slice(-64 * 1024)
    })
    child.on('error', () => {
      if (serverChild === child) serverChild = null
      serverFailureMessage = `无法启动 Node.js；诊断日志：${SERVER_LOG_PATH}`
      log.end()
    })
    child.on('exit', (code, signal) => {
      if (serverChild === child) serverChild = null
      log.write(`[dsh-desktop] server exited code=${code ?? 'null'} signal=${signal ?? 'null'}\n`)
      log.end()
      if (quitting || restartingForUpdate || code === 0) return
      const detail = stderr.split(/\r?\n/u).find(line => /^Error: dsh:/u.test(line))
        ?? stderr.split(/\r?\n/u).find(line => /^Error:/u.test(line))
      const status = `退出码 ${code ?? signal ?? '未知状态'}`
      serverFailureMessage = `${detail ? `${detail}（${status}）` : `服务进程退出：${status}`}；诊断日志：${SERVER_LOG_PATH}`
      void loadOffline()
    })
    return child
  } catch {
    serverChild = null
    serverFailureMessage = `无法创建服务进程；诊断日志：${SERVER_LOG_PATH}`
    return null
  }
}

/** 确保服务在线：已有则直接用，没有则拉起并等待就绪 */
async function ensureServer(timeoutMs) {
  if (await isServerAlive(APP_URL)) {
    serverOnline = true
    return true
  }
  const child = spawnServer()
  if (!child) return false
  const startedAt = Date.now()
  const deadline = startedAt + timeoutMs
  while (Date.now() < deadline) {
    if (await isServerAlive(APP_URL)) {
      serverOnline = true
      return true
    }
    if (serverChild !== child || child.exitCode !== null || child.signalCode !== null) return false
    await sleep(1000)
  }
  serverFailureMessage = `服务在 ${Math.round((Date.now() - startedAt) / 1000)} 秒内未就绪，进程仍在运行；诊断日志：${SERVER_LOG_PATH}`
  return false
}

/** 只结束由本应用拉起的服务子进程 */
async function stopServerIfOwned() {
  const child = serverChild
  if (!child) return
  serverChild = null
  if (child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  try {
    child.kill()
  } catch {
    return
  }
  const timeout = Symbol('timeout')
  const result = await Promise.race([exited, sleep(SERVER_STOP_TIMEOUT_MS).then(() => timeout)])
  if (result !== timeout || child.exitCode !== null || child.signalCode !== null) return
  try {
    child.kill('SIGKILL')
  } catch {
    return
  }
  await Promise.race([exited, sleep(SERVER_STOP_TIMEOUT_MS)])
}

/** Read the update controller without mutating repository or application state. */
function readUpdateStatus(timeout = 1500) {
  return new Promise((resolve) => {
    const target = new URL('/update-guardian/status', APP_URL)
    const req = http.get({
      hostname: target.hostname,
      port: target.port || 80,
      path: target.pathname,
      timeout,
    }, (response) => {
      const chunks = []
      response.on('data', chunk => chunks.push(chunk))
      response.on('end', () => {
        if (response.statusCode !== 200) {
          resolve(undefined)
          return
        }
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
        } catch {
          resolve(undefined)
        }
      })
    })
    req.on('timeout', () => {
      req.destroy()
      resolve(undefined)
    })
    req.on('error', () => resolve(undefined))
  })
}

/** Restart only after this desktop process owns and fully stops the Web service. */
async function restartAfterAppliedUpdate() {
  if (restartingForUpdate || !serverChild) return
  restartingForUpdate = true
  if (updatePoll) clearInterval(updatePoll)
  if (mainWindow && !mainWindow.isDestroyed()) await mainWindow.loadFile(BOOTSTRAP_PATH)
  if (petWindow && !petWindow.isDestroyed()) petWindow.destroy()
  await stopServerIfOwned()
  app.relaunch()
  app.exit(0)
}

/** Poll for the terminal applied state produced by the safety-gated updater. */
function startUpdateMonitor() {
  if (updatePoll || !Number.isFinite(UPDATE_POLL_MS) || UPDATE_POLL_MS < 1000) return
  updatePoll = setInterval(() => {
    if (quitting || restartingForUpdate || updateCheckRunning || !serverChild) return
    updateCheckRunning = true
    readUpdateStatus().then(async (status) => {
      if (status?.phase === 'applied' && status.restartRequired === true) {
        await restartAfterAppliedUpdate()
      }
    }).catch(() => undefined).finally(() => {
      updateCheckRunning = false
    })
  }, UPDATE_POLL_MS)
}

/** Show the configured endpoint and the most recent startup failure. */
async function loadOffline() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  await mainWindow.loadFile(OFFLINE_PATH, {
    query: {
      url: APP_URL,
      reason: serverFailureMessage ?? '',
    },
  })
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createWindow()
    isServerAlive(APP_URL).then((alive) => {
      if (!mainWindow || mainWindow.isDestroyed()) return
      if (alive) mainWindow.loadURL(APP_URL)
      else void startWebExperience()
    })
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

/** Return one Electron bounds rectangle covering every connected display. */
function virtualDesktopBounds() {
  const displays = screen.getAllDisplays()
  const left = Math.min(...displays.map((display) => display.bounds.x))
  const top = Math.min(...displays.map((display) => display.bounds.y))
  const right = Math.max(...displays.map((display) => display.bounds.x + display.bounds.width))
  const bottom = Math.max(...displays.map((display) => display.bounds.y + display.bounds.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/** Keep the transparent pet overlay aligned with the current virtual desktop. */
function syncPetWindowBounds() {
  if (!petWindow || petWindow.isDestroyed()) return
  petWindow.setBounds(virtualDesktopBounds(), false)
}

/** Create one click-through transparent window that carries the Web pet plugin. */
function createPetWindow() {
  if (petWindow && !petWindow.isDestroyed()) return petWindow
  const bounds = virtualDesktopBounds()
  const win = new BrowserWindow({
    ...bounds,
    title: PET_WINDOW_TITLE,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    focusable: true,
    webPreferences: {
      preload: PET_PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  })

  petWindow = win
  win.removeMenu()
  win.setAlwaysOnTop(true, 'floating')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  // The overlay covers the virtual desktop, so transparent pixels must pass
  // input to the application underneath. pet-preload turns input back on only
  // while the pointer is over the sprite, its bubbles, panel, or summon button.
  win.setIgnoreMouseEvents(true, { forward: true })
  win.webContents.on('did-start-loading', () => {
    if (!win.isDestroyed()) win.setIgnoreMouseEvents(true, { forward: true })
  })
  win.on('page-title-updated', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    const target = new URL(url)
    const appOrigin = new URL(APP_URL).origin
    if (target.origin !== appOrigin) event.preventDefault()
  })
  win.on('closed', () => {
    if (petWindow === win) petWindow = null
  })
  return win
}

/** Load and reveal the detached pet after the local Web service is ready. */
async function showPetWindow() {
  const win = createPetWindow()
  const url = new URL(APP_URL)
  url.searchParams.set('dsh-pet-window', '1')
  await win.loadURL(url.toString())
  if (!win.isDestroyed()) win.showInactive()
}

/** A detached-pet failure must not prevent the main application from loading. */
async function tryShowPetWindow() {
  try {
    await showPetWindow()
  } catch {
    if (petWindow && !petWindow.isDestroyed()) petWindow.destroy()
    petWindow = null
  }
}

function updateTrayStatus() {
  if (!tray) return
  const label = serverOnline ? '服务在线' : '服务离线'
  tray.setToolTip(`DeepSeek Harness · ${label}`)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '打开 DeepSeek Harness', click: () => showMainWindow() },
      { label: `状态：${label}`, enabled: false },
      { type: 'separator' },
      { label: '退出', click: () => quitApp() },
    ]),
  )
}

function createTray() {
  const image = nativeImage.createFromPath(ICON_PATH)
  const trayIcon = image.isEmpty() ? nativeImage.createEmpty() : image.resize({ width: 16, height: 16 })
  tray = new Tray(trayIcon)
  tray.setToolTip('DeepSeek Harness')
  tray.on('click', () => showMainWindow())
  tray.on('double-click', () => showMainWindow())
  updateTrayStatus()
}

async function quitApp() {
  quitting = true
  if (updatePoll) clearInterval(updatePoll)
  await stopServerIfOwned()
  app.quit()
}

function createWindow() {
  const icon = nativeImage.createFromPath(ICON_PATH)

  const windowOptions = {
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    title: 'DeepSeek Harness',
    icon: icon.isEmpty() ? undefined : icon,
    autoHideMenuBar: true,
    backgroundColor: INITIAL_BACKGROUND,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  }

  // Windows uses the theme-matched renderer titlebar; other platforms retain
  // their native hidden-titlebar treatment.
  Object.assign(windowOptions, mainWindowChrome(process.platform))

  const win = new BrowserWindow(windowOptions)

  // 去掉默认菜单栏，更像原生 App
  win.removeMenu()

  // 点击关闭按钮：隐藏到托盘，后台任务继续运行
  win.on('close', (event) => {
    if (!quitting) {
      event.preventDefault()
      win.hide()
    }
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    // 外部 http/https 链接用系统浏览器打开；其他协议一律拦掉
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  // 防止用户导航到非本机服务页面；外部地址交给系统浏览器
  win.webContents.on('will-navigate', (event, url) => {
    if (!/^https?:\/\//i.test(url)) return
    const current = new URL(win.webContents.getURL())
    const next = new URL(url)
    if (next.origin !== current.origin) {
      event.preventDefault()
      shell.openExternal(url)
    }
  })

  win.on('page-title-updated', (event, title) => {
    // 保留网页标题，也可以改成固定标题
    if (title) win.setTitle(`${title} — DeepSeek Harness`)
  })

  function emitWindowState() {
    if (win.isDestroyed()) return
    win.webContents.send('dsh:window-state', { maximized: win.isMaximized() })
  }
  win.on('maximize', emitWindowState)
  win.on('unmaximize', emitWindowState)
  win.on('closed', () => windowDrag.end(win))

  return win
}

/** 由 renderer 的 webContents 拿到对应 BrowserWindow。 */
function windowFromEvent(event) {
  return BrowserWindow.fromWebContents(event.sender) || mainWindow
}

/** 页面插件推色：同步原生三键 overlay 的颜色（跟随主题切换） */
ipcMain.on('dsh:set-overlay', (_event, payload) => {
  if (!mainWindow || mainWindow.isDestroyed()) return
  const { color, symbolColor } = payload || {}
  if (typeof color !== 'string' || typeof symbolColor !== 'string') return
  try {
    mainWindow.setTitleBarOverlay({ color, symbolColor })
  } catch {
    // 某些平台/窗口形态不支持动态改 overlay，忽略即可
  }
})

/** 页面插件推色：同步窗口背景（Windows 无边框下避免边缘/拉伸闪白） */
ipcMain.on('dsh:set-background', (_event, color) => {
  if (typeof color !== 'string') return
  let electronColor = color
  const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(color)
  if (rgb) {
    const channels = rgb.slice(1).map(Number)
    if (channels.some((channel) => channel > 255)) return
    electronColor = `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
  } else if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
    return
  }
  const win = windowFromEvent(_event)
  if (!win || win.isDestroyed()) return
  win.setBackgroundColor(electronColor)
})

ipcMain.on('dsh:window-minimize', (event) => {
  const win = windowFromEvent(event)
  if (win && !win.isDestroyed()) win.minimize()
})

ipcMain.on('dsh:window-maximize', (event) => {
  const win = windowFromEvent(event)
  if (!win || win.isDestroyed()) return
  if (win.isMaximized()) win.unmaximize()
  else win.maximize()
})

ipcMain.on('dsh:window-close', (event) => {
  const win = windowFromEvent(event)
  if (win && !win.isDestroyed()) win.close()
})

ipcMain.on('dsh:window-drag-start', (event, point) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (win !== mainWindow) return
  windowDrag.start(win, point)
})

ipcMain.on('dsh:window-drag-move', (event, point) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (win !== mainWindow) return
  windowDrag.move(win, point)
})

ipcMain.on('dsh:window-drag-end', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (win !== mainWindow) return
  windowDrag.end(win)
})

/** Toggle hit testing for the transparent desktop-pet overlay. */
ipcMain.on('dsh:pet-interactive', (event, interactive) => {
  if (!petWindow || petWindow.isDestroyed() || event.sender !== petWindow.webContents) return
  petWindow.setIgnoreMouseEvents(interactive !== true, interactive === true ? undefined : { forward: true })
})

/** A session bubble in the detached pet brings the main application forward. */
ipcMain.on('dsh:pet-open-main', (event) => {
  if (!petWindow || petWindow.isDestroyed() || event.sender !== petWindow.webContents) return
  showMainWindow()
})

/** The offline page retries the complete preparation and owned-server path. */
ipcMain.on('dsh:retry-server', (event) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return
  void startWebExperience()
})

/** Prepare the checkout, clear confirmed stale plugin state, and load the Web UI. */
function startWebExperience() {
  if (startupRun) return startupRun
  startupRun = (async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false
    await mainWindow.loadFile(BOOTSTRAP_PATH)
    try {
      await ensureRepositoryReady({ repository: REPO_DIR, env: process.env })
      await clearStaleTaskBoardLock({ lockPath: TASK_BOARD_LOCK_PATH })
    } catch (error) {
      serverFailureMessage = `启动准备失败：${error instanceof Error ? error.message : String(error)}`
      await loadOffline()
      return false
    }

    const ok = await ensureServer(SERVER_READY_TIMEOUT_MS)
    if (!ok) {
      await loadOffline()
      return false
    }
    serverOnline = true
    updateTrayStatus()
    if (mainWindow && !mainWindow.isDestroyed()) await mainWindow.loadURL(APP_URL)
    await tryShowPetWindow()
    startUpdateMonitor()
    return true
  })().finally(() => {
    startupRun = null
  })
  return startupRun
}

async function init() {
  mainWindow = createWindow()
  createTray()
  await startWebExperience()

  // 定期刷新托盘状态
  setInterval(async () => {
    serverOnline = await isServerAlive(APP_URL)
    updateTrayStatus()
  }, 10_000)

  screen.on('display-added', syncPetWindowBounds)
  screen.on('display-removed', syncPetWindowBounds)
  screen.on('display-metrics-changed', syncPetWindowBounds)
}

// 单实例：重复启动时聚焦已有窗口
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })

  app.whenReady().then(() => {
    init().catch(() => {})
  })

  app.on('activate', () => {
    showMainWindow()
  })
}

app.on('before-quit', () => {
  quitting = true
  if (updatePoll) clearInterval(updatePoll)
  screen.removeListener('display-added', syncPetWindowBounds)
  screen.removeListener('display-removed', syncPetWindowBounds)
  screen.removeListener('display-metrics-changed', syncPetWindowBounds)
  void stopServerIfOwned()
})

// 托盘常驻：窗口全部关闭也不退出
app.on('window-all-closed', () => {
  // 保持后台运行，等待托盘操作
})
