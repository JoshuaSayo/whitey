import getStroke from "perfect-freehand";
import { describe, expect, it } from "vitest";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { itemBBox } from "./geometry";
import { referencedAssets } from "./assets";
import { BRUSHES, BRUSH_GROUPS, brushReach, cleanBrush, cleanBrushSizes, cleanMyBrushes, currentBrush, isWriting, nibPieces, stampsAlong, STRIPS, stripsAlong, strokeSeed, writingOnTop } from "./brushes";
import { sanitizeFavorites, samePreset } from "./pens";
import { straightenedItem } from "./straighten";
import type { Item, StrokeItem } from "./types";

const tip = `${"a".repeat(64)}.png`, grain = `${"b".repeat(64)}.png`;
const stroke = (more: Partial<StrokeItem> = {}): StrokeItem => ({ id: "s", type: "stroke", color: "#26262e", width: 10, pressure: false, points: [0, 0, 0.5, 100, 0, 0.5], ...more });

describe("brushes", () => {
  it("has different ids and a tab for each", () => {
    expect(new Set(BRUSHES.map((b) => b.id)).size).toBe(BRUSHES.length);
    for (const b of BRUSHES) expect(BRUSH_GROUPS.some((g) => g.id === b.group)).toBe(true);
  });

  it("opens older boards unchanged and keeps brushes through a save", () => {
    const old = parseDocument(JSON.stringify({ ...createDocument(), version: 18, items: [stroke()] }));
    expect(old.doc.version).toBe(21);
    expect(old.doc.items[0]).toEqual(stroke());
    const custom = { tip, grain, spacing: 0.2, follow: true as const };
    const items = [stroke({ brush: "watercolor" }), stroke({ id: "t", brush: custom })];
    const again = parseDocument(serializeDocument({ ...createDocument(), items })).doc.items;
    expect(again).toEqual(items);
    expect(referencedAssets(again).sort()).toEqual([tip, grain]);
  });

  it("draws a stroke with an unknown or broken brush as plain ink", () => {
    for (const brush of ["../x", "laser", 5, { tip: "../../x.png" }, null]) {
      const [it] = parseDocument(JSON.stringify({ ...createDocument(), items: [{ ...stroke(), brush }] })).doc.items;
      expect(it).toEqual(stroke());
    }
  });

  it("cleans settings", () => {
    expect(cleanBrush({ tip, spacing: 0, scatter: 9, evil: 1 })).toEqual({ tip, spacing: 0.05, scatter: 1 });
    expect(cleanBrushSizes({ pencil: 2, marker: 1, nope: 3, spray: 99 })).toEqual({ pencil: 2, spray: 4 });
    expect(cleanMyBrushes([{ name: " A\n b ", brush: { tip } }, { name: "same", brush: { tip } }, { name: "wider gaps", brush: { tip, spacing: 0.5, size: 99 } }, 4])).toEqual([
      { name: "A b", brush: { tip, spacing: 0.15 } },
      // Two brushes of a set can share a tip.
      { name: "wider gaps", brush: { tip, spacing: 0.5, size: 20 } },
    ]);
  });

  it("spaces stamps evenly however many points the pen sent", () => {
    const few = stampsAlong([0, 0, 0.5, 100, 0, 0.5], 10, false, { spacing: 0.5 });
    const many = stampsAlong(Array.from({ length: 101 }, (_, i) => [i, 0, 0.5]).flat(), 10, false, { spacing: 0.5 });
    expect(few.length).toBe(21);
    expect(many.map((s) => Math.round(s.x))).toEqual(few.map((s) => Math.round(s.x)));
    expect(stampsAlong([3, 4, 0.5], 10, false, { spacing: 0.5 })).toHaveLength(1);
  });

  it("looks the same after a move or a resize", () => {
    const p = [3.3, 7.1, 0.5, 10.7, 12.2, 0.5, 30, 4, 0.5];
    expect(strokeSeed(p.map((v, i) => (i % 3 === 2 ? v : v * 2 + 64)), 20)).toBe(strokeSeed(p, 10));
  });

  it("keeps all paint inside the bounds", () => {
    for (const b of BRUSHES)
      for (const l of b.layers) {
        if (l.kind !== "stamp") continue;
        const s = stroke({ brush: b.id });
        const box = itemBBox(s);
        for (const st of stampsAlong(s.points, s.width, false, l)) {
          expect(st.x - st.size / 2).toBeGreaterThanOrEqual(box.minX - 1e-6);
          expect(st.y + st.size / 2).toBeLessThanOrEqual(box.maxY + 1e-6);
        }
      }
    expect(brushReach(undefined)).toBe(0);
  });

  it("keeps a line pressed as hard as possible inside its bounds", () => {
    const points = Array.from({ length: 40 }, (_, i) => [i * 3, Math.sin(i / 5) * 40, 1]);
    for (const b of BRUSHES)
      for (const l of b.layers) {
        const s = stroke({ brush: b.id, pressure: true, points: points.flat() });
        const box = itemBBox(s);
        const edge = l.kind === "fill" ? getStroke(points, { size: s.width * (l.w ?? 1), thinning: l.thin ?? 0, smoothing: 0.5, streamline: 0.35, simulatePressure: false })
          : l.kind === "nib" ? nibPieces(s.points, s.width, true, l.angle, l.flat).flatMap((p) => p.flatMap((v, i) => (i % 2 ? [] : [[v, p[i + 1]]]))) : [];
        for (const [x, y] of edge) expect(x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY, b.id).toBe(true);
      }
  });

  it("holds a nib at its angle", () => {
    const [piece] = nibPieces([0, 0, 0.5], 10, false, 0, 0.2);
    const xs = piece.filter((_, i) => i % 2 === 0), ys = piece.filter((_, i) => i % 2 === 1);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([-5, 5]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([-1, 1]);
  });

  it("reads pencils and pens as handwriting, not paint", () => {
    expect([undefined, "pencil", "calligraphy"].every((brush) => isWriting({ brush }))).toBe(true);
    expect(isWriting({ brush: "watercolor" }) || isWriting({ highlight: true }) || isWriting({ brush: { tip, spacing: 1 } })).toBe(false);
  });

  it("goes into a saved pen", () => {
    const [a] = sanitizeFavorites([{ tool: "pen", color: "#26262e", widthIndex: 0, brush: "pencil" }]);
    expect(a.brush).toBe("graphite");
    expect(samePreset(a, { ...a, brush: undefined })).toBe(false);
  });

  it("stays paint when held to straighten", () => {
    const s = stroke({ brush: "watercolor" });
    expect(straightenedItem({ kind: "line", a: { x: 0, y: 0 }, b: { x: 9, y: 0 } }, s, "n")).toMatchObject({ type: "stroke", brush: "watercolor" });
    const box = straightenedItem({ kind: "rect", cx: 50, cy: 50, w: 80, h: 40, rot: 0 }, s, "n") as StrokeItem;
    expect(box.type).toBe("stroke");
    expect(itemBBox(box).minX).toBeLessThan(10);
    expect(straightenedItem({ kind: "arrow", a: { x: 0, y: 0 }, b: { x: 9, y: 0 } }, s, "n")).toBeNull();
  });
});

describe("the comic brushes", () => {
  it("stay inside the room a stroke is given, or exports would cut them off", () => {
    const line = Array.from({ length: 41 }, (_, i) => [i * 10, 0, 0.5]).flat();
    for (const b of BRUSHES.filter((b) => b.group === "comic"))
      for (const l of b.layers) {
        if (l.kind !== "stamp") continue;
        const room = 20 * (0.5 + brushReach(b.id));
        for (const s of stampsAlong(line, 20, false, l)) expect(Math.abs(s.y) + (s.size * Math.SQRT2) / 2).toBeLessThanOrEqual(room + 0.2);
      }
  });
});

describe("the square brush", () => {
  const box = (pieces: number[][]) => {
    const xs = pieces.flatMap((p) => p.filter((_, i) => i % 2 === 0)), ys = pieces.flatMap((p) => p.filter((_, i) => i % 2));
    return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  const across = Array.from({ length: 11 }, (_, i) => [i * 10, 0, 0.5]).flat();
  const down = Array.from({ length: 11 }, (_, i) => [0, i * 10, 0.5]).flat();

  it("is as wide going down as going across, unlike a nib held at one angle", () => {
    expect(box(nibPieces(across, 20, false, undefined, 0.1)).h).toBeCloseTo(20);
    expect(box(nibPieces(down, 20, false, undefined, 0.1)).w).toBeCloseTo(20);
    expect(box(nibPieces(down, 20, false, Math.PI / 2, 0.1)).w).toBeCloseTo(2);
  });

  it("leaves a square when tapped", () => {
    const b = box(nibPieces([5, 5, 0.5], 20, false, undefined, 0.1));
    expect([b.w, b.h].map(Math.round)).toEqual([20, 20]);
  });
});

describe("lines from other apps' brushes", () => {
  const line = [0, 0, 0.5, 50, 0, 0.5, 400, 0, 0.5];
  it("thins at both ends without pen pressure, and keeps its full width in the middle", () => {
    const at = stampsAlong(line, 10, false, { spacing: 0.1, ends: [4, 8] });
    expect(at[0].size).toBeLessThan(2);
    expect(at[at.length - 1].size).toBeLessThan(2);
    expect(at[Math.floor(at.length / 2)].size).toBeCloseTo(10);
    // Still being drawn: where it ends isn't known, so what is painted doesn't change under the pen.
    const live = stampsAlong(line, 10, false, { spacing: 0.1, ends: [4, 8] }, false);
    expect(live[live.length - 1].size).toBeCloseTo(10);
    const longer = stampsAlong([...line, 700, 0, 0.5], 10, false, { spacing: 0.1, ends: [4, 8] }, false);
    expect(longer.slice(0, live.length)).toEqual(live);
    // A short line is as thick while it is drawn as once it is done.
    const thickest = (last: boolean) => Math.max(...stampsAlong([0, 0, 0.5, 40, 0, 0.5], 10, false, { spacing: 0.1, ends: [40, 40] }, last).map((s) => s.size));
    expect(thickest(false) / thickest(true)).toBeCloseTo(1, 1);
  });
  it("keeps long thin ends, up to a limit", () => {
    const ends = (v: number[]) => (cleanBrush({ tip: `${"a".repeat(64)}.png`, spacing: 0.1, ends: v }) as { ends?: readonly number[] }).ends;
    expect(ends([30, 2])).toEqual([30, 2]);
    expect(ends([99, 2])).toEqual([40, 2]);
  });
  it("leaves the ends to a real pen, as strongly as the brush says", () => {
    const pen = (thin?: number) => stampsAlong([0, 0, 0.5, 400, 0, 0.5], 10, true, { spacing: 0.1, ends: [4, 8], thin })[0].size;
    expect(pen()).toBeCloseTo(7);
    expect(pen(1)).toBeCloseTo(5);
    expect(pen(0)).toBeCloseTo(10);
  });
  it("gives a pen the newer recipe, and a board the one it was painted with", () => {
    for (const old of BRUSHES.filter((b) => b.now)) {
      expect(cleanBrush(old.id)).toBe(old.id);
      expect(BRUSHES.find((b) => b.id === currentBrush(old.id))?.now).toBeUndefined();
    }
  });
});

describe("a tip that bends with the line", () => {
  const ring = Array.from({ length: 121 }, (_, i) => [15 * Math.cos((i * Math.PI) / 60), 15 * Math.sin((i * Math.PI) / 60), 0.5]).flat();
  it("makes up whole tips on a straight line", () => {
    const at = stripsAlong([0, 0, 0.5, 100, 0, 0.5], 10, false, { spacing: 0.875 });
    expect(at.length % STRIPS).toBe(0);
    expect(at[0].x).toBeCloseTo(-5 + 10 / STRIPS / 2);
    expect(at.every((s) => s.y === 0 && s.angle === 0 && s.size === 10)).toBe(true);
  });
  it("turns a little at a time on a small circle", () => {
    const at = stripsAlong(ring, 10, false, { spacing: 0.875 });
    for (let i = 1; i < at.length; i++) {
      if (!at[i].strip) continue;
      const turn = Math.abs(Math.atan2(Math.sin(at[i].angle - at[i - 1].angle), Math.cos(at[i].angle - at[i - 1].angle)));
      expect(turn).toBeLessThan(0.05);
    }
  });
  it("copes with a tap, and keeps its steps whatever the pressure", () => {
    expect(stripsAlong([5, 5, 0.5], 10, false, { spacing: 0.875 })).toHaveLength(STRIPS);
    const soft = stripsAlong([0, 0, 0.2, 100, 0, 0.2], 10, true, { spacing: 0.875 }), hard = stripsAlong([0, 0, 1, 100, 0, 1], 10, true, { spacing: 0.875 });
    expect(soft.map((s) => s.x)).toEqual(hard.map((s) => s.x));
    expect(soft[0].size).toBeLessThan(hard[0].size);
  });
  it("keeps what is painted while the line grows", () => {
    const short = stripsAlong([0, 0, 0.5, 60, 0, 0.5], 10, false, { spacing: 0.875 }), longer = stripsAlong([0, 0, 0.5, 60, 0, 0.5, 90, 0, 0.5], 10, false, { spacing: 0.875 });
    expect(longer.slice(0, short.length - STRIPS)).toEqual(short.slice(0, -STRIPS));
  });
});

describe("see-through paint without multiply", () => {
  const line = (id: string, o: object = {}) => ({ id, type: "stroke", color: "#26262e", width: 4, pressure: false, points: [0, 0, 0.5, 50, 0, 0.5], ...o }) as Item;
  const order = (...items: Item[]) => writingOnTop(items).map((i) => i.id).join(" ");
  const mark = (id: string) => line(id, { width: 28, highlight: true });
  it("goes under the thin lines and text just before it", () => {
    const text = { id: "t", type: "text", x: 0, y: 0, w: 50, h: 20, text: "a", color: "#000", fontSize: 16 } as Item;
    expect(order(line("a"), text, mark("h"), line("b"), line("w", { width: 30, brush: "watercolor" }))).toBe("h w a t b");
  });
  it("stays above thick or see-through lines, pictures and notes", () => {
    expect(order(line("thick", { width: 20 }), mark("h"))).toBe("thick h");
    expect(order(line("pale", { opacity: 0.5 }), mark("h"))).toBe("pale h");
    expect(order(line("a"), { id: "n", type: "note" } as Item, line("b"), mark("h"))).toBe("a n h b");
  });
  it("leaves a board without it alone", () => {
    const items = [line("a"), line("b")];
    expect(writingOnTop(items)).toBe(items);
  });
});
