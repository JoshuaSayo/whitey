import { labelLayout } from "../model/shape-label";
import type { ShapeItem } from "../model/types";

const cache = new WeakMap<ShapeItem, ReturnType<typeof labelLayout>>();
/** Use the same line breaks for canvas, image previews, PDF and SVG. */
export function measuredLabel(ctx:CanvasRenderingContext2D, s:ShapeItem) {
  const existing = cache.get(s);
  if (existing) return existing;
  ctx.save();
  ctx.font = "600 20px sans-serif";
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
