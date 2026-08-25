# Agent Note: Draggable themed Windows titlebar

Status: implemented

English | [中文](2026-08-25-draggable-themed-windows-titlebar.zh.md)

## Problem

The Windows desktop wrapper needs a titlebar that remains visually continuous with the selected DSH skin and reliably moves the window. A native frame restores operating-system caption behavior but replaces the customized appearance and consumes additional vertical space. Assigning the drag region to the titlebar container also makes movement depend on implicit stacking between the container and its interactive children.

## Decision

The Windows main `BrowserWindow` is frameless and movable. Its preload publishes the optional window-control bridge, and AppFrame reserves a 40px first row for the existing theme-matched caption buttons. A dedicated absolutely positioned element covers the complete row with `app-region: drag` and the prefixed Electron fallback; the caption controls sit above it and explicitly use `no-drag` in both forms. The main process handles minimize, maximize or restore, and close over IPC, and emits maximize state so the renderer selects the correct icon. The existing close listener continues to hide the application to the system tray.

macOS and Linux retain their hidden-titlebar options. The detached pet remains a separate frameless transparent window with a distinct internal title so desktop acceptance can select the main window without targeting the virtual-desktop overlay.

The desktop option test pins the frameless Windows configuration, the component test pins the dedicated drag element and caption actions, and acceptance launches the real shortcut and verifies that dragging the rendered titlebar changes the captured main-window origin while the Web service remains online.

## Alternatives considered

**Use the native Windows frame.** The [native-frame experiment](../../archived/bug-fix/2026-08-24-native-windows-titlebar.md) delegated movement, drag-to-restore, snapping, and caption controls to Windows. It lost because the operating-system titlebar does not follow the selected DSH skin and reduces the Web content area.

**Make the titlebar container itself draggable.** This uses less markup, but its drag hit testing depends on descendants consistently overriding the parent's region. A dedicated drag element makes the movable area and the interactive layer explicit.

**Move the window from pointer events over IPC.** Application-owned pointer movement would duplicate operating-system restore, snapping, scaling, and multi-display behavior and would add a privileged IPC path solely for geometry.

## Consequences

The desktop wrapper preserves the customized titlebar and provides one full-width drag target except where caption buttons intentionally override it. Window movement still depends on Chromium's draggable-region implementation, so desktop acceptance tests the assembled application rather than inferring movement from CSS or service startup alone. The renderer and main process retain the small window-control bridge that a native frame would not require.
