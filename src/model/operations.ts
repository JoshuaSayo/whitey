import { redrawn } from "./sketch";
import { remapConnections } from "./connectors";
import { newId } from "./ids";
import { translateItem } from "./geometry";
import type { Item } from "./types";

/** Expand a set of ids so that selecting any group member selects the whole group. */
export function expandToGroups(items: readonly Item[], ids: Iterable<string>): Set<string> {
  const idSet = new Set(ids);
  const groups = new Set<string>();
  for (const it of items) if (idSet.has(it.id) && it.groupId) groups.add(it.groupId);
  if (groups.size === 0) return idSet;
  for (const it of items) if (it.groupId && groups.has(it.groupId)) idSet.add(it.id);
  return idSet;
}

export function groupItems(items: readonly Item[], ids: ReadonlySet<string>): readonly Item[] {
  if (ids.size < 2) return items;
  const gid = newId("g");
  return items.map((it) => (ids.has(it.id) ? { ...it, groupId: gid } : it));
}

/** True when every item shares the same group id, i.e. the items are one whole group. */
export function isOneGroup(items: readonly Item[]): boolean {
  if (items.length === 0) return false;
  const gid = items[0].groupId;
  return !!gid && items.every((it) => it.groupId === gid);
}

export function ungroupItems(items: readonly Item[], ids: ReadonlySet<string>): readonly Item[] {
  let changed = false;
  const out = items.map((it) => {
    if (ids.has(it.id) && it.groupId) {
      changed = true;
      const { groupId: _g, ...rest } = it;
      return rest as Item;
    }
    return it;
  });
  return changed ? out : items;
}

export function deleteItems(items: readonly Item[], ids: ReadonlySet<string>): readonly Item[] {
  if (ids.size === 0) return items;
  const out = items.filter((it) => !ids.has(it.id));
  return out.length === items.length ? items : out;
}

/** Move the selected items to the top of the stacking order, keeping their relative order. */
export function bringToFront(items: readonly Item[], ids: ReadonlySet<string>): readonly Item[] {
  if (ids.size === 0) return items;
  const rest = items.filter((it) => !ids.has(it.id));
  const sel = items.filter((it) => ids.has(it.id));
  return [...rest, ...sel];
}

export function sendToBack(items: readonly Item[], ids: ReadonlySet<string>): readonly Item[] {
  if (ids.size === 0) return items;
  const rest = items.filter((it) => !ids.has(it.id));
  const sel = items.filter((it) => ids.has(it.id));
  return [...sel, ...rest];
}

/** Duplicate the selection with an offset. Groups are duplicated as new groups. */
export function duplicateItems(
  items: readonly Item[],
  ids: ReadonlySet<string>,
  offset = 24,
): { items: readonly Item[]; newIds: string[] } {
  const originals = items.filter((it) => ids.has(it.id));
  const copies = copyItems(originals, offset, offset);
  return { items: [...items, ...copies], newIds: copies.map((c) => c.id) };
}

/** Copies moved by (dx, dy), with new ids and groups. Links between them stay among the copies. */
export function copyItems(originals: readonly Item[], dx: number, dy: number): Item[] {
  const groupMap = new Map<string, string>();
  const copies = originals.map((it) => {
    const moved = translateItem(it, dx, dy);
    const copy: Item = { ...redrawn(moved), id: newId(it.type[0]) };
    if (it.groupId) {
      if (!groupMap.has(it.groupId)) groupMap.set(it.groupId, newId("g"));
      copy.groupId = groupMap.get(it.groupId);
    }
    return copy;
  });
  return remapConnections(originals, copies);
}

export function replaceItems(items: readonly Item[], updated: ReadonlyMap<string, Item>): readonly Item[] {
  if (updated.size === 0) return items;
  return items.map((it) => updated.get(it.id) ?? it);
}
