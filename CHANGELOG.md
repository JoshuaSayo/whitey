# Changelog

The app shows the newest entry in the update dialog. Keep it short and readable as plain text.

## 0.3.0

The stable version. It has fixes and checks only, no new features.

- On Windows, reading handwriting can no longer close Whitey on a large board.
- On Windows, GIFs on a full board use far less memory.
- On a phone, the board around playing GIFs stays whole instead of showing thin blank strips, apart from a rare tiny spot, and GIFs play more smoothly.
- Opening an old board again and again no longer pushes out its earlier backups.
- Words in a text box stay where they are when you start typing, also when you're zoomed in.
- The shadow of a hand-drawn oval meets its line, without a pale gap.
- Cut out no longer leaves tiny crumbs behind.
- On a laptop screen, the buttons for a selected shape fit in one row.
- On a phone, no more colored specks around the top buttons after you turn it sideways.
- Boards from every version since 0.2.0 open, save and restore with everything on them.

## 0.2.27

- New: a Task board template with To do, Doing and Done. Cards are ordinary sticky notes you drag across.
- New: Brain dump, under + Add or Shapes. Write one thought per line, untick what you don't want, and the rest become cards in To do. It also reads handwriting you select first, and you check the words before they're used.
- New: Dates in Find. See the dates written on your board, soonest first, and tap one to go there.
- New: reminders. Tap the bell beside a date and pick a time. Whitey can only remind you while it's open. If it's closed then, you'll see the reminder next time.
- New: Continue. Select three or more pieces in an even row, and Whitey adds the next one, with its number or color.
- New: draw a loop around a character with the fill bucket, and every closed part inside is filled at once. Then tap single parts to change their color.
- Duplicate now repeats your last step. Move a copy where you want it, and the next copy lands the same distance on.
- The Menu shows up to three commands you use often. It learns this on your device only, and you can make it forget under Preferences.

## 0.2.26

- New: study covers. Select a picture, tap Study and drag over the parts to hide. Then tap a cover to check yourself, and tap again to hide it.
- New: add SVG drawings. Pick, drop or paste one, and it becomes a sharp picture on your board.
- New: GIFs play on your board while you can see them. They wait while you draw, and Stop keeps one still.
- Covers stay closed in PNG, PDF and SVG exports.
- If your device is set to show less motion, GIFs wait until you tap Play. Exports and previews show their first picture.
- Boards you save with this version need this version or later. Update your other devices before moving boards to them.

## 0.2.25

- New: join shapes. Select two or more closed shapes, tap Combine and pick Join to make them one, or Cut out to cut the top ones out of the one below. One Undo brings them back.
- New: choose how round corners are. Tap Corners and slide from sharp to round. It works on boxes, diamonds, triangles and shapes you joined.
- New: a soft shadow for shapes, also under Corners. Copy style takes corners and shadow along.
- Drag the label of an arrow or connector to slide it along the line. Near the middle it snaps back to its usual place.
- Arrows now end at the edge of joined and imported shapes instead of at the box around them.
- Whitey checks colors and preview pictures in opened files more strictly, and its window only shows Whitey itself. Links still open in your browser.
- Boards you save with this version need this version or later. Update your other devices before moving boards to them.

## 0.2.24

- Whitey now uses a patched reader for saved boards, preferences and backups. Your existing boards still open as before.
- On Linux, opening a second board uses a patched system messaging library to pass the file to your existing Whitey window.
- On Android, Whitey checks each update against the release checksum before opening the installer, even when you retry a download.
- Android keeps your boards out of automatic cloud backups and device transfers. Before changing phones, save a copy of each board you want to keep.
- On a phone, swiping between selection tools now settles on the next set of buttons.
- The website now sends you straight to GitHub for downloads. You can check the file against its SHA-256 checksum.

## 0.2.23

- New: dark mode. Open Preferences > General and pick Light, Dark or Same as device. The toolbar, menus and windows all change, and Whitey opens dark without a white flash.
- New: Night paper, a dark page for your board. Find it under Board background. In dark mode, new boards start on it. Your older boards keep their paper.
- On Night, Ink draws in a soft white. On sticky notes and light pictures it stays dark, so you can always read it.
- Your drawings keep their exact colors. A color you added yourself is drawn just as you picked it, and Whitey tells you if it's hard to see.
- If you change the paper and something would be hard to see, Whitey asks first and can make it lighter or darker. One Undo brings everything back.
- Exports on White turn light ink dark so it shows, or keep it light if you like.
- Boards you save with this version need this version or later. Update your other devices before moving boards to them.

## 0.2.22

- Whitey learns how you write numbers. Each number you put in a table from your handwriting helps it read the next one, in tables and in sums.
- If it reads a number wrong, tap Change and fix it. Numbers in tables are also read right more often from the start.
- It remembers words you correct, like names. Fix one in Make it text or Ideas to sticky notes, and it's filled in the next time Whitey reads it the same way. What it read first is still there to tap.
- What it learns stays on this device. To start over, open Preferences > General and tap Forget what it learned.

## 0.2.21

- New: a fill bucket. Pick a color and tap inside a closed drawing to fill it, like coloring a page. Press G, or find it next to the eraser. On a phone it's under More.
- New: Smudge. Drag over your drawing to blend its colors, like rubbing wet paint with a finger. Press J, or find it next to the bucket. On a phone it's under More.
- They work together: fill the shapes first, then rub where two colors meet. Locked lines, notes and words stay sharp.
- A smudged part becomes a small picture. It looks softer when you zoom in close, and the bucket can't change its color. Undo brings the drawing back.
- On Android, quick strokes no longer get lost while Whitey is busy.
- Boards you save with this version need this version or later. Update your other devices before moving boards to them.

## 0.2.20

- Write a sum with your pen, finger or mouse and end it with =, like 12 + 5 =. Whitey shows the answer in a small button. Tap it to put the answer on your board. It works without internet and without AI.
- Check the sum on the button first. If Whitey misread it, tap Change and type it right. It learns how you write your numbers, on your device only.
- Type equations with LaTeX: choose Equation in Shapes, or under Add on a phone. You see the result while you type, with buttons for fractions, roots and more. Copy one to paste it into Obsidian.
- On Windows, fixed a crash that could close Whitey while it read handwriting for Find. Find also no longer misses some lines of handwriting.
- Boards you save with this version need this version or later. Update your other devices before moving boards to them.

## 0.2.19

- Style just some words in a text box: open it, select the words and tap B, I, the color or the new Highlight button. Everything else stays as it was. It works in every font, also one made from your own handwriting.
- With nothing selected, the buttons still change the whole box.
- Highlight puts one of six soft colors behind words. Choose No highlight to take it off.
- On a phone, these buttons come first while you type.
- A text box you made narrower keeps its width when you edit it.
- Undo in a text box, sticky note or table cell no longer brings back words from another one.
- Double-click a .whitey file in Windows to open it in Whitey. Open the same file again and you go back to that board, with your changes.
- Boards you save with this version need this version or later. Update your other devices before moving boards to them.

## 0.2.18

- Fourteen more speech bubbles, picked after looking at what webtoons and manhwa use: Rounded, Double, Fluffy, Flash, Scream, Shaky, Sad, Phone, Message, System, Dark, Glow, Heart and Ribbon. Open Menu > Comics & replay > Lettering, script & My Stuff and pick one. In a script, write Yuna (phone): Hello?
- Shift colors together: select as many things as you like, tap Color and choose Shift colors. Slide to turn, soften, brighten or darken all of them at once. One Undo brings the old colors back.
- Repeat a drawing as a pattern: select it, tap Repeat and drag across the area to fill. Choose Rows or Staggered and how much space goes between. Start the drag inside a comic panel and the pattern stays in that panel.
- A single speech bubble can be flipped, and Escape and Ctrl+Z work right after you move a slider.
- On Linux, Whitey can now update with your other apps. See the Linux guide to switch over once.
- Boards you save with this version need this version or later. Update your other devices before moving boards to them.

## 0.2.17

- Make a font from your own handwriting. In the font list or in Preferences > Fonts, choose Make a handwriting font, write your letters, numbers and symbols, and type with them in any text box or speech bubble.
- It looks written, not typed. Letters change a little from word to word, and more so if you write each one two or three times. Tap Handwriting to go from neat to messy, or Shuffle for another version.
- You don't have to do it all at once. Your letters are kept when you close the window, and the ones you haven't written show in Caveat.
- Change a letter any time with the pencil in Preferences > Fonts. The text on your board changes with it.
- Use your handwriting in other apps: tap Export beside it in Preferences > Fonts, then install the file on your computer or add it in an app that takes your own fonts.
- Boards you save with this version need this version or later. Update your other devices before moving boards to them.

## 0.2.16

- Open Excalidraw drawings in Whitey: choose Menu > Open and pick the file, or drop it on the board. It opens in a new tab as normal shapes, words, arrows and pen lines, and your Excalidraw file stays as it is. Drawings from Obsidian's Excalidraw plugin open too, without their pictures.
- If something couldn't come along, Whitey tells you what.
- Get stickers from Excalidraw's shape libraries. In Comic tools > My Stuff, tap Add an Excalidraw library, tick the drawings you like and place them on any board.
- Fill shapes with any color: select one, tap Color and choose a color under Fill.
- Boards you save with this version need this version or later. Update your other devices before moving boards to them.

## 0.2.15

- Write numbers in a table with your pen and pause. Whitey shows what it read. Check it, then tap Put in table, and your totals count the new numbers. If one is wrong, tap Change.
- For numbers you wrote earlier, select the table and tap Read numbers. On Android, this is also where you download the handwriting reader if you haven't yet.
- Numbers you write on a table stay in their cells when you move or resize it, or change its rows and columns.
- Tabs keep their names when many boards are open, with a line between them. Turn the mouse wheel over them to reach the rest.
- Group your tabs: right-click one and choose Add to a group. Click the group's name to fold it. Groups are your folders in Boards, so boards already in a folder show up grouped.
- Put the tabs down the side: right-click a tab and choose Tabs down the side, or turn it on in Preferences > General.
- Tabs you haven't used for 5 minutes sleep, so many open boards use less memory. Undo still works when you come back.

## 0.2.14

- Do math in a table. Start a cell with =, like =SUM(B2:B5) or =B2*3, and it shows the result. AVERAGE and COUNT work too. Double-tap the cell to change the formula.
- Or skip the typing: tap a cell, open Table and choose Total, Average or Count for its column or row. The result goes at the end.
- Letters and numbers around the table show which cell is which while you type a formula. A row you add at the end of a list counts in its total.
- Double-tap an empty spot with the lasso to start typing right there.
- Make things match: select one and choose Style > Copy style, then select others and choose Style > Paste style. On a keyboard, press Ctrl+Alt+C and Ctrl+Alt+V.

## 0.2.13

- Ready-made comic panels: open Menu > Comics & replay > Panel layouts and tap a row. It lands below your last panel at the same width, so you can stack a whole episode in a few taps.
- There are nine rows, from one wide panel to slanted, stepped and big-and-small ones. Hold and drag a row to put it anywhere else.
- They are normal panels. Draw inside one, cut it, change its border or the space above it, and read the strip in Panels & reader.
- On a phone, the lists in Comic tools scroll when you swipe over a card. To drag a card, hold it for a moment first.

## 0.2.12

- Add tables to your boards. Choose Table in the Shapes menu, or in Add on a phone, and start typing. Tab goes to the next cell, and rows grow to fit your words.
- Add, move or delete rows and columns, and drag a line to change a size. Give a cell, a row, a column or the whole table a color, bold letters or another alignment.
- Tables can look hand-drawn too, with wobbly lines and handwriting. Select one and tap Hand-drawn.
- Copy cells from Excel or Google Sheets, or a Markdown table, and paste them on the board to get a table.
- Words in a sticky note no longer move when you start typing, and dragging a selected word no longer leaves a copy of it on the board.
- Boards you save with this version need this version or later. Update your other devices before moving boards to them.

## 0.2.11

- Lifting the pen after a long line with a heavy brush no longer freezes the board for a moment. You can go straight on to the next line.
- Boards full of brush lines move more smoothly, without the long stop the first time you look around.
- Leaving a crowded board for another one is quicker.
- On a phone held sideways, the label box of a connector stays above the keyboard, with Apply beside it.
- Procreate brushes with a paper texture, like Barely There, show its scratches and patches now. Coarse ones like Graphite ink have finer marks. Import a file again to update your brushes.

## 0.2.10

- Boards, a new button beside the tabs, lists every board you have, open or closed. Click it again to hide the list. On a phone, tap your board's name.
- Sort your boards into folders and star the ones you use most. Collections you made before are now folders.
- A closed board stays in the list, no longer only for 30 days. Older boards that had dropped off are back under Put away, at the end of the list.
- Put away a board you no longer need to keep the list tidy. Nothing is deleted.
- Backlinks has its own place in Menu > Boards & backups.

## 0.2.9

- Shapes, arrows and connectors can look hand-drawn, with wobbly lines, pencil-style shading and handwritten labels. Turn on Hand-drawn in the Shapes menu, or in Add on a phone.
- No two are the same. Every new shape and every copy gets its own wobble, corners and shading, and it stays that way when you move, save or export it.
- It works for shapes you draw with the pen too: hold still at the end, or use Turn into shape.
- To change shapes you already have, select them and tap Hand-drawn. Tap it again for Draw it again, which gives a new version, or Clean lines to go back.
- Imported Procreate brushes look closer to the originals: scratchy textures stay scratchy, thin ends are the right length and soft edges stay soft. Import a file again to update your brushes.
- Lace bends with the line, without gaps.
- Brush lines stay sharp while you zoom in. Before, they went blurry until you stopped.
- Brush lines stay smooth when you zoom out. Before, edges could look jagged and Hatching could break up.
- On some Android phones, small blocks could show up in the paint while zooming, mostly where Watercolor, Marker, Wet wash or the highlighter crossed other brush lines. That's fixed. On Android those four now cover thick lines a little more than on a computer.
- Short lines with imported brushes no longer change thickness when you lift the pen.
- Brush lines no longer disappear from the board and from exports after the computer's graphics restart. Opening a crowded board could cause that.
- Boards you save with this version need Whitey 0.2.9 or later. Update your other devices before moving boards to them.

## 0.2.8

- Brushes from Procreate look much closer to the originals: the width, thin ends, darkness and texture now follow the preview saved in each brush. Import a file again to update brushes you already added.
- Procreate brushes whose shape stays inside Procreate can be added too. Whitey uses a similar shape of its own and tells you which ones.
- Pencil, Soft pencil and Dry ink are redrawn to look more like the real thing. Lines you already drew stay as they are.
- New brushes: Monoline for even lines, Square brush for flat, square-ended strokes, and Gritty brush for textured painting.
- A new Comic tab has Clouds, Leaves, Grass, Hatching, Lace and Sparkle dust for backgrounds and details.
- On some phones a tiny gray square could show above the board's name. It's gone.
- Boards you save with this version need Whitey 0.2.8 or later. Update your other devices before moving boards to them.

## 0.2.7

- Paint with 20 new brushes: pencils, charcoal, pastel, calligraphy, marker, watercolor, gouache, oil, airbrush, splatter and more. Tap the pen again, then Brush. The toolbar stays the same.
- Bring your own brushes from Photoshop (.abr) or Procreate (.brush, .brushset), or use a picture as the tip. You choose which ones to add.
- Back up all boards now includes My Stuff, scripts and your preferences. Restore lets you choose what to bring back.
- Whitey reminds you every two weeks to back up, only if something changed. You can turn this off in Preferences > Saving.
- If Whitey can't check for updates, for example because the internet isn't ready yet, it tries again within minutes instead of hours.
- On a phone, tapping a tool right after drawing now picks it. Before, it could leave a dot or do nothing.
- On a phone, tapping where to move a layer no longer hides a layer by accident now and then.
- Boards you save with this version need Whitey 0.2.7 or later. Update your other devices before moving boards to them.

## 0.2.6

- On Android, Back up all boards and Save a copy can save to Google Drive and other places, not only Downloads.
- Files you save or export to Google Drive on Android are no longer empty. If you exported pictures, PDFs or videos straight to Drive with an earlier version, check them and export again if they are 0 bytes.

## 0.2.5

- Back up all boards saves every board in one file, with its pictures and fonts. Find it in Menu > Boards & backups. On Android, do this before uninstalling Whitey, because uninstalling deletes your boards.
- Restore all boards shows what's in a backup and adds the boards you choose. The boards you already have stay as they are.
- Moving around a board on Android is smoother, especially with many notes.
- Search, select and copy typed text in the PDFs you export, including Frames to PDF. Handwriting stays part of the picture.
- Find now reads notes you write beside a drawing, such as dialogue next to a comic panel.
- On Linux, Find reads handwriting better when a line slopes or has a big question mark, long tails or wide letters.

## 0.2.4

- On Android, Back now closes what is open first: Preferences, Export, Help, Layers, Find or the note you are typing in. From the board, Back leaves Whitey running, so Undo is still there when you return.
- Undo now covers the board background and your Spots. Remove a Spot by mistake and Undo brings it back.
- On Linux, Find can search your handwriting and Make it text suggests the words, in English and Filipino. It works offline with nothing to download.
- On phones, messages no longer hide behind Draw with Whitey, and a wide picture fits in the Export preview.
- Something you paste while dragging stays on the board. Bring to front, Send to back and Duplicate no longer clear Redo when nothing changes.
- With several boards open, the window title on a computer shows which one you are on.

## 0.2.3

- Double-tap a frame title to dim the rest of the board. Draw, erase or rearrange that frame, then tap Done to return to your previous view. On Android, Back closes Layers first and returns to the board on the next press.
- In Board tools, choose Select similar to pick matching colors and item types. Check frame contents shows what moves with a frame, what prints and which loose pen marks you can attach.
- Search Layers by name or filter by frame, type and lock. Move several layers together, or place a single stroke above or below another layer.
- Lines and arrows stay where you draw them. Select one to drag either end or rotate it. Choose Detach for an older pinned line. For sticky ends, use Connector or turn on Connect on hold in Preferences.
- Large pictures use less memory after zooming out. Text selection follows the lines when a missing font returns. You can preview a time-lapse while your device checks video formats.

## 0.2.2

- In Layers, tap Select multiple and pick the items you want to group. Swipe the list to scroll, or drag the dots to move a layer. Menu stays in reach on small phones.
- Drag a side handle to resize a tilted box or oval without turning it. Groups with rotated artwork scale together to keep their angles.
- On Windows, your startup choice stays with your account across updates. Uninstalling Whitey removes its startup entry and keeps your boards.

## 0.2.1

- Find keeps the selected note above the phone keyboard. On Android, closing Find or switching to Unchecked also clears the handwriting download prompt.
- Zoom out to see frame names above or below the drawings. Names can wrap to two lines, even beside an item count. Tap a name to see the frame up close.
- Linked notes keep their arrows in view. When two arrows are close together, tapping opens the nearest one.
- On phones, large copies stay in place even when the positioning hint wraps onto two lines.
- When you restore a missing font, whole-board and selection exports now include every line, even in rotated text.
- Resize a sticky note from the side without tilting it. The handle follows your drag from where you press to where you lift, even if you start a little off centre.

## 0.2.0

- Whitey now runs on x86-64 Linux. Download the Flatpak from the release page. If you tried the beta, close Whitey and install the new file with the same user account to keep your boards.
- Continue a sketch on another device. Open Boards & backups, choose Device handoff and move the .whitey file yourself. Check the code on arrival. You can keep drawing offline on either copy.
- Your existing boards open on Windows, Android and Linux. Handwriting recognition still needs a supported Windows or Android device. On Linux, you can type labels for pen marks.

## 0.2.0-beta.1

- Try the Whitey board on x86-64 Linux with a direct Flatpak download. Windows and Android stay on the stable release.
- Draw offline, mark up a PDF or bring a .whitey handoff from another device. Use a copy of your work while you try the beta.
- Whitey keeps boards and backups in its private app folder. Choose Save a copy to put a file somewhere you can reach outside Whitey.
- Linux updates use the new Flatpak file. You can type a label for your pen marks on Linux. Automatic handwriting recognition is available on supported Windows and Android devices.

## 0.1.48

- On a phone, swipe through selection tools or tap the arrow. Each page fits whole buttons, with Done always on the right.
- If the keyboard covers a note or text box, the words move into view while you type. The board stays put.
- Zoom out to see frame names and item counts along the top edges. Labels leave more room for your drawing.
- Switch boards with the arrow keys when a tab has focus. Keep your place after a rename or a text style change.
- The save status, selection tools and confirmation buttons are easier to read on light paper.
- Pinned references and Back stay below the toolbar when it needs a second row.
- Save the last words you typed when switching boards. Closing a tab just after a pan now saves the view without a false warning.

## 0.1.47

- If Whitey can’t save, keep the window open and try again. Whitey checks every open board and your time-lapse before closing on Windows or installing an update.
- If you save by hand, switching tabs now waits for the last write. You can keep editing after a failed close.
- If you switch boards while a picture is loading, the paste stops so the picture won’t land on the wrong board.
- Whitey keeps a copy of a partly damaged board before you edit it. If the board won’t open, Whitey tries your previous save, then checks backups from newest to oldest.
- Undo a restore to get your drawing, paper, saved places and zoom back together. A failed restore leaves your current board in place.

## 0.1.46

- Select a frame and choose Board tools > Copy section. Add loose pen marks or linked frames. Links stay inside your copy.
- Drag the preview or use the arrow keys to place it. My Stuff looks for free space each time. One Undo removes the whole copy.
- Preview a frame from another open board and choose Bring editable copy. Edit either board independently.
- In Device handoff, choose Selection. Check the file size and save just the work you reviewed, with its pictures and fonts.
- The welcome tour counts a line you hold to straighten and keeps its highlight in place when you resize the window.
- Adding a PDF page no longer has to wait for a quiet moment on the board. Older devices can still use the original importer.

## 0.1.45

- Move an editable board between Windows and Android with **Device handoff** in Boards & backups. Whitey checks the pictures and custom fonts before you save. Choose whether to include hidden items.
- Move the .whitey file by USB or a file app. On your other device, choose **To here** and compare the two file codes. Whitey checks the attachments again and opens a separate tab. The original remains yours to keep.
- **Save a copy as…** now warns before saving a copy with missing pictures or fonts. Checked handoffs support files up to 32 MB. Larger boards can use the regular copy command.

## 0.1.44

- Choose Menu > Boards & backups > Organize boards. Star favorite boards or use the folder button to place a board in a collection without moving its tab.
- Open Backlinks to see which notes, pictures and shapes point to a frame or saved Spot on this board. Tap a source, then Back to return to your drawing.
- Collections and stars stay on this device. Only open tabs are checked. Reopen a closed tab to see its links again.

## 0.1.43

- Open Preferences > Pen and buttons to try Pen gestures. Choose Stylus only or All pen input. They start off.
- With the Pen, circle loose ink and tap Select to move it. Scratch across a stroke four times and tap Erase to clear it. Undo brings the erased strokes back.
- Keep drawing or tap Keep ink to leave your line alone. Highlights, locked layers, groups and comic panels stay out of these shortcuts.

## 0.1.42

- In Menu > Export, choose Frames to PDF. Tap Mark up to highlight or draw on a page with your usual tools. The arrows move between frames. Tap the page name to fit it again.
- Your marks stay editable on the whiteboard. Choose up to 24 frames and use the arrows in the export list to set the PDF order without moving anything on the board.
- Each exported page is a picture on white paper. Hidden layers and notes outside the frame stay out. Check the preview and save the editable board separately.

## 0.1.41

- Choose Menu > Boards & backups > Add PDF pages, or tap + Add > PDF pages on a phone. On Windows you can also drop a PDF on the board.
- Tap previews or type a range like 1, 3–5. Add up to 12 pages at a time in a row, column or grid. Whitey reads unlocked PDFs up to 40 MB on your device.
- Each page is a picture in a frame. Drag its title to move it. Undo removes the whole batch. The original PDF stays separate.

## 0.1.40

- In Find, choose Open boards to search your open tabs. Preview a result before you jump or filter for unchecked tasks.
- Zoom out to see readable frame names and item counts. Tap a name to focus, then use Back to return.
- Pin a frame or saved Spot beside your drawing. Zoom the reference independently or collapse it for more room.
- Clip a detail and dim the copy for tracing. Your pen marks stay editable. Link a picture, note, text or shape to a place in another tab and come back to the same view and tool.
- Android uses the filename you picked when the provider shares it.
- Update your devices before sharing format 18 boards. Whitey keeps an upgrade backup. Links between tabs stay on this device. A clipping travels as a standalone picture.

## 0.1.39

- Pan around big boards with less work in each frame. Pictures use smaller previews while the originals stay available for export.
- In Preferences > Saving, review unused pictures and fonts before freeing space.
- On Android, open a board again from Recent boards. If your file provider needs permission again, choose the file right there.
- Whitey looks through older backups when a save is damaged and stops a restore if it cannot back up your current work.
- Saving a .whitey copy with hidden items? Choose Visible items only to leave out tucked references and folded branches.

## 0.1.38

- Drag a sticky note or picture to the left or right edge to tuck it into a sticker. You can also select it and choose Board tools > Tuck to edge.
- Tap to peek. Keep a reference open while you sketch, pan or zoom. Check off a task without leaving your spot.
- Use Return to bring a card back to its original spot, or drag the sticker to a new spot.
- In Board tools, open Note & sticker to add a picture, pick paper and choose a sticker. Try Whitey, Fuji, a letter, cherry blossom or ramen.
- Tucked cards stay out of presentations and exports. Boards now use format 17. Update your other devices before editing the same board.

## 0.1.37

- Double-tap a shape to label it. Try a diamond for a decision or a triangle for a warning.
- Select an ink outline and choose Turn into shape. Preview the result and keep the writing inside.
- Select an arrow between two items and choose Insert step. Preview Make Room if the gap is tight.
- Match the gaps between nearby items as you drag. Hold Alt to move freely or turn off Alignment guides in Preferences.
- Open Find and choose Unchecked to see unfinished lines by frame. Tick a box on the original sticky and use Back to return.
- Boards now use format 16 for shape labels, diamonds and triangles. Update other devices before editing the same board.

## 0.1.36

- Make Room opens a gap in a busy board or frame. Drag the divider to preview it, then apply in one step.
- End a connector on empty space to add a sticky note or text box, or keep the free arrow.
- Turn lines into a checklist or bullets. Tap boxes with Select or Hand. Ideas to sticky notes can also make one checklist.
- Find a frame in the mini-map and reorder your presentation without moving layers.
- Copy a selection as an image on Windows or share it on Android. You can also save a PNG.
- Boards now use format 15 for frame order. Update your other devices before editing the same board.

## 0.1.35

- Select your work and open Board tools to name a frame. Move, present or export a whole section together.
- Preview rows, columns and grids with Tidy Up. Connected arrows follow along and try to avoid nearby notes.
- Turn a typed list or selected handwriting into sticky notes. Check the wording first and keep your ink.
- Link a note to a frame or saved Spot. Back returns to the same place and zoom.
- Pick Practice from this on a picture or sketch to draw on a separate pad.
- Boards now use format 14. Whitey backs up older boards before upgrading. Update all your devices before sharing a board.

## 0.1.34

- Fixed a crash that closed Whitey on Android before the board appeared.
- Restored the startup check for handwriting support on Android.
- If Whitey won’t open, get the Android APK from the Whitey release page. Choose the standard APK for most phones or the 32-bit APK for older 32-bit devices.
- Install it over your current app to keep your boards. Do not uninstall Whitey or clear app storage.

## 0.1.33

- Try Drawing Academy. Follow animated lines through 14 short lessons, from a paper plane to manhwa poses. Keep your own drawing with Add to board.
- Find tools in the smaller menu. Search by name or browse five groups.
- Open Drawing aids to mirror strokes, draw in perspective or follow an ellipse or curve. Let the guide fade as you draw in Guided sketch.
- Pin wrists and feet, mirror one limb or undo a pose change. Try seven new body poses and two scenes with a pair of editable figures.

## 0.1.32

- Try the new Innerscene hand and full-body models in Draw with Whitey. Bend a finger, turn the figure and follow the outline from any angle, even offline.
- Existing guides keep their original shapes so your traced lines stay in place. To try the new silhouette, open Trace and turn on Use anatomical model.
- Boards now save in format 13. Update your other devices before opening a newly saved board.

## 0.1.31

- Open Draw with Whitey to start a guided sketch. Build a hand or a figure from simple shapes, then hide the guide to see your own lines.
- Close the whole hand, drag a fingertip or turn a joint with the ring. Shape the palm, fingers, wrist and nails, then move the light to study shadows.
- Attach your hand to either wrist or both on a full-body mannequin. Drag the joints and turn the camera for a new angle.
- Fade or lock a reference while you trace. Guides stay out of rendered exports unless you choose to include them.
- Save favorite poses to My Stuff and reuse them on other boards.
- Boards now use format 12. Update your other devices before opening newly saved boards.

## 0.1.30

- Open Lettering, script & My Stuff to add speech bubbles, thoughts, whispers and captions. Drag a tail or connect it to another bubble.
- Paste a script, set character fonts and colors, then drag lines onto your panels. Try curved sound effects, shadows and speed lines.
- Save artwork in My Stuff to reuse across boards. The library and unplaced scripts stay on this device.
- Name panels and jump between thumbnails. Preview numbered PNGs, adjust cuts and check for small text before exporting.
- Boards now use format 11. Update Whitey on your other devices before opening a newly saved board.

## 0.1.29

- Select a picture and choose Crop. Use a box, circle or freehand outline. Zoom, reposition or restore the original.
- Turn a rectangle or ellipse into a panel. Draw inside it, move the art with its frame, or let a detail cross the border.
- Drag across the panel preview to cut at any angle. Try the Webtoon episode template and add space before a big reveal.
- Open Panels & reader to scroll through your episode, jump back to edit, and export one panel, a full strip or numbered PNG slices in a ZIP.
- Boards now use format 10. Update Whitey on your other devices before opening a newly saved board.

## 0.1.28

- Open Mini-map from the menu or press Shift+M. Tap to travel, drag the purple frame or jump to a saved Spot.
- Open Time-lapse and tap Record. Whitey’s camera lets you pause and review your work. Recordings stay on this device, separate from the board.
- Play, scrub and change speed. On older boards, Layer replay builds up the artwork that remains.
- Export a full replay or a 15, 30 or 60 second clip in landscape, square or portrait. Choose GIF, MP4 or WebM where available. Hide private layers or leave pictures out of the clip.
- Choose 720p, 1080p, 1440p or 4K video on compatible devices. The preview shows the exact export dimensions.
- If you reopen QuickMenu right away, tapping outside the wheel now closes it reliably.

## 0.1.26

- Right-click, tap the pen side button or tap with three fingers for QuickMenu. Tap Whitey’s paw for colors. Drag with the right button to move the board.
- Open Preferences > Pen and buttons to try your pressure, change the feel, customize buttons and set up eight shortcuts. Hover with a compatible pen to preview its size and color.
- In Present, try Laser, Spotlight or Fading ink. The marks disappear on their own and stay out of your board.
- Tap Select again to pick just handwriting, pictures, text and notes, or shapes and connectors.
- Whitey keeps the ink you’ve drawn if your pen gets interrupted and follows the tip to the end of each stroke.

## 0.1.25

- Select your handwriting and tap Make it text. Check each line against the ink, pick a suggestion or type a correction, then create an editable text box.
- Pick Mind map to turn the first line into a topic and the rest into branches. You can also add every line to an existing topic.
- Choose Keep original ink to keep both versions. Empty lines stay in ink, and Undo brings everything back in one step.
- Reading uses the same on-device reader as Find. Whitey now keeps the crossbar with its letter in words like “Trip”.

## 0.1.24

- Grow a mind map from a sticky note, or start one in Shapes or + Add. Tab adds a child and Enter adds a sibling. Tap Idea or Next with a pen or finger.
- Branches connect and pick up colors from your palette. Drag a whole branch, fold it to focus, or tap Map to arrange your ideas.
- Paste an indented outline to build a map. Copy as list turns a branch back into Markdown, including folded ideas.
- Whitey keeps a backup when upgrading an older board. Update both devices before moving a newly saved board between them.

## 0.1.23

- Sticky connectors follow your ideas. Choose Connector in Shapes or + Add, or press C. Drag between two items, then move either one. Drag a dot to reconnect it.
- Select a connector to pick a straight, curved or elbow line, set arrowheads and add a label. Find searches your labels too.
- Draw an arrow between items with the pen and hold still to connect them.
- Look for Whitey the cat on the new app icon.
- On a phone, select a picture to see Rotate, Flip and See-through together. The percentage sits beside the icon so the label stays easy to read.

## 0.1.22

- Flip: select a picture, a drawing, a shape or a group and tap Flip, then Flip left to right or Flip upside down (Shift + H, Shift + V). Notes and text never turn backwards.
- See-through pictures: tap See-through on a selected picture to fade it, great for tracing over a reference. The pen, lines and shapes have the same slider.
- Link cards: copy a link from your browser (a YouTube video, a Pinterest pin, a fic, a song) and press Ctrl + V. It becomes a card with the title, the site and a preview picture. Or tap + Add, then Link.
- Tap Open, the round button on the card's corner, or double-tap the card to see it in your browser. Videos and songs play there, not on the board.
- Notes, text boxes, pictures and shapes can have a link too: select one and tap the link button (Ctrl + K).

## Website preview (2026-12-14)

- Try flipping a Mount Fuji photo, fading it to reveal a sketch and opening sample link cards in the Pictures and links demo.
- Pick a webtoon, story, fic, character or mood board to find a matching template and a creative prompt.
- Switch between daylight and a lantern-lit night in Japan. Tap Top to float up with Whitey's umbrella by day or ride a firecracker after dark.
- Scroll up to erase a finished drawing and down to draw it again at your own pace.
- The train, mountains and village now share Whitey's marker strokes. Colored edges separate the interactive demos, app recordings, downloadable examples and built-in templates.

- Whitey has a hand-drawn marker look in all five poses. The title writes more smoothly, the tour shows clear arrows between stops, and Sora keeps her smile without the pink fill inside her eyes.
- Follow a trip in a 24-second tour, try eight illustrated demos and download editable examples from the gallery. Each comes with a starter layout and a finished board.
- Watch the train cross the valley as the heading writes itself. Use the button in the header to pause or play the illustrations.
- Try drawing on a sample board, browse the tools by task, and preview all six templates. The website redesign is separate from the app release.

## 0.1.21

- New board template: Fic planner (archive style). Press + at the end of the tabs and pick it. It looks like a fic's page on a fanfiction archive, with a red bar on top, your tags (Rating, Archive Warnings, Category, Fandom, Relationships, Characters, Additional Tags), the summary and notes, and a chapter index.
- Each chapter card has a word goal, and a word count bar waits for you to stretch it as you write. Give yourself kudos when a chapter is done!
- Next to it: a ship map (A/B for romance, A & B for friends or family) and a plot timeline for the big moments.
- Everything on it is ordinary text, shapes and notes, so you can change, move or delete any of it.

## 0.1.20

- Choose what the mouse wheel does: scroll the board up and down, or zoom in and out. It's at the top of Menu > Preferences > Keyboard shortcuts, under Mouse wheel.
- Ctrl + wheel does the other one, so zooming and scrolling are both always there. Shift + wheel still moves sideways.
- Using a touchpad? Keep "Scroll up and down": on a touchpad, pinching works as Ctrl + wheel.
- The side buttons on your mouse (back and forward) can be shortcuts too: in Keyboard shortcuts, click a key or the + and press the side button. Hold Ctrl, Alt or Shift with it for even more.

## 0.1.19

- Steady lines: tap the pen again and slide Steady lines from Off up to 10 for smoother lines, great for lettering and clean line art.
- The ink trails a little behind and a dotted line shows it catching up. Lines always end where you lift the pen.
- The highlighter has its own level, and My pens remembers the level with each saved pen.
- It works with a mouse too (try 4 to 6). Preferences > General has both sliders and a pad to try them on.

## 0.1.18

- Fonts for text: select a text box and tap the font name at the start of its bar. Each font shows in its own letters, like in Canva.
- Five fonts come with Whitey and look the same on your computer and your phone: Classic, Lora (book-like), Inter (plain), JetBrains Mono (even letters) and Caveat (handwritten).
- Add your own fonts: Add a font file… in that list, or in Menu > Preferences > Fonts, then pick a .ttf or .otf file. Dropping font files on the board works too.
- Preferences > Fonts shows every font with a sample line, and picks the font new text starts in.
- Save a copy as… takes your fonts along, and SVG exports include them, so your text looks the same everywhere. Text already on your boards keeps its font.

## 0.1.17

- A Background button at the start of the toolbar changes the board's paper and pattern in one tap.
- Pictures have their own tool now: tap the Picture button (or press U), tap where it should go, and pick a file. Ctrl + V still pastes pictures and screenshots.
- Select with a rectangle: tap the lasso again and pick Rectangle, then drag a box around things. S picks the rectangle, L the freeform lasso.
- The Menu is tidier, in five groups: your boards, saving, this board, how Whitey looks, and help.
- New: Menu > Release notes shows what every version brought, even offline.
- Keep Whitey on top and Open Whitey when Windows starts now live in Preferences > General, under Window. The pin button still works.
- Preferences > Colors: the whole-palette sliders are now called Saturation and Brightness, and Reset colors puts a palette back the way it was. Every palette but Whitey's own has a trash button to delete it.
- "Hide the tools" is now called Hide the toolbar. In narrow windows and on small tablets, Spots and Layers wait in the Menu so the toolbar stays on one row.

## 0.1.16

- More than one board: each board has its own tab along the top, like a web browser. Your board is now "My board" in the first tab, just as you left it (a backup copy was made first).
- The + next to the tabs (or Menu > New board…) starts a new board. Pick a blank one or a template: Story planner, Webtoon episode, Character sheet, Mood board or Story timeline. Ctrl + N starts a blank one right away.
- Double-click a tab to rename it, and drag it to move it. Ctrl + Tab goes to the next board.
- Closing a tab never deletes the board: Menu > Recently closed tabs… brings it back for 30 days, and Ctrl + Shift + T reopens the last one.
- Each board keeps its own Undo and its own backups while you switch between them.
- Open a board file… and Recent boards now open in a new tab, so nothing on your other boards changes.
- "Save your progress first?" asks before a new board when something isn't saved yet. Preferences > Saving can make it ask every time.
- On phones: the button under the top bar shows your board's name. Tap it to see all your boards as pictures and add a new one. Press and hold a board to rename or close it.

## 0.1.15

- Make the toolbar yours: Menu > Customize toolbar. The buttons wiggle: drag one to move it, tap one to hide it, tap it again to bring it back. Hidden tools still work with their keys.
- Put the toolbar at the top, at the bottom, or down the left or right side.
- Preferences > Toolbar has the same choices as a list, and Reset puts everything back.
- Hide the tools (Ctrl + backslash, or Menu > Hide the tools) for a clean board. Press it again, Esc, or the small button in the corner to bring them back.
- On phones: a slim dock at the bottom with the 5 tools you pick, plus colors and More. + Add puts in a sticky note, text, a picture or a shape, like Canva. Tap a tool twice for its options.
- On phones, the dock fades while you draw, and when something is selected it turns into Color, Rotate, Delete and Done.

## 0.1.14

- Your own color palettes: Menu > Preferences > Colors. Make palettes of up to 8 colors, start from a copy or a theme (Pastel, Earthy, Bright, Grays), and change each color on a color wheel or with a hex code. Softer, bolder, lighter and darker change the whole palette at once.
- The little arrow next to the colors switches palettes, and the palette in use shows on the toolbar.
- Dashed lines (D): for the pen, lines, arrows and shape outlines. Select things and press D to dash them too.
- Opacity: the checkered button makes the pen and shapes see-through.
- Eyedropper (K): pick up any color on the board, even from a picture, and add it to your palette if you like. Alt + click with the pen works too.
- Select anything and tap Color to recolor it from your palette. Sticky notes get a soft, light version so the writing stays easy to read, and the five classic papers are still there.
- Choose the color new sticky notes and the highlighter start with (Preferences > Colors).
- Boards saved by this version need Whitey 0.1.14 or newer to edit.

## 0.1.13

- New: Menu > Preferences (Ctrl + comma), one place for your settings.
- Make the keyboard shortcuts your own: click a key, then press the new keys. If they already belong to something else, Whitey asks whether to swap them, use them here or cancel. A + adds a second key, and Reset puts them back.
- Tooltips, menus and Help show your own keys.
- Choose how often your board saves: right away (as before), every 30 seconds, every minute, every 5 minutes, or only when you press Save. Backup copies can be every 5, 10 or 30 minutes.
- Hold to straighten, update checks and Open when Windows starts are in Preferences too.

## 0.1.12

- Neat shapes: draw a line, box, circle, triangle or arrow and keep the pen still for a moment at the end. Your rough drawing turns into a clean one. Undo takes it back, and My pens can switch it off.
- Highlighter (M): see-through color for marking words and notes. It keeps its own color and size.
- My pens: tap the pen or highlighter again for three saved pens. Tap one, or press 1, 2 or 3, to switch in one go.
- Pink guide lines show up while you move things, and they snap into line with what's nearby, like in Canva. Hold Alt to move freely.
- Spots (the bookmark at the top): save places on your board, like "Chapter 3", and fly back to them in one tap.
- Present (F5): the toolbar goes away and your spots become slides. Arrow keys or Next and Back glide between them, and Esc stops.
- Board background (Menu): dots, grid, notebook lines or plain, on cream, white, blush, mint or sky paper.
- Layers have an eye to hide something and a lock so it can't be moved or erased, handy for tracing over a picture.
- Turn and recolor: select something, then tap Rotate or Color in the little bar, or drag the round handle under it to turn it any way.

## 0.1.11

- Whitey for Android is much smaller now: about 15 MB instead of 52 MB, so it downloads and updates faster. Everything works the same, handwriting search too.
- Older phones get their own smaller version, and the update picks the right one for your phone by itself.
- On your PC nothing changes in this update.

## 0.1.10

- Find now searches your handwriting too. Type a word you wrote with the pen and Whitey glides to it, just like notes and text boxes. It forgives a letter or two, so try the start of a word if it isn't found.
- On Windows, your handwriting is read right on your PC, with no internet. On Android, Find asks once to download Google's handwriting reader (English and Filipino, about 40 MB), then works offline.

## 0.1.9

- Whitey on Android can now update itself. When a new version is out, Whitey shows you what's new: tap Update now, and it saves your board, downloads the new version and opens Android's installer. Tap Update there.
- The first time, Android asks if Whitey may install apps. Turn on "Allow from this source", come back, and tap Update now again.
- It's an update, not a new install, so your board stays right where you left it.

## 0.1.8

- Find an idea you wrote: press Ctrl + F (or the magnifier at the top) and type a word. Notes and text boxes with that word light up yellow, and Whitey glides to each one with a little ring around it. Enter goes to the next one.
- Menu > Recent boards: the last 8 board files you opened or saved, each with a small picture. Tap one to open it again.
- Backups now show what's inside before you restore: a picture of the board, how many notes and drawings it has, its first few notes, and how it compares with your board now. Whitey warns you before anything is replaced, and Undo still brings your board back.
- Menu > Export as picture or PDF (Ctrl + Shift + E): save the whole board, just what you selected, or what's on screen as PNG, JPG, SVG or PDF. Pick the size and a white, paper or see-through background, with a preview.

## 0.1.7

- New in the menu: "Open when Windows starts". Switch it on and Whitey opens by itself when you turn on your computer, with your board, window size and pin just as you left them. It's off unless you turn it on.

## 0.1.6

- Whitey now comes for Android phones and tablets too. Pinch with two fingers to zoom, and drag with two fingers to move around.
- Draw with your finger, or with a stylus like the S Pen (press harder for thicker lines). Once you use a pen, your finger moves the board instead, and your palm can rest on the screen. Menu > Draw with finger changes this.
- On a phone the tools sit along the bottom where your thumb is; turn it sideways and they move to the left side.
- Nothing changes on Windows.

## 0.1.5

- New Text button (the T next to the sticky note): tap anywhere on the board and start typing. Tap outside when you're done.
- Select text to style it like in Canva: − and + make it smaller or bigger (tap the number for a list of sizes), B for bold, I for slanted, line it up left, in the middle or right, and A to change its color. Ctrl + B and Ctrl + I work too.
- Layers is tidier: strokes you draw one after another now share one "Drawing" row (tap its little arrow to see each stroke), text rows show "Aa" in the text's own color, and Duplicate and Delete buttons sit at the bottom when something is selected.
- The T key now picks Text. Sticky notes are still N.

## 0.1.4

- New updates now pop up by themselves with what's new, and you choose "Update now" or "Update later". If Whitey is in the background, Windows shows a notification too. (This starts with the next update after this one.)
- The welcome tour looks tidier: the Next button no longer sticks out of the tour box, the box keeps clear of the glowing highlight, and in a small window it no longer covers the toolbar.

## 0.1.3

- Paste pictures: copy a picture or take a screenshot (Windows + Shift + S), then press Ctrl + V in Whitey. It becomes its own layer. You can also drag picture files onto the board, or use the menu: Add a picture.
- Paste text: copied text becomes a text layer. Double-tap it, or tap Edit text, to change the words. Drag a corner to make it bigger, or a side to make it wider.
- Ctrl + C, Ctrl + X and Ctrl + V copy, cut and paste things on your board, and Ctrl + Z undoes any paste.
- Pictures are kept in Documents\Whitey\assets, next to your board. "Save a copy as…" takes the pictures along.

## 0.1.2

- New Layers panel, like in Canva (the stack button next to Help): see everything on your board as a list with little previews, top first. Tap a layer to select it, drag it up or down to put it in front or behind, and open a group to pick just one thing inside it. "Overlapping" shows only what touches your selection.
- Group and Ungroup are easier to find: select a few things and tap the purple Group button, in the bar above them or at the bottom of Layers.
- The selection bar is simpler: Bring to front and Send to back are gone from it (drag in Layers instead).

## 0.1.1

- A short welcome tour the first time you open Whitey. Try each tool as you go, skip it anytime, and replay it from Help.
- New Help guide (the book button, or F1): short how-tos for every tool, a search box, "Show me where" to point at a button, and "Try it" to pick the tool for you.

## 0.1.0

First version of Whitey.

- Infinite canvas with smooth pan and zoom; ink stays sharp at any zoom.
- Pen with pressure (when the tablet driver reports it), 8 colors and 3 sizes.
- Eraser that cuts through ink, or removes whole strokes.
- Lasso to select, move, resize, group, duplicate and delete.
- Sticky notes in five paper colors, plus rectangles, ellipses, lines and arrows.
- Pin button keeps Whitey above other windows; size, position and pin are remembered.
- Autosave, automatic backups, and "Restore from a backup".
- Checks for updates and installs them only when you say so.
