import { describe, expect, it } from "vitest";
import { aidProjector, mirrorInk, moveHandle, newRuler, fadeStrength, type Ruler } from "./aids";
const origin = { x: 0, y: 0 };
const p = (x: number, y: number) => ({ x, y });
describe("drawing aids in board coordinates", () => {
  it("mirrors across any axis without mutating the original or changing pressure", () => {
    const axis = { ...newRuler("symmetry", origin, 100), a: origin, b: p(10, 10) };
    const ink = Object.freeze([5, 2, 0.3, 9, 8, 0.7]);
    const twin = mirrorInk(axis, ink, 1)!;
    expect(twin[0]).toBeCloseTo(2);
    expect(twin[1]).toBeCloseTo(5);
    expect(twin[2]).toBe(0.3);
    expect(twin[5]).toBe(0.7);
    expect(mirrorInk(axis, [0, 0, 0.4, 15, 15, 0.2], 1)).toBeUndefined();
    expect(mirrorInk({ ...axis, b: origin }, ink, 1)).toBeUndefined();
  });
  it("moves the whole axis from its middle and prevents a collapsed guide", () => {
    const axis = newRuler("symmetry", origin, 100);
    const next = moveHandle(axis, "c", p(50, 40), 1);
    expect(next.a).toEqual(p(axis.a.x + 50, axis.a.y + 40));
    expect(next.b).toEqual(p(axis.b.x + 50, axis.b.y + 40));
    expect(moveHandle(axis, "b", axis.a, 1)).toBe(axis);
  });
  it("lets the artist aim at either vanishing point while keeping their horizon level", () => {
    const perspective: Ruler = { ...newRuler("perspective", origin, 100), a: p(-100, 0), b: p(100, 0) };
    const moved = moveHandle(perspective, "a", p(-80, -40), 1);
    expect(moved.b.y).toBe(-40);
    const snap = aidProjector(perspective, p(0, 100), 1)!;
    const left = snap(p(-48, 52));
    expect(left.x).toBeCloseTo(-48);
    expect(left.y).toBeCloseTo(52);
    const right = aidProjector(perspective, p(0, 100), 1)!(p(52, 52));
    expect(right.x).toBeCloseTo(50);
    expect(right.y).toBeCloseTo(50);
    expect(aidProjector({ ...perspective, snap: false }, origin, 1)).toBeUndefined();
  });
  it("projects near the edge of an adjustable rotated ellipse without capturing distant marks", () => {
    const oval = { ...newRuler("ellipse", origin, 100), a: origin, b: p(0, 80), c: p(-40, 0) };
    const snap = aidProjector(oval, p(42, 0), 1)!;
    expect(snap(p(41, 0)).x).toBeCloseTo(40, 1);
    expect(snap(p(0, 85)).y).toBeCloseTo(80, 1);
    expect(aidProjector(oval, p(60, 0), 3)).toBeUndefined();
    expect(moveHandle(oval, "a", p(10, 10), 1).b).toEqual(p(10, 90));
  });
  it("finds a point on a bowed curve and clamps its ends", () => {
    const ruler = { ...newRuler("curve", origin, 100), a: origin, b: p(100, 0), c: p(50, 100) };
    const snap = aidProjector(ruler, p(50, 55), 1)!;
    expect(snap(p(50, 55)).y).toBeCloseTo(50, 1);
    expect(snap(p(-16, -4)).x).toBeCloseTo(0, 1);
    expect(snap(p(150, 0)).x).toBeCloseTo(100, 1);
  });
  it("fades gradually, with an undoable floor and no changes to saved opacity", () => {
    expect(fadeStrength(0)).toBe(1);
    expect(fadeStrength(4)).toBeLessThan(1);
    expect(fadeStrength(100)).toBeGreaterThan(0);
    expect(fadeStrength(8)).toBeLessThan(fadeStrength(4));
  });
});
