# Agent Note: Draggable themed Windows titlebar

Status: implemented

English | [中文](2026-08-25-draggable-themed-windows-titlebar.zh.md)

## Problem

The Windows desktop wrapper needs a titlebar that remains visually continuous with the selected DSH skin and reliably moves the window. A native frame restores operating-system caption behavior but replaces the customized appearance and consumes additional vertical space. Assigning the drag region to the titlebar container also makes movement depend on implicit stacking between the container and its interactive children.

## Decision

The Windows main `BrowserWindow` is frameless and movable. Its preload publishes the optional window-control bridge, and AppFrame reserves a 40px first row for the existing theme-matched caption buttons. A dedicated absolutely positioned element covers the complete row, captures the active pointer, and sends absolute screen coordinates through the bridge. The main process accepts gestures only from the main window, rejects non-finite coordinates, preserves the pointer's initial offset, and moves that window with `setPosition()`. Pointer release, cancellation, capture loss, component unmount, and window destruction end the gesture. The caption controls remain above the drag element. The main process also handles minimize, maximize or restore, and close over IPC, and emits maximize state so the renderer selects the correct icon. The existing close listener continues to hide the application to the system tray.

macOS and Linux retain their hidden-titlebar options. The detached pet remains a separate frameless transparent window with a distinct internal title so desktop acceptance can select the main window without targeting the virtual-desktop overlay.

The desktop option test pins the frameless Windows configuration, the component test pins the dedicated drag element and caption actions, and acceptance launches the real shortcut and verifies that dragging the rendered titlebar changes the captured main-window origin while the Web service remains online.

## Alternatives considered

**Use the native Windows frame.** The [native-frame experiment](../../archived/bug-fix/2026-08-24-native-windows-titlebar.md) delegated movement, drag-to-restore, snapping, and caption controls to Windows. It lost because the operating-system titlebar does not follow the selected DSH skin and reduces the Web content area.

**Use Electron CSS draggable regions.** Both `app-region` spellings preserve native movement with less code, but the assembled Windows application did not move under its rendered titlebar. A draggable region also suppresses pointer events, so it cannot serve as a fallback around the failed hit test.

**Attach pointer movement to the titlebar container.** This uses less markup, but it couples window movement to any future titlebar content and makes every interactive descendant responsible for stopping propagation. The dedicated empty element keeps the movable and interactive layers separate.

## Consequences

The desktop wrapper preserves the customized titlebar and provides one full-width drag target beneath the caption buttons. Pointer-driven movement does not inherit Windows edge snapping, and dragging a maximized window restores it before movement. Desktop acceptance tests the assembled application rather than inferring movement from CSS or service startup alone. The high-frequency coordinate messages are limited to the active main-window gesture; the renderer and main process retain a small window-control bridge that a native frame would not require.
