// Print plain release notes for both the updater and the GitHub draft.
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
const sections = changelog.replaceAll("\r\n", "\n").split(/^## /m);
const notes = sections.find((section) => section.startsWith(pkg.version + "\n"));
const body = notes?.slice(pkg.version.length).trim();
if (!body) throw new Error("Missing changelog entry for " + pkg.version);
process.stdout.write(body + "\n");
