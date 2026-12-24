import type { Item, ShapeItem, TableItem } from "./types";

// The saved side of hand-drawn shapes: which ones are, and their random number.
// Kept apart from the drawing (hand-drawn.ts), so reading a board needs no packages.

const MAX_SEED = 2 ** 31 - 1;

/** A new look for one shape. */
export function newSketch(): number {
  return 1 + Math.floor(Math.random() * (MAX_SEED - 1));
}

export function cleanSketch(raw: unknown): number | undefined {
  return Number.isSafeInteger(raw) && (raw as number) > 0 && (raw as number) <= MAX_SEED ? (raw as number) : undefined;
}

/** The bundled font for labels on hand-drawn shapes. */
export const HAND_FONT = "caveat";

/** Does this item show words in the handwritten font? */
export function handLabel(it: Item): boolean {
  return (it.type === "shape" && !!it.sketch && !!(it.label || it.connector?.label)) || (it.type === "table" && !!it.sketch);
}

/** Tables, and every shape except frames and comic panels, whose edges cut other artwork. */
export function canSketch(it?: Item): it is ShapeItem | TableItem {
  return it?.type === "table" || (it?.type === "shape" && !it.frame && !it.panel);
}

/** A copy of a hand-drawn shape is drawn again, so two copies never match exactly. */
export function redrawn<T extends Item>(it: T): T {
  return (it.type === "shape" || it.type === "table") && it.sketch ? { ...it, sketch: newSketch() } : it;
}

/** Hand-drawn (with a fresh wobble) or clean. The same object when nothing changes. */
export function withSketch<T extends ShapeItem | TableItem>(it: T, on: boolean): T {
  if (on) return { ...it, sketch: newSketch() };
  if (!it.sketch) return it;
  const { sketch: _sketch, ...clean } = it;
  return clean as T;
}
