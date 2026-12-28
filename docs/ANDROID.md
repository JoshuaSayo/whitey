# Whitey on Android

Whitey runs on Android phones and tablets (Android 7.0 / API 24 and newer) as the same Tauri 2 app: the Rust shell in `src-tauri/` and the TypeScript editor in `src/`, inside Android's system WebView. The Android Studio project Tauri generated lives in `src-tauri/gen/android` and is committed, because it holds Whitey's own changes (below).

## What is different from Windows

| | Windows | Android |
|---|---|---|
| Board, backups, pictures | `Documents\Whitey` | The app's private data folder (`/data/data/io.github.joshuasayo.whitey/…/boards`). Installing a new APK keeps it; **uninstalling deletes it**. Menu > Boards & backups > Back up all boards saves every board in one file through Android's file picker, and Restore all boards brings them back (D102). Save a copy exports one `.whitey` file. |
| Open / Save a copy | Windows file dialogs | Android's file picker (content:// URIs, read and written through `tauri-plugin-fs`). It shows all files because Android has no type for `.whitey`. |
| Pin on top, window size | Yes | No (one full-screen app). The pin button, Ctrl+T and the "Keeping Whitey on top" help topic are hidden. |
| Updates | In-app updater, signed `latest.json` | Same pop-up from the same `latest.json`; "Update now" downloads the release's APK and opens Android's installer, which updates the app in place (since 0.1.9, see below). |
| Saving on exit | Window close event | Saves whenever the app goes to the background (`visibilitychange`). |
| Notifications | Windows toast for updates | None |
| Find in handwriting | Windows Ink recognizer, built in, English (needs Windows' Handwriting feature) | Google ML Kit Digital Ink (`InkPlugin.kt`), English + Filipino models (~40 MB) downloaded once after she taps Download in Find; then offline. |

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
- The Android activity pads the WebView by the status bar, navigation bar, camera cutout and keyboard insets (`MainActivity.kt`), so nothing sits under a system bar and the board shrinks above the keyboard. System bars are light or dark with the theme (D137). The app sets the night mode of its own activity, so from Android 12 the start screen matches too.

UI tests (`e2e/android.spec.ts`) check seven screen sizes for on-screen, non-overlapping, tappable controls and menus, plus pinch, two-finger pan, finger drawing and palm rejection.

## Building

CI builds both APKs with a temporary debug key for app pull requests, one for 64-bit phones (arm64-v8a) and one for 32-bit phones (armeabi-v7a), with `scripts/android-build.sh`: download `whitey-android-apk` from the run's artifacts. Intel (x86) builds are left out since 0.1.11 ([DECISIONS D24](DECISIONS.md)). CI also builds `whitey-test-android`: **Whitey Test**, a separate app (`WHITEY_TEST_APP=1`, id ending in `.test`) that installs beside the real one with its own boards and can be inspected over USB. USB inspection requires both that build flag and the exact package ID `io.github.joshuasayo.whitey.test`. Both release APKs must have the production ID and a non-debuggable manifest. Try changes in Whitey Test, never over an app with real boards. `whitey-test-windows` is the same idea for Windows: one program file that keeps its boards in `Documents\Whitey Test`. Locally you need Android Studio (SDK + NDK), JDK 17+ and the Rust Android targets, then:

```bash
export ANDROID_HOME=… NDK_HOME=$ANDROID_HOME/ndk/<version>
npm ci
npx tauri android dev     # on a connected phone or emulator
npx tauri android build --apk --split-per-abi --target aarch64 armv7   # or: scripts/android-build.sh out
```

## Signing

Android only installs an update over an app signed with the **same key**, so the key must never change or be lost.

- Keystore: `%USERPROFILE%\.tauri\whitey-android.jks` on Josh's PC (PKCS12, alias `whitey`, 4096-bit RSA, valid 100 years), password in `whitey-android-password.txt` next to it. **Back both up** (with the updater key). Certificate SHA-256: `BC:75:EA:DE:93:6C:81:0B:14:69:78:31:E9:2C:04:A8:43:A4:D1:85:01:94:64:DB:87:6C:3C:B7:AE:E0:42:D1`.
- The release signing step reads the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS`. It runs `scripts/sign-android.sh` on a fresh hosted runner. Keep production keys out of Gradle and CI test builds.
- The signing job uses `apksigner verify --print-certs-pem` and checks the SHA-256 of the single DER certificate. Human-readable labels vary across SDK versions. Run the same reader on both CI APKs with a disposable key before tagging. Missing or extra certificates stop the job.
- A release stops if the key is missing or the certificate differs. Local and PR builds use a development key by default. Use Whitey Test alongside the real app. Never uninstall a real copy to try a test APK. CI signs each test APK with a new key, so it can't update a Whitey Test that is already installed.

To recreate the secrets from the PC (PowerShell):

```powershell
$d="$env:USERPROFILE\.tauri"
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$d\whitey-android.jks")) | gh secret set ANDROID_KEYSTORE_BASE64 --repo JoshuaSayo/whitey
Get-Content "$d\whitey-android-password.txt" -Raw | gh secret set ANDROID_KEYSTORE_PASSWORD --repo JoshuaSayo/whitey
"whitey" | gh secret set ANDROID_KEY_ALIAS --repo JoshuaSayo/whitey
```

## Releasing and installing

The release workflow’s `android` job builds both APKs with `WHITEY_UNSIGNED=1`. The isolated signing job checks alignment and signs each APK. Both files go into the same verified draft, `Whitey_<version>_android.apk` for ARM64 and `Whitey_<version>_android-32bit.apk` for 32-bit ARM.

To install: open the APK on the phone (the 32-bit one if Android says the main one isn't compatible) (from the GitHub release page in the browser, or copied over), allow "Install unknown apps" for that browser or file manager when Android asks, and tap Install. For a new version, do the same and tap Update; the board stays.

## Updates inside the app (0.1.9 and later)

From 0.1.9 the app updates itself ([DECISIONS D22](DECISIONS.md)):

1. While Whitey is open it reads the latest release's `latest.json` (20 s after start, then every 6 hours, or Menu > Check for updates). If the version is newer, the update pop-up shows the release notes.
2. "Update now" saves and backs up the board, downloads `Whitey_<version>_android.apk` (or `_android-32bit.apk` on a 32-bit phone, picked from `Build.SUPPORTED_ABIS`) from that release into the app's cache (with a progress bar) and opens Android's installer, which asks "Do you want to update this app?". She taps Update; Android replaces the app and keeps its data.
3. The first time, Android 8+ needs "Install unknown apps" allowed for Whitey: the app opens that switch and asks her to come back and tap Update now again.

The native bridge accepts only Whitey’s feed and the exact versioned APK address. It reads SHA256SUMS.txt over HTTPS from that tag, validates the exact filename and checks fresh and cached files. The limit is 128 MiB per APK, even without Content-Length. A broken cache is replaced. Missing checksums, partial downloads and unexpected redirects stop the update. Package name, increasing version and Android’s installer confirmation still apply.

Only two fixed cache filenames are used, one per architecture. A matching version label alone never validates an APK.

CI uploads the selected dependencies of both release variants and the two Gradle build classpaths as the `android-dependencies` artifact. The shared build constraints apply to AGP and buildSrc. The app separately aligns the Jackson modules used by Tauri and sets minimum OkHttp and Okio versions for ML Kit. Check the resolved report when updating these versions, then rerun the local updater tests and both APK startup checks.

Every stable release needs both signed APKs and its checksum file before publication. The verification added in 0.2.24 takes effect for updates started from that version onward.

## Backups and new phones

Starting with 0.2.24, Whitey opts out of automatic Android cloud backup and device-to-device copying. The manifest and resource rules cover credential and device-protected storage. The rules cannot remove a backup a provider already holds. In-app recovery stays local. Save copies of your boards outside the app and verify them on the new phone before erasing the old one.

Phones on 0.1.6 to 0.1.8 have no updater: install 0.1.9 from the releases page once (it installs as an update). The first in-app update is the release after 0.1.9.

## Not done yet

- No Play Store build (`.aab`) or listing.
- No background update check or Android notification: the check runs while Whitey is open.
- Only Android: iOS would need a Mac to build and an Apple developer account.

## Checking startup on a release build

The Android build script checks the public no-argument constructors for WorkDatabase_Impl and the two ML Kit registrars with the Android SDK's apkanalyzer in both optimized APKs. Android needs these during native initialization, before the first activity can run. The v0.1.33 release is a negative test case. The class names alone were present in that release.

Test the signed update over an existing install on a test device. Keep app data. Check a cold launch, the first usable board or tour, background and resume, and a second cold launch. Inspect Android's exit history for new crashes and hangs. The browser tests do not exercise native initialization.

```sh
adb shell am start -W -n io.github.joshuasayo.whitey/.MainActivity
adb shell dumpsys activity exit-info io.github.joshuasayo.whitey
```
