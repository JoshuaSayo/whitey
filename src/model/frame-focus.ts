import { isBoardFrame } from "./board-frames";
import type { Item } from "./types";

function anchors(it: Item): (string | undefined)[] {
  const ids = [it.panelId];
  if (it.type === "note") ids.push(it.topic?.parent);
  if (it.type === "text") ids.push(it.letter?.join);
  if (it.type === "shape" && it.connector) ids.push(it.connector.from, it.connector.to);
  return ids;
}

/** These objects remain intact for the session. A group, mask, branch or
 * connected endpoint spanning two frames must not move from just one side. */
export function frameProtection(items: readonly Item[], id: string): Set<string> {
  const protectedIds = new Set<string>();
  const groups = new Map<string, string>();
  const links = new Map<string, string[]>();
  function link(a: string, b: string) {
    if (!links.has(a)) links.set(a, []);
    links.get(a)!.push(b);
  }
  for (const it of items) {
    if (it.frameId !== id) protectedIds.add(it.id);
    const adjacent = anchors(it);
    if (it.groupId) {
      adjacent.push(groups.get(it.groupId));
      groups.set(it.groupId, it.id);
    }
    for (const other of adjacent) {
      if (!other) continue;
      link(it.id, other);
      link(other, it.id);
    }
  }
  for (const key of protectedIds) {
    for (const other of links.get(key) ?? []) protectedIds.add(other);
  }
  return protectedIds;
}

/** Validate the whole proposed edit atomically, including relative order.
 * Newly drawn margin notes belong to the active frame even beyond its edge. */
export function focusedEdit(
  before: readonly Item[], next: readonly Item[], id: string, protectedIds: ReadonlySet<string>,
): readonly Item[] | null {
  const outside = before.filter(it => protectedIds.has(it.id));
  const foreignGroups = new Set(outside.map(it => it.groupId).filter(Boolean));
  let cursor = 0;
  let result: Item[] | undefined;
  for (const [index, it] of next.entries()) {
    if (protectedIds.has(it.id)) {
      if (it !== outside[cursor++]) return null;
      continue;
    }
    if (isBoardFrame(it) || (it.groupId && foreignGroups.has(it.groupId)) ||
        anchors(it).some(key => key && protectedIds.has(key))) return null;
    if (it.frameId !== id) {
      result ??= next.slice();
      result[index] = { ...it, frameId: id };
    }
  }
  if (cursor !== outside.length) return null;
  return result ?? next;
}
