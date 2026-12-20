import { describe, expect, it } from "vitest";
import { bboxIntersects } from "./geometry";
import type { BBox, Vec } from "./types";
import { suggestPlacement } from "./placement";

function box(x: number, y: number, w: number, h: number): BBox {
  return { minX: x, minY: y, maxX: x + w, maxY: y + h };
}
const screen = box(-450, -300, 900, 600);
const bounds = box(1000, 600, 160, 120);
const placed = (p: Vec) => box(p.x - 80, p.y - 60, 160, 120);

describe("Placing a saved section", () => {
  it("keeps repeated copies separate without moving existing work", () => {
    const occupied: BBox[] = [];
    for (let i = 0; i < 4; i++) {
      const point = suggestPlacement(bounds, occupied, screen);
      expect(point).not.toBeNull();
      const next = placed(point!);
      expect(occupied.some(existing => bboxIntersects(existing, next))).toBe(false);
      expect(next.minX).toBeGreaterThanOrEqual(screen.minX);
      expect(next.maxX).toBeLessThanOrEqual(screen.maxX);
      expect(next.minY).toBeGreaterThanOrEqual(screen.minY);
      expect(next.maxY).toBeLessThanOrEqual(screen.maxY);
      occupied.push(next);
    }
  });

  it("centers an empty view regardless of where the source lived", () => {
    expect(suggestPlacement(bounds, [box(-3000, 0, 40, 60)], screen)).toEqual({ x: 0, y: 0 });
    expect(suggestPlacement(bounds, [], box(-60, 20, 160, 120))).toEqual({ x: 20, y: 80 });
  });

  it("uses a narrow gap when only the corners fit", () => {
    const occupied = [box(-289, -300, 578, 600), box(-450, -179, 900, 358)];
    const point = suggestPlacement(bounds, occupied, screen);
    expect(point).not.toBeNull();
    const next = placed(point!);
    expect(occupied.some(existing => bboxIntersects(existing, next))).toBe(false);
    expect(Math.abs(point!.x)).toBeLessThanOrEqual(370);
    expect(Math.abs(point!.y)).toBeLessThanOrEqual(240);
  });

  it("returns no suggestion when the copy won't fit or would have to cover existing work", () => {
    expect(suggestPlacement(bounds, [screen], screen)).toBeNull();
    expect(suggestPlacement(bounds, [], box(0, 0, 320, 119))).toBeNull();
    expect(suggestPlacement(bounds, [], box(0, 0, 159, 320))).toBeNull();
    expect(suggestPlacement(bounds, [box(-290, -300, 580, 600)], screen)).toBeNull();
  });

  it("finds narrow horizontal gaps even when many marks share the same edges", () => {
    const occupied = Array.from({ length: 300 }, (_, i) =>
      i % 2 ? box(-450, -300, 900, 270) : box(-450, 90.01, 900, 210));
    const point = suggestPlacement(bounds, occupied, screen);
    expect(point).not.toBeNull();
    expect(occupied.some(existing => bboxIntersects(existing, placed(point!)))).toBe(false);
  });

  it("finds free space on a dense board without rearranging the occupied boxes", () => {
    const occupied = Object.freeze(Array.from({ length: 20000 }, (_, i) => box(-i % 450, -i % 590, 5, 610)));
    const point = suggestPlacement(bounds, occupied, screen);
    expect(point).not.toBeNull();
    expect(point!.x).toBeGreaterThan(85);
    expect(point!.y).toBe(0);
    expect(placed(point!).maxX).toBeLessThanOrEqual(screen.maxX);
  });
});
