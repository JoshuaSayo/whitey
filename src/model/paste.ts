// Pure helpers for copy and paste of board items. No DOM.

import { markdownTex } from "./equation";
import { redrawn } from "./sketch";
import { portableItem } from "./portable";
import { isBoardFrame } from "./board-frames";
import { bindPanel, isPanel, resolvePanels } from "./masks";
import { sanitizeItem } from "./document";
import { followTargets, remapConnections } from "./connectors";
import { itemBBox, translateItem } from "./geometry";
import { newId } from "./ids";
import { tableToText } from "./table";
import { isHidden, type BBox, type Item } from "./types";

/** Clipboard type for items copied inside Whitey (WebView2 keeps custom types for same-app paste). */
export const CLIP_MIME = "application/x-whitey";
const CLIP_FORMAT = "whitey-clip";

/** Retain only links and ownership inside this clip, including for older My Stuff entries. */
export function clipContents(items: readonly Item[]): Item[] {
  const frames = new Map(items.filter(isBoardFrame).map(i => [i.id, !isHidden(i)]));
  const panels = new Set(items.filter(isPanel).map(i => i.id));
  const clean = items.map((original) => {
    let it = portableItem(original);
    if (it.jump && (it.jump.kind !== "frame" || !frames.get(it.jump.id))) {
      const { jump: _jump, ...rest } = it;
      it = rest;
    }
    if (it.frameId && !frames.has(it.frameId)) {
      const { frameId: _frame, ...rest } = it;
      it = rest;
    }
    if (it.type === "text" && it.letter?.cue) {
      const { cue: _cue, ...letter } = it.letter;
      it = { ...it, letter };
    }
    return it.panelId && !panels.has(it.panelId) ? bindPanel(it) : it;
  });
  // Resolve connector ends, topic parents and balloon tails against this subset alone.
  return [...followTargets(clean)];
}

export function serializeClip(items: readonly Item[]): string {
  return JSON.stringify({ format: CLIP_FORMAT, items: clipContents(items) });
}

/** Items from a Whitey clipboard payload, validated like a board file. Null when it is not one. */
export function parseClip(json: string, options?: { strict: boolean }): Item[] | null {
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || raw.format !== CLIP_FORMAT || !Array.isArray(raw.items)) return null;
  const out: Item[] = [];
  const seen = new Set<string>();
  for (const r of raw.items) {
    const it = sanitizeItem(r);
    // Pasting can salvage readable items. Cleanup must account for every reference.
    if (!it && options?.strict) return null;
    if (!it) continue;
    if (seen.has(it.id)) return null;
    seen.add(it.id);
    out.push(it);
  }
  return out.length ? clipContents(out) : null;
}

/** Copies with fresh ids; items that shared a group share a new group. */
export function withNewIds(items: readonly Item[]): Item[] {
  const groups = new Map<string, string>();
  const copies = clipContents(items).map((it) => {
    const copy: Item = { ...redrawn(it), id: newId(it.type[0]) };
    if (it.groupId) {
      if (!groups.has(it.groupId)) groups.set(it.groupId, newId("g"));
      copy.groupId = groups.get(it.groupId);
    } else delete copy.groupId;
    return copy;
  });
  return [...resolvePanels(remapConnections(items, copies))];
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

/** The plain text inside items (notes and text layers, equations as LaTeX between $$, tables with a tab between cells, and link cards' addresses), for pasting into other apps. */
export function plainTextOf(items: readonly Item[]): string {
  return items
    .map((it) => (it.type === "text" && it.tex ? markdownTex(it.text) : it.type === "note" || it.type === "text" ? it.text.trim() : it.type === "link" ? it.url : it.type === "table" ? tableToText(it) : ""))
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
