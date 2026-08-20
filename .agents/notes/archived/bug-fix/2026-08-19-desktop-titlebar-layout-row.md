# Agent Note: Desktop titlebar owns a layout row

Status: implemented
Archived: 2026-08-20

English | [中文](2026-08-19-desktop-titlebar-layout-row.zh.md)

## Problem

A frameless Windows titlebar rendered as a fixed overlay while AppFrame compensated with top padding. The titlebar, column headers, shell overlays, and resize handles consequently occupied independent coordinate systems, so interactive regions could overlap and column geometry did not establish the titlebar boundary. The theme presenter also supplied a computed `rgb(...)` background while the local Electron wrapper accepted only hexadecimal input, leaving the BrowserWindow backing color white under dark content.

## Decision

AppFrame owns desktop chrome as layout geometry. When the preload exposes Windows window controls, the frame assigns a 40px first grid row to `WindowControls`; the sidebar, conversation, details, shell overlay, and resize handles occupy only the second row. Without that bridge the first row resolves to zero, preserving the browser layout. Only the titlebar is an Electron drag region, and its caption-button group is the explicit no-drag region.

The optional preload capabilities share one internal TypeScript declaration used by the frame, window controls, and theme presenter. Theme application continues to derive the titlebar fill and BrowserWindow backing color from the computed body background. The desktop wrapper normalizes the computed `rgb(...)` value to the hexadecimal form accepted by its window background operation.

## Verification

Component tests cover browser omission, the desktop row reservation, all three caption actions, maximize-to-restore presentation, listener disposal, and theme color forwarding. The existing AppFrame suite continues to cover sidebar and details concession, collapse, resize, and drag behavior with the titlebar row present or absent.

## Alternatives considered

**Keep the fixed titlebar and compensate every surface.** Padding the frame and separately offsetting overlays and handles duplicates one boundary across unrelated selectors; adding more interactive headers would reopen the same overlap.

**Use native titlebar overlay controls on Windows.** This removes the custom caption buttons but does not make the titlebar a content-layout row, and it reintroduces platform-owned spacing and color behavior that the frameless shell is intended to control.

## Consequences

Desktop chrome and application content have one grid-defined boundary, so expanding or resizing columns cannot place content under the caption buttons. Plain browsers retain their existing three-column dimensions. The frame carries one desktop-only CSS variable and data attribute, and the local desktop wrapper must keep its preload bridge synchronized with the internal browser declaration.
