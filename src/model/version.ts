/**
 * Version numbers like "0.1.9" (what Whitey's releases use). Pure helpers for the
 * Android update check, which compares versions itself because Tauri's updater
 * plugin only runs on the desktop.
 */

const PLAIN = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** "0.1.9" or "v0.1.9" as [0, 1, 9]; null for anything else (pre-releases included). */
export function parseVersion(v: string): [number, number, number] | null {
  const m = PLAIN.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Is `candidate` a later version than `current`? False when either can't be read. */
export function isNewerVersion(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

export const RELEASES_URL = "https://github.com/JoshuaSayo/whitey/releases";
/** The release feed the desktop updater reads too: version, release notes, Windows download. */
export const LATEST_FEED_URL = `${RELEASES_URL}/latest/download/latest.json`;

/**
 * Each release carries two signed APKs (scripts/android-build.sh, DECISIONS D24):
 * the main one for 64-bit ARM phones, nearly all phones, and a smaller one for
 * older phones that only run 32-bit ARM apps.
 */
export type AndroidApkKind = "64bit" | "32bit";

/**
 * Which APK fits a phone, from Android's list of the CPU types it runs
 * (Build.SUPPORTED_ABIS, best first). Phones with a 64-bit chip but a 32-bit
 * Android list only the 32-bit types, so they get the 32-bit APK too. Anything
 * unknown gets the main APK, the same one older Whitey versions download.
 */
export function androidApkKind(abis: readonly string[]): AndroidApkKind {
  if (abis.includes("arm64-v8a")) return "64bit";
  if (abis.includes("armeabi-v7a")) return "32bit";
  return "64bit";
}

/** The file name the release workflow gives that APK. */
export function androidApkName(version: string, kind: AndroidApkKind = "64bit"): string {
  return kind === "32bit" ? `Whitey_${version}_android-32bit.apk` : `Whitey_${version}_android.apk`;
}

export function androidApkUrl(version: string, kind: AndroidApkKind = "64bit"): string {
  return `${RELEASES_URL}/download/v${version}/${androidApkName(version, kind)}`;
}
