// Run before tagging and again on the tag. No API, secrets or build needed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = name => fs.readFileSync(path.resolve(__dirname, "../..", name), "utf8");
const html = read("website/index.html");
const { version } = JSON.parse(read("package.json"));
const entry = html.match(/<p id="release-note" data-version="([^"]+)" hidden>([\s\S]*?)<\/p>/);
assert.ok(entry, "Add a release note to the website download section.");
assert.equal(entry[1], version, "Review the website and refresh the note for this app version.");
assert.ok(entry[2].includes("v" + version), "Show the same version to readers.");
assert.ok(entry[2].split(/<[^>]+>/g).reduce((size, text) => size + text.trim().length, 0) > 30, "Describe the change in plain language.");
assert.ok(read("CHANGELOG.md").split(/\r?\n/).includes("## " + version), "Add matching release notes.");
for (const [, id] of entry[2].matchAll(/href="#([^"]+)"/g)) {
  assert.ok(html.includes('id="' + id + '"'), "Missing release note target " + id);
}
console.log("Website and changelog checked for Whitey v" + version);
