import { LATEST_FEED_URL, androidApkKind, androidApkName, androidApkUrl, isNewerVersion, parseVersion, type AndroidApkKind } from "../model/version";
import type { InstallOutcome, UpdateInfo } from "./platform";

/**
 * Updates for the Android app. Tauri's updater plugin is desktop-only, so the
 * Android app has a small native helper, `window.WhiteyAndroid` (UpdateBridge.kt in
 * src-tauri/gen/android), that fetches the release feed, downloads the signed APK
 * into the app's cache and opens Android's own installer. Because the APK has the
 * same package name and signing key as the installed app, Android offers it as an
 * update ("Do you want to update this app?") and keeps her board.
 *
 * Native calls never block: they start a job and return its id, and we poll it.
 */
export interface AndroidBridge {
  /** Start reading a text file from the releases page. Returns a job id. */
  fetchText(url: string): string;
  /** Start downloading an APK from the releases page into the app's cache. Returns a job id. */
  downloadApk(url: string, name: string): string;
  /** A job as JSON: {"state": "running" | "done" | "error", "got", "total", "text"?, "error"?}. */
  job(id: string): string;
  /**
   * Open Android's installer for a downloaded APK. Returns "installer", or
   * "permission" after opening the "Install unknown apps" switch for Whitey, or
   * "error: <reason>".
   */
  installApk(name: string): string;
  /** The CPU types this phone runs, best first, comma-separated (Build.SUPPORTED_ABIS). Since 0.1.11. */
  abis?(): string;
}

interface Job {
  state: "running" | "done" | "error";
  got: number;
  total: number;
  text?: string;
  error?: string;
}

const POLL_MS = 250;

export function androidBridge(): AndroidBridge | null {
  return (window as unknown as { WhiteyAndroid?: AndroidBridge }).WhiteyAndroid ?? null;
}

function waitFor(bridge: AndroidBridge, id: string, onProgress?: (got: number, total: number | null) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const tick = () => {
      let job: Job;
      try {
        job = JSON.parse(bridge.job(id)) as Job;
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
        return;
      }
      if (job.state === "done") {
        if (job.total > 0) onProgress?.(job.total, job.total);
        resolve(job.text ?? "");
      } else if (job.state === "error") {
        reject(new Error(job.error || "unknown error"));
      } else {
        onProgress?.(job.got, job.total > 0 ? job.total : null);
        setTimeout(tick, POLL_MS);
      }
    };
    tick();
  });
}

/** Friendlier words for the reasons a download can fail. */
function downloadError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (/HTTP 404/.test(msg)) return new Error("the Android download for this version isn't on the releases page yet");
  return new Error(`couldn't download it: ${msg}`);
}

/** The release's 64-bit or 32-bit APK, whichever this phone runs. */
export function apkKindFor(bridge: AndroidBridge): AndroidApkKind {
  try {
    const abis = typeof bridge.abis === "function" ? bridge.abis() : "";
    return androidApkKind(abis.split(",").map((a) => a.trim()));
  } catch {
    return "64bit";
  }
}

/** Read the release feed and offer the APK when it is newer than this app. */
export async function checkAndroidUpdate(bridge: AndroidBridge, currentVersion: string): Promise<UpdateInfo | null> {
  const text = await waitFor(bridge, bridge.fetchText(LATEST_FEED_URL));
  const feed = JSON.parse(text) as { version?: unknown; notes?: unknown; pub_date?: unknown };
  const version = String(feed.version ?? "").replace(/^v/, "");
  // Only plain versions go into the download address.
  if (!parseVersion(version) || !isNewerVersion(version, currentVersion)) return null;
  return {
    version,
    currentVersion,
    notes: typeof feed.notes === "string" ? feed.notes : "",
    date: typeof feed.pub_date === "string" ? feed.pub_date : undefined,
    async install(onProgress): Promise<InstallOutcome> {
      const kind = apkKindFor(bridge);
      const name = androidApkName(version, kind);
      try {
        await waitFor(bridge, bridge.downloadApk(androidApkUrl(version, kind), name), onProgress);
      } catch (e) {
        throw downloadError(e);
      }
      const r = bridge.installApk(name);
      if (r === "installer") return "installer-open";
      if (r === "permission") return "needs-permission";
      throw new Error(r.replace(/^error:\s*/, "") || "Android's installer did not open");
    },
  };
}
