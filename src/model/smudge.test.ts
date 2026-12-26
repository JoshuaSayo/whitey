import { describe, expect, it } from "vitest";
import { cutAway, inLoops } from "./cut";
import { parseDocument, serializeDocument, createDocument } from "./document";
import { flipItem, hitTest, rotateItem, scaleItem, translateItem } from "./geometry";
import { addCut, canTakeIn, CELL, cutOut, planSmudge, canSmudge, regionCut, Smear, type Region, type Smudged } from "./smudge";
import type { Item, NoteItem, ShapeItem, StrokeItem } from "./types";

const line = (id: string, x1: number, y1: number, x2: number, y2: number, more: Partial<StrokeItem> = {}): StrokeItem =>
  ({ id, type: "stroke", color: "#000000", width: 4, pressure: false, points: [x1, y1, 0.5, x2, y2, 0.5], ...more });
const box = (id: string, x: number, y: number, w: number, h: number): ShapeItem =>
  ({ id, type: "shape", kind: "rect", x1: x, y1: y, x2: x + w, y2: y + h, color: "#ff0000", paint: "#ff0000", width: 0, fill: false });
const note = (id: string): NoteItem => ({ id, type: "note", x: 0, y: 0, w: 100, h: 100, text: "", color: "#ffe58a", fontSize: 20 });
/** A region drawn as text: # is on. */
const region = (rows: string[], x = 0, y = 0, size = 10): Region =>
  ({ at: { x, y }, size, w: rows[0].length, h: rows.length, on: Uint8Array.from(rows.join(""), (c) => Number(c === "#")) });

describe("smearing pixels", () => {
  const W = 120, H = 60;
  const paint = (color: (x: number) => number[]) => Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => color(Math.floor(i / 4) % W)[i % 4]);
  const at = (d: Uint8ClampedArray, x: number, y = 30) => [...d.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];

  it("pulls one color into another, and leaves the rest exactly as it was", () => {
    const data = paint((x) => (x < 60 ? [255, 0, 0, 255] : [0, 0, 255, 255])), before = data.slice();
    const s = new Smear(data, W, H, 10);
    s.to({ x: 40, y: 30 }, 0.55);
    const changed = s.to({ x: 95, y: 30 }, 0.55)!;
    const reds = [62, 75, 85, 110].map((x) => at(data, x)[0]);
    expect(reds[0]).toBeGreaterThan(200);
    expect(reds[1]).toBeLessThan(reds[0]);
    // The color runs out on the way.
    expect(reds[2]).toBeLessThan(reds[1]);
    expect(reds[3]).toBe(0);
    expect(at(data, 75)[3]).toBe(255);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const cell = s.cells[Math.floor(y / CELL) * s.cols + Math.floor(x / CELL)];
      if (!cell) expect(at(data, x, y)).toEqual(at(before, x, y));
      if (cell) expect(x >= changed.minX - CELL && x <= changed.maxX + CELL).toBe(true);
    }
  });

  it("fades out over empty paper without changing the color", () => {
    const data = paint((x) => (x < 40 ? [200, 100, 50, 255] : [0, 0, 0, 0]));
    const s = new Smear(data, W, H, 10);
    s.to({ x: 30, y: 30 }, 0.55);
    s.to({ x: 100, y: 30 }, 0.55);
    const near = at(data, 60), far = at(data, 95);
    expect(near[3]).toBeGreaterThan(far[3]);
    expect(far[3]).toBeLessThan(60);
    for (const [i, v] of [200, 100, 50].entries()) expect(Math.abs(near[i] - v)).toBeLessThan(4);
  });

  it("does nothing on one color, and nothing without a drag", () => {
    const s = new Smear(paint(() => [10, 20, 30, 255]), W, H, 10);
    expect(s.to({ x: 30, y: 30 }, 0.55)).toBeNull();
    expect(s.to({ x: 80, y: 30 }, 0.55)).toBeNull();
    expect(s.cells.some(Boolean)).toBe(false);
  });
});

describe("what a smudge takes along", () => {
  const plan = (items: Item[], hits = items.map((i) => i.id)) => {
    const p = planSmudge(items, new Set(hits), canSmudge);
    return p && { touched: p.touched.map((i) => i.id), at: p.at };
  };

  it("smears lines and color together, on top of them", () => {
    expect(plan([box("fill", 0, 0, 50, 50), line("a", 0, 0, 50, 0), line("far", 500, 0, 600, 0)], ["fill", "a"])).toEqual({ touched: ["fill", "a"], at: 2 });
  });

  it("keeps locked lines and words on top", () => {
    expect(plan([box("fill", 0, 0, 50, 50), line("ink", 0, 0, 50, 0, { locked: true }), line("shade", 0, 5, 50, 5)])).toEqual({ touched: ["fill", "shade"], at: 1 });
  });

  it("doesn't reach what a note covers", () => {
    expect(plan([box("under", 0, 0, 50, 50), note("n"), line("on", 0, 0, 50, 0)])).toEqual({ touched: ["on"], at: 3 });
    expect(plan([box("under", 0, 0, 50, 50), note("n")])).toEqual({ touched: ["under"], at: 1 });
    expect(plan([note("n")])).toBeNull();
  });
});

describe("cutting the smudged part out", () => {
  it("adds up cuts on the same grid into one, holes included", () => {
    const ring = regionCut(region(["###", "#.#", "###"]));
    expect(ring).toHaveLength(2);
    const [all, ...rest] = addCut([ring], region(["#"], 10, 10));
    expect(rest).toEqual([]);
    expect(all).toEqual([[0, 0, 30, 0, 30, 30, 0, 30].flatMap((_, i, a) => (i % 2 ? [] : [a[i], a[i + 1]]))].map((l) => expect.arrayContaining(l)));
    expect(all).toHaveLength(1);
    // A grid twice as fine still fits, one that is shifted by a third doesn't.
    expect(addCut([ring], region(["#"], 30, 0, 20))).toHaveLength(1);
    expect(addCut([ring], region(["#"], 3.3, 0))).toHaveLength(2);
  });

  it("lets go of a line that is all covered, and keeps one that sticks out", () => {
    const r = region(["#####"], 0, 0);
    expect(cutOut(line("in", 10, 5, 40, 5, { width: 2 }), r)).toBeNull();
    expect(cutOut(line("out", 10, 5, 90, 5, { width: 2 }), r)).toMatchObject({ id: "out", cut: [[expect.any(Array)]] });
    // Only the ends are covered, not the middle.
    expect(cutOut(line("ends", 5, 5, 95, 5, { width: 2 }), region(["#........#"]))).not.toBeNull();
    const far = line("far", 500, 500, 600, 500);
    expect(cutOut(far, r)).toBe(far);
  });

  it("the cut goes along when the drawing is moved, turned, resized or flipped", () => {
    const it0 = cutOut(box("b", 0, 0, 100, 50), region(["##"], 20, 20))!;
    const inside = (it: Item, x: number, y: number) => cutAway(it, x, y);
    expect(inside(it0, 30, 25)).toBe(true);
    expect(inside(translateItem(it0, 100, 0), 130, 25)).toBe(true);
    expect(inside(translateItem(it0, 100, 0), 30, 25)).toBe(false);
    expect(inside(scaleItem(it0, 0, 0, 2, 2), 60, 50)).toBe(true);
    expect(inside(rotateItem(it0, 0, 0, Math.PI / 2), -25, 30)).toBe(true);
    expect(inside(flipItem(it0, "x", 50), 70, 25)).toBe(true);
    expect(hitTest(it0, { x: 30, y: 25 }, 0)).toBe(false);
    expect(hitTest(it0, { x: 80, y: 25 }, 0)).toBe(true);
  });

  const smudge = (id: string, more: Partial<Smudged> = {}): Smudged =>
    ({ id, type: "image", x: 0, y: 0, w: 100, h: 100, src: "0123456789abcdef.png", smudge: regionCut(region(["#########."])), ...more });

  it("is only picked where it covers the board", () => {
    expect(hitTest(smudge("s"), { x: 50, y: 5 }, 0)).toBe(true);
    expect(hitTest(smudge("s"), { x: 50, y: 50 }, 0)).toBe(false);
  });

  it("joins an earlier smudge unless something lies between them or it was changed", () => {
    const old = smudge("old"), over = line("over", 0, 0, 50, 50);
    expect(canTakeIn([old, over], old, new Set(["old"]), 1)).toBe(true);
    expect(canTakeIn([old, over], old, new Set(["old"]), 2)).toBe(false);
    const turned = smudge("t", { rot: 1 });
    expect(canTakeIn([turned], turned, new Set(["t"]), 1)).toBe(false);
  });

  it("is saved and read back, and unreadable cuts are left out", () => {
    const cut = cutOut(box("b", 0, 0, 100, 50), region(["##"], 20.12345, 20))!;
    const json = serializeDocument({ ...createDocument(), items: [cut, smudge("s")] });
    const { doc } = parseDocument(json);
    expect(inLoops(doc.items[0].cut![0], 30, 25)).toBe(true);
    expect((doc.items[1] as Smudged).smudge).toEqual(smudge("s").smudge);
    const raw = JSON.parse(json);
    raw.items[0].cut = [[["x", 1]], "no", [[0, 0, 1, 0, 1, 1]]];
    raw.items[1].smudge = [[1, 2]];
    const back = parseDocument(JSON.stringify(raw)).doc.items;
    expect(back[0].cut).toEqual([[[0, 0, 1, 0, 1, 1]]]);
    expect(back[1]).not.toHaveProperty("smudge");
  });
});
