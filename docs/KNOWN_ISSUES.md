# Known issues and limitations

- **Pen pressure needs Windows Ink.** WebView2 receives pen pressure, the eraser end and the barrel button through Windows Ink. In the XP-Pen driver ("Pentablet" app), keep **Windows Ink** enabled for pressure. If it is off, the pen still draws, as a mouse with uniform width.
- **Pen buttons depend on driver mapping.** By default, Whitey treats the eraser end as a temporary eraser and a right-click (often the lower barrel button) as panning. If the driver maps a button to something else, Whitey sees that instead.
- **Show Desktop (Win+D) hides Whitey**, including when pinned. A desktop widget mode is not implemented (see [DECISIONS.md](DECISIONS.md), D8). Use the pin, or the taskbar, to bring it back.
- **Installer is not code-signed.** Windows SmartScreen may warn on first install ("Windows protected your PC" > More info > Run anyway). Updates are still verified with Whitey's own update signature. Code signing needs a certificate; see [RELEASING.md](RELEASING.md#windows-code-signing-optional).
- **Not yet tested on her PC and XP-Pen.** Pressure feel, latency and palm behavior must be checked there (see [TESTING.md](TESTING.md#manual-checks-on-her-pc)).
- **Large boards.** Rendering culls off-screen items and caches stroke paths, but performance with many thousands of strokes has not been measured.
- **Fonts.** Sticky notes use "Ink Free" (bundled with Windows 10/11), falling back to "Segoe Print" and others.
- **No text tool, image paste, export to PNG/PDF, multiple boards, tray icon or global hotkey** in v1.
- **Undo history is not saved** between sessions (the board and backups are).
