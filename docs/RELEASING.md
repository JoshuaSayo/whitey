# Releasing Whitey

## Before tagging

Review [security checks](../.github/workflows/security.yml), CodeQL and the resolved Android dependency report in CI. Keep every external action pinned to a reviewed commit. The Node setup action checks the exact version. Only the Linux handoff fixture uses the older patched Node 24 line because its TypeScript loader needs the transform flag. Review updates to the Gradle wrapper JAR and distribution against [Gradle’s published hashes](https://gradle.org/release-checksums/) and update the release policy test together.

Use the advanced CodeQL workflows in the repository. The Android build captures Kotlin explicitly because automatic build detection cannot find the nested project. Before the next version, move both upgrade baselines to the last published version with the hashes of its Windows installer and Linux Flatpak.

## How it works

1. A stable tag matching the app version starts [Release](../.github/workflows/release.yml). Windows and Android build without release keys. Separate jobs sign the exact tested installer and both APKs. The Android signer checks the production certificate. See [Android signing](ANDROID.md#signing).
2. The [Linux workflow](../.github/workflows/linux.yml) builds one x86-64 Flatpak. Ubuntu installs a public predecessor, edits a board offline and closes the app. After upgrading it checks the saved bytes before launch, the restored edit, portal access, recovery and a Windows handoff. Fedora, Debian and Arch guests exercise the same bundle. The release job matches its SHA-256 with the build output, attests the file and uploads it to the draft.
3. The last job requires a hosted build attestation for each of the four downloads at the exact source commit and tag. It writes the checksum table and stages a **draft**. The Windows feed uses the uploaded installer’s asset ID. The job verifies the signature, signed version and all seven uploaded digests. Only publish after an independent download and the checks below.
4. Windows checks [the stable feed](https://github.com/JoshuaSayo/whitey/releases/latest/download/latest.json) 20 seconds after startup and every six hours when online. Accepting an update saves and backs up the board, checks the installer signature and signed version and reopens Whitey. Android reads the same version and notes, then verifies the APK against the tag’s checksum file before opening the Android installer. On Linux, publishing starts [Linux update source](../.github/workflows/linux-source.yml). It checks the attestation of the released Flatpak, signs it and puts it on GitHub Pages for `flatpak update`. The page holds only the latest version, about 14 MB.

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
3. **Linux update source.** The key pair is separate from the updater key.
   - Public key: `packaging/linux/update-key.asc`. Installed copies trust only this key.
   - Private key: `%USERPROFILE%\.tauri\whitey-linux-updates.key` on your PC, and the `FLATPAK_SIGNING_KEY` secret. It has no passphrase. Keep a backup. If it is lost, every Linux user has to add the source again by hand.
   - Settings > Pages > Source must be **GitHub Actions**.
   - Settings > Environments > github-pages must allow deployments from tags matching `v*`. By default it allows only `main`, and publishing a release runs from its tag.
4. Keep the repository **public**, or see below.

## Cutting a release

1. Add a section for the new version at the top of `CHANGELOG.md` (it becomes the release notes she sees).
2. Bump the version in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`. In the Linux workflow set the previous version to the last verified public Flatpak and its digest: they are the first `previous` and `sha256` in the matrix. Leave 0.2.0, the second, and the `Windows upgrade from 0.2.0` job in `ci.yml` as they are, so skipping versions stays checked. Pin the last public Windows installer and its SHA-256 in [the Windows upgrade check](../scripts/test-windows-upgrade.ps1). Keep it on disposable hosted runners. Check the startup choice through the installed app, a passive upgrade, full uninstall and a second installation in a path with spaces. Confirm the signed build has the same hash as the tested installer.
3. Review the website for every release. Match the new changelog section to the whiteboard examples, feature text, screenshots and demos. Update the version and short summary in `#release-note` in `website/index.html`, including for fixes. Run `node website/capture/release.cjs` and the [website checks](../website/README.md). Check desktop and phone layouts. The Website workflow tests the page and the tag workflow checks the version again before packaging.
4. Commit, then tag and push:
   ```bash
   git tag v0.2.0
   git push origin v0.2.0
   ```
   The workflow fails early if the tag does not match `package.json` or the signing secret is missing.
   The release includes links to VirusTotal. If `VIRUSTOTAL_API_KEY` is configured, the Windows installer and APKs also go to VirusTotal.
5. Check the draft has one Windows installer, its signature, the updater JSON, both Android APKs, the x86-64 Flatpak and checksums. Verify signatures, versions, SHA-256s and build attestations for the four installers (`gh attestation verify <file> --repo JoshuaSayo/whitey`). Compare the tested bundle hash with the draft. Review installed desktop results. Open the returned board on Windows, check its code, original items and attachments, then test another edit and restart. Record physical device gaps separately.
   After approval, publish with `gh release edit vX.Y.Z --repo JoshuaSayo/whitey --draft=false --latest`.

6. Download each public asset and verify the updater. Check that the Linux update source workflow passed. If it failed, run it again from Actions, which always uses the latest release. On the [website](https://whitey-app.vercel.app/#download), check the summary, Windows installer, both Android links, Linux bundle, checksums and install command. When GitHub is unavailable the releases and setup guide links must stay usable.

### Memory check

CI builds the last release beside each change, opens the same generated board in both (1,000 notes, 60 strokes, five large photos) and compares memory with the board open, zoomed out and with Layers open. It fails when the median of three runs grows by more than 15 MB and 12% (page) or 3 MB and 15% (JavaScript heap). If growth is intended, explain it in the pull request and raise the limit in `scripts/memory-check.mjs`. To run it on your PC, build both versions and use `node scripts/memory-check.mjs <last release's dist> dist`. It measures the page in Chromium, not Android's graphics memory.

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
