# Whitey documentation

[Official website](https://whitey-app.vercel.app/) · [Latest release](https://github.com/JoshuaSayo/whitey/releases/latest) · [Source](../)

## Using Whitey

- [Installation, first board and backups](GETTING_STARTED.md)
- [Android](ANDROID.md)
- [Linux installation and updates](LINUX.md)
- [Known issues](KNOWN_ISSUES.md)
- [Changelog](../CHANGELOG.md)

## Working on Whitey

- [Contributor setup](../CONTRIBUTING.md) and [website development](../website/README.md)
- [Architecture](ARCHITECTURE.md), [requirements](REQUIREMENTS.md) and [decisions](DECISIONS.md)
- [Testing and manual checks](TESTING.md)
- [Builds, releases and updates](RELEASING.md)

For a local unsigned Windows installer, run `npm run app:build -- --config src-tauri/tauri.ci.conf.json` from the project root after setup. CI test builds are attached as `whitey-windows-installer` and `whitey-android-apk`.

## Credits

Whitey is [MIT licensed](../LICENSE). See the notes on [original icons](ICONS.md) and [Innerscene’s CC0 hand and body references](ARTWORK.md). The bundled Lora, Inter, JetBrains Mono and Caveat fonts use the [SIL Open Font License 1.1](../src/assets/fonts/OFL.txt), as do the website fonts.

Whitey uses Tauri (MIT or Apache-2.0), perfect-freehand (MIT), [Rough.js](https://roughjs.com) (MIT), [polygon-clipping](https://github.com/mfogel/polygon-clipping) (MIT), [lz-string](https://github.com/pieroxy/lz-string) (MIT), [MathJax](https://www.mathjax.org) (Apache 2.0) and [Mediabunny](https://www.npmjs.com/package/mediabunny/v/1.66.7) (MPL 2.0). Handwritten sums are compared with samples from UJI Pen Characters (Version 2) by F. Prat, M. J. Castro, D. Llorens, A. Marzal and J. M. Vilar, from the UCI Machine Learning Repository ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Whitey uses 13 of the characters and 14 letters, resampled to 24 points each. These notices are available in **About Whitey**.
