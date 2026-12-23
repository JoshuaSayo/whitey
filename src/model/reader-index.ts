import { bboxIntersects } from "./geometry";
import { inkedBBox } from "./hand-drawn";
import type { BBox, Item } from "./types";

/** Buckets preserve z order and avoid scanning an entire long episode on every scroll event. */
export function readerIndex(art: readonly Item[], bounds: BBox) {
  const step = Math.max(1, bounds.maxX - bounds.minX, (bounds.maxY - bounds.minY) / 1024);
  const bucket = (y: number) => Math.max(0, Math.min(1024, Math.floor((y - bounds.minY) / step)));
  const buckets = new Map<number, number[]>(),
    long: number[] = [];
  art.forEach((it, i) => {
    const b = inkedBBox(it),
      first = bucket(b.minY),
      last = bucket(b.maxY);
    if (last - first > 12) {
      long.push(i);
      return;
    }
    for (let n = first; n <= last; n++) {
      let bin = buckets.get(n);
      if (!bin) {
        bin = [];
        buckets.set(n, bin);
      }
      bin.push(i);
    }
  });
  let start = -1,
    end = -1,
    candidates: Item[] = [];
  return (view: BBox) => {
    const first = bucket(view.minY),
      last = bucket(view.maxY);
    if (first !== start || last !== end) {
      start = first;
      end = last;
      const ids = new Set(long);
      for (let n = first; n <= last; n++) for (const i of buckets.get(n) ?? []) ids.add(i);
      candidates = Array.from(ids)
        .sort((a, b) => a - b)
        .map((i) => art[i]);
    }
    return candidates.filter((i) => bboxIntersects(inkedBBox(i), view));
  };
}
