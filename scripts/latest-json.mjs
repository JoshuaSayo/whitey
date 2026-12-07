// Writes the updater feed (latest.json) for a release whose installer was
// code-signed after Tauri built it, so tauri-action's own feed can't be used.
// Same shape as tauri-action's: both Windows keys point at the NSIS installer.
// Usage: node scripts/latest-json.mjs <version> <installer.exe> <notes.md> <out.json>
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

const [version, installer, notesFile, out] = process.argv.slice(2);
if (!out) {
  console.error("Usage: node scripts/latest-json.mjs <version> <installer.exe> <notes.md> <out.json>");
  process.exit(2);
}
const repo = process.env.GITHUB_REPOSITORY || "JoshuaSayo/whitey";
const signature = readFileSync(`${installer}.sig`, "utf8").trim();
const entry = {
  signature,
  url: `https://github.com/${repo}/releases/download/v${version}/${encodeURIComponent(basename(installer))}`,
};
const feed = {
  version,
  notes: readFileSync(notesFile, "utf8").trim(),
  pub_date: new Date().toISOString(),
  platforms: { "windows-x86_64": entry, "windows-x86_64-nsis": entry },
};
writeFileSync(out, `${JSON.stringify(feed, null, 2)}\n`);
console.log(`Wrote ${out} for ${version}: ${entry.url}`);
