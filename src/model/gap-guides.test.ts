import { describe, expect, it } from "vitest";
import { snapBox, snapTargets, type SnapResult } from "./snap";
import { branchState, type BBox, type Item, type NoteItem } from "./types";

const box = (x: number, y: number, w = 100, h = 80): BBox => ({ minX: x, minY: y, maxX: x + w, maxY: y + h });
const gaps = (result: SnapResult) => result.guides.filter(g => g.gap);

describe("equal spacing while dragging", () => {
  it("centers unequal widths between neighbors, keeping the row's edge guides", () => {
    const result = snapBox(box(144, 3, 80), [box(260, 0, 120), box(0, 0)], 7);
    expect(result).toMatchObject({ dx: -4, dy: -3 });
    expect(gaps(result)).toEqual([
      { axis: "y", at: 40, from: 100, to: 140, gap: true },
      { axis: "y", at: 40, from: 220, to: 260, gap: true },
    ]);
    expect(result.guides).toContainEqual({ axis: "y", at: 0, from: 0, to: 380 });
  });

  it("centers unequal heights between vertical neighbors", () => {
    const result = snapBox(box(0, 127, 100, 50), [box(0, 0, 100, 90), box(0, 220)], 7);
    expect(result.dy).toBe(3);
    expect(gaps(result)).toEqual([
      { axis: "x", at: 50, from: 90, to: 130, gap: true },
      { axis: "x", at: 50, from: 180, to: 220, gap: true },
    ]);
  });

  it.each([
    { moving: box(241, 0, 60), dx: 3, from: 212, to: 244 },
    { moving: box(-90, 0, 60), dx: -2, from: -32, to: 0 },
  ])("continues the nearest horizontal gap at x=$moving.minX", ({ moving, dx, from, to }) => {
    const result = snapBox(moving, [box(132, 0, 80), box(0, 0)], 7);
    expect(result.dx).toBe(dx);
    expect(gaps(result)).toHaveLength(2);
    expect(gaps(result)).toContainEqual({ axis: "y", at: 40, from: 100, to: 132, gap: true });
    expect(gaps(result)).toContainEqual({ axis: "y", at: 40, from, to, gap: true });
  });

  it.each([
    { moving: box(0, 225), dy: 5, from: 200, to: 230 },
    { moving: box(0, -107), dy: -3, from: -30, to: 0 },
  ])("continues the nearest vertical gap at y=$moving.minY", ({ moving, dy, from, to }) => {
    const result = snapBox(moving, [box(0, 110, 100, 90), box(0, 0)], 7);
    expect(result.dy).toBe(dy);
    expect(gaps(result)).toHaveLength(2);
    expect(gaps(result)).toContainEqual({ axis: "x", at: 50, from: 80, to: 110, gap: true });
    expect(gaps(result)).toContainEqual({ axis: "x", at: 50, from, to, gap: true });
  });

  it("measures both axes from the final snapped bounds", () => {
    const result = snapBox(box(116, 125, 80), [
      box(0, 90, 80, 170), box(240, 90, 80, 170),
      box(90, 0, 170), box(90, 240, 170),
    ], 7);
    expect(result).toMatchObject({ dx: 4, dy: -5 });
    expect(gaps(result)).toHaveLength(4);
    for (const axis of ["x", "y"]) {
      expect(gaps(result)).toContainEqual({ axis, at: 160, from: 80, to: 120, gap: true });
      expect(gaps(result)).toContainEqual({ axis, at: 160, from: 200, to: 240, gap: true });
    }
  });

  it("chooses the least correction and keeps an existing alignment on ties", () => {
    const move = (edge: number) => snapBox(box(144, 0, 80), [box(0, 0), box(260, 0), box(edge, 300, 120)], 7);
    expect(move(150).dx).toBe(-4);
    expect(move(146).dx).toBe(2);
    expect(gaps(move(146))).toEqual([]);
    expect(move(148).dx).toBe(4);
    expect(gaps(move(148))).toEqual([]);
    expect(gaps(move(140))).toHaveLength(2);
  });

  it("uses the same zoom-adjusted tolerance for gaps and alignment", () => {
    const targets = [box(0, 0), box(260, 0)];
    expect(snapBox(box(144, 0, 80), targets, 7 / 2).dx).toBe(0);
    expect(snapBox(box(147, 0, 80), targets, 7).dx).toBe(-7);
    expect(snapBox(box(150, 0, 80), targets, 7 / 0.5).dx).toBe(-10);
    expect(gaps(snapBox(box(140, 0, 80), targets, 0))).toHaveLength(2);
  });

  it("does not infer a row across other rows, obstacles, or a distant expanse", () => {
    for (const targets of [
      [box(0, 0), box(260, 250)],
      [box(0, 0), box(260, 78)],
      [box(0, -34), box(260, 34)],
      [box(0, 0), box(260, 0), box(104, 0, 26)],
      [box(0, 0), box(260, 0), box(114, 0, 45)],
      [box(-600, 0), box(860, 0)],
    ]) {
      const result = snapBox(box(144, 0, 80), targets, 7);
      expect(result.dx).toBe(0);
      expect(gaps(result)).toEqual([]);
    }
  });

  it("ignores connectors, loose ink, hidden and moving items and treats a group as a single target", () => {
    const note = (id: string, x: number, extra: Partial<NoteItem> = {}): NoteItem =>
      ({ id, type: "note", x, y: 0, w: 100, h: 80, text: id, color: "#ffeaa8", fontSize: 16, ...extra });
    const items: Item[] = [
      note("A", 0, { groupId: "G" }), note("B", 110, { groupId: "G" }), note("C", 250),
      note("moving", 500), note("folded", 220, { [branchState]: -1 }), note("hidden", 225, { hidden: true }),
      { type: "stroke", id: "ink", color: "#000", width: 2, points: [220, 0, 0.5, 260, 20, 0.5], pressure: false },
      { type: "shape", kind: "arrow", id: "edge", x1: 210, y1: 40, x2: 250, y2: 40,
        width: 2, color: "#000", fill: false, connector: { heads: "end", route: "straight" } },
    ];
    const targets = snapTargets(items, new Set(["moving"]), box(0, 0, 800, 800));
    expect(targets).toHaveLength(2);
    expect(targets).toContainEqual(box(0, 0, 210));
    expect(snapBox(box(395, 0), targets, 7).dx).toBe(-5);
  });
});
