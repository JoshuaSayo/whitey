// Emit the Windows updater feed only for the exact files in the draft.
// Verify the updater's minisign signature, including its signed version.
// Usage: node scripts/windows-update.mjs release.json notes.md dl [--verify]
import assert from "node:assert/strict";
import { createHash, verify } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [metadata, notes, dir, mode] = process.argv.slice(2);
const read = file => readFileSync(join(dir, file));
const release = JSON.parse(readFileSync(metadata, "utf8"));
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(release.isDraft, true);
assert.equal(release.tagName, "v" + version);
const exe = `Whitey_${version}_x64-setup.exe`;
const files = ["x64-setup.exe", "x64-setup.exe.sig", "android.apk", "android-32bit.apk", "x86_64.flatpak"]
  .map(suffix => `Whitey_${version}_${suffix}`).concat("SHA256SUMS.txt");
if (mode === "--verify") {
  files.push("latest.json");
  assert.equal(release.assets.length, files.length);
}
for (const file of files) {
  const asset = release.assets.find(a => a.name === file);
  assert.equal(asset?.state, "uploaded", file);
  assert.equal(asset.digest, "sha256:" + createHash("sha256").update(read(file)).digest("hex"), file);
}
const url = release.assets.find(a => a.name === exe).apiUrl;
assert.match(url, /^https:\/\/api\.github\.com\/repos\/JoshuaSayo\/whitey\/releases\/assets\/[0-9]+$/);
const signature = read(exe + ".sig").toString().trim();
const unarmor = value => Buffer.from(value, "base64").toString().trim().split(/\r?\n/);
const key = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).plugins.updater.pubkey;
const pub = Buffer.from(unarmor(key)[1], "base64");
const [, block, comment, proof] = unarmor(signature);
const sig = Buffer.from(block, "base64");
assert.equal(pub.length, 42);
assert.equal(sig.length, 74);
assert.equal(sig.subarray(0, 2).toString(), "ED");
assert.deepEqual(sig.subarray(2, 10), pub.subarray(2, 10));
const publicKey = { key: { kty: "OKP", crv: "Ed25519", x: pub.subarray(10).toString("base64url") }, format: "jwk" };
const data = createHash("blake2b512").update(read(exe)).digest();
assert.ok(verify(null, data, publicKey, sig.subarray(10)), "Unexpected installer signature");
assert.ok(comment.startsWith("trusted comment: "));
const trusted = comment.slice("trusted comment: ".length);
assert.ok(verify(null, Buffer.concat([sig.subarray(10), Buffer.from(trusted)]), publicKey, Buffer.from(proof, "base64")),
  "Invalid trusted comment");
assert.deepEqual(trusted.split("\t").filter(s => s.startsWith("version:")), ["version:" + version]);
if (mode !== "--verify") {
  const target = { signature, url };
  const feed = {
    version, notes: readFileSync(notes, "utf8").trim(), pub_date: new Date().toISOString(),
    platforms: { "windows-x86_64": target, "windows-x86_64-nsis": target },
  };
  writeFileSync(join(dir, "latest.json"), JSON.stringify(feed, null, 2) + "\n");
}
console.log("Verified", version, files.length, "draft files, Windows signature and signed version.");
