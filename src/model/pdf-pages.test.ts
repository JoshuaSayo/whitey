import { it, expect } from "vitest";
import { pageNumbers, pageSize, placePages } from "./pdf-pages";
import { orderedFrames, resolveFrameIds, makeFrame } from "./board-frames";
import { bboxIntersects, itemBBox } from "./geometry";
import type { ImageItem } from "./types";

it("accepts page lists with mixed ranges, ignores duplicates and keeps document order", () => {
  expect(pageNumbers(" 7, 2 – 4, 3-5 ", 7)).toEqual([2, 3, 4, 5, 7]);
  expect(pageNumbers(" ", 7)).toEqual([]);
  expect(pageNumbers("1-12", 12)).toHaveLength(12);
});
it.each(["0", "1.2", "3-1", "1-", "1,", "2–18", "4,,5", "9999", "1-99999999999999", "1-12,16"])(
  "rejects invalid or excessive page selections %s",
  (s) => {
    expect(() => pageNumbers(s, 20)).toThrow();
  },
);
it("bounds extreme page sizes and rejects broken dimensions", () => {
  expect(pageSize(600, 900)).toEqual({ w: 800, h: 1200 });
  expect(pageSize(8000, 9000).h).toBe(1800);
  for (const n of [0, -1, NaN, Infinity, 999999]) expect(() => pageSize(n, 100)).toThrow();
});
const pages = [1, 4, 6, 11].map((number) => ({
  number,
  width: number === 4 ? 860 : 500,
  height: number === 4 ? 500 : 860,
  src: "p" + number,
}));
it.each(["column", "row", "grid"] as const)(
  "places a %s around existing work without overlapping or changing it",
  (layout) => {
    const existing = Object.freeze({
      ...makeFrame({ minX: 0, minY: 0, maxX: 1000, maxY: 800 }, "Study"),
      frameOrder: 5,
    });
    const result = placePages([existing], pages, layout, { x: 0, y: 0 });
    const items = resolveFrameIds(result.items);
    expect(items).toContain(existing);
    const frames = orderedFrames(items);
    expect(frames.map((f) => f.frame)).toEqual(["Study", "Page 1", "Page 4", "Page 6", "Page 11"]);
    expect(result.first).toEqual(itemBBox(frames[1]));
    const images = items.filter((it): it is ImageItem => it.type === "image");
    expect(images.map((i) => i.frameId)).toEqual(frames.slice(1).map((f) => f.id));
    expect(images[1].x > images[0].x).toBe(layout !== "column");
    expect(images[2].y > images[0].y).toBe(layout !== "row");
    frames.forEach((f, i) =>
      frames.slice(i + 1).forEach((g) => expect(bboxIntersects(itemBBox(f), itemBBox(g))).toBe(false)),
    );
  },
);
