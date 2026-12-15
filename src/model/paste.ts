// Pure helpers for copy and paste of board items. No DOM.

import { portableItem } from "./portable";
import { sanitizeItem } from "./document";
import { remapConnections } from "./connectors";
import { itemBBox, translateItem } from "./geometry";
import { newId } from "./ids";
import type { BBox, Item } from "./types";

/** Clipboard type for items copied inside Whitey (WebView2 keeps custom types for same-app paste). */
export const CLIP_MIME = "application/x-whitey";
const CLIP_FORMAT = "whitey-clip";

export function serializeClip(items: readonly Item[]): string {
  return JSON.stringify({ format: CLIP_FORMAT, items:items.map(portableItem) });
}

/** Items from a Whitey clipboard payload, validated like a board file. Null when it is not one. */
export function parseClip(json: string): Item[] | null {
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || raw.format !== CLIP_FORMAT || !Array.isArray(raw.items)) return null;
  const out: Item[] = [];
  for (const r of raw.items) {
    const it = sanitizeItem(r);
    if (it) out.push(portableItem(it));
  }
  return out.length ? out : null;
}

/** Copies with fresh ids; items that shared a group share a new group. */
export function withNewIds(items: readonly Item[]): Item[] {
  const groups = new Map<string, string>();
  const copies = items.map((it) => {
    const copy: Item = { ...it, id: newId(it.type[0]) };
    if (it.groupId) {
      if (!groups.has(it.groupId)) groups.set(it.groupId, newId("g"));
      copy.groupId = groups.get(it.groupId);
    } else delete copy.groupId;
    return copy;
  });
  return remapConnections(items, copies);
}

export function translateAll(items: readonly Item[], dx: number, dy: number): Item[] {
  return items.map((it) => translateItem(it, dx, dy));
}

/**
 * How far to shift pasted items so none lands exactly on top of an identical-looking
 * item already on the board (pasting twice would otherwise hide the second copy).
 * Steps diagonally by `step` world units, like a design tool's paste offset.
 */
export function pasteOffset(pasted: readonly Item[], existing: readonly Item[], step: number, tolerance = step / 8): number {
  const corners = new Map<string, BBox[]>();
  for (const it of existing) {
    const list = corners.get(it.type) ?? [];
    list.push(itemBBox(it));
    corners.set(it.type, list);
  }
  const boxes = pasted.map((it) => ({ type: it.type, b: itemBBox(it) }));
  for (let n = 0; n < 50; n++) {
    const d = n * step;
    const clash = boxes.some(({ type, b }) =>
      (corners.get(type) ?? []).some(
        (e) =>
          Math.abs(e.minX - (b.minX + d)) <= tolerance &&
          Math.abs(e.minY - (b.minY + d)) <= tolerance &&
          Math.abs(e.maxX - e.minX - (b.maxX - b.minX)) <= tolerance * 4,
      ),
    );
    if (!clash) return d;
  }
  return 50 * step;
}

/** The plain text inside items (notes and text layers, and link cards' addresses), for pasting into other apps. */
export function plainTextOf(items: readonly Item[]): string {
  return items
    .map((it) => (it.type === "note" || it.type === "text" ? it.text.trim() : it.type === "link" ? it.url : ""))
    .filter(Boolean)
    .join("\n\n");
}

/** Clean up pasted text: Windows line endings, trailing spaces, and an upper size limit. */
export function cleanPastedText(text: string, max = 20000): string {
  let t = text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
  t = t
    .split("\n")
    .map((l) => l.trimEnd())
    .join("\n")
    .replace(/^\n+|\n+$/g, "");
  return t.length > max ? t.slice(0, max) : t;
}
