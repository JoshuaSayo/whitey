// Prints `body<<EOF ... EOF` (GitHub Actions output syntax) with the CHANGELOG.md
// section for the version, and fails if the tag does not match package.json.
// Usage: node scripts/release-notes.mjs v0.2.0
import { readFileSync } from "node:fs";

const tag = process.argv[2] ?? "";
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const version = tag.replace(/^v/, "");
if (tag && tag !== "main" && version !== pkg.version) {
  console.error(`Tag ${tag} does not match package.json version ${pkg.version}`);
  process.exit(1);
}
const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
const re = new RegExp(`^## \\[?v?${pkg.version.replace(/\./g, "\\.")}\\]?(?=\\s|$)[^\\n]*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, "m");
const m = changelog.match(re);
const body = (m ? m[1] : "").trim() || `Whitey ${pkg.version}`;
const delim = `EOF_${Date.now()}`;
process.stdout.write(`body<<${delim}\n${body}\n${delim}\n`);
