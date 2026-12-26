# Your first board

Get Whitey from the [official website](https://whitey-app.vercel.app/#download). You can also pick the file yourself under **Assets** on the [latest release](https://github.com/JoshuaSayo/whitey/releases/latest).

| Device | File to open |
| --- | --- |
| Windows 10 or 11, x64 | `Whitey_<version>_x64-setup.exe` |
| Android 7 or later, ARM64 | `Whitey_<version>_android.apk` |
| Older 32-bit ARM Android devices | `Whitey_<version>_android-32bit.apk` |
| Linux desktop, x86-64 | [Install with one command](LINUX.md) to get updates, or use `Whitey_<version>_x86_64.flatpak` |

**Updating Android?** Install the APK over the existing app and choose **Update**. Keep Whitey installed, even if v0.1.33 closes on launch. Uninstalling or clearing storage removes your local boards. See [Android help](ANDROID.md).

## Start with a thought

Write on the board, drop in a picture or use **Shapes → Ideas to sticky notes** to paste a few lines. On a phone, look under **Add**. Check the wording before creating the notes. You can also select handwriting with the lasso and choose **Board tools → Ideas to sticky notes**.

Try organizing a scene, a project or a lesson in three steps.

1. Lasso several notes and choose **Board tools → Tidy Up**. Preview a row, column or grid and adjust the spacing. Undo reverses the whole arrangement.
2. Choose **Frame selection** and name the area. Drag the title to move the contents. Resize the border to make space. **Remove frame only** keeps the work.
3. Select a note elsewhere, choose **Add a link → Link on this board** and pick the frame or a saved Spot. **Back** restores the previous view and zoom.

### Reuse the part you need

Select a frame and choose **Board tools → Copy section**. The preview includes artwork attached beyond its border. Tap a dashed amber stroke to add it, or choose **Include loose ink**. Check a linked frame to bring its contents and keep the link working in the copy.

![The Talk plan and Telescope view selected for a 15-item copy](copy-section.png)

Choose **Place on board**, drag the preview and choose **Place copy**. One Undo removes the copy. **My Stuff → Save selection** keeps a reusable version on this device. To borrow from another open board, find its frame in **Find → Open boards** and choose **Bring editable copy**.

Choose **Hand off** to save the reviewed selection as an editable file. You can also choose **Selection** in **Device handoff**. Crops and panels can retain artwork outside their borders. Share a PNG when you only want to send the visible pixels.

### Add a missing step

Select a note and open **Board tools → Make Room**. Drag the divider and preview the gap. Apply it, then drag a **Connector** from that note to the new space. Choose **Sticky note** or **Text box** and start typing. **Keep arrow** leaves the end free.

For a list, select a sticky and choose **Board tools → List style**. Highlight a few lines or format the whole note. Save and tap a box with **Select** or **Hand**. You can also turn pasted or reviewed handwritten ideas into one checklist.

Open **Mini-map → Frame overview** to find a frame. **Back** returns to your last view. Clear the search and use the drag handles or arrows to change slide order. To share part of the board, select it and choose **Board tools → Copy as image** on Windows or **Share as image** on Android. Check the preview or save a PNG.

## Sketch a plan

1. Draw an outline with one pen stroke. Select it and choose **Turn into shape**. Pick a preview and apply. Writing inside stays editable as ink.
2. Double-tap the shape with Select or choose **Edit label**. Try a diamond for “Ready?” and a box for “Publish”.
3. Join them with **Connector**. Choose **Insert step** on the arrow to add “Review”. Preview **Make Room** if they are too close. One Undo restores the original connection.
4. Drag a third item nearby. Short guides mark equal gaps. Hold Alt or turn off **Alignment guides** in Preferences for a free move.
5. Open **Find → Unchecked** to see unfinished sticky lines by frame. Pick a line, tap its box and use **Back** to return.

To practice drawing, select a picture or sketch and choose **Board tools → Practice from this**. Trace the guide on a separate pad, hide the guide and try again. You can bring your own lines back to the board.

For other tools, open **How to use Whitey** in the app. On Windows, press **F1**.

## Keep your work

- Use **+** to open another board or choose a template. On phones use **Boards**. Closing a tab keeps the board. **Boards**, beside the tabs, lists every board you have, in folders if you like.
- On Windows, the first board is `Documents\Whitey\workspace.whitey`. Other boards live in `Documents\Whitey\boards`. Double-click a `.whitey` file to open it in Whitey. Android stores boards inside the app.
- **Boards & backups → Save a copy** gives you a separate file. Keep a copy outside the app before changing devices or uninstalling. Use **Restore from a backup** to preview an earlier version.
- Whitey v0.1.37 saves format 16 for shape labels, diamonds and triangles. Opening an older board upgrades it with a backup. Update every device that will edit the board. Keep an older copy if you still need to open it with an earlier app.

## Check a download

Compare the SHA-256 hash of your download with `SHA256SUMS.txt` on the same release. In PowerShell, use `Get-FileHash .\Whitey_<version>_x64-setup.exe` with the actual filename. To verify its GitHub build attestation, run `gh attestation verify Whitey_<version>_x64-setup.exe --repo JoshuaSayo/whitey`. The Windows installer lacks a Windows code-signing certificate and may trigger a SmartScreen prompt.
