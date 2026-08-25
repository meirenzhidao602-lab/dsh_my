/**
 * Pointer-driven movement for the frameless Windows main window.
 * @module window-drag
 */

function validPoint(point) {
  return Number.isFinite(point?.x) && Number.isFinite(point?.y)
}

/**
 * Create one drag controller for the desktop main process.
 * @returns controller that owns at most one active window gesture.
 */
function createWindowDragController() {
  let active = null

  return {
    /** Begin a gesture at an absolute screen point. */
    start(win, point) {
      if (!win || win.isDestroyed() || !validPoint(point)) return false
      if (win.isMaximized()) win.unmaximize()
      const [windowX, windowY] = win.getPosition()
      active = {
        win,
        offsetX: point.x - windowX,
        offsetY: point.y - windowY,
      }
      return true
    },

    /** Move the active window so the original pointer offset stays fixed. */
    move(win, point) {
      if (active?.win !== win || win.isDestroyed() || !validPoint(point)) return false
      win.setPosition(
        Math.round(point.x - active.offsetX),
        Math.round(point.y - active.offsetY),
      )
      return true
    },

    /** End the active gesture for this window. */
    end(win) {
      if (active?.win !== win) return false
      active = null
      return true
    },
  }
}

module.exports = { createWindowDragController }
