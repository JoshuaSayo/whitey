// Packs in My Stuff: a folder or ZIP of pictures she adds herself. Subfolders become
// groups. A pack's pictures are ordinary My Stuff entries that have a `group`. Pure: no DOM.

import type { StuffEntry } from "./archive-extras";
import type { AssetMime } from "./assets";
import { collectionName } from "./library";

export const MAX_PACK = 1000;
/** Longest side of a pack's largest picture on the board. The others keep their size next to it. */
export const PACK_SIDE = 480;

const TYPES: Record<string, AssetMime | "image/bmp" | "image/svg+xml"> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml",
};
export const pictureType = (path: string) => {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return Object.hasOwn(TYPES, ext) ? TYPES[ext] : undefined;
};

/** "left_arm-02.png" → "left arm 02" */
export function pictureName(path: string): string {
  const file = path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]*$/, "");
  return Array.from(file.replace(/[-_\s]+/g, " ").trim()).slice(0, 64).join("") || "Picture";
}

export interface PackPlan<T> {
  name: string;
  groups: { name: string; files: T[] }[];
  /** Files that aren't pictures Whitey can show. */
  others: number;
}

const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Sort a folder's files into groups. Paths are only read for their names, never used to open anything. */
export function planPack<T extends { path: string }>(files: readonly T[], fallback: string): PackPlan<T> {
  let others = 0;
  const found: { file: T; dirs: string[] }[] = [];
  for (const file of files) {
    const parts = file.path.replaceAll("\\", "/").split("/").filter((p) => p && p !== "." && p !== "..");
    // Folders themselves, and what computers add to them.
    if (/[\\/]$/.test(file.path) || parts.some((p) => p.startsWith(".") || p === "__MACOSX") || /^(thumbs\.db|desktop\.ini)$/i.test(parts.at(-1) ?? "")) continue;
    if (!pictureType(file.path)) others++;
    else found.push({ file, dirs: parts.slice(0, -1) });
  }
  // A folder around everything is the pack itself, not a group.
  let around = 0;
  while (found.length && found.every((f) => f.dirs.length > around && f.dirs[around] === found[0].dirs[around])) around++;
  const groups = new Map<string, T[]>();
  for (const { file, dirs } of found) {
    const name = Array.from(dirs.slice(around).join(" / ")).slice(0, 80).join("");
    groups.set(name, [...(groups.get(name) ?? []), file]);
  }
  return {
    name: collectionName(around ? found[0].dirs[0] : fallback) || "My pack",
    groups: [...groups].map(([name, files]) => ({ name, files: files.sort((a, b) => natural.compare(a.path, b.path)) })).sort((a, b) => natural.compare(a.name, b.name)),
    others,
  };
}

/** Sizes on the board. One scale for all, so an arm still fits its body. */
export function packSizes(pictures: readonly { w: number; h: number }[]): { w: number; h: number }[] {
  const k = Math.min(1, PACK_SIDE / Math.max(1, ...pictures.map((p) => Math.max(p.w, p.h))));
  return pictures.map(({ w, h }) => {
    // Something tiny beside a big background stays large enough to grab.
    const s = Math.max(k, Math.min(1, 24 / Math.max(w, h)));
    return { w: w * s, h: h * s };
  });
}

export interface Pack {
  name: string;
  entries: StuffEntry[];
  groups: string[];
  hidden: boolean;
}

/** The packs among her saved things, in order of their names. */
export function packsIn(list: readonly StuffEntry[]): Pack[] {
  const packs = new Map<string, StuffEntry[]>();
  for (const e of list) if (e.group !== undefined) packs.set(e.folder, [...(packs.get(e.folder) ?? []), e]);
  return [...packs].sort(([a], [b]) => natural.compare(a, b)).map(([name, entries]) => ({
    name,
    entries: entries.sort((a, b) => natural.compare(a.group!, b.group!) || natural.compare(a.name, b.name)),
    groups: [...new Set(entries.map((e) => e.group!))],
    hidden: entries.some((e) => e.hidden),
  }));
}
