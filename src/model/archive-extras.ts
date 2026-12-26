// What a full backup carries besides the boards: My Stuff, the scripts written next to
// boards, and her preferences. It is one extra entry in the backup file, so a Whitey
// from before v0.2.7 still opens the boards and simply doesn't see it. Pure.

import { isAssetName } from "./assets";
import { cleanMyBrushes } from "./brushes";
import { isFontFile, sanitizeFontLibrary } from "./fonts";
import { parseClip } from "./paste";
import { isBoardId } from "./tabs";

export interface StuffEntry {
  id: string;
  name: string;
  folder: string;
  favorite: boolean;
  clip: string;
  thumb?: string;
  /** Only a pack's pictures have one (src/model/packs.ts): the subfolder it came from, or "". `folder` is the pack. */
  group?: string;
  /** Its pack is hidden. */
  hidden?: true;
}
export interface Script {
  source: string;
  actors: { name: string; font: string; color: string }[];
}
export interface ArchiveExtras {
  stuff: StuffEntry[];
  /** By the board's id in the backup. */
  scripts: Record<string, Script>;
  settings: Record<string, unknown>;
}

/** Settings about this device or this moment, which mean nothing on another one. */
const STAYS_HERE = ["recent", "boardLabels", "boardFolders", "boardsPanel", "alwaysOnTop", "tourDone", "fingerDraws", "tool", "lastBackup", "askBackup"];

const FILE = /\b[0-9a-f]{16,64}\.[a-z0-9]{2,5}\b/g;

/** Pictures and fonts named anywhere inside. Saved items are JSON inside JSON, so look at the plain text. */
export const filesIn = (json: string): string[] => [...new Set(json.match(FILE) ?? [])].filter((n) => isAssetName(n) || isFontFile(n));

/** The entry's text. `files` repeats every file name plainly, which is where the packer looks. */
export function packExtras(x: ArchiveExtras): string {
  const settings = Object.fromEntries(Object.entries(x.settings).filter(([k, v]) => v !== undefined && !STAYS_HERE.includes(k)));
  const body = { stuff: x.stuff, scripts: x.scripts, settings };
  return JSON.stringify({ version: 1, ...body, files: filesIn(JSON.stringify(body)) });
}

const plain = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Read it back, leaving out anything damaged. Null when there is nothing in it. */
export function parseExtras(json: string | null): ArchiveExtras | null {
  let raw: any;
  try {
    raw = JSON.parse(json ?? "");
  } catch {
    return null;
  }
  if (!plain(raw)) return null;
  const stuff: StuffEntry[] = [];
  for (const e of Array.isArray(raw.stuff) ? raw.stuff : []) {
    if (!plain(e) || typeof e.id !== "string" || !e.id || typeof e.clip !== "string" || !parseClip(e.clip)) continue;
    stuff.push({
      id: e.id, name: text(e.name, 200), folder: text(e.folder, 200), favorite: e.favorite === true, clip: e.clip,
      ...(typeof e.thumb === "string" && e.thumb.startsWith("data:image/") ? { thumb: e.thumb } : {}),
      ...(typeof e.group === "string" ? { group: text(e.group, 200), ...(e.hidden === true ? { hidden: true as const } : {}) } : {}),
    });
  }
  const scripts: Record<string, Script> = {};
  for (const [id, s] of Object.entries(plain(raw.scripts) ? raw.scripts : {})) {
    if (!isBoardId(id) || typeof s?.source !== "string") continue;
    const actors = (Array.isArray(s.actors) ? s.actors : []).filter(plain).map((a: any) => ({ name: text(a.name, 200), font: text(a.font, 200), color: text(a.color, 20) }));
    scripts[id] = { source: s.source, actors };
  }
  const settings = plain(raw.settings) ? Object.fromEntries(Object.entries(raw.settings).filter(([k]) => !STAYS_HERE.includes(k))) : {};
  return { stuff, scripts, settings };
}

/**
 * Settings after a restore: hers from the backup, except what belongs to this device.
 * Fonts and brushes already added here are kept too. Each part is checked again
 * when Whitey reads its settings.
 */
export function mergeSettings<T extends object>(here: T, backup: Record<string, unknown>): T {
  const now = here as Record<string, any>;
  const kept = Object.fromEntries(Object.entries(now).filter(([k]) => STAYS_HERE.includes(k)));
  const both = [...sanitizeFontLibrary(backup.fonts), ...sanitizeFontLibrary(now.fonts)];
  // Handwriting edited since then is already here in its newer version.
  const fonts = sanitizeFontLibrary(both.filter((f) => !both.some((o) => o.was?.includes(f.file))));
  const brushes = cleanMyBrushes([...cleanMyBrushes(backup.brushes), ...cleanMyBrushes(now.brushes)]);
  return { ...backup, ...kept, autoUpdate: backup.autoUpdate !== false, ...(fonts.length ? { fonts } : {}), ...(brushes.length ? { brushes } : {}) } as T;
}

// ----- the reminder -----------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
export const REMIND_AFTER = 14 * DAY;
export const REMIND_AGAIN = 7 * DAY;

/** Is it time to suggest a backup? Only when a board changed since the last one. */
export function backupDue(now: number, last: number, askFrom: number | undefined, newestChange: number): boolean {
  return now >= Math.max(last + REMIND_AFTER, askFrom ?? 0) && newestChange > last;
}
