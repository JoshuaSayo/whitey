# winget (Windows Package Manager)

Lets people install Whitey with `winget install JoshuaSayo.Whitey` and update it with `winget upgrade`. Microsoft checks and scans each version before it is listed, and installs through winget don't show the SmartScreen "Windows protected your PC" prompt.

`manifests/j/JoshuaSayo/Whitey/<version>/` holds the three manifest files, laid out the way [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs) expects. They validate against the 1.10.0 schemas.

## First submission (once, by hand)

On a Windows PC with this repository checked out:

```
winget validate --manifest packaging\winget\manifests\j\JoshuaSayo\Whitey\0.1.12
winget install wingetcreate
wingetcreate submit packaging\winget\manifests\j\JoshuaSayo\Whitey\0.1.12
```

`wingetcreate submit` signs in to GitHub in the browser, forks microsoft/winget-pkgs to your account and opens the pull request. A Microsoft bot validates and scans it (installs it in a sandbox); a moderator merges it, usually within a few days. Watch the PR for bot comments and answer any questions there.

(Optional test before submitting: `winget settings --enable LocalManifestFiles` in an admin terminal, then `winget install --manifest packaging\winget\manifests\j\JoshuaSayo\Whitey\0.1.12`.)

## Later versions (automatic)

After the first version is accepted, `.github/workflows/winget.yml` sends each published release to winget with `wingetcreate update`. It needs one secret:

1. github.com > Settings > Developer settings > Personal access tokens > Tokens (classic) > Generate new token, scope **public_repo**, no expiry or a long one.
2. `gh secret set WINGET_TOKEN --repo JoshuaSayo/whitey` and paste it.

Without the secret the workflow does nothing. Before the first version is listed (it needs a winget moderator's approval, which can take days), it skips with a notice instead of failing, because `wingetcreate update` can only update a listed package. Releases published in that gap (v0.1.19) need to be sent by hand once it is listed. To send a version by hand: Actions > winget > Run workflow, or `wingetcreate update JoshuaSayo.Whitey --version X.Y.Z --urls https://github.com/JoshuaSayo/whitey/releases/download/vX.Y.Z/Whitey_X.Y.Z_x64-setup.exe --submit`.

The files in this folder stay at the first version; winget-pkgs is the source of truth after that.
