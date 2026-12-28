// Boards in tabs (v0.1.16): which boards are open, in her order, which one is on
// screen, and the ones she closed lately. Each board is its own file; this list is
// kept beside them as tabs.json. Pure, so it can be unit-tested.

/** Tab 1 from before tabs: the board in workspace.whitey. */
export const MAIN_BOARD = "main";
export const TABS_VERSION = 1;
/** "Recently closed" shows the tabs closed in the last 30 days, 20 at most. The Boards list keeps them all. */
export const RECENT_CLOSED_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_RECENT_CLOSED = 20;
/** Closed boards the list can hold, and how many of the newest keep their picture (tabs.json stays small). */
export const MAX_CLOSED = 500;
export const MAX_CLOSED_THUMBS = 60;
export const MAX_TABS = 30;
export const MAX_NAME = 60;
/** Name of her board from before tabs. */
export const FIRST_BOARD_NAME = "My board";

export interface TabInfo {
  id: string;
  name: string;
  /** A tiny JPEG preview (data: URL) from the last time she left this board. */
  thumb?: string;
  /** SHA-256 of the file this board was opened from by a double-click, so the next one comes back here. */
  from?: string;
}

export interface ClosedTab extends TabInfo {
  /** When she closed it (ms since epoch). */
  closedAt: number;
  /** She put it away: out of the Boards list, kept under Put away at the end of it. */
  away?: true;
}

export interface TabList {
  version: number;
  tabs: TabInfo[];
  /** Id of the board on screen; always one of `tabs`. */
  active: string;
  /** Newest first. */
  closed: ClosedTab[];
}

/** Board ids name files: "main" or 4 to 32 lowercase letters and digits. Same rule as valid_board_id in storage.rs. */
export function isBoardId(id: unknown): id is string {
  return typeof id === "string" && /^[a-z0-9]{4,32}$/.test(id);
}

/** A fresh, unique id for a new board ("b" + time + random, all lowercase). */
export function newBoardId(now = Date.now(), rand = Math.random): string {
  return `b${now.toString(36)}${Math.floor(rand() * 36 ** 4)
    .toString(36)
    .padStart(4, "0")}`;
}

/** The list a board from before tabs (or a first start) begins with: one tab, "My board". */
export function defaultTabs(): TabList {
  return { version: TABS_VERSION, tabs: [{ id: MAIN_BOARD, name: FIRST_BOARD_NAME }], active: MAIN_BOARD, closed: [] };
}

/** Trimmed, one line, at most MAX_NAME characters; empty stays empty. */
export function cleanName(name: unknown): string {
  if (typeof name !== "string") return "";
  return Array.from(name.replace(/\s+/g, " ").trim()).slice(0, MAX_NAME).join("");
}

/** A small preview picture from a file: only a complete base64 image address. */
export function cleanThumb(t: unknown, limit = 40_000): string | undefined {
  return typeof t === "string" && t.length < limit && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(t) ? t : undefined;
}

export function tabOf(raw: unknown): TabInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const { id, name, thumb, from } = raw as Record<string, unknown>;
  if (!isBoardId(id)) return null;
  const tab: TabInfo = { id, name: cleanName(name) || "Board" };
  const t = cleanThumb(thumb);
  if (t) tab.thumb = t;
  if (typeof from === "string" && /^[a-f0-9]{64}$/.test(from)) tab.from = from;
  return tab;
}

/**
 * A tab list read from disk (or written by hand): bad entries dropped, ids
 * unique, at least one tab, the active one among them, and closed boards that
 * are open again left out. Null when nothing usable is left.
 */
export function sanitizeTabs(raw: unknown): TabList | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const seen = new Set<string>();
  const tabs: TabInfo[] = [];
  for (const t of Array.isArray(r.tabs) ? r.tabs : []) {
    const tab = tabOf(t);
    if (!tab || seen.has(tab.id) || tabs.length >= MAX_TABS) continue;
    seen.add(tab.id);
    tabs.push(tab);
  }
  if (tabs.length === 0) return null;
  const closed: ClosedTab[] = [];
  for (const c of Array.isArray(r.closed) ? r.closed : []) {
    const tab = tabOf(c);
    const { closedAt, away } = (c ?? {}) as Record<string, unknown>;
    if (!tab || seen.has(tab.id) || typeof closedAt !== "number") continue;
    seen.add(tab.id);
    closed.push({ ...tab, closedAt, ...(away === true ? { away: true as const } : {}) });
  }
  closed.sort((a, b) => b.closedAt - a.closedAt);
  const active = typeof r.active === "string" && tabs.some((t) => t.id === r.active) ? r.active : tabs[0].id;
  return { version: TABS_VERSION, tabs, active, closed: trimClosed(closed) };
}

/** Newest first, within the limits. A board that no longer fits is found again from its file (addFound). */
function trimClosed(closed: ClosedTab[]): ClosedTab[] {
  return closed.slice(0, MAX_CLOSED).map((c, i) => {
    if (i < MAX_CLOSED_THUMBS || !c.thumb) return c;
    const { thumb: _thumb, ...rest } = c;
    return rest;
  });
}

/** What Recently closed and Ctrl+Shift+T offer. */
export function recentlyClosed(list: TabList, now = Date.now()): ClosedTab[] {
  return list.closed.filter((c) => !c.away && now - c.closedAt <= RECENT_CLOSED_MS).slice(0, MAX_RECENT_CLOSED);
}

/**
 * Board files that are in no list, such as tabs closed over 30 days ago in a
 * version before 0.2.10. Their names are gone, so they are named by date and wait under
 * Put away, where they are findable but don't fill her list.
 */
export function addFound(list: TabList, files: readonly { id: string; modified: number }[]): TabList {
  const known = new Set([...list.tabs, ...list.closed].map((t) => t.id));
  const found = files.filter((f) => isBoardId(f.id) && !known.has(f.id));
  if (!found.length) return list;
  const closed = found.map((f): ClosedTab => {
    const day = f.modified > 0 ? new Date(f.modified).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
    return { id: f.id, name: day ? `Board from ${day}` : "Older board", closedAt: f.modified, away: true };
  });
  return { ...list, closed: trimClosed([...list.closed, ...closed].sort((a, b) => b.closedAt - a.closedAt)) };
}

/** Put a closed board away, or back in the list. */
export function setAway(list: TabList, id: string, away: boolean): TabList {
  return {
    ...list,
    closed: list.closed.map((c) => {
      if (c.id !== id) return c;
      const { away: _away, ...rest } = c;
      return away ? { ...rest, away: true } : rest;
    }),
  };
}

export function parseTabs(json: string | null): TabList | null {
  if (json === null) return null;
  try {
    return sanitizeTabs(JSON.parse(json));
  } catch {
    return null;
  }
}

export function serializeTabs(list: TabList): string {
  return JSON.stringify(list);
}

/**
 * The tab list was lost or damaged: every board file found on disk becomes a tab
 * again ("main" first, then oldest to newest), so no board goes missing.
 */
export function recoverTabs(files: readonly { id: string; modified: number }[]): TabList {
  const ids = files.filter((f) => isBoardId(f.id));
  if (ids.length === 0) return defaultTabs();
  const sorted = [...ids].sort((a, b) => (a.id === MAIN_BOARD ? -1 : b.id === MAIN_BOARD ? 1 : a.modified - b.modified));
  const tabs = sorted.slice(0, MAX_TABS).map((f, i) => ({ id: f.id, name: f.id === MAIN_BOARD ? FIRST_BOARD_NAME : `Board ${i + 1}` }));
  return { version: TABS_VERSION, tabs, active: tabs[0].id, closed: [] };
}

/** "Board 2", "Board 3", …: the first name like `base` that no open tab has. */
export function uniqueName(list: TabList, base = "Board"): string {
  const names = new Set(list.tabs.map((t) => t.name.toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) if (!names.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}

export function tabById(list: TabList, id: string): TabInfo | undefined {
  return list.tabs.find((t) => t.id === id);
}

/** A new tab right after the one on screen, and it becomes the one on screen. */
export function addTab(list: TabList, tab: TabInfo): TabList {
  const at = list.tabs.findIndex((t) => t.id === list.active) + 1;
  const tabs = [...list.tabs];
  tabs.splice(at, 0, tab);
  return { ...list, tabs, active: tab.id, closed: list.closed.filter((c) => c.id !== tab.id) };
}

export function setActive(list: TabList, id: string): TabList {
  return tabById(list, id) ? { ...list, active: id } : list;
}

/**
 * Close a tab: it moves to Recently closed (the board file stays). Closing the
 * one on screen shows its right-hand neighbor (or the left one at the end), like a
 * browser. The last tab can't be closed here; the caller opens a new board first.
 */
export function closeTab(list: TabList, id: string, now = Date.now()): TabList {
  const i = list.tabs.findIndex((t) => t.id === id);
  if (i < 0 || list.tabs.length <= 1) return list;
  const tabs = list.tabs.filter((t) => t.id !== id);
  const active = list.active === id ? tabs[Math.min(i, tabs.length - 1)].id : list.active;
  const closed = trimClosed([{ ...list.tabs[i], closedAt: now }, ...list.closed.filter((c) => c.id !== id)]);
  return { ...list, tabs, active, closed };
}

/** Bring a closed tab back (the newest one when no id is given), right after the one on screen. */
export function reopenTab(list: TabList, id?: string): TabList {
  const c = id === undefined ? recentlyClosed(list)[0] : list.closed.find((x) => x.id === id);
  if (!c || list.tabs.length >= MAX_TABS) return list;
  const { closedAt: _closedAt, away: _away, ...tab } = c;
  return addTab({ ...list, closed: list.closed.filter((x) => x.id !== c.id) }, tab);
}

/** Rename a board, open or closed; an empty name keeps the old one. */
export function renameTab(list: TabList, id: string, name: string): TabList {
  const clean = cleanName(name);
  if (!clean) return list;
  const named = <T extends TabInfo>(t: T): T => (t.id === id ? { ...t, name: clean } : t);
  return { ...list, tabs: list.tabs.map(named), closed: list.closed.map(named) };
}

/** Move a tab to `to` (an index among the tabs, clamped). */
export function moveTab(list: TabList, id: string, to: number): TabList {
  const from = list.tabs.findIndex((t) => t.id === id);
  if (from < 0) return list;
  const tabs = [...list.tabs];
  const [tab] = tabs.splice(from, 1);
  tabs.splice(Math.max(0, Math.min(to, tabs.length)), 0, tab);
  return { ...list, tabs };
}

export function setThumb(list: TabList, id: string, thumb: string | undefined): TabList {
  const set = <T extends TabInfo>(t: T): T => (t.id === id ? { ...t, thumb } : t);
  return { ...list, tabs: list.tabs.map(set), closed: list.closed.map(set) };
}

/** The tab `step` places away from the one on screen, going round (Ctrl+Tab, Ctrl+Shift+Tab). */
export function neighborTab(list: TabList, step: number): string {
  const n = list.tabs.length;
  const i = list.tabs.findIndex((t) => t.id === list.active);
  return list.tabs[(((i + step) % n) + n) % n].id;
}

/** Which board a backup belongs to: the id after "~", or "main" for untagged (and older) backups. Same rule as backup_board in storage.rs. */
export function backupBoard(fileName: string): string {
  const m = fileName.match(/~([a-z0-9]{4,32})\.whitey$/);
  return m ? m[1] : MAIN_BOARD;
}
