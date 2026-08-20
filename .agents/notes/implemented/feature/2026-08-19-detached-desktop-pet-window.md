# Agent Note: Detached desktop pet window

Status: implemented

English | [中文](2026-08-19-detached-desktop-pet-window.zh.md)

## Problem

The installed `dsh-pet` client renders its companion as a fixed-position React portal under the Web document. Its drag coordinates are clamped to `window.innerWidth` and `window.innerHeight`, so the companion cannot leave the main BrowserWindow and disappears when that window hides. Increasing z-index or changing CSS positioning cannot cross an operating-system window boundary.

## Decision

The Windows desktop wrapper owns a second frameless, transparent, always-on-top BrowserWindow whose bounds are the union of every connected display. It loads the normal local Web composition with a pet-window query marker, preserving the installed plugin's host API, selected sprite, animation tracks, interactions, settings, and persisted right/bottom coordinates. Its preload hides every non-pet node and leaves the plugin's global root, portal, bubbles, panel, and summon button visible. The main-window preload suppresses the duplicate embedded pet.

The overlay ignores mouse input by default so transparent pixels pass clicks and wheel input to the application below. Forwarded pointer movement enables hit testing only while the pointer is over the pet portal or summon button and restores pass-through after it leaves. The renderer remains focusable for rename input and keeps background throttling disabled so animation and polling continue while the main window is hidden to the tray. Clicking a session bubble raises the main window. Display add, remove, and metrics events resize the overlay to the current virtual desktop; application exit closes both windows. A pet-window load failure destroys only that window and does not prevent the main application from loading.

## Verification

An isolated Electron run exposes one normal page and one `dsh-pet-window` page. The normal page reports both pet nodes as `display: none`; the pet page reports a transparent body, a `2560×1392` viewport matching the active virtual desktop, and one visible interactive pet surface. Every other body child, including third-party global sidebar overlays, reports `display: none` and has no layout box. Pointer probes report pass-through outside, interaction over the pet, and pass-through again after leaving. A drag moves the surface from x=2280 to x=1486, persists the new host coordinates, and restores the original coordinates after the check. Sprite background frames continue advancing in the detached renderer.

## Alternatives considered

**Keep the pet in the main Web document.** CSS can move and layer an element only inside its BrowserWindow, so it cannot satisfy desktop-wide placement or survive the main window hiding.

**Use a small transparent window that follows the sprite.** Resizing and moving that window on every drag step reduces transparent-area cost, but bubbles, rename UI, hover panels, and multi-session stacks can extend beyond its bounds and be clipped. It also requires translating every plugin-local coordinate and reacting to content-size changes.

**Reimplement the pet in a local Electron page.** A minimal page would avoid loading a second Web renderer, but it would duplicate the third-party plugin's animation sequencing, host polling, interactions, settings, localization, and future pet-manifest changes.

## Consequences

The companion remains visible and draggable above other applications even when the main window is hidden. Browser deployments keep the plugin's original in-page behavior. The desktop wrapper pays for one additional renderer and one virtual-desktop-sized transparent surface. Pet isolation intentionally depends on the plugin's stable `data-dsh-pet-root`, summon marker, portal z-index, and sprite button; an upstream change to all of those identifiers requires updating both preloads.
