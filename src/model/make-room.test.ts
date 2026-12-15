import { describe, expect, it } from "vitest";
import { followTargets } from "./connectors";
import { planMakeRoom } from "./make-room";
import type { Item, NoteItem, Panel, ShapeItem, StrokeItem } from "./types";

const note = (id: string, x: number, y: number): NoteItem => ({
  id, type: "note", x, y, w: 60, h: 40, color: "#ffeaaa", text: id, fontSize: 16,
});
const frame: ShapeItem = {
  id: "f", type: "shape", frame: "Plan", kind: "rect", color: "#7153be",
  width: 2, fill: false, x1: 0, y1: 100, x2: 220, y2: 360,
};
const line: ShapeItem = {
  ...frame, id: "line", frame: undefined, kind: "arrow",
  connector: { from: "a", to: "b", heads: "end", route: "straight", label: "Next" },
};
const ink: StrokeItem = {
  id: "s", type: "stroke", points: [80, 180, .3, 122, 200, .9],
  color: "#352123", width: 2, pressure: true,
};

describe("Make Room", () => {
  it("previews from the same immutable snapshot, moving whole strokes on the far side only", () => {
    const board = [note("a", 0, 0), ink, note("b", 140, 250)];
    const plan = planMakeRoom(board);
    const down = plan.preview("y", 178, 50);
    expect(down.items).toEqual([board[0], { ...ink, points: [80, 230, .3, 122, 250, .9] }, note("b", 140, 300)]);
    expect(down.items[0]).toBe(board[0]);
    const right = plan.preview("x", 90, 20);
    expect(right.items).toEqual([board[0], ink, note("b", 160, 250)]);
    expect(right.items[1]).toBe(ink);
    expect(ink.points).toEqual([80, 180, .3, 122, 200, .9]);
    expect(board[2]).toMatchObject({ y: 250, x: 140 });
  });

  it("keeps groups spanning panels intact and measures visible bleed only", () => {
    const panel: Panel = { ...frame, id: "p", panel: { radius: 5 }, frame: undefined };
    const art = { ...note("clip", 20, 20), panelId: "p", groupId: "g" };
    const board = followTargets([panel, art, { ...ink, groupId: "g" }]);
    expect(planMakeRoom(board).preview("y", 90, 25).items).toMatchObject([
      { y1: 125, y2: 385 }, { y: 45, panelId: "p" }, { points: [80, 205, .3, 122, 225, .9] },
    ]);
    const visible = followTargets([panel, { ...art, bleed: true }, { ...ink, groupId: "g" }]);
    expect(planMakeRoom(visible).preview("y", 90, 25).items).toBe(visible);
  });

  it("moves a folded branch with its map, even when hidden children extend across the divider", () => {
    const board = followTargets([
      { ...note("root", 130, 70), topic: { order: 0, folded: true } },
      { ...note("child", 10, 60), topic: { order: 1, parent: "root" } },
    ]);
    expect(planMakeRoom(board).preview("x", 100, 25).items).toMatchObject([{ x: 155 }, { x: 35 }]);
  });

  it("pins whole sets with locked or hidden members and refuses to cover protected items", () => {
    const board: Item[] = [
      { ...ink, groupId: "g" }, { ...note("lock", 10, 210), groupId: "g", locked: true },
      { ...note("h", 0, 40), groupId: "h", hidden: true }, { ...note("sibling", 230, 60), groupId: "h" },
      note("moving", 10, 60),
    ];
    const plan = planMakeRoom(board);
    const collision = plan.preview("y", 50, 120);
    expect(collision.items).toBe(board);
    expect(collision.error).toMatch(/overlap/i);
    const safe = plan.preview("y", 50, 110);
    expect(safe.items).toEqual([...board.slice(0, 4), note("moving", 10, 170)]);
  });

  it("recomputes attached arrows across the gap and preserves labels", () => {
    const board = followTargets([note("a", 0, 0), note("b", 0, 180), line]);
    expect(planMakeRoom(board).preview("y", 100, 80).items).toMatchObject([
      { y: 0 }, { y: 260 }, { x1: 30, y1: 40, x2: 30, y2: 260, connector: line.connector },
    ]);
    const pinned = followTargets([board[0], board[1], { ...line, locked: true }, note("free", 300, 200)]);
    expect(planMakeRoom(pinned).preview("y", 100, 80).items).toEqual([...pinned.slice(0, 3), note("free", 300, 280)]);
  });

  it("keeps frames whole on the board, but grows the selected frame without moving external art", () => {
    const board = [frame, { ...ink, frameId: "f" }, { ...note("b", 110, 280), frameId: "f" }, note("other", 300, 200)];
    expect(planMakeRoom(board).preview("y", 90, 30).items).toMatchObject([
      { y1: 130, y2: 390 }, { points: [80, 210, .3, 122, 230, .9] }, { y: 310 }, { y: 230 },
    ]);
    const plan = planMakeRoom(board, "f");
    expect(plan.preview("y", 220, 60).items).toMatchObject([
      { y1: 100, y2: 420 }, board[1], { y: 340, frameId: "f" }, board[3],
    ]);
    expect(plan.preview("x", 90, 100).items).toBe(board);
    expect(planMakeRoom(board, "missing").preview("x", 50, 50).items).toBe(board);
  });

  it("pins a group spanning the scope boundary and does not resize a locked frame", () => {
    const board: Item[] = [frame, { ...ink, frameId: "f", groupId: "g" }, { ...note("other", 310, 240), groupId: "g" }];
    expect(planMakeRoom(board, "f").preview("y", 130, 10).items).toBe(board);
    const locked: Item[] = [{ ...frame, locked: true }, { ...ink, frameId: "f" }];
    expect(planMakeRoom(locked, "f").preview("y", 130, 10).items).toBe(locked);
  });

  it("skips empty layouts, invalid distances and dividers with nothing beyond them", () => {
    const board = [note("a", 0, 0)];
    const plan = planMakeRoom(board);
    for (const gap of [0, -5, NaN, Infinity, 10001]) expect(plan.preview("x", 0, gap).items).toBe(board);
    expect(plan.preview("x", NaN, 50).items).toBe(board);
    expect(plan.preview("y", 50, 100).items).toBe(board);
    expect(planMakeRoom([]).preview("y", 0, 100).items).toHaveLength(0);
  });

  it("suggests a clear space between two rows instead of drawing through the first row", () => {
    const board = [{ ...note("a", 0, 0), h: 190 }, note("b", 100, 210)];
    const plan = planMakeRoom(board);
    expect(plan.suggest("y")).toBe(200);
    expect(plan.preview("y", 200, 15).items).toEqual([board[0], note("b", 100, 225)]);
  });

  it("treats a free connector end like a mark without detaching the anchored end", () => {
    const board = followTargets([note("a", 0, 0), {
      ...line, x2: 30, y2: 170, connector: { ...line.connector!, to: undefined },
    }]);
    expect(planMakeRoom(board).preview("y", 100, 30).items).toMatchObject([
      board[0], { y1: 40, y2: 200, connector: { from: "a", label: "Next" } },
    ]);
  });

  it("checks stationary members of a straddling group, including on a large board", () => {
    const board = [
      { ...note("above", 0, 0), groupId: "g" }, { ...note("below", 0, 300), groupId: "g" },
      ...Array.from({ length: 2400 }, (_, i) => note("n" + i, (i % 100) * 100, 200 + Math.floor(i / 100) * 100)),
    ];
    const plan = planMakeRoom(board);
    expect(plan.preview("y", 100, 100).items).toBe(board);
    const moved = plan.preview("y", 100, 50);
    expect(moved.moved).toBe(2400);
    expect(moved.items.at(-1)).toMatchObject({ x: 9900, y: 2550 });
  });

  it("keeps a frame containing a locked note still and protects hidden art in both scopes", () => {
    const board = followTargets([
      frame, { ...note("pinned", 80, 280), frameId: "f", locked: true, hidden: true },
      { ...note("member", 80, 180), frameId: "f" }, note("other", 320, 180),
    ]);
    expect(planMakeRoom(board).preview("y", 95, 30).items).toEqual([...board.slice(0, 3), note("other", 320, 210)]);
    expect(planMakeRoom(board, "f").preview("y", 160, 100).items).toBe(board);
    const free = board.slice(1).map(it => ({ ...it, frameId: undefined }));
    expect(planMakeRoom(free).preview("y", 160, 100).items).toBe(free);
  });

  it("blocks a free arrow end that would land on a locked note", () => {
    const board = followTargets([note("a", 0, 0), {
      ...line, x2: 30, y2: 170, connector: { ...line.connector!, to: undefined },
    }, { ...note("protected", 0, 220), locked: true }]);
    expect(planMakeRoom(board).preview("y", 100, 60).items).toBe(board);
    expect(planMakeRoom(board).preview("y", 100, 15).items[1]).toMatchObject({ y2: 185 });
  });

  it("detects a locked connector rerouting even when neither anchor moves", () => {
    const board = followTargets([note("a", 0, 200), note("b", 360, 200), {
      ...line, locked: true, connector: { ...line.connector!, route: "elbow" },
    }, note("moving", 130, 0)]);
    const result = planMakeRoom(board).preview("y", -1, 200);
    expect(result.items).toBe(board);
    expect(result.error).toMatch(/locked|overlap/i);
  });
});
