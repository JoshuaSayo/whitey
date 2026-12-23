import { HAND_FONT } from "../model/hand-drawn";
import { labelLayout } from "../model/shape-label";
import type { ShapeItem } from "../model/types";
import { textFamily } from "./renderer";

let cache = new WeakMap<ShapeItem, ReturnType<typeof labelLayout>>();
/** Forget measured labels, e.g. once the handwritten font has loaded. */
export function resetShapeLabels() {
  cache = new WeakMap();
}

/** Labels on hand-drawn shapes are handwritten too. Caveat is a small face, so it gets more points. */
export function labelFont(s: ShapeItem, size: number): string {
  return s.sketch ? "700 " + size * 1.25 + "px " + textFamily({ font: HAND_FONT }) : "600 " + size + "px sans-serif";
}

/** Use the same line breaks for canvas, image previews, PDF and SVG. */
export function measuredLabel(ctx:CanvasRenderingContext2D, s:ShapeItem) {
  const existing = cache.get(s);
  if (existing) return existing;
  ctx.save();
  ctx.font = labelFont(s, 20);
  const widths = new Map<string, number>();
  const result = labelLayout(s, (t,size) => {
    let width = widths.get(t);
    if (width === undefined) {
      width = ctx.measureText(t).width;
      widths.set(t,width);
    }
    return width * size / 20;
  });
  ctx.restore();
  cache.set(s,result);
  return result;
}
