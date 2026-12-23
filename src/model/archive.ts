// One backup file with every board (Menu > Boards & backups). The file is a ZIP that
// storage packs and unpacks; this is its table of contents, and the plan for putting
// the boards back beside the ones already here. Pure, so it can be unit-tested.

import { APP_VERSION } from "./document";
import { boardLabels, collectionName, type BoardLabel, type Labels } from "./library";
import {
  MAIN_BOARD,
  MAX_CLOSED,
  MAX_TABS,
  cleanName,
  isBoardId,
  newBoardId,
  tabOf,
  uniqueName,
  type ClosedTab,
  type TabInfo,
  type TabList,
} from "./tabs";
import type { Item, WhiteyDocument } from "./types";

export const ARCHIVE_FORMAT = "whitey-backup";
export const ARCHIVE_VERSION = 1;
export const ARCHIVE_EXT = "whiteybackup";

export interface ArchivedBoard extends TabInfo, BoardLabel {
  /** Its tab was closed. */
  closed?: true;
  /** It was put away. */
  away?: true;
}

export interface ArchiveManifest {
  format: typeof ARCHIVE_FORMAT;
  version: number;
  created: string;
  app: string;
  /** The board that was on screen. */
  active: string;
  boards: ArchivedBoard[];
}

export const archiveName = (now = new Date()) => {
  const two = (n: number) => String(n).padStart(2, "0");
  return `Whitey backup ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.${ARCHIVE_EXT}`;
};
export const isArchiveName = (name: string) => name.toLowerCase().endsWith("." + ARCHIVE_EXT);

/** Open tabs in her order, then closed boards. `ids` are the boards that have a file. */
export function archiveManifest(tabs: TabList, labels: unknown, ids: ReadonlySet<string>, now = new Date()): ArchiveManifest {
  const kept = boardLabels(tabs, labels);
  const entry = ({ id, name, thumb }: TabInfo): ArchivedBoard => ({ id, name, ...(thumb ? { thumb } : {}), ...kept[id] });
  return {
    format: ARCHIVE_FORMAT,
    version: ARCHIVE_VERSION,
    created: now.toISOString(),
    app: APP_VERSION,
    active: tabs.active,
    boards: [
      ...tabs.tabs.map(entry),
      ...tabs.closed.map((t) => ({ ...entry(t), closed: true as const, ...(t.away ? { away: true as const } : {}) })),
    ].filter((b) => ids.has(b.id)),
  };
}

export function parseArchiveManifest(json: string): ArchiveManifest {
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    /* handled below */
  }
  if (raw?.format !== ARCHIVE_FORMAT || !Array.isArray(raw.boards)) throw Error("This is not a Whitey backup, or the file is damaged.");
  if (!(raw.version <= ARCHIVE_VERSION)) throw Error("This backup was made by a newer Whitey. Update Whitey here first.");
  const seen = new Set<string>();
  const boards: ArchivedBoard[] = [];
  for (const b of raw.boards) {
    const tab = tabOf(b);
    if (!tab || seen.has(tab.id)) continue;
    seen.add(tab.id);
    const collection = collectionName(b.collection);
    boards.push({
      ...tab,
      ...(b.closed === true ? { closed: true as const, ...(b.away === true ? { away: true as const } : {}) } : {}),
      ...(b.star === true ? { star: true as const } : {}),
      ...(collection ? { collection } : {}),
    });
  }
  return {
    format: ARCHIVE_FORMAT,
    version: raw.version,
    created: typeof raw.created === "string" ? raw.created : "",
    app: typeof raw.app === "string" ? raw.app : "",
    active: isBoardId(raw.active) ? raw.active : "",
    boards,
  };
}

/** What makes two boards the same drawing. Links to other boards count by place only, since a restored board can get a new id. */
export function boardContent(doc: WhiteyDocument): string {
  const items = doc.items.map((it) => (it.jump?.board ? { ...it, jump: { ...it.jump, board: "*" } } : it));
  return JSON.stringify([items, doc.look ?? null, doc.spots ?? []]);
}

/** Boards that still fit in tabs and the list of closed boards. */
export function restoreRoom(tabs: TabList, replaceBlank: boolean): number {
  return MAX_TABS - tabs.tabs.length + (replaceBlank ? 1 : 0) + MAX_CLOSED - tabs.closed.length;
}

export interface RestorePlan {
  tabs: TabList;
  labels: Labels;
  /** Each chosen board's id in the backup and the one it gets here. */
  ids: Map<string, string>;
  /** How many came back closed. */
  closed: number;
}

/**
 * Every chosen board becomes a new board: nothing here is replaced, and an id that is
 * in use here gets a new one. `replaceBlank` drops the single empty board a fresh
 * install starts with, so she gets her tabs back the way they were.
 */
export function planRestore(
  now: TabList,
  labels: unknown,
  backup: ArchiveManifest,
  chosen: ReadonlySet<string>,
  taken: ReadonlySet<string>,
  replaceBlank: boolean,
  time = Date.now(),
): RestorePlan {
  const boards = backup.boards.filter((b) => chosen.has(b.id));
  const used = new Set([...taken, ...now.tabs.map((t) => t.id), ...now.closed.map((t) => t.id)]);
  const blank = replaceBlank && now.tabs.length === 1 && boards.some((b) => !b.closed);
  if (!boards.length) throw Error("Choose at least one board.");
  if (boards.length > restoreRoom(now, blank)) throw Error(`There is room for ${restoreRoom(now, blank)} more boards. Choose fewer, or close some tabs first.`);

  const ids = new Map<string, string>();
  for (const { id } of boards) {
    let next = id;
    while (used.has(next)) next = newBoardId(time);
    used.add(next);
    ids.set(id, next);
  }
  const tabs: TabList = { ...now, tabs: blank ? [] : [...now.tabs], closed: [...now.closed] };
  const open = [...boards.filter((b) => !b.closed), ...boards.filter((b) => b.closed)];
  const wanted = boards.filter((b) => !b.closed).length;
  // Open boards that no longer fit in tabs come back closed, and the other way round.
  const toTabs = Math.min(Math.max(wanted, boards.length - (MAX_CLOSED - tabs.closed.length)), MAX_TABS - tabs.tabs.length);
  const closed: ClosedTab[] = [];
  const marks: Record<string, BoardLabel> = {};
  open.forEach((b, i) => {
    const id = ids.get(b.id)!;
    const tab: TabInfo = { id, name: uniqueName(tabs, cleanName(b.name) || "Board"), ...(b.thumb ? { thumb: b.thumb } : {}) };
    if (i < toTabs) tabs.tabs.push(tab);
    else closed.push({ ...tab, name: b.name, closedAt: time, ...(b.away ? { away: true } : {}) });
    if (b.star || b.collection) marks[id] = { ...(b.star ? { star: true } : {}), ...(b.collection ? { collection: b.collection } : {}) };
  });
  tabs.closed = [...closed, ...tabs.closed];
  if (blank) {
    const was = ids.get(backup.active);
    tabs.active = tabs.tabs.some((t) => t.id === was) ? was! : tabs.tabs[0].id;
  }
  return { tabs, labels: { ...boardLabels(now, labels), ...marks }, ids, closed: closed.length };
}

/**
 * Links between boards follow the boards to their new ids. `ids` maps backup ids to
 * the matching boards here. Only "main" is not unique to one device, so a link to it
 * is dropped when that board didn't come along; it must never open a different one.
 */
export function relinkItems(items: readonly Item[], ids: ReadonlyMap<string, string>, here: ReadonlySet<string>): Item[] {
  return items.map((it) => {
    const board = it.jump?.board;
    if (!board) return it;
    const next = ids.get(board) ?? (board !== MAIN_BOARD && here.has(board) ? board : undefined);
    if (next) return next === board ? it : { ...it, jump: { ...it.jump!, board: next } };
    const { jump: _gone, ...rest } = it;
    return rest as Item;
  });
}
