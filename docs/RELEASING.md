# Releasing Whitey and how updates reach her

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
3. Commit, then tag and push:
   ```bash
   git tag v0.2.0
   git push origin v0.2.0
   ```
   The workflow fails early if the tag does not match `package.json` or the signing secret is missing.
4. Open the draft release on GitHub, check the assets (`.exe`, `.exe.sig`, `latest.json`, `_android.apk`, `_android-32bit.apk`; wait for the Android job, which finishes after the Windows one), and publish it. Publishing is what both apps see: Windows reads `latest.json`, and the Android app (0.1.9+) reads the same `latest.json` and downloads `Whitey_<version>_android.apk` (or the `-32bit` one) from the release, so never publish before both APKs are attached.
   From a terminal with the GitHub CLI signed in: `gh release edit vX.Y.Z --repo JoshuaSayo/whitey --draft=false --latest`.

## First install on her PC

Download `Whitey_<version>_x64-setup.exe` from the release and run it. It installs per-user (no admin prompt) to `%LOCALAPPDATA%\Whitey` and adds Start menu entries. If WebView2 is missing (rare on Windows 10/11) the installer downloads it. Until code signing is switched on, SmartScreen may warn because the installer is not code-signed: More info > Run anyway.

## Testing an update end to end

First run on 2026-12-05 (v0.1.0 to v0.1.1 on Josh's PC): the update was found, verified, installed and Whitey reopened as 0.1.1. The board was empty that time, so repeat steps 2 and 4 with a drawn board, pin and resized window on the next release.

1. Release v0.1.0 as above and install it.
2. Draw something, pin the window, resize it.
3. Release v0.1.1 (any small change plus a changelog entry) and publish it.
4. In the installed v0.1.0: Menu > Check for updates. Confirm the dialog shows 0.1.1 and its notes, click Update now (Install and restart before v0.1.4), and check that the board, pin and window size are unchanged afterwards and About shows 0.1.1.
5. Also check: with Wi-Fi off, Whitey starts and draws normally, and a manual check shows a gentle "could not check" message.

## If the repository becomes private

GitHub release downloads of a private repository need authentication, and Whitey must never contain a token. Options: publish releases to a separate public repository (change the `endpoints` URL in `tauri.conf.json` and the release workflow's target), or host `latest.json` and the installer on any static host (e.g. Cloudflare R2, S3, GitHub Pages of a public repo).

## Windows code signing (SignPath)

Whitey uses SignPath Foundation's free code signing for open-source projects (D25). Policy: [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md). This is separate from the updater signature, which stays as it is.

**Switch:** the Release workflow signs when both the `SIGNPATH_API_TOKEN` secret and the `SIGNPATH_ORGANIZATION_ID` repository variable exist. Without them it builds unsigned exactly as before (tauri-action). Optional variables: `SIGNPATH_PROJECT_SLUG` (default `whitey`) and `SIGNPATH_SIGNING_POLICY_SLUG` (default `release-signing`).

**What a signed release does** (`.github/workflows/release.yml`):
1. `tauri build --no-bundle` builds `whitey.exe`; `scripts/patch-bundle-type.mjs` writes the NSIS bundle type into it (what `tauri bundle` would do, which would otherwise break the signature).
2. Uploads `whitey.exe` as a workflow artifact and submits it to SignPath (artifact configuration `app-exe`). **You approve the request in SignPath** (web or the email link); the job waits up to 3 hours.
3. `tauri bundle --bundles nsis --no-binary-patching` builds the installer around the signed `whitey.exe` and checks that its signature is still valid.
4. Submits the installer (artifact configuration `installer`). **Approve the second request.**
5. Signs the signed installer with the updater key (`tauri signer sign`), writes `latest.json` with `scripts/latest-json.mjs`, and creates the draft release with the installer, `.sig` and `latest.json`. The Android job then attaches the APKs as usual.

So each signed release needs two approvals in SignPath, a few minutes apart.

**SignPath setup, once approved by SignPath Foundation:**
1. In SignPath, under the organization they create: add the predefined **GitHub.com** Trusted Build System and link it to the project, and install the [SignPath GitHub App](https://github.com/apps/signpath) on `JoshuaSayo/whitey`.
2. Project slug `whitey`; signing policy `release-signing` with manual approval (the Foundation sets the certificate).
3. Two artifact configurations, pasted from the repository: `.signpath/artifact-configurations/app-exe.xml` (slug `app-exe`) and `installer.xml` (slug `installer`). They require product name Whitey and the release version.
4. Create an API token for a CI user with the Submitter role on the policy. Then on your PC:
   ```
   gh secret set SIGNPATH_API_TOKEN --repo JoshuaSayo/whitey
   gh variable set SIGNPATH_ORGANIZATION_ID --repo JoshuaSayo/whitey --body <organization id>
   ```
5. Turn on multi-factor authentication for GitHub and SignPath (required by the Foundation).

**First signed release, check:** the job log shows both signatures Valid; the installer's Properties > Digital Signatures shows SignPath Foundation; an update from the previous version installs (the updater signature is made over the signed file). If SignPath rejects the metadata check, compare the file's Product version (Properties > Details) with the `product-version` in the artifact configuration.

## Building locally

Prerequisites on Windows: Node.js LTS, Rust (rustup, MSVC toolchain), and the "Desktop development with C++" workload of Visual Studio Build Tools. Then:
```powershell
npm ci
npm run app:build -- --config src-tauri/tauri.ci.conf.json   # unsigned installer, no updater artifacts
```
The installer appears in `src-tauri\target\release\bundle\nsis\`. To also produce signed updater artifacts locally, set `TAURI_SIGNING_PRIVATE_KEY` to the key file's contents and run `npm run app:build`.
