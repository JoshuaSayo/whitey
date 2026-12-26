import { describe, expect, it } from "vitest";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { balloonFrom, balloonFromLine } from "./drawn-balloon";
import { flipItem, pointInPolygon } from "./geometry";
import { letterHeight, lettering, readLetter, wordRoom, type Balloon } from "./lettering";
import { ownContour, ownRoom } from "./own-balloon";
import { pasteStyle } from "./style";
import type { Item, OwnBalloon, StrokeItem, Vec } from "./types";

/** A lumpy round drawn from one angle to another. */
const lumpy = (from: number, to: number, r = 100): Vec[] =>
  Array.from({ length: 90 }, (_, i) => {
    const a = from + ((to - from) * i) / 89, k = r * (1 + 0.12 * Math.sin(5 * a));
    return { x: 300 + 1.6 * k * Math.cos(a), y: 200 + k * Math.sin(a) };
  });
const stroke = (p: Vec[], more = {}): StrokeItem => ({ id: "s", type: "stroke", color: "#d9435a", width: 4, pressure: false, points: p.flatMap((v) => [v.x, v.y, 0.5]), ...more });
const rect = { id: "r", type: "shape", kind: "rect", x1: 0, y1: 0, x2: 200, y2: 100, color: "#222222", width: 3, fill: false } as const;
const flat = (p: Vec[]) => p.flatMap((v) => [v.x, v.y]);
const L: OwnBalloon = { points: [0, 0, 1, 0, 1, 0.4, 0.4, 0.4, 0.4, 1, 0, 1], tall: 1 };

describe("balloons in a form of her own", () => {
  it("takes closed lines and shapes, and nothing else", () => {
    expect(balloonFrom(stroke(lumpy(0, 2 * Math.PI)))?.box.maxX).toBeGreaterThan(440);
    expect(balloonFrom(stroke(lumpy(0, Math.PI)))).toBeNull();
    expect(balloonFrom(stroke(lumpy(0, 2 * Math.PI), { highlight: true }))).toBeNull();
    expect(balloonFrom(rect)?.own.tall).toBe(0.5);
    expect(balloonFrom({ ...rect, kind: "ellipse" })).not.toBeNull();
    expect(balloonFrom({ ...rect, kind: "line" })).toBeNull();
    expect(balloonFrom({ ...rect, panel: { radius: 0 } })).toBeNull();
    expect(balloonFrom({ ...rect, frame: "Act 1" })).toBeNull();
  });
  it("cuts off ends that cross, and joins an open line only when asked", () => {
    const over = [{ x: 520, y: 140 }, ...lumpy(0, 2 * Math.PI), { x: 530, y: 260 }];
    expect(balloonFromLine(over)!.box.maxX).toBeLessThan(500);
    expect(balloonFromLine(lumpy(0, 1.5 * Math.PI))).toBeNull();
    expect(balloonFromLine(lumpy(0, 1.5 * Math.PI), true)).not.toBeNull();
  });
  it("refuses what has no room for words", () => {
    expect(balloonFromLine([{ x: 0, y: 0 }, { x: 50, y: 1 }, { x: 100, y: 0 }, { x: 200, y: 2 }, { x: 0, y: 1 }], true)).toBeNull();
    expect(balloonFromLine([{ x: 5, y: 5 }], true)).toBeNull();
    expect(balloonFromLine(Array(50).fill({ x: 5, y: 5 }), true)).toBeNull();
  });
  it("puts the words inside, also in a form with a bite out of it", () => {
    for (const own of [L, balloonFrom(stroke(lumpy(0, 2 * Math.PI)))!.own]) {
      const r = ownRoom(own)!;
      for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0, 0.5])
        expect(pointInPolygon(0.5 + r.x + u * r.w * 0.99, 0.5 + r.y + v * r.h * 0.99, [...own.points])).toBe(true);
    }
    expect(ownRoom(L)!.w * ownRoom(L)!.h).toBeCloseTo(0.4, 1);
  });
  it("draws the tail to its tip from the near side, and none when the tip is inside", () => {
    const own = balloonFrom(rect)!.own;
    const plain = ownContour(own, 200, 100, { x: 10, y: 10 });
    expect(plain).toHaveLength(4);
    for (const tip of [{ x: 0, y: 90 }, { x: -170, y: 0 }, { x: 130, y: -80 }]) {
      const out = ownContour(own, 200, 100, tip);
      expect(out).toContainEqual(tip);
      // Every corner away from the tail is still there, and the middle is still filled.
      expect(plain.filter((c) => out.some((p) => p.x === c.x && p.y === c.y)).length).toBeGreaterThanOrEqual(3);
      expect(pointInPolygon(0, 0, flat(out))).toBe(true);
      expect(pointInPolygon(tip.x * 0.85, tip.y * 0.85, flat(out))).toBe(true);
    }
  });
  it("keeps its form until the words need more height", () => {
    const t = { type: "text", id: "t", x: 0, y: 0, w: 200, h: 100, text: "Hi", color: "#222222", fontSize: 20, letter: { ...lettering("own"), own: L } } as Balloon;
    expect(letterHeight(t, 26)).toBe(200);
    expect(letterHeight(t, 400)).toBeGreaterThan(400 / wordRoom(t.letter).h);
  });
  it("is saved, flips, and keeps its form when a style is pasted", () => {
    const t = { type: "text", id: "t", x: 0, y: 0, w: 200, h: 200, text: "Hi", color: "#222222", fontSize: 20, letter: { ...lettering("own"), own: L } } as Balloon;
    const back = parseDocument(serializeDocument({ ...createDocument(), items: [t] })).doc.items[0] as Balloon;
    expect(back.letter.own).toEqual(L);
    const once = flipItem(t, "x", 100) as Balloon;
    expect(once.letter.own!.points.slice(0, 4)).toEqual([1, 0, 0, 0]);
    expect((flipItem(t, "y", 100) as Balloon).letter.own!.points.slice(0, 4)).toEqual([0, 1, 1, 1]);
    const other = { ...t, id: "o", letter: { ...lettering("own"), paper: "#ffeeaa", own: balloonFrom(rect)!.own } } as Item;
    expect((pasteStyle(t, [other as Balloon]) as Balloon).letter).toMatchObject({ paper: "#ffeeaa", own: L });
  });
  it("keeps the words of a balloon whose form is damaged", () => {
    for (const own of [undefined, { points: [0, 0, 1], tall: 1 }, { points: L.points, tall: "x" }, { points: [0, 0, 9, 9, 1, 1], tall: 1 }, { points: [0, 0, 1, 0, 0.5, 0.001], tall: 1 }])
      expect(readLetter({ kind: "own", own })).toMatchObject({ kind: "speech" });
  });
});
