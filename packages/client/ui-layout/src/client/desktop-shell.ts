/** Window-control operations exposed by the Electron preload bridge. */
export interface WindowControlsBridge {
  /**
   * Begin moving the owning window from absolute pointer coordinates.
   * @param screenX - horizontal screen coordinate.
   * @param screenY - vertical screen coordinate.
   */
  startMove(screenX: number, screenY: number): void
  /**
   * Continue moving the owning window from absolute pointer coordinates.
   * @param screenX - horizontal screen coordinate.
   * @param screenY - vertical screen coordinate.
   */
  moveWindow(screenX: number, screenY: number): void
  /** End the active window-move gesture. */
  endMove(): void
  /** Minimize the owning desktop window. */
  minimize(): void
  /** Toggle the owning desktop window between maximized and restored states. */
  toggleMaximize(): void
  /** Request the owning desktop window's normal close behavior. */
  close(): void
  /**
   * Observe maximize-state changes.
   * @param callback - receives every maximize-state transition.
   * @returns a disposer that removes the listener.
   */
  onStateChange(callback: (state: { maximized: boolean }) => void): () => void
}

/** Optional desktop capabilities; plain browsers do not define this bridge. */
export interface DesktopShellBridge {
  /** Node platform reported by the preload. */
  platform?: string
  /** Synchronize native titlebar-overlay colors on platforms that use it. */
  setOverlayColor?(color: string, symbolColor: string): void
  /** Synchronize the BrowserWindow backing color with the rendered page. */
  setBackgroundColor?(color: string): void
  /** Frameless Windows caption controls. */
  windowControls?: WindowControlsBridge
}

declare global {
  interface Window {
    deepseekApp?: DesktopShellBridge
  }
}
