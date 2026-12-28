# Whitey website

To refresh the phone controls, multi-selection in Layers and the two **Semantic Zoom** previews, build the app and run `node website/capture/daily.cjs`. It opens the public Night Class board offline in a clean browser. The Frame contents preview uses a temporary copy with two loose lines in Saturn’s rings and one star crossing the page edge. Check that Layers shows the three notes in Talk plan, with two selected and both Move and Group visible, that the phone selection tools fit, that all six frame names are readable on both screens and that the labels leave the drawings clear. Change the image revision in the page and preview checks when replacing a cached screenshot.

The [public website](https://whitey-app.vercel.app/) is a static page with one small function for the suggestion form. Vercel serves `website/` as the root with no build step. The editor and desktop installer are separate.

## Preview and check

Install the repository dependencies with `npm ci` if needed, and the suggestion form's one package with `npm ci --prefix website`. From the repository root, serve the site with byte ranges so that chapter jumps work.

```sh
node website/capture/serve.mjs
```

Open http://127.0.0.1:8080/. With the repository's npm dependencies and Playwright Chromium installed, run these in a second terminal.

```sh
node website/capture/release.cjs
node website/capture/cinema.cjs
node website/capture/connected.cjs
node website/capture/check.cjs
node website/capture/flowchart.cjs
node website/capture/journey.cjs
node website/capture/ink.cjs
node website/capture/suggest.cjs
```

Set `PW_CHANNEL=chrome` to use installed Chrome. In PowerShell use `$env:PW_CHANNEL = "chrome"`. Set `SITE_URL` to change the preview origin, including the trailing slash. The checks stub the GitHub response, including offline behavior. They never run an installer.

### Frame Focus

The Frame Focus tab at `#frame-focus` is a temporary drawing surface based on Night Class. Double-tap the frame title or use Focus, draw on the sky, then use Done or Escape. The keyboard alternative, Add rings, shares the same undo history. No board data leaves the tab. Run `node website/capture/focus.cjs` for a quick check, or run the full journey check, which includes it. Set `REVIEW_DIR` for desktop, phone and night screenshots.

### Image previews

Use a normal link to an image in `/media/` and set a short `data-title` on text links. The shared preview in `main.js` gives those links Zoom, Close, Escape and focus restoration. Explicit downloads and modified clicks retain browser behavior. `capture/flowchart.cjs` covers panel layouts, lettering, phone reader and the Android screenshot at desktop and phone widths.

### Every release

Read the latest changelog entry alongside the page. Lead with the whiteboard and show new tools in context. Update affected examples, controls, captions, images and alternatives. Check the page with a keyboard, at phone width, with reduced motion and without JavaScript. Update the short `#release-note` in `index.html` for every version, even a bug fix. Keep its `data-version` and visible version in sync with `package.json`. The note appears only when the public release matches. The Website workflow runs the checks above. Tag builds also check the summary, changelog and local links before packaging.

The **Mark up** screenshot and two-page study come from Whitey's own editor and export flow. After building the app, run `node website/capture/mark-pages.cjs`. Check the result in a separate PDF reader. The first page shows the windows at night and the second page shows the morning sun. Both should have highlights, with no toolbar or frame titles.

The **PDF pages** preview at `#collect` uses the original train illustrations in a three-page field guide. Run `npm run build` then `node website/capture/pdf-pages.cjs` to import pages 1 and 3 in the production editor on a disposable board. Check both frames, the notes and the page numbers before committing the image.

The Connected boards demo at `#connected` uses the two original train illustrations from `boards/mood.whitey`. Search the two examples, pin a picture, clip the windows and draw. Test zoom, source, Back, Undo, Close and Escape at desktop and phone widths. Nothing is saved.

**Reuse a section** at `#sections` reads the public Night Class board only when someone requests a download. It makes an ordinary editable `.whitey` file in the browser. The 13 items in Talk plan include three photo notes. Adding Telescope view, Draw the rings and Look side-on brings the total to 75 of 136 items. The telescope picture retains the NASA link from the omitted answer frame. Run `node website/capture/connected.cjs` to compare all eight downloads with the source and check the mobile picker, keyboard controls and retry after a network error.

The flowchart at `#flowchart` is an in-memory example with up to seven shapes. It accepts pointer and keyboard input. Reloading clears edits. The gallery at `#plan` shows the actual app. Run `npm run build` then `node website/capture/plan.cjs` to refresh its seven screenshots from a disposable board. Inspect the images for clipped labels and crossing arrows before committing. `node website/capture/panels.cjs` refreshes the Panel layouts picture at `#episode` the same way, and `node website/capture/balloons.cjs` the balloons beside it. `node website/capture/handwriting.cjs` refreshes the handwriting font picture at `#collect`; it needs `npm i --no-save hersheytext`. `node website/capture/styled-words.cjs` refreshes the styled words beside it, and `node website/capture/math.cjs` the sums and equations. `node website/capture/smudge.cjs` refreshes the bucket and Smudge picture at `#draw`, and `node website/capture/dark.cjs` the dark mode one. `node website/capture/shapes.cjs` refreshes the joined shapes at `#plan`, and `node website/capture/study.cjs` the study covers at `#collect`. `node website/capture/task-board.cjs` refreshes the Task board and Dates picture at `#plan`.

### Refresh the mascot, social preview and practice guides

Run `node website/capture/og.cjs` separately to regenerate the social preview. Images are cached for a week. After changing `img/icon.svg`, `img/og.png` or a `media/pose-*.webp` guide, run `node website/capture/brand.cjs` from the repository root and include the updated `index.html` with the artwork. The logo and preview each use their own file hash. All 16 practice guides share one hash so a returning browser loads matching artwork for every pose and finish. The site check verifies these URLs.

To check an upgrade, visit all four poses in every style on the previous deployment. Navigate to the new deployment on the same origin in the same browser profile, without clearing cached images. Check **Peace → Outline** first. With the v0.1.31 artwork cached, all 16 guides matched the v0.1.32 renders after this fix.

## Whitey at the movies

**Watch Whitey come to life** opens the film picker. The page loads no cinema media until then. Opening the picker requests two small WebP covers. Selecting a film loads one video and its English captions. The optional **Get the boards** view loads its own previews. Closing the player releases the video and returns focus to the invitation. **Get Whitey** takes visitors to the app downloads.

| Film | Length | Chapters | English cues | Scene |
| --- | --- | --- | --- | --- |
| Paper Flight | 0:48 | 9 | 15 | Turn a sketch into a trip over Mount Fuji |
| Night Class | 0:34 | 8 | 12 | Research Saturn and present a science club talk |
| Play both | 1:18 | 16 | 26 | Night Class starts at 0:44 in place of the first ending |

Keep the three web edits in `media/film/`. Each has a 1280 × 720, 30 fps MP4 (H.264 and AAC), a smaller WebM (VP9 and Opus) and a WebVTT file. The browser picks WebM for supported data saving connections or when MP4 is unavailable. Use the original masters for a new encode. Keep the chapter times in `cinema.js` aligned with the captions of each edit. Keep local masters and standalone offline players outside the site.

Open both `boards/Whitey-*.whitey` examples in Whitey 0.1.45 or newer after changing them. Check the connected shapes in Paper Flight and the note links and checklist in Night Class. Use fresh captures of the projects for the two board previews. Verify the sample downloads contain only the intended public material.

Run `capture/cinema.cjs` from the command list above to check on-demand loading, keyboard and touch navigation, captions, chapter seeking, fullscreen, replay, recovery from a failed request and both board files. The earlier 24-second illustrated trip is under **Present with Spots** in the interactive examples.

## The illustrated trip

The SVG in `index.html` shares the trip board's scenery. `sketchbook.css` controls the handwritten title, train, petals, flying cat, pencil and section entrances. Keep the train between the hillside and foreground shrubs. When changing the infinity loop, keep its SVG path and the pencil's CSS motion path in sync.

`main.js` enables animation after checking reduced motion and the saved `whitey.pauseMotion` preference. The header button controls decorative animation. Each product video has separate controls. A static visit should show finished lettering, a train and a complete loop. To check normal playback after pausing, press Play and reload with reduced motion off.

### Day and night

The illustrated switch in the header controls night mode. The first visit follows the system color preference. A manual choice is stored as `whitey.theme` in this browser. If storage is unavailable, the switch still works until the page is reloaded. The small script in the head chooses a palette before the first paint. The site can still be read in daylight with JavaScript disabled.

`night.css` supplies the colors for the sky, lamp light, landscape, controls, tour and sample board. The SVGs use custom properties with daytime fallbacks so a house, tree or train can share its drawing across sections. The chalk palette changes the look of existing marks without rewriting the drawing history. The original media and downloadable example files keep their colors.

### Scroll drawings

`ink.js` stores the pen strokes for each illustration in its own SVG coordinates. A visible tip follows the stroked length of the outline. A temporary mask reveals the original color drawing in overlapping strokes. Edit the guide paths when changing a silhouette. The artwork still works if the script does not load.

Section illustrations, dividers, route lines and highlights follow scroll distance in both directions. Scrolling up erases even completed drawings. Scrolling down redraws them. Stopping holds the tool in place. Each illustration reuses its guides and detaches the mask and temporary paths at either end. The range is capped by the remaining document height so the last hills can finish. The opening art can play without scrolling and catches up if the visitor scrolls early. The Layers sample plays on selection.

The **Top** link lifts Whitey on an umbrella in daylight. At night it launches a festival firecracker. Native navigation to `#top` handles scrolling and keyboard focus. `journey.js` animates the rider and draws gusts and petals or sparks on a temporary canvas. The animation can finish after a short scroll. Interrupting the return restores the link. Reduced motion and the saved pause setting allow a direct jump. The ink check covers proportional travel, complete erasure, repeated redraws, endpoint alignment, saved themes, twilight, both return trips, touch and keyboard navigation.

### Keeping the strokes and route aligned

Reuse `#whitey-head`, `#whitey-alert` and `#whitey-paw` for mascot poses. The marker effect comes from the paths themselves. The moving pencil follows the underline in the heading. If editing the curve, change both the SVG path and the CSS motion path. The journey check compares their positions.

The tour and Spots demo visit Tokyo, Mt. Fuji, Kyoto and Osaka in order. Leave open space between notes for the three arrows. Check the 10-second frame and the longer presentation caption in phone landscape after any layout change.

## Interactive examples and board files

`journey.js` controls the illustrated trip, the interactive demos, the project prompts and the example picker. The tour, infinite canvas and Spots demos share the `#atlas` layout. `journey.css` controls the layout and transitions. Decorative motion follows the header setting. The tour also has a scrubber, steps and its own playback controls. Reduced motion opens a still first chapter.

The Sticky connectors demo lets you move Whitey, a bowl of ramen and a train using a pointer or the arrow keys. Try all three routes and Reset in day and night themes. The v0.1.23 preview uses the same artwork as the editor example. Run `npm run build` and `node website/capture/boards.cjs --connectors` with `PW_CHANNEL=chrome` to regenerate `media/connectors.jpg`. This leaves earlier downloadable boards unchanged. The logo comes from `npm run icons`. Run `website/capture/og.cjs` against the local site to refresh the social image and README header.

The pictures and links demo layers a photo over a drawing of Fuji. The slider matches the v0.1.22 picture opacity control (10–100% in steps of five). Both layers flip together. Sample cards cycle through four local gallery previews and never read the clipboard or request external metadata. The app screenshot in `media/links.jpg` comes from PR #38 at `715b04d`. Preserve this image when capturing the other examples.

The Templates link opens `#templates`. The heading also accepts `#make`. Six project choices filter seven real editor previews, with the planner and timeline together under Story. Each choice has three rotating prompts. Without JavaScript all seven template links and the app screenshot remain available.

The example boards are additional downloads. The app's seven built-in templates are unchanged. A gallery entry uses matching `name.webp`, `name.whitey`, `name-start.webp` and `name-start.whitey` files. Keep all four together when editing an example.

To regenerate every example with the installed project dependencies, run the following at the repository root.

```sh
npm run build
node website/capture/boards.cjs
```

The generator uses the SVGs in `capture/art.cjs`, renders them into pictures, and embeds those pictures by SHA-256 hash. It opens each layout in a fresh browser profile against the local build and captures Whitey's own board canvas. It reads no personal boards. Run the website checks again after regenerating. The gallery check downloads only the local sample files and compares their bytes. To keep screenshots, point `REVIEW_DIR` at a local review directory.

## How the page works

- `index.html` contains all the descriptions, platform links, previews and navigation. Without scripts, the full feature list and release links stay available.
- `main.js` selects feature groups, handles the mobile menu, opens screenshots and controls videos. The static setup guide and release links work without the GitHub API.
- The download buttons use public assets from the same stable tag. Each file needs the expected name, exact project URL, positive size and SHA-256. The release summary appears only when the version and all four downloads match. While v0.1.48 is still current the Linux card can show the verified v0.2.0-beta.1 separately.
- Exercise missing data, drafts, prereleases and mismatched downloads with `capture/check.cjs`. Confirm Android leads on phones. On x86-64 Linux check the hero, installer, copyable command and checksum. At 320 px ensure Whitey leaves the controls clear.
- `playground.js` manages a temporary drawing surface. Its edits live in the DOM and clear on reload. The sample travel collage is original website artwork. The pen demo does not open, save, or upload boards.
- The feature videos and gallery use the browser build of Whitey. Keep the feature descriptions in sync with `src/ui/manual.ts` and template names with `src/model/templates.ts`.
- Keep the Ko-fi links in HTML, the canonical and social URLs in the head, and the repository in the fallback links and release lookup in sync. Regenerate the social card after changing the hero.

## Capture the real editor

In a separate terminal, build the editor and start its preview.

```sh
npm ci
npm run build
npx vite preview --port 4173 --strictPort
```

Run the following from the repository root. Set `APP_URL` to use another editor origin.

```sh
node website/capture/templates.cjs
node website/capture/views.cjs
```

Run `npm run build` and `node website/capture/edge.cjs` to update the Edge stickers example. Confirm the checklist, paper, attached picture and pinned night scene are all visible in the real editor.

To record **Brushes**, run `npm run build` and `node website/capture/brushes.cjs` with FFmpeg on PATH or its executable path in `FFMPEG`. It takes about 5 minutes. The script opens the app in an isolated browser, picks each brush from the real picker and paints the four-frame storyboard in `capture/brushes-scene.cjs` with pen pressure. It checks that all 23 brushes of the scene were used and that every stroke is in its frame. The camera only crops the app, and the pointer is drawn in because screenshots leave it out. Set `STILL=1` for a quick look at the finished picture. Include `brushes.mp4`, `brushes.webm` and `brushes.jpg` together. The still is also the README picture.

To record **Point things out**, run `npm run build` and `node website/capture/point.cjs` with FFmpeg on PATH or its executable path in `FFMPEG`. The script opens the bundled mood board in an isolated browser, drives the actual presentation controls for 10 seconds at 30 fps and checks that the ink disappears and the original items stay unchanged. Include `point.mp4`, `point.webm` and `point-poster.jpg` together.

To regenerate the original recorded clips, install ffmpeg and run `npm i --no-save hersheytext` followed by `node website/capture/capture.cjs`. This uses public-domain Hershey stroke fonts for simulated pen input.

## Deploy on Vercel

The project uses `JoshuaSayo/whitey`, Root Directory `website`, Framework Preset **Other**, and an empty build command. The production branch is `main`. Vercel previews pull requests. `vercel.json` configures clean URLs, media caching, response headers and the site-specific ignore command. That command skips a build when `website/` did not change since the previous deployment. When Vercel does not know that deployment, only the last commit counts, so end a release with a commit that changes `website/`.

## Suggestion form

**Got an idea?** at `#ideas` posts to `api/suggest.mjs`, a Vercel function that emails the idea through [Resend](https://resend.com). It keeps no ideas or addresses, only the scrambled codes described under Spam. Visitors write on a sticky note, sketch on a small pad or do both. A sketch arrives as a PNG attachment of at most 300 KB. The bulb beside Whitey brightens as the idea grows, and a sent note leaves as a paper plane unless motion is reduced or paused. The bot check needs JavaScript, so without it visitors get a link to GitHub instead.

Set these in the Vercel project's environment variables, then redeploy.

| Name | Value |
| --- | --- |
| `RESEND_API_KEY` | A Resend key with sending access only |
| `SUGGESTIONS_TO` | The address that receives ideas |
| `TURNSTILE_SITE_KEY` | Site key of a [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) widget in Managed mode that lists this site's hostnames |
| `TURNSTILE_SECRET_KEY` | The same widget's secret key |
| `CLOUDFLARE_ACCOUNT_ID` | The Cloudflare account that runs the screening |
| `CLOUDFLARE_AI_TOKEN` | A Cloudflare token made from the Workers AI template |

This repository is public, so never write these values in the code, docs or an issue. The sender is `onboarding@resend.dev`, which can only email the address the Resend account was opened with. To send elsewhere, verify a domain in Resend and change `from`.

**Spam.** Turnstile checks that a person is sending the note. It loads only when someone starts one and stays hidden unless it needs a tap. Both of its keys must be set, or the check is off. A hidden field, an origin check and a two-link limit stop simple bots. The limits below stop a person who keeps sending.

- One note every 5 minutes and three in 24 hours per connection. A refused note doesn't count, but 10 tries in 24 hours do.
- The same words, or the same words with the same drawing, only once in 24 hours. Case, spaces and punctuation don't make a note new.
- 30 notes a day from everyone together. The day starts at midnight UTC.
- Text that is only keyboard mashing is refused. The function catches one or two repeated letters itself, and the screening judges the rest.

The limits live in [Vercel's Runtime Cache](https://vercel.com/docs/runtime-cache) for 24 hours as codes made with the Resend key, so they hold no readable address or idea. The cache is free on the Hobby plan within its monthly allowance and pauses beyond it instead of charging. It can drop entries early, and then each server instance counts by itself. People who share a connection share its limits, and someone who switches networks gets new ones, up to the 30 a day. Change the numbers at the top of `api/suggest.mjs`.

**Rude notes and drawings.** Gemma 4 on Cloudflare Workers AI looks at the words and the drawing before anything is emailed. It blocks nudity, insults, hate, threats, gore and advertising, and asks the visitor to change the note. It can be wrong both ways, most often about whether a doodle is mocking someone. If it can't answer, a note with a drawing is not sent, and words alone arrive with `[Not screened]` in the subject. The free plan covers 10,000 Neurons a day and then refuses until the next day. Without the account ID and token, nothing is screened.

Without the Resend key or address, or if Resend is down, visitors keep their text and see a link to GitHub. The function's log says what went wrong without the idea or any address.

`capture/suggest.cjs` checks the function and the form with stand-ins for Resend and Cloudflare, so it never sends email. It can't tell how well the screening judges. The local preview server doesn't run the function.

## Artwork

The opening scene, three-layer demo and closing landscape share SVG drawings in `index.html`. The outlines and overlapping color strokes stay fixed during movement. Keep illustrated scenery separate from product recordings, template screenshots and the sample imported photo. To change the art embedded in the downloadable boards, edit `capture/art.cjs` and regenerate the examples with `node website/capture/boards.cjs` after building the app. Check the generated `.whitey` files together with their `.webp` previews.

The sample uses original SVG and CSS illustrations, self-hosted Inter and Caveat, and [fuji.jpg](img/fuji.jpg) generated with the built-in image tool. The generation prompt was

> Create a single edge-to-edge photographic asset, 3:2 landscape travel snapshot for a Japanese travel scrapbook. Spring in Fujiyoshida, Japan. Close fresh pink cherry blossom branches across upper left and along lower foreground, a very clear dramatic snow-white snow cap on a big blue Mount Fuji at center-left, vermilion red traditional Chureito pagoda with dark graceful eaves rising along right third, town and foothills in distance, luminous pale cyan blue sky, bright daylight. Classic editorial travel photography, clean natural contrast, slightly nostalgic analog film colors. Beautiful and vibrant, legible iconic silhouettes even if shown as a small thumbnail. Image itself only, full bleed, absolutely no writing, no text, no people, no borders, no frame, no tape, no graphics, no white margin.

## Pen gestures

After `npm run build`, run `node website/capture/gestures.cjs` with FFmpeg on PATH or set `FFMPEG` to the executable. This captures the Pen tool on a disposable drawing, verifies the selection and erasure, and writes the poster and two silent videos. Check Draw > Pen gestures with the keyboard and at phone width.

## Boards and backlinks

Run `node website/capture/library.cjs` after the app build. It opens the Boards list with sample boards and folders, and checks four incoming references in Backlinks. Inspect both clips in the Organize section at desktop and phone widths.

## Device handoff

After `npm run build`, run `node website/capture/handoff.cjs`. It saves the sample mood board, reads that download through the incoming picker, compares both codes, captures `media/handoff.jpg` and checks the controls at phone widths. In the Save section, check the handoff, backup and export previews in sequence.

## Download and browser policy checks

The local preview reads the global response headers from `vercel.json`. Verify each file points directly to the expected GitHub release, with distinct Android hashes. If any metadata is unavailable, keep the static release links. For each release, move the previous note to `#stable-note` and refresh its fixture in `capture/check.cjs`. Try policy changes in report-only mode locally first. The suggestion tests simulate the challenge and delivery without sending real feedback.
