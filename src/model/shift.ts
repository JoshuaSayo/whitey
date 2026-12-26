// Shift colors: turn, soften or lighten every color of the selection together. Pure: no DOM.

import { normalizeHex, shiftColors } from "./palettes";
import type { ImageItem, Item, LinkItem, PoseItem } from "./types";

export interface ColorShift {
  /** Degrees around the color wheel. */
  hue: number;
  /** -1 (gray) to 1 (as vivid as it gets). */
  soft: number;
  /** -1 (black) to 1 (white). */
  light: number;
}

/** Pictures, link cards and pose guides have no color of their own to shift. */
function canShift(it: Item): it is Exclude<Item, ImageItem | LinkItem | PoseItem> {
  return it.type !== "image" && it.type !== "link" && it.type !== "pose";
}

/** The items with the colors of `ids` shifted. The same list when nothing changes. */
export function shiftItems(items: readonly Item[], ids: ReadonlySet<string>, { hue, soft, light }: ColorShift): readonly Item[] {
  if (!hue && !soft && !light) return items;
  const shift = (color: string) => (normalizeHex(color) ? shiftColors([color], soft, light, hue)[0] : color);
  const one = (it: Item): Item => {
    if (!canShift(it)) return it;
    const color = shift(it.color);
    if (it.type === "shape" && it.paint) return { ...it, color, paint: shift(it.paint) };
    if (it.type === "text" && it.letter) {
      const { paper, edge, shadow } = it.letter;
      return { ...it, color, letter: { ...it.letter, paper: shift(paper), edge: shift(edge), shadow: shift(shadow) } };
    }
    if (it.type === "text" && it.marks) {
      return { ...it, color, marks: it.marks.map((m) => ({ ...m, ...(m.color ? { color: shift(m.color) } : {}), ...(m.back ? { back: shift(m.back) } : {}) })) };
    }
    if (it.type === "table") {
      return { ...it, color, cells: it.cells.map((row) => row.map((c) => (c.fill ? { ...c, fill: shift(c.fill) } : c))) };
    }
    return { ...it, color };
  };
  return items.map((it) => (ids.has(it.id) ? one(it) : it));
}
