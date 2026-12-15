import { expect, test } from "vitest";
import { ViewportIndex } from "./viewport";
import { bboxIntersects, itemBBox } from "./geometry";
import { isHidden, type Item } from "./types";

const items: Item[] = Array.from({ length: 10000 }, (_, i) => {
  const x = ((i * 43) % 100) * 210 - 10000, y = Math.floor(i / 100) * 170 - 8000;
  return { type: "note", id: String(i), x, y, w: 325, h: 192, fontSize: 20,
    text: "Fuji", color: "#ffcc00", rot: i % 5, ...(i % 9 ? {} : {hidden: true as const}) };
});
const wide: Item = { type: "note", id: "wide", x: -1e6, y: 0, w: 2e6, h: 80, color: "#fff", text: "", fontSize: 16 };

test("pan and zoom match a full scan, with no duplicate paint or layer reordering", () => {
  const index = new ViewportIndex(), scene = [...items, wide];
  for (const x of [0, 0, -512, 512, -8490, 9000, -1e7, 300]) {
    const area = { minX: x, minY: -50, maxX: x === -1e7 ? 1e7 : x + 1190, maxY: 830 };
    const expected = scene.filter(i => !isHidden(i) && bboxIntersects(itemBBox(i), area));
    expect(index.visible(scene, area).map(i => i.id)).toEqual(expected.map(i => i.id));
  }
});

test("editing, undo and switching boards invalidate the index", () => {
  const index = new ViewportIndex(), area = { minX: -10, minY: -10, maxX: 50, maxY: 50 };
  const first = index.visible(items, area);
  expect(index.visible(items, area)).toEqual(first);
  const edited = [wide, ...items];
  expect(index.visible(edited, area)).toEqual([wide, ...first]);
  expect(index.visible(edited, area)).toEqual([wide, ...first]);
  expect(index.visible(items, area)).toEqual(first);
  expect(index.visible([], area)).toEqual([]);
});
