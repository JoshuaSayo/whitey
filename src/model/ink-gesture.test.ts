import { describe, expect, it } from "vitest";
import { inkIntent } from "./ink-gesture";
import { penControls } from "./pen-controls";
import type { StrokeItem } from "./types";
const mark = (id: string, xy: number[], extra: Partial<StrokeItem> = {}): StrokeItem => ({
  type: "stroke",
  id,
  color: "#000",
  width: 3,
  pressure: true,
  points: xy.flatMap((n, i) => (i % 2 ? [n, 0.5] : [n])),
  ...extra,
});
const scratch = mark("scratch", [0, 0, 104, 8, 0, 20, 110, 26, 0, 38]);
const line = mark("line", [55, -10, 55, 80]);
const ring = mark(
  "ring",
  Array.from({ length: 41 }, (_, i) => [
    55 + 80 * Math.cos((i * Math.PI) / 20),
    34 + 66 * Math.sin((i * Math.PI) / 20),
  ]).flat(),
);
describe("Pen gestures", () => {
  it("stays off in old or damaged settings", () => {
    expect(penControls().gestures).toBe("off");
    expect(penControls(JSON.parse('{"gestures":"true"}')).gestures).toBe("off");
    expect(penControls({ gestures: "stylus" }).gestures).toBe("stylus");
  });
  it("requires real repeated crossings, including sparse vertical and horizontal ink", () => {
    const once = mark("once", [50, 0, 50, 8]);
    expect(inkIntent(scratch, [once, line, scratch], 1)).toEqual({ kind: "erase", ids: ["line"] });
    const turn = (s: StrokeItem) => ({
      ...s,
      points: s.points.map((v, i, p) => (i % 3 === 0 ? p[i + 1] : i % 3 === 1 ? p[i - 1] : v)),
    });
    expect(inkIntent(turn(scratch), [turn(line)], 1)?.ids).toEqual(["line"]);
    expect(inkIntent({ ...scratch, points: scratch.points.slice(0, -3) }, [line], 1)).toBeUndefined();
    expect(inkIntent(scratch, [line], 0.2)).toBeUndefined();
  });
  it("ignores tiny letters, open arcs, empty space and dangerous large actions", () => {
    expect(inkIntent(ring, [line], 0.1)).toBeUndefined();
    expect(inkIntent({ ...ring, points: ring.points.slice(0, 78) }, [line], 1)).toBeUndefined();
    expect(inkIntent(ring, [ring], 1)).toBeUndefined();
    expect(
      inkIntent(
        scratch,
        Array.from({ length: 33 }, (_, i) => ({ ...line, id: "ink" + i })),
        1,
      ),
    ).toBeUndefined();
  });
  it("restricts a loop to loose, visible ink in its own frame", () => {
    const items = [
      line,
      ...[
        { hidden: true },
        { highlight: true },
        { locked: true },
        { panelId: "panel" },
        { groupId: "cat" },
        { frameId: "other" },
      ].map((opts, i) => ({ ...line, ...opts, id: String(i) }) as StrokeItem),
    ];
    expect(inkIntent(ring, items, 1)).toEqual({ kind: "select", ids: ["line"] });
    expect(inkIntent(scratch, items, 1)).toEqual({ kind: "erase", ids: ["line"] });
    expect(inkIntent({ ...ring, frameId: "other" }, items, 1)?.ids).toEqual(["5"]);
    expect(inkIntent({ ...scratch, panelId: "panel" }, items, 1)).toBeUndefined();
  });
});
