# Whitey

**A personal whiteboard that's always there when you need it.**

Whitey is a calm, offline, infinite whiteboard for Windows and Android, made for an XP-Pen tablet (and a mouse) and for phones and tablets with a finger or an S Pen: handwritten notes, sketches, sticky notes and simple shapes to organize ideas. It can sit on top of other windows, saves everything automatically, and updates itself when you say so.

## What she can do

- Write and draw on an endless canvas; zoom in for detail and ink stays sharp. Pen pressure works when the tablet driver reports it (Windows Ink).
- 8 hand-picked colors, 3 sizes. An eraser that cuts through ink, or removes whole strokes.
- Lasso to select, then move, resize, group or ungroup (labeled buttons), duplicate, or delete.
- Canva-style Layers panel: every layer with a preview, tap to select, drag to restack, groups and runs of pen strokes fold open, Duplicate/Delete at the bottom, an Overlapping filter.
- Sticky notes in five paper colors; rectangles, ellipses, lines and arrows to frame and connect ideas.
- Paste pictures and screenshots (Ctrl+V), drag picture files in, or Menu > Add a picture: each becomes an image layer. Pasted text becomes an editable text layer. Ctrl+C / Ctrl+X / Ctrl+V copy and cut on the board too.
- Text tool (T): tap and type. Canva-style text bar for size, bold, italic, alignment and color.
- Undo and redo everything.
- Pin Whitey above other windows (pushpin button, Ctrl+T). Window size, position and pin are remembered.
- Autosave, a backup at every start and every 10 minutes, and Menu > Restore from a backup.
- Save a copy / open a `.whitey` file (a copy carries its pictures along).
- Updates: checks when online, pops up what's new (plus a Windows notification when Whitey is in the background), installs only on "Update now".

New to it? A short welcome tour runs the first time, and the Help guide (book button or F1) explains every tool, with search, "Show me where" and "Try it".

## Website

The public site, https://whitey-app.vercel.app, lives in [`website/`](website/) (static HTML/CSS/JS, deployed on Vercel). See [website/README.md](website/README.md).

## Install

Download `Whitey_<version>_x64-setup.exe` from [Releases](https://github.com/JoshuaSayo/whitey/releases) and run it (no admin needed). Her board is kept in `Documents\Whitey`. Test builds from pull requests are attached to the CI run as the `whitey-windows-installer` artifact.

**Android:** download `Whitey_<version>_android.apk` from the same release on the phone or tablet and open it (allow installing apps from your browser when asked). Installing a newer APK keeps the board; uninstalling deletes it. Details: [docs/ANDROID.md](docs/ANDROID.md).

## Develop

Prerequisites: Node.js LTS and Rust stable. On Windows also the Visual Studio Build Tools "Desktop development with C++" workload; on Linux the WebKitGTK packages listed in `.github/workflows/ci.yml`.

```bash
npm ci
npm run dev        # editor in a browser at http://localhost:1420 (localStorage stand-in, no window features)
npm run app:dev    # the real desktop app with hot reload
npm test           # unit tests
npm run e2e        # UI tests (npx playwright install chromium first)
cd src-tauri && cargo test
```

Build an installer: `npm run app:build -- --config src-tauri/tauri.ci.conf.json` (unsigned, no updater artifacts) or see [docs/RELEASING.md](docs/RELEASING.md) for signed releases.

## Documentation

- [Architecture and stack decision](docs/ARCHITECTURE.md)
- [Requirements, assumptions and acceptance status](docs/REQUIREMENTS.md)
- [Decision log](docs/DECISIONS.md)
- [Testing (automated, results, manual checklist)](docs/TESTING.md)
- [Releasing and updates](docs/RELEASING.md)
- [Known issues](docs/KNOWN_ISSUES.md)
- [Icons and licensing](docs/ICONS.md)
- [Changelog](CHANGELOG.md)

## License

No license has been chosen yet; all rights reserved by the repository owner. Bundled third-party code: Tauri (MIT/Apache-2.0), perfect-freehand (MIT). Icons are original (see docs/ICONS.md).

## License

[MIT](LICENSE). Support development on [Ko-fi](https://ko-fi.com/deuswa).
