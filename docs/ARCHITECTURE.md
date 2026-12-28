# Whitey architecture

## Requirements in one paragraph

Whitey is a personal, offline infinite whiteboard for one person on a Windows PC with an XP-Pen tablet. It needs smooth vector ink (pressure where available), a real eraser, lasso selection with move/resize/group, sticky notes and simple shapes, undo/redo for all of it, a window that can be pinned above other apps and remembers its size, position and mode, reliable autosave with backups, and in-app updates that install only with her consent. Full list and acceptance status: [REQUIREMENTS.md](REQUIREMENTS.md).

## Stack decision

| Option | Stylus & drawing | Vector canvas | Native window (always-on-top, state) | Size / memory | Packaging & updates | Verdict |
|---|---|---|---|---|---|---|
| **Tauri 2** (Rust shell + system WebView2, TypeScript UI) | Pointer Events in WebView2 report pen pressure, eraser end and barrel button through Windows Ink; coalesced events for high-rate samples | Canvas 2D with cached `Path2D` per stroke; full control of the data model | First-class: `setAlwaysOnTop`, window-state plugin, single-instance plugin | ~10 MB installer, uses the WebView2 already on Windows 10/11 | Official updater plugin with mandatory signature verification, NSIS installer, GitHub Releases with a separate Tauri signing job | **Chosen** |
| Electron | Same Chromium pointer events | Same | Good | ~90 MB install, ~150 MB+ RAM | `electron-updater` is mature | Works, but much heavier for a small always-open app |
| WPF / WinUI 3 (.NET) | Best native ink (`InkCanvas`, WinTab via third-party) | InkCanvas is good for ink, weaker for mixed objects/infinite canvas | Excellent | Medium | Velopack/MSIX; fine | Strong for ink, but slower to build a custom infinite canvas, and cannot be built or tested in this Linux environment |
| Qt (C++/PySide) | QTabletEvent incl. WinTab | QGraphicsView is capable | Good | Medium | No standard updater; more release plumbing | More work for the same result |
| Plain web app / browser tab | Same pointer events | Same | **No** always-on-top or window control | n/a | n/a | Rejected: the brief excludes a browser tab |

Why Tauri wins here: the riskiest needs (pinning, remembered window state, a single instance, signed updates, an installer) are built-in plugins; WebView2's pointer events are a well-trodden path for pen input on Windows; the app stays small enough to leave open all day; and the whole UI and document logic can be unit- and UI-tested headlessly. The main tradeoff is that pen input goes through Windows Ink rather than WinTab, so pressure depends on the XP-Pen driver's "Windows Ink" setting (see [KNOWN_ISSUES.md](KNOWN_ISSUES.md)).

## Layers

```
src/                      web layer (runs in WebView2)
  model/                  pure document logic, no DOM: unit-tested
    types.ts              Item = Stroke | Shape | Note | Image | Text | Link, View, WhiteyDocument
    geometry.ts           bounds, hit tests, lasso test, translate/scale/rotate (turned boxes keep `rot`), flip, pickable (not hidden or locked), link buttons
    erase.ts              precise (cut) and whole-stroke erasing
    fill-area.ts          the fill bucket's search: from a tap to the outline of the area, or every closed area in a loop, on a grid (D134, D143)
    night.ts              Night paper: which colors can be read on a paper, what is under a point, making lost ink light or dark (D137)
    smudge.ts             the smudge tool: smearing pixels, what a drag takes along, cutting the smeared cells out (D135)
    covers.ts             study covers on pictures: reading them, which one is under a point (D141)
    cut.ts                the parts cut out of an item: hit tests, moving along, reading from a file
    operations.ts         group/ungroup, z-order, delete, duplicate
    layers.ts             layer list for the Layers panel (groups and runs of strokes as one layer), drag-restack, overlap filter
    text.ts               text styles: size steps, bold/italic/align/color patches, what the text bar shows
    marks.ts              styles on part of a text box: splitting lines at them, merging, repair (D131)
    style.ts              copy and paste style: what each kind of item gives and takes (D122)
    shift.ts              shift the colors of several items together (D129)
    repeat.ts             where the copies of a repeated drawing go, and the board with them (D129)
    outline-shape.ts      the edge of closed shapes: free-form outlines and their holes, smooth curves, round corners, how far a shadow falls (D126, D138)
    combine.ts            joins closed shapes or cuts them out of each other, with polygon-clipping (D138)
    excalidraw.ts         reads Excalidraw drawings, libraries and Obsidian notes, and turns their elements into items (D126)
    handwriting.ts        her handwriting fonts: the characters to write, their outlines (D127)
    hand-look.ts          the random look of text in one (seed, neat to messy); no libraries, because board files load it
    handwriting-file.ts   writes that as a TrueType file and reads the strokes back from one
    history.ts            snapshot undo/redo
    document.ts           versioned format, validation, migrations, serialize
    assets.ts             picture file names (content hash + extension), embedded-picture validation
    paste.ts              copy/paste payloads, fresh ids, paste offset, pasted-text cleanup
    find.ts               Find on the board: matching (case/accent-insensitive), reading order, stepping
    ink-text.ts           build a text box or map topics from reviewed lines as one immutable edit
    ink.ts                handwriting for Find and conversion, strokes grouped into lines, scaled for the recognizer, forgiving matching
    recent.ts             Recent boards list (newest first, last 8), settings cleanup
    summary.ts            what a board/backup holds, in words; backup reasons
    export.ts             export options, regions (board/selection/screen), pixel limits, file names
    pdf.ts                PDF with a JPEG per page (hand-written, no library)
    pdf-text.ts           invisible text over those pictures: fonts, letter codes and placement
    straighten.ts         hold to straighten: a rough stroke recognized as a line, arrow, box, ellipse or triangle
    steady.ts             Steady lines: smooths a stroke while it is drawn (pulled string + easing, ends at the lift point)
    snap.ts               Edge, center and equal-gap guides for one drag
    shape-label.ts        Pure label wrapping and sizing, with measurement supplied by the renderer
    ink-shape.ts          One-stroke outline recognition and preview conversion
    insert-step.ts        Preflight a connector split with an optional Make Room plan
    board-frames.ts       non-clipping named sections, membership, slide fits and same-board destinations
    tidy.ts               layout of movable units with group, panel and map constraints
    ideas.ts              reviewed lines and sticky note creation
    task-board.ts         To do / Doing / Done: making the columns, finding them by title, adding cards (D142)
    dates.ts              dates in words, and every date on a board, soonest first (D142)
    reminders.ts          reminders: which are due, the time to suggest (D142)
    habits.ts             what is counted: menu commands, the usual reminder time, offers let pass (D142)
    continue-pattern.ts   the next piece of an even row (D142)
    practice-copy.ts      isolated reference and learner stroke transforms
    routing.ts            spatial index, connector detours and label clearance
    spots.ts              Spots (saved places): names, view for a spot, reorder, which spot is on screen
    pens.ts               My pens: the three saved pen/highlighter presets
    replay.ts             local time-lapse deltas, validation, layer replay and seeking
    framing.ts, gif.ts    overview projection and a looping GIF writer
    pen-controls.ts       local defaults and validation, pressure response, button mapping and lasso filters
    keybinds.ts           keyboard shortcuts: actions and default keys, reading key presses and mouse side buttons, her changes, clashes, reserved keys
    prefs.ts              Preferences values with defaults: save timing, backup interval, mouse wheel (scroll or zoom)
    color.ts              color math: hex, RGB, HSL, HSV, contrast; imports nothing, the build uses it too
    palettes.ts           color palettes (1-8 colors), whole-palette shifts, note tints, color names, the eyedropper's pick
    dash.ts               dashed lines: dash/gap lengths, cutting a freehand stroke into dashes that keep their pressure
    toolbar.ts            her toolbar: button order, hidden buttons, side, phone dock and fade; dividers between kinds of buttons
    brushes.ts            the brush recipes, her brushes, where stamps and nib shapes go along a stroke (D108)
    brush-files.ts        reads Photoshop .abr and Procreate .brush/.brushset files (D109)
    archive-extras.ts     My Stuff, scripts and preferences inside a backup, and when to suggest one (D110)
    update-schedule.ts    when to look for updates again (D111)
    archive.ts            back up all boards: the list inside the file, the plan for restoring beside existing boards, links to new ids
    tabs.ts               boards in tabs: the tab list (tabs.json), board ids, add/close/reopen/rename/move, rebuilding a lost list
    tab-groups.ts         tab groups: a folder's open tabs kept together, moving tabs past groups, group colors (D124)
    directory.ts          the Boards list: every board by folder, stars, put away, folder names (D115)
    templates.ts          New board templates (story planner, webtoon episode, character sheet, mood board, timeline, task board, fic planner in archive style)
    changelog.ts          Menu > Release notes: reads the CHANGELOG.md bundled with the app into versions and bullets
    fonts.ts              fonts for text boxes: Whitey's five, her font files (names, checks, the font's own name), CSS font stacks
    links.ts              web links: clean http(s) addresses, site names and kinds, oEmbed addresses, reading a page's title and preview picture, link card sizes
  editor/
    editor.ts             editor state (items, selection, tool, view) + commands
    recording.ts          committed steps, recording size and serialized per-board saves
    input.ts              pointer/wheel gestures -> editor operations
    camera.ts             screen <-> world transforms, zoom, fit, two-finger pinch
    autosave.ts           debounced saving + periodic backups, to the board on screen
    assets.ts             AssetStore: stores pasted pictures, decodes and caches bitmaps for drawing
    svg.ts                turns an SVG file into a picture when it is added, after checking it (D141)
    gifs.ts               plays the GIFs on screen with ImageDecoder (D141)
    fonts.ts              FontStore: loads Whitey's bundled fonts and hers (FontFace), her font list, missing fonts, fonts in copies and SVGs
  assets/fonts/           Lora, Inter, JetBrains Mono, Caveat (variable WOFF2, Latin + Latin Extended) and OFL.txt, their license
    ink-index.ts          InkIndex queues background Find and explicit selection reads on the same device reader
  render/renderer.ts      two canvases: board (items) and overlay (live ink, lasso, selection, find marks)
  render/fill.ts          fill bucket: draws the lines into that grid, places the color or recolors what was tapped
  render/on-paper.ts      which paper is being drawn on, for the canvas and for SVG (D137)
  render/smudge.ts        smudge tool: the copy of the drawing that is smeared, the picture made from it, erasing smudges
  render/text-layer.ts    which typed words show in a PDF page, and where (text-probe.ts catches them as they are drawn)
  render/export.ts        PNG/JPG/PDF via an offscreen canvas with the same drawing code; SVG writer
  ui/                     toolbar (desktop bar on any side, phone dock, + Add / More sheets, Customize toolbar), context bar, dialogs, icons, shortcuts,
                          ink-text.ts (review handwriting, alternatives and map destination),
                          tour.ts (first-run tour), manual.ts (Help guide), layers.ts (Layers panel, virtualized list),
                          clipboard.ts (Ctrl+C/X/V, drag-and-drop, the Picture tool's file picker),
                          find.ts (Ctrl+F bar, camera glide, found ring, Dates list), brain-dump.ts, brain-dump-ink.ts, date-words.ts,
                          reminders.ts (the bell, the offer, what shows when one is due), export.ts (Export dialog),
                          preview.ts (board pictures for backups, Recent boards, export)
                          minimap.ts (overview and Spot navigation), replay.ts and replay-export.ts (review and encoding)
                          quick-menu.ts and pen-settings.ts (radial shortcuts and test pad)
                          pointer-effects.ts (temporary presentation canvas)
                          spots.ts (Spots list), present.ts (Present mode: full screen, spots as slides)
                          preferences.ts (Preferences dialog: shortcuts editor, Colors, Toolbar), keymap.ts (the keys in effect),
                          colors.ts (the palettes in effect), color-wheel.ts (hue/strength wheel, brightness, hex),
                          tabs.ts (tab strip along the top or down the side, tab groups, New board picker, Recently closed),
                          boards-panel.ts (the Boards list: panel on wide screens, sheet on phones), backlinks.ts,
                          fonts.ts (font file picker, adding fonts with friendly messages); the text bar's Font list is in ui.ts,
                          steady.ts (Steady lines slider and the try-it pad in Preferences),
                          repeat.ts (drag an area to fill with copies of the selection),
                          links.ts (link cards: adding one, fetching its title and preview picture, opening links)
  platform/               the only code that touches the OS
    platform.ts           interface
    tauri.ts              desktop and Android implementation (IPC to Rust, plugins; Android uses the fs plugin for picked files)
    android-update.ts     Android updates: release feed, version check, APK download and installer via window.WhiteyAndroid
    habits.ts             habits and reminders in localStorage, on this device only (D142)
    browser.ts            localStorage stand-in for development and UI tests
  app.ts                  wires everything; tabs (switching, new board, closing), load/recovery per board, pin, updates
src-tauri/                desktop shell (Rust)
  src/storage.rs          atomic saves per board, previous copy, backups per board, quarantine, tab list, picture and font files: unit-tested
  src/archive.rs          back up all boards: packs, checks and unpacks the `.whiteybackup` ZIP one file at a time (D102)
  src/lib.rs              commands, plugins (single-instance, window-state, dialog, process, updater, autostart and Android fs)
  src/web.rs              link cards: fetch a page's head and its preview picture (http/https only, size and time limits), open links in the browser
  src/ink.rs, src/ink/win.rs  handwriting recognition for Find and Make it text via Windows Ink recognizer, in a process of its own (D144); on Android the Kotlin InkPlugin (ML Kit)
  src/ink/linux.rs, models/  the bundled Linux reader: draws a line of strokes, runs handwriting.onnx (rten), decodes the guesses
  gen/android/app/src/main/java/io/github/joshuasayo/whitey/InkPlugin.kt  ML Kit Digital Ink (English + Filipino), downloaded on request
  tauri.conf.json         window, bundle (NSIS, per-user), updater endpoint + public key
  capabilities/           default (all), desktop (pin, updater, window state, notification), mobile (fs)
  gen/android/            Android Studio project: insets, theme, release signing, UpdateBridge.kt for in-app updates (see ANDROID.md)
```

Drawing, document state, persistence, OS integration and updating are separate modules, but there is no framework or dependency-injection layer: the app is small enough that plain classes are clearer.

## Key design choices

- **Immutable items + snapshot history.** Every edit produces new item objects and a new items array. Undo stores the before/after arrays (references only), so drawing, erasing, moving, resizing, grouping, reordering, opening a file and restoring a backup are all undoable the same way. Render caches (`Path2D`, bounds, note layout) are `WeakMap`s keyed by item, so they invalidate automatically.
- **Two canvases.** The live stroke, lasso, eraser ring and selection handles draw on an overlay; the board only redraws when items or the view change. Items outside the viewport are culled by bounds.
- **Ink rendering.** Samples `[x, y, pressure]` include the local pressure response at drawing time; outlines are generated with `perfect-freehand` (MIT). Mouse strokes use uniform width, pen strokes use pressure. Stroke widths are chosen in screen pixels and stored in world units, so ink looks the same size on screen at whatever zoom she writes.
- **Eraser.** "Precise" mode intersects each stroke segment with the eraser disk and splits the stroke into the remaining pieces (true vector removal, no painting over). "Whole strokes" removes any stroke it touches. Shapes are removed when the eraser touches their outline. A shape that is only color, as the fill bucket makes, stays with "precise" and goes when "whole" touches the color. A smudge is a picture, so "precise" rubs its pixels out and stores it again when the pen lifts; sticky notes are never erased (delete them with the lasso) so brushing across a note can't destroy it. The eraser path is sampled every half-radius so fast motion leaves no gaps. A whole eraser drag is one undo step.
- **Touch screens (Android).** Two fingers pinch-zoom and pan; one finger draws until a pen is used, then pans; fingers near an active pen are ignored as palms. Phones get a bottom tool bar (upright) or a left rail (sideways). See [ANDROID.md](ANDROID.md).
- **Explore and Replay (D56).** A low-resolution overview draws visible items after navigation settles. Its viewport frame moves live and its transform stays fixed while dragging. The recorder sees committed changes before UI notifications are combined. It writes a separate version 1 file at `replays/<board id>.json` using atomic replacement. Drawings remain format 9. Replay uses the normal renderer on a separate canvas. GIF is local. Video uses Mediabunny with explicit timestamps when WebCodecs is available and a real-time MediaRecorder fallback on older engines. The video profile in `src/model/video.ts` supplies layout, dimensions, bitrate and frame rate to both the capability check and the encoder (D57). Only the export canvas grows to the output size.
- **QuickMenu and presenting (D55).** A stationary right click or default pen side tap opens the radial menu. Dragging pans. Three resting fingers released within 350 ms open the same menu when enabled. Pen controls live in settings. The active selection filter lasts for the session. Laser, Spotlight and Fading ink draw on a separate screen-space surface owned by the presenter.
- **Input safety.** One pointer drives a gesture at a time (extra pointers are ignored), the pointer is captured, a lost capture ends the gesture, temporary tools (Space-pan, pen eraser end) never change the selected tool, and a tap outside an open note only closes it.

- **Dialogue and lettering (D59).** Text items can carry validated lettering. The editor resolves tail links on the same immutable update as connectors. The painter draws text, borders and motion marks together. The reader indexes bounding boxes by height, loads thumbnails on demand and computes cuts in output pixels. Preview and export use the same plan. `src/platform/comics.ts` stores script drafts by tab ID and reusable artwork in separate IndexedDB stores on the device.
- **Panel layouts (D120).** `src/model/panel-rows.ts` holds the nine rows as corner points and finds the place for a new one. The same points draw the buttons in Comic tools. A placed row is ordinary panels.
- **Crop and panels (D58).** The pure model owns crop transforms, hit tests, panel membership, splitting, slice bounds and ZIP assembly. The renderer applies panel clipping in board space and crops in picture space. The reader uses the same drawing path for the visible viewport and each PNG slice. Only exports allocate full output surfaces. Picture decoding is queued and stale loads are ignored after board changes.

## Data and file format

- Location: `Documents\Whitey\` (separate from the per-user install in `%LOCALAPPDATA%\Whitey`, so updates and reinstalls never touch it). Settings (pin, tool, color) are in `%APPDATA%\io.github.joshuasayo.whitey\settings.json`; window size/position are stored by the window-state plugin in the same folder.
- Android and Flatpak use the platform app data folder plus `boards`. Flatpak sets XDG directories inside the per-user installation profile. The document portal grants the chosen file. Use the same temporary write, sync and replacement routine as native desktop. The test-only data override keeps the existing priority. Unpackaged Linux installations keep their existing Documents path.
- **Boards (v0.1.16, D31):** tab 1 ("My board", id `main`) is `workspace.whitey`; every other board is `boards\<id>.whitey` with its own `.previous.whitey`. `tabs.json` lists the open tabs (id, name, a small JPEG), the one on screen and every closed board (`away` when put away). Board files no list knows are added at start (D115). Board files are never deleted when a tab closes. Only the board on screen is loaded; the others keep their Undo steps, and after 5 minutes nothing else (D125).
- `workspace.whitey` (and each board file): JSON, `{ "format": "whitey", "version": 19, "items": [...], "view": {...}, "meta": {...}, "look"?: {...}, "spots"?: [...] }`. Coordinates are rounded to 0.01 world units. Version 2 (v0.1.3) added `image` and `text` items; version 3 (v0.1.5) added optional `bold`, `italic` and `align` on text items; version 4 (v0.1.12) added optional `hidden`, `locked`, `highlight` (strokes) and `rot` (turned boxes) on items, and the board's `look` (background pattern and paper color, left out when default) and `spots` (saved places). Version 5 (v0.1.14) added `dash` and `opacity` and made note colors real colors (D29); version 6 (v0.1.18) added `font` and `fontName` on text items (D34); version 7 (v0.1.22) added `link` items (link cards: `url`, `title`, `by`, `preview`), `link` on notes, text, pictures and shapes, and `flipX`, `flipY` and `opacity` on pictures (D49). Version 8 (v0.1.23) adds optional connector data to lines and arrows (D51). Existing shapes keep their previous behavior. Version 9 (v0.1.24) adds optional topic data to sticky notes (D53). The renderer derives branches and folded visibility from the tree. Version 10 (v0.1.29) adds optional normalized image `crop`, rectangle and ellipse `panel`, and child `panelId` and `bleed` fields. Migration leaves all existing shapes ordinary. The model resolves frame references in memory after each change (D58). Version 11 (v0.1.30) adds optional text lettering and panel names. Copies remap balloon links and drop script placement IDs (D59). Version 12 (v0.1.31) adds editable pose references. A pose stores a rectangular transform, constrained joints, hand shape, optional linked wrist data, lighting, camera and guide settings. Versions through 11 migrate without creating any guides (D60). Version 13 (v0.1.32) adds an optional `anatomical: true` to a pose. Without it, the original guide and camera still render unchanged (D61).
- Versions 14–16 cover the drawing and board tools through v0.1.37. Version 17 adds optional `edge` and `sticker` on notes and images and `photo` on notes. The loader checks the side, sticker ID and asset name. Upgrading a version 16 board leaves all layers where they were (D68).
- Version 18 (v0.1.40) allows links to destinations in other local boards. Migration discards earlier unrecognized board targets. Portable copies omit links to other tabs (D72).
- Version 19 (v0.2.7) adds an optional `brush` on strokes: the id of one of Whitey's brushes, or a tip picture with its settings. Tips are kept in `assets\` like pictures. Older strokes are unchanged (D108).
- Version 20 (v0.2.8) adds optional `ends`, `thin` and `grainSize` to an imported tip, and new brush ids. Older strokes are unchanged (D113).
- Version 21 (v0.2.9) adds an optional `sketch` seed on shapes and connectors. `src/model/sketch.ts` holds the seed, and `hand-drawn.ts` turns it into lines and shading. Shapes without one stay clean (D114).
- Version 22 adds tables (D119), one item each: column widths, row heights and cells with their text exactly as typed. `src/model/table.ts` has the edits, the spreadsheet and Markdown reader and the repair of damaged ones. `src/render/table.ts` measures and draws them, with the same lines as shapes, and `src/ui/table.ts` has typing and the selection bar. `src/model/formula.ts` works out cells that start with `=` (D121): drawing, exports, Find and copying read `shownCells`, and adding, deleting or moving a row or column rewrites the formulas that point past it. `src/model/quick-math.ts` writes the formula for Total, Average and Count in the Table menu. `src/model/pen-cells.ts` finds which cell pen strokes belong to and turns the reader's guesses into numbers, and `src/ui/pen-cells.ts` has the offer and the list to check them (D123).
- Version 23 adds two optional things to shapes (D126): `paint`, a fill color of its own, and `outline` with `kind: "free"`, corners in 0..1 of the shape's box, joined by lines or a smooth curve. A shape with `paint` can have `width: 0`, no line. `src/editor/excalidraw-import.ts` stores an imported drawing's pictures and measures its words, and `src/ui/excalidraw.ts` has the library window.
- Version 24 adds an optional `hand` on text items in a handwriting font (D127): `seed`, `messy` (0 to 10) and, once words were added or removed, `words`, a seed for each word. `src/render/handwriting.ts` lays out and draws those lines, `src/ui/handwriting.ts` is the writing window, and `src/platform/handwriting-draft.ts` keeps letters that aren't saved yet.
- Version 25 adds fourteen kinds of balloons (D129). Existing ones are unchanged.
- Version 26 adds an optional `marks` on text items (D131): character ranges, in order, with their own `bold`, `italic`, `color` or `back` (highlight). The renderer measures and wraps each part in its own style. `src/ui/text-editor.ts` is the box she types in, a `contenteditable`, because a textarea shows one style only.
- Version 27 adds `tex: true` on text items (D133): `text` is then LaTeX, and the box is as large as the equation. `src/render/equation-engine.ts` is the only file that imports MathJax. It turns LaTeX into outlines, and `src/render/equation.ts` loads it with the first equation, keeps the results and draws them on the canvas and in SVG. `src/ui/equation.ts` is the window to type in. Whatever draws a picture waits in `FontStore.whenReady`.
- Version 29 adds the paper `night` (D137). Items are unchanged: `Editor.inkAt` picks the color when something is drawn.
- Version 30 adds optional things to shapes (D138): `round`, how round the corners are from 0 to 1 of what fits; `shadow: true`; `holes` in an `outline`; and `at` on a connector, where along the line its label sits. Everything that draws or tests a closed shape takes its sides from `shapeLoops` in `outline-shape.ts`: the outer loop, then the holes.
- Version 31 adds optional things to pictures (D141): `covers`, boxes from 0 to 1 across the whole unflipped picture, and `still: true` for a GIF that was stopped. Which covers are open is kept in the renderer and never saved.
- **GIFs** are painted in the parts of the board where they are (`renderGifs` in `renderer.ts`): the usual painting code runs with a clip and only the items near them. Previews, exports and recordings use the first picture.
- Handwritten sums save nothing new on the board (D132). `src/model/sum-match.ts` reads a line of strokes by comparing shapes, `src/model/pen-sums.ts` picks the strokes that can be a sum and works it out with `formula.ts`, and `src/ui/pen-sums.ts` has the offer. The samples are in `src/assets/sums/`. The ones learned from her stay on the device (`src/platform/sum-samples.ts`). Numbers in tables use the same samples (`src/ui/hand-signs.ts`).
- Corrected words are kept outside the board too (D136): `src/model/corrections.ts` finds what was changed and applies it to the next reading, and `src/platform/word-corrections.ts` stores it.
- `assets\<sha256>.<png|jpg|gif|webp>`: pasted and dropped pictures, and link cards' preview pictures (`preview`). An image item stores only this name (`src`), so the board file, autosaves and the 60 backups stay small. Names are the SHA-256 of the bytes, so the same picture is stored once, and both TypeScript (`ASSET_NAME_RE`) and Rust (`valid_asset_name`) accept nothing but `hex.ext`, so a name can never leave the folder. Bytes cross the IPC bridge raw (Tauri `InvokeBody::Raw` / `ipc::Response`), not as base64. Pictures over 4096 px on a side are scaled down on paste; other types (BMP and the like) are converted to PNG. Unused pictures remain until a storage review confirms removal (D70).
- `fonts\<sha256>.<ttf|otf|woff|woff2>` (v0.1.18, D33): font files she added, named and kept like pictures (`FONT_FILE_RE` / `valid_font_name`). A text item stores `font` (a built-in id or this name) and, for her fonts, `fontName`. Her font list and the font new text starts in are in `settings.json` (`fonts`, `textFont`). Whitey's own four fonts ship inside the app.
- **Recent boards** (last 8 files opened or saved, with a tiny JPEG preview) and the last export choices live in `settings.json`, not in the board.
- "Save a copy as…" embeds the board's pictures as base64 in an `assets` map, and her fonts the text uses in a `fonts` map, so the copy opens complete on another computer; "Open a board file…" stores each embedded picture or font only if its bytes match its hash name, and adds the fonts to her list.
- **Files Whitey is started with** (D130, desktop): `lib.rs` keeps the paths from the command line, also from a second launch, and the web layer takes them with `take_files_to_open`. A tab made from such a file keeps the file's SHA-256 as `from` in `tabs.json`.
- `.whiteybackup` (D102): a ZIP with `whitey-backup.json` (version 1: board ids, names, thumbnails, stars, collections, which were closed), `boards/<id>.whitey`, `assets/` and `fonts/`. `src/editor/archive.ts` picks the best saved copy of each board and stores the chosen ones under free ids. The tab list is written last.
- Saves are atomic (unique file beside the destination, flush, rename). `workspace.previous.whitey` keeps a recent good copy (refreshed at most once a minute). `backups\` keeps the newest 60 timestamped snapshots per board (other boards' backups end in `~<id>.whitey`): at every start, every 10 minutes of editing, on Ctrl+S, before restoring a backup, upgrading the format or installing an update, and before editing a partly readable board. A snapshot with the same contents as the last one for the same reason takes its place (D144).
- **Recovery (D80).** Keep a partially readable board read-only until its original bytes have been backed up. Move unreadable files to separate `*.corrupt-*.whitey` paths before recovery. Try the previous save and then the newest intact backup for that board. A newer board format stays read-only. If the tab list or the required folder scan fails, leave the stored list alone.
- Migrations: `MIGRATIONS[n]` upgrades version n to n+1; they run in sequence on load, and the original is backed up first. "Save a copy as…" and "Open a board file…" use the same `.whitey` format.

## Window behavior

- **Normal mode** is an ordinary, resizable window. It stays open with its content and view when other windows are minimized or moved, like any app window.
- **Pinned mode** (pin button / Ctrl+T) calls `setAlwaysOnTop(true)`, which changes z-order without activating the window, so it never steals keyboard focus. The mode is restored at the next start.
- **Opening with Windows** is optional and off by default. Workspace > Preferences > General reads the OS setting. The desktop command in `src/lib.rs` uses `src/startup.rs` for current-user registration on Windows. `installer-hooks.nsh` checks for a matching legacy machine entry on uninstall. See [D17 and D89](DECISIONS.md).
- Size, position and maximized state are restored by `tauri-plugin-window-state`. A second launch focuses the existing window (single-instance), which also prevents two copies writing the same board. See the [temporary Linux migration](../src-tauri/vendor/tauri-plugin-single-instance/README.md).
- The `open_url` command accepts HTTP or HTTPS with a host. Desktop uses `open` with ShellExecute on Windows. Android checks the parsed scheme and host again before dispatching ACTION_VIEW.
- **Desktop widget / surviving Show Desktop (Win+D)** is a different capability and is not implemented. Windows hides normal and, as far as we know, pinned windows on Win+D; surviving it requires parenting the window into the desktop (`WorkerW`) or similar shell hacks that are fragile across Windows updates. See [DECISIONS.md](DECISIONS.md), D8 for the assessment and alternatives.

## Updates

On Windows, `tauri-plugin-updater` fetches `https://github.com/JoshuaSayo/whitey/releases/latest/download/latest.json` (the repository is public, so no token is needed or embedded). The update package is verified against the minisign public key in `tauri.conf.json` before it runs. Whitey checks 20 s after start and every 6 hours when online; failures are silent. When an automatic check finds an update, a pill appears in the status bar and the update window pops up (once per version per session, after 2.5 s without a tap or key press, never during a stroke, note edit, dialog or the tour) with the release notes as a list and "Update later" / "Update now". If the window is not focused or is minimized, the native `notify_update` command accepts a semantic version and shows a fixed Windows toast through `notify-rust`. Only "Update now" saves, backs up and runs the NSIS installer in passive mode, then relaunches. Release procedure: [RELEASING.md](RELEASING.md).

Before a desktop close or an update, check all pending boards, the tab list and any recording. If saving fails, pause the update. A desktop close requires an explicit choice to discard work. Linux builds omit Windows startup and update controls. The stable release supplies an x86-64 Flatpak. Installation under the existing user account and app ID preserves the private workspace. Windows and Android use the stable updater feed. Linux updates come from a signed Flatpak repository on GitHub Pages, rebuilt from the latest release each time one is published (D128).

### Anatomical references

`src/model/anatomy.ts` maps the angle controls to the bind spaces of two Innerscene rigs. It transfers the same finger transforms to the full figure through the wrist. The inverse kinematics loop calculates hand landmarks or body handles without skinning the mesh. `skin.ts` reads immutable bundled buffers on demand, blends weighted transforms and rebuilds normals for each posed surface. The regular drawing path in `src/render/pose.ts` uses the same depth buffer for preview, board, replay and export. Source files and the offline converter are documented in [ARTWORK.md](ARTWORK.md).

## Drawing and practice

- Dark mode (D137): `src/ui/theme.ts` sets `data-theme="dark"` on `<html>`, and `public/theme.js` does it before the first paint. The shared colors have dark values at the top of `styles.css`; `scripts/dark-css.ts` writes the rest while building. What lies on the board follows the paper instead: `data-paper="night"` and `--board`, set by `WhiteyUI.followPaper`.
- `src/ui/mainMenu.ts` generates grouped commands and search results from the same actions. The app routes menu and Help actions to the same tools.
- `src/model/academy*.ts` defines lesson paths, progress validation and transfer to ordinary ink. `src/platform/academy.ts` keeps device-local progress. The Academy dialog owns its temporary ink and demonstrations.
- `src/model/aids.ts` projects pressure samples and reflects strokes in board space. The input controller snapshots the ruler at pen down. `src/ui/aids.ts` projects the handles through the current camera. The board renderer applies guided fading only in its interactive pass.
- `src/model/posing.ts` solves endpoint constraints, suggests posture adjustments and builds paired scenes. The pose dialog owns session pins and its own history. Placed items use the existing pose and stroke types.

## Board editing and image sharing

- `model/frame-focus.ts` computes protected items once on entry. `Editor.interactionItems` feeds canvas picking, Layers and Select similar. The full scene stays available for persistence and output. The renderer dims the surrounding work in the screen pass. Transient edits, commits and in-place history replacements all go through the same membership check.
- `model/layers.ts` keeps row filtering separate from stack placement. On small screens the open panel makes the covered selection controls inert. The virtual list reuses its current scene index across open/close and clears it on board or scope changes.
- `model/frame-contents.ts` plans the optional attachment. `model/frame-pages.ts` applies the same visibility and measured bounds for the PDF preview and output. `Renderer.measuredText` preserves the rotated top edge for plain text and keeps balloons centered after a font change.

- `model/edge.ts` tucks an independent note or image by setting its side and hiding the original item. Its ID, position and picture asset stay with the board. Showing the layer removes its side. `ui/edge.ts` builds rails for the active board and owns the temporary peek and pin state. Returning, moving and editing use the editor's undo history.
- A note picture uses the existing local asset store. `model/assets.ts` includes it in portable copies, and the note renderer and SVG exporter reserve the same space above the text. A checklist tap must land below that picture.

- `model/make-room.ts` plans whole-item translations from a stable selection and a divider. `ui/make-room.ts` owns the preview. The renderer can reuse the original stroke cache during translation. Only Apply commits the plan.
- `editor/continue-connector.ts` replaces the latest matching free connector step when an endpoint becomes a new item. `ui/continue-end.ts` owns the transient choices. A cancelled or stale choice leaves the arrow alone.
- `model/checklist.ts` parses line prefixes. The renderer, SVG exporter, hit tests and list editor use the same text. A tap checks a box on release so moving the pointer can still start a pan.
- `model/board-frames.ts` derives the presentation sequence. `ui/frame-overview.ts` indexes membership once per dialog and paints thumbnails as rows enter the viewport. Search and navigation use existing Find and Back behavior.
- `ui/export.ts` renders the selected bounds. `platform/clipboard.ts` writes a PNG to the system clipboard or sends chunks to Android's `ShareBridge`. The native provider grants read access to a generated cache file through the system chooser. The bridge accepts neither paths nor destination apps.

## Reliability on large boards

- The renderer uses the immutable items array as its cache key. After a second frame with the same large scene, `model/viewport.ts` indexes nearby items in 512-unit cells. Wide items and large queries have bounded fallback paths. Results are deduplicated and sorted by layer index before exact bounds tests. Branch paths are cached by scene.
- `editor/assets.ts` keeps smaller screen previews when possible, upgrades them for zoom, cropping and export, and releases older off-screen pixels over a soft memory budget. After zooming out, idle originals can shrink back to previews. Asset preparation and active dialogs protect pixels in use. The source file stays intact. The cache can exceed the budget while items are visible or an export is in progress.
- `src-tauri/src/cleanup.rs` inspects local board and JSON files, including previous saves, closed boards, backups, replays and settings. The editor supplies in-memory references, including other tabs and undo history. The native layer protects files saved in this session, refuses unsafe folders and repeats the scan under locks before removing the exact reviewed set. The web layer never supplies a deletion path.
- The Android board picker uses `ACTION_OPEN_DOCUMENT`. After a successful open, Whitey requests persistent read access where supported. The plugin remembers only its own grants and releases them when the corresponding entries leave Recent boards. Users can reselect a moved file without replacing the current board.
- Editable copies use a single captured document throughout asynchronous asset collection. The visible-only choice filters hidden layers, tucked items and collapsed descendants before collecting files. It preserves source images, including pixels outside a reversible crop.
