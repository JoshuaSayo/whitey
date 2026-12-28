import { describe, expect, it } from "vitest";
import { BEYOND, closedSpots, dropSpecks, findArea, FREE, freeCell, INK, lineDistance, looseDistance, outlineOf, type Cells } from "./fill-area";
import { eraseAt } from "./erase";
import { pointInPolygon } from "./geometry";
import type { ShapeItem } from "./types";

const SIZE = 120;
const at = (x: number, y: number) => y * SIZE + x;
/** Cells with a line wherever `line` says so. */
const draw = (line: (x: number, y: number) => boolean): Cells => {
  const cells = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (line(x, y)) cells[at(x, y)] = INK;
  return { w: SIZE, h: SIZE, at: cells };
};
const ring = (cx: number, cy: number, r: number, thick = 4) => (x: number, y: number) => Math.abs(Math.hypot(x - cx, y - cy) - r) <= thick / 2;
const inside = (outline: { x: number; y: number }[]) => (x: number, y: number) => pointInPolygon(x, y, outline.flatMap((p) => [p.x, p.y]));

describe("erasing near color from the bucket", () => {
  const color: ShapeItem = { id: "c", type: "shape", kind: "rect", x1: 0, y1: 0, x2: 100, y2: 100, color: "#e0524d", paint: "#e0524d", width: 0, fill: false };
  it("stays when ink is cut, even at its edge, and goes with Whole strokes", () => {
    expect(eraseAt([color], { x: 0, y: 50 }, 8, "precise")).toEqual([color]);
    expect(eraseAt([color], { x: 50, y: 50 }, 8, "whole")).toEqual([]);
    expect(eraseAt([color], { x: 150, y: 50 }, 8, "whole")).toEqual([color]);
  });
  it("doesn't change how shapes with a line are erased", () => {
    const lined = { ...color, width: 2 };
    expect(eraseAt([lined], { x: 0, y: 50 }, 8, "precise")).toEqual([]);
    expect(eraseAt([lined], { x: 50, y: 50 }, 8, "whole")).toEqual([lined]);
  });
});

describe("the fill bucket's area", () => {
  it("fills a circle up to the middle of its line, and nothing past it", () => {
    const area = findArea(draw(ring(60, 60, 40, 6)), at(60, 60))!;
    expect(area.closed).toBe(true);
    const has = inside(outlineOf(area.cells, SIZE, SIZE, 1000));
    for (let a = 0; a < 360; a += 7) {
      const x = Math.cos((a * Math.PI) / 180), y = Math.sin((a * Math.PI) / 180);
      expect(has(60.5 + x * 37.5, 60.5 + y * 37.5)).toBe(true); // under the line's inner half
      expect(has(60.5 + x * 42.5, 60.5 + y * 42.5)).toBe(false); // not under its outer half
    }
  });

  it("leaves closed parts inside empty, in one outline", () => {
    const eyes = [ring(45, 50, 7), ring(75, 50, 7)];
    const area = findArea(draw((x, y) => ring(60, 60, 45)(x, y) || eyes.some((e) => e(x, y))), at(60, 85))!;
    const has = inside(outlineOf(area.cells, SIZE, SIZE, 1000));
    expect([has(45.5, 50.5), has(75.5, 50.5)]).toEqual([false, false]);
    expect([has(60, 85), has(60, 50), has(45, 70)]).toEqual([true, true, true]);
  });

  it("fills around a loose line instead of stopping at it", () => {
    const area = findArea(draw((x, y) => ring(60, 60, 45)(x, y) || (y > 58 && y < 62 && x > 40 && x < 80)), at(60, 40))!;
    const has = inside(outlineOf(area.cells, SIZE, SIZE, 1000));
    expect([has(60, 60), has(60, 80)]).toEqual([true, true]);
  });

  it("says when an area is open, and closes it with a gap as wide as the opening", () => {
    const c = draw((x, y) => ring(60, 60, 40)(x, y) && !(x > 60 && Math.abs(y - 60) < 6));
    expect(findArea(c, at(60, 60))).toMatchObject({ closed: false, cut: true });
    const dist = lineDistance(c);
    expect(findArea(c, at(60, 60), 6, dist)).toBeNull();
    const has = inside(outlineOf(findArea(c, at(60, 60), 16, dist)!.cells, SIZE, SIZE, 1000));
    expect([has(60, 60), has(95, 60), has(60, 97)]).toEqual([true, true, true]);
    expect([has(106, 60), has(110, 60)]).toEqual([false, false]);
    // From outside, the same gap doesn't close anything.
    expect(findArea(c, at(110, 60), 16, dist)).toBeNull();
  });

  it("goes between two closed things, but not through an opening in a line", () => {
    const frame = (x: number, y: number) => Math.max(Math.abs(x - 60), Math.abs(y - 60)) >= 56;
    const search = (c: Cells, tap: number) => findArea(c, tap, 10, lineDistance(c), looseDistance(c, findArea(c, tap)!, 4))!;
    // Two circles, 6 cells apart and 6 from the frame: the space above them leads to the space below.
    const pair = search(draw((x, y) => frame(x, y) || ring(33, 60, 22)(x, y) || ring(87, 60, 22)(x, y)), at(60, 15));
    expect([pair.cells[at(60, 60)], pair.cells[at(60, 105)], pair.cells[at(33, 60)]]).toEqual([1, 1, 0]);
    // A circle with an opening of 6 cells, next to the frame or away from it.
    const open = draw((x, y) => frame(x, y) || (ring(60, 60, 30)(x, y) && !(x > 60 && Math.abs(y - 60) < 3)));
    expect([search(open, at(60, 60)).cells[at(15, 15)], search(open, at(15, 15)).cells[at(60, 60)]]).toEqual([0, 0]);
  });

  it("reaches into sharp corners when a gap was closed", () => {
    const sides = (x: number, y: number) => (y >= 100 && y < 103 && x > 7 && x < 113) || (y <= 100 && Math.abs(Math.abs(x - 60) * 1.9 - (y - 4)) < 4);
    const c = draw((x, y) => sides(x, y) && !(y >= 100 && Math.abs(x - 60) < 5));
    const area = findArea(c, at(60, 70), 14, lineDistance(c))!;
    const bare = [...c.at.keys()].filter((i) => {
      const x = i % SIZE, y = Math.floor(i / SIZE);
      return c.at[i] === FREE && y > 12 && y < 100 && Math.abs(x - 60) * 1.9 < y - 9 && !area.cells[i];
    });
    expect(bare).toEqual([]);
  });

  it("knows when it reached the end of a colored shape instead of a line", () => {
    const c = draw(() => false);
    for (let i = 0; i < c.at.length; i++) if (Math.hypot((i % SIZE) - 60, Math.floor(i / SIZE) - 60) > 40) c.at[i] = BEYOND;
    expect(findArea(c, at(60, 60))).toMatchObject({ closed: false, cut: false });
  });

  it("finds the free cell next to a tap on a line, and none in solid ink", () => {
    const c = draw((x) => x >= 50 && x < 56);
    expect(freeCell(c, 51, 60, 8)).toBe(at(49, 60));
    expect(freeCell(draw(() => true), 51, 60, 8)).toBe(-1);
  });

  it("colors specks between doubled lines, unless one was tapped", () => {
    const c = draw((x, y) => Math.max(Math.abs(x - 60), Math.abs(y - 60)) < 10 && !(x === 60 && y === 60));
    expect(dropSpecks(c, at(5, 5), 4).at[at(60, 60)]).toBe(INK);
    expect(dropSpecks(c, at(60, 60), 4).at[at(60, 60)]).toBe(FREE);
  });

  it("stays within the corners a shape may have, however rough the area is", () => {
    const cells = new Uint8Array(SIZE * SIZE).map((_, i) => ((i % SIZE) % 3 === 1 && Math.floor(i / SIZE) % 3 === 1 ? 0 : 1));
    const out = outlineOf(cells, SIZE, SIZE, 1000);
    expect(out.length).toBeGreaterThan(3);
    expect(out.length).toBeLessThanOrEqual(1000);
  });

  it("finds every closed area inside a loop, also with a small opening, and none that goes on outside", () => {
    // A head with an eye, a second head with an opening of 5 cells, and a circle the loop cuts.
    const open = ring(85, 35, 16, 3);
    const c = draw((x, y) => ring(32, 35, 20, 3)(x, y) || ring(32, 35, 6, 3)(x, y) || (open(x, y) && !(x > 85 && Math.abs(y - 35) < 3)) || ring(60, 112, 20, 3)(x, y));
    for (let i = 0; i < c.at.length; i++) if (Math.floor(i / SIZE) > 110 || i % SIZE < 3) c.at[i] = BEYOND;
    const dist = lineDistance(c);
    const places = (gaps: number[]) => closedSpots(c, gaps, dist, 4).map((s) => [Math.round((s.x0 + s.x1) / 2), Math.round((s.y0 + s.y1) / 2)]);
    expect(places([])).toEqual([[32, 35], [32, 35]]);
    const all = closedSpots(c, [4, 8], dist, 4);
    expect(all).toHaveLength(3);
    expect(all.some((s) => Math.hypot((s.at % SIZE) - 85, Math.floor(s.at / SIZE) - 35) < 4)).toBe(true);
  });

  it("leaves out the space between closed drawings, and keeps an open part among closed ones", () => {
    const spots = (c: Cells) => closedSpots(c, [4, 8], lineDistance(c), 4).map((s) => s.gap);
    // Four circles 4 cells apart.
    const four = [[25, 25], [73, 25], [25, 73], [73, 73]].map(([x, y]) => ring(x, y, 22, 2));
    expect(spots(draw((x, y) => four.some((f) => f(x, y))))).toEqual([0, 0, 0, 0]);
    // The same with an opening of 5 cells in each: still only the four.
    expect(spots(draw((x, y) => four.some((f, i) => f(x, y) && !(x > [25, 73, 25, 73][i] && Math.abs(y - [25, 25, 73, 73][i]) < 3))))).toHaveLength(4);
    // A body with an opening. It holds a closed button, and a closed head touches it.
    const body = ring(60, 75, 30, 3), head = ring(60, 32, 14, 3), button = ring(60, 75, 6, 2);
    expect(spots(draw((x, y) => (body(x, y) && !(x > 60 && Math.abs(y - 75) < 3)) || head(x, y) || button(x, y))).filter((gap) => gap)).toHaveLength(1);
  });
});
