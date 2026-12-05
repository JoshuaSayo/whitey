# Testing

## Automated

| Suite | Command | What it covers |
|---|---|---|
| Unit (Vitest) | `npm test` | Copy/paste payloads, new ids and groups, paste offset, pasted-text cleanup; eraser segment/disk math and stroke splitting, whole-stroke mode, protected notes and filled shapes, fast-path erasing; bounds and hit tests; lasso rule; translate/scale; group/ungroup/order/delete/duplicate; undo/redo history; document round trip, invalid-item dropping, newer-format rejection, migrations (1 → 2); picture and text layers (bounds, hit tests, lasso, move/scale, never erased, duplicate), unsafe picture names dropped, embedded-picture validation; autosave debounce, max-wait, retry after failure, periodic snapshots, read-only mode |
| UI (Playwright, Chromium) | `npm run e2e` | Real editor in a browser with the storage stand-in: drawing and reload, zoom keeps vector data, precise and whole eraser with undo/redo, lasso select + labeled Group/Ungroup buttons + move + resize + undo, grouping a shape with a drawing, Layers panel (select, group, ungroup one member, drag-restack, Overlapping), sticky notes (create, edit, tap-outside, double-tap edit, recolor, delete), shapes and send-to-back, pin persistence, damaged-board recovery, newer-format read-only protection, fit to content; welcome tour (try-it steps advance by themselves, Back/Next, clear practice drawings + undo, skip with button or Esc, not shown again, replay from Help, every step's card at 1236/900/600 px wide keeps its buttons inside and stays clear of the highlight ring and the toolbar); update pop-up (waits until she stops drawing, release notes as a list, Update later keeps the pill and does not nag again in the session, the pill reopens it, Windows notification only when Whitey is in the background, Update now backs up and installs, using a pretend update in the browser stand-in); Help guide (F1/?/menu, search, empty state, Show me where, Try it, shortcuts list, typing in search doesn't trigger shortcuts); pictures and text (paste a picture: selected layer, saved by reference, reload, undo; repeated paste offset; pasted text layer, double-tap and Edit text editing, recolor, empty text removed, undo; Office-style text+picture clipboard pastes text; keyboard Ctrl+C/V/X with new ids and groups, cascade, cut and paste back; picture keeps proportions from a side handle, text rewraps from a side handle; drop a picture file; Layers names; "Save a copy" carries pictures and opens complete in a fresh profile) |
| Rust | `cd src-tauri && cargo test` | First run, atomic save/load, previous copy refresh, quarantine, backup naming/listing/pruning, path-traversal rejection, picture store (write once, read back, bad names and sizes rejected) |
| Lint | `npm run typecheck`, `cargo clippy -- -D warnings`, `cargo fmt --check` | Types and Rust lints |
| Windows build | CI job `windows-installer` | Builds the NSIS installer on `windows-latest` and uploads it as an artifact |

CI (`.github/workflows/ci.yml`) runs all of these on every pull request.

## Results log

- 2026-12-05 (development container, Linux): 27/27 unit tests, 9/9 UI tests (Chrome), 6/6 Rust tests, typecheck and clippy clean.
- 2026-12-05: Real Tauri debug build on Linux (WebKitGTK, virtual X display): app started, loaded a seeded board through IPC, made a `session-start` backup, accepted xdotool-driven pen strokes and a typed sticky note, autosaved to `workspace.whitey`, and wrote `settings.json`.
- 2026-12-05 GitHub Actions (PR #1, run 47463503291): web job (typecheck, 27 unit, 9 UI tests), Rust job (fmt, clippy, 6 tests) and Windows job all passed. The Windows job produced a 2 MB unsigned NSIS installer (`whitey-windows-installer` artifact). It has not been installed or run on Windows yet.

- 2026-12-05 (v0.1.1 branch, container): 27/27 unit, 14/14 UI tests (adds welcome tour and Help guide).
- 2026-12-05 (v0.1.2 branch, container): 36/36 unit (adds `isOneGroup` and the layer list: order, groups as one layer, drag-restack, overlap filter, labels), 19/19 UI (adds grouping a shape with a drawing from the labeled bar buttons, the Layers panel: list order, tap/Ctrl-tap select, group from the panel, open a group and ungroup one member, hover outline, drag to restack + undo, Overlapping tab, Help/Layers exclusivity). Layers and tour tests passed 4 repeated runs.
- 2026-12-05 (v0.1.3 branch, container): 50/50 unit (adds picture/text layers, format 1 → 2, asset names, embedded pictures, copy/paste helpers), 28/28 UI (adds 9 pictures-and-text tests; keyboard Ctrl+C/Ctrl+V round trip in headless Chromium, including the private Whitey clipboard type), 8/8 Rust (adds picture store tests). Not covered: the real Windows clipboard (Snipping Tool, browsers, Office), WebView2 raw-bytes IPC, pen double-tap on text.
- 2026-12-05 (v0.1.4 branch, container): Josh reported tour overlaps on Windows (Next button outside the card). Reproduced at every window size: Next stuck out 34px (13 dots plus three buttons no longer fit one row since the Layers step was added), the pulsing ring touched the card by 2px, and below 669px the card covered the wrapped toolbar. New UI test fails on the old code and passes with the fix. Josh then asked for update pop-ups: 2 new UI tests; 31/31 UI, 50/50 unit, 8/8 Rust. Not covered: a real Windows toast (needs the installed app), and the first pop-up will only appear for the update after v0.1.4.
- 2026-12-05 GitHub Actions: v0.1.1 release run 47467658015 built a signed draft (setup.exe, .sig, latest.json). Feed signature key id matches the committed public key; the feed's asset URL downloads the installer with `Accept: application/octet-stream`, which the updater sends.
- 2026-12-05 (Josh's Windows 11 PC, first real Windows run): installed v0.1.0 from the published release (per-user, no admin prompt). After v0.1.1 was published, the running v0.1.0 found it, "Install and restart" was clicked, Whitey wrote a `before-update` backup, downloaded and verified the update, installed it and reopened as 0.1.1 (file version 0.1.1), and the welcome tour started on first launch. Settings were kept. Not covered: the board was empty, so keeping drawings across an update, the pin and window size were not checked in this run.

## Manual checks on her PC

Not yet done. Use this list on the Windows PC with the XP-Pen, after installing from the CI artifact or a release:

1. XP-Pen driver: Windows Ink enabled. Draw slowly and quickly with light and heavy pressure: lines get thicker with pressure, no gaps, no doubled strokes, no lag.
2. Hover the pen without touching: nothing is drawn. Lift and touch repeatedly: no stray dots.
3. Flip to the eraser end (if the pen has one): it erases while held, and the pen tool comes back after.
4. Press the lower barrel button while dragging: the board pans instead of drawing (depends on driver mapping).
5. Zoom with Ctrl+wheel and with the zoom buttons; write zoomed in; zoom out: ink is crisp at all levels.
6. Lasso a word and a note together, move, resize from a corner, group, click away, click one part: the whole group selects.
7. Add a sticky note, type, click away; double-click with the lasso to edit again.
8. Pin (pushpin button): open a browser over Whitey; Whitey stays visible on top and typing in the browser is not interrupted. Unpin: Whitey goes behind normally.
9. Minimize the browser and other apps: Whitey is still there with the same view.
10. Resize and move the window, pin it, close Whitey with the X, reopen: same board, view, window size/position and pin.
11. Turn off Wi-Fi, start Whitey: everything works; Menu > Check for updates shows a gentle message.
12. Check `Documents\Whitey\backups` has snapshots; Menu > Restore from a backup lists them.
13. First start: the welcome tour appears; try each step; "Clear them" removes practice drawings. Help (book button / F1) opens; "Show me where" points at the right button.
14. On each release, run the update test in [RELEASING.md](RELEASING.md#testing-an-update-end-to-end) with a drawn board.
15. Layers: lasso a shape and a drawing and tap the purple Group; open Layers, tap rows with the pen, drag a row up and down with the pen, open a group and pick one item. With a full page of handwriting, scrolling the list stays smooth.
16. Pictures and text: take a screenshot with Windows + Shift + S and press Ctrl+V in Whitey; copy a picture in Edge/Chrome ("Copy image") and paste; copy a few words from Word or a web page and paste (a text layer, not a picture); drag a JPEG from Explorer onto the board; Menu > Add a picture. Resize each from corners and sides, double-tap the text with the pen, change its color, Ctrl+Z each paste. Close and reopen: pictures are still there and `Documents\Whitey\assets` holds their files. Save a copy, open it on a board without those pictures: they appear.

Record results here with the date, Windows version, XP-Pen model and driver version.
