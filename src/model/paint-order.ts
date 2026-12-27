// The order to paint a board in where see-through paint can't be multiplied (Android, and Night paper). Pure.

import { builtinBrush } from "./brushes";
import { bboxIntersects } from "./geometry";
import { inkedBBox } from "./hand-drawn";
import { isHidden, type Item } from "./types";

/** Highlighter, watercolor and the like: what is under it shows through. */
const showsThrough = (it: Item): boolean => it.type === "stroke" && (!!it.highlight || !!builtinBrush(it.brush)?.multiply);

/** How far down a mark looks for writing, so that a board full of marks stays quick. */
const REACH = 300;

const orders = new WeakMap<readonly Item[], readonly Item[]>();

/**
 * See-through paint goes under the writing it covers, so thin lines and text stay as dark as they
 * were. It never goes under anything else it touches. Pass the whole board, not only what is on
 * the screen: otherwise the order would change while she pans.
 */
export function writingOnTop(items: readonly Item[]): readonly Item[] {
  let order = orders.get(items);
  if (!order) orders.set(items, (order = items.some(showsThrough) ? sorted(items) : items));
  return order;
}

function sorted(items: readonly Item[]): readonly Item[] {
  const out: Item[] = [];
  for (const it of items) {
    let to = out.length;
    if (it.type === "stroke" && showsThrough(it) && !isHidden(it)) {
      const box = inkedBBox(it);
      for (let i = out.length - 1; i >= Math.max(0, out.length - REACH); i--) {
        const under = out[i];
        if (isHidden(under) || !bboxIntersects(inkedBBox(under), box)) continue;
        const writing = under.type === "text" || (under.type === "stroke" && !showsThrough(under) && under.width <= it.width / 2 && (under.opacity ?? 1) === 1);
        if (!writing) break;
        to = i;
      }
    }
    out.splice(to, 0, it);
  }
  return out;
}
