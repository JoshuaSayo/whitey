# Known issues and limitations

- **Pen pressure needs Windows Ink.** WebView2 receives pen pressure, the eraser end and the barrel button through Windows Ink. In the XP-Pen driver ("Pentablet" app), keep **Windows Ink** enabled for pressure. If it is off, the pen still draws, as a mouse with uniform width.
- **Pen buttons depend on driver mapping.** By default, Whitey treats the eraser end as a temporary eraser and a right-click (often the lower barrel button) as panning. If the driver maps a button to something else, Whitey sees that instead.
- **Show Desktop (Win+D) hides Whitey**, including when pinned. A desktop widget mode is not implemented (see [DECISIONS.md](DECISIONS.md), D8). Use the pin, or the taskbar, to bring it back.
- **Installer is not code-signed.** Windows SmartScreen may warn on first install ("Windows protected your PC" > More info > Run anyway). Updates are still verified with Whitey's own update signature. Code signing needs a certificate; see [RELEASING.md](RELEASING.md#windows-code-signing-optional).
- **Not yet tested on her PC and XP-Pen.** Pressure feel, latency and palm behavior must be checked there (see [TESTING.md](TESTING.md#manual-checks-on-her-pc)).
- **Large boards.** Rendering culls off-screen items and caches stroke paths, but performance with many thousands of strokes has not been measured.
- **Fonts.** Sticky notes use "Ink Free" (bundled with Windows 10/11), falling back to "Segoe Print" and others.
- **Picture files are never cleaned up.** Deleting a picture from the board leaves its file in `Documents\Whitey\assets` (undo, backups and copied items may still use it). Pasting the same picture again reuses the file. A manual cleanup is safe only for files no board or backup refers to; there is no cleanup tool yet.
- **Pictures cost memory.** Each picture on the board is kept decoded while Whitey runs (a 4096 × 4096 picture is about 64 MB). Pictures larger than 4096 px are scaled down when pasted. Dozens of big photos on one board have not been tested.
- **Copying out of Whitey gives text only.** Ctrl+C on Whitey items puts their notes' and text layers' words on the clipboard for other apps; pictures and drawings can only be pasted back into Whitey. Animated GIFs show their first frame. SVG files are not accepted.
- **Text styling is basic.** Text boxes have size, bold, italic, alignment and the eight ink colors, all in Segoe UI. No other fonts, underline, lists or per-word styling (the whole box shares one style).
- **A stroke inside a Drawing row cannot be dragged out on its own** in Layers (open the row and select it, then use Ctrl+] / Ctrl+[ to move it to the front or back).
- **No export to PNG/PDF, multiple boards, tray icon or global hotkey** in v1.
- **Update notifications only while Whitey is open.** Whitey checks for updates 20 s after it starts and every 6 hours while it runs; there is no background service. Clicking the Windows notification does not bring Whitey to the front by itself.
- **Undo history is not saved** between sessions (the board and backups are).
