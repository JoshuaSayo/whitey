import { describe, expect, it } from "vitest";
import { canPracticeCopy, practiceInk } from "./practice-copy";
import type { ImageItem, ShapeItem, StrokeItem } from "./types";

const picture: ImageItem = { id: "pic", type: "image", src: "sample.png", x: 30, y: -60, w: 210, h: 150 };
const line: StrokeItem = {
  id: "practice", type: "stroke", pressure: true, width: 4, color: "#312b46",
  points: [20, 20, 0.25, 440, 320, 0.75],
};
const shape: ShapeItem = {
  id: "shape", type: "shape", kind: "rect", x1: 0, y1: 0, x2: 80, y2: 80, color: "#312b46", width: 3, fill: false,
};

describe("Practice from this", () => {
  it("accepts one picture or a sketch, including a group of strokes and ordinary shapes", () => {
    expect(canPracticeCopy([picture])).toBe(true);
    expect(canPracticeCopy([line])).toBe(true);
    expect(canPracticeCopy([line, { ...line, id: "other" }, shape])).toBe(true);
    expect(canPracticeCopy([])).toBe(false);
    expect(canPracticeCopy([picture, line])).toBe(false);
    expect(canPracticeCopy([picture, { ...picture, id: "other" }])).toBe(false);
  });

  it("rejects unpickable artwork and layout objects even as part of a sketch", () => {
    expect(canPracticeCopy([{ ...picture, hidden: true }])).toBe(false);
    expect(canPracticeCopy([line, { ...shape, locked: true }])).toBe(false);
    expect(canPracticeCopy([{ ...shape, panel: { radius: 0 } }])).toBe(false);
    expect(canPracticeCopy([{ ...shape, kind: "line", connector: { route: "straight", heads: "none" } }])).toBe(false);
    const frame = { ...shape, frame: "Scene 1" };
    expect(canPracticeCopy([line, frame])).toBe(false);
  });

  it("keeps two traces at the reference scale beside it, preserving pressure with new identities", () => {
    const box = Object.freeze({ minX: 30, minY: -60, maxX: 240, maxY: 90 });
    Object.freeze(line.points);
    const [a, b] = practiceInk([line, line], box, 1, 1000, 800);
    expect(a.type).toBe("stroke");
    expect(a.points[0]).toBeGreaterThan(240);
    expect(a.points[3] - a.points[0]).toBeCloseTo(210);
    expect(a.points.slice(1, 3)).toEqual([-60, 0.25]);
    expect(a.points.slice(4)).toEqual([90, 0.75]);
    expect(a).toMatchObject({ width: 2, color: line.color, pressure: true });
    expect(a.id).not.toBe(line.id);
    expect(b.id).not.toBe(a.id);
    expect(b.points).toEqual(a.points);
    expect(b.points).not.toBe(a.points);
    expect(practiceInk([], box, 1, 1000, 800)).toEqual([]);
  });

  it("keeps ink usable beside a tiny dot and within a narrow viewport beside a huge reference", () => {
    const [small] = practiceInk([line], { minX: 0, minY: 0, maxX: 1, maxY: 1 }, 1, 320, 600);
    expect(small.width).toBeGreaterThanOrEqual(1);
    const [large] = practiceInk([line], { minX: 0, minY: -2000, maxX: 9000, maxY: 2000 }, 2, 320, 600);
    expect(large.points[0]).toBeGreaterThan(9000);
    expect((large.points[3] - large.points[0]) * 2).toBeLessThan(320);
    expect((large.points[3] - large.points[0]) / (large.points[4] - large.points[1])).toBeCloseTo(1.4);
  });
});
