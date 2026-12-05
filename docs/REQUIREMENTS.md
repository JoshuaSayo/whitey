# Requirements and assumptions

Source: Josh's brief (2026-12-05). This is the working summary; the brief is authoritative.

## Must have (v1)

- Infinite canvas, smooth pan/zoom, no page bounds; strokes and shapes stored as editable vectors.
- Pen with a few widths and a small curated palette; pressure, eraser end and barrel button when the driver exposes them; works with a mouse.
- Real eraser (removes strokes or segments), undo/redo for draw, erase, move, resize, group, edit.
- Lasso select; move, resize, delete, group, ungroup; sticky notes; rectangles, ellipses, lines, arrows; front/back ordering (since 0.1.2 by dragging in the Layers panel or Ctrl+] / Ctrl+[, see DECISIONS D11).
- Normal window that stays open, plus a visible pin for always-on-top; remember mode, size, position; never steal focus.
- Calm, distinctive UI, canvas-first, compact toolbar, clear states, readable tooltips, stylus-sized targets; icons in the spirit of Xournal, licensing respected.
- Local-first, offline, no account. Autosave, restore content and view, manual save/open, recoverable backups, documents separate from install files, versioned format with migrations.
- Real auto-update via GitHub Releases with signature verification, release notes, consent before install, no secrets in the app.

## Added after v1 (her feedback and Josh's requests)

- 0.1.2: labeled Group/Ungroup and a Canva-style Layers panel (DECISIONS D11).
- 0.1.3: paste pictures and text as their own layers, copy/cut/paste on the board, each paste undoable with Ctrl+Z (DECISIONS D12).

## Not in scope (v1)

Illustration-suite features, animation, collaboration/cloud, transparent screen annotation, click-through overlays, wallpaper replacement, desktop widget mode (assessed separately, see DECISIONS D8).

## Assumptions

- Windows 10/11 x64 with WebView2 (preinstalled on current Windows). Not tested on other platforms, though the code is cross-platform.
- XP-Pen model unknown; pen input via Windows Ink (driver default).
- One board is enough to start; files can be saved/opened for more.
- Repository stays public so the update feed needs no token.
- Josh handles releases; she only installs and accepts updates.

## Acceptance criteria status

| # | Criterion | Automated | Checked manually here | Still needs her PC + XP-Pen |
|---|---|---|---|---|
| 1 | Draw with mouse/pen on infinite canvas, zoom, strokes remain vectors | UI test: mouse strokes saved as point data, unchanged by zoom; reload keeps them | Drew in Chrome and in the real Tauri app (Linux, virtual display) | Pen pressure, feel and latency with the XP-Pen; Windows build |
| 2 | Erase, undo/redo, lasso, move, resize, group, ungroup | Unit tests (eraser splitting, lasso, transforms, grouping, history) + UI tests for each | Screenshots in Chrome | Pen eraser end and barrel button |
| 3 | Sticky notes and organizing shapes | UI tests: add/edit/recolor/delete note; rectangle + arrow, send to back | Typed a note in the real Tauri app | Ink Free font on Windows |
| 4 | Normal and always-on-top modes, stays available when others minimize | UI test: pin state toggles and persists (browser stand-in) | None: pinning needs a real window manager | Pin above other apps, no focus stealing, size/position restored |
| 5 | Close/reopen without losing work; offline | UI tests: reload restores board + view; damaged file recovery; newer-format protection. Rust tests: atomic save, previous copy, backups, quarantine | Real Tauri app saved to disk through IPC and made a startup backup | Closing via the window's X on Windows (final save hook) |
| 6 | Receive and install an update without losing documents/settings | Windows installer build in CI (unsigned); signed release builds | v0.1.0 to v0.1.1 on Josh's Windows PC: found, verified, installed, reopened as 0.1.1 with settings kept and a before-update backup (board was empty) | Repeat with a drawn board, pin and resized window on her PC (RELEASING.md) |
