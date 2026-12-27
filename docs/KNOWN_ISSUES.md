# Known issues and limitations

- Words in a text box move 6 to 7 pixels down at 200% zoom when you start typing, and back when you finish (1 to 2 at 100%). Older than 0.2.12; table cells and sticky notes stay within 1 pixel on the PC.
- **Brushes** paint whole strokes, not pixels: their colors don't blend while you paint. Use Smudge afterwards. The texture of the pieces can shift when you erase part of a stroke. While you draw, Watercolor, Wet wash and Marker darken what is under them only after you lift the pen. SVG exports include each brushed stroke as a picture.
- **Imported brushes** keep the tip, spacing, scatter, turning and (from Procreate) the grain. Wet mixing, dual brushes, tilt and color changes don't carry over. A shape or grain that lives inside Procreate isn't in the file, so Whitey uses a similar one of its own and says so. Neither format is documented by its maker. Clip Studio's `.sut` files aren't supported. Width and thin ends are matched to the preview inside a Procreate brush, so they are close, not exact. The light and dark in a scratchy brush match the preview on the whole, not mark by mark: the marks of a coarse brush can still be a little bigger, and a line with a large paper texture can come out pale where the paper is bare. A brush without a preview gets an estimate. A few brushes with very wide paper, such as Barely There, repeat its marks along a line tilted by almost exactly 8 or 98 degrees.
- Boards saved by 0.2.7 or later can't be opened by older versions. Boards saved by 0.2.8 need 0.2.8 or later. Boards saved by 0.2.9 need 0.2.9 or later. Boards saved by 0.2.12 need 0.2.12 or later. Boards saved by 0.2.16 need 0.2.16 or later. Boards saved by 0.2.17 need 0.2.17 or later. Boards saved by 0.2.18 need 0.2.18 or later. Boards saved by 0.2.19 need 0.2.19 or later. Boards saved by 0.2.20 need 0.2.20 or later. Boards saved by 0.2.21 need 0.2.21 or later.
- **Styles on some words** work in text boxes, not in speech bubbles, sticky notes or tables. Font and size are for the whole box. Copying words out of a text box and pasting them leaves their styles behind. Turning a text box into lettering takes them off. The eyedropper isn't offered while words are selected. With a phone sideways and its keyboard open, there is no room for the style buttons: press Back to close the keyboard and they return while you keep typing. While typing, a highlight also covers the space at the end of a line; the finished text leaves it out. At some widths a line can break at a different word while typing than after, which was already so in 0.2.18.
- **Math in cells** has `+ - * / ^`, brackets, SUM, AVERAGE, COUNT and COUNTA, within one table. Amounts with a currency sign, a percent sign or a unit (`$20`, `50%`, `3 days`) count as words, so SUM skips them. Tapping a cell while typing a formula goes to that cell instead of adding its name. Versions before this one show the formula as it was typed.
- **Handwritten sums can be misread**, so check the sum on the button before tapping it. In a simulation with other people's digits, about 9 in 10 sums were read right before Whitey had learned anything. One line only, ending in `=`, with numbers, `+ - × ÷ /`, a decimal point and brackets. No fractions, powers, roots, letters or percent. Signs that touch or are drawn in one stroke together are not taken apart. A word followed by `=` can now and then get an offer. The answer is ordinary text and doesn't follow later changes to the writing.
- **The fill bucket** closes openings of up to about 20 pixels on the screen, and the color bulges a little in the wider ones. An area that reaches more than about one screen past the edge needs zooming out first. The color doesn't follow later changes to the lines, and moves with them only if both are selected. Highlighter, text, pictures and tables don't stop the color, and there is no coloring inside a picture. Beside loose lines, such as letters and hatching, spaces of up to 11 pixels can stay empty; zooming in or tapping there again colors them. Very detailed areas get at most 1,000 corners.
- **Smudged parts are pictures.** They are as sharp as the screen was while smudging and get soft when zoomed in further; the rest of the drawing stays sharp. Changing a line's color afterwards doesn't change its smudged part, and the bucket can't recolor it. Select the smudge together with the drawing to move both. Highlighter stops darkening what lies under it in the smudged part. Around see-through color, a very faint line can show at the edge of the smudge. Each smudge stores a picture, and undone or replaced ones stay on disk until Whitey cleans up unused pictures. With hundreds of lines on the board, each drag starts with a hitch of 0.1 to 0.2 seconds, and storing it takes up to 0.4 seconds on a phone.
- **Equations** use MathJax's LaTeX: the basic commands, AMS, `\cancel` and `\color`. Chemistry, own macros and numbered equations don't work. Typed letters can't be styled on their own except with LaTeX. The words in an equation are outlines, so they can't be searched in a PDF. Handwriting isn't turned into LaTeX.
- **Pen numbers in tables can be misread**, so check them before tapping Put in table. Writing about as tall as the rows works best; when every cell is full of much taller writing, digits can end up with the wrong number. Only numbers are offered, without currency or percent signs. Windows' reader got neat simulated digits right and Android's got neat simulated numbers and four written by hand, so real use is barely tested. On Linux, the device's reader often misses a 1 on its own: no offer appears, but Read numbers reads it. Where no reader is installed, Read numbers also takes words written in cells for numbers, so clear those lines.
- **Learned corrections** stay on one device. Whitey fills in a corrected word whenever the same misreading comes back, also when that word was right this time. What was read is the choice beside it, and leaving it that way once makes Whitey forget the correction. Changed capitals and punctuation aren't remembered. Find doesn't use the corrections.
- **Tables** have no sorting, merged cells or pictures in cells. One table holds up to 200 rows, 40 columns and 2,000 cells. Pasting keeps the words of a spreadsheet, not its colors or widths. With the phone sideways, the selection's buttons can appear under a cell near the bottom before the second tap of a double-tap. Move the board up first.
- **Excalidraw drawings** open in Whitey, but Whitey can't save as Excalidraw. Arrows with several bends become pen lines and stop following what they pointed at. Special arrowheads become ordinary ones, dotted lines become dashed, and every shading pattern becomes Whitey's own. Words use Whitey's fonts, sized to take about the same room. Embedded web pages become link cards. Obsidian notes keep pictures in other files, so those are missing, and links to other notes are left out. Whitey lists the bigger changes when it opens the file.
- **Handwriting fonts** work in text boxes and speech bubbles, not on sticky notes or in tables. Letters don't join, so cursive shows with gaps. While you type, letters only take turns between your versions; the full variation comes back when you finish. Curved sound effects do the same. An exported font has no Caveat for missing letters, so other apps show those in a font of their own, and Word repeats the first version of each letter unless Use Contextual Alternates is on (Font > Advanced). Letters you haven't written use Caveat, which looks thinner and smaller than most handwriting. An accent typed as a separate character also uses Caveat. After you edit a font, text on other boards keeps the older version, listed as "(as it was)". Over 100 duplicates of one box in view, each with a different size, also move slowly. Speech bubbles in handwriting are drawn letter by letter, so a board with thousands of handwritten letters in bubbles moves less smoothly.
- **Double-clicking a .whitey file** works on Windows only. Changes are saved in Whitey's own board, not in that file. If another app was set to always open these files, choose Whitey once under Open with.
- **Repeat** adds up to 1,000 items at once, fewer when the drawing has long pen lines. The copies don't follow later changes to the drawing.
- **Shift colors** leaves black, white and gray without a color of their own: only Brightness changes them. Going all the way to white or black and then closing the menu loses the colors, except through Undo.
- In SVG exports, large handwritten words can sit a little lower than on the board.
- **Hand-drawn shapes** change their wobble a little when you resize them, because the lines are drawn again for the new size. Labels are always in the Caveat font. Letters it lacks, such as Japanese, use the device's own font.

- **Android Back** closes the frontmost panel, then frame focus, then a selection. On a bare board it sends Whitey to the background. If the on-screen keyboard is open, Android may hide it first. Tap **Done** beside the frame name to return to the previous view.

- At low zoom, frame names have room for up to two lines, including when an item count is visible. Very long names or enlarged text can still exceed two lines. If the space above and below is occupied, Whitey skips the label to keep nearby frames clear. Open **Mini-map → Frame overview** to find any frame by name.

- **When storage is full**, keep Whitey open and free up space. Save again or save a copy to another drive. A failed desktop close can be cancelled. Android may stop a background app before it finishes writing. Check the saved status before leaving. If the board list is read-only, restore access to the storage folder and reopen Whitey.
- The [Linux Flatpak](LINUX.md) targets x86-64 desktops with Flatpak and a working file picker. Updates come through Flatpak, so Whitey itself does not announce them. A copy installed from a file gets none until it is [switched over once](LINUX.md#if-you-installed-whitey-from-a-file). On Wayland the desktop can override pinning and window placement. If access to a recent file expires, reopen it through the picker.
- Virtual displays and synthetic input cannot establish physical stylus support.

- **Copy section** brings direct frame links by choice. It leaves out saved places, links to other boards, hidden layers and folded descendants. A partially visible picture or panel keeps its editable source. Use PNG for a flattened copy. Placement suggests space inside the view. On dense boards it can miss a narrow gap. The preview leaves room for the placement controls, including wrapped hints. If the whole copy cannot fit at minimum zoom, tap or use the arrow keys to pick a spot before choosing **Place copy**.

- **Back up all boards** leaves out My Stuff, scripts, time-lapse recordings, preferences and each board's automatic backups. Some cloud folders on Android can't show the file to Whitey again. Open it once with **Restore all boards** before you uninstall. Restoring a file that only streams needs free space for a temporary copy. Whitey 0.2.4 and earlier can't open these files.

- **Device handoff** checks .whitey copies up to 32 MB. Move the file yourself and compare codes, especially if you rename it or the destination only allows writing. Changes to the two boards are independent. Use Save a copy as… and Open a board file… for larger boards or if file checks are unavailable. Keep your original until you check the copy.
- **Boards** puts a board in one folder at most, with no folders inside folders. Folders and stars stay on this device, but travel in Back up all boards (empty folders do not). Boards found again after an older version forgot them have a date for a name. Backlinks reads open tabs only. Reopen them to check their links. Hidden, masked and edge-pinned items are skipped.
- **Pen gestures** use the Pen tool. Stylus only needs a device that reports a pen. All pen input also accepts a mouse or a drawing finger. Gestures skip grouped ink, locked or hidden strokes, highlights, comic panels, page markup and rulers. A scratch needs two real crossings per stroke. Tiny or very dense marks stay as ink.
- **Frames to PDF** exports up to 24 pages at a time, rasterized on white paper. It includes visible frame members within the page, including locked artwork. An overlapping item belonging to a different frame stays out. For a resized picture or frame, check the new page boundaries in the preview. Very large jobs can require fewer pages or a smaller scale. Mark up skips locked frames.
- **PDF import** places page images in document order. The board carries no original PDF, selectable text, form controls or working links. Choose unlocked files up to 40 MB and up to 12 pages per batch. For small type or detailed scans, add fewer pages together. Check unusual fonts and colours against the source. Cancelled imports can leave unreferenced images for Review files. Older WebViews that cannot encode in a worker may still pause while preparing a page.
- **Connected boards are local.** Update devices to v0.1.40 or later before moving format 18 files. Links across tabs stay local. Opening a portable copy does not reconnect its sources. If a saved place is deleted or its board is gone, relink or remove the jump.
- **Find across tabs** checks open boards and available handwriting readings. It skips hidden, tucked, folded and panel-masked text. For a crowded view, use Frame overview to reach names hidden by another frame title.
- **Pinned references** are temporary. A clipping is a snapshot at preview resolution (up to 1,440 pixels on its longest side). It stays visible after you hide, change or delete the source. Remove a clipping separately before sharing if it contains private information.
- Android document providers can decline or delay filename metadata. In that case the recent entry uses a fallback name.

- **Storage review is permanent.** Preferences > Saving > Review files checks Whitey’s managed local data. External files that lack embedded pictures or fonts and old clipboard contents may still need these files. Cancel if unsure. A damaged, inaccessible or oversized saved file can block cleanup.
- **Visible items only** excludes hidden layers, tucked items and folded branches from the copy. An editable crop still includes the original image. Use a rendered PNG to share only visible pixels.
- **Android file access.** Some document providers grant temporary access only. Moving or deleting a file can also invalidate access. Use Choose file again in Recent boards. The native picker and physical pen need device testing for this version.
- **Boards saved in v0.1.38 use format 17.** Update other devices before editing the same board. Keep an older copy if a device must stay on an earlier version.
- **Edge stickers** work on one unlocked, ungrouped note or picture at a time, outside panels and mind maps. One reference can stay open while you work. Pinning lasts until you close it or change boards. Tucked items stay in the board and full portable copies. Choose Visible items only to leave them out. Remove sensitive items before sharing an editable board.
- **Boards saved in v0.1.37 use format 16.** Frame order is independent of the layer stack. A board link points to a frame or Spot on this board. If you remove the target or copy just the link to another board, choose a new destination. Keep an older copy for devices still using v0.1.36 or earlier.
- **Turn into shape** works on one pen outline at a time. If Whitey cannot separate it from other marks, select just the outline. Ungroup it first if needed. Labels can use up to 240 characters. A very small shape can make its label hard to read, so enlarge it or zoom in.
- **Insert step** needs a connector attached at both ends. It can open a gap to the right or down with Make Room. It stops if it would split a group, cross frames, change protected work or overlap artwork. Move the obstruction or make a wider gap first.
- **Frames are named sections.** Their border does not crop drawings. Moving a border around existing items with the resize handles leaves membership unchanged. Use Move to frame or Leave frame. Unlock protected contents before moving the frame.
- **Ideas to sticky notes** takes up to 50 ideas at a time. Handwriting needs recognition support for the chosen language. You can always type or paste the list offline. Practice copies accept a single picture or a selection of strokes and simple shapes.

- **Android closes on launch in v0.1.33.** Install the [latest APK](https://github.com/JoshuaSayo/whitey/releases/latest) for the same CPU over the installed app. Android stores boards in private app storage. Do not uninstall or clear storage. Whitey cannot offer its own update until it can start.

- **Time-lapse stays local.** The current recording is stored separately from boards, copies and backups. A recording can include erased material and earlier versions of visible items. Hiding a layer filters the preview and export. Use the bin to remove the recording itself. Recording pauses at 16 MB per board. A sudden interruption can lose changes since the most recent completed write.
- **Replay has limits.** Layer replay uses the remaining layers in their current order. Recorded strokes are progressively revealed from saved points. Replays use the current paper, fonts and available pictures. Save video before moving to another device. Full-length exports on older WebViews may run in real time. Video resolution depends on the device, format and layout. Older engines with only MediaRecorder offer the compact preset. Even a supported 4K export can run out of memory or encoder resources. Try a shorter clip or smaller size. Video and GIF have in-memory export limits of 96 MB and 64 MB respectively.

- **Pen pressure needs Windows Ink.** WebView2 receives pen pressure, the eraser end and the barrel button through Windows Ink. In the XP-Pen driver ("Pentablet" app), keep **Windows Ink** enabled for pressure. If it is off, the pen still draws, as a mouse with uniform width.
- **Pen buttons and hover depend on the device.** Check Preferences > Pen and buttons to see the pointer and pressure Whitey receives. A side tap opens QuickMenu and a drag pans by default. If the driver reports a mouse right click, Whitey uses the mouse behavior. Hover preview requires pen hover events.
- **Three-finger taps may be reserved by the system.** Open Menu > QuickMenu if the gesture never reaches the board. Handwriting selection includes all regular pen strokes, even drawings, and skips highlighter strokes.
- **Show Desktop (Win+D) hides Whitey**, including when pinned. A desktop widget mode is not implemented (see [DECISIONS.md](DECISIONS.md), D8). Use the pin, or the taskbar, to bring it back.
- **Windows may show a SmartScreen warning.** The installer has no Authenticode signature. Whitey verifies its updater signature separately. [GitHub releases](https://github.com/JoshuaSayo/whitey/releases) provide SHA-256 checksums, VirusTotal links and build attestations. The WinGet workflow skips submission if the initial package is missing or the publishing token is unavailable. See [Windows code signing](RELEASING.md#windows-code-signing-optional).
- **XP-Pen hardware.** Pressure feel, latency and palm behavior must be checked there (see [TESTING.md](TESTING.md#manual-checks-on-her-pc)).
- **Large boards.** Dense scenes, a view showing the whole board and exports still require work proportional to visible content. See TESTING.md for the synthetic pan benchmark.
- **Fonts.** Sticky notes use "Ink Free" (bundled with Windows 10/11), falling back to "Segoe Print" and others.
- **Fonts for text boxes cover Latin letters.** Whitey's four fonts (Lora, Inter, JetBrains Mono, Caveat) include Latin and Latin Extended letters only; other scripts (Korean, Japanese, emoji) in those text boxes show in the system font. Her own fonts cover whatever their files cover.
- **Font files.** Removing a font from the library keeps it available to older boards. Review unused files separately in Preferences > Saving.
- **Faux styles for some fonts.** Caveat has no italic, and her fonts usually come as one file per style, so Bold and Italic on those are drawn by the browser (slanted or thickened) rather than from a real bold or italic face. Fonts that are two files (Regular and Bold) show as two fonts in her list.
- **Picture files.** Deleting an image from the canvas keeps the stored file until it is safe to remove through storage review.
- **Pictures cost memory.** Whitey queues decodes (two on mobile and four on desktop) and releases old images on board changes. After zooming out it returns to smaller previews where the WebView supports resizing. A full-resolution 4096 × 4096 image can still cost about 64 MiB, even with a small crop. Many large photos on one board may exhaust device memory.
- **See-through paint on Android.** The highlighter, Marker, Watercolor and Wet wash don't darken what is under them there, because that put blocks in the picture on a Xiaomi. Thin lines and text under them stay clear. Thick lines, notes and pictures under them look a bit paler than on a computer.
- **Regular Copy keeps editable items in Whitey and offers text to other apps.** To share pixels, choose Copy as image on Windows or Share as image on Android. If the system clipboard is unavailable or a PNG exceeds the 24 MiB Android sharing limit, save a PNG instead. Animated GIFs show their first frame. SVG files are not accepted.
- **Work shared across frames.** Frame focus protects a group, clipped panel or connected branch that reaches outside it. Tap Done to edit those connections on the full board. A page still clips anything extending past its edge. Use Check frame contents to inspect the crop before printing.
- **No tray icon or global hotkey.** Use the board switcher for open tabs.
- **Handwriting search is a best guess.** Find reads handwriting with Windows' own recognizer (English only; Windows has no Filipino recognizer) on Android, Google ML Kit (English and Filipino), or on Linux, a reader bundled with Whitey (Latin letters, so English and Filipino). Neat print reads well; joined-up or messy writing, Taglish, and words written over a drawing can be misread or missed. Notes beside a drawing are separated from it first, but a few letters can still end up with the sketch. Find forgives a letter or two, and searching the start of a word helps.
- **Linux reading has been tried on two people's handwriting, plus traced fonts.** Fully joined-up writing by a real person is untested. Very short words can be missed. A few loops or zigzags in a drawing can be taken for letters such as O or w, so a search for one or two letters may land on a drawing.
- **Windows needs its Handwriting feature.** If Windows has no handwriting recognizer installed (Settings > Time & language > Language & region > Language options > Handwriting), Find searches typed words only and says how to add it.
- **Very large boards aren't read for handwriting.** Boards with more than 6,000 pen strokes, and single scribbles of more than 300 strokes, are skipped so reading never slows Whitey down.
- **Android download.** Searching handwriting on Android needs a one-time download of about 40 MB from Google (asked first). ML Kit also made the APK bigger (52 MB in v0.1.10); since v0.1.11 each release has one APK per phone CPU type instead, about 15 MB for 64-bit phones and 11 MB for 32-bit ones (D24).
- **Android: 32-bit phones on 0.1.10 or older can't update in the app.** Their updater downloads the 64-bit APK, which Android refuses ("App not installed"). Install `Whitey_<version>_android-32bit.apk` from the releases page once (it installs as an update and keeps the board); later updates pick the right file. Intel-only Android devices without ARM translation are no longer supported.
- **PDF exports are a picture with typed text over it.** Typed text can be searched, selected and copied. Handwriting and words inside pictures can't. A line that wraps on the board is a separate line in the PDF, so some readers miss a phrase that crosses the break. Words at least half covered or cropped are left out. A word that is less covered is copied whole, so cover private words completely. Arabic and Hebrew have not been checked.
- **SVG font support varies by viewer.** Whitey embeds available bundled and imported fonts used by exported text boxes. System fonts, including Classic and the sticky note font, can look different on another device. For an exact visual copy, use PNG.
- **Update notifications only while Whitey is open.** Whitey checks for updates 20 s after it starts and every 6 hours while it runs; there is no background service. Clicking the Windows notification does not bring Whitey to the front by itself.
- **Android: uninstalling deletes the board.** Boards live in the app's private folder. Installing a new APK keeps them; uninstalling (or "Clear storage") removes them. Use Menu > Boards & backups > Back up all boards first and keep the file outside the phone.
- **Android: in-app updates start with 0.1.9.** Phones on 0.1.6 to 0.1.8 must install 0.1.9 from the releases page once; after that, Whitey offers each new version itself. It only checks while it is open (no Android notification), and Android asks once to allow Whitey to "Install unknown apps".
- **Android: a test APK from a pull request can't be updated by a release.** Test builds may be signed with a different key, and Android refuses to update an app signed with another key ("App not installed"). Uninstall the test build first (save a copy of the board first, uninstalling deletes it).
- **Android in-app updates.** The download and installer handoff have automated coverage with a simulated Android bridge. Installing a signed APK over USB checks the upgrade but leaves the phone’s “Install unknown apps” flow untested.
- **Physical Android coverage.** Keyboard size, file grants, pen buttons and palm rejection vary by device. See [Testing](TESTING.md) for the devices and interactions checked.
- **Windows startup on older installations.** Whitey 0.2.2 registers only for your account. An earlier version run as administrator could register for all users. If Windows denies access to that older entry, ask an administrator to switch it off in Whitey before uninstalling.
- **Android: copy and paste of pictures from other apps is untested**; the Picture tool and "+ Add > Picture" use Android's picker.
- **Hold to straighten guesses.** It turns a stroke into a clean shape only when the drawing is close to a line, box, circle, triangle or arrow; other shapes (stars, hearts, wobbly loops) stay as drawn. A triangle stays ink with straight sides (Whitey has no triangle shape to resize). Holding still mid-word can straighten a letter stroke; Undo puts it back, and My pens can switch it off.
- **Guides only while moving.** Things snap into line when they are dragged, not when they are resized or turned, and loose pen strokes are never snapped to (so handwriting doesn't pull things around).
- **The board pattern isn't exported.** Exports with the Paper background use the paper color, without dots, grid or lines.
- **Present: full screen not yet tried on Windows.** Presenting asks the window to go full screen (Tauri `setFullscreen`); it is tested in the browser build only. If Windows keeps the taskbar visible or the window doesn't come back to its old size, Esc still ends presenting.
- **Older Whitey versions open a 0.1.14 board read-only** (format 5; 0.1.12 and 0.1.13 boards were format 4). They say it was saved by a newer Whitey and never overwrite it; update first.
- **The eyedropper reads pictures by pixel.** On ink, shapes, text and notes it picks the thing's own color; on a picture it takes the pixel on screen, so a highlighter over a picture or a soft edge gives a blended color. It can't pick from outside Whitey.
- **Palettes stay on one device.** Like shortcuts, palettes and start colors live in each device's settings; boards keep their colors wherever they open.
- **Opacity and dashes are for the pen and shapes.** The highlighter has its own fixed see-through look and is never dashed; text and notes have no opacity.
- **One style per text box.** Choose a built-in font or import a TTF or OTF file. Size, weight, italic, alignment and colour apply to the whole box. Use separate boxes for different styles.
- **Undo history is not saved** between sessions (the board and backups are).
- **Shortcuts follow the key's letter, digits follow the key.** A shortcut set to a letter follows what the key types on her keyboard layout; number keys are matched by position (so Shift+1 works on any layout). Some combinations are taken by Windows or WebView2 before Whitey sees them (for example Alt+Tab, Win+anything, Ctrl+Alt+Delete), so they can't be used.
- **Keyboard shortcuts can't be changed on Android**, where the shortcuts list is hidden too. A tablet with a keyboard uses the default keys. Each device keeps its own settings, so keys changed on the PC don't carry over.

- **The toolbar layout stays on one device.** Like palettes and shortcuts, the button order, hidden buttons, side and phone dock live in each device's settings.
- **Customize toolbar is mouse, pen or keyboard on wide screens.** Dragging buttons with a finger works, but on phones the dock is changed in Preferences > Toolbar instead (no wiggle mode there). The phone dock always sits at the bottom (or the left edge when the phone is on its side); the toolbar's side choice is for wider screens.
- **Side toolbars on short windows.** A toolbar on the left or right uses smaller buttons in windows under 780 px tall, and with every button showing it fits from about 680 px; in shorter windows it scrolls. Hiding a few buttons, or the top or bottom position, avoids that.
- **Hide the toolbar isn't remembered.** Whitey always opens with its toolbar showing.

- **Closed boards are never deleted.** A closed tab's board stays in the Boards list, and its file in the `boards` folder, even when it is put away, so it takes a little space. If the tab list is ever lost, those boards come back as tabs.
- **Going back to 0.1.15 or older** shows only tab 1 ("My board"); the other boards stay in the `boards` folder untouched and reappear after updating again.
- **Undo is kept per tab only while Whitey is open.** Closing a tab drops its Undo steps, and so does quitting (as before).
- **Tab names, order and pictures stay on one device,** like the boards themselves. Board files copied to another computer open as new tabs with Open a board file….
- **Template text sizes are fixed** (the same on every screen); the board zooms to fit them when it opens.
- **The Fic planner doesn't count words.** Its word counts and the word count bar are filled in by hand; Whitey can't read a fic from an archive (there is no public API) or count words written elsewhere.
- **Narrow windows hide two buttons.** Between 601 and 900 px wide (a narrow window, a small tablet or a foldable), Spots and Layers are only in the Menu (View spots, View layers), so the toolbar keeps to one row. Below about 810 px a desktop window's toolbar still takes two rows.
- **The Picture tool can't be cancelled by Esc while the file picker is open** (the picker is Windows' or Android's own). Closing the picker adds nothing.
- **Steady lines are tuned without her pen or mouse.** The levels were set from test lines in the browser; how they feel with the XP-Pen and her mouse, and the delay on her PC, are unknown until she tries them. At high levels a fast corner is rounded by up to about 12 px.
- **"Zoom in and out" for the mouse wheel is made for a mouse.** On a touchpad a pinch then scrolls and two fingers zoom, because the browser reports a pinch as Ctrl+wheel. Keep "Scroll up and down" on a touchpad.
- **Only two extra mouse buttons can be shortcuts** (back and forward). Buttons beyond those on a gaming mouse need the mouse's own app to turn them into keys first. Untested on a real mouse in WebView2.

## Website films (2026-12-16)

Chapter seeking needs a server that supports byte ranges. The player disables the chapter selector until the last marker is seekable. Use the preview command in `website/README.md`. Native fullscreen and caption controls vary by browser. If playback fails, retry or save the MP4 from the player. The editable projects open in Whitey 0.1.45 or newer. The animated scenes are part of the films.

## Website flowchart sample (2026-12-15)

The sample holds up to seven shapes in the current tab. Reloading clears it. The site demonstrates common outlines and small layouts. For larger diagrams, saving, exporting and the full ink and spacing tools, use the app. The latest-version summary stays hidden if GitHub is unavailable or the published tag differs from the page.

## Website preview (2026-12-13)

- The temporary web demo is a finite sample. It supports short drawing sessions, notes, and rearranging pieces. The eraser removes visitor additions. Moving pieces leaves the decorative arrows in place. Reloading resets the sample.
- Recognition, saving, pinning and updates require the installed app. Chrome touch emulation cannot validate a physical tablet, the Windows shell or the Android installer.
- Without the GitHub release response the links open the latest release page. The website omits unknown version, file size and checksum data.
- The pause setting persists only when the browser allows local storage. With reduced motion enabled, the page starts with finished illustrations. The Play button can enable movement for that visit. The pencil stays in place in browsers without CSS motion path support.

## Illustrated demos and examples (2026-12-13)

- The sketch pad, reflection exercise and drawing practice accept marks on the page. The tour uses sample content for handwriting matches, saved views, backups and the Windows pin. Open a sample board in the installed app to save edits.
- The gallery offers files for Whitey. An illustration is editable as a picture layer. Its individual lines are pixels in that picture. Starter boards use outline placeholders that can be removed when adding a picture.
- Scripts are required for the tour, demonstrations and comparison switch. The six built-in template screenshots, individual finished example images, product explanations, recordings and both download options remain accessible as ordinary HTML.

## Tour playback (2026-12-13)

The tour uses a smaller board on short landscape screens to keep its controls visible. The full-size app recordings are in Features. The illustrated demo, editable board files and actual app recordings remain separate.

## Website artwork and examples (2026-12-13)

Gallery pictures are embedded in the finished examples. Updating the website artwork does not replace pictures in boards that visitors already saved. The live layers example has three independent parts. The scenery inside a downloaded gallery picture is a single image.

## Scroll drawings (2026-12-13)

Without JavaScript or SVG mask support, the original art remains visible. The outline guides in website/ink.js must follow any future changes to the silhouettes.

## Scroll speed and Top (2026-12-14)

The marker and eraser follow viewport position, so large scroll jumps can skip strokes. Revisiting a section draws it again. The first screen and the interactive Layers example can draw while the page is stationary. On small screens the Top link looks for a nearby gap after scrolling stops. It stays near the bottom corner when the surrounding content leaves no gap. On a short trip the umbrella or firecracker may finish its flight after the browser reaches the header.

## Website appearance (2026-12-14)

Theme selection is local to the browser. Blocking storage resets the site to the system preference on the next load. The header switch overrides future system color changes until that browser preference is cleared. The original screenshots, videos and example boards retain their own colors.

## Website preview of pictures and links (2026-12-14)

The tracing demo reveals a drawing beneath a picture. Paste sample link cycles through local examples. Live link previews in the app depend on the connection and the destination site.

- **Some sites don't give a link card its title or picture.** Sites that need a sign-in (Instagram, private Pinterest boards) or block apps (some news sites) answer with a generic page; the card then shows the site's own title or the address. Tap the link button, then "Get title and picture again" to retry. Previews were tested with pretend pages, not live sites, before the release.
- **Link cards keep the title and picture they got when they were pasted.** A video renamed later keeps its old title until she refreshes the card.
- **Links open in the default browser** (on Android, the app Android picks, like YouTube). Whitey can't open them inside the board.
- **Picture actions on narrow phones.** In v0.1.22, swipe the selection row sideways if See-through is clipped. The v0.1.23 layout fits Rotate, Flip, See-through and Add a link at 320 px. Some later actions such as Delete can still require a swipe, especially when the picture has a link.

## Sticky connectors (v0.1.23)

- Line and Arrow stay free as of v0.2.3. Choose Connector (C) for ends that follow objects. A freehand stroke needs to be in a group to serve as a target. For the pen shortcut, turn on **Connect on hold** in Preferences → General with Hold to straighten enabled.
- Older boards keep their connections. Select a pinned line and choose **Detach** to rotate it or move both ends. This keeps the current endpoints. The file has no record of where the pointer was before the original snap. A styled connector keeps its label, route and arrowheads.
- Elbows try short detours around nearby objects. Overlaps can remain in crowded layouts, especially near endpoints. A label can cover a very short line. Leave space between the targets or choose a different route.
- Saving in format 8 requires v0.1.23 or later to edit that file. Keep the original when working across versions.

## Mind maps (v0.1.24)

- Format 9 needs v0.1.24 or later for editing. Whitey backs up older workspaces when upgrading them.
- Auto layout arranges the active map. It leaves unrelated board items and locked topics in place, so crowded boards can overlap. Choose Free to keep manual placement.
- An import accepts up to 500 topics, 32 levels and 100,000 characters per paste. Copy as list uses one line per topic and includes folded branches. A webview that denies clipboard access offers selectable text for manual copying.

## Handwriting conversion (v0.1.25)

- This reads pen strokes on the board. Pictures of writing, highlighter, hidden or locked layers are excluded. Recognition and line breaks depend on spacing, handwriting and the installed language. Separated words can appear on different lines. Review the suggestions before applying.
- Select up to 50 lines per review. The reader skips clusters over 300 strokes and rejects selections above 6,000 pen strokes. Try a smaller selection. Missing models or a failed read still allow manual transcription.
- Windows uses its installed handwriting languages. Android requires a one-time, optional download for automatic reading. A simulated phone exercises the interface. Hardware pen input and Android recognition quality still need device testing.

## Crops and panels (v0.1.29)

- Update all devices for newly saved boards. Editable files retain original pictures. Share a rendered PNG for just the visible artwork. Masked objects are rasterized in SVG. Other unmasked instances of the same picture can still show their own visible area.
- The reader includes visible panels and their attached artwork, including intentional overflow. Use Clip to include existing loose artwork. You can cut an upright rectangular frame or its cut pieces again. Ellipses and rotated frames cannot be split. Space above row moves the selected row and following visible panels with their attached art. Overlapping rows or locked artwork can prevent that adjustment. Drawings spanning a divider become independent copies.
- **Panel layouts** add a row at the end of a strip only. To put one in the middle, raise Space above row on the panel below, then drag a row into the gap. In frame focus the frame doesn't grow, so a row can land below its edge.
- Recorded clips can show earlier changes. Protected pictures use the latest crop and a panel-bound picture may appear at its final position. Review the rendered clip before sharing.
- Export size depends on memory and encoders. If a strip is too tall, choose slices. For very long episodes use a smaller width or individual panels.

## Dialogue and lettering (v0.1.30)

- Update other devices to a build that reads format 11. Whitey files keep lettering editable. SVG embeds rendered pictures of lettering to preserve effects and masks.
- Scripts are local to a board tab and My Stuff belongs to the installation. Keep a copy of important scripts and save reusable artwork in an editable board before moving devices or clearing app data. Changing a draft line creates a new placement. It leaves the previous balloon intact.
- If no gap fits the height limit, a slice may still cross text. Check the warning and preview, then adjust the cut or increase the height. Manual cuts apply to the current export settings. The small-text warning uses 12 screen pixels at the selected preview width as a guide.
- Check pen handling, soft keyboard, pressure, performance and memory limits on physical phones and tablets. Verify the installed updater and file picker on the target devices.

## Drawing and practice (v0.1.33)

- Practice strokes are temporary until you choose **Add to board**. Lesson progress belongs to this device. Clearing local app data can remove it. Finishing a lesson is self-paced, with no automatic scoring.
- Rulers work with pen and highlighter. Turn off Snap to draw freehand. The optional display fade in Guided sketch counts new strokes across the board, including mirrored strokes. Changing steps resets it.
- Pins and pose history last for the edit session. Plant feet aligns the stance and pins it. A pin can limit the range of a movement. The desk and phone poses leave props for the artist to draw. Scene partners can be edited independently after placement.

- The figures are stylized drawing aids. Individual joint limits help with posing, but fingers and limbs can intersect. Turn the camera to inspect a pose from a second angle. Linked fingers replace the body grip control until restored in Hands.
- Editing a locked or hidden guide is available under Draw with Whitey → On this board. Each lesson starts from the first step. The instructional card is temporary. Marks and the edited guide survive reopening the board.
- Export visibility applies to rendered art. Editable boards still contain guides. Use a rendered export to send only your drawing. Newly saved boards require format 13 support.
- Old guides keep their original silhouette. Switching models in Trace can move the reference relative to the ink. Turn off Use anatomical model to restore it. The new shapes follow the joint controls. Extreme bends and large changes to proportions can pinch the mesh. The rig has no full collision solver. Plant feet is an explicit stance adjustment.
- The browser practice pad is temporary and uses fixed example views. The app includes 3D controls and persistent boards. Physical stylus, phone and tablet behavior and low-memory rendering need device checks.
