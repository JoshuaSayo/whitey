// "Recent boards": board files she opened or saved a copy of, newest first, like
// Photoshop's File > Open Recent. Kept in settings.json. Eight entries fit in the
// menu without scrolling on a laptop screen and cover a week of switching between
// a few stories; older ones drop off the end.

import { cleanThumb } from "./tabs";

export const RECENT_LIMIT = 8;

export interface RecentFile {
  /** Where the file is: a full path on Windows, a content:// address on Android. */
  path: string;
  /** File name to show, e.g. "Chapter 3 plan.whitey". */
  name: string;
  /** When she last opened or saved it (ms since epoch). */
  at: number;
  action: "opened" | "saved";
  /** A tiny JPEG preview (data: URL), when one could be made. */
  thumb?: string;
}

/** Windows paths are not case-sensitive; Android addresses are compared as they are. */
function samePath(a: string, b: string): boolean {
  return /^[a-z]:[\\/]/i.test(a) ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/** `entry` moved to the top (replacing an older entry for the same file), capped at `limit`. */
export function addRecent(list: readonly RecentFile[], entry: RecentFile, limit = RECENT_LIMIT): RecentFile[] {
  return [entry, ...list.filter((r) => !samePath(r.path, entry.path))].slice(0, limit);
}

export function removeRecent(list: readonly RecentFile[], path: string): RecentFile[] {
  return list.filter((r) => !samePath(r.path, path));
}

/** Settings files from older versions or edited by hand: keep only well-formed entries. */
export function sanitizeRecent(raw: unknown): RecentFile[] {
  if (!Array.isArray(raw)) return [];
  const out: RecentFile[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const { path, name, at, action, thumb } = r as Record<string, unknown>;
    if (typeof path !== "string" || !path || typeof name !== "string" || typeof at !== "number") continue;
    const entry: RecentFile = { path, name, at, action: action === "saved" ? "saved" : "opened" };
    const picture = cleanThumb(thumb);
    if (picture) entry.thumb = picture;
    out.push(entry);
  }
  return out.slice(0, RECENT_LIMIT);
}

/** The folder part of a path, for the second line of a menu row ("" for Android addresses). */
export function folderOf(path: string): string {
  if (/^content:/i.test(path)) return "";
  const i = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return i > 0 ? path.slice(0, i) : "";
}

/** "just now", "5 min ago", "3 hours ago", "yesterday", "4 days ago", or a date. */
export function timeAgo(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? "1 hour ago" : `${h} hours ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
