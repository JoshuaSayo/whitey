import { describe, expect, it } from "vitest";
import { itemBBox } from "./geometry";
import { asPanel } from "./panels";
import { mostCopies, planRepeat, repeatItems } from "./repeat";
import type { Item, ShapeItem, StrokeItem } from "./types";

const box = (id: string, x1: number, y1: number, x2: number, y2: number): ShapeItem => ({
  id, type: "shape", kind: "rect", x1, y1, x2, y2, color: "#222222", width: 0, fill: true, paint: "#ffcc00",
});
const tile = { minX: 0, minY: 0, maxX: 20, maxY: 10 };
const area = (minX: number, minY: number, maxX: number, maxY: number) => ({ minX, minY, maxX, maxY });

describe("repeat a pattern", () => {
  it("continues from the drawing in every direction", () => {
    const plan = planRepeat(tile, area(-30, -20, 50, 30), "grid", 5, 100)!;
    expect(plan.includesOriginal).toBe(true);
    expect(plan.offsets).toHaveLength(8);
    expect(plan.offsets).toContainEqual({ x: -25, y: -15 });
    expect(plan.offsets).toContainEqual({ x: 25, y: 15 });
    expect(plan.offsets).not.toContainEqual({ x: 0, y: 0 });
  });
  it("starts at the corner of an area elsewhere and leaves the drawing out", () => {
    const plan = planRepeat(tile, area(100, 200, 145, 225), "grid", 5, 100)!;
    expect(plan.includesOriginal).toBe(false);
    expect(plan.offsets).toEqual([{ x: 100, y: 200 }, { x: 125, y: 200 }, { x: 100, y: 215 }, { x: 125, y: 215 }]);
  });
  it("staggers every other row by half a step", () => {
    const plan = planRepeat(tile, area(100, 0, 145, 40), "brick", 5, 100)!;
    expect([...new Set(plan.offsets.filter((o) => o.y === 15).map((o) => o.x))]).toEqual([112.5]);
    expect(plan.offsets.filter((o) => o.y === 30).map((o) => o.x)).toEqual([100, 125]);
  });
  it("refuses more copies than a board can take, without listing them", () => {
    expect(planRepeat({ minX: 0, minY: 0, maxX: 0.01, maxY: 0.01 }, area(0, 0, 1e6, 1e6), "grid", 0, 2000)).toBeNull();
    expect(planRepeat(tile, area(0, 0, 1000, 1000), "grid", 0, 50)).toBeNull();
    const long: StrokeItem = { id: "s", type: "stroke", color: "#222222", width: 2, pressure: false, points: new Array(9000).fill(0) };
    expect(mostCopies([long])).toBeLessThan(mostCopies([box("a", 0, 0, 1, 1)]) / 5);
  });
  it("covers a panel to its edges, without copies nobody can see", () => {
    const panel = { ...asPanel(box("p", 100, 0, 300, 200)), panel: { radius: 0, outline: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }] } };
    const plan = planRepeat(tile, itemBBox(panel), "brick", 5, 1000, panel)!;
    // Staggered rows start half outside, behind the panel's edge.
    expect(plan.offsets.some((o) => o.x < 100)).toBe(true);
    // The cut-off corner stays empty.
    expect(plan.offsets.some((o) => o.x > 250 && o.y > 150)).toBe(false);
  });
  it("makes one group just above the drawing, clipped to the panel", () => {
    const panel = asPanel(box("p", 100, 0, 200, 100));
    const items: Item[] = [panel, box("a", 0, 0, 20, 10), box("top", 0, 0, 5, 5)];
    const plan = planRepeat(tile, area(100, 0, 200, 100), "grid", 5, 1000, panel)!;
    const { items: next, pattern } = repeatItems(items, new Set(["a"]), plan, panel);
    const copies = next.filter((it) => pattern.includes(it.id));
    expect(copies).toHaveLength(plan.offsets.length);
    expect(new Set(copies.map((it) => it.groupId)).size).toBe(1);
    expect(copies.every((it) => it.panelId === "p")).toBe(true);
    expect(next.at(-1)!.id).toBe("top");
    expect(next[1]).toBe(items[1]);
    expect(new Set(next.map((it) => it.id)).size).toBe(next.length);
  });
  it("takes the drawing into the group when the pattern grows around it", () => {
    const items: Item[] = [box("a", 0, 0, 20, 10)];
    const plan = planRepeat(tile, area(0, 0, 45, 10), "grid", 5, 100)!;
    const { items: next, pattern } = repeatItems(items, new Set(["a"]), plan);
    expect(pattern[0]).toBe("a");
    expect(next[0].groupId).toBe(next[1].groupId);
    expect(items[0].groupId).toBeUndefined();
  });
});
