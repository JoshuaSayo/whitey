import { describe, expect, it } from "vitest";
import { parseDocument, sanitizeItem } from "./document";
import { itemBBox, translateItem } from "./geometry";
import { canSketch, newSketch, withSketch } from "./sketch";
import { handDrawn, handOf, inkedBBox, shadowEdge } from "./hand-drawn";
import { duplicateItems } from "./operations";
import { withNewIds } from "./paste";
import type { ShapeItem } from "./types";

const box: ShapeItem = { id: "a", type: "shape", kind: "rect", x1: 10, y1: 20, x2: 210, y2: 130, color: "#2e7bd6", width: 3, fill: true, sketch: 4711 };
const looks = (s: ShapeItem) => { const { line, shade, heads } = handDrawn(s); return line + shade + heads; };

describe("hand-drawn shapes", () => {
  it("draws the same shape the same way, wherever it is", () => {
    expect(looks({ ...box })).toBe(looks(box));
    const moved = translateItem(box, 137.25, -44.5) as ShapeItem;
    expect(looks(moved)).toBe(looks(box));
    expect(handDrawn(moved)).toMatchObject({ x: 147.25, y: -24.5 });
  });

  it("starts an ellipse's shadow at its line, or at its color", () => {
    const oval: ShapeItem = { ...box, kind: "ellipse", fill: false, shadow: true };
    const lowest = (path: string) => Math.max(...[...path.matchAll(/-?[\d.]+[ ,](-?[\d.]+)/g)].map((m) => +m[1]));
    for (const sketch of [77, 4711, 90210]) {
      const line = handDrawn({ ...oval, sketch }).line;
      expect(line).toContain(shadowEdge({ ...oval, sketch }).slice(1, -1));
      expect(lowest(shadowEdge({ ...oval, sketch }))).toBeGreaterThan(80);
    }
    expect(shadowEdge({ ...oval, sketch: undefined })).toBe(shadowEdge({ ...oval, sketch: 77, paint: "#ffec99" }));
  });

  it("draws identical shapes differently, in more than one way", () => {
    const many = Array.from({ length: 60 }, (_v, i) => ({ ...box, id: "s" + i, sketch: 1000 + i }));
    expect(new Set(many.map(looks)).size).toBe(60);
    const hands = many.map((s) => handOf(s.sketch));
    expect(new Set(hands.map((h) => h.shading))).toEqual(new Set(["hachure", "zigzag", "cross-hatch"]));
    expect(new Set(hands.map((h) => h.once)).size).toBe(2);
    expect(hands.some((h) => h.lean > 0) && hands.some((h) => h.lean < 0)).toBe(true);
  });

  it("gives copies their own wobble and leaves clean shapes clean", () => {
    const { sketch: _s, ...clean } = box;
    const { items, newIds } = duplicateItems([box, { ...clean, id: "b" }], new Set(["a", "b"]));
    const [copy, plain] = newIds.map((id) => items.find((i) => i.id === id) as ShapeItem);
    expect(copy.sketch).toBeGreaterThan(0);
    expect(copy.sketch).not.toBe(box.sketch);
    expect(plain).not.toHaveProperty("sketch");
    expect((withNewIds([box])[0] as ShapeItem).sketch).not.toBe(box.sketch);
    expect(box.sketch).toBe(4711);
  });

  it("switches between clean and hand-drawn without touching the original", () => {
    const clean = withSketch(box, false);
    expect(clean).not.toHaveProperty("sketch");
    expect(withSketch(clean, false)).toBe(clean);
    expect(withSketch(box, true).sketch).not.toBe(box.sketch);
  });

  it("covers all the ink, for every kind and size", () => {
    for (const kind of ["rect", "ellipse", "diamond", "triangle", "line", "arrow"] as const)
      for (const scale of [0.01, 1, 60])
        for (let sketch = 1; sketch < 25; sketch++) {
          const s: ShapeItem = { ...box, kind, sketch, width: 3 * scale, x1: 0, y1: 0, x2: 200 * scale, y2: 110 * scale };
          const h = handDrawn(s), b = inkedBBox(s), clean = itemBBox(s);
          expect(h.line).not.toMatch(/NaN|Infinity|e/);
          const n = (h.line + h.heads + h.shade).match(/-?[\d.]+/g)!.map(Number);
          for (let i = 0; i < n.length; i += 2) {
            expect(n[i]).toBeGreaterThanOrEqual(b.minX);
            expect(n[i]).toBeLessThanOrEqual(b.maxX);
            expect(n[i + 1]).toBeGreaterThanOrEqual(b.minY);
            expect(n[i + 1]).toBeLessThanOrEqual(b.maxY);
          }
          // Wobbly, but still about the size she drew.
          expect(clean.minX - b.minX).toBeLessThan(26 * scale + 1);
        }
  });

  it("keeps lines and arrows touching their ends", () => {
    for (let sketch = 1; sketch < 30; sketch++) {
      const n = handDrawn({ ...box, kind: "arrow", sketch }).line.match(/-?[\d.]+/g)!.map(Number);
      expect(Math.hypot(n[0], n[1])).toBeLessThan(0.01);
      expect(Math.hypot(n.at(-2)! - 200, n.at(-1)! - 110)).toBeLessThan(0.01);
    }
  });

  it("copes with a shape that has no size", () => {
    for (const kind of ["rect", "ellipse", "triangle", "arrow"] as const)
      expect(looks({ ...box, kind, x2: 10, y2: 20 })).not.toMatch(/NaN|Infinity/);
  });

  it("is saved, and never on frames, panels or with a bad number", () => {
    expect(sanitizeItem(box)).toMatchObject({ sketch: 4711 });
    for (const sketch of [0, -3, 1.5, 2 ** 40, "9", null]) expect(sanitizeItem({ ...box, sketch })).not.toHaveProperty("sketch");
    expect(sanitizeItem({ ...box, frame: "Scene" })).not.toHaveProperty("sketch");
    expect(sanitizeItem({ ...box, panel: { radius: 4 } })).not.toHaveProperty("sketch");
    expect(canSketch({ ...box, frame: "Scene" })).toBe(false);
    const { sketch: _s, ...clean } = box;
    const old = parseDocument(JSON.stringify({ format: "whitey", version: 20, items: [clean], view: { x: 0, y: 0, zoom: 1 } }));
    expect(old.doc.version).toBe(31);
    expect(old.doc.items[0]).toEqual(clean);
    for (let i = 0; i < 50; i++) expect(Number.isSafeInteger(newSketch())).toBe(true);
  });
});
