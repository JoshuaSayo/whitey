# Decision log

Short records of choices that shape Whitey. Newest last. Each lists what was decided, why, and what would make us revisit it.

## D1. Windows first, Tauri 2 stack (2026-12-05)
Windows is the initial target because her PC runs Windows and the repository had no other indication. Tauri 2 + TypeScript canvas was chosen over Electron, WPF/WinUI and Qt; comparison in [ARCHITECTURE.md](ARCHITECTURE.md#stack-decision). Revisit if pen pressure through Windows Ink proves unreliable on her tablet (then consider a WinTab bridge in Rust, or WPF).

## D2. One always-open board, not a file manager (2026-12-05)
She gets one whiteboard that is always there and autosaves; "Save a copy" and "Open a board file" exist for safekeeping and sharing. Multiple named boards can be added later without changing the file format.

## D3. Precise eraser by default (2026-12-05)
The eraser cuts strokes where the eraser disk touches the ink (vector splitting), with a "Whole strokes" option. Shapes are removed when the outline is touched; sticky notes are never erased. Reason: it feels like a real eraser and is reliable to implement and test; notes are protected because brushing across a whole note by accident would be upsetting.

## D4. Snapshot undo history (2026-12-05)
Items are immutable and history stores references to before/after arrays (200 steps). Simple and uniform for every operation. Memory is O(items x steps) references; revisit if boards reach hundreds of thousands of items.

## D5. Stroke width is chosen in screen pixels (2026-12-05)
"Fine / Medium / Bold" look the same on screen at any zoom, so writing small details while zoomed in produces finer ink. This matches how people use zoom for detail work.

## D6. Original icons instead of Xournal's (2026-12-05)
Xournal and Xournal++ are GPL-2.0 (icons included). Reusing them would put GPL obligations on Whitey's distribution. Whitey uses an original, similarly clear, colored set. See [ICONS.md](ICONS.md).

## D7. Documents\Whitey for boards (2026-12-05)
Her board and backups live in `Documents\Whitey`, visible and easy to copy, and separate from the install folder so updates never touch them.

## D8. No desktop widget mode in v1 (2026-12-05)
Assessment: a normal or pinned window is hidden by Show Desktop (Win+D). Making a window behave as part of the desktop needs re-parenting into the shell's `WorkerW`/`Progman` window (as wallpaper tools do) or watching for Show Desktop and re-showing the window. Both are undocumented, can break with Windows updates, and interfere with focus. Not worth it for v1. Cheaper ways to keep Whitey "always there": the pin, and possible future additions of a tray icon and a global shortcut to summon it.

## D9. Draft releases, public update feed (2026-12-05)
The release workflow creates a draft; publishing the draft is the moment she can receive it. The update feed is the public GitHub "latest release" URL, so no token is in the app. If the repository becomes private, the feed must move to a public location (see [RELEASING.md](RELEASING.md#if-the-repository-becomes-private)).

## D10. Updater signing key generated on Josh's PC (2026-12-05)
The minisign key pair was created on Josh's PC at `%USERPROFILE%\.tauri\whitey-updater.key` (no password). Only the public key is in the repository. The private key must be added as a GitHub secret by Josh and never committed.

## D11. Labeled Group/Ungroup; no stacking buttons; no layers panel yet (2026-12-05)
Her feedback on v0.1.1: she could not find group/ungroup when selecting a shape and a drawing, and suggested a Canva-style layers panel, or simply removing Bring to front / Send to back since she won't use them. The icon-only buttons were the problem, so the selection bar now shows **Group** and **Ungroup** as purple buttons with words, first in the bar. Group shows whenever the selection is not already one whole group (so a loose item can be added to a group); Ungroup shows whenever anything selected is grouped. Bring to front / Send to back left the bar but keep their keyboard shortcuts. A layers panel was not built: on a handwriting board every pen stroke would be its own row, so the list gets long fast. Revisit if she asks again, for example a panel that lists groups, notes and shapes only.
