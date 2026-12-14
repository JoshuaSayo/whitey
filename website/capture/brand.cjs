// Vercel caches /img and /media for a week. Give each revision a new URL in the static HTML.
const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");

function assetUrl(name) {
  const bytes = readFileSync(path.join(__dirname, "../img", name));
  // Git may check out SVG text with CRLF on Windows.
  const data = name.endsWith(".svg") ? bytes.toString().replace(/\r\n/g, "\n") : bytes;
  return "/img/" + name + "?v=" + createHash("sha256").update(data).digest("hex").slice(0, 12);
}

const logo = assetUrl("icon.svg");
const preview = assetUrl("og.png");
// Practice swaps poses and finishes at runtime. Stamp the whole set together
// so switching styles can never mix guides from two revisions.
const guides = createHash("sha256");
for (const pose of ["open", "peace", "standing", "running"]) {
  for (const finish of ["gesture", "forms", "ink", "clay"]) {
    const name = "pose-" + pose + "-" + finish + ".webp";
    guides.update(readFileSync(path.join(__dirname, "../media", name)));
  }
}
const practice = "?v=" + guides.digest("hex").slice(0, 12);
module.exports = { logo, preview, practice };

if (require.main === module) {
  const file = path.join(__dirname, "../index.html");
  const html = readFileSync(file, "utf8");
  const updated = html
    .replace(/\/img\/icon\.svg(?:\?v=[\da-f]+)?"/g, logo + '"')
    .replace(/\/img\/og\.png(?:\?v=[\da-f]+)?"/g, preview + '"')
    .replace(/\/media\/pose-open-gesture\.webp(?:\?v=[\da-f]+)?"/g, '/media/pose-open-gesture.webp' + practice + '"');
  if (updated !== html) writeFileSync(file, updated);
}
