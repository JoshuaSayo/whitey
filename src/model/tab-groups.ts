// Tab groups (D124): open tabs whose boards share a folder sit together under one
// label, like a browser's tab groups. There is no second kind of group: the folder in
// Boards is the group. Pure, so it can be unit-tested.

import { moveTab, type TabInfo, type TabList } from "./tabs";

/** The folder a board is in; "" for none. */
export type FolderOf = (id: string) => string;

/** Tabs of a folder go side by side, where its first tab is. The same list when nothing has to move. */
export function gatherTabs(list: TabList, folderOf: FolderOf): TabList {
  const tabs: TabInfo[] = [];
  const done = new Set<string>();
  for (const t of list.tabs) {
    const folder = folderOf(t.id);
    if (!folder) tabs.push(t);
    else if (!done.has(folder)) {
      done.add(folder);
      tabs.push(...list.tabs.filter((x) => folderOf(x.id) === folder));
    }
  }
  return tabs.every((t, i) => t === list.tabs[i]) ? list : { ...list, tabs };
}

/** Put the tabs in this order. Ids that are not open are skipped, and tabs left out go last. */
export function orderTabs(list: TabList, ids: readonly string[]): TabList {
  const at = new Map(ids.map((id, i) => [id, i]));
  const place = (t: TabInfo) => at.get(t.id) ?? ids.length;
  return { ...list, tabs: [...list.tabs].sort((a, b) => place(a) - place(b)) };
}

/** Move a tab one place with the keyboard: within its group, or past a whole group when it is in none. */
export function stepTab(list: TabList, id: string, dir: 1 | -1, folderOf: FolderOf): TabList {
  const from = list.tabs.findIndex((t) => t.id === id);
  const next = list.tabs[from + dir];
  if (from < 0 || !next) return list;
  const own = folderOf(id);
  const beside = folderOf(next.id);
  if (own) return beside === own ? moveTab(list, id, from + dir) : list;
  let to = from + dir;
  while (beside && list.tabs[to + dir] && folderOf(list.tabs[to + dir].id) === beside) to += dir;
  return moveTab(list, id, to);
}

export interface GroupColor {
  /** Behind the group's name. */
  soft: string;
  /** The line along its tabs. */
  line: string;
}

const COLORS: readonly GroupColor[] = [
  { soft: "#ddd4fb", line: "#7a68d6" },
  { soft: "#ffd5c0", line: "#d9763f" },
  { soft: "#c6ebd5", line: "#3b9a5e" },
  { soft: "#c8e1fb", line: "#3d82c9" },
  { soft: "#ffeb95", line: "#b98a10" },
  { soft: "#fbd3dd", line: "#cf5577" },
];

/** A color for each folder. It stays the same between starts, and folders shown together differ while there are colors left. */
export function groupColors(folders: readonly string[]): Map<string, GroupColor> {
  const out = new Map<string, GroupColor>();
  const used = new Set<number>();
  for (const name of [...new Set(folders)].sort()) {
    let h = 0;
    for (const c of name) h = (h * 31 + c.codePointAt(0)!) >>> 0;
    let i = h % COLORS.length;
    if (used.size < COLORS.length) while (used.has(i)) i = (i + 1) % COLORS.length;
    used.add(i);
    out.set(name, COLORS[i]);
  }
  return out;
}
