# Whitey on Android

Whitey runs on Android phones and tablets (Android 7.0 / API 24 and newer) as the same Tauri 2 app: the Rust shell in `src-tauri/` and the TypeScript editor in `src/`, inside Android's system WebView. The Android Studio project Tauri generated lives in `src-tauri/gen/android` and is committed, because it holds Whitey's own changes (below).

## What is different from Windows

| | Windows | Android |
|---|---|---|
| Board, backups, pictures | `Documents\Whitey` | The app's private data folder (`/data/data/io.github.joshuasayo.whitey/…/boards`). Installing a new APK keeps it; **uninstalling deletes it**. Menu > Save a copy as… exports a `.whitey` file anywhere through Android's file picker. |
| Open / Save a copy | Windows file dialogs | Android's file picker (content:// URIs, read and written through `tauri-plugin-fs`). It shows all files because Android has no type for `.whitey`. |
| Pin on top, window size | Yes | No (one full-screen app). The pin button, Ctrl+T and the "Keeping Whitey on top" help topic are hidden. |
| Updates | In-app updater, signed `latest.json` | Install the new APK over the old one. No in-app check yet. "Check for updates" is hidden. |
| Saving on exit | Window close event | Saves whenever the app goes to the background (`visibilitychange`). |
| Notifications | Windows toast for updates | None |

## Touch, fingers and the S Pen

- **Two fingers** always pinch to zoom and drag to move the board. If one finger had started a stroke, it is dropped when the second finger lands. The finger left after a pinch does nothing until it lifts.
- **One finger** uses the current tool ("Draw with finger: On") until a pen is first used on a touch screen. Then Whitey switches to "Off" (one finger moves the board), says so in a toast, and remembers it. Menu > Draw with finger changes it either way.
- **Palm rejection:** a finger that lands while the pen is drawing, or within 0.6 s of the pen being near the screen (S Pen hover counts), is ignored. A pen landing during a finger gesture cancels the finger gesture and draws.
- **Pressure** comes from Pointer Events (`pointerType: "pen"`), as on Windows. The S Pen button and eraser are mapped by Samsung; Whitey sees whatever the WebView reports.
- Resize handles are easier to grab with a finger (24 px instead of 14 px). Tooltips don't pop up on touch.

## Layouts

All in `src/ui/styles.css` (the end of the file) and the `.dock` / `.appbar` wrappers in `src/ui/ui.ts`, which are invisible (`display: contents`) on wide screens so the desktop toolbar is unchanged.

- **Phones held upright** (≤ 600 px wide): undo/redo/fit top left, Layers/Help/Menu top right, the tools and color button in a bar along the bottom. Layers and Help open as sheets from the bottom; the text bar wraps; menus from the bottom bar open upward.
- **Phones on their side** (≤ 500 px tall): tools in a rail down the left (its menus open to the right), undo and Menu top right.
- **Tablets and foldables:** the one toolbar row, with 44 px buttons and bigger menu rows on touch screens.
- The Android activity pads the WebView by the status bar, navigation bar, camera cutout and keyboard insets (`MainActivity.kt`), so nothing sits under a system bar and the board shrinks above the keyboard. System bars use the paper color with dark icons; Whitey is always light.

UI tests (`e2e/android.spec.ts`) check seven screen sizes for on-screen, non-overlapping, tappable controls and menus, plus pinch, two-finger pan, finger drawing and palm rejection.

## Building

CI builds a universal APK (arm64, armv7, x86, x86_64) on every pull request: download `whitey-android-apk` from the run's artifacts. Locally you need Android Studio (SDK + NDK), JDK 17+ and the Rust Android targets, then:

```bash
export ANDROID_HOME=… NDK_HOME=$ANDROID_HOME/ndk/<version>
npm ci
npx tauri android dev     # on a connected phone or emulator
npx tauri android build --apk
```

## Signing

Android only installs an update over an app signed with the **same key**, so the key must never change or be lost.

- Keystore: `%USERPROFILE%\.tauri\whitey-android.jks` on Josh's PC (PKCS12, alias `whitey`, 4096-bit RSA, valid 100 years), password in `whitey-android-password.txt` next to it. **Back both up** (with the updater key). Certificate SHA-256: `BC:75:EA:DE:93:6C:81:0B:14:69:78:31:E9:2C:04:A8:43:A4:D1:85:01:94:64:DB:87:6C:3C:B7:AE:E0:42:D1`.
- Repository secrets: `ANDROID_KEYSTORE_BASE64` (the .jks, base64), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`whitey`). `scripts/android-keystore.sh` turns them into the git-ignored `src-tauri/gen/android/keystore.properties`, which `app/build.gradle.kts` reads.
- Without the secrets (e.g. a fork), release builds fall back to a throwaway debug key: fine for trying out, but that APK can't be updated by a properly signed one (uninstall first, which deletes the board).

To recreate the secrets from the PC (PowerShell):

```powershell
$d="$env:USERPROFILE\.tauri"
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$d\whitey-android.jks")) | gh secret set ANDROID_KEYSTORE_BASE64 --repo JoshuaSayo/whitey
Get-Content "$d\whitey-android-password.txt" -Raw | gh secret set ANDROID_KEYSTORE_PASSWORD --repo JoshuaSayo/whitey
"whitey" | gh secret set ANDROID_KEY_ALIAS --repo JoshuaSayo/whitey
```

## Releasing and installing

The release workflow's `android` job builds the signed APK after the Windows job has made the draft release and attaches `Whitey_<version>_android.apk` to it (see [RELEASING.md](RELEASING.md)). The version code comes from the version (0.1.6 → 1006), so each release installs over the last.

To install: open the APK on the phone (from the GitHub release page in the browser, or copied over), allow "Install unknown apps" for that browser or file manager when Android asks, and tap Install. For a new version, do the same and tap Update; the board stays.

## Not done yet

- No Play Store build (`.aab`) or listing.
- No in-app update check on Android.
- Only Android: iOS would need a Mac to build and an Apple developer account.
