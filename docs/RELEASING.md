# Releasing Whitey and how updates reach her

## Linux preview

A v0.2.0-beta.* tag runs `linux-beta.yml`. The reusable Linux workflow builds one x86-64 Flatpak. Its Ubuntu job checks the system picker and file replacement, recovery, an editable return trip and startup and rendering against the same executable outside the sandbox. The first beta uses a second disposable commit for the install-over test. The Fedora, Debian and Arch jobs use the same artifact in disposable machines. Keep the real beta for the stable upgrade test.

Before making the draft public, compare the downloaded bundle with the job hash, verify its GitHub attestation and checksum, check the returned board on Windows, and inspect desktop results. Keep the release marked as a prerelease. Check the public download, the website's Linux card and the stable update feed afterward. Keep the feed on the last stable version. Follow the same release cleanup.

## How it works

1. You push a tag such as `v0.2.0`.
2. `.github/workflows/release.yml` builds the Windows installer on GitHub's Windows runner, signs the update package with the updater private key, and creates a **draft** GitHub Release containing `Whitey_0.2.0_x64-setup.exe`, its `.sig`, and `latest.json`.
   Its `android` job then builds the signed Android APKs and attaches `Whitey_0.2.0_android.apk` (64-bit phones) and `Whitey_0.2.0_android-32bit.apk` (older phones) to the same draft (needs the `ANDROID_KEYSTORE_*` secrets; see [ANDROID.md](ANDROID.md#signing)).
3. You review the draft and click **Publish release**.
4. Her Whitey checks `https://github.com/JoshuaSayo/whitey/releases/latest/download/latest.json` (20 s after start, then every 6 hours, only when online). It shows "Update 0.2.0 ready" in the status bar and pops up the release notes with **Update now** / **Update later** (from v0.1.4 on; a Windows notification too when Whitey is in the background). When she chooses **Update now**, Whitey saves and backs up her board, downloads the installer, verifies its signature against the public key built into the app, runs the installer in passive mode and reopens.

Her board (`Documents\Whitey`) and settings (`%APPDATA%\io.github.joshuasayo.whitey`) are outside the install folder, so updating never touches them.

## One-time setup (you need to do this)

1. **Add the updater private key as a repository secret.** The key pair was generated on your PC:
   - Private key: `%USERPROFILE%\.tauri\whitey-updater.key` (keep it secret; back it up somewhere safe. If it is lost, installed copies can no longer verify new updates and she would need to reinstall manually.)
   - Public key: `%USERPROFILE%\.tauri\whitey-updater.key.pub` (already in `src-tauri/tauri.conf.json`)

   With the GitHub CLI on your PC (PowerShell):
   ```powershell
   Get-Content "$env:USERPROFILE\.tauri\whitey-updater.key" -Raw | gh secret set TAURI_SIGNING_PRIVATE_KEY --repo JoshuaSayo/whitey
   ```
   Or on github.com: Settings > Secrets and variables > Actions > New repository secret, name `TAURI_SIGNING_PRIVATE_KEY`, value = the file's contents.
   The key has no password. If you regenerate it with a password, also add `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, and put the new public key in `tauri.conf.json`.
2. **Workflow permissions:** Settings > Actions > General > Workflow permissions must allow "Read and write" (or the workflow's own `contents: write` must not be blocked by an organization policy) so it can create releases.
3. Keep the repository **public**, or see below.

## Cutting a release

1. Add a section for the new version at the top of `CHANGELOG.md` (it becomes the release notes she sees).
2. Bump the version in `package.json` (Tauri reads it from there) and in `src-tauri/Cargo.toml`.
3. Review the website for every release. Match the new changelog section to the whiteboard examples, feature text, screenshots and demos. Update the version and short summary in `#release-note` in `website/index.html`, including for fixes. Run `node website/capture/release.cjs` and the [website checks](../website/README.md). Check desktop and phone layouts. The Website workflow tests the page and the tag workflow checks the version again before packaging.
4. Commit, then tag and push:
   ```bash
   git tag v0.2.0
   git push origin v0.2.0
   ```
   The workflow fails early if the tag does not match `package.json` or the signing secret is missing.
   The `checksums` job runs last: it uploads `SHA256SUMS.txt` and adds a "Check your download" table (SHA-256 + VirusTotal link per file) to the release page. The installer and APKs also get GitHub build attestations (`gh attestation verify <file> --repo JoshuaSayo/whitey`). With a `VIRUSTOTAL_API_KEY` secret (free key from virustotal.com), the files are also sent to VirusTotal so the links show results right away.
5. Open the draft release on GitHub, check the assets (`.exe`, `.exe.sig`, `latest.json`, `_android.apk`, `_android-32bit.apk`; wait for the Android job, which finishes after the Windows one), and publish it. Publishing is what both apps see: Windows reads `latest.json`, and the Android app (0.1.9+) reads the same `latest.json` and downloads `Whitey_<version>_android.apk` (or the `-32bit` one) from the release, so never publish before both APKs are attached.
   From a terminal with the GitHub CLI signed in: `gh release edit vX.Y.Z --repo JoshuaSayo/whitey --draft=false --latest`.

6. After publishing, open the [public download section](https://whitey-app.vercel.app/#download). Verify the version, summary, Windows and Android links, checksums and the highlighted example against the published release. If GitHub is unavailable, the page should link to the releases page and hide the summary.

## First install on her PC

Download `Whitey_<version>_x64-setup.exe` from the release and run it. It installs per-user (no admin prompt) to `%LOCALAPPDATA%\Whitey` and adds Start menu entries. If WebView2 is missing (rare on Windows 10/11) the installer downloads it. SmartScreen may warn because the installer is not code-signed: More info > Run anyway.

## Testing an update end to end

First run on 2026-12-05 (v0.1.0 to v0.1.1 on Josh's PC): the update was found, verified, installed and Whitey reopened as 0.1.1. The board was empty that time, so repeat steps 2 and 4 with a drawn board, pin and resized window on the next release.

1. Release v0.1.0 as above and install it.
2. Draw something, pin the window, resize it.
3. Release v0.1.1 (any small change plus a changelog entry) and publish it.
4. In the installed v0.1.0: Menu > Check for updates. Confirm the dialog shows 0.1.1 and its notes, click Update now (Install and restart before v0.1.4), and check that the board, pin and window size are unchanged afterwards and About shows 0.1.1.
5. Also check: with Wi-Fi off, Whitey starts and draws normally, and a manual check shows a gentle "could not check" message.

## If the repository becomes private

GitHub release downloads of a private repository need authentication, and Whitey must never contain a token. Options: publish releases to a separate public repository (change the `endpoints` URL in `tauri.conf.json` and the release workflow's target), or host `latest.json` and the installer on any static host (e.g. Cloudflare R2, S3, GitHub Pages of a public repo).

## winget

After publishing, `.github/workflows/winget.yml` submits the new version to winget when the `WINGET_TOKEN` secret exists. Until the first version is listed in microsoft/winget-pkgs (submitted as PR #498975, waiting for a moderator), it skips with a notice; after that, send any skipped release by hand with Actions > winget > Run workflow. First submission and setup: [packaging/winget/README.md](../packaging/winget/README.md).

## Windows code signing (optional)

Without an Authenticode certificate, SmartScreen shows a warning on first install. To remove it, buy a code-signing certificate (or use Azure Trusted Signing) and configure `bundle.windows.signCommand` or `certificateThumbprint` in `tauri.conf.json` plus the matching secrets in the release workflow. This is separate from the updater signature, which is already in place.

## Building locally

Prerequisites on Windows: Node.js LTS, Rust (rustup, MSVC toolchain), and the "Desktop development with C++" workload of Visual Studio Build Tools. Then:
```powershell
npm ci
npm run app:build -- --config src-tauri/tauri.ci.conf.json   # unsigned installer, no updater artifacts
```
The installer appears in `src-tauri\target\release\bundle\nsis\`. To also produce signed updater artifacts locally, set `TAURI_SIGNING_PRIVATE_KEY` to the key file's contents and run `npm run app:build`.
