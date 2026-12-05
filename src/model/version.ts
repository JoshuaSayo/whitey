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

/** The signed APK attached to every release by .github/workflows/release.yml. */
export function androidApkName(version: string): string {
  return `Whitey_${version}_android.apk`;
}

export function androidApkUrl(version: string): string {
  return `${RELEASES_URL}/download/v${version}/${androidApkName(version)}`;
}
