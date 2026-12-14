# Whitey website

Static landing page for Whitey: plain HTML, CSS and a little JavaScript. No build step.

## Preview locally

```bash
python3 -m http.server -d website 8080   # then open http://localhost:8080
```

## Deploy on Vercel

1. In Vercel, **Add New > Project** and import `JoshuaSayo/whitey`.
2. Set **Root Directory** to `website`. Framework preset: **Other**. Leave the build command empty.
3. Deploy. Every push to `main` redeploys; pull requests get preview links.

`vercel.json` adds clean URLs, caching for fonts/media and a few security headers, and only redeploys when something in `website/` changed. App CI ignores changes that only touch `website/`.

## Things to change

- **Ko-fi link**: `KOFI_URL` at the top of `main.js` (and the two `data-kofi` links in `index.html`, used when JavaScript is off).
- **Domain**: the site lives at https://whitey-app.vercel.app (Vercel project `whitey`; `whitey-kappa.vercel.app` also works). The `canonical`, `og:url` and `og:image` URLs in `index.html` use that address; update them if the site moves to a custom domain.

## Re-recording the screenshots and clips

Everything in `media/` is recorded from the real editor (browser build):

```bash
npm ci && npx vite build && npx vite preview --port 4173 --strictPort &
npm i --no-save hersheytext            # public-domain Hershey stroke fonts for the handwriting
node website/capture/capture.cjs       # needs ffmpeg; writes website/media/*
python3 -m http.server -d website 8080 &
node website/capture/og.cjs            # social preview image -> website/img/og.png
```

The template cards in "What will you make?" (`media/use-*.jpg`) come from a separate script, with the preview server still running:

```bash
node website/capture/templates.cjs     # opens each template, saves full screenshots to a temp folder
python3 website/capture/templates.py   # crops them to media/use-*.jpg (needs Pillow)
```

Copy the new `use-*.jpg` files to `.github/assets/` too, for the README.
