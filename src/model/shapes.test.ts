import { expect, it } from "vitest";
import { combineShapes } from "./combine";
import { connectorPath, slideLabel } from "./connector-path";
import { detachLine, followTargets, isConnector, type Connected } from "./connectors";
import { parseDocument, serializeDocument } from "./document";
import { hitTest, itemBBox, flipItems, rotateItem } from "./geometry";
import { handDrawn, inkedBBox } from "./hand-drawn";
import { cornerRadius, roundOf, shapeLoops } from "./outline-shape";
import { copyStyle, pasteStyle } from "./style";
import type { Item, ShapeItem } from "./types";

const box = (id: string, x1: number, y1: number, x2: number, y2: number, more: Partial<ShapeItem> = {}): ShapeItem =>
  ({ id, type: "shape", kind: "rect", x1, y1, x2, y2, color: "#26262e", width: 3, fill: false, ...more });
const solid = { paint: "#ffec99" };
const arrow = (from: string, to: string, more = {}): ShapeItem =>
  ({ ...box("arrow", 0, 0, 1, 1), kind: "arrow", connector: { route: "straight", heads: "end", from, to, ...more } });

function combine(items: readonly Item[], how: "join" | "cut", ids = items.map((i) => i.id)) {
  const made = combineShapes(items, new Set(ids), how);
  if ("problem" in made) throw new Error(made.problem);
  return { ...made, shapes: made.items.filter((i): i is ShapeItem => made.selected.includes(i.id)) };
}
const problem = (items: readonly Item[], how: "join" | "cut") => {
  const made = combineShapes(items, new Set(items.map((i) => i.id)), how);
  return "problem" in made ? made.problem : null;
};

it("joins overlapping shapes into one that looks like the top one", () => {
  const { items, shapes } = combine([box("a", 0, 0, 100, 100, { label: "Ship" }), box("b", 50, 50, 150, 150, { ...solid, label: "yard" })], "join");
  expect(items).toHaveLength(1);
  expect(shapes[0]).toMatchObject({ id: "b", kind: "free", paint: "#ffec99", label: "Ship yard" });
  const b = shapes[0];
  [b.x1, b.y1, b.x2, b.y2].forEach((v, i) => expect(v).toBeCloseTo([0, 0, 150, 150][i], 3));
  expect(hitTest(shapes[0], { x: 20, y: 20 }, 0)).toBe(true);
  expect(hitTest(shapes[0], { x: 120, y: 20 }, 0)).toBe(false);
});

it("cuts a hole that can be seen and touched through, and keeps it in the file", () => {
  const { items, shapes: [ring] } = combine([box("plate", 0, 0, 100, 100, solid), box("cutter", 30, 30, 70, 70, { kind: "ellipse" })], "cut");
  expect(ring.id).toBe("plate");
  expect(ring.outline!.holes).toHaveLength(1);
  const saved = parseDocument(serializeDocument({ ...parseDocument('{"format":"whitey","version":30,"items":[]}').doc, items: [...items] }));
  for (const s of [ring, saved.doc.items[0]]) {
    expect(hitTest(s, { x: 50, y: 50 }, 0)).toBe(false);
    expect(hitTest(s, { x: 15, y: 50 }, 0)).toBe(true);
  }
  expect(handDrawn({ ...ring, sketch: 7, fill: true }).shade).not.toBe("");
});

it("gives each piece its own shape when a cut goes all the way through", () => {
  const { shapes } = combine([box("bar", 0, 0, 200, 40, { label: "Bar" }), box("knife", 60, -10, 80, 50)], "cut");
  expect(shapes.map((s) => [s.id === "bar", s.label, Math.round(s.x1) + 0, Math.round(s.x2)])).toEqual([[true, "Bar", 80, 200], [false, undefined, 0, 60]]);
});

it("leaves out crumbs thinner than half the line, but keeps thin shapes that were cut on purpose", () => {
  const cut = (left: number) => combine([box("bar", 0, 0, 200, 40), box("knife", left, -10, 80, 50)], "cut").shapes.length;
  expect([cut(1), cut(3)]).toEqual([1, 2]);
});

it("keeps the turn of the shape whose look stays", () => {
  const turned = rotateItem(box("a", 0, 0, 100, 40, solid), 50, 20, 0.6) as ShapeItem;
  const { shapes: [s] } = combine([turned, box("b", 80, 40, 140, 120, { kind: "ellipse" })].reverse(), "join");
  expect(s.rot).toBeCloseTo(0.6);
  for (const p of [{ x: 50, y: 20 }, { x: 110, y: 90 }]) expect(hitTest(s, p, 0)).toBe(true);
  expect(hitTest(s, { x: 5, y: 80 }, 0)).toBe(false);
});

it("says what to do when there is nothing to combine, and leaves shapes apart alone", () => {
  const a = box("a", 0, 0, 50, 50), b = box("b", 40, 0, 90, 50), far = box("far", 500, 0, 550, 50, { kind: "ellipse" });
  expect(problem([a, far], "join")).toMatch(/together/);
  expect(problem([a, far], "cut")).toMatch(/overlap/);
  expect(problem([b, box("all", 0, -10, 100, 100)], "cut")).toMatch(/nothing would be left/);
  const { items, selected } = combine([a, far, b], "join");
  expect(items).toHaveLength(2);
  expect(items).toContain(far);
  expect(selected.sort()).toEqual(["b", "far"]);
});

it("joins shapes that only share a side", () => {
  expect(combine([box("a", 0, 0, 50, 50, { round: 0 }), box("b", 50, 0, 90, 50, { round: 0 })], "join").items).toHaveLength(1);
});

it("keeps arrows on a joined shape, and lets go of a cutter", () => {
  const items = followTargets([box("a", 0, 0, 100, 100), box("b", 50, 50, 150, 150), box("c", 400, 0, 500, 100), arrow("a", "c")]);
  const ends = (how: "join" | "cut", from: string) =>
    followTargets(combine(items.map((i) => (isConnector(i) ? { ...i, connector: { ...i.connector, from } } : i)), how, ["a", "b"]).items).find(isConnector)!.connector.from;
  expect(ends("join", "a")).toBe("b");
  expect(ends("cut", "b")).toBeUndefined();
});

it("carries equal corners over so they can still be changed", () => {
  const { shapes: [s] } = combine([box("a", 0, 0, 100, 100), box("b", 60, 60, 200, 200)], "join");
  expect(cornerRadius(s)).toBeCloseTo(10);
  expect(s.outline!.points).toHaveLength(16);
  // A pill keeps its ends beside a sharp box.
  const { shapes: [mixed] } = combine([box("pill", 0, 0, 200, 40, { round: 1, ...solid }), box("b", 80, 20, 120, 100, { round: 0 })].reverse(), "join");
  expect(mixed.round).toBeUndefined();
  expect(hitTest(mixed, { x: 2, y: 2 }, 0)).toBe(false);
});

it("survives awkward overlaps", () => {
  let seed = 5;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const kinds = ["rect", "ellipse", "diamond", "triangle"] as const;
  for (let n = 0; n < 150; n++) {
    const shapes = Array.from({ length: 5 }, (_v, i) => {
      // Many corners and sides land exactly on each other.
      const x = Math.floor(next() * 4) * 20, y = Math.floor(next() * 4) * 20;
      return box(`s${i}`, x, y, x + 40, y + 40, { kind: kinds[Math.floor(next() * 4)], ...solid, round: next() < 0.5 ? 0 : 1, ...(next() < 0.4 ? { rot: next() < 0.5 ? Math.PI / 4 : next() } : {}) });
    });
    const inside = (all: readonly Item[], x: number, y: number) => all.some((s) => hitTest(s, { x, y }, 0));
    const near = (x: number, y: number) => shapes.some((s) => hitTest({ ...s, paint: undefined }, { x, y }, 0.5));
    const joined = combineShapes(shapes, new Set(shapes.map((s) => s.id)), "join");
    const cut = combineShapes(shapes, new Set(shapes.map((s) => s.id)), "cut");
    for (let i = 0; i < 40; i++) {
      const x = next() * 100, y = next() * 100;
      if (near(x, y)) continue;
      if ("items" in joined) expect(inside(joined.items, x, y), `join ${n} at ${x} ${y}`).toBe(inside(shapes, x, y));
      if ("items" in cut) expect(inside(cut.items, x, y), `cut ${n} at ${x} ${y}`).toBe(inside([shapes[0]], x, y) && !inside(shapes.slice(1), x, y));
      else expect(cut.problem).not.toMatch(/can't/);
    }
  }
});

it("rounds corners from sharp to as round as fits", () => {
  const s = box("a", 0, 0, 100, 60, solid);
  expect(cornerRadius(s)).toBe(10);
  expect(roundOf(box("e", 0, 0, 10, 10, { kind: "ellipse" }))).toBe(0);
  const corner = { x: 2, y: 2 };
  expect(hitTest({ ...s, round: 0 }, corner, 0)).toBe(true);
  expect(hitTest({ ...s, round: 1 }, corner, 0)).toBe(false);
  // A fully round square is a circle.
  for (const p of shapeLoops(box("c", 0, 0, 100, 100, { round: 1 }))![0]) expect(Math.hypot(p.x - 50, p.y - 50)).toBeCloseTo(50, 1);
  // An arrow reaches the round corner instead of stopping in the air.
  const [, , line] = followTargets([box("c", 0, 0, 100, 100, { round: 1 }), box("d", 300, 300, 400, 400), arrow("c", "d")]);
  expect(Math.hypot((line as ShapeItem).x1 - 50, (line as ShapeItem).y1 - 50)).toBeCloseTo(50, 0);
});

it("lets a shadow fall down however the shape is turned, and not on lines", () => {
  const s = box("a", 0, 0, 100, 100, { shadow: true });
  for (const it of [s, rotateItem(s, 50, 50, Math.PI), flipItems([s], new Set(["a"]), "y")[0]]) {
    const b = itemBBox(it), ink = inkedBBox(it);
    expect(ink.maxY - b.maxY).toBeGreaterThan(b.minY - ink.minY);
  }
  const line = { ...s, kind: "line" as const };
  expect(inkedBBox(line)).toEqual(itemBBox(line));
});

it("copies corners and shadow with the style", () => {
  const paste = (to: ShapeItem) => pasteStyle(to, copyStyle([box("a", 0, 0, 100, 100, { round: 0.5, shadow: true })]));
  expect(paste(box("b", 0, 0, 10, 10, { kind: "diamond" }))).toMatchObject({ round: 0.5, shadow: true });
  expect(paste(box("b", 0, 0, 10, 10, { kind: "ellipse" }))).not.toHaveProperty("round");
  expect(paste({ ...box("b", 0, 0, 10, 10), kind: "line" })).not.toHaveProperty("shadow");
});

it("slides a label along its line and back to the middle", () => {
  for (const route of ["straight", "curved", "elbow"] as const) {
    const s: Connected = { ...box("l", 0, 0, 300, 200), kind: "arrow", connector: { route, heads: "end", label: "Then" } };
    const middle = connectorPath(s).label!;
    const moved = slideLabel(s, { x: 290, y: 195 }, 5);
    expect(moved.connector.at).toBeGreaterThan(0.8);
    expect(connectorPath(moved).label!.minX).toBeGreaterThan(middle.minX);
    expect(slideLabel(moved, { x: (middle.minX + middle.maxX) / 2, y: (middle.minY + middle.maxY) / 2 }, 5).connector).not.toHaveProperty("at");
    expect(slideLabel(s, { x: -900, y: -900 }, 5).connector.at).toBe(0.05);
    expect(detachLine(moved).connector).toMatchObject({ at: moved.connector.at });
  }
});
