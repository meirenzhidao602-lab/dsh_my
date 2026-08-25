# Agent Note: Native Windows titlebar for the desktop wrapper

Status: implemented
Archived: 2026-08-25

English | [中文](2026-08-24-native-windows-titlebar.zh.md)

## Problem

The Windows desktop wrapper removed the operating-system frame and depended on one renderer-owned CSS drag region. A loaded application could expose working caption buttons while its titlebar did not provide reliable window movement, including the native drag-to-restore behavior from maximized state. Successful Web service startup did not establish that the desktop window remained operable.

## Decision

The Windows main BrowserWindow explicitly enables `frame` and `movable`. Its preload does not publish the optional frameless-window control bridge, so AppFrame allocates no renderer titlebar row and the Windows frame owns dragging, drag-to-restore, edge snapping, minimize, maximize, restore, and close. The existing close listener still converts native close into hide-to-tray while the application is running. macOS and Linux retain their existing hidden-titlebar options, and the detached pet remains a separate frameless transparent window.

The platform option resolver is a pure module covered by the desktop test command. The detached pet keeps a distinct internal window title so desktop acceptance can select the returned main window without targeting the virtual-desktop overlay. Acceptance launches the real shortcut, opens the native system menu, confirms that Move is enabled, and changes the captured window origin through the operating-system move command while the service remains online.

## Alternatives considered

**Retain the CSS drag region.** This preserves a theme-matched custom bar, but window movement continues to depend on renderer composition and does not inherit all Windows caption behavior.

**Implement pointer-driven movement over IPC.** This can reproduce basic movement, but it duplicates Windows restore, snapping, scaling, and multi-display behavior in application code.

## Consequences

Windows supplies a reliable movable titlebar and standard caption behavior. The titlebar follows the operating-system theme instead of the selected DSH skin, and its native height reduces the Web content area slightly. The renderer-owned titlebar capability remains available to other shells that explicitly expose its optional bridge.
