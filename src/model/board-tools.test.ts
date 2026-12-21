import { describe, expect, it } from "vitest";
import { createDocument, migrate, parseDocument, sanitizeLook, sanitizeSpots, serializeDocument } from "./document";
import { eraseAt } from "./erase";
import { hitTest, isPickable, itemBBox, itemInLasso, resizeNoteSide, rotateItem, scaleItem, topItemAt, visibleItems } from "./geometry";
import { findMatches } from "./find";
import { inkLines } from "./ink";
import { DEFAULT_FAVORITES, sanitizeFavorites, samePreset } from "./pens";
import { snapBox, snapTargets } from "./snap";
import { currentSpotIndex, moveSpot, nextSpotName, removeSpot, renameSpot, spotFromView, viewForSpot } from "./spots";
import { straighten } from "./straighten";
import { DOC_VERSION, type BBox, type ImageItem, type Item, type NoteItem, type ShapeItem, type Spot, type StrokeItem, type TextItem } from "./types";

const stroke = (id: string, pts: number[], extra: Partial<StrokeItem> = {}): StrokeItem => {
  const points: number[] = [];
  for (let i = 0; i < pts.length; i += 2) points.push(pts[i], pts[i + 1], 0.5);
  return { id, type: "stroke", color: "#26262e", width: 2, pressure: false, points, ...extra };
};
const note = (id: string, x = 0, y = 0, extra: Partial<NoteItem> = {}): NoteItem => ({
  id,
  type: "note",
  x,
  y,
  w: 100,
  h: 50,
  text: "hello",
  color: "#fff1a6",
  fontSize: 16,
  ...extra,
});
const rect = (id: string, extra: Partial<ShapeItem> = {}): ShapeItem => ({
  id,
  type: "shape",
  kind: "rect",
  x1: 0,
  y1: 0,
  x2: 100,
  y2: 50,
  color: "#000",
  width: 2,
  fill: false,
  ...extra,
});
const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

// ----------------------------------------------------------------- straighten

/** A tiny repeatable random number generator, so the "shaky hand" is the same every run. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Walk through corner points with `n` samples per side and a little wobble. */
function wobbly(corners: [number, number][], n: number, wobble: number, seed = 1, closed = true): number[] {
  const r = rng(seed);
  const out: number[] = [];
  const list = closed ? [...corners, corners[0]] : corners;
  for (let i = 0; i + 1 < list.length; i++) {
    const [ax, ay] = list[i];
    const [bx, by] = list[i + 1];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(ax + (bx - ax) * t + (r() - 0.5) * wobble, ay + (by - ay) * t + (r() - 0.5) * wobble, 0.5);
    }
  }
  const [lx, ly] = list[list.length - 1];
  out.push(lx, ly, 0.5);
  return out;
}

function circle(cx: number, cy: number, rx: number, ry: number, wobble: number, seed = 2, turns = 1.04): number[] {
  const r = rng(seed);
  const out: number[] = [];
  const n = 80;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2 * turns;
    out.push(cx + rx * Math.cos(a) + (r() - 0.5) * wobble, cy + ry * Math.sin(a) + (r() - 0.5) * wobble, 0.5);
  }
  return out;
}

describe("hold to straighten", () => {
  it("turns a shaky line into a straight one between its ends", () => {
    const s = straighten(wobbly([[0, 0], [200, 40]], 40, 4, 3, false), 10);
    expect(s?.kind).toBe("line");
    if (s?.kind !== "line") return;
    expect(Math.hypot(s.a.x, s.a.y)).toBeLessThan(3);
    expect(Math.hypot(s.b.x - 200, s.b.y - 40)).toBeLessThan(3);
  });

  it("turns a rough box into a level rectangle", () => {
    const s = straighten(wobbly([[0, 0], [300, 0], [300, 160], [0, 160]], 25, 6), 10);
    expect(s?.kind).toBe("rect");
    if (s?.kind !== "rect") return;
    expect(s.rot).toBe(0);
    expect(Math.abs(s.cx - 150)).toBeLessThan(6);
    expect(Math.abs(s.cy - 80)).toBeLessThan(6);
    expect(Math.abs(s.w - 300)).toBeLessThan(12);
    expect(Math.abs(s.h - 160)).toBeLessThan(12);
  });

  it("keeps a clearly tilted box tilted", () => {
    const a = (25 * Math.PI) / 180;
    const pts: [number, number][] = [
      [0, 0],
      [200, 0],
      [200, 100],
      [0, 100],
    ].map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
    const s = straighten(wobbly(pts, 25, 3, 7), 10);
    expect(s?.kind).toBe("rect");
    if (s?.kind !== "rect") return;
    // A box turned 25° is the same box as one turned −65°; either way its sides follow the stroke.
    const deg = (((s.rot * 180) / Math.PI) % 90 + 90) % 90;
    expect(Math.min(Math.abs(deg - 25), Math.abs(deg - 25 - 90))).toBeLessThan(4);
  });

  it("turns a rough loop into an ellipse, and an almost-round one into a circle", () => {
    const e = straighten(circle(0, 0, 150, 70, 5), 10);
    expect(e?.kind).toBe("ellipse");
    if (e?.kind === "ellipse") {
      expect(Math.abs(e.w - 300)).toBeLessThan(15);
      expect(Math.abs(e.h - 140)).toBeLessThan(15);
    }
    const c = straighten(circle(50, 50, 100, 96, 4, 9), 10);
    expect(c?.kind).toBe("ellipse");
    if (c?.kind === "ellipse") expect(c.w).toBe(c.h);
  });

  it("turns three corners into a triangle", () => {
    const s = straighten(wobbly([[0, 0], [200, 0], [100, 170]], 30, 4, 5), 10);
    expect(s?.kind).toBe("polygon");
    if (s?.kind === "polygon") expect(s.points).toHaveLength(3);
  });

  it("recognizes a one-stroke arrow (shaft, then a barb drawn back from the tip)", () => {
    const s = straighten(wobbly([[0, 0], [240, 0], [205, -28], [240, 0], [205, 28]], 20, 2, 11, false), 10);
    expect(s?.kind).toBe("arrow");
    if (s?.kind !== "arrow") return;
    expect(Math.hypot(s.a.x, s.a.y)).toBeLessThan(3);
    expect(Math.hypot(s.b.x - 240, s.b.y)).toBeLessThan(4);
  });

  it("leaves handwriting, scribbles and tiny marks alone", () => {
    // A cursive-like wave is not a line, and not closed.
    const wave: number[] = [];
    for (let i = 0; i <= 60; i++) wave.push(i * 5, Math.sin(i / 3) * 30, 0.5);
    expect(straighten(wave, 10)).toBeNull();
    // A zigzag is neither a line nor an arrow.
    expect(straighten(wobbly([[0, 0], [40, 60], [80, 0], [120, 60], [160, 0]], 10, 1, 4, false), 10)).toBeNull();
    // Too small to mean anything.
    expect(straighten(wobbly([[0, 0], [4, 1]], 5, 0.2, 1, false), 10)).toBeNull();
    // A spiral is closed-ish but no clean shape.
    const spiral: number[] = [];
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * Math.PI * 6;
      spiral.push(Math.cos(a) * i, Math.sin(a) * i, 0.5);
    }
    expect(straighten(spiral, 10)).toBeNull();
  });
});

// ----------------------------------------------------------------- alignment guides

describe("alignment guides", () => {
  const box = (minX: number, minY: number, maxX: number, maxY: number): BBox => ({ minX, minY, maxX, maxY });

  it("snaps an edge that comes close and shows a guide spanning both boxes", () => {
    const r = snapBox(box(103, 300, 203, 350), [box(100, 0, 180, 60)], 6);
    expect(r.dx).toBe(-3);
    expect(r.dy).toBe(0);
    expect(r.guides).toContainEqual({ axis: "x", at: 100, from: 0, to: 350 });
  });

  it("lines up middles too, and picks the closest line on each axis", () => {
    // moving middle x = 152 vs target middle 150 (2 away), target right edge 180 (moving right 202: 22 away)
    const r = snapBox(box(102, 61, 202, 101), [box(120, 0, 180, 60)], 6);
    expect(r.dx).toBe(-2);
    // top 61 is one away from the target's bottom 60
    expect(r.dy).toBe(-1);
    expect(r.guides.some((g) => g.axis === "x" && g.at === 150)).toBe(true);
    expect(r.guides.some((g) => g.axis === "y" && g.at === 60)).toBe(true);
  });

  it("does nothing when nothing is close", () => {
    expect(snapBox(box(0, 0, 10, 10), [box(100, 100, 200, 200)], 6)).toEqual({ dx: 0, dy: 0, guides: [] });
    expect(snapBox(box(0, 0, 10, 10), [], 6)).toEqual({ dx: 0, dy: 0, guides: [] });
  });

  it("targets groups as one box, skips loose strokes, hidden layers and the moving items", () => {
    const items: Item[] = [
      note("a", 0, 0),
      stroke("s", [0, 0, 50, 50]),
      { ...stroke("g1", [500, 500, 520, 520]), groupId: "G" },
      { ...note("g2", 600, 600), groupId: "G" },
      note("hid", 0, 0, { hidden: true }),
      note("me", 50, 50),
    ];
    const t = snapTargets(items, new Set(["me"]), box(-1000, -1000, 2000, 2000));
    expect(t).toHaveLength(2);
    expect(t[0]).toEqual(itemBBox(items[0]));
    expect(t[1].minX).toBeLessThan(500);
    expect(t[1].maxX).toBe(700);
    // Off-screen things are not targets.
    expect(snapTargets(items, new Set(["me"]), box(5000, 5000, 6000, 6000))).toHaveLength(0);
  });
});

// ----------------------------------------------------------------- turning

describe("turning items", () => {
  it("turns strokes, lines and arrows by moving their points", () => {
    const s = rotateItem(stroke("s", [10, 0, 20, 0]), 0, 0, Math.PI / 2) as StrokeItem;
    expect(close(s.points[0], 0) && close(s.points[1], 10)).toBe(true);
    expect(close(s.points[3], 0) && close(s.points[4], 20)).toBe(true);
    expect(s).not.toHaveProperty("rot");
    const l = rotateItem(rect("l", { kind: "line" }), 50, 25, Math.PI) as ShapeItem;
    expect([l.x1, l.y1, l.x2, l.y2].map((v) => Math.round(v) + 0)).toEqual([100, 50, 0, 0]);
    expect(l).not.toHaveProperty("rot");
  });

  it("turns boxes around a pivot, keeping their size and remembering the turn", () => {
    const n = rotateItem(note("n", 0, 0), 0, 0, Math.PI / 2) as NoteItem;
    // The center (50, 25) goes to (-25, 50).
    expect(close(n.x + n.w / 2, -25) && close(n.y + n.h / 2, 50)).toBe(true);
    expect([n.w, n.h]).toEqual([100, 50]);
    expect(close(n.rot!, Math.PI / 2)).toBe(true);
    // Turning back all the way leaves no turn behind.
    const back = rotateItem(n, -25, 50, -Math.PI / 2) as NoteItem;
    expect(back).not.toHaveProperty("rot");
    const r = rotateItem(rect("r"), 50, 25, Math.PI / 4) as ShapeItem;
    expect(close(r.rot!, Math.PI / 4)).toBe(true);
    expect(close((r.x1 + r.x2) / 2, 50) && close(Math.abs(r.x2 - r.x1), 100)).toBe(true);
  });

  it("gives a turned box the right bounds and hit area", () => {
    const n = note("n", 0, 0, { w: 100, h: 20, rot: Math.PI / 2 });
    const b = itemBBox(n);
    // Upright 20 wide and 100 tall, around the same center (50, 10).
    expect([b.minX, b.maxX, b.minY, b.maxY].map((v) => Math.round(v))).toEqual([40, 60, -40, 60]);
    expect(hitTest(n, { x: 50, y: 55 }, 0)).toBe(true);
    expect(hitTest(n, { x: 90, y: 10 }, 0)).toBe(false); // inside the unturned box, outside the turned one
    // An ellipse turned a quarter has its width and height swapped.
    const e = itemBBox(rect("e", { kind: "ellipse", x2: 100, y2: 40, rot: Math.PI / 2, width: 0 }));
    expect(Math.round(e.maxX - e.minX)).toBe(42);
    expect(Math.round(e.maxY - e.minY)).toBe(102);
  });

  it("lassos a turned item by its turned corners", () => {
    const n = note("n", 0, 0, { w: 100, h: 20, rot: Math.PI / 2 });
    // A tall thin lasso around the turned note.
    expect(itemInLasso(n, [35, -45, 65, -45, 65, 65, 35, 65])).toBe(true);
    expect(itemInLasso(note("flat", 0, 0, { w: 100, h: 20 }), [35, -45, 65, -45, 65, 65, 35, 65])).toBe(false);
  });

  it("keeps the opposite handle and angle when a note is stretched or reaches its minimum size", () => {
    for (const rot of [0, Math.PI / 4, -Math.PI / 6, Math.PI / 2]) {
      const n = note("n", 20, -15, { w: 220, h: 150, rot });
      const before = itemBBox(n);
      for (const [side, fixed, moving, sign] of [
        ["e", "minX", "maxX", 1], ["w", "maxX", "minX", -1],
        ["n", "maxY", "minY", -1], ["s", "minY", "maxY", 1],
      ] as const) {
        for (const distance of [70, -40, -1000]) {
          const next = resizeNoteSide(n, side, distance);
          const b = itemBBox(next);
          expect(b[fixed]).toBeCloseTo(before[fixed]);
          if (distance !== -1000) expect(b[moving]).toBeCloseTo(before[moving] + sign * distance);
          expect(next.rot).toBe(rot);
          expect(next.fontSize).toBe(n.fontSize);
          expect(next.w).toBeGreaterThanOrEqual(40);
          expect(next.h).toBeGreaterThanOrEqual(30);
        }
      }
    }
  });

  it("keeps a tilted shape's angle and both side handles on axis while stretching", () => {
    for (const kind of ["rect", "ellipse", "triangle", "diamond"] as const) {
      for (const rot of [1e-7, Math.PI / 4, -Math.PI / 6, Math.PI / 2, 2.8, -Math.PI]) {
        const s = rect("tilted", { kind, rot, x1: -135, y1: -20, x2: 55, y2: 110, width: 5 });
        const box = itemBBox(s);
        for (const side of ["n", "e", "s", "w"]) {
          const horizontal = side === "e" || side === "w";
          const span = horizontal ? box.maxX - box.minX : box.maxY - box.minY;
          const sx = side === "e" ? 1 : side === "w" ? -1 : 0;
          const sy = side === "s" ? 1 : side === "n" ? -1 : 0;
          const cx = (box.minX + box.maxX) / 2;
          const cy = (box.minY + box.maxY) / 2;
          for (const distance of [80, -45]) {
            // The one-unit drawing margin on each side stays the same at every size.
            const scale = 1 + distance / (span - 2);
            const resized = scaleItem(s, cx - sx * (span / 2 - 1), cy - sy * (span / 2 - 1),
              horizontal ? scale : 1, horizontal ? 1 : scale) as ShapeItem;
            const b = itemBBox(resized);
            expect(resized.rot).toBeCloseTo(rot, 8);
            if (horizontal) expect(b.maxX - b.minX).toBeCloseTo(span + distance);
            else expect(b.maxY - b.minY).toBeCloseTo(span + distance);
            expect((b.minX + b.maxX) / 2).toBeCloseTo(cx + sx * distance / 2);
            expect((b.minY + b.maxY) / 2).toBeCloseTo(cy + sy * distance / 2);
          }
        }
      }
    }
  });

  it("keeps a thick tilted outline from consuming the whole box at the smallest size", () => {
    const s = rect("thick", { rot: Math.PI / 4, width: 40, x1: -130, y1: -70, x2: 70, y2: 45 });
    const resized = scaleItem(s, 0, 0, 0.018, 1) as ShapeItem;
    expect(resized.x2).toBeGreaterThan(resized.x1);
    expect(resized.y2).toBeGreaterThan(resized.y1);
    expect(resized.width).toBeGreaterThanOrEqual(0.5);
  });

  it("scales a turned box evenly without losing its turn", () => {
    const im: ImageItem = { id: "i", type: "image", x: 0, y: 0, w: 100, h: 50, src: "a.png", rot: 0.3 };
    const s = scaleItem(im, 0, 0, 2, 2) as ImageItem;
    expect(close(s.w, 200) && close(s.h, 100)).toBe(true);
    expect(close(s.rot!, 0.3)).toBe(true);
    expect(close(s.x + s.w / 2, 100) && close(s.y + s.h / 2, 50)).toBe(true);
    const t: TextItem = { id: "t", type: "text", x: 0, y: 0, w: 100, h: 20, text: "x", color: "#000", fontSize: 10, rot: 0.5 };
    const st = scaleItem(t, 0, 0, 2, 2, true) as TextItem;
    expect(st.fontSize).toBe(10);
  });
});

// ----------------------------------------------------------------- hide and lock

describe("hidden and locked layers", () => {
  const items: Item[] = [note("top", 0, 0, { locked: true }), note("mid", 0, 0, { hidden: true }), note("low", 0, 0)];

  it("can't be picked on the board: a tap goes through to what is under them", () => {
    expect(isPickable(items[0])).toBe(false);
    expect(isPickable(items[1])).toBe(false);
    expect(topItemAt(items, { x: 10, y: 10 }, 0)?.id).toBe("low");
  });

  it("are safe from the eraser", () => {
    const ink = [stroke("a", [0, 0, 100, 0], { locked: true }), stroke("b", [0, 10, 100, 10], { hidden: true }), rect("r", { locked: true })];
    expect(eraseAt(ink, { x: 50, y: 0 }, 20, "precise")).toBe(ink);
    expect(eraseAt(ink, { x: 50, y: 0 }, 20, "whole")).toBe(ink);
    expect(eraseAt(ink, { x: 0, y: 0 }, 20, "precise")).toBe(ink);
  });

  it("hidden ones are not drawn, found or read as handwriting", () => {
    expect(visibleItems(items).map((i) => i.id)).toEqual(["top", "low"]);
    const plain = [note("a")];
    expect(visibleItems(plain)).toBe(plain);
    expect(findMatches([note("x", 0, 0, { hidden: true }), note("y")], "hello").map((m) => m.id)).toEqual(["y"]);
    const lines = inkLines([stroke("h", [0, 0, 30, 0], { hidden: true }), stroke("m", [0, 0, 30, 0], { highlight: true }), stroke("w", [0, 0, 30, 0])]);
    expect(lines.flatMap((l) => l.ids)).toEqual(["w"]);
  });
});

// ----------------------------------------------------------------- saved format

describe("format 4", () => {
  it("upgrades a version 3 board unchanged", () => {
    const v3 = { format: "whitey", version: 3, items: [note("n"), rect("r")], view: { x: 0, y: 0, zoom: 1 }, meta: {} };
    const res = parseDocument(JSON.stringify(v3));
    expect(res.migratedFrom).toBe(3);
    expect(res.doc.version).toBe(DOC_VERSION);
    expect(res.doc.items).toEqual(v3.items);
    expect(res.doc).not.toHaveProperty("look");
    expect(res.doc).not.toHaveProperty("spots");
    expect(migrate({ version: 3 }).version).toBe(DOC_VERSION);
  });

  it("keeps highlighter ink, hidden, locked and turns, and drops what it doesn't understand", () => {
    const raw = JSON.parse(serializeDocument(createDocument()));
    raw.items = [
      { ...stroke("s", [0, 0, 1, 1]), highlight: true, hidden: true },
      { ...note("n"), rot: 0.5, locked: true },
      { ...rect("r"), rot: 1 },
      { ...rect("l", { kind: "line" }), rot: 1 },
      { ...note("bad"), rot: "lots", hidden: "yes", locked: 1 },
      { ...stroke("t", [0, 0, 1, 1]), highlight: "yes" },
      { ...note("z"), rot: 0 },
    ];
    const items = parseDocument(JSON.stringify(raw)).doc.items as any[];
    expect(items[0]).toMatchObject({ highlight: true, hidden: true });
    expect(items[1]).toMatchObject({ rot: 0.5, locked: true });
    expect(items[2].rot).toBe(1);
    expect(items[3]).not.toHaveProperty("rot"); // lines turn their end points instead
    for (const k of ["rot", "hidden", "locked"]) expect(items[4]).not.toHaveProperty(k);
    expect(items[5]).not.toHaveProperty("highlight");
    expect(items[6]).not.toHaveProperty("rot");
  });

  it("saves the board background and spots, and reads them back", () => {
    const doc = createDocument();
    const spots: Spot[] = [{ id: "p1", name: "Chapter 1", x: 10.123, y: -4, zoom: 0.512345 }];
    const json = serializeDocument({ ...doc, look: { pattern: "grid", paper: "white" }, spots });
    const back = parseDocument(json).doc;
    expect(back.look).toEqual({ pattern: "grid", paper: "white" });
    expect(back.spots).toEqual([{ id: "p1", name: "Chapter 1", x: 10.12, y: -4, zoom: 0.5123 }]);
    // The default look and an empty list are left out of the file.
    const plain = JSON.parse(serializeDocument({ ...doc, look: { pattern: "dots", paper: "cream" }, spots: [] }));
    expect(plain).not.toHaveProperty("look");
    expect(plain).not.toHaveProperty("spots");
  });

  it("cleans up a bad background and bad spots", () => {
    expect(sanitizeLook({ pattern: "stripes", paper: "white" })).toEqual({ pattern: "dots", paper: "white" });
    expect(sanitizeLook({ pattern: "lines", paper: "neon" })).toEqual({ pattern: "lines", paper: "cream" });
    expect(sanitizeLook("grid")).toBeUndefined();
    const spots = sanitizeSpots([
      { id: "a", name: "  Ch. 1  ", x: 0, y: 0, zoom: 1 },
      { id: "a", name: "dupe", x: 0, y: 0, zoom: 1 },
      { id: "b", name: "", x: 0, y: 0, zoom: 1 },
      { id: "c", name: "x", x: "far", y: 0, zoom: 1 },
      { id: "d", name: "x", x: 0, y: 0, zoom: 0 },
      { id: "e", name: "y".repeat(100), x: 0, y: 0, zoom: 2 },
    ]);
    expect(spots.map((s) => s.name)).toEqual(["Ch. 1", "Spot 2", "y".repeat(60)]);
    expect(sanitizeSpots(null)).toEqual([]);
  });
});

// ----------------------------------------------------------------- spots

describe("spots", () => {
  const spot = (id: string, name: string, x = 0, y = 0, zoom = 1): Spot => ({ id, name, x, y, zoom });

  it("saves what is on screen and goes back to it at any window size", () => {
    const s = spotFromView({ x: 100, y: 50, zoom: 2 }, 800, 600, "  Chapter   3 ", "id1");
    expect(s).toEqual({ id: "id1", name: "Chapter 3", x: 300, y: 200, zoom: 2 });
    expect(viewForSpot(s, 800, 600)).toEqual({ x: 100, y: 50, zoom: 2 });
    // A smaller window keeps the same middle.
    expect(viewForSpot(s, 400, 300)).toEqual({ x: 200, y: 125, zoom: 2 });
  });

  it("names new spots Spot 1, Spot 2… filling gaps", () => {
    expect(nextSpotName([])).toBe("Spot 1");
    expect(nextSpotName([spot("a", "Spot 1"), spot("b", "Chapter 2")])).toBe("Spot 2");
    expect(nextSpotName([spot("a", "Spot 2")])).toBe("Spot 1");
  });

  it("renames, removes and reorders", () => {
    const list = [spot("a", "A"), spot("b", "B"), spot("c", "C")];
    expect(renameSpot(list, "b", " Villain's lair ")[1].name).toBe("Villain's lair");
    expect(renameSpot(list, "b", "   ")[1].name).toBe("B");
    expect(removeSpot(list, "a").map((s) => s.id)).toEqual(["b", "c"]);
    expect(moveSpot(list, "c", -1).map((s) => s.id)).toEqual(["a", "c", "b"]);
    expect(moveSpot(list, "a", -1).map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("knows which spot is on screen", () => {
    const list = [spot("a", "A", 0, 0), spot("b", "B", 1000, 0), spot("c", "C", 1000, 0, 4)];
    const at = (x: number, y: number, zoom: number) => ({ x: x - 400 / zoom, y: y - 300 / zoom, zoom });
    expect(currentSpotIndex(list, at(0, 0, 1), 800, 600)).toBe(0);
    expect(currentSpotIndex(list, at(1010, 5, 1), 800, 600)).toBe(1);
    expect(currentSpotIndex(list, at(1000, 0, 4), 800, 600)).toBe(2);
    expect(currentSpotIndex(list, at(500, 500, 1), 800, 600)).toBe(-1);
  });
});

// ----------------------------------------------------------------- favorite pens

describe("favorite pens", () => {
  it("fills missing or broken slots with the defaults", () => {
    expect(sanitizeFavorites(undefined)).toEqual(DEFAULT_FAVORITES);
    const f = sanitizeFavorites([{ tool: "highlighter", color: "#2E7BD6", widthIndex: 2 }, { tool: "brush", color: "red", widthIndex: 7 }]);
    expect(f[0]).toEqual({ tool: "highlighter", color: "#2e7bd6", widthIndex: 2 });
    expect(f[1]).toEqual(DEFAULT_FAVORITES[1]);
    expect(f[2]).toEqual(DEFAULT_FAVORITES[2]);
    expect(samePreset(f[0], { tool: "highlighter", color: "#2E7BD6", widthIndex: 2 })).toBe(true);
  });
});
