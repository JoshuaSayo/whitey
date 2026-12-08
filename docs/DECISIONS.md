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
- **Kept apart from the app** (Josh asked whether it should be separate): CI skips changes that only touch `website/**`, and Vercel's `ignoreCommand` skips deploys when nothing in `website/` changed. App releases are tag-based and never include the folder. A separate branch was not used because it would never merge into main and its clips would drift from the app.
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
- Background and spots are board settings, not undo steps: changing them is saved right away, but Undo doesn't take it back.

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

## D27. Preferences, her own keyboard shortcuts and save timing (2026-12-08)
She asked for a cute, interactive editor for keyboard shortcuts; Josh added a choice of how often it auto-saves and her rule "make everything customizable, avoid hardcoding". This is phase 1 of the plan Josh approved (phase 2 palettes and dashed lines, phase 3 the toolbar, phase 4 boards in tabs).
- **One Preferences dialog** (Menu > Preferences, Ctrl+,) with General, Saving and, on the desktop, Keyboard shortcuts. Later phases add their own sections. The scattered switches (Hold to straighten, Open when Windows starts, Draw with finger on Android) are also here, and the menu keeps them so nothing moves away from her. "Look for updates by itself" (settings `autoUpdate`) is now a switch, read at each automatic check.
- **Shortcuts are data** (`src/model/keybinds.ts`): every action has an id, a label, a group and default keys; the key handler, tooltips (`data-kb`), menus, the Help list and Find / Present all read the keys in effect from `src/ui/keymap.ts`. Only her changes are saved (`settings.keybinds`), so new defaults in later versions still reach her, and her key always wins over a new default that would clash.
- **Up to two keys per action.** A combo is a string like `Ctrl+Shift+G`: modifiers in the order Ctrl, Alt, Shift; letters upper case; digits as the physical key (so Shift+1 stays "Shift+1" on any layout); other symbols as typed (`?`, `Ctrl++`). Cmd counts as Ctrl.
- **Never two jobs for one key.** Pressing keys that another action has asks "Swap them" (when replacing a key), "Use it here" or "Cancel". Esc, Space (hold to pan), Tab, Ctrl+C/X/V and Alt+F4 can't be taken and show as locked rows under "Always the same", with a reason when she tries.
- **Text boxes keep typing.** In the Find box only function keys of F-key actions (Help, Present, Next/Previous match) work; while editing text, only Bold/Italic keys that use Ctrl or Alt.
- **Save timing**: right away (1 s after the last change, at most 5 s, as before), every 30 s, 1 min, 5 min, or only when she presses Save. It still saves when Whitey closes or is hidden, so "only when I press Save" can't lose work on a minimize or app switch; the status bar says "Not saved yet (Ctrl+S)". Backups every 5, 10 (default) or 30 minutes. Stored as `settings.autosave` / `settings.backupMinutes`, left out when default.
- **Cute, in Whitey's style:** key caps that press down, a wiggling dashed cap with a blinking cursor while it listens, a pop and two sparkles when a key is set, the clashing row glowing pink, `o_o` / `>_<` faces in the speech bubbles, groups tinted with the sticky-note colors, and a little "H I ♥" key row. All motion stops with "reduce motion".

