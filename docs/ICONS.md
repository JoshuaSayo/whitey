# Icons and licensing

## Whitey and her pencil

The v0.1.23 app mark uses Whitey’s original pen strokes from the website, including her dark right ear, cheek hatching, eyes and paws. She holds a yellow pencil above a short white stroke. The violet tile keeps her white silhouette visible on light and dark backgrounds.

Edit [the master SVG](../scripts/app-icon.svg) and run `npm run icons` with Chrome available. The generator updates the site SVG, desktop launchers and five densities of Android icons. Adaptive launchers use a transparent foreground centered over the purple background in `res/values/ic_launcher_background.xml`. The status bar, About dialog and app favicon load the source SVG. Check the small Windows sizes and the round and adaptive Android crops before committing.

## Toolbar icons

She likes Xournal's icons, so they were the reference. The toolbar screenshot she shared shows the **Xournal++** color icon theme.

## Licensing check

- Xournal++ (github.com/xournalpp/xournalpp) is licensed **GPL-2.0**; its bundled icon themes are distributed under the project's license (Debian's copyright file for the `xournalpp` package lists the `ui/` assets under the same GPL terms).
- The original Xournal (Denis Auroux) is also GPL-2.0.
- Copying GPL artwork into Whitey would make the distributed app subject to GPL obligations (offering corresponding source, keeping notices). That is possible for a public repo, but it would force a licensing decision on Whitey as a whole and attribution requirements in the installer.

## What Whitey does instead

`src/ui/icons.ts` is an **original** 24x24 SVG set drawn for Whitey. It borrows the qualities that make the Xournal++ color theme pleasant (flat color fills with a dark outline, a pencil with a pink tip, a pink eraser, a yellow sticky note, warm undo/redo arrows, an orange fit-to-screen icon, a red pushpin) without copying any paths or files. No third-party icon artwork is included, so no attribution is required.

If you would rather use the exact Xournal++ icons, it can be done by (1) choosing GPL-2.0-or-later for Whitey, (2) copying the needed SVGs with their copyright notices into `src/ui/xournalpp-icons/`, and (3) adding a notice in the About box and README.

The icons added in v0.1.12 (highlighter, spots, present, background, eye, lock, rotate, straighten, rename) are original drawings in the same style. Nothing was taken from Inklus, which only inspired the features (D25).

Third-party code that is bundled: `perfect-freehand` (MIT) for ink outlines, and the Tauri runtime and plugins (MIT/Apache-2.0).
