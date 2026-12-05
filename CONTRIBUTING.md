# Contributing to Whitey 💜

Hi, and thank you for being here! Whitey is a small, friendly project, and every kind of help is welcome: a bug report, an idea, a typo fix, a translation, or code.

## 🌱 Ways to help

- **Tell us about a bug:** [open a bug report](https://github.com/JoshuaSayo/whitey/issues/new?template=bug_report.yml). A screenshot or a short recording helps a lot.
- **Share an idea:** [suggest a feature](https://github.com/JoshuaSayo/whitey/issues/new?template=idea.yml). Say what you'd love it to do and when you'd use it.
- **Improve the docs or the website:** the site lives in [`website/`](website/) and is plain HTML/CSS/JS.
- **Write code:** pick an issue, or open one first for anything big so we can agree on the shape before you spend your evening on it.

## 🛠️ Getting set up

You need Node.js LTS and Rust stable. On Windows also the Visual Studio Build Tools "Desktop development with C++" workload; on Linux the WebKitGTK packages listed in [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

```bash
npm ci
npm run dev        # the editor in your browser at http://localhost:1420
npm run app:dev    # the real desktop app with hot reload
```

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first: it explains how the pieces fit. Android notes are in [docs/ANDROID.md](docs/ANDROID.md).

## 🧭 A few house rules

- **Keep layers apart.** `src/model` is pure (no DOM) and unit-tested; OS access goes only through `src/platform/*`; storage and window code lives in `src-tauri/src`.
- **Items are immutable.** Never change an item or the items array in place; make new objects. Render caches and undo depend on it.
- **Saved format changes** bump `DOC_VERSION` and add a migration with a test in `src/model/document.ts`, so nobody's board breaks.
- **Feel like Canva.** Whitey's first user thinks in Canva terms, so labeled buttons beat icon-only ones, and familiar beats clever.
- **Never commit secrets** (signing keys, tokens).

## ✅ Before you open a pull request

```bash
npm run typecheck && npm test && npm run e2e
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

Then:

- Add a line to [CHANGELOG.md](CHANGELOG.md) for anything people will notice. These lines show up in Whitey's "what's new" pop-up, so write them plainly and warmly, for someone who isn't a developer.
- Update [docs/](docs/) when behavior or decisions change.
- Say what you couldn't test (pen hardware, Windows window behavior, updates).

## 💬 Be kind

Be patient and generous with each other, especially with first-time contributors and people writing in a second language. Harassment or unkindness isn't welcome here.

Thank you for helping ideas find a nice place to land. ✨
