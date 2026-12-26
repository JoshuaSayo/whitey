// Parts cut out of an item, in board units (D135). No imports but types: geometry.ts uses this.

import type { BBox, Cut, Item } from "./types";

export function cutBox(cut: Cut): BBox {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const loop of cut) for (let i = 0; i < loop.length; i += 2) {
    b.minX = Math.min(b.minX, loop[i]); b.maxX = Math.max(b.maxX, loop[i]);
    b.minY = Math.min(b.minY, loop[i + 1]); b.maxY = Math.max(b.maxY, loop[i + 1]);
  }
  return b;
}

export function inLoops(cut: Cut, x: number, y: number): boolean {
  let inside = false;
  for (const l of cut) for (let i = 0, j = l.length - 2; i < l.length; j = i, i += 2) {
    if (l[i + 1] > y !== l[j + 1] > y && x < ((l[j] - l[i]) * (y - l[i + 1])) / (l[j + 1] - l[i + 1]) + l[i]) inside = !inside;
  }
  return inside;
}

/** The item after a move, turn or resize of `before`: its cuts, and the area of a smudge, go along. */
export function carryCuts<T extends Item>(before: Item, after: T, x: (x: number, y: number) => number, y: (x: number, y: number) => number): T {
  const area = before.type === "image" ? before.smudge : undefined;
  if (after === before || (!before.cut && !area)) return after;
  const move = (cut: Cut): Cut => cut.map((l) => l.map((v, i) => (i % 2 ? y(l[i - 1], v) : x(v, l[i + 1]))));
  return { ...after, ...(before.cut ? { cut: before.cut.map(move) } : {}), ...(area ? { smudge: move(area) } : {}) };
}

/** Is this point in a part that was cut out, or beside what a smudge covers? */
export function cutAway(it: Item, x: number, y: number): boolean {
  return !!it.cut?.some((c) => inLoops(c, x, y)) || (it.type === "image" && !!it.smudge && !inLoops(it.smudge, x, y));
}

/** The cuts of an item from a file. A cut that can't be read is left out. */
export function cleanCuts(raw: unknown): readonly Cut[] | undefined {
  if (!Array.isArray(raw)) return;
  const cuts = raw.slice(0, 1000).map(cleanCut).filter((c) => !!c);
  return cuts.length ? cuts : undefined;
}
export function cleanCut(raw: unknown): Cut | undefined {
  const ok = Array.isArray(raw) && raw.length > 0 && raw.every((l) => Array.isArray(l) && l.length >= 6 && l.length % 2 === 0 && l.every(Number.isFinite));
  return ok ? (raw as Cut) : undefined;
}
