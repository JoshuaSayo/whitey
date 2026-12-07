# Code signing policy

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

This policy covers the Windows installer (`Whitey_<version>_x64-setup.exe`) and the Whitey program inside it (`whitey.exe`), published on [GitHub Releases](https://github.com/JoshuaSayo/whitey/releases). The same page is on the website: <https://whitey-app.vercel.app/code-signing>.

## What gets signed

- Only files built from this repository's own source code, by the [Release workflow](../.github/workflows/release.yml) on GitHub-hosted runners, are submitted for signing.
- Every signed file carries the product name **Whitey** and the release's version (for example 0.1.13), and SignPath checks both before signing.
- Third-party files are never signed with this certificate. (The Windows build has no third-party executables; Microsoft's WebView2 bootstrapper, which the installer downloads only if WebView2 is missing, is signed by Microsoft.)
- Each signing request is approved by hand in SignPath before anything is signed. Nothing is signed automatically.
- The Android APKs are signed separately with the project's own Android key; they are not covered by this policy.

## Team roles

Whitey is maintained by one person, so one person holds every role:

| Role | Who | What it means |
| --- | --- | --- |
| Committer and reviewer | [JoshuaSayo](https://github.com/JoshuaSayo) | The only person who can change the repository. Every pull request from anyone else is reviewed by the maintainer before it is merged. |
| Approver | [JoshuaSayo](https://github.com/JoshuaSayo) | Approves each signing request in SignPath, after checking it came from a tagged release built by the Release workflow. |

Current members with write access: [github.com/JoshuaSayo/whitey/graphs/contributors](https://github.com/JoshuaSayo/whitey/graphs/contributors) lists everyone who has contributed; only JoshuaSayo has write access. Multi-factor authentication is required for GitHub and SignPath accounts of every team member.

## Privacy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it, with one exception: unless switched off, it asks GitHub whether a newer version exists (about 20 seconds after it starts and every 6 hours). It is described, with how to turn it off, in the [privacy policy](PRIVACY.md) (also at <https://whitey-app.vercel.app/privacy>), which the installer shows before installing.

Third-party services involved:

- **GitHub** (update checks and downloads): [GitHub General Privacy Statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)
- **Microsoft** (WebView2 download during install, only when missing): [Microsoft Privacy Statement](https://privacy.microsoft.com/privacystatement)

## Reporting a problem

If you think a signed Whitey file is malicious or was signed by mistake, open an issue at [github.com/JoshuaSayo/whitey/issues](https://github.com/JoshuaSayo/whitey/issues) or contact [SignPath Foundation](https://signpath.org/about).
