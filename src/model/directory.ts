// The Boards list (D115): every board she has, open or closed, in her folders. A
// board is in one folder at most (its label's `collection`). Folders without boards
// are remembered by name. Pure, so it can be unit-tested.

import { normalizeForFind } from "./find";
import { collectionName, type Labels } from "./library";
import type { TabInfo, TabList } from "./tabs";

export const MAX_FOLDERS = 100;

export interface BoardRow extends TabInfo {
  open: boolean;
  away: boolean;
  star: boolean;
  folder: string;
}

export interface Directory {
  starred: BoardRow[];
  folders: { name: string; rows: BoardRow[] }[];
  /** Boards in no folder. */
  loose: BoardRow[];
  away: BoardRow[];
}

const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
/** "Chapter 2" comes before "Chapter 10". */
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

/** Folder names from settings: clean, no doubles. */
export function cleanFolders(raw: unknown): string[] {
  const out: string[] = [];
  for (const v of Array.isArray(raw) ? raw : []) {
    const name = collectionName(v);
    if (name && out.length < MAX_FOLDERS && !out.some((f) => same(f, name))) out.push(name);
  }
  return out;
}

/** Every folder: the ones with boards and the empty ones, by name. */
export function folderNames(labels: Labels, folders: readonly string[]): string[] {
  const used = Object.values(labels).flatMap((l) => (l.collection ? [l.collection] : []));
  return [...new Set([...used, ...folders])].map((name) => ({ name })).sort(byName).map((f) => f.name);
}

/** The folder she means by a typed name: an existing one whatever its capitals, or a new one. */
export function matchFolder(labels: Labels, folders: readonly string[], typed: string): string {
  const name = collectionName(typed);
  return name && (folderNames(labels, folders).find((f) => same(f, name)) ?? name);
}

/** The whole list, or what matches `query` by board or folder name. */
export function directory(tabs: TabList, labels: Labels, folders: readonly string[], query = ""): Directory {
  const q = normalizeForFind(query.trim());
  const rows: BoardRow[] = [
    ...tabs.tabs.map((t) => ({ ...t, open: true, away: false })),
    ...tabs.closed.map(({ closedAt: _closedAt, away, ...t }) => ({ ...t, open: false, away: !!away })),
  ]
    .map((t) => {
      const label = Object.hasOwn(labels, t.id) ? labels[t.id] : {};
      return { ...t, star: !!label.star, folder: label.collection ?? "" };
    })
    .filter((t) => !q || normalizeForFind(`${t.name} ${t.folder}`).includes(q))
    .sort(byName);
  const here = rows.filter((r) => !r.away);
  return {
    starred: here.filter((r) => r.star),
    folders: folderNames(labels, folders)
      .map((name) => ({ name, rows: here.filter((r) => r.folder === name) }))
      .filter((f) => !q || f.rows.length || normalizeForFind(f.name).includes(q)),
    loose: here.filter((r) => !r.folder),
    away: rows.filter((r) => r.away),
  };
}

/** Star a board or put it in a folder ("" = in none). */
export function setLabel(labels: Labels, id: string, change: { star?: boolean; folder?: string }): Labels {
  const { [id]: was = {}, ...rest } = labels;
  const star = change.star ?? !!was.star;
  const collection = change.folder === undefined ? (was.collection ?? "") : collectionName(change.folder);
  if (!star && !collection) return rest;
  return { ...rest, [id]: { ...(star ? { star: true as const } : {}), ...(collection ? { collection } : {}) } };
}

/** Rename a folder everywhere, or take it away with "" (its boards stay, in no folder). */
export function changeFolder(labels: Labels, folders: readonly string[], from: string, to: string): { labels: Labels; folders: string[] } {
  let next = labels;
  for (const [id, l] of Object.entries(labels)) if (l.collection === from) next = setLabel(next, id, { folder: to });
  return { labels: next, folders: cleanFolders(folders.map((f) => (f === from ? to : f))) };
}
