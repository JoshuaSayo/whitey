# Security

## Report a concern privately

Use [GitHub private vulnerability reporting](https://github.com/JoshuaSayo/whitey/security/advisories/new). Please include the Whitey version, operating system, what you expected and what happened. Use a blank board or a small made-up example. Keep real notes, backups, credentials and signing material out of reports.

For ordinary bugs, use the [public issue tracker](https://github.com/JoshuaSayo/whitey/issues). Security fixes ship in the latest stable release.

## Check a download

Start at [Whitey releases](https://github.com/JoshuaSayo/whitey/releases/latest). Compare the exact filename and SHA-256 with the entry in `SHA256SUMS.txt`. On Windows, run `Get-FileHash -Algorithm SHA256 .\FILE` in PowerShell. On Linux, run `sha256sum FILE`. Replace `FILE` with the downloaded filename.

To check the build independently with the GitHub CLI, replace `VERSION` with the release number and run

```sh
gh attestation verify FILE --repo JoshuaSayo/whitey --signer-workflow JoshuaSayo/whitey/.github/workflows/release.yml --source-ref refs/tags/vVERSION --deny-self-hosted-runners
```

Stop if the file, checksum or build provenance does not match. A checksum detects damaged or different bytes. The attestation identifies the build that produced them.

- **Windows** verifies the updater signature and its version. The standalone installer has no Authenticode publisher signature, so SmartScreen may show a warning.
- **Android** checks the release digest before handing an update to the system installer. Android checks the signing identity. Never uninstall to get around a failed upgrade. Uninstalling deletes private app data.
- **Linux** uses a signed Flatpak update source. Check the [Linux guide](docs/LINUX.md) for setup and the standalone download.

## Keep a separate copy

Whitey stores boards locally. Starting with 0.2.24, Whitey opts out of automatic Android cloud backup and device transfer. Before replacing a device, save a copy of each board outside the app and check that it opens on the new device. A board copy does not include your preferences or undo history.
