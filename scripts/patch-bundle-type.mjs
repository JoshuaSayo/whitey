// Marks whitey.exe as an NSIS install before it is code-signed.
//
// `tauri bundle` writes the bundle type into the main binary (it replaces the
// marker __TAURI_BUNDLE_TYPE_VAR_UNK with ..._NSS so the updater knows how the
// app was installed). Doing that after signing would break the signature, so the
// signed release build does it here first, the same way Tauri does, and then runs
// `tauri bundle --no-binary-patching` so the signed file is left untouched.
// Usage: node scripts/patch-bundle-type.mjs src-tauri/target/release/whitey.exe
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/patch-bundle-type.mjs <path to whitey.exe>");
  process.exit(2);
}
const from = Buffer.from("__TAURI_BUNDLE_TYPE_VAR_UNK");
const to = Buffer.from("__TAURI_BUNDLE_TYPE_VAR_NSS");
const data = readFileSync(file);
const at = data.indexOf(from);
if (at < 0) {
  // (The ..._NSS text is always in the binary too, in Tauri's own lookup table,
  // so its presence says nothing about whether this file was patched.)
  console.error(`No bundle type marker in ${file}: already patched, or Tauri changed how it records the bundle type.`);
  process.exit(1);
}
to.copy(data, at);
writeFileSync(file, data);
console.log(`Marked ${file} as an NSIS install (offset ${at}).`);
