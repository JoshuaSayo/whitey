// Turns SHA256SUMS.txt into a "Check your download" section for the GitHub
// release page (checksums, VirusTotal links, how to verify), or merges that
// section into the existing release notes. The update pop-up reads latest.json,
// not the release page, so her pop-up never shows this.
// Usage: node scripts/release-checksums.mjs SHA256SUMS.txt owner/repo > section.md
//        node scripts/release-checksums.mjs --merge body.md section.md > new-body.md
import { readFileSync } from "node:fs";

export const MARKER = "<!-- checksums -->";

export function section(sums, repo) {
  const rows = sums
    .split("\n")
    .map((l) => l.trim().match(/^([0-9a-f]{64})\s+\*?(.+)$/i))
    .filter(Boolean)
    .map(([, hash, name]) => `| \`${name}\` | \`${hash}\` | [scan](https://www.virustotal.com/gui/file/${hash}) |`);
  return [
    MARKER,
    "### Check your download",
    "",
    "| File | SHA-256 | VirusTotal |",
    "| --- | --- | --- |",
    ...rows,
    "",
    ...(/\.exe$/im.test(sums) ? ["On Windows, run `Get-FileHash <file>` in PowerShell and compare the SHA-256."] : []),
    ...(/\.flatpak$/im.test(sums) ? [
      "On Linux, run `sha256sum <file>` and compare the SHA-256.",
      `[Install or update the Flatpak](https://github.com/${repo}/blob/main/docs/LINUX.md).`,
    ] : []),
    `Verify each download with \`gh attestation verify <file> --repo ${repo}\`.`,
  ].join("\n");
}

export function merge(body, sect) {
  const at = body.indexOf(MARKER);
  const kept = (at >= 0 ? body.slice(0, at) : body).trimEnd();
  return `${kept}\n\n${sect.trim()}\n`;
}

const args = process.argv.slice(2);
if (args[0] === "--merge") {
  process.stdout.write(merge(readFileSync(args[1], "utf8"), readFileSync(args[2], "utf8")));
} else if (args.length === 2) {
  process.stdout.write(`${section(readFileSync(args[0], "utf8"), args[1])}\n`);
} else if (args.length) {
  console.error("Usage: release-checksums.mjs SHA256SUMS.txt owner/repo | --merge body.md section.md");
  process.exit(2);
}
