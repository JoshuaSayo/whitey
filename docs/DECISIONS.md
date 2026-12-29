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

## D11. Labeled Group/Ungroup and a Canva-style Layers panel (2026-12-05)
Her feedback on v0.1.1: she could not find group/ungroup after selecting a shape and a drawing, would like layers "like Canva" (Josh: like Canva's infinite canvas), or else just drop Bring to front / Send to back.
- The selection bar now leads with **Group** / **Ungroup** as purple buttons with words. Group shows unless the selection is already one whole group (so a loose item can join a group); Ungroup shows when anything selected is grouped. Bring to front / Send to back left the bar; their shortcuts stay.
- A **Layers panel** (toolbar button next to Help, and the menu) lists every layer top first with a preview, the way Canva does. A group is one row that folds open; tapping a member selects just that member (Canva's "select inside a group"), and Ungroup then takes only it out. Rows drag to restack (the replacement for front/back buttons); a dragged group lands as one block with its members kept together. "Overlapping" filters to layers that touch the selection, which keeps busy handwriting boards manageable. Hovering a row outlines it on the board; tapping one slides the board to it if it is out of view.
- Every pen stroke is its own layer (as in Canva). The list is virtualized (only visible rows are built, previews are cached per immutable item), so thousands of strokes stay fast.
- No change to the saved format: layer order is the existing item order, groups are the existing `groupId`.
- To keep the toolbar on one row with the extra button, the inline color palette collapses into the palette button below 1040px (was 900px).

## D12. Paste pictures and text as layers (2026-12-05)
Josh asked for copy and paste of images or text that "automatically creates a layer or text layer", with Ctrl+Z to undo.
- **Ctrl+V** pastes, in this order: items copied inside Whitey (a private `application/x-whitey` clipboard type) as copies with new ids and groups; else a picture (screenshot, copied image, image file); else text. When the clipboard has both text and a picture (Word, Excel and PowerPoint put a picture of the text there too), the text wins, because that is what she copied. Dropping picture files or text on the board works the same way, at the drop point, and the menu has "Add a picture…" as a labeled way in.
- A paste lands in the middle of the view (copied Whitey items stay in place when they are in view, like Canva), switches to the lasso with the new layers selected, and is **one undo step**. A second paste of the same thing steps 24 px down and right so it is never hidden exactly on top of the first.
- **Text layers** are a new item type rather than sticky notes, matching Canva's text boxes: no paper, Segoe UI, ink color, 24 px on screen, up to 560 px wide before wrapping. Double-tap or the "Edit text" button edits it in place; a longer line widens the box up to that width; emptying it deletes it. Corners scale the text (font included); the left and right handles change the width and the text rewraps. Picking a color recolors selected text.
- **Image layers** keep their proportions from every handle (Canva's crop-from-the-side is not implemented). A pasted screenshot appears at its natural on-screen size, shrunk to fit 70% of the window.
- **Pictures are files, not part of the board JSON.** Embedding base64 in `workspace.whitey` would make every autosave and each of the 60 backups carry every picture (tens of MB each). Files in `Documents\Whitey\assets`, named by content hash, keep saves small and let undo, backups and copied items share one file. They are never garbage-collected (an undone delete or an old backup may need them); see KNOWN_ISSUES.
- **Format version 2.** A new item type is a format change: an older Whitey would silently drop image and text items and then save over the board, so v0.1.2 now refuses a version 2 board (read-only) instead. Auto-update keeps her on the newest version.
- The eraser does not erase pictures or text, the same as sticky notes; delete them with the lasso or the Delete key.

## D14. A Text tool and Canva-style text controls; drawings fold in Layers (2026-12-05)
Josh asked for more polish on text boxes and the Layers panel, with a way to add a new text box directly, in Canva style with labeled buttons.
- **Text tool (T)** in the toolbar, next to the sticky note. A tap adds an empty text box at that point (24 px on screen, the current ink color) and starts typing; the tool then switches back to select with the new box selected, the way Canva's "Add a text box" leaves you. A box closed without typing disappears and leaves no undo step; adding a box and typing into it is one undo step. Tapping existing text with the Text tool edits it. The T key used to pick the sticky note; N still does.
- **Text bar**: when only text is selected, the bar above it has Canva's controls: − / size / + (stepping through a size list; the number opens the list), Bold, Italic, one alignment button that cycles left → center → right, and "A" with a color bar for the ink colors. Each change is one undo step and works on several text boxes at once. The bar keeps the text editor open while she types (Ctrl+B / Ctrl+I work there too). A bigger font grows the box by the same factor, so lines break in the same places.
- **Format version 3**: text items may carry `bold`, `italic` and `align` ("center" / "right"); they are left out when off. Migration 2 → 3 changes nothing; v0.1.4 opens a version 3 board read-only rather than dropping the styles.
- **Drawings fold in Layers**: loose pen strokes that sit next to each other in the stack share one "Drawing · N strokes" row (opened with its arrow, selected and dragged as one), because handwriting makes dozens of strokes per word and a row per stroke buried everything else. A single stroke is still a plain "Drawing" row; grouped strokes stay in their group. Rows partly selected on the board get a light outline.
- Text rows show "Aa" in the text's color and style instead of an unreadable shrunken copy, and the panel footer gains labeled Duplicate and Delete next to Group/Ungroup.
- Not done (yet): fonts other than Segoe UI, underline, lists, and moving a single stroke out of a Drawing row from the panel.

## D13. Updates pop up, with a notification in the background (2026-12-05)
Josh asked for a pop-up in the app and a notification when there is a new update, with "update later" or "update now" and the changelog. Until v0.1.3 automatic checks were silent (only a status-bar pill).
- When an automatic check finds an update, the update window pops up by itself with the CHANGELOG section as a list, "Update later" and "Update now". It waits until she pauses (2.5 s without a tap or key press, not during a stroke, a note edit, another dialog or the tour), so it never lands mid-stroke.
- "Update later" closes it, leaves the pill, and says where to find it; the pop-up does not come back in the same session for that version, only at the next start. No "skip this version": updates are small and safe to take.
- If Whitey is not the focused window (or is minimized) when the update is found, a Windows notification is sent as well (`tauri-plugin-notification`). Whitey only checks while it is open, so there is no notification when it is closed; clicking the notification is not wired to anything (the pop-up is waiting in Whitey).
- This only affects updates found by v0.1.4 or later; v0.1.3 and older still show just the pill for v0.1.4.

## D15. A public website and an MIT license (2026-12-05)
Josh wants to share Whitey publicly, aimed at people who use Canva, Obsidian and other note apps, with a way to donate.
- **Static site in `website/`**, no framework and no build step: `index.html`, `styles.css`, `main.js`, self-hosted fonts (Fraunces, Inter, Caveat; all OFL) and media. Vercel serves it with Root Directory = `website`. Keeping it in this repo means the screenshots and clips can be re-recorded from the same commit as the app.
- **All pictures and clips come from the real editor.** `website/capture/capture.cjs` drives the browser build with Playwright, draws with pen pointer events (with pressure) through the DevTools protocol, writes in the public-domain Hershey cursive stroke font, and encodes screencast frames into mp4 + webm with ffmpeg. Nothing is mocked except the "pin on top" desk illustration (CSS).
- **Download button** links to `releases/latest`; `main.js` swaps in the exact `*_x64-setup.exe` URL, version and size from the GitHub API when it answers. On an Android phone or tablet the main buttons offer `*_android.apk` instead (the Android section always links the APK); iPhone visitors are told there is no iPhone version yet.
- **The site follows the app** (Josh's rule): when a release adds or changes a feature, the site's copy, FAQ and download info change with it in a website PR, and clips are re-recorded if the UI changed. The Android phone still (`media/phone.jpg`) comes from the same capture script, on the browser build's Android phone layout.
- **Support** goes to Ko-fi (Josh's choice, ko-fi.com/deuswa), plus "Star on GitHub" and "Copy the link" for people who cannot donate.
- **Address**: https://whitey-app.vercel.app (Josh's pick; `whitey.vercel.app` belongs to someone else). Vercel project `whitey` in Josh's Hobby account, Root Directory `website`, deploys from main.
- **No analytics or cookies** on the site, matching the app's "no tracking" claim.
- **Kept apart from the app** (Josh asked whether it should be separate): CI skips changes that only touch `website/**`, and Vercel's `ignoreCommand` skips deploys when nothing in `website/` changed since the last one (not only in the last commit, which left the 0.2.13 page out). App releases are tag-based and never include the folder. A separate branch was not used because it would never merge into main and its clips would drift from the app.
- **License: MIT** (Josh's choice), so the site can honestly say open source.

## D16. Whitey for Android with the same code (2026-12-05)
Josh asked for an Android version that works across phone and tablet screen sizes and ratios.
- **Same Tauri 2 app, Android target**, not a rewrite or a PWA: one editor, one document format, and the board file opens on both. Desktop-only plugins (updater, window state, notification, single instance) are behind `cfg(desktop)`; the generated Android Studio project (`src-tauri/gen/android`) is committed because it carries Whitey's insets, theme and signing changes.
- **Storage in the app's private folder.** Shared Documents would need broad storage permissions on modern Android. Uninstalling deletes the board, so About and Help say to save a copy first; installing a new APK keeps it.
- **Fingers vs pen:** two fingers always zoom/pan (what every drawing app does). One finger draws until a pen is seen on a touch screen, then pans, because pen users rest their hand on the glass; Menu > Draw with finger overrides. Palm rejection ignores fingers while the pen is down or was near in the last 0.6 s, and a pen cancels a finger gesture in progress.
- **Layouts by screen shape, not by device:** phones upright get tools along the bottom (thumb reach, like Canva on phones) with undo/menu on top; phones sideways get a left rail; tablets keep the desktop row with 44 px touch targets. Done with CSS on two wrappers that are `display: contents` on desktop, so Windows looks the same.
- **Distribution: a signed APK on each GitHub release** (Josh's choice on 2026-12-05), not the Play Store yet. The keystore was made on Josh's PC next to the updater key and added as repository secrets; PR builds give test APKs. No in-app updater on Android for now: she installs the new APK over the old one.
- See [ANDROID.md](ANDROID.md).

## D17. Optional "Open when Windows starts" (2026-12-05)
Josh asked whether the PC version has a startup setting and how Whitey looks right after the PC starts. It had none: after a restart Whitey stayed closed until she opened it.
- **A menu switch, off by default** ("Open when Windows starts: Off/On", with a Help topic that can switch it too). Starting with Windows is her choice; an app that adds itself to startup uninvited feels pushy, and she may not want it every day.
- **How:** `tauri-plugin-autostart` adds or removes a per-user Run entry in the registry (no admin). Windows is the source of truth: the menu reads the setting from the system at start, so it can't drift from what Windows will do.
- **What she sees:** Whitey opens a moment after she signs in, exactly as a normal launch: same board and view, window size and place, pinned if it was pinned. No splash and no special minimized mode; the update pop-up still waits until she has been idle for a moment.
- Desktop only. On Android there's no equivalent and the item is hidden.

## D18. Find on the board (2026-12-05)
She plans a webnovel/manhwa on one big board and asked for Ctrl+F to find an idea she wrote earlier, with an animation when it's found.
- **What is searched:** the text of sticky notes and text boxes. Matching ignores case, accents and extra spaces. Handwriting was not searched at first (it needs handwriting recognition); D23 added it. Layer names were considered, but for notes and text they are the same words, and the others ("Drawing", "Rectangle") aren't what she'd look for.
- **Order:** reading order (rows top to bottom, then left to right), so Next walks the board the way she reads it, like a browser's find.
- **Showing a match:** if it's already on screen and readable, the camera stays put; otherwise it glides there (eased, about half a second, pulling back mid-way when the places are far apart so she sees where it's going), zooming only as far as needed for the text to be readable. Then a yellow ring pops and pulses twice around it; every other match keeps a soft highlighter mark while the bar is open. Reduced-motion settings skip the glide and the pulse. Any scroll or zoom stops the glide.
- **Controls:** Ctrl+F or a magnifier button next to Layers (also Menu > Find on board…, which is how Android gets it). Enter / Shift+Enter or F3 / Shift+F3 step through matches, and Esc closes. The bar shows "2 of 5".

## D25. Eight board tools borrowed as ideas from Inklus (2026-12-06)
Josh found Inklus (github.com/Pedroj-64/inklus, a Flutter note app) and asked what Whitey could use. Inklus is GPL-3.0-or-later and Whitey is MIT, so **only ideas were taken; no Inklus code, assets or text were copied**, and everything below was written for Whitey's own model and renderer. Josh said she "wanted it all", so all eight shipped together in v0.1.12.
- **Hold to straighten** (`src/model/straighten.ts`): keep the pen still for 0.6 s (within 5 px) at the end of a stroke and it is replaced by a clean line, arrow (a shaft plus a two-stroke head), box (tilted boxes keep their angle; nearly level ones snap level), ellipse (snaps to a circle when the sides are within 10%), or triangle. Corners come from Ramer-Douglas-Peucker; a shape is only accepted when its fit error is under 6% of its size, so scribbles and handwriting stay ink. Lines and arrows keep following the pen until it lifts. Lines, arrows, boxes and ellipses become shape items (resizable like the shape tools' ones); a triangle stays a stroke with straight sides, because Whitey has no triangle shape. One Undo step. A switch in My pens turns it off (on by default).
- **Highlighter and My pens** (`src/model/pens.ts`): a separate tool (M) with its own color and size, drawn at 40% opacity with multiply blending at an even width, and left out of handwriting search. Holding it straightens only to a straight line (underlining). Three saved pens (default: Ink fine pen, Berry medium pen, Honey highlighter) in a menu that opens when the active pen or highlighter is tapped again, with "Save here" per slot; keys 1, 2, 3. Kept in settings.json, not in the board.
- **Canva-style alignment guides** (`src/model/snap.ts`): while moving a selection, its left/middle/right and top/middle/bottom are compared with groups, shapes, notes, pictures and text boxes near the screen (loose strokes and hidden items are ignored, so handwriting doesn't pull things around). Within 7 screen pixels it snaps, and pink guide lines show what lines up. Alt moves freely. Resizing doesn't snap yet.
- **Spots** (`src/model/spots.ts`, `src/ui/spots.ts`): named saved places (the view's world center and zoom), kept in the board file. A bookmark button in the top bar lists them; tap to glide there. Rename, move up, remove; removing never touches the board. Names default to "Spot N", up to 60 characters.
- **Present** (`src/ui/present.ts`, F5 / Menu): hides the toolbar, status bar and panels, goes full screen (Tauri `setFullscreen`, new capability `core:window:allow-set-fullscreen`; Android is already full screen), and uses spots as slides (arrows, Page Up/Down, Enter, Home/End, or Next/Back on a small bar that fades when the mouse rests). Without spots it fits the board. While presenting, pointers only pan and zoom, so a tap never leaves a mark. Esc puts the view back where it was.
- **Board background**: dots (the old look), grid, ruled lines or plain, on cream (the old paper), white, blush, mint or sky. Saved in the board. Export's "Paper" background uses the paper color but not the pattern, so exports stay clean.
- **Hide and lock in Layers**: an eye and a lock on each row. Hidden items aren't drawn, exported, found or snapped to; locked items are drawn but can't be picked, lassoed, moved or erased (for tracing over a reference picture). Both are undoable item changes, and such items stay listed in Layers, which is where they are shown or unlocked again. Hiding or locking removes the item from the selection.
- **Turn and recolor**: Rotate (90°) and Color buttons in the selection bar, and a round handle under the selection box to turn freely, snapping to upright and 45° (90° for several items) within 4°, Shift for 15° steps, with an angle label. Strokes and lines turn their points; boxes, ellipses, notes, pictures and text keep a `rot` angle and are drawn, hit-tested, lassoed, exported (PNG, JPG, PDF, SVG) and edited turned. Resizing a turned item along one side only is approximate (it keeps the item's shape, not the exact drag). Color recolors strokes and shapes; notes keep their paper colors and text its own A color.
- **Not taken:** Inklus's study hub, Google Drive sync and marketplace.

## D26. Saved format version 4 (2026-12-06)
D25 needed new fields, so `DOC_VERSION` is 4 (`src/model/document.ts`, migration 3 → 4 only bumps the number; every new field is optional).
- Items: `hidden`, `locked` (any item), `highlight` (strokes), `rot` (radians around the center; rect and ellipse shapes, notes, pictures, text; dropped when it is 0).
- Board: `look` `{ pattern: "dots" | "grid" | "lines" | "plain", paper: "cream" | "white" | "blush" | "mint" | "sky" }`, left out when it is the default (dots on cream), and `spots` `[{ id, name, x, y, zoom }]`, left out when empty.
- Older Whitey versions open a version 4 board read-only and never overwrite it (as with every bump), instead of silently dropping the new fields. Boards upgraded on open get the usual "before upgrade" backup.
- Background and spots are board settings, not undo steps: changing them is saved right away, but Undo doesn't take it back. (Changed by D99.)

## D24. One Android APK per phone CPU type (2026-12-06)
Handwriting search (D23) brought Google ML Kit's native reader into the APK once for each of four CPU types, so v0.1.10's universal APK grew from 21.7 MB to 52 MB. Inside it: arm64 12.1 MB (reader 6.9 + Whitey 5.2), armv7 8.0 MB, x86 14.8 MB, x86_64 14.4 MB of native code, stored uncompressed, plus about 2.7 MB of everything else. Josh agreed (2026-12-06) to split it.
- **Two APKs per release**, built by `scripts/android-build.sh` (`tauri android build --apk --split-per-abi --target aarch64 armv7`): `Whitey_<version>_android.apk` for 64-bit ARM phones (nearly every phone since about 2019) and `Whitey_<version>_android-32bit.apk` for phones that only run 32-bit ARM apps (old phones, and cheap ones with a 32-bit Android on a 64-bit chip). The main file keeps its old name, so the website button, the README link and updaters from 0.1.9 and 0.1.10 keep working on 64-bit phones.
- **Intel (x86, x86_64) builds dropped.** They are 29 MB of the 52 and only run on PC emulators; Intel Chromebooks run the ARM APK through their translation layer.
- **The update pop-up picks the file:** `UpdateBridge.abis()` returns `Build.SUPPORTED_ABIS`; the board downloads the 64-bit APK when `arm64-v8a` is listed, else the 32-bit one when `armeabi-v7a` is, else the 64-bit one (`androidApkKind` in `src/model/version.ts`). Both APKs share the version code (0.1.11 → 1011), which is fine outside the Play Store.
- **Not chosen:** compressing native libraries in one universal APK (download about 23 MB, but Android then unpacks them, so the installed app grows); an Android App Bundle (only the Play Store can serve one).
- **Catch:** a 32-bit phone on 0.1.10 or older downloads the 64-bit file from its in-app update, and Android refuses it ("App not installed"). Such a phone needs the 32-bit APK installed by hand once; updates find the right file after that.

## D23. Find in handwriting (2026-12-05)
After D18 shipped typed-text find, she asked whether handwriting could be found too, since most of her ideas are written with the pen. Josh said go ahead.
- **Recognizers built into each platform, not a library of our own.** Windows: the Windows Ink recognizer (`Windows.UI.Input.Inking.InkRecognizerContainer`, called from Rust with the `windows` crate), offline and already on her PC with the English language's Handwriting feature. Android: Google ML Kit Digital Ink Recognition (`com.google.mlkit:digital-ink-recognition`), through a small Kotlin plugin (`InkPlugin.kt`). MyScript iink reads better and knows Filipino, but its license allows only development and evaluation without a paid distribution deal and a "Powered by MyScript" credit, which doesn't fit a free MIT app. Cloud OCR (Google, Azure) would send her pages online and need a paid key.
- Linux has no recognizer to call, so it carries its own (D97).
- **Languages:** Windows has no Filipino recognizer, so Whitey picks English (US first). Android reads each line with both the English and Filipino models (about 20 MB each) and mixes their guesses. Taglish and joined-up writing are read less reliably; neat print works best.
- **Downloads only with consent (Android):** nothing is downloaded until she searches on a board with handwriting and taps Download in the offer under the find bar. "Not now" hides the offer until Whitey restarts. After the download, recognition runs on the phone.
- **Lines, not strokes:** Whitey groups pen strokes into written lines itself (letters side by side at a similar height, plus dots and accents; big drawings and boards with more than 6,000 strokes are skipped) and sends each line, scaled to a normal writing size, to the recognizer. Lines are read in the background a couple of seconds after she stops drawing, 12 at a time, and only lines whose strokes changed are read again (moving or resizing keeps the reading).
- **Forgiving matches:** recognizers are rarely perfect, so Whitey keeps up to 12 guesses per line (the best word guesses, then one word swapped for its next guess), and Find accepts one wrong letter in 4-7 letter words and two in longer ones, and the start of the last word ("kwent" finds "kwento"). Words of three letters or fewer must match exactly. A match is highlighted and glided to like a note, using the line's box.
- **Feedback:** while lines are being read the bar says "Reading your handwriting… 12 of 40 lines". If Windows has no handwriting recognizer, the hint says where to add it in Settings.

## D19. Recent boards (2026-12-05)
She asked for a Photoshop-style recent files menu with a limit so it doesn't get cluttered.
- **Whitey still has one board** (the workspace); "Open a board file…" replaces it after a confirmation and a backup. Recent boards lists the board files she opened or saved with "Save a copy as…", so she can switch between, say, one file per story. Opening one works exactly like Open (confirm, backup first, undoable).
- **Limit: 8.** Photoshop defaults to 20, which is a long list; 8 fits the dialog without scrolling on a laptop and covers a few projects. Newest first; opening or saving a file again moves it to the top.
- **A dialog with little pictures** (a 120 × 80 JPEG made when the file is opened or saved, a few KB each, kept in settings.json) rather than a text submenu: she thinks visually and in Canva terms. Each row has the name, "Opened 2 hours ago" and the folder, and an × that only removes it from the list. A file that has gone missing offers to remove its entry.
- Android: entries are content:// addresses; Android may stop letting Whitey reopen one after a restart, in which case she is told to open it again through the picker.

## D20. Backup previews and a restore warning (2026-12-05)
She asked to see how far along a backup was, and for a warning because restoring could wipe her current work by accident.
- Tapping a backup no longer restores it. It opens a preview: a picture of the backed-up board, why it was made in plain words ("When Whitey opened", "Automatic, while you worked", "When you pressed Save"), what it holds ("12 pen strokes · 3 notes · 1 text box"), its first few notes, the same summary for the board now, and one sentence comparing them ("It has 3 fewer things than your board now. Newer work would be replaced.").
- An amber box says that restoring replaces everything on the board, and that a backup of the current board is made first and Undo brings it back. "Back to the list" is focused by default; "Restore this backup" is red.
- List rows say "Today, 9:14 PM" / "Yesterday, …" instead of a full date stamp.

## D22. Updates inside the Android app (2026-12-05)
Josh asked that the Android app tell her about a new version and update itself over the installed one, keeping her board, instead of her fetching the APK from the releases page.
- **Same release feed as Windows:** the app reads `latest.json` from the latest release (its `version` and `notes`, the CHANGELOG section) and, when the version is newer, downloads `Whitey_<version>_android.apk` from that release (since 0.1.11 the `-32bit` one on 32-bit phones, D24). The version is checked to be a plain `x.y.z` before it goes into the address.
- **Same pop-up as Windows** (notes, Update now / Update later, the "Update ready" label, once per version per session, never mid-stroke), with Android wording and a progress bar. "Check for updates" is back in the Android menu and Help.
- **Android's own installer does the install.** Tauri's updater plugin is desktop-only, so a small native helper in `gen/android` (`UpdateBridge.kt`, exposed as `window.WhiteyAndroid`) downloads the APK into the app's cache and opens it with `ACTION_VIEW` through the app's FileProvider (`REQUEST_INSTALL_PACKAGES`). Android shows "Do you want to update this app?" and only accepts an APK signed with the same key and package name, so it is an update that keeps the board, never a second app. The helper also refuses files that aren't a newer Whitey, only talks to `https://github.com/JoshuaSayo/whitey/releases/`, and never installs anything without her tap.
- **"Install unknown apps" once:** on Android 8+, if Whitey isn't allowed to install apps yet, the helper opens that switch for Whitey and the pop-up tells her to turn it on and tap Update now again (the download is kept, and the board is only backed up once).
- **No background check or system notification:** the check runs while Whitey is open (20 s after start, then every 6 hours), like Windows. A notification would need the notification permission on Android 13+.
- A JavaScript interface instead of a Tauri plugin module: one Kotlin file and one manifest line in the already-committed Android project, nothing extra to wire into Gradle. Revisit if more native features are needed.

## D21. Export as PNG, JPG, SVG or PDF (2026-12-05)
She asked for export options like Canva and Obsidian have.
- **One dialog**, Canva's download panel as the model: What (whole board, selection, what's on screen), Format (PNG, JPG, SVG, PDF, each with a one-line hint), Size (1×, 2×, 3×; 2× by default) and Background (white, paper, see-through for PNG and SVG), with a live preview and the pixel size. It remembers format, size and background. The selection is preselected when something is selected.
- **Same drawing code as the screen** for PNG, JPG and PDF (`Renderer.drawItemsAt` onto an offscreen canvas), so an export looks exactly like the board. Very big boards are scaled down to stay within canvas memory (12,000 px per side / 64 MP on Windows, 6,000 / 20 MP on Android) and the dialog says so.
- **SVG is real vectors:** strokes as their outline paths, shapes, notes with wrapped text and a soft shadow, text boxes with their style, pictures embedded. Text uses the same fonts by name, so it looks right where Segoe UI / Ink Free exist.
- **PDF is one page holding a sharp picture of the board** (JPEG inside a small hand-written PDF, no library), sized so it prints at the board's 100% size. A vector PDF would need a PDF library and font embedding; for printing and sending, a 2× picture is enough. Text in the PDF can't be selected.
- Files are written where she picks in the Save dialog: a new `write_export_file` command takes the bytes raw (no base64) with the path percent-encoded in a header; Android writes through the fs plugin.


## D25. Trust without code signing (2026-12-07)
VirusTotal showed 4 of 66 machine-learning false positives on the unsigned v0.1.12 installer, and SmartScreen warns on first install. Josh first asked for free signing through SignPath Foundation, then dropped it as too much hassle (two approvals per release, policy pages, account setup). Instead, all free and automatic:
- **Checksums on every release:** a last `checksums` job writes `SHA256SUMS.txt` and a "Check your download" table with a VirusTotal link per file into the release page. The update pop-up reads `latest.json`, so she never sees it. Optional `VIRUSTOTAL_API_KEY` secret uploads the files so the links work at once.
- **GitHub build attestations** (`actions/attest`, free for public repos) for the installer and both APKs; set to continue on error so they never block a release.
- **winget** (`packaging/winget/`, `.github/workflows/winget.yml`): Microsoft scans each version, and winget installs skip SmartScreen. Josh submits the first version; later ones go automatically once `WINGET_TOKEN` exists.
- **Site and README** show the current installer's SHA-256 (from the GitHub API's asset digest) and its VirusTotal link.
- **False-positive reports** to the four engines and Microsoft, sent by Josh.
Revisit signing if SmartScreen or antivirus flags keep costing users (Microsoft Store with MSIX is the free signed route; Azure Artifact Signing is US/Canada-only for individuals).

## D28. Colors: palettes, dashed lines, opacity and the eyedropper (2026-12-08)
Phase 2 of the "make everything customizable" plan. Her sketch asked for named palettes of 1 to 8 colors, edited one slot at a time with a color wheel or as a whole, "+ Add new color palette", and a dashed-line button with its own key. Her answers: dashes only (no dotted), editable default colors for notes and the highlighter, and anything selected can be recolored from the palette. Josh added the eyedropper and pen opacity from the competitor research (2026-12-08).
- **Palettes are settings** (`src/model/palettes.ts`, `src/ui/colors.ts`): `settings.palettes` `[{ id, name, colors }]` and `settings.palette` (the one in use). Whitey's eight colors are the built-in "Whitey" palette; she can edit it, and "Reset to Whitey's colors" brings it back. Nothing is saved while she has only Whitey's own palette unchanged. Broken entries are dropped and the list is never empty.
- **One slot at a time:** a hue/strength wheel (CSS conic + radial gradients, no canvas), a brightness slider and a hex box (`src/ui/color-wheel.ts`). **As a whole:** starter themes (Pastel, Earthy, Bright, Grays) and Softer/Bolder and Darker/Lighter sliders that shift every color's HSL saturation or lightness from where the drag began. "+ Add new color palette" starts from a copy, a theme or one color, and becomes the palette in use.
- **Toolbar:** the active palette's colors, a small arrow to switch palettes, the eyedropper, sizes, Dashed and Opacity. The colors fit in the toolbar row from 1265 px (tighter between 1265 and 1360, where Fit stays in the zoom box); narrower windows and touch tablets under 1600 px use the Colors button, whose menu has everything plus palette tabs.
- **Dashed lines (D)** for pen ink, lines, arrows and shape outlines; never the highlighter. Dashes look about 3 line widths long with 2-width gaps, counting the round ends (`src/model/dash.ts`). Pen strokes are cut into dashes along their length and each dash gets its own pen outline, so pressure and round ends survive; shapes use the same lengths as a canvas/SVG dash list. With ink or shapes selected, D (or the bar's button) dashes them, or makes them solid when all are dashed, like Bold.
- **Opacity** (10% to 100%, quick 25/50/75/100) for the pen and shapes, as one fill per stroke so self-crossings don't darken. The highlighter keeps its own see-through look. Favorite pens remember dashes and opacity.
- **Eyedropper (K, Alt+click with the pen, highlighter or a shape tool):** the next tap picks the color of the topmost visible thing there (its own color, so anti-aliasing and highlighter blending don't skew it), or the pixel for pictures. The color goes to the pen (or the highlighter, or new notes) or onto the selection. A picked color that isn't in the palette shows as an extra swatch, with "Add to palette" (unless the palette is full).
- **Recolor and notes:** the selection's one Color button covers ink, shapes, text and notes. Notes get a soft, light version of the color (HSL lightness 0.87, saturation at most 0.85; already light colors stay as they are) so writing stays readable; "Note papers" keeps the five classic ones exactly. Recoloring notes no longer changes the color for new notes; that is the "Start colors" choice in Preferences > Colors, or a color tapped while the Note tool is out.
- **Not done:** recent colors and arrowhead styles (in the research, not asked for), dotted lines (she chose dashes only).

## D29. Saved format version 5 (2026-12-08)
D28 needed new item fields, so `DOC_VERSION` is 5 (`src/model/document.ts`).
- Strokes (pen ink only) and shapes: `dash: true` and `opacity` (0.1 to 0.99, two places), both left out when off.
- Notes: `color` is now `"#rrggbb"` instead of one of five names. Migration 4 → 5 maps lemon, peach, mint, sky and lilac to their old colors; anything unknown becomes Lemon. The sanitizer also accepts the names, so pasted items from an older Whitey still work.
- As with every bump, older Whitey versions open a version 5 board read-only and never overwrite it, and boards upgraded on open get the "before upgrade" backup.

## D27. Preferences, her own keyboard shortcuts and save timing (2026-12-08)
She asked for a cute, interactive editor for keyboard shortcuts; Josh added a choice of how often it auto-saves and her rule "make everything customizable, avoid hardcoding". This is phase 1 of the plan Josh approved (phase 2 palettes and dashed lines, phase 3 the toolbar, phase 4 boards in tabs).
- **One Preferences dialog** (Menu > Preferences, Ctrl+,) with General, Saving and, on the desktop, Keyboard shortcuts. Later phases add their own sections. The scattered switches (Hold to straighten, Open when Windows starts, Draw with finger on Android) are also here, and the menu keeps them so nothing moves away from her. "Look for updates by itself" (settings `autoUpdate`) is now a switch, read at each automatic check.
- **Shortcuts are data** (`src/model/keybinds.ts`): every action has an id, a label, a group and default keys; the key handler, tooltips (`data-kb`), menus, the Help list and Find / Present all read the keys in effect from `src/ui/keymap.ts`. Only her changes are saved (`settings.keybinds`), so new defaults in later versions still reach her, and her key always wins over a new default that would clash.
- **Up to two keys per action.** A combo is a string like `Ctrl+Shift+G`: modifiers in the order Ctrl, Alt, Shift; letters upper case; digits as the physical key (so Shift+1 stays "Shift+1" on any layout); other symbols as typed (`?`, `Ctrl++`). Cmd counts as Ctrl.
- **Never two jobs for one key.** Pressing keys that another action has asks "Swap them" (when replacing a key), "Use it here" or "Cancel". Esc, Space (hold to pan), Tab, Ctrl+C/X/V and Alt+F4 can't be taken and show as locked rows under "Always the same", with a reason when she tries.
- **Text boxes keep typing.** In the Find box only function keys of F-key actions (Help, Present, Next/Previous match) work; while editing text, only Bold/Italic keys that use Ctrl or Alt.
- **Save timing**: right away (1 s after the last change, at most 5 s, as before), every 30 s, 1 min, 5 min, or only when she presses Save. It still saves when Whitey closes or is hidden, so "only when I press Save" can't lose work on a minimize or app switch; the status bar says "Not saved yet (Ctrl+S)". Backups every 5, 10 (default) or 30 minutes. Stored as `settings.autosave` / `settings.backupMinutes`, left out when default.
- **Cute, in Whitey's style:** key caps that press down, a wiggling dashed cap with a blinking cursor while it listens, a pop and two sparkles when a key is set, the clashing row glowing pink, `o_o` / `>_<` faces in the speech bubbles, groups tinted with the sticky-note colors, and a little "H I ♥" key row. All motion stops with "reduce motion".


## D30. Her own toolbar, and a dock for phones (2026-12-08)
Phase 3 of the "make everything customizable" plan. Her sketch asked to move and hide the tools and buttons; Josh approved the phone layout (2026-12-08): no floating toolbar, a slim bottom dock of about 5 tools she picks plus More, a Canva-style "+ Add" sheet, tool options on a second tap, a selection dock, a fade while drawing and a "Hide UI" mode.
- **The layout is data** (`src/model/toolbar.ts`, pure and unit-tested): `{ pos, order, hidden, dock, fade }`, saved as `settings.toolbar` with only what differs from the default, so buttons added in later versions appear (next to their default neighbor) instead of being lost. Unknown ids are dropped and missing ones put back.
- **Wide screens: Menu > Customize toolbar.** The buttons wiggle; drag one to move it (it jumps to the slot nearest the pointer, along the toolbar's axis), tap one to hide it (a faded button with a crossed eye), tap it again to show it. Arrow keys move the focused button. Dividers follow the kind of button (tools, colors, undo/redo/fit, app buttons), so an order she picks never shows a stray divider. Done or Esc ends it. Preferences > Toolbar has the same as a list (up/down and a switch per button).
- **Top, bottom, left or right.** Side toolbars are one column (smaller buttons on short screens) and use the compact Colors button; menus open toward the board. Panels, the status bar, toasts and the selection bar move out of the way.
- **The Menu can't be hidden**, so Preferences (and Customize toolbar) is always one tap away. Hidden tools still work with their keys, and Layers, Find, Help and Spots stay in the Menu. Help's "Show me where" points at the Menu (or More on a phone) when the button is hidden.
- **Hide the tools (Ctrl+\\, Menu, phone More):** the toolbar and status bar go away; a small "Show the tools" button in the corner, the key again or Esc brings them back. It is not saved, so Whitey always opens with its tools.
- **Phones keep the dock at the bottom** whatever side is picked (the side choice is for wide screens and tablets). The dock holds up to 5 of her picks from the 8 tools and "+ Add" (default: pen, highlighter, eraser, lasso, + Add), then colors and More. More shows the other tools as big labeled tiles, plus Hide the tools and Change the dock. "Change the dock" opens Preferences > Toolbar, because wiggle-dragging is fiddly on a small screen.
- **+ Add** (like Canva's): a sticky note or text box in the middle of the screen, ready to type; a picture; or a rectangle, ellipse, line or arrow to drag out.
- **Second tap on the pen or highlighter** opens a full-width options strip above the dock (colors, sizes, dashed, opacity, eyedropper, My pens). The color button keeps the full palette menu.
- **Selection dock:** with something selected on a phone, its actions (Color, Rotate, Delete…) take the dock's place with a Done button that stays at the right edge even when the row scrolls.
- **Fade while drawing** (phones, on by default, a switch in Preferences > Toolbar): the dock and top bars fade to 12% while a drawing tool is down and come back 0.45 s after lifting.
- **Not done:** the movable pen/color ring (later, off by default, as planned); a toolbar that floats freely (Josh chose a docked layout).

## D31. Boards in tabs, New board and templates (2026-12-08)
Phase 4 of the "make everything customizable" plan: "new page" means a new board in a new tab (her answer), browser-style tabs on Windows and Android, a save prompt, and board templates (from the competitor research).
- **One file per board, plus a tab list.** Her existing board stays in `workspace.whitey` (+ `workspace.previous.whitey`) as board `main`, tab 1, "My board", so a downgrade to 0.1.15 still finds it. Other boards are `boards/<id>.whitey` (+ `.previous.whitey`); ids are 4 to 32 lowercase letters and digits (`valid_board_id` in `storage.rs`, `isBoardId` in `src/model/tabs.ts`), so a name can never leave the folder. `tabs.json` holds `{ version: 1, tabs: [{id, name, thumb?}], active, closed: [{…, closedAt}] }`. The board format itself did not change (still version 5).
- **Updating keeps a copy first.** With no `tabs.json` and no other board files, Whitey makes a "Before boards moved into tabs" backup of her board, then writes the tab list. A lost or damaged `tabs.json` is rebuilt from the board files found (main first), so no board goes missing.
- **Backups are per board.** Backups of boards other than main end in `~<id>.whitey`; untagged (and all older) backups belong to main. Pruning keeps 60 per board. "Restore from a backup" lists only the board on screen.
- **Only the board on screen is loaded.** Leaving a tab saves it (or, when she saves only when asked, keeps its unsaved changes in memory, marked with a dot on the tab), keeps its Undo steps for this run, and stores a small JPEG for the tab and the phone sheet. Closing or hiding the window saves every tab with unsaved changes.
- **New board:** + on the tab strip, Menu > New board… and the phone sheet open a picker (Blank, Story planner, Webtoon episode, Character sheet, Mood board, Story timeline; `src/model/templates.ts`). Ctrl+N makes a blank board straight away. Templates are ordinary notes, text, shapes and Spots she can change or delete; the webtoon strip is 800 wide. The new board's file is written before the tab opens.
- **Save prompt:** "Save your progress first?" (Save and continue / Continue without saving / Cancel) shows before a new board when the board on screen has unsaved changes, or every time with Preferences > Saving > "Always ask before a new board" (off by default). The old board stays open in its tab either way.
- **Closing a tab** sends it to Recently closed for 30 days (Menu > Recently closed tabs…, Ctrl+Shift+T); the file is never deleted, even after 30 days. With unsaved changes she is asked first; "Close without saving" still keeps them as a "When you closed its tab" backup. The last tab can't be closed.
- **Windows (and tablets):** a slim strip along the top; click to switch, double-click (or F2) to rename, drag to reorder, × or middle-click to close, right-click for a small menu. When there is less than about 100 px per tab (a pinned, narrow window) each tab shows only the board's first letter on a soft color (changed in D124). The toolbar and panels move down by the strip's height; presenting and Hide the tools hide the strip too.
- **Phones:** the top bar was already full, so the Boards button (board name and how many are open) sits just under it, in the middle. It opens a sheet of thumbnails, two per row, with New board first; press and hold a board for Rename and Close; Android's back button closes the sheet (each sheet adds a step to the WebView history). The plan said tablets wider than about 840dp get the strip; it now follows the existing phone layout instead (the strip shows wherever the desktop toolbar does, wider than 600 px).
- **Open a board file and Recent boards** open the file in a new tab named after it (pictures inside are kept), instead of replacing the board after a confirmation.
- **Keys (all can be changed in Preferences):** Ctrl+N new board, Ctrl+W close tab, Ctrl+Tab / Ctrl+PageDown next, Ctrl+Shift+Tab / Ctrl+PageUp previous, Ctrl+Shift+T reopen. Ctrl+T stays Keep on top. Limits: 30 open tabs, 20 in Recently closed, names up to 60 characters.

## D32. A tidier toolbar and Menu (2026-12-08)
Her second sketch (via Josh, 2026-12-08), planned in two releases; Josh chose "build both as planned". This is the first one (v0.1.17); fonts follow as v0.1.18 (format 6). The board format did not change (still 5).
- **Background button first on the toolbar** (a little grid, its own "board" kind of button, so a divider follows it). It opens the same pattern and paper panel as before, right under the button; from the Menu it still lines up with the Menu button. On phones it is a tile in More and can go in the dock.
- **A Picture tool instead of Menu > Add a picture.** Pick it (U, or the button after Text), click where the picture goes, choose files; each lands centered on that spot (several cascade a little) and is selected, like a paste. Ctrl+V and dropping files still work. The phone "+ Add" sheet keeps its Picture tile, which places the picture in the middle of the screen.
- **Rectangle select is an option of the select tool, not a new button.** A second click on the lasso opens "Freeform lasso: draw around" / "Rectangle: drag a box"; L picks the freeform lasso and S the rectangle (S used to be a second key for the lasso). The button's icon and tip show the one in use, and the choice is remembered (`settings.lassoRect`). The rectangle uses the lasso's rule (most of a thing inside the box), and a tap still picks one thing.
- **The Menu in her five groups:** boards (New board, Open board file, Recent boards, Recently closed tabs), saving (Save, Save a copy as, Restore from a backup), this board (Find on board, View spots, View layers, Export as, Present), the look (Customize toolbar, Hide the toolbar, Change board background, Preferences), and help (Check for updates, How to use Whitey, Release notes, About Whitey, Replay the welcome tour). Keyboard shortcuts left the Menu (Preferences has them); Preferences went into the look group. With a mouse the items are a little shorter so the whole Menu fits a 1280 × 800 window.
- **Release notes** (new): the CHANGELOG.md that ships inside the app, newest first, with "You have this one" on the installed version (`src/model/changelog.ts`); works offline.
- **Switches moved to Preferences > General.** A "Window" card (Windows only) has "Keep Whitey on top of other windows" (the same as the pin button and Ctrl+T) and "Open Whitey when Windows starts". Draw with finger was already there on phones. The pin button stays on the toolbar (her default).
- **Preferences > Colors:** "Softer/Bolder" and "Darker/Lighter" are now **Saturation** and **Brightness**, under "The whole palette". "Reset colors to how they were" appears once a palette's colors differ from when Preferences opened (or from when she made it). Each palette's card has a trash button (two taps), except Whitey's own palette, which always stays; the footer button still works.
- **"Hide the tools" is now "Hide the toolbar"** everywhere (her word), and its corner button says "Show the toolbar".
- **Fitting the two new buttons:** the one-row desktop toolbar now uses its tighter sizes from 1280 to 1440 px (compact Colors button below 1280); windows and tablets 601-900 px wide keep Spots and Layers in the Menu only (View spots, View layers) so the rest stays on one row; side toolbars size their buttons from the window's height so all of them fit down to about 700 px.

## D33. Fonts for text boxes (2026-12-08)
The second release of her second sketch (v0.1.18; Josh chose "build both as planned"). Her three open questions were not answered, so the plan's defaults apply: fonts on text boxes only (sticky notes keep Ink Free), the four fonts below, the pin button stays.
- **Whitey's fonts ship inside the app**, so text looks the same on her PC and her phone, offline: Classic (no font field, the Segoe UI stack text always had), Lora (serif), Inter (sans serif), JetBrains Mono (mono) and Caveat (handwritten). The four are variable WOFF2 files from Fontsource 5.3.1, Latin and Latin Extended only (`src/assets/fonts/`, about 630 KB in all), registered with the FontFace API under private names ("Whitey Lora", …) with their unicode ranges, so letters they lack (Korean, emoji) fall back to Classic. All four are SIL Open Font License 1.1; `src/assets/fonts/OFL.txt` (copyright lines + license) ships in the app and About Whitey shows it. Bold comes from the weight axis; Caveat has no italic face, so the browser slants it.
- **Her own fonts:** Add a font file… (text bar Font list, Preferences > Fonts) or drop .ttf/.otf/.woff/.woff2 files on the board. A file must start like a font (`sniffFont`; .ttc collections are refused with a message) and load with `FontFace` (the browser's font checker) before Whitey keeps it. It is stored by SHA-256 like pictures: `Documents\Whitey\fonts\<hash>.<ext>` on Windows, the app's own storage on Android (`save_font` / `read_font` in `storage.rs`, same name rules as pictures with font extensions, 40 MB cap). Its name comes from the font's own name table (typographic family + style, "Regular" left out; the file name when it has none) and gets "(2)" if it clashes. Her list (`settings.fonts`, `[{file, name}]`) and the font new text starts in (`settings.textFont`, unset = Classic) are per device, like palettes. Her fonts get private CSS names (`Whitey font <hash16>`), so they never clash with installed fonts.
- **Removing a font of hers only takes it off her list.** The file stays (like pictures and closed boards), so text that already uses it keeps it; the Font list shows such a font under "Your fonts" while that text is selected.
- **Text boxes remember their font** as `font` (a built-in id or her file name) plus, for her fonts, `fontName`. On a device without that file, a font of hers with the same name stands in; otherwise the text shows in Classic and Whitey says once per board per session which fonts are missing, with an "Add fonts" button. The text gets its font back as soon as she adds it (same file, or same name). Nothing is rewritten while a font is missing.
- **Font list in the text bar** (first, like Canva): Whitey's fonts, then hers, each name in its own font, the one in use ticked, then "Add a font file…" (applies the new font to the selection) and "Manage fonts…". A font change waits for the font to load, keeps the box width and size, refits the height, and is one undo step. Preferences > Fonts lists every font (name in Whitey's letters, a sample line in the font), "Use for new text", and a two-tap trash for hers. Pasted text and new text boxes start in the "new text" font. Reset all preferences sets it back to Classic and keeps her fonts.
- **Board copies and exports:** Save a copy as… embeds her font files the text uses (`fonts`, name → base64, like `assets`), and opening a copy checks each against its hash and adds it to her list. PNG, JPG and PDF wait for the fonts and draw exactly as on screen. SVG embeds the fonts its text uses as `@font-face` data (Whitey's as WOFF2 subsets, hers as their own format), so it looks the same in other apps.
- Wrapped lines are cached per text box; when a font finishes loading the cache is cleared and the board redrawn (`Renderer.fontsChanged`). A box laid out before its font loaded keeps its stored height until it is next edited.

## D34. Saved format version 6 (2026-12-08)
D33 needed new fields, so `DOC_VERSION` is 6. Text boxes may have `font` (one of `lora`, `inter`, `jetbrains-mono`, `caveat`, or a font file name `<hex16-64>.(ttf|otf|woff|woff2)`) and, with a font file, `fontName` (at most 80 characters). Anything else is dropped by the sanitizer. Board files may carry `fonts` (font file name → base64), written only by "Save a copy as…". Migration 5 → 6 changes nothing, so text on older boards keeps Classic. As with every bump, older Whitey versions open a version 6 board read-only and never overwrite it, and boards upgraded on open get the "before upgrade" backup.

## D35. Steady lines: a stabilizer per drawing tool (2026-12-09)
Her handwritten note asked for a stabilization slider "in Preferences or all tools (like pencil, highlighter, eraser), which is better", and wondered how it would look with a mouse. Josh chose "build it as planned" from the plan doc; her five questions were not answered, so the plan's defaults apply.
- **Per tool, with the same sliders in Preferences.** The pen and the highlighter each keep a level from 0 to 10 (`Editor.steady`, `Editor.hlSteady`; `settings.steady` `{pen?, highlighter?}`, left out at 0, per device). The level sits at the top of My pens (second tap on the pen or highlighter), in the phone's options strip, and in Preferences > General > Drawing next to Hold to straighten, with a pad to try the level that was last moved. A tool setting fits better than a Preferences-only one because the right level depends on what she draws (steady for lettering and line art, loose for sketches), the way Clip Studio (per sub tool), Procreate (per brush) and Krita (brush tool options) do it.
- **Saved pens keep their level** (`PenPreset.steady`, 1-10, left out at 0), like color, size, dashes and opacity.
- **The eraser, shapes, lasso and text are never smoothed**: the eraser stays right under the pen, so it only erases what she points at.
- **Level 0 is how Whitey always drew**: every sample goes straight through, and the render-time smoothing strokes always had (perfect-freehand streamline 0.3 pen, 0.35 mouse/finger, 0.45 highlighter) stays as it was.
- **How it smooths** (`src/model/steady.ts`, pure and unit-tested): in screen pixels and milliseconds, so it feels the same at every zoom and with pen, mouse or finger. A pulled string (0 px up to level 5, then 3/5/7/9.5/12 px) keeps small wobbles from reaching the ink; two easing stages (5 ms total at level 1 up to 40 ms at 10) move the ink toward the string's end, in 8 ms steps so a slow mouse still draws a curve. While the pen rests, the ink keeps easing once a frame. When the pen lifts, the ink eases the rest of the way and ends exactly at the lift point. Pressure is eased the same way. Hold to straighten looks at the stroke as it would end there.
- **One level for mouse, pen and finger.** While the ink trails the pointer by 3 px or more, a dotted pull line and a small ring show it being pulled along (the answer to "how would this show with a mouse").
- **Stored strokes are the steadied points**, so drawing, export, Find in handwriting and erasing need no change, and the board format stays 6 (a v0.1.19 board opens in v0.1.18). Reset all preferences sets both levels back to Off.

## D36. The mouse wheel can scroll or zoom (2026-12-11)
Josh asked for a setting that makes the mouse wheel either scroll the board up and down or zoom in and out, and said he couldn't change it among the keybinds (the wheel wasn't in the shortcuts editor at all).
- **One choice, two ways** (`WheelMode` in `src/model/prefs.ts`, `settings.wheel`, left out for the default "scroll", per device). In Scroll mode the wheel moves the board and Ctrl+wheel zooms, as before. In Zoom mode the wheel zooms around the cursor and Ctrl+wheel scrolls. Shift+wheel always moves sideways. The other action stays one modifier away, the way Figma, Miro and Krita handle the same setting.
- **It sits at the top of Preferences > Keyboard shortcuts** as a "Mouse wheel" card, because that's where Josh looked for it. The section stays desktop-only (phones don't have a wheel). Reset all preferences puts it back to Scroll; Reset all shortcuts doesn't touch it.
- **A touchpad pinch reaches the app as Ctrl+wheel**, so in Zoom mode a pinch scrolls and two-finger scrolling zooms. Browsers give no reliable way to tell a mouse from a touchpad, so the card's hint says Zoom is made for a mouse. Scroll stays the default.
- Help's shortcut list and the guide follow the choice (`keymap.wheel`).

## D37. Mouse side buttons as shortcuts (2026-12-11)
Josh then asked to "add macro for mouse if the mouse have many buttons". Read as: let extra mouse buttons run Whitey's actions.
- **The back and forward buttons are keys in the shortcuts editor** ("Mouse4", "Mouse5" in `settings.keybinds`, shown as "Mouse back" / "Mouse forward"; with Ctrl, Alt or Shift they make more combos). She sets one by clicking a key cap or + and pressing the side button, with the same taken/swap bubbles as keys. No defaults, so nothing changes until she sets one. `comboFromMouse` in `src/model/keybinds.ts` is pure and unit-tested.
- **Only those two.** Browsers (WebView2 too) report five mouse buttons: left draws, middle and right move the board, and those stay as they are. Buttons beyond five on a gaming mouse never reach a web page; the mouse's own app (Logitech G Hub, Razer Synapse...) can make them press keys, which then work as ordinary shortcuts. Help says so.
- **Not a recorded sequence.** One button runs one action, like a key. A real macro (several actions in a row) would be a separate feature.
- **The browser's own back/forward is always stopped** (`preventDefault` on pointer and mouse events for buttons 3 and 4), and a side button never starts a pan, even with the hand tool or Space held.

## D38. Fic planner (archive style) template (2026-12-12)
Josh said his girlfriend loves AO3 (Archive of Our Own) and asked how to bring it into Whitey. The archive has no public API, so Whitey can't connect to it. Josh picked a board template instead, and asked for it to look like AO3 "so she can feel that it's AO3".
- **A seventh template, "Fic planner (archive style)"** (`fic` in `src/model/templates.ts`, tab name "Fic plan"), laid out like a fic's work page: a dark red bar, a row of buttons (Entire Work, Next Chapter, Chapter Index, Comments, Kudos), the tag block (Rating, Archive Warnings, Category, Fandom, Relationships, Characters, Additional Tags, Language, Stats) with names in bold on the left and the tags in dark red, then title, author, Summary and Notes, and a Chapter Index of six cards with a word goal each. Below: a word count bar to stretch, a Kudos button, and three sticky notes for comments and ideas. To the right: a ship map (four characters, A/B romance and A & B friendship lines, like archive relationship tags) and a plot timeline (five beats on an arrow).
- **An original look in that style, not a copy.** The bar says "my fic archive", never the archive's name, and no logo or artwork is used (a unit test checks the board never names it). The tag names are ordinary words fic writers already use.
- **Only what boards already have**: text boxes in Lora (the bundled serif, so it looks like a book page and the same on every device), rectangles, ellipses, lines, an arrow and notes, on plain white paper. The red bar is a dark red note grouped with its two text boxes, so it moves as one and can be recolored. No new item types, so the saved format stays 6.
- The board opens showing the work page; Spots jump to Work page, Chapter Index, Ship map and Plot timeline.


## D39. Let visitors try a sample before downloading (2026-12-13)

The website stays static, as in D15. The opening board is an interactive travel sketch with original web artwork and an AI-generated Fuji image. It demonstrates a subset of the tools without embedding the editor, loading personal files, or creating a second saved format. Reloading clears edits.

The feature navigator groups the app by task and provides Show all. The descriptions, six template links, release fallbacks and recordings are HTML. Only the sample board and enhanced interaction need scripts. Screenshots in the feature navigator and gallery come from the browser build. The Windows digest is shown only when it accompanies the selected release asset.

## D40. Draw the trip into the website (2026-12-13)

The opening scene continues the sample board's Japan trip. A train crosses the valley, petals drift from the tree and the word “infinite” appears in ink. The pencil on the board traces the same idea. Keep the moving decorations outside the drawing input layer so the visitor can start sketching immediately.

Inline SVG and CSS keep the scene sharp without a new runtime dependency. The default artwork is complete. The script checks the system motion preference and the saved pause setting before starting the animations. Visitors can pause or play the illustrations from the header. The product recordings keep their own controls.

## D41. Give visitors a finished board they can take with them (2026-12-13)

The website has three ways to explore. Visitors can draw immediately, try seven illustrated examples or watch the app recordings. The 24-second tour uses one Japan trip for the entire sequence, so the relationship between a note, the whole canvas and saved Spots stays visible. It starts only when opened. With reduced motion or a saved pause, it starts in step mode.

The examples demonstrate outcomes with fixed data. Handwriting search uses three sample strings, pinning changes the stacking of two illustrated windows and recovery toggles a sample drawing. None needs OS permissions, user files, a backend or a new library.

The gallery pairs seven starter layouts with seven finished boards. All 14 are ordinary version 6 documents. Illustrations are embedded pictures, while text, notes, arrows and shapes are separate items. The site renders previews with Whitey's browser build. The six templates shipped with the app remain in their own section.

The opening actions offer the platform download and the drawing demo. Both Windows and Android remain available in Get Whitey. The introductory copy describes the current free, open-source license without making a future pricing promise.

## D42. Use one marker drawing for Whitey and frame the whole route (2026-12-13)

The flying, drawing, peeking, sleeping and waving cats share the same head, ear patch and paw shapes. Uneven outlines, tapered strokes and small overlaps are drawn into the SVG, so they stay in place during motion. Sora's smiling eyes are open strokes. Only the mouth path gets the pink fill.

The homepage reveals the lettering in stroke order. A pencil follows the final underline along the same curve. The tour and Spots demo use four stops in the same order. Three separate arrows run through open spaces between cards. The camera holds the full board while the arrows appear. Chapter controls land on settled frames. The tour reserves room for its caption and playback controls on short screens.

## D43. Carry the marker drawings across the website (2026-12-13)

The opening scene, layers demo and farewell share SVG drawings. Overlapping lines, broad strokes of color and broken contours stay fixed inside a moving object. No per-frame randomness or additional animation is needed. Finished example boards embed marker illustrations drawn at board scale. The starter layouts keep their empty picture slots. Photographs, recordings, product captures, platform logos and tool icons keep their original purpose.

Keep the section order and navigation anchors. Use a pale mint field for app footage and lavender squares for the six built-in templates. The interactive demos and downloadable gallery stay on the dotted board. Loose edges, small travel sketches and highlighter strokes mark the transitions without adding navigation steps.

## D44. Draw illustrations as they enter the viewport (2026-12-13)

Each illustration gets one short sequence per visit. A whiteboard marker follows the outline and overlapping strokes reveal the original SVG. The train, eyes and waving paw continue their own motion when the pen lifts. The paper plane leaves a dotted trail as the visitor scrolls. Section edges and highlights draw in without moving the text.

The site uses its existing motion preference and header control. A paused stroke holds its position. A change to reduced motion removes the temporary drawing and displays the finished illustration. Fast scrolling finishes a drawing that has already started. No scroll locking or additional library is involved.

## D45. Let scroll distance control the marker (2026-12-13)

This revises D44. Section illustrations, accents and dividers use viewport position. Scrolling twice as far traces twice as much of an unfinished outline. The pen holds at rest and can retrace earlier steps. Completed pictures remain drawn. The range shortens near the bottom so the final landscape can finish. The opening can play before any scrolling and catches up as the visitor moves down. The interactive Layers demo runs when selected.

The Top link uses the same drawing of Whitey on a paper plane. The native link sets focus at the header. The flight follows the remaining distance to the top, leaving a dotted trail. Paused or reduced motion uses a direct jump. The shortcut stays out of the expanded board and open dialogs.

## D46. Let visitors erase finished drawings and launch Whitey (2026-12-14)

This updates D45. Keep each section illustration registered at both ends of its scroll range. On the way up a felt eraser lifts the color and follows the outline in reverse. On the way down the marker returns. Both use the same path lengths and paint mask, so stopping at a given position holds the same amount of ink on each pass. Detach the tools and mask at the endpoints and reuse them for the next pass. Section highlights, edges and the plane's route lines rewind too.

Whitey rides a festival firecracker on the Top link. Native navigation still handles scrolling, interruption and keyboard focus. The independently timed flight includes a glowing fuse, moving scarf, animated flame and a burst of sparks. A short trip can finish scrolling while Whitey is still in the air. Interrupting the return, pausing motion or enabling reduced motion removes the flight effects. The opening illustration and the selectable Layers demo keep their own timing.

## D47. A moonlit journey and a daytime umbrella (2026-12-14)

The first visit follows the system color preference. The sun and moon switch in the header overrides that preference and saves the choice in this browser. Resolve the color before the first paint. Without storage the switch still works for the open page. Without JavaScript the page stays in daylight.

Use two skies over one set of drawings. Color variables travel through the shared SVGs for the village, train, cherry tree, Layers demo and closing hills. During twilight, the sun and moon trade places behind a cloud. The text changes color as the background crosses half-light. At night the sample board uses chalk colors for ink that would be hard to see. A change of theme leaves undo history, scroll progress, app recordings and downloadable files intact.

The Top link keeps D46's native navigation and flight cleanup. At night Whitey rides the firecracker. During the day an umbrella lifts her in a rising breeze. The canopy pivots at the paw and her scarf, tail and feet follow the changing wind. Pausing motion or requesting reduced motion skips the flights and twilight effects.

## D48. Help visitors pick a project and try reference tools (2026-12-14)

Group the six built-in template captures by five creative tasks. Story planner and Story timeline belong together. Let visitors cycle through three prompts per task. Keep all six direct image links available when scripting is disabled.

The Pictures and links demo pairs a Fuji photo with its own tracing. Sample links use the four local example boards and the existing preview dialog. The page never reads clipboard data or requests link metadata. Label the proposed v0.1.22 tools as a preview and show the real editor screenshot alongside the illustrated demo. Leave the release download links pointed at published builds.

## D49. Pictures and links: flip, see-through pictures, link cards (2026-12-14)
Her Messenger request (via Josh): pictures already turn and keep their shape; she wanted to flip them and make them see-through. Josh added "link embedding". Josh approved the plan on 12 Dec ("Yes, build it in this order"): v0.1.22 Pictures and links, then connectors, mind maps and handwriting to text.
- **Flip** (`flipItem` / `flipItems` in `src/model/geometry.ts`). Left to right or upside down, across the middle of the selection, so a group flips as one piece. Ink, lines and shapes mirror their points (a turned rectangle or ellipse mirrors its turn); pictures keep `flipX` / `flipY` and mirror their pixels inside their turn; sticky notes, text and link cards only move to the mirrored place and mirror their tilt, so words never read backwards (Canva does the same with text in a flipped group). A note, text box or card on its own has no Flip button, and Shift+H / Shift+V say why. Flipping twice gives the original item back.
- **See-through pictures** reuse the pen and shapes' opacity slider (v0.1.14): `opacity` on pictures (0.1-0.99, left out when solid). On a selection with a picture the button has a word on it, "See-through", because she asked for it by that idea. Dashes stay for lines only.
- **Link cards** (`type: "link"`, `src/model/links.ts`, `src/ui/links.ts`). A web address pasted (or dropped) on its own becomes a card: the preview picture in a 16:9 strip on top (cropped to fill), the title in two lines, and the site's name with the channel or author. A thin edge color tells videos, songs, pins, stories and pages apart, and videos and songs show a play button. Text that only mentions a link stays text. + Add > Link asks for an address (https:// is added when it's left out). The card is a box like a picture (moves, turns, keeps its shape when resized, groups, layers, Find searches its title, site and address).
- **Titles and pictures come from the web once and are saved with the board**: the picture is stored like any pasted picture (content-hash name in `assets`, carried by Save a copy and exports), so cards look right offline. YouTube, Vimeo, Spotify, SoundCloud and TikTok answer through oEmbed; every other page through its Open Graph / Twitter tags or `<title>`; YouTube falls back to its own thumbnail address; a link straight to a picture uses that picture. The title and picture join the paste's undo step, so one Undo removes the card. Offline or refused: the card shows the shortened address and a toast says so; the link button's "Get title and picture again" retries.
- **Fetching is done by the Rust side** (`src-tauri/src/web.rs`: `fetch_page`, `fetch_picture`), because the WebView can't read other sites (CORS). Only http and https, 20 s time limit, at most 1.5 MB of a page and 10 MB of a picture, up to 8 redirects. It uses reqwest with rustls and the ring crypto the updater already uses; Windows checks certificates with the system's own store, Android with the Mozilla root list (`webpki-roots`), because the system check there needs Java set-up. No new JavaScript plugin.
- **Nothing plays on the board** (Josh's plan): Open, the round button on the card's corner, or a double-tap opens the link in her browser (`open_url`, through `tauri-plugin-opener`, http/https only). Embedding players would need each site's iframe rules, cookies and a live connection, and they would not export or work offline.
- **Links on notes, text, pictures and shapes** (`link` on those items; never on drawings). Select one item and tap the link button (Ctrl+K) to add, change or remove it. A small round button on the item's corner (the end of a line or arrow) opens it with Select, the hand, or while presenting, and it is drawn only on screen (not in exports or previews). SVG export keeps links clickable.
- **Format 7.** Adds the `link` item type and optional `link`, `flipX`, `flipY` and a picture's `opacity`; the 6 → 7 migration changes nothing. A v0.1.22 board opens read-only in older versions, as every format change does.
- **Website**: the site's Pictures and links demo (D48, by Codex) is kept as Codex wrote it; its "v0.1.22 preview" labels now say "New in v0.1.22".
- **Not in this release**: cropping pictures (planned "if it fits"; it didn't, so it stays on the backlog), playing videos or songs inside Whitey, and previews for sites that need a sign-in (Instagram and some Pinterest boards often answer without a picture).

## D50. Keep picture actions legible on a phone (2026-12-14)

The single-picture selection dock in v0.1.22 could cut off See-through behind Done on a 360 px screen. At widths up to 560 CSS pixels, put each labeled action's icon above its text. Keep the percentage next to the icon and Done fixed on the right. This preserves one row above the board. The row still scrolls for extra actions. Other selections and the wider toolbar retain their layouts. No file format change.

## D51. Attach lines and arrows by item ID (2026-12-14)

Format 8 adds optional `connector` data to a line or arrow. Each end holds an optional item ID. Route, arrowheads and label travel with the line. The v7 migration keeps existing lines free. Recompute endpoints at load and during edits, before committing history. Keep the last position if a target disappears. This lets undo restore a target and its connection together. A copy remaps only the IDs in that copy.

`src/model/connectors.ts` resolves rotated outlines and group edges without DOM access. A group attachment remembers the member hit. The shared `connector-path.ts` supplies canvas and SVG geometry, including the arrowheads, label bounds and path samples used for picking, lasso and erasing. An elbow keeps the axis selected from target centers after shortening to the edge. The editor applies route, head and label changes in one undo step. Regular straight lines and arrows attach only when drawn between two distinct targets. An explicit Connector can start or end on blank paper.

## D52. Use one mascot mark on all surfaces (2026-12-14)

The app, website and launchers share the hand-drawn Whitey and pencil master in `scripts/app-icon.svg`. Generate the Android foreground with extra room for platform masks. See [Icons](ICONS.md) for regeneration.

## D53. Grow a mind map from a note (2026-12-14)

Keep the note ID, text, paper, links and manual connectors when a writer turns a sticky into a topic. Format 9 adds an optional `topic` with a parent ID, sibling order, fold state and root layout. The 8 → 9 migration leaves existing boards intact. Missing parents become roots and the loader breaks cycles without throwing away a note.

The pure layout pass measures visible subtrees bottom-up and places them from the root out. A branch line derives from two live positions, so it cannot drift or become an orphaned shape. The canvas and SVG share that path. Collapse counts and effective visibility are derived separately from the layer eye and never serialized. A copied branch gets fresh parent IDs. An exported selection includes visible descendants, while a Markdown outline includes folded text too.

## D54. Review handwriting before replacing it (2026-12-14)

Find knows about the whole line. A lasso can pick just one word, so Make it text groups only the selected, visible, editable pen strokes and submits them in writing order. Both use one serialized queue of on-device requests in batches of 12. No recognition service, permission, telemetry or document field was added. Android reuses Find’s optional model with explicit download consent.

Compare each suggestion to a rendering of those strokes. Alternatives and corrections stay in the dialog. Empty lines and skipped strokes stay on the board. Cancel and stale replies do nothing. One commit creates standard text or format 9 topic notes, redirects attached connectors and makes the whole action undoable. A new map uses its first nonempty line as the title. An existing destination keeps its title and receives every nonempty line in order.

## D55. Keep pen controls personal and presentation ink temporary (2026-12-14)

Keep the right-button drag for panning and use a stationary release for QuickMenu. Prefer the pen over resting fingers. A system interruption finishes the sampled pen stroke. Escape and switching to a pinch cancel the gesture. The pen test pad is local to Preferences. Apply the pressure response when writing so existing ink keeps its appearance across devices.

The selection filter is temporary. A filtered lasso can pick just the requested items inside a mixed group. Everything restores normal group selection. Present uses a disposable canvas for the pointer and short-lived marks. Clear it on mode changes, Spot navigation, blur, resize or exit. No new board fields or migration are needed.

## D56. Record the artwork with consent and keep recordings separate (2026-12-14)

Time-lapse is off by default. Record visible item changes, including the result of a completed gesture, undo or redo. Keep the current composition as the starting point. Avoid capturing UI, audio, the desktop and uncommitted gestures. Keep the recording separate from the 200-step undo stack, board copies and backups. Pause on board switches and open saved recordings paused. The board remains usable if a recording cannot be loaded or saved.

Rebuild the drawing from changes in layer order. Reveal new strokes progressively and replay other edits at commit time. Layer replay on existing boards is explicitly an estimate. Omit currently hidden layers throughout playback and optionally omit pictures and link cards. Current paper and available local assets are used. Encode video frames with fixed timestamps where supported to prevent frame loss under load. Show a clean GIF option regardless of video support.

## D57. Render video at the selected resolution (2026-12-14)

Query the device encoder with the actual dimensions, frame rate and target bitrate. Use the system's default acceleration policy and allow software encoding. Offer 720p, 1080p, 1440p and 4K on compatible engines. Keep the initial compact preset, including the original 960 pixel square. Label square outputs by side length. Changing layout or format can change available sizes, so show the new dimensions and warn if a choice becomes unavailable. A failed encode never silently retries at a smaller size.

Use the original board renderer for each frame. Keep the preview small, bound the video buffer at 96 MB and release the canvas after export or cancellation. The GIF path stays at 480 pixels on the long edge. A legacy recorder that only reports container support cannot establish UHD capability.

## D58. Keep artwork editable and render only the visible region for sharing (2026-12-14)

Store crops as source fractions and optional freehand points. Keep content attached by panel ID, with a derived reference for clipping, visibility and picking. This preserves the picture across undo, flips and crop restoration. An ordinary rectangle in an old file cannot reliably be identified as a panel, so conversion is explicit. Cut convex panels against both sides of a gutter with constant perpendicular width. Normalize each piece to its own bounding box for scaling, selection and repeated cuts. Allow vertical pauses by shifting rows and their attached artwork as one edit. A split copies artwork spanning the cut and both instances reference the same picture file.

Use the shared canvas path to rasterize protected elements before embedding them in SVG. An SVG clip alone would still ship the source bytes. Leave unrelated vectors editable. Apply the latest picture restrictions when replaying earlier frames. Use a phone-sized viewport and render PNG slices sequentially, with a stored ZIP for multiple files. Check actual large surfaces before drawing and cap strip dimensions, slice count and aggregate PNG bytes.

## D59. Keep lettering editable and separate private drafts from boards (2026-12-14)

Give a text item optional lettering so search, transforms, revision history and font handling continue to work. Store the tail relative to the balloon and resolve links only inside the same panel. A manual drag releases a link. Keep the sound effect as words with deterministic brush marks so exports and replay agree. SVG uses embedded images for these individual elements.

Use local IndexedDB for the script and library. A board stores a placement identifier for each placed line. Reordering intact lines preserves those identifiers. Copies receive fresh item IDs and lose the association with the draft. Library entries refer to the same on-device asset files as boards.

Choose slice boundaries in the output coordinate system. Prefer a gap between panels, then a row clear of text, then the height limit. Show conflicts and allow manual correction. Index visible artwork in vertical bands, preserve stacking order and keep an outlier list for very tall elements. Keep both preview and file export within the existing memory limits.

## D60. Make practice guides editable and keep demonstrations separate from artwork (2026-12-14)

Use original local hand and figure rigs. The model computes forward transforms, bounded screen-space joint adjustments and camera projection. Separate hand proportions from articulation so changing a gesture keeps its shape. Normalize mix weights over 100%. Attaching one hand to both wrists copies its setup to each side. Subsequent edits can target either wrist independently.

Render the derived mesh with a software depth buffer and cache the resulting canvas at bounded resolutions. No external meshes, runtime downloads or GPU feature checks are required. Temporary overlays, handles, instructional text and the first-stroke animation never enter board history. A lesson step is an undoable change to a locked reference.

The format 12 migration preserves previous items. Store the pose in editable boards and reusable clips. Use the shared output filter for stills, panels and replay. A current opt-out suppresses earlier included frames of that same guide. The website practice pad uses rendered examples with session-only ink.

## D61. Keep the outline under existing drawings stable (2026-12-14)

A new guide starts with Innerscene’s CC0 hand or 53-bone body. Format 13 records this choice on the pose. Unmarked references keep their previous geometry during migration, including those in My Stuff. The Trace switch is reversible. A changed silhouette can move relative to existing ink.

Use Three.js for skeletal transforms and keep the software renderer for predictable offline previews and exports. One local model serves either side of the body. Store angles, proportions and camera settings in a board. Meshes ship with the app and remain outside board files and undo history.

## D62. Keep practice separate from board edits (2026-12-15)

A searchable menu puts common file and drawing actions first. Categories replace its contents in place, including on touch screens. Retain shortcut labels and older command names in search.

The Academy stores only progress on this device. Drafts live in the dialog. Add to board transfers ordinary strokes as one undo step. Rulers act on sampled input, after steadying, and disappear when switching boards. Mirrored strokes capture panels independently. The optional sketch fade affects the board view alone.

Pose constraints use model coordinates, so camera changes do not move pins. One drag is one change in the pose editor's own history. Save only the resulting pose. Paired references become two independent items in one board transaction. These choices keep format 13 and allow v0.1.32 to open the same boards.

## D63. Preserve the Android startup database constructor (2026-12-15)

On Android 16, v0.1.33 died in WorkManagerInitializer before MainActivity. Room loads WorkDatabase_Impl by name. Both optimized APKs contained the class without its public zero-argument constructor. Keep the database name and the generated implementation with that constructor, and verify the compiled code in both APKs before upload. This follows the [R8 guidance on reflective construction](https://developer.android.com/topic/performance/app-optimization/full-mode). Keep shrinking enabled and let WorkManager initialize normally. No change to board storage or format 13.

The first signed repair opened the board but both ML Kit registrars also lacked constructors. Keep their public no-argument constructors explicitly and check all three classes in each optimized APK. This leaves model downloads opt-in.

## D64. Organize the existing whiteboard (2026-12-15)

Format 14 adds a named rectangle, optional frame membership and an optional destination by frame or Spot ID. Format 13 migrates without inferring membership from existing rectangles. The standard pre-upgrade snapshot preserves the original. Frames can move, export and present a section together without clipping artwork. Their stable identifiers survive renames. A deleted destination remains repairable. Back holds up to 32 views in memory and clears on board load.

Board tools lives on the current selection. Tidy Up computes preview positions from the original selection and commits once. Connector detours are derived geometry. The review step for handwritten ideas preserves ink by default. Practice works in the separate drawing pad and returns only the strokes the learner chooses to keep.

Keep the GitHub landing page short. The official website hosts the illustrated tour, the in-app manual explains individual tools and the repository links to installation and contributor documentation.

## D65. Make room for ideas (2026-12-15)

Keep the five actions in existing board controls. A preview can move an entire eligible group but never split a stroke. Leave an ordinary connector intact unless the user chooses to continue. Creating the next item and entering its initial text should undo together.

Save frame presentation order separately from layer order in format 15. Migrate format 14 in its existing presentation sequence. Links still resolve by ID even when two frame titles match. Checkboxes and bullets are ordinary editable line prefixes so copying, finding and reopening keep their meaning.

Keep image sharing separate from editable Copy. Always preview the exported area and let the user choose a destination. Android stages a PNG of up to 24 MiB and cleans files older than a day at startup or the next share. Save PNG remains available if the system cannot copy or share.

## D66. Sketch to plan (2026-12-15)

Keep the board as the workspace. Store an optional label on the shape itself so one selection, transform, copy or undo keeps them together. Format 16 adds diamonds and triangles. The format 15 migration preserves frame order, links and existing geometry. Searchable labels share the renderer's text layout with SVG output.

Offer ink cleanup as an explicit preview. Replace a single outline in place and keep its identity. Interior strokes retain their original data. For a connector split, plan both new connections and the optional gap before committing. Keep the original label on the first segment only.

Calculate equal gaps against nearby targets during a drag. Allow a temporary Alt bypass and a persistent Alignment guides switch for touch users. Derive Unchecked results from sticky text and frame membership. Each result refers to a line on the original note, so repeated wording stays unambiguous.

## D67. Keep the website in step with app releases (2026-12-15)

Keep the free whiteboard first. Show shipped capabilities in context, with a small editable diagram and real app screenshots for the full tools. Keep examples local to the tab. A single release summary lives beside the downloads and appears only for the matching public tag. Website CI checks browser behavior and the release workflow checks that the summary and changelog match the package version before packaging. Human review still covers the accuracy of examples and images.

**Website follow-up (2026-12-16).** Keep the board interactive from first paint. Offer the two short films on request beside the download links. Each film pairs the story with an editable board. Serve the videos, captions and projects as individual static files so visitors can choose what to load. The earlier illustrated tour stays with the Spots demo.

## D68. Keep tucked references on their board (2026-12-15)

A note or picture can sit at either edge of the window while the canvas moves. Return restores the original board location. Dropping the sticker on the canvas chooses a new location. Only one preview stays pinned at a time and the pin resets when the board changes.

Use the existing layer, undo and local picture storage. Tucking hides the item and records its side. Presentations and rendered exports already omit hidden items. Layers can always show it again. A board file or portable copy still contains the tucked content, so the feature is not a privacy control. Limit tucking to independent notes and pictures to keep grouped drawings, panels and mind maps intact.

Format 17 adds optional fields for the side, five built-in sticker designs and a note picture. Older boards need no inferred sticker or change to their layout. The format bump protects new fields from being discarded by older editors.

## D69. Improve large-board navigation without changing the file (2026-12-15)

Keep format 17. Use the current immutable board to accelerate repeated viewport queries and preserve layer order. Avoid rebuilding a spatial index on each transient move. Keep preview resolution separate from original files. Phone previews use up to 1024 pixels on the long side and desktop previews up to 1536. High zoom and export can request original pixels.

## D70. Protect work before removal, recovery and sharing (2026-12-15)

Storage review is manual. Show a count and size before asking for permanent removal. Recheck at confirmation and refuse cleanup if a saved file cannot be inspected or the proposed list changed. Keep current and inactive tabs, history, pictures, fonts, settings, replays and backups in scope. Never delete a board or a backup through this tool.

Stop a restore, upgrade or update if its safety copy cannot be written. On startup try older intact snapshots for this board if the previous save and most recent backup are damaged. Keep the tab open on a failed save. Let people explicitly exclude hidden items from an editable copy. A rendered export is safer when sharing a cropped photograph.

## D71. Recent boards on Android (2026-12-15)

Request a persistent read grant through Android’s document picker for a selected board. Release grants that Whitey obtained when their entries leave the list. If access expires, offer to choose the file again. Open it in its own tab and retain the original board. No broad storage permission.

## D72. Connected boards (2026-12-16)

Keep the whiteboard in front. Find stays on the current board by default. Open boards builds a temporary search index from open tabs, preferring unsaved sessions. It can use existing ink readings. It never initiates a handwriting download or searches backups. Masked text has no cross-tab snippet because a panel may hide part of a line.

At overview scale, place collision-checked frame labels in the UI above the paper. Their layout never changes board coordinates. A single read-only reference can remain at the edge while tabs change. A clip encodes a new PNG from only the selected preview pixels. The original asset and the history of the source board stay behind. Refresh pins after edits and remove stale content when the source closes.

Format 18 adds an optional local board ID to a jump. Validate the ID and resolve only known tabs and stable frame or Spot IDs. A closed board needs an explicit reopen. Limit return history to 32 entries and include the tool and camera. Strip local jumps at editable file, clipboard and replay boundaries. A format 17 document cannot introduce local destinations by supplying an unknown field. Continue making a safety backup before upgrading.

On Android, query the provider's display name after choosing or writing a document. Bound the wait and fall back to the URI filename or suggested name on failure. Keep the same storage grants.

## D73. Bring selected PDF pages into ordinary frames (2026-12-16)

Load PDF.js and its worker only when a file is chosen. Ship the renderer’s fonts, maps, colour profiles, decoder fallbacks and licences with the app. Decode local bytes without a remote viewer or document scripts. Four previews per group, sequential renders and a shared pixel budget limit the cost of a long scan.

A page is a white-backed JPEG in a named frame. Keep the original file, password, file name and unselected pages out of the board. Validate the batch and commit it once. The frame order follows the source numbers even when the selection is typed out of sequence. Keep format 18 and the usual picture, undo and portable copy paths. Revisit rasterisation if search or vector fidelity becomes necessary.

## D74. Mark up the board and export its frames (2026-12-16)

Keep the pen, highlighter, eraser, autosave and history on the real canvas. During markup, prefer the active frame for new marks when two frames overlap. The page controls are transient. Measure wrapped toolbars and move controls below them. Restore the previous tool on Done.

Use visible frame members for each PDF page and clip to the page bounds. An unmodified imported sheet fills the page at its own size. A regular frame uses its rectangle. Start in presentation order and keep export reordering temporary. Render one JPEG at a time, bound the number of pages, pixel dimensions and aggregate image bytes, and stop before saving if an asset is missing. No board format change.

## D75. Suggest actions for intentional pen marks (2026-12-16)

Keep normal Pen input, including interrupted stylus strokes. Recognize a near-closed loop or at least four sweeps across the same region in screen units after pointer release. Offer a count and a choice. Keep the mark until confirmation. Only then replace that exact Draw step with an ink selection or a single undoable deletion. Invalidate the suggestion when the user draws again, changes tools, moves the view or changes boards.

The pen preference defaults to off. Preserve existing side-button handling, hold to straighten, symmetry, rulers, highlighter and page review. Restrict matches to loose strokes in the same frame. Limit the crossing work and refuse partial matches on dense drawings. This is a device setting and leaves format 18 unchanged.

## D76. Organize open boards and follow backlinks (2026-12-16)

Keep stars and collections in device settings, keyed by board ID. They follow a renamed or recently reopened tab without reordering the strip. Reuse the open-board loader and navigation trail. Resolve a backlink by board, destination kind and ID. Include visible sources in the current tab, scan other open tabs only on request and ignore responses from a closed or superseded view. Never cache a library of text on disk. Format 18 is unchanged.

## D77. Checked device handoff (2026-12-16)

A handoff uses the existing portable .whitey format. The suggested file name carries the first 12 hex digits of SHA-256 over the UTF-8 file. The code helps spot accidental changes. Anyone can rename a file, so the code does not prove who sent it. Validate attachments before writing and read them back before opening the new tab. Keep the current board and its history intact. Hidden items are excluded by default. Named places travel with the copy, while local tab links, stars and collections stay on the original device. Limit checked copies to 32 MiB including encoded attachments to bound memory on phones. The app has no transfer server or automatic synchronization.

## D79. Reuse a section without coupling boards (2026-12-20)

Review the selected artwork once for Board tools, My Stuff, an open frame reference or a device handoff. Frame membership follows ownership, including locked work and attached ink beyond the border. Only direct, visible frame destinations and loose ink are optional. Resolve every link by ID inside the copy. Preserve external picture credits, drop jumps that have no destination and give each placed or transferred item a fresh ID. Keep the fast clipboard and single-sticker paths. Format 18 is unchanged.

The placement preview is temporary. Recheck a reference before committing the copy in one history step. The user chooses any overlap and the original slides keep their position. A section handoff starts from a clean document, with the reviewed artwork and paper, no saved places, and only referenced attachments. Editable crops still carry their original pictures. Review files protects the separate My Stuff library during both preview and removal.

During PDF import, encode one rendered page at a time in a short-lived local worker when supported. The main window can defer JPEG encoding for several seconds while waiting for idle time. A worker receives the page bitmap only. Stop it on completion or cancellation before moving on. Keep the same quality, pixel budget and offline fallback for WebViews that cannot use the worker.

## D80. Complete a save before leaving the board (2026-12-20)

Manual saving must let someone keep an unsaved tab. Wait for the previous write before detaching the editor and store any pending document with that tab. During a close, stop accepting strokes as soon as the user confirms. If saving or making the requested backup fails, keep the board and restore its previous editing state.

Before an update or a desktop close, commit the active note and check the current board, pending background tabs, the tab list and time-lapse. Hold the update on failure. On desktop, keep the window open by default and explain how to retry or explicitly discard. Android can stop a background process without asking, so also attempt a flush when hidden.

Use a fresh temporary file in the destination directory for each write. Flush the file before replacement. Leave interrupted files alone. A damaged primary is moved aside before recovery, and a partly readable file gets an exact snapshot before the surviving items can be edited. Do not replace the tab list when reading or enumerating local boards fails. This leaves the board format at 18.

Exercise Linux on the same source in a separate desktop test job. Do not offer the Windows update or login controls there. The job has an isolated home, no external network during the trial and a small temporary filesystem to test an actual failed write.

Keep picture insertion on the board where it started. Decoding, the file chooser and clipboard reads can take longer than a tab switch. Cancel if the destination changes before the picture is ready.

WebKitGTK 2.52.6 delivered a trusted paste with no formats, files or items even though the X11 clipboard held a verified PNG. Only for such an empty user paste on Linux, request PNG from GTK in the focused main window. Ignore synthetic events and leave ordinary file, text and Whitey clipboard handling alone. The fallback cannot request other types or a file path.

Restoring replaces the board in one history step. Take the paper, saved places and camera with the drawing in both directions. Load items as a complete document so an outgoing frame cannot claim them. A later edit to the paper or the list of saved places takes priority over the corresponding part of any restore step. Those settings still follow D26 and make no undo steps of their own. No document migration is needed.

## D81. Adapt the tools without moving the whiteboard (2026-12-20)

When a selection changes size on screen, group whole controls by their measured widths. Keep Done outside the scrolling row. Remember the first action on the current page and preserve keyboard focus when the same selection is styled. Recalculate the groups on rotation, even when the selection has not changed.

If the keyboard covers a text box or note, temporarily move the same input into the available space. Keep the caret, the position of the artwork and the camera. Closing the keyboard restores inline editing when the box fits. Committing and undoing still use the original text and note commands.

Use the system font to measure each frame name and count. Keep measurement in the UI and collision checks in the model. Place the label on the top edge of its frame. The measured widths, toolbar height and editing position stay out of the file. Board format 18 is unchanged.

Deliver pending editor changes before starting a save or checking whether a board needs saving. A note commit and a final pan can occur in the same turn as a tab switch. Stop any animated pan at the current view before leaving a board. Keep the existing checks for a failed write and changes made during a write.

## D82. Keep Linux boards private and portable (2026-12-20)

Distribute one x86-64 Flatpak directly. Use the GNOME 51 runtime for GTK and WebKit, and use the desktop's file chooser for each external file. Keep automatic saves and backups in private storage. Preserve the native Documents location for existing unpackaged builds. The board stays at format 18. This avoids a machine-wide install or general access to home folders. A store listing would be a separate decision.

The Linux beta uses its own tag, workflow and website download check. A draft or missing bundle leaves existing Windows and Android links intact. Stable versions alone can create updater metadata. On Linux, show manual update instructions and hide Windows startup and updater commands. Check the same downloadable bundle on several desktops before deciding whether to publish.

## D83. Publish the tested Linux package with the stable app (2026-12-21)

Install the previous public Flatpak by exact filename and SHA-256. Close it with a saved edit, install the candidate and check the private workspace before the new process can write to it. Keep the network disabled during the Ubuntu editing sessions. Installation can contact the runtime repository.

The draft takes the same Flatpak that passed the desktop jobs. Validate its hash again before upload. Serve stable links for each installer only when GitHub confirms the matching file on a public stable release. Keep the guide available without a release lookup. No automatic Linux installer, store submission or board format change.

## D84. Leave the drawing visible on small screens (2026-12-21)

Find measures the bottom of the search bar and any prompt before framing the selected match. A short phone viewport gives the top row to Find until it closes. The optional Android handwriting download still needs a tap.

At low zoom, use the free edge above or below each frame, respecting the toolbar and board switcher. When the full name and count do not fit, wrap the name and keep the count in the accessible label and tooltip. These buttons belong to the editor. Saved boards, exports and the file format stay unchanged.

Use the same marker positions for drawing and opening links. At overview scale, shrink the visible icons while keeping the original touch area. Resolve overlapping targets by distance, then layer order.

Fit the placement preview above controls that already have room for every hint. A fixed line height missed the browser’s minimum font size and wrapped instructions. Stack hidden samples in the same grid cell so the browser measures them at the actual width and font size. Only the current instruction is exposed to assistive technology.

## D85. Measure text for export without editing a board (2026-12-21)

A restored font can wrap onto more lines than the stored box allows. Wait for fonts before sizing the export preview. Extend the output area from the original top edge for plain text and around the centre for lettering. Keep the original rotation pivot, explicit screen bounds and panel masks. Opening a board on a device with different fonts must leave its saved geometry and undo history alone.

## D86. Keep the grab point when resizing (2026-12-21)

Measure movement from the initial press through the release. A quick lift can be ahead of the last move event. Apply that last step to the same resize so Undo still takes one action. Without an intermediate move, ignore a shift smaller than the tap threshold. The selection outline sits six screen pixels beyond the drawing, and a finger can grab the handle off-centre. Neither gap should count as movement. For a side drag on a single sticky note, project that movement onto the note’s own axes. Keep its angle, opposite handle and text size. Multi-item transforms still scale the selection together. Where resize and rotation handles overlap, use the closest one. Leave clearance above and below the selection for the floating toolbar.

## D87. Pick several layers by touch (2026-12-21)

Keep a normal tap as a single selection. **Select multiple** applies the same additive selection rules as a modifier key. Count editable items, including the available members of groups. **Done** leaves the selection on the board. Closing Layers or changing boards ends this mode. A swipe on a row scrolls the list. The grip reorders it. Mouse dragging still works across the row. Below 346 CSS px, keep Fit beside the zoom controls and omit its top duplicate so all of Menu is reachable.

## D88. Resize turned artwork without changing its angle (2026-12-21)

Keep the original angle. A box or oval stretches along its own axes to meet the dragged edge, accounting for the visible outline. A selection that includes turned artwork scales as a unit. Stop at the first member’s size limit so the others stay in proportion. Recheck the opposite grip after text layout. A straight text layer can still rewrap. At low zoom, hide only a frame title that covers a selection grip, and restore it when the grip moves away. All of this uses the existing board format.

## D89. Match the Windows installer’s account scope (2026-12-21)

D17 calls for a per-user startup choice. The plugin’s default could register for all accounts on an elevated launch. Keep its status check and route writes through one desktop command. On Windows, request current-user registration explicitly and check the saved state. Refuse to change a startup target belonging to another install.

The standard uninstaller removes the per-user entry. On a full uninstall the additional hook checks the legacy machine entry against this installation’s executable before removing it. Updates leave both alone. Never request elevation for cleanup. A protected legacy entry can require an administrator.

## D90. Keep frame focus local to the editing session (2026-12-21)

One board can hold several overlapping drafts. Keep the complete immutable scene available for saving, replay and export. While a frame has focus, offer only its editable members as interaction targets. Protect a group, clipping panel, linked endpoint or branch that spans the boundary as a unit. Check identity and relative order of the protected items at the editor write boundary. Newly drawn work belongs to the active frame even across its margin.

Keep the entry camera, tool and history boundary in memory. Done restores the view. Save uses the entry camera, and reopening always shows the full board. The document stays at format 18.

## D91. Review printed and loose work before changing ownership (2026-12-21)

Moving a frame can carry panel and mind map children. A PDF additionally requires explicit page membership and visible artwork in the page bounds. The contents check shares the page planner with PDF export. It previews eligible loose strokes with an optional attachment step. A loose note contributes to a count only. Confirmation applies the selected strokes in one undoable edit after checking the board is still current.

## D92. Move layers by identity (2026-12-21)

The destination is a real layer, even when search hides neighboring rows. Gather the selected items in their existing order and insert them together above or below that layer. Focused moves use only the frame's slots in the full stack. A Drawing row is a convenience for adjacent strokes. Only real groups and clipped panels require their members to stay together.

## D93. Let the replay start while video support is checked (2026-12-21)

The first video capability check took up to six seconds on a cold browser. Play and seek need only the board artwork. Enable them as soon as it is ready and preserve the playback position when the supported formats arrive. Keep export disabled until the device has confirmed the choices for the current layout.

## D94. Give lines two endpoints and make attachment intentional (2026-12-21)

A diagonal line crossing two notes could turn into a horizontal connector. Line, Arrow and straightened pen strokes now keep their coordinates by default. Connector, Make connector and the optional Connect on hold setting express the intent to attach. Use the same screen coordinates for drawing each grip and accepting pointer input. Rotate around the midpoint of the endpoints, even when a label makes the visible bounds asymmetric. Detach frees the ends in place and Undo restores their targets. Existing pins remain intact until edited. This uses format 18 and a local tool preference.

## D95. Handle Android Back while a frame is focused (2026-12-21)

The first signed build closed Layers on Back but could leave the app on a second press. A browser test that called history.back() twice missed this on the Xiaomi. Use the Tauri Android Back listener while a frame has focus. Dismiss one control per press even if the WebView reports that it cannot navigate back. Release the listener on exit, including when registration is still pending. Keep WebView history for browser navigation and as a fallback.

## D96. Website downloads go through Download Tracker (2026-12-21)

The site's download buttons point at `download-tracker-sooty.vercel.app/dl/whitey/<tag>/<file>` once the GitHub release lookup succeeds. Download Tracker (separate private repo) adds 1 to the visitor's country in Redis, skipping bots, and answers 302 to the same `releases/download/<tag>/<file>`. GitHub's own counters keep counting, so totals are unchanged. If the lookup fails the static links still go straight to GitHub, with no country recorded. The in-app updater is untouched.

## D97. Android Back works everywhere (2026-12-22)

Whitey listened for Android Back only while a frame was focused (D95). Anywhere else, Back closed the app, even with Preferences or a note open, and the next launch had no Undo history. The app now listens from startup. `UI.back()` closes one thing at a time: dialog, popover, note editor, presentation, eyedropper, toolbar editing, pen suggestion, shelf or panel, frame focus, hidden toolbar, then selection. With nothing left to close, `MainActivity` moves the task to the background, so the board and Undo stay in memory. Android can still end a background app when it needs memory. Browser tests press Back through `window.whiteyBack()`.

## D98. An edit that changes nothing is not an Undo step (2026-12-22)

`Editor.commit()` skips a new array that holds the same items in the same order. Commands such as Bring to front can build one without changing the board, which used to clear Redo. A commit that arrives during a drag first ends the drag as its own step. Otherwise the next pointer move replaced the board with the dragged copy and dropped the new item.

## D99. Background and Spots are undo steps (2026-12-22)

This replaces that part of D26 and the rule that later paper or Spot edits survive undoing a restore. A removed Spot could not be recovered. Each change now records the old and new setting in the same history entry that Restore a backup uses, so Undo goes back through everything in order. Naming a Spot right after saving it belongs to the same step. The view stays where it is. The saved format is unchanged.

## D100. Bundle a handwriting reader on Linux (2026-12-22)

Josh asked for Find in handwriting on Linux. No Linux desktop offers a recognizer, so Whitey ships one. Codex's review of 21 December named two candidates. The Xournal++ stroke model reported 45.8% exact recall at best, its plugin is GPL and its training data has research-only terms. PaddleOCR's line reader is Apache 2.0, so that one was built, in its newer PP-OCRv6 small version.

- **How it works:** the line grouping, scaling and forgiving search from D23 are unchanged. `src-tauri/src/ink/linux.rs` draws each line 48 px high, runs the model and turns its letter odds into up to 12 guesses.
- **Included, with no download prompt.** Keeping only Latin letters and storing 8-bit weights cut the model from 21 MB to 3.2 MB with the same test results. It is compiled into the Linux app only. Windows and Android builds don't contain it.
- **`rten` instead of ONNX Runtime.** It is pure Rust, so the Flatpak needs no extra shared library. It uses two threads, to leave the rest of the processor for drawing. It needs Rust 1.94 or newer to build on Linux.
- **Drawings:** when the reader is less than 60% sure on average, the marks give no words.

## D101. Typed text in PDFs can be searched (2026-12-22)

A PDF page stays one picture, so it looks the same in every reader. Typed text now lies over it in PDF's invisible text mode, for search, selection and copying. Drawing real text instead would need the fonts embedded, and Classic and the sticky note font belong to the system.

- **Words come from the drawing code.** `textProbe` catches each `fillText` call, so notes, text boxes, balloons, labels, link cards and frame names land where the picture has them. New kinds of text are included without more work.
- **Only words that show are included.** A note under a picture, a word painted over or art cropped by a panel must not be copyable (see also the SVG masks). Each word is painted as a block in two opposite colors with everything above it drawn as usual. Where the two pictures differ, the word shows. This handles highlighter, see-through shapes, crops and page edges without a separate rule for each. A word is kept when at least half of it shows.
- **No font file.** The text uses Helvetica, which readers supply, with widths measured on the board and a map from codes to Unicode. Each font holds about 250 letters, so other scripts and emoji start another one.
- **Cost:** the check runs at 100% or less in 1024 px tiles, only where there are words. On a 4-core container, export went from 0.5 to 0.8 s for 138 notes and from 0.9 to 3.5 s for 2,000 (compared with JPG).

## D102. All boards in one backup file (2026-12-22)

Uninstalling the Android app deletes every board, and Save a copy handles one board at a time. **Back up all boards** writes one `.whiteybackup` file and **Restore all boards** reads it. Josh approved this for v0.2.5.

- **A ZIP packed by the storage layer.** Each board stays a normal `.whitey` file beside `assets/`, `fonts/` and a list, `whitey-backup.json`. Files are copied one at a time, so the web layer never holds every picture as text. Android can hand over a pipe to a cloud drive, so the ZIP is written in order without seeking. A backup that can only be streamed is copied to a temporary file before reading.
- **Checked after writing.** Whitey reads the file from start to end. On a computer this happens before it replaces an older backup. If a place on Android can't show the file again, Whitey says so.
- **Restoring only adds.** A board whose id is in use gets a new one, and links between boards follow. Boards that are already here with the same contents start unticked. The tab list changes last, so a full disk leaves the boards here as they were. The single empty board of a fresh install makes way.
- **Included:** open tabs, Recently closed, names, thumbnails, stars, collections, pictures and added fonts. **Not included:** My Stuff, scripts, time-lapse recordings, preferences, and the automatic backups. Recordings can hold erased work and already stay out of copies. Boards closed so long ago that they left Recently closed are not included either.
- The board format stays at 18. The backup list has its own version, 1.

## D103. Take notes beside a drawing apart from it (2026-12-22)

A real board of comic panels with dialogue beside them had 91 words, and Find located 15. The words were readable. `inkLines` had linked most of them to the panels, and to each other through the panels, into groups of more than 300 strokes, which are skipped as scribbles. Windows, Android and Linux share that step.

- **When:** only a group that can't be one written line is taken apart: more than 300 strokes, a stroke over six letters tall, or strokes too far above and below a sloping line through the group. Ordinary lines keep their old grouping.
- **How:** drawing-sized strokes are set aside, then the letters are linked again, with a smaller gap and along the usual slope of the letters there. This repeats up to five times, a little stricter each time.
- **What is left** stays together as one group marked `drawing`. Find doesn't read it. Make it text still lists it to keep or label, unless it has more than 300 strokes, as before.
- **Rejected:** a stricter link rule for every stroke, which would also change lines that already read well.

## D104. Read an unsure or tall line more than once on Linux (2026-12-22)

In a real sample, v0.2.4 gave no words at all for a five-word line ending in a big question mark. The whole line, tall mark included, was shrunk to 48 px, so the letters became too small to read. Now a line is leveled first. A line more than about two letters tall is also read with the tall parts cut off, and an unsure line is read again with its letters pushed closer together. The guesses take turns in the list, most certain reading first. The full-height reading stays, because cutting a tall capital J loses names. A line costs up to three readings, so the average time on the font lines went from about 18 ms to 45 ms.

## D105. Moving around reuses shadows, and does not rewrite the page or save mid-pan (2026-12-22)

On a phone, blurring the soft shadow of every note, link card and link button again in each frame kept the graphics chip about 80 ms behind the finger. On screen, Whitey now draws each shadow once per size and reuses the picture. Exported pictures keep the real shadow.

Every panning frame rewrote the zoom, save status and frame title text, even when unchanged, so the browser recalculated styles before the first text on the board. These now change only when their text does. The dots are built once per zoom. A pan or zoom on its own is saved once the board is still, instead of at least every 5 seconds, because each save writes the whole board. Edits keep the 5-second limit, also when made just before or during a pan.

## D106. Android saves name a plain file type (2026-12-22)

Android knows no file type for `.whitey` and `.whiteybackup`. Without a type, the dialog plugin sends an empty list of allowed types, and Android's save screen then hides every place except Downloads. Google Drive could not be chosen on a Xiaomi with Android 16. **Save a copy** and **Back up all boards** now ask for `application/octet-stream`, which offers every place and keeps the file name.

## D107. Whitey closes the files it saves on Android (2026-12-22)

Google Drive stores a new file when the descriptor it handed out is closed. The Tauri file plugin detaches that descriptor to pass it to Rust, which Drive treats as a failure, so every save there left a file of 0 bytes. Backups reported it because they read the file back. **Save a copy** and exports went through the same plugin with no such check. All three now write through a duplicate, and Whitey's own plugin closes the original. The backup check waits up to five seconds for a cloud folder to finish.

## D108. Brushes are a look a stroke carries (2026-12-23)

Josh asked for watercolor and other brushes, and all of Procreate's, without clutter. Procreate's own brushes belong to Procreate, so none are copied. Whitey has 20 of its own that cover the same kinds: sketching, inks, paints and effects.

- **Recipes, not pictures.** Each brush is a short list of passes: an outline, a flat nib, bristles, stamps, or lifting paint away. Paper grain comes from noise made in the app. Nothing is downloaded and the installer doesn't grow.
- **Still vector strokes.** A stroke stores points, color, width and `brush`, so selecting, erasing, recoloring and undo work as before. Each look depends only on the stroke's shape and stays the same after a move. A stroke without `brush` is drawn by the old code.
- **Speed.** Strokes that need many passes are drawn once into a picture and reused, up to about 128 MB (64 MB on Android). Moved copies share it. While zooming, the picture there is stretches and is sharpened when the zoom ends, a few per frame. On a very full screen some strokes stay at half sharpness, and a board opening with lots of paint shows simple lines for a moment. A line still being drawn keeps its finished stamps on a surface of its own, so only new ones are painted. Exports are always drawn sharp.
- **No new toolbar button.** The pen's own menu has one Brush row that opens a small picker with tabs. Saved pens remember their brush.
- **Held to straighten**, a brushed line, box or circle stays paint. Find and Make it text read pencils and pens but not paint.
- Format 19.

## D109. Brush files give a tip, not an engine (2026-12-23)

Whitey takes the tip, grain and a few settings from `.abr`, `.brush` and `.brushset` files. A review step asks which brushes to keep, because one file can hold hundreds. Up to 60 are kept, in their own tab. Two brushes of a set can share a tip, so a brush counts as a duplicate only when its settings match too. A faint even background in a tip is removed. Procreate's largest size and jitter are scaled to match the lines in its own previews, measured on one public-domain set. A stroke carries its tip, so a board looks the same on a device without the brush, and copies and backups include the picture. The readers are Whitey's own code. The ABR layout follows what ag-psd's reader documents.

- **Rejected:** Clip Studio's `.sut`, an undocumented database. A tip saved there as PNG works.

## D110. A backup includes My Stuff, scripts and preferences (2026-12-23)

D102 left these out, so a reinstall still lost them. They are one more entry in the ZIP, `whitey-extras.json`. The list of boards keeps version 1, so older versions can read the file and ignore the entry, though they can't open format 19 boards.

- **Restoring:** scripts follow their boards. My Stuff only adds what is missing. Preferences replace the ones here and are ticked only on a fresh install. Fonts and brushes already here stay. Whitey starts again to use them. Recent files, the window pin and other choices about one device are not included.
- **Still left out:** time-lapse recordings, which can hold erased work, and automatic backups.
- **Reminder:** a message with a Back up button, two weeks after the last backup and only if a board changed. It leaves by itself and returns a week later. Counting starts with this version.

## D111. A failed update check is tried again soon (2026-12-23)

The first check runs 20 seconds after start, when a laptop is often still connecting. A failure there waited six hours without a word, longer than most sessions. Now it is tried again after 1, 5, 15, 30 and then every 60 minutes, and when the connection returns. This is a likely reason for a missed update message on Josh's PC, but it was not confirmed there.

## D112. Taps that Android swallows after a quick line (2026-12-23)

On a Xiaomi, a toolbar tap within about 550 ms of a line that ended with the finger still moving got its down and up events but no click, most likely because Android spends that tap on stopping a fling. Preventing the touch events did not help. So for a second after a line, a short still touch on a button that gets no click within 60 ms is clicked by Whitey (`src/ui/lost-taps.ts`), and a late real click on the same button is dropped.

## D113. Imported brushes follow their own preview (2026-12-23)

Josh asked for imported Procreate brushes to look closer to the originals, above all the popular ones. Procreate's engine is private and its numbers don't say how wide a line ends up. But every brush file holds a picture of a line.

- **Matched by measuring.** Import measures the line in that preview, draws the same line with our stamps, and sets the brush's width, thinning ends (`ends`) and darkness from the difference. Without a preview, the numbers in the file are used.
- **Texture.** Brightness, contrast and depth are baked into the saved grain. Slow changes from light to dark are taken out first, because a repeated texture shows them as bands. When Procreate takes a random part of the texture for each stamp, the pieces are shuffled. Paper that stays still under the line keeps its real size (`grainSize`). A shape stamped many times on one spot becomes one denser tip, so drawing costs nothing extra.
- **Scratches.** Making a texture fainter to match a pale line turned its scratches into flat gray. When the texture is what makes the line lighter, import instead gives it the preview's own mix of bare paper and ink (`matchTones`), measured at the size the preview was drawn. It starts from the texture before the file's contrast, which can turn fine marks solid, and first takes out patches as wide as the line.
- **Thin ends.** Import fits them at the preview's own size, comparing the whole outline over a few lines, because scattered marks fall differently in each. `ends` counts in pen widths, and scatter makes a line several pens wide, so a long taper can need 30 of them: the limit is 40. 0.2.8 opens such brushes but shortens their ends to 16. While a short line is being drawn without pen pressure it looks thinner than it ends up, as before, and longer ends make that show more.
- **Dense and soft tips.** Some files ask for stamps closer together than `MIN_SPACING`. Import tries tips with more copies for those, and for every brush tips that fade towards their rim. It keeps one only when the line gets clearly closer to the preview in the middle, at the rim and from end to end. Stamps that are fainter all over also soften the rim, but leave the thin ends gray.
- **Zoomed out.** Josh saw jagged lines while zooming. A finished line's picture is made again once it is more than 1.6 times too big (it was 4), and is shrunk with better smoothing until then. Paper textures are drawn from a smaller copy when they get small. Hatching and Halftone need that at once, because their even lines and dots clash with the screen's pixels. Fine paper may shrink 4 times first, so pencils stay crisp.
- **No multiply on Android.** Josh recorded small blocks punched into the paint on a Xiaomi (Mali-G52, OpenGL ES 3.2 r49p1, WebView 159). They showed in 55 of 60 pictures of a zoom, in the board's own canvas, and in none of 60 without the "multiply" blend mode; "darken" did the same. It looks like a fault in the graphics driver, which isn't proven. On Android the highlighter, Marker, Watercolor and Wet wash now use normal blending. That would fade writing under them, so thin opaque lines (up to half as wide) and text they cover are painted after them, unless something else lies in between. That order is worked out for the whole board, so it doesn't change while she pans. The saved order doesn't change, and computers still multiply. Thick lines under them look paler than on a computer.
- **No smooth shrinking on Android.** Without multiply, 12 of 2,000 recorded frames on the same Xiaomi still had a few blocks, nearly all while zooming out. They came with `imageSmoothingQuality = "medium"` for pictures that are too big for a moment; without it there were none in 1,386 frames. The edges are a little rougher on Android until the zoom ends. Making smaller pictures during the zoom was tried instead: it slowed a zoom of 40 lines from about 58 to 38 frames per second and left lines blurry when zooming straight back in.
- **Zooming in.** Paint went blurry while zooming in and snapped sharp at the end, most visibly on the Xiaomi. A picture stretched more than 1.4 times is now made again during the zoom, for at most about 4 ms a frame, so the blurriest lines catch up on the way. In Chromium without a graphics chip, 150 lines were on average three times closer to their final look at the end of a zoom, and frames took 17 ms instead of 16.
- **Graphics restart.** When the graphics process restarts, every canvas on the chip is blank, also the small ones that textures, tips, shadows and finished lines are drawn from. Nothing noticed, so brush lines were missing on the board and in exports until the app was closed. The board's canvases and the brush surfaces now listen for `contextrestored`, forget all those pictures and draw again.
- **Previews paint directly.** Opening a board also draws its preview for the recent boards list. That made a kept picture for every line at once, outside the limits for one frame, and Chromium restarted its graphics process on Josh's PC each time a board of 150 lines with nine brushes was opened right after starting. A limit for each frame didn't help, even at one picture. Canvases off the screen with up to 200,000 pixels no longer make pictures. Bigger ones are exports and still do.
- **Short lines while drawing.** Both thin ends share a short line. The start now takes its share while the line is still being drawn, so its thickness doesn't jump at the end. Until a line is longer than both ends together, all of it is painted again as it grows.
- **Pressure.** `thin` says how much a pen changes the width. The thin ends are only added when there is no pen pressure, or a pen would thin them twice.
- **Shapes kept inside Procreate** belong to Procreate. Those brushes get a tip or paper of Whitey's own, picked by name, and the import window says so.
- **Not carried over:** wet mixing, dual brushes, tilt and color changes.
- **Only what she picks is matched.** Matching takes about a second a brush, so the list opens without it and the Add button counts along. Closing the window stops it.
- **Importing again** updates a brush of the same name and tip instead of adding a double. Import compares with every tip it could have made, because an earlier version may have picked another one. Lines already drawn keep the brush they carry.
- **Whitey's own.** Pencil, Soft pencil and Dry ink have new recipes, and Monoline, Square brush (a flat tip that turns with the stroke) and Gritty brush are new, chosen because 6B Pencil, Dry Ink, Monoline and Blackburn keep coming up in artists' lists of favorites. The old recipes stay in the app under their old ids, out of the menu, so finished boards don't change. Saved pens move to the new ones.
- **Comic tab.** Josh asked what was still missing. Comic artists' guides and forums kept naming clouds, foliage, grass, hatching, lace and sparkles, so he chose those six in a tab of their own. Grass always stands upright and lace follows the line. Lace is cut into strips that bend with the line, because whole pieces left gaps on curves (changed after 0.2.8). Pen pressure makes it shorter from top to bottom, not fainter or full of gaps. Lace already on a board is drawn the new way too. Smudging is left out: lines are separate objects, so nothing mixes.
- Format 20.

## D114. Hand-drawn shapes, each one different (2026-12-23)

Josh's girlfriend loves Excalidraw. He liked a mockup of Whitey's shapes in that style and asked for randomness, so it isn't always the same.

- **One number per shape.** `sketch` on a shape is a random seed. It decides the wobble, one or two passes of the pen, corner roundness, and the shading's angle, spacing and kind (lines, zigzag or cross-hatching). The board stores the number, not the lines, so a shape looks the same after a move, a save or an export.
- **New number, new drawing.** New shapes, duplicates, pastes, My Stuff placements and inserted steps each get their own. **Draw it again** picks another.
- **One switch.** Hand-drawn sits beside Soft fill in Shapes and Add, and on the bar of a selected shape. There are no sliders for roughness or shading, to keep the app uncluttered. It is off at first and remembered.
- **Rough.js** (MIT) makes the lines through its generator, which needs no page. Whitey draws them itself, so the board, PNG, PDF and SVG share the same paths.
- **Ends stay exact.** Lines, arrows and connectors still touch what they join. Selecting and lining up use the clean outline. Only drawing and export allow for the wobble.
- **Labels** use the bundled Caveat font, a little larger because its letters are small.
- **Pen shapes follow the switch.** Hold-to-straighten and Turn into shape first stayed clean. Josh asked about shapes you draw yourself, so with Hand-drawn on they become hand-drawn shapes. With it off they are neat as before. A step inserted into a hand-drawn arrow is hand-drawn.
- **Shapes are kept as pictures.** Drawing the wobbly outline and shading again in every frame made a board of 300 shapes slow on Josh's PC: 19 to 36 frames per second, against 60 for clean shapes. Keeping only the shading was not enough, because the outlines cost as much. A closed shape that stays the same is now painted once and reused, with the pictures that textured brushes use. It is made again when the zoom changes much, so it stays sharp. Labels, lines, arrows and connectors are still drawn fresh. A see-through shape keeps only its shading, because the shading shows through its outline. Exports paint everything directly. On Android the pictures stay canvases instead of image bitmaps: in a test on a Xiaomi, 300 small bitmaps ran at 5 frames per second and 300 canvases at 60. They also stay out of the graphics chip (`willReadFrequently`): 40 canvases of 190 × 125 pixels ran at 32 on the chip and 60 in ordinary memory. Brush pictures do the same.
- **Left as they are:** pen strokes, held triangles (they stay ink with straight sides), shapes held with a textured brush, frames and comic panels.
- Format 21.

## D115. A Boards list beside the canvas (2026-12-23)

She asked for a side navigation like the one in her notes app, then told us what she wants from it: a directory of her boards, with no clutter. She doesn't use Spots, and dislikes that her notes app lists every picture in a document as an entry of its own.

- **A panel that opens and closes**, not a fixed sidebar. In a 1280 px window a fixed one took 298 px and pushed the toolbar onto two rows. A labeled Boards button sits before the tabs, and B does the same. If the panel is left open it is open at the next start. Phones get the same list in the sheet behind the board's name.
- **Boards only.** No Spots, no pictures, no Recent section. Starred, Folders and Put away show only when there is something in them, and the search box only from nine boards.
- **Every board, open or closed.** `tabs.json` used to forget a closed tab after 30 days or past 20. Now it keeps up to 500, with little pictures for the 60 newest so the file stays under its 4 MB limit. Recently closed still shows 30 days.
- **Boards that were already forgotten** are found from their files at start. Their names are gone, so they are named by date and wait under Put away instead of filling her list.
- **Little pictures.** The one of the board on screen follows a moment after she stops drawing. A closed board without one gets it from its file when its row scrolls into view, one board at a time. That only reads the file, and the picture is not saved. These pictures are drawn in steps of about 8 ms, and wait while she draws or scrolls the list: drawn in one go, crowded boards froze it for up to 3.9 s. In a picture this small, brush lines under 3 pixels wide are plain ink.
- **A phone on its side** has no title in the sheet, and search and the two buttons share a row. With the keyboard up only the box being typed in and the list stay.
- **Put away, not delete.** It hides a closed board and can be undone. Whitey still never deletes a board.
- **Folders are the old collections** (D76), so stars and collections carry over. Empty folders are remembered in settings. The Boards page of Organize boards is gone, and Backlinks has its own menu entry.
- **Actions open under the row**, with labels, on both desktop and phone. Dragging onto a folder works with a mouse or pen; fingers scroll.
- No board format change. An older version opening this tab list drops closed boards past its own limits, and this version finds them again without their names.

## D116. Ideas from the website go to an email inbox (2026-12-24)

Josh asked whether the website should have a suggestion box or a small forum. A forum needs accounts and moderation and looks empty until many people use it, so the site gets a short form instead. Only Josh sees what people send.

- **Resend, through one Vercel function.** Josh picked this over a form service whose key sits in the page, and over showing an email address. The address and key live in Vercel's settings because this repository is public.
- **It looks like Whitey.** Josh asked for something more creative than a plain form, so it is a small board with a sticky note, a sketch pad, device stickers and a paper plane that carries the note off. Papers stay in daylight colors at night to keep the ink readable.
- **Little to fill in.** Only a note or a sketch is required. Device and email are optional, and one short line under the button says where the note goes. Who delivers it, what is checked and how long things are kept open under **How it’s handled**, because Josh found the full text too long.
- **Bots and rude notes.** Josh asked for a bot check like Cloudflare's and for mocking or nude drawings to be rejected. Cloudflare Turnstile checks for bots, and a vision model on Cloudflare Workers AI screens the words and the drawing before the email is sent. One free account covers both, and its limit stops requests rather than charging. Vercel's AI Gateway needs a credit card, and OpenAI's free moderation doesn't judge harassment in pictures. A drawing that can't be screened is never delivered. See [the website guide](../website/README.md#suggestion-form).
- **Limits on people, too.** Josh could still send note after note by hand, because the first limit allowed three every 10 minutes and each server instance counted alone. Now a connection gets one note every 5 minutes and three a day, everyone together gets 30 a day, and repeats and keyboard mashing are refused. The counts live in Vercel's Runtime Cache, which is free on this plan and needs no new account or key. A database would be one more service to look after.
- This is the one exception to the static site in D15. The app itself still sends nothing.

## D117. Heavy lines are finished over several frames (2026-12-24)

A long line with a heavy brush froze the Xiaomi for about half a second when the pen was lifted, and the first look around a board of 150 brush lines for just under a second.

- **The clock was wrong.** Each frame had a limit for making pictures of lines, but on Android drawing is only noted down until something reads the canvas. The limit counted the notes, and the real work landed on the same frame. One pixel is now read after each step, so the time is real.
- **In steps.** Painting a line can stop after any few stamps and go on in the next frame. One line at a time is in the works. While she moves around, or right after a line, a frame spends about 8 ms on it. On a still board it is 40 ms.
- **No flicker.** The line on her pen has a surface of its own. After she lifts the pen, that copy stays on the board until the finished picture is ready.
- **Changing one line** on a still board, such as resizing or erasing, still finishes it at once, so it doesn't turn into a simple line on the way.
- **Leaving a board** no longer draws its little picture on the way out. It follows in short steps once the next board is there, and without pauses when the app closes.
- **On Android** the small pictures are made in ordinary memory, with every surface they use. On the graphics chip, 17 of 20 pictures of a 200-line board had a gray block on the Xiaomi, and none of 20 this way.
- In Chromium slowed down four times, the longest frame after lifting went from 176 to 619 ms down to 44 to 68 ms for six heavy brushes, the longest while panning from 164 to 88 ms, and the longest while leaving a 200-line board from 132 to 38 ms.

## D118. Still paper and finer marks in imported brushes (2026-12-24)

- **Barely There** has a texture that stays still under the line and is about 34 pens wide. Import evened it out and cut it into shuffled pieces, because "offset jitter" was read as a new place for every stamp. The preview shows one whole piece, so it is a new place for every line, which Whitey already does. Such paper is now evened out but no longer cut up, and has the size the file gives whatever the fitted width. A build that evened it less left stretches of a line almost empty.
- **Paper wider than 16 pens** is drawn turned by 8 degrees (`paperSlant`). On the PC, the same dark blocks and white rings came back every 34 pens along a level line. Turned, each repeat crosses another part of the paper. No brush had such wide paper before 0.2.11, so older lines look the same.
- **Graphite ink** had marks nearly twice too big, because Procreate scatters far more stamps than ours can. Import now measures how big the marks in the middle of a line are (`lineMarks`). When ours are bigger it also tries tips made of smaller, spread-out copies, and keeps one if the line gets closer.
- Tips are tried at the size drawing uses. A fixed size made marks look finer in the test than on the board.
- No format change: the numbers stay within what 0.2.8 reads.

## D119. Tables (2026-12-24)

Josh asked for tables after the Excalidraw research, where they are one of the most wanted missing features. He wants them hand-drawn or clean, and customizable.

- **One item per table.** Cells aren't items of their own, so moving, layers, undo and copying work as for anything else, and connectors attach to the table.
- **In Shapes and Add, not on the toolbar.** The options appear on the bar of a selected table only.
- **Cells keep what is typed.** The text is saved as is, so formulas can come later without changing the format again. Formulas come next and LaTeX after that, as its own feature.
- **Rows fit their words, columns don't.** A row made taller by hand stays taller. Other rows shrink again when words go.
- **Colors are the sticky note papers and soft versions of the palette**, so the words stay readable. Line color is the Color button that shapes have.
- **Hand-drawn follows the switch** (D114), with Caveat for the words.
- **Pasted text becomes a table only when it is clearly one**: at least two columns with the same number of tabs on each line, or a Markdown table. An indented list stays text.

## D120. Ready-made rows of comic panels (2026-12-24)

The Excalidraw research turned up ready-made comic pages in its Obsidian plugin. Whitey has rows instead of pages, because a webtoon scrolls and grows one row at a time. The plugin is AGPL, so the nine rows are Whitey's own and none of its code or pages were used.

- **In Comic tools, not on the toolbar.** The rows are the first tab there. Menu > Comics & replay > Panel layouts opens it, and it stays open so rows can be tapped one after another.
- **Below the last panel.** That is the strip with a selected panel, else the one with the newest panel in view, else the newest on the board. Panels that share some width count as one strip, so two episodes side by side stay apart. Captions and sketches under the strip are stepped over.
- **It fits what is there.** A row takes the strip's width, border color, border width and round corners. The dashed border of the Webtoon episode template, or a frame, grows to hold it.
- **Space above a row** is 160 at a width of 800, the same as adding a single panel from the reader. Space above row in the panel editor changes it afterwards.
- **The tool in hand stays on** and nothing gets selected, so the next stroke draws in the new panel.
- **Swipe scrolls, hold drags.** With a finger or a pen, holding a card in Comic tools for 0.3 seconds lifts it, and moving sideways drags at once. A swipe up or down scrolls the list. Before, the cards on an upright phone kept every swipe for dragging, which hid the last rows. This covers script lines and My Stuff too. The mouse drags at once as before.
- **No format change.** Rows become ordinary panels.

## D121. Math in table cells (2026-12-24)

Josh asked for Excel-style math after tables (D119): sum, average, count and basic math.

- **The saved text is the formula.** The result is worked out when the table is drawn, so the board format stays at 22. Older versions show the formula.
- **Its own small parser**, never `eval`. Text it can't read as math stays words, so `=)` and `= done` on older boards look the same as before.
- **No formula bar or button.** Letters and numbers appear around the table only while a cell that starts with `=` is typed in. They stay on screen in a big table. On a phone the board moves so the keyboard doesn't hide the table, and moves back after typing unless she moved it. Sideways, the buttons at the bottom make way for the rows, and with a tall keyboard those at the top do too. They return 0.4 seconds after typing ends, so the tap that ends it can't press one.
- **Results everywhere but in the text box**: the board, every export, Find, Layers and copied text, as spreadsheets do. A copied table keeps its formulas inside Whitey.
- **Problems are said in words**, in red: "Can't divide by 0", "No cell D9", "Goes in a circle". A cell that uses a broken one says which to check.
- **Formulas follow their cells.** A row added right under a list, or between the header row and the list, joins its total, because Add row on the last chapter should count that chapter. Excel leaves such a row out. A total moved up or down past the end of its list counts what is above it.
- **SUM, AVERAGE and COUNT skip words**, as in Excel. COUNTA is there because COUNT of a list of names is 0.
- **Total, Average and Count in the Table menu** (2026-12-25), after Josh asked for a faster way: pick a row or column, then what to do. They act on the row or column of the cell in hand and write an ordinary formula at its end: in the row that already has such results, else an empty last row, else a new one with a name. Count uses COUNTA when the column has only words. Picking a few cells by dragging isn't there, because a drag inside a table moves it.
- **Up to 4 decimals are shown**, and all of them are used. Commas appear when the numbers it uses have them.

## D122. Double-tap to type, and copy and paste style (2026-12-24)

Two small ideas from the Excalidraw research. Josh asked for small ones to be combined into one version, so they are tested together with D121.

- **Double-tap types only with the lasso or Rectangle select**, on a spot with nothing under it. With the pen, two quick taps are two dots. It is the same text box the Text tool makes.
- **It waits for the second tap to lift.** A loop that starts right after a tap, or a pinch, never leaves a text box. Neither does double-tapping words that are locked, because that is someone trying to edit them. The tap that closes a text box doesn't count as a first tap.
- **One Style button** on the selection bar, with Copy style and, once something was copied, Paste style. Ctrl+Alt+C and Ctrl+Alt+V are the keys in Excalidraw and Canva, and can be changed in Preferences.
- **Each kind takes what fits it.** Ink and shapes share color, thickness, dashes and see-through. Shapes add fill and Hand-drawn, pen lines the brush, connectors route and arrowheads, panels round corners, balloons their look, and text its font, size, bold, italic and alignment. Between other kinds only the color carries over, softened on sticky notes. A brush's thickness stays off shapes, since it can be ten times a pen's.
- **Never words, places or cells.** Pictures, link cards, pose guides and board frames are left out.
- **Copying several things** keeps one style for each kind, so a box with a title can be matched to another box with a title in one go.
- **The copied style lasts until Whitey closes** and works on other boards. It doesn't touch the clipboard. No format change.

## D123. Pen numbers in table cells (2026-12-25)

Josh asked about handwritten numbers after table math (D121): write a number in a cell with the pen, Whitey reads it into the cell, and she checks it.

- **Nothing goes in without a tap.** The Linux reader got about 5 in 6 handwritten test numbers right the first time, and one wrong digit makes a total wrong.
- **The offer waits 1.2 seconds** after the last stroke and steps aside for the next number, then shows them together. Up to three are named on the card. More open in a list, each beside its ink.
- **Only what looks like a number in an empty cell is offered**: at least one guess must have a digit in it. Words, drawings and notes over filled cells are left alone. Letters that look like digits are read as digits (O is 0, l is 1).
- **Keep ink** stops the offers for that table until Whitey restarts, for tables meant to stay handwritten. Filling in from Read numbers starts them again: Josh wondered on the Xiaomi why the card no longer came. Read numbers on the selected table's bar reads all its ink, also over filled cells, and says what it would replace.
- **The order of the strokes tells numbers apart** (`src/model/pen-cells.ts`), since writing is often taller than a row. A number belongs to the cell its middle is in.
- **Any brush counts**, also imported ones and paint, which Find skips. On the Xiaomi the pen was set to an imported brush, and its numbers were ignored without a word. Marks that fit a cell are likely writing. The highlighter is still left out.
- **Ink on a cell belongs to its table until it is filled in.** It goes along when the table is moved, resized, turned, flipped, copied, exported or deleted, and stays with its cell when rows and columns are added, moved, resized or deleted, all in the same undo step. Josh added a row on the Xiaomi and the labels moved away from the ink, so filling in would have put the numbers in the wrong rows. Nothing is saved for this: `penCells` finds the ink each time, so drawings too big for a cell stay where they are, and ink can still be picked and moved by itself.
- **The same readers as Find** (D23, D97), on the device. No new download and no native code. On Android the download is offered only from Read numbers, never while writing.
- **The button is Put in table.** It was Fill in, which Josh found confusing.
- **No format change.** The number is ordinary cell text, and filling in is one undo step.

## D124. Clearer tabs, tab groups and tabs down the side (2026-12-25)

Josh found the tabs hard to tell apart, then asked for vertical tabs and tab groups like a browser's. (D123 is pen numbers in table cells.)

- **What was wrong.** The strip showed names while each tab had at least about 100 px, and only first letters below that. The letters were meant for a narrow pinned window, but about 15 open boards triggered them in a full-size one. The tabs also stayed 200 px wide in that mode, so each showed one letter in a wide gap, and the older tabs were scrolled out of reach of a mouse wheel.
- **Names stay in any window wider than about 740 px.** Tabs shrink to 124 px, then the strip scrolls with the wheel and fades at the end where more tabs wait. Letters are left for narrow windows, now as narrow as the letter. This replaces that part of D31.
- **A thin line between tabs**, left out beside the tab on screen and the one pointed at, as browsers do.
- **A tab group is a folder in Boards** (D115), not a second way to sort. Grouping a tab files its board, and boards already in a folder sit together under its name. Closing a group's tabs keeps the folder, so the group comes back as its boards are opened. Ungroup takes only the open boards out.
- **The board on screen is never folded away.** Its tab stays beside the folded name.
- **Group colors are picked by Whitey** from the folder's name and are not saved.
- **Tabs down the side are a choice, off at first**, from a tab's or group's menu or Preferences > General. The column is 208 px, and the toolbar uses its tighter layouts sooner to stay on one row. Windows narrower than 901 px keep the strip along the top. Phones keep the Boards sheet, which already has the folders.
- **Settings only:** `sideTabs` and `boardsPanel.foldedTabs`. No board or tab list format change.

## D125. Tabs she hasn't used for a while sleep (2026-12-25)

Josh asked for inactive tabs to sleep, as browsers do. Whitey already loaded only the board on screen (D31) and let go of the others' pictures. What stayed was each board's Undo steps, and through their items every path, brush stamp and layout made for drawing them.

- **After 5 minutes** away, the steps get fresh copies of their items, so all of that can be freed. A board of 1,500 pen lines went from holding about 142 MiB to 95 in Chromium on Linux, in 11 ms. A board of 400 watercolor lines held about 30 MiB and didn't change.
- **Undo and Redo stay complete.** Browsers drop a sleeping page and load it again. Dropping the steps would free more, but she would lose Undo for coming back late.
- **Compressing the steps was tried and dropped.** A crowded board froze the window for 8 seconds and the result was no smaller than the numbers in memory.
- **Changes not saved yet** (when she saves only when asked) stay in memory as before.
- **Nothing marks a sleeping tab**, because it opens like any other.

## D126. Excalidraw drawings, shape libraries and fill colors (2026-12-25)

Josh wants Excalidraw's users to feel at home in Whitey, and gave the go for opening their drawings and shape libraries. The file format was read from Excalidraw's documentation and source, and checked against 21 public libraries.

- **A drawing opens as a new board.** Nothing on her other boards changes, and the file is only read. Saving as Excalidraw is not part of this.
- **Real items, not a picture.** Boxes, arrows, words, ink and pictures can be edited. What has no match is counted and listed once, in plain words. Small differences in style are not listed.
- **Two additions to shapes, format 23.** Most library drawings are closed, often curved outlines filled with solid colors, which Whitey had no way to keep. `paint` is a fill color apart from the line's, and `outline` holds a free-form shape. Turning them into pictures instead would have lost editing, recoloring and sharp zooming.
- **Fill in the Color menu.** Imported fills would otherwise be stuck in their color. It works on every closed shape. A shape without a line takes a new Color as its fill, and emptying it brings a line back, so it can't become invisible.
- **Long paths become ink.** Whitey's connectors bend in fixed ways. An arrow with more bends keeps its exact path as a pen line, and the list says that it no longer follows.
- **Libraries go to My Stuff**, each drawing as one group, in a folder named after the file. She ticks what to keep. The same drawing always gets the same id, so adding a library again doesn't double it.
- **No library ships with Whitey.** The public collection is under MIT, but some packs copy existing characters. My Stuff links to Excalidraw's own site instead.
- **Files are untrusted.** Sizes and counts are limited, links must be http or https, every item passes the same checks as a board file, and SVG pictures are drawn to PNG as images, where scripts can't run.
- **Obsidian's notes** hold the drawing as LZ-compressed text, so `lz-string` (MIT) was added. Pictures live in other files of the vault and can't be found from one note.

## D127. Fonts from her own handwriting (2026-12-25)

Josh asked for a handwriting font made inside Whitey, realistic, with some randomness, covering letters, numbers and symbols.

- **A real font file.** `src/model/handwriting-file.ts` writes a TrueType font and puts the pen strokes in a private `WHTY` table. It is stored like any added font, so typing, board copies, backups and missing fonts work without new code or a new kind of file.
- **Drawn from the strokes.** On the board, each letter picks one of the versions she wrote, never the same one twice in a row within a word, with small changes in size, height, slant and place. Real pen pressure sets the thickness. OpenType's contextual alternates can only swap versions, not vary size, slant or position.
- **A mouse or finger is steadied** in the writing window, with the board's Steady lines at 6 of 10, because the same shake would show in every word. A pen writes as it is. Lines stop at the edge of the pad.
- **Versions of a letter take the same room**, so text wraps the same while typing and after, whichever version shows.
- **The look is saved, format 24.** A text box keeps a seed and how messy it is (`hand`). Each word has its own number, so correcting or adding a word leaves the others as they were.
- **Missing letters use Caveat**, then the device's font. She can stop after a few letters and still use the font.
- **Editing makes a new file** and moves the text on the open board to it, in one Undo step. Other boards keep the version they were made with, because changing boards she can't see could move their lines.
- **The font list remembers earlier versions** of an edited font (`was`), so opening a saved copy or restoring a backup that uses one doesn't list the same handwriting twice. A device that only has the older version does list the newer one beside it, as "(2)", because it can't tell which one she wants.
- **A full board draws from pictures.** Filling thousands of letters each frame ran at 29 frames per second on Josh's PC, where Caveat ran at 60. Text boxes now use the same kept pictures as hand-drawn shapes. On an ordinary screen a picture of small letters is a little soft, so the first 800 letters in view are still filled directly.
- **Unsaved letters** stay in the web view's storage until she saves the font.
- **Export** in Preferences > Fonts saves the same kind of file for other apps (Josh asked, 2026-12-25). Every version of a letter is in it, with an OpenType rule (`calt`) that moves to the next version after each character. Browsers use that rule by default; Word has it as Use Contextual Alternates, off by default. The size, slant and position changes stay in Whitey, because font files can't hold them.
- **Not included:** joined-up writing, and handwriting fonts on sticky notes and in tables.

## D128. Linux updates from Whitey's own source (2026-12-25)

Josh asked for automatic updates on Linux and chose a source Whitey hosts itself.

- **Flathub was not used.** Its rules on AI-written code make acceptance uncertain. Whitey can still go there later.
- **GitHub Pages holds a signed Flatpak repository.** It is free for a public repository. It has one version, rebuilt from the latest release, so it stays near 14 MB and no state is kept between releases. Older versions remain on the releases page.
- **It publishes the tested file.** The workflow runs when a release is published, never for a draft. It checks the build attestation first, and the app inside is the same commit the tests installed.
- **A separate signing key.** Flatpak checks signatures with GnuPG, which the Windows updater key can't do. The public half is in the repository, and signing stops if the secret doesn't match it.
- **The downloadable file has no source inside.** Flatpak would need the signing key at build time, including for pull requests, and it doesn't add the source to a copy that is already installed. People who installed from a file run two commands once instead.
- **No pop-up in Whitey.** Flatpak apps can't update themselves from inside. The software app or `flatpak update` does it.

## D129. More speech bubbles, shifting colors and repeating a pattern (2026-12-26)

Three small helpers from the Excalidraw research, which Josh asked to have in one release. (D128 is automatic Linux updates.)

- **Fourteen new balloons, format 25:** Rounded, Double, Fluffy, Flash, Scream, Shaky, Sad, Phone, Message, System, Dark, Glow, Heart and Ribbon. Older versions don't know these kinds and would turn them into plain text, so the format goes up. Everything else about a balloon works as before.
- **Eight of them came from a look at webtoons and manhwa** (Josh asked for it on 2026-12-26). No count of how often each balloon appears was found, so the choice follows what several sources share: [a creator's list on Clip Studio Tips](https://tips.clip-studio.com/en-us/articles/10886) (joined balloons, broken voices, robots and phones), [a study of one webtoon's balloons](https://eudl.eu/pdf/10.4108/eai.2-11-2019.2294774) (deflated, text messages, phone calls, serrated thoughts), Korean balloon sets on Clip Studio Assets ([one](https://assets.clip-studio.com/ko-kr/detail?id=1940106), [two](https://assets.clip-studio.com/ko-kr/detail?id=2079011), [flash](https://assets.clip-studio.com/ko-kr/detail?id=2008899): joined, puffy, curved spikes, dense flashes), and [system windows as a mark of action manhwa](https://www.paneloai.com/manhwa-maker). Dark (white words on black) and Glow come from [a list of comic styles](https://blankcomic.com/blog/speech-bubble-styles) and [a webtoon set with soft light](https://assets.clip-studio.com/en-us/detail?id=2222099).
- **Double is one balloon with one text.** The first half of its lines goes in the upper round, the rest in the lower. Two balloons can still be connected by a tail.
- **System and Dark start with light words**, also in a script, where a character's own color would be hard to read on dark paper.
- **One function gives the edge** of a balloon in any direction (`balloonEdge` in `src/model/lettering.ts`), and the tail, the outline and a test that the words stay inside all use it. Flash, Ribbon, Message, System and Glow have no tail, like Narration. Message has a square corner instead, which Flip moves to the other side.
- **In scripts the new names count only in brackets**, as in `Yuna (phone): Hello?`. A character can be called Flash.
- **Shift colors is in the Color menu**, with three sliders: Color, Saturation and Brightness. It changes lines, fills, notes, text, balloons and table cells. Pictures keep theirs. The board changes while she slides, and all sliding in one go is one undo step.
- **Repeat fills an area she drags**, instead of asking for numbers of rows and columns. It opens with a pattern of three by three around the drawing, so it is also usable without a drag, and the arrow keys add or take away a row or column.
- **A pattern over the drawing continues from it.** Anywhere else it starts at the corner of the area.
- **As with ink, a drag that starts in a panel stays in it**, and pieces at the panel's edge are cut off by it.
- **The pattern is ordinary copies in one group**, so pieces can be changed or removed after Ungroup. Hand-drawn shapes get their own wobble each time. The limit is 1,000 items, less for long pen lines. It was 2,000 at first, but with 1,890 copies of a pen drawing in view a Windows PC moved the board at only 13 to 30 frames per second.
- **Not included:** continuing a change in size or color from one copy to the next, as the Excalidraw plugin does.

## D130. Double-clicking a .whitey file (2026-12-26)

Windows didn't offer Whitey for `.whitey` files, because the installer never registered the type. Whitey also ignored files it was started with.

- **The installer registers `.whitey`** for the current user, in `tauri.windows.conf.json`. In the shared settings it could also change the Android manifest. `installer-hooks.nsh` tells Explorer to refresh and removes the type on uninstall.
- **Whitey's own files show their board.** Opening `Documents\Whitey\workspace.whitey` or a file in `boards` goes to that board instead of making a copy.
- **Another file opens in a new tab the first time**, as Menu > Open does. The tab remembers the file's SHA-256, so the same file goes back to that tab, open or closed. Without this, every double-click would add a tab without her latest changes. An update also restarts Whitey with the same file.
- **Changes are not written back to the file.** Whitey saves in its own board, as with Menu > Open. Menu > Open still makes a fresh copy each time.
- **It waits for an open window or a presentation to close**, because switching boards under one could apply it to the wrong board.
- **Not included:** `.whiteybackup` files, and registering the type on Linux and Android.

## D131. Styles on part of a text (2026-12-26)

Josh asked for bold, italic, color and highlight on selected words, also in handwriting fonts.

- **Stored as ranges beside the text, format 26.** `marks` lists character ranges and only what differs from the box, so `text` stays plain and Find, handwriting looks, backlinks and older code keep working. Older versions would drop the styles without a word, so the format goes up.
- **A style that covers every word becomes the box's own**, so the buttons, Copy style and new words follow it. A highlight always stays a range, because a box has no highlight of its own.
- **The typing box is now a `contenteditable`.** A textarea can't show two styles. The browser does the editing and the styling (`execCommand`), which keeps its own Undo, spelling marks and phone keyboards working. It is marked as deprecated, but every engine Whitey runs in has it and nothing replaces it. Sticky notes and tables keep the textarea.
- **Words are pasted plain**, as before.
- **Without selected words, the buttons change the whole box**, as they did before this. Font, size and alignment are always for the whole box.
- **Highlights are as tall as the browser draws them**, so nothing jumps when typing ends, and all of them are drawn before any letters.
- **A box that already wraps keeps its width when edited.** Before, opening one she had made narrower widened it to 560 pixels, so making one word bold would have moved every line.
- **Not included:** speech bubbles, sticky notes and tables, and sizes or fonts for part of a text. Turning a text box into lettering takes the styles off.

## D132. Answers for handwritten sums, without AI (2026-12-26)

Josh asked for handwritten calculation without AI. Whitey reads a sum that ends in `=` and offers the answer beside it.

- **Reading is comparing shapes.** Each group of strokes is resampled to 24 points and compared with samples by dynamic time warping. Nothing is trained and nothing leaves the device. One set of rules picks the best way to split the line into signs that also makes a sum.
- **The samples are 1,560 characters by 60 people** from UJI Pen Characters 2 (CC BY 4.0, 138 KB with 560 letters from 20 of them). `+`, `=`, `/` and `×` are also made by program, and `÷` and the decimal point are rules, because the set doesn't have them. A few rarer ways to write 1, 2, 4, 5, 7 and 8 are made by program too, after tests with mouse writing on a PC.
- **A dot or short piece on the ink of a longer stroke is ignored.** A mouse button that bounces leaves them, and a hidden dot was read as a decimal point.
- **Measured with writers left out of the samples:** 224 of 250 simulated sums right with other people's samples only, and 245 of 250 with one sample of each sign by the same person. The sums were put together from single characters, so real sums can do worse.
- **Nothing is added without a tap, and the button shows the whole sum.** A wrong reading that looks like an answer would be worse than none. A line that only reads as a sum with one bad fit is left alone, and so is one where every sign is a bit off: those are words. A sign that looks much more like a letter also stops it. In a simulation with writers left out of the samples, about 13 of 160 words before an `=` still got an offer. Before both rules it was about half. Tiny writing may be further off, because one pixel of shake is large there.
- **It learns from accepted answers**: the six newest samples of each sign, on this device. Characters in a handwriting font count too.
- **The answer is text**, in her handwriting font if she has one with numbers, otherwise Caveat, as tall as her digits. In a comic panel without room beside the `=`, it goes under it, so the panel doesn't cut it off. It doesn't follow later changes; tables do that.
- **The working-out is the table's** (`formula.ts`), so both give the same results.
- **Not included:** fractions, powers, roots, several lines, and a setting to turn it off.

## D133. Equations typed as LaTeX (2026-12-26)

- **A text item with `tex: true`, format 27.** Color, size, links, Find, Layers, turning and copying work without new code. Older versions would show the LaTeX as words, so the format goes up.
- **MathJax 3.2.2 draws it as outlines**, which go straight into the canvas and into SVG without fonts to embed. KaTeX makes HTML, which a canvas can't draw. MathJax adds 1.6 MB to the app (573 KB compressed) and loads only with the first equation.
- **Only the basic, AMS, cancel and color packages** are in, so an equation can't add links, scripts or styles.
- **Characters MathJax has no outline for**, such as ñ and ₱, are drawn with a font of the device.
- **LaTeX that can't be read shows as typed**, so nothing is lost.
- **Copying gives `$$ … $$`**, which Obsidian reads.
- **An equation keeps its proportions**, because it has no lines to wrap. Bold, fonts and highlights don't apply.
- **Not included:** turning handwriting into LaTeX, chemistry, numbered equations and own macros.

## D134. Fill bucket (2026-12-26)

Tap inside a drawing to color that part.

- **The color is an ordinary shape without a line** (`kind: "free"`, `width: 0`, `paint`), under the ink. Undo, saving, exports, Layers and recoloring work without new code, and the format stays at 27.
- **It looks at what is drawn.** The lines go into a grid of at most 400,000 cells, and the search spreads from the tap. An area that takes up a part of the screen is searched again with smaller cells. Four million cells took two seconds on a PC.
- **Lines are shared.** Each cell of a line goes to the nearer side, so there is no bare rim, and two colors meet under the middle of a line. The same rule ends the color in the middle of a gap.
- **Gaps:** when the color would run out, openings of 4, 7, 11, 16 and 24 screen pixels are closed in turn, the smallest that works. Up to 11 pixels an opening also separates two closed areas, such as a head and an ear or a sun in the sky, if both are clearly wider than the opening. Otherwise coloring one would color the other too. This holds only beside a loose line, one with the same area on both sides, as at the ends of an opening. Between two closed things, such as circles close together, the color goes through.
- **Nothing gets covered.** The color goes under everything, except what lies beneath the tapped spot and would hide it. On a sticky note or picture it goes on top only inside lines drawn there.
- **Tapping a color again changes it.** A closed shape with nothing beneath it takes the color itself, so they move together.
- **Panels and frames:** a comic panel's edge closes the area and the color belongs to the panel. An empty panel gets a background. Board frames don't count, so an empty one isn't filled.
- **Locked:** locked shapes keep their color, and locked line art can be colored under.
- **Eraser:** Precise leaves color without a line alone, because cutting a bit of ink would delete it all. Whole strokes removes it. This includes such shapes from Excalidraw.
- **Toolbar:** buttons are narrower in windows up to 1840 pixels, so everything still fits in one row (5 pixels since D135).
- **Not included:** gradients, patterns, a gap setting, filling by dragging, and coloring inside pictures.

## D135. Smudge tool (2026-12-26)

Drag over ink and color to blend them, like a finger over wet paint. It works on pen lines, highlighter, shapes and the fill bucket's color alike.

- **The smudged part becomes a picture.** A smear has no outline or line width, so it can't stay a line. When she lifts, the 4-pixel cells that changed are stored as a PNG item (`smudge` holds their outline) and cut out of the lines and shapes they came from (`cut`). The rest stays a line or shape: sharp at any zoom and editable. Turning whole lines into pictures would have made all of them soft.
- **Saved format 28** adds `cut` and `smudge`. Older versions would show the lines under the smear, so they refuse the board.
- **Smudges in the same spot become one picture,** up to 4,096 pixels a side. Cells lie on a grid shared by the whole board, so cuts add up without slivers.
- **What stays sharp:** text, sticky notes, pictures, tables, connectors and everything locked. Lock the line art to blend only the color under it. Things in different comic panels don't mix.
- **The color runs out** after about three widths of the tool with a mouse or finger. A pen carries it farther when pressed harder. There is no setting for this yet.
- **Storing takes a moment,** so undo waits for it, and a quick next drag starts once the last one is stored. Switching boards and closing wait too.
- **Eraser:** Precise rubs the smear out where it passes. Whole strokes removes the whole smear.
- **Bucket:** smudged lines still close an area. A tap on a solid smear explains that it has to be rubbed out first, because its pixels have no single color to change.
- **Key and place:** J, after the bucket. On a phone it is under More. Toolbar buttons are 5 pixels narrower in windows up to 1840 pixels instead of 3, and a toolbar down the side has room for one more.

## D136. Learning from corrected words and table numbers (2026-12-27)

Josh asked that a correction helps the next time. It works by comparing and remembering, without AI, and stays on the device.

- **Numbers in tables have two readers.** The device's reader can't learn, so the one for sums (D132) reads the ink too. If they disagree, its answer comes first and the device's guesses stay as choices.
- **Something else has to say that it is a number.** The sums reader turns "Mon" into 404. The strict check that keeps words out of sums also refused 87 of 600 single digits, so numbers go without it. Instead its reading only counts when the device's reader saw something like a number, or saw nothing. Offers after a pause still need a digit from the device's reader.
- **It learns when numbers are put in the table,** also uncorrected ones, as sums do. Tables and sums share the samples: the six newest of each sign. If the typed number has as many signs as were read, each sign is learned. A single digit is learned from all of its ink. Otherwise nothing is.
- **Measured** with the 60 writers of UJI Pen Characters 2, the writer always left out of the samples, with numbers put together from single characters: 584 of 600 single digits and 226 of 240 numbers of two or three digits right. With one sample of each digit by the same writer it was 594 and 236. Real numbers can do worse.
- **For words it remembers the text, not the shape.** Names and slang are what the device's reader misses. A line in Make it text or Ideas to sticky notes is compared with what was read, and each changed word is kept as "read" and "should be". The newest 500 stay.
- **The same misreading is filled in,** and what was read becomes the next choice. A reading that is one or two letters off only gets the corrected word as a choice. So does a reading of up to three letters, because those are mostly ordinary words.
- **Not learned:** words left as they were, capitals and punctuation, and changes too big to be a misreading (more than half of the letters).
- **The newest correction wins.** If a remembered misreading turns out right once, it is forgotten.
- **Forget what it learned** is in Preferences > General. It clears words and signs, also those from sums. Reset all preferences doesn't, because these aren't settings.
- **Not included:** moving what was learned to another device, backups of it, and changes to Find, which already allows small mistakes.

## D137. Dark mode and Night paper (2026-12-27)

Josh asked for a true dark mode, after a look at how other drawing apps and whiteboards do it.

**What others do**

| App | How | What people say |
|---|---|---|
| Excalidraw | inverts the whole drawing in dark mode | colors and pictures come out wrong (issues [3531](https://github.com/excalidraw/excalidraw/issues/3531), [6669](https://github.com/excalidraw/excalidraw/issues/6669), [10127](https://github.com/excalidraw/excalidraw/issues/10127), [6516](https://github.com/excalidraw/excalidraw/issues/6516)) |
| [tldraw](https://tldraw.dev/sdk-features/themes) | named colors, each with a light and a dark version | works, but only without free colors |
| [OneNote](https://techcommunity.microsoft.com/blog/microsoft_365blog/go-dark-mode-and-more-on-onenote/653056) | shows ink in another color than it was drawn in | |
| GoodNotes | only the menus are dark | [a request for a true dark mode](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/46042741-true-dark-mode) has over 1,100 votes; black ink vanishes on dark paper, and dark notes print badly |
| FigJam | none | [a request](https://forum.figma.com/suggest-a-feature-11/dark-mode-for-figjam-8472/index22.html) for a dark background per board that leaves sticky notes alone |

**What Whitey does**

- **Two separate things.** Light, Dark or Same as device is for the toolbar, menus and windows on this device. The paper belongs to the board, so it looks the same everywhere. Night is the sixth paper, `#1e1c23` instead of black, so that light ink doesn't glare.
- **Light stays the default,** also after updating. In dark mode, new boards and templates start on Night. Existing boards keep their paper. The window's title bar follows Whitey's setting, so with Light it is light even when Windows is dark.
- **Colors that are drawn never change on their own.** Inverting them would show a comic page in colors nobody picked. Instead the pen picks a color that can be seen: Ink becomes Chalk (`#f1ede4`) on Night, and very dark colors become a lighter shade. Everything with at least 3:1 contrast stays exact. So does every color from the eyedropper and, as Josh chose after testing `#2e0002` (it became bright red), every color added to a palette, with a note when it is hard to see. Only the colors that come with Whitey change.
- **Ink goes by what is under it.** On a sticky note, table, link card, painted shape, speech bubble or light picture it stays dark on Night too. The palette keeps the color that was picked, so Ink is Ink again on the next light board.
- **A warning before the paper changes,** if something would vanish: Cancel, Keep the colors or Make them light, and the reverse on the way back. Paper and ink are one undo step. Dark ink that is pasted or placed on Night gets the same offer in a message.
- **Notes, tables, link cards and pictures keep their paper.** They are things lying on the board.
- **Highlighter and watercolor** darken what is under them on light paper, which hides them on Night. There they are drawn normally and the words go on top.
- **Exports** on Paper look like the board. On White, light ink is made dark, with a choice to keep it. The same goes for Frames to PDF. The board isn't changed. See-through exports keep the light ink.
- **The dark styles are made by the build** (`scripts/dark-css.ts`) from the light ones: every rule with a fixed color gets a dark copy behind it. So light mode stays as it was, and a new window is dark without extra work. Faded buttons fade less in dark mode. The eye and lock in Layers and the hint on a new idea are clearer in both. A `/* paper */` comment in a rule leaves it alone.
- **No white flash:** `public/theme.js` sets the theme before anything is drawn, and Android's start screen begins dark. On Windows, a color set on an open window came too late, and it stayed white for up to 0.9 s. So `open_window` in `lib.rs` makes the window itself, with its theme and color (`"create": false` in `tauri.conf.json`). The board starts on Night paper until the saved one is read.
- **Saved format 29,** because older versions would show a Night board on cream paper with its light ink lost.
- **Not included:** dark sticky notes, a paper color of her own, dark versions of pictures, and switching the paper of all boards at once.

## D138. Combining shapes, corners, shadows and placed labels (2026-12-27)

Four ideas left in the plan. What others do:

- **Figma:** [union takes the look of the top layer, subtract that of the bottom one](https://help.figma.com/hc/en-us/articles/360039957534), and the upper layers are cut away. [Sketch](https://www.sketch.com/docs/designing/shapes/boolean-operations/) cuts the same way.
- **Labels on arrows:** Excalidraw lets people [drag them along the line](https://plus.excalidraw.com/changelog) since September 2026, and [tldraw](https://tldraw.dev/blog/release-notes-20240208) since 2024. Excalidraw's changelog has nothing on combining shapes, shadows or a choice of corners.

**Combine**

- **Join and Cut out, as in Figma.** Joining keeps the look and the place of the top shape, cutting those of the lowest. Overlap-only and exclude are left out, because nobody asked for them.
- **The result is an ordinary free form,** so coloring, the bucket, labels, Hand-drawn, resizing and exports work as before. It can't be taken apart except with Undo.
- **Each separate piece becomes a shape of its own.** A bar that is cut in two can be pulled apart. Shapes that touch nothing are left alone when joining.
- **Arrows, labels and links:** arrows to any joined shape go to the whole. Joined labels are put together. A cut shape keeps its label on the biggest piece, and arrows to what was cut out come loose.
- **[polygon-clipping](https://github.com/mfogel/polygon-clipping) does the geometry** (MIT, about 30 KB). It can fail on sides that are nearly the same, so corners are put on a grid of a millionth of the size first, and on a coarser one if it still fails. A test joins and cuts 150 random sets with many shared corners and checks points inside and outside.
- **Small corners stay adjustable.** If all shapes have the same slightly round corners, the sharp forms are combined and rounded afterwards, so the slider still works and the inner corners match. Otherwise each keeps its own, or a pill would lose its ends.

**Corners**

- **A share of what fits, 0 to 1,** instead of a fixed size, so a pill stays a pill when it is resized. For boxes, diamonds, triangles and free forms with straight sides. Shapes that weren't touched keep the corners they had.
- **For selected shapes.** Copy style takes corners and shadow to others. New shapes start as before.
- **Arrows reach round corners and free forms.** Before, they stopped at the box around a free form. Arrows to imported Excalidraw forms get a little longer by this.

**Shadow**

- **One soft shadow, on or off,** like the one of sticky notes. It grows with the line, so shapes drawn at any zoom look alike, and falls down however the shape is turned.
- **Only around the shape.** An empty box stays clear inside. Lines have none.
- **The bucket ignores it,** and the screen keeps a picture of it, because blurring in every frame is slow.

**Labels**

- **Drag the label,** or use Label position in the Connector menu. Near the middle it snaps back to its usual place, where it also moves aside for other things. Once placed, it stays at its share of the line.
- Dragging a loose arrow by its label used to move the arrow. Now it slides the label, and the line moves the arrow.

**Hand-drawn curves:** a curve in a combined shape is a row of short pieces, too short to wobble one by one. It is now drawn in one go. Imported forms with many corners get this too, so their wobble looks different than before.

**Saved format 30,** because older versions would lose holes, corners and the place of labels when saving.

## D139. Verify downloads before installation (2026-12-27)

- Keep the board format at 29. Patch the JSON parser. Use the existing time library for local backup names, falling back to UTC when the device cannot supply its offset. A failed time-zone lookup must never block recovery.
- On Android, bind verification to the exact release and ABI. A single background operation checks the checksum file and the downloaded bytes, including retries, before asking Android to install. Leave signature enforcement and consent with Android. Opt out of automatic backup and transfer, and keep manual exports available.
- Only the separate Whitey Test package with the test flag can enable WebView inspection. Check the final application ID and debugging flag in both production APKs before signing.
- The v0.2.24 release audit caught [RUSTSEC-2026-0724](https://github.com/RustSec/advisory-db/blob/main/crates/zbus/RUSTSEC-2026-0724.md) on both zbus 5 and 6. Require at least 6.9 and keep audit enforcement. The [temporary Tauri plugin](../src-tauri/vendor/tauri-plugin-single-instance/README.md) keeps the shipped Windows and macOS source and incorporates the Linux migration. Verify delivery to the first window with two processes.
- Only validated web URLs need an external handler. Use the same desktop launcher with Windows ShellExecute and Android's system handler. Only the desktop updater needs a notification. Pass a semantic version to a native command that owns the text and remove the general notification permission. Flatpak handles Linux updates.
- Display startup errors and update headings as text. Build equation graphics with SVG elements and serialize the same elements on export. Preserve the existing equation engine for this patch. Migrate MathJax separately with font, currency, clipping, error, offline startup and export comparisons.
- Keep normal swipe inertia. If the phone tools settle between pages, align them after scrolling ends. A second touch cancels pending alignment.
- Pull requests use test keys. Keep the stable Windows and Android keys in separate jobs with no app build. Check the actual Android certificate bytes and exercise the same reader on development builds. Pin third-party actions. Check the hosted build provenance of all four packages and verify uploaded digests before approving a draft.
- Direct GitHub download links supersede the country-counting redirect. Serve a restrictive script and frame policy. Local inline styles remain necessary for the drawing demos. See [Security](../SECURITY.md).

## D140. Opened files and the window (2026-12-28)

- Values from a board or backup are checked where the file is read: item colors must be real hex colors (anything else becomes ink, and the item stays) and preview pictures must be complete base64 images. Good values are kept exactly as they were written, so the board format stays at 29.
- The window only shows Whitey's own pages (`own_page` in `lib.rs`). Links still open in the browser.
- The content policy in `tauri.conf.json` names scripts, frames, forms and the base address explicitly.

## D141. Study covers, SVG drawings and GIFs (2026-12-28)

Three ideas left in the plan, all about pictures. What others do:

- **Covers:** [GoodNotes](https://www.goodnotes.com/blog/tape-tool-tips-tricks) has tape that opens with a tap. Its users [asked to show or hide all of it at once](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/48476552--tape-show-hide-remove-all-tapes-at-once?page=2), without deleting it. [RemNote](https://help.remnote.com/en/articles/6511625-image-occlusion-cards) covers parts of a picture and makes a flashcard of each.
- **GIFs:** in Miro they [play once or for 8 seconds, and start by pointing at them](https://community.miro.com/ask-the-community-45/issues-with-gifs-13295?postid=77360). People there ask for endless looping, and others for a way to stop them.
- **SVG:** browsers draw an SVG used as a picture [without running its scripts or loading anything](https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_image).

**Study covers**

- **Part of the picture,** not items on top of it, so they follow when it is moved, turned, flipped, cropped or copied.
- **A tap opens or closes one,** with Select, the Hand and in Present mode. Dragging still moves the picture. Ink over a cover doesn't get in the way, so a guess can be written on it. Pens keep drawing.
- **Which covers are open isn't saved** and can't be undone, because looking isn't a change to the board. A board opens with everything covered.
- **An open cover keeps a dashed outline** on the board. Exports leave that out, and otherwise show covers as the board does. An SVG export gets a finished picture, so the answers aren't inside the file.
- **Not included:** scores, a schedule for repeating, covers over other things than pictures, and a choice of color.

**SVG drawings**

- **Turned into a PNG when added,** so nothing from the file but its pixels reaches a board, an export or another device. It is drawn four times larger than shown, from 1,024 up to 4,096 pixels. The cost is that it gets soft when zoomed in further, and its parts can't be edited.
- **Checked first:** at most 10 MB, and at most 500,000 drawn parts after following everything that repeats. A 1 KB file can ask for millions, which would freeze the app.
- Pictures in Excalidraw drawings go the same way.

**GIFs**

- **They loop while on screen,** and stop off screen, in a hidden window, and while something is drawn or moved, so the pen stays fast.
- **Stop is saved with the board** and shows the first picture. If the device asks for less motion, GIFs wait for Play.
- **The browser reads them** (ImageDecoder), away from the drawing. Where that is missing, they stay still as before. A reader of our own would work everywhere, but would hold up the pen with large GIFs.
- **Each GIF keeps one canvas and copies the pixels of the next picture into it.** On a Windows PC, four GIFs of 480 × 270 then took 13 to 20 MB of graphics memory. A new ImageBitmap for each picture, drawing the decoded pictures directly or drawing them into a canvas took 800 to 860 MB, because the web view keeps each picture it has drawn.
- **GIFs change at shared moments, 20 times a second.** Each keeps its own speed. Four GIFs then had the board painted 20 times a second instead of 43.
- **They also wait in a minimized window.** On Windows only the window's own size (0 by 0) tells, because the page still counts as visible.
- **Only the area of the GIF is painted again.**
- Previews, exports, recordings and pinned references show the first picture.

**Saved format 31,** because older versions would drop the covers when saving, and show the answers.

## D142. Task board, dates and small helpers without AI (2026-12-28)

Josh asked for the rest of the plan before the stable build: a task board, dates with reminders, continuing a pattern and learning habits. All of it is fixed rules on the device. Nothing goes online. The saved format stays 31, because everything on the board is an ordinary item.

**Task board and Brain dump**

- **Columns are boxes with a title, cards are sticky notes.** Whitey finds a column by its title, so a renamed one stops being a column. A hidden mark in the file would survive renaming, but would need a new format and a new kind of item.
- **Columns follow the Hand-drawn setting** for new shapes when the board is made.
- **Brain dump shows each line as a card first.** Whitey doesn't guess whether a line is a task, an idea or a note. The person unticks.
- **Handwriting is read only when selected,** as in Make it text, and the words are checked before they join the list. Selected ink alone opens this step. The handwriting stays on the board. It is all in `src/ui/brain-dump-ink.ts`, so it can be taken out again: Josh asked whether Brain dump reads handwriting, but hasn't confirmed adding it.
- **Columns grow together** when To do is full. Without a To do column, three new ones go in an empty spot.
- **Not included:** assigning people, sprints, reports, a timer.

**Dates**

- **Read again each time Dates opens,** never saved. The words on the board stay the only source.
- **Words like tomorrow get the day written behind them,** as in "tomorrow (Dec 29)". Otherwise the same note would mean another day each morning. Brain dump does it for each card. In notes and text boxes it happens when the offered reminder is taken, because "tomorrow" in a story isn't a date.
- **A date without a year** counts as passed for 60 days, then as next year's. 3/4/2027 follows the order of the device's dates. On Windows that is its own date setting, because the web view only goes by the language. Hours from 1:00 to 6:59 without am or pm mean the afternoon.
- **Handwriting:** the first of the reader's guesses with a date in it counts, because "Jan 5" is easily read as "Ian 5".
- Ticked lines, hidden items and cards in Done are left out.

**Reminders**

- **They only work while Whitey is open.** Whitey has no background service, and its [desktop notifications can't be scheduled ahead](https://docs.rs/crate/tauri-plugin-notifications/0.4.6/source/README.md) on every system it runs on. A missed one shows when Whitey opens next. The dialog says so before one is set.
- **The Windows notice has fixed words** and never shows the note, because it can appear on a locked or shared screen.
- **Kept on the device,** outside boards and backups. A copy of the board on another device would otherwise remind twice.
- **An offer appears after writing a date,** and stops after three were let pass. The bell in Dates always works.

**Continue a pattern**

- **Offered only when three or more pieces fit one rule:** even gaps, with looks that repeat or numbers that count by the same step. If they don't fit, there is no button, rather than a wrong guess.
- **Duplicate repeats the last copy's move,** as [PowerPoint does](https://bugs.launchpad.net/inkscape/+bug/813019).

**Habits**

- **An extra row, never a new order.** In [a study of adaptive menus](https://kgajos.seas.harvard.edu/papers/kgajos-avi06.pdf), people liked a separate row with copies of what they use, and moving the originals disoriented them. So the Menu shows up to three commands from inside its categories after three uses each, in menu order.
- **Counted on the device only,** and cleared by Forget what it learned.

## D143. A loop with the fill bucket fills every closed part inside (2026-12-28)

Josh saw this in a video of someone coloring a comic in Clip Studio and asked for it in v0.2.27.

- **It is the bucket, not a new tool.** A tap fills one part as before. Drawing around something at least 16 screen pixels wide and high is a loop. A shorter or flat drag still counts as a tap, so a shaky tap doesn't change.
- **Only parts all the way inside the loop.** A part the loop cuts through stays as it is, so the paper around a character is never filled. It closes the same openings as a tap, up to 24 pixels. The space between drawings that stand close together stays empty: their lines each go around an area of their own, and none of them makes up most of the edge.
- **Each part is filled as if it was tapped:** its own shape under the lines, or a new color for a part that has one. So single parts can be recolored afterwards. One Undo takes all of them back. The saved format stays 31.
- **Not included:** painting only inside one color. Josh may ask for it later.

## D144. Version 0.3.0 is a stable build without new features (2026-12-28)

Josh asked to finish the plan, make a stable build and then stop adding features.

- **Fixes and checks only.** The saved format stays 31.
- **Updating straight from 0.2.0 is checked too,** next to the version before. People skip versions, and 0.2.0 was the last stable build before this one. Every pull request installs it, opens a real board, updates and compares the files.
- **Words are typed where the board draws them.** The board places a line by its middle, the browser by the font's own height. The editor moves by the difference, measured for each font. Moving the board's words instead would have shifted text on every saved board.
- **The shadow of a hand-drawn oval without a color inside follows its line,** because the wobbly line can lie well inside the exact oval. With a color inside, the color already meets the shadow.
- **Cut out drops pieces thinner than half their line.** They look like dots, not like shapes. The largest piece always stays.
- **Between 1240 and 1420 pixels wide, the buttons for a selection sit closer together.** Hiding some behind a menu would have moved commands people know.
- **On Windows, handwriting is read in a process of its own.** Windows' reader still crashed on a board of 1,500 items, although its objects were kept for two seconds (the first crash is under 0.2.20 in [Testing](TESTING.md)). The fault is inside Windows, so Whitey starts itself a second time without a window, for up to 12 lines at a time, and ends that copy when it has the answers. A crash there loses nothing: the lines that are left are read again, and a line that stops the reader twice counts as unread.
- **On Windows, the part around a playing GIF is shown on a canvas of its own,** in ordinary memory, over the board. Windows' web view keeps what is painted on an accelerated canvas again and again: up to 3.8 GB with four GIFs over 300 lines, even on an untouched board. The real build stayed at 125 to 126 MB in three runs on a PC. Copying the part back to the main canvas took up to 3.7 GB. Taking the graphics chip away from the whole board used the least, but one run in 14 still reached 3.6 GB. Where a brush or a shadow touches a GIF, the main canvas is still painted. Using the separate canvas there too didn't lower the memory.
- **On Android, a GIF's own picture is kept in ordinary memory too.** On a Xiaomi, a picture in graphics memory left blank strips and stray colors on the board beside the GIF. With it in ordinary memory, 2 of 168 pictures of the finished build had a tiny blank spot, and four GIFs over 300 lines played at 60 instead of 9 frames per second at 100%. The separate canvas was clean there as well, but played at 22, so only Windows uses it.
- **The Boards button on a phone is always on a layer of its own.** On the same Xiaomi its shadow left colored specks around the top bar after every turn to sideways.
- **An unchanged backup takes the place of the last one for the same reason.** A board in an older format was backed up each time its tab was opened, also without an edit. In one long test that made 47 copies and pushed out 39 older backups, because each board keeps 60.
