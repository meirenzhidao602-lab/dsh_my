/**
 * Platform-specific native window chrome for the desktop wrapper.
 * @module window-chrome
 */

const TITLEBAR_LIGHT = { color: '#ffffff', symbolColor: '#0f1115' }

/**
 * Resolve BrowserWindow chrome options for one operating system.
 * @param {NodeJS.Platform} platform - Electron host platform.
 * @returns {object} BrowserWindow chrome options.
 */
function mainWindowChrome(platform) {
  if (platform === 'win32') return { frame: true, movable: true }
  if (platform === 'darwin') return { titleBarStyle: 'hidden' }
  return { titleBarStyle: 'hidden', titleBarOverlay: TITLEBAR_LIGHT }
}

module.exports = { mainWindowChrome }
