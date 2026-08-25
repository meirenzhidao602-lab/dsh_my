// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesktopShellBridge, WindowControlsBridge } from '@deepseek-ai/dsh-client-ui-layout/src/client/desktop-shell.ts'
import { WindowControls } from '@deepseek-ai/dsh-client-ui-layout/src/client/WindowControls.tsx'

function bridge() {
  let stateListener: ((state: { maximized: boolean }) => void) | undefined
  const startMove = vi.fn<WindowControlsBridge['startMove']>()
  const moveWindow = vi.fn<WindowControlsBridge['moveWindow']>()
  const endMove = vi.fn<WindowControlsBridge['endMove']>()
  const minimize = vi.fn<WindowControlsBridge['minimize']>()
  const toggleMaximize = vi.fn<WindowControlsBridge['toggleMaximize']>()
  const close = vi.fn<WindowControlsBridge['close']>()
  const onStateChange = vi.fn<WindowControlsBridge['onStateChange']>((listener) => {
    stateListener = listener
    return vi.fn()
  })
  const controls: WindowControlsBridge = {
    startMove,
    moveWindow,
    endMove,
    minimize,
    toggleMaximize,
    close,
    onStateChange,
  }
  return {
    controls,
    startMove,
    moveWindow,
    endMove,
    minimize,
    toggleMaximize,
    close,
    onStateChange,
    emit: (maximized: boolean) => { stateListener?.({ maximized }) },
  }
}

function setShell(shell: DesktopShellBridge | undefined): void {
  if (shell === undefined) delete window.deepseekApp
  else window.deepseekApp = shell
}

afterEach(() => {
  cleanup()
  setShell(undefined)
})

beforeEach(() => {
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
})

describe('WindowControls', () => {
  it('renders nothing outside the Windows desktop shell', () => {
    const { container, rerender } = render(<WindowControls />)
    expect(container.childElementCount).toBe(0)
    setShell({ platform: 'linux' })
    rerender(<WindowControls />)
    expect(container.childElementCount).toBe(0)
    setShell({ platform: 'win32' })
    rerender(<WindowControls />)
    expect(container.childElementCount).toBe(0)
  })

  it('routes caption actions and switches the maximize control to restore', () => {
    const desktop = bridge()
    setShell({ platform: 'win32', windowControls: desktop.controls })
    const view = render(<WindowControls />)

    const dragRegion = view.container.querySelector('[data-window-drag-region]')
    expect(dragRegion).toBeTruthy()
    fireEvent.pointerDown(dragRegion!, { button: 0, pointerId: 7, screenX: 640, screenY: 300 })
    fireEvent.pointerMove(dragRegion!, { pointerId: 7, screenX: 760, screenY: 380 })
    fireEvent.pointerUp(dragRegion!, { pointerId: 7, screenX: 760, screenY: 380 })
    expect(desktop.startMove).toHaveBeenCalledWith(640, 300)
    expect(desktop.moveWindow).toHaveBeenCalledWith(760, 380)
    expect(desktop.endMove).toHaveBeenCalledOnce()
    fireEvent.click(view.getByRole('button', { name: '最小化' }))
    fireEvent.click(view.getByRole('button', { name: '最大化' }))
    fireEvent.click(view.getByRole('button', { name: '关闭' }))
    expect(desktop.minimize).toHaveBeenCalledOnce()
    expect(desktop.toggleMaximize).toHaveBeenCalledOnce()
    expect(desktop.close).toHaveBeenCalledOnce()

    act(() => { desktop.emit(true) })
    expect(view.getByRole('button', { name: '还原' })).toBeTruthy()
    expect(view.container.firstElementChild?.hasAttribute('data-maximized')).toBe(true)
  })

  it('unsubscribes from window-state changes on unmount', () => {
    const desktop = bridge()
    const unsubscribe = vi.fn()
    desktop.onStateChange.mockReturnValue(unsubscribe)
    setShell({ platform: 'win32', windowControls: desktop.controls })
    const view = render(<WindowControls />)
    view.unmount()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })
})
