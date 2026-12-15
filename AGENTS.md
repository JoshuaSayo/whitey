# Whitey: notes for coding agents

Whitey is a Tauri 2 desktop whiteboard (Rust shell in `src-tauri/`, TypeScript canvas UI in `src/`). Read `docs/ARCHITECTURE.md` first.

## Rules
- The repository is the source of truth for code and executable configuration.
- Keep layers separate: `src/model` is pure (no DOM) and unit-tested; OS access only through `src/platform/*`; storage and window code in `src-tauri/src`.
- Items are immutable. Never mutate an item or the items array in place; create new objects (render caches and undo depend on it).
- Any change to the saved format bumps `DOC_VERSION` and adds a migration in `src/model/document.ts` with a test.
- Never commit signing keys or tokens. The updater public key in `tauri.conf.json` is fine to commit.
- Before reporting work done: `npm run typecheck && npm test && npm run e2e` and `cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test`. Report real results, and say what could not be tested (pen hardware, Windows window behavior, updates).
- Update `docs/` (DECISIONS, KNOWN_ISSUES, TESTING results, CHANGELOG) when behavior or decisions change.

- Update the website with every release. Keep the whiteboard first. Compare the release notes with the live examples, refresh affected copy, images and demos, and update `#release-note` in `website/index.html` even for fixes. Follow `website/README.md` for browser checks and run `node website/capture/release.cjs` before tagging.

## Second brain (on Josh's PC)
- The Obsidian vault is `Documents\Claude\Projects\whitey\brain` (start at `brain/Home.md`); the Graphify graph is in `Documents\Claude\Projects\whitey\graphify-out`. Both stay on that PC and are git-ignored.
- Ask the graph before grepping: `graphify query "..."`, `graphify explain "Editor"`, `graphify affected "eraseAt"` (run from the project folder).
- After meaningful changes: `graphify update .` then `graphify export obsidian --dir brain/graph`, and update the vault notes (decisions, implementation notes, known issues, test results, releases).
