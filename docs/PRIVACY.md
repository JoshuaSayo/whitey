# Privacy policy

_Last updated: 7 December 2026. Also at <https://whitey-app.vercel.app/privacy>._

Whitey is a whiteboard that keeps everything on your own device. It has no account, no ads, no analytics and no tracking.

## What stays on your device

- **Your boards, pictures and settings.** On Windows they are in `Documents\Whitey` and `%APPDATA%\io.github.joshuasayo.whitey`; on Android they live inside the app. Whitey never uploads them.
- **Your handwriting.** On Windows, Find reads handwriting with the Windows Ink recognizer that is part of Windows, on your PC.

## When Whitey goes online

1. **Update checks (Windows and Android).** About 20 seconds after Whitey starts, and every 6 hours while it is open, it downloads a small file (`latest.json`) from GitHub to see whether a newer version exists. GitHub, Inc. sees your IP address and a normal web request; Whitey sends nothing about you or your boards. An update is downloaded only when you choose **Update now**.
   **To turn this off:** Menu > **Check for updates automatically** > Off. Menu > Check for updates still works when you want it.
2. **Installing WebView2 (Windows installer only).** If Microsoft Edge WebView2 is missing (rare on Windows 10 and 11), the installer downloads it from Microsoft.
3. **Handwriting reader (Android only).** Searching handwriting on Android needs Google's ML Kit handwriting models (about 40 MB). Whitey asks first and downloads them only when you tap Download; after that, recognition happens on the phone.
4. **Links you click** (Help, GitHub, Ko-fi) open in your web browser.

## Third-party privacy policies

- GitHub: [GitHub General Privacy Statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)
- Microsoft: [Microsoft Privacy Statement](https://privacy.microsoft.com/privacystatement)
- Google (Android handwriting models only): [Google Privacy Policy](https://policies.google.com/privacy) and [ML Kit terms](https://developers.google.com/ml-kit/terms)
- The website is hosted by Vercel: [Vercel Privacy Policy](https://vercel.com/legal/privacy-policy). It uses no cookies or analytics.

## Uninstalling

- **Windows:** Settings > Apps > Installed apps > Whitey > Uninstall (or Control Panel > Programs and Features). Your boards in `Documents\Whitey` are kept; delete that folder too if you want them gone.
- **Android:** long-press Whitey > App info > Uninstall. This removes the board inside the app, so save a copy first (Menu > Save a copy as…).

## Questions

Open an issue at [github.com/JoshuaSayo/whitey/issues](https://github.com/JoshuaSayo/whitey/issues).
