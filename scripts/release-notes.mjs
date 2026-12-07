// Prints `body<<EOF ... EOF` (GitHub Actions output syntax) with the CHANGELOG.md
// section for the version, and fails if the tag does not match package.json.
// With --files <dir>, also writes <dir>/notes.md (the section: what her update
// pop-up shows) and <dir>/release-page.md (the section plus the code signing
// policy line for the GitHub release page).
// Usage: node scripts/release-notes.mjs v0.2.0 [--files dir]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const tag = process.argv[2] ?? "";
const filesAt = process.argv.indexOf("--files");
const dir = filesAt > 0 ? process.argv[filesAt + 1] : null;
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const version = tag.replace(/^v/, "");
if (tag && tag !== "main" && version !== pkg.version) {
  console.error(`Tag ${tag} does not match package.json version ${pkg.version}`);
  process.exit(1);
}
const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
const re = new RegExp(`^## \\[?v?${pkg.version.replace(/\./g, "\\.")}\\]?[^\\n]*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, "m");
const m = changelog.match(re);
const body = (m ? m[1] : "").trim() || `Whitey ${pkg.version}`;
if (dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "notes.md"), `${body}\n`);
  writeFileSync(
    join(dir, "release-page.md"),
    `${body}\n\n---\n\n**Windows:** download \`Whitey_${pkg.version}_x64-setup.exe\`. **Android:** \`Whitey_${pkg.version}_android.apk\` (64-bit phones) or \`Whitey_${pkg.version}_android-32bit.apk\` (older phones).\n\n` +
      `[Code signing policy](https://whitey-app.vercel.app/code-signing) · [Privacy policy](https://whitey-app.vercel.app/privacy)\n`,
  );
}
const delim = `EOF_${Date.now()}`;
process.stdout.write(`body<<${delim}\n${body}\n${delim}\n`);
