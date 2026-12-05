import { describe, expect, it } from "vitest";
import { MAX_ZOOM, MIN_ZOOM, pinchView, screenToWorld } from "./camera";

describe("pinchView", () => {
  const start = { x: 100, y: 50, zoom: 1 };

  it("keeps the world point under the fingers' midpoint while zooming", () => {
    const a0 = { x: 100, y: 200 };
    const b0 = { x: 300, y: 200 };
    const before = screenToWorld(start, 200, 200);
    const v = pinchView(start, a0, b0, { x: 0, y: 200 }, { x: 400, y: 200 });
    expect(v.zoom).toBeCloseTo(2);
    const after = screenToWorld(v, 200, 200);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("pans when both fingers move together", () => {
    const v = pinchView(start, { x: 100, y: 100 }, { x: 200, y: 100 }, { x: 130, y: 140 }, { x: 230, y: 140 });
    expect(v.zoom).toBeCloseTo(1);
    expect(v.x).toBeCloseTo(start.x - 30);
    expect(v.y).toBeCloseTo(start.y - 40);
  });

  it("clamps the zoom and survives fingers on the same spot", () => {
    const p = { x: 50, y: 50 };
    const tiny = pinchView(start, { x: 0, y: 0 }, { x: 1000, y: 0 }, p, p);
    expect(tiny.zoom).toBe(MIN_ZOOM);
    const huge = pinchView(start, p, { x: 51, y: 50 }, { x: 0, y: 0 }, { x: 5000, y: 0 });
    expect(huge.zoom).toBe(MAX_ZOOM);
    expect(Number.isFinite(huge.x) && Number.isFinite(huge.y)).toBe(true);
  });
});
