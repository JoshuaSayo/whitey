import { describe, expect, it } from "vitest";
import { followTargets } from "./connectors";
import { planTidy } from "./tidy";
import type { Item, NoteItem, Panel, ShapeItem } from "./types";

const note = (id: string, x: number, y: number, w = 40, h = 20): NoteItem => ({
  id, type: "note", x, y, w, h, text: id, color: "#ffeaaa", fontSize: 14,
});
const line: ShapeItem = {
  type: "shape", id: "line", kind: "arrow", width: 2, fill: false, color: "#332211",
  x1: 0, x2: 0, y1: 0, y2: 0, connector: { from: "a", to: "b", route: "straight", heads: "end" },
};
const all = (items: readonly Item[]) => planTidy(items, new Set(items.map(i => i.id)));

describe("Tidy Up", () => {
  const items = [note("b", 80, 5, 20, 10), note("a", -20, 45), note("c", 50, 80, 10, 30)];

  it.each([
    ["left", -20, -20, -20],
    ["center", 30, 20, 35],
    ["right", 80, 60, 90],
  ] as const)("aligns %s across the selection without changing height or layer order", (mode, b, a, c) => {
    expect(all(items).arrange(mode)).toEqual([
      { ...items[0], x: b }, { ...items[1], x: a }, { ...items[2], x: c },
    ]);
    expect(items.map(i => i.x)).toEqual([80, -20, 50]);
  });

  it("orders a row by x, centering different heights with a gap measured edge to edge", () => {
    const row = all(items).arrange("row", 6);
    expect(row).toMatchObject([{ x: 42, y: 15 }, { x: -20, y: 10 }, { x: 26, y: 5 }]);
    expect(all(row).arrange("row", 6)).toBe(row);
  });

  it("uses top to bottom order in a column and allows touching edges", () => {
    expect(all(items).arrange("column", 0)).toMatchObject([
      { x: -10, y: 5 }, { x: -20, y: 15 }, { x: -5, y: 35 },
    ]);
  });

  it("packs a ragged grid in reading order with enough room for the widest and tallest cells", () => {
    const grid = all(items).arrange("grid", 10, 2);
    expect(grid).toMatchObject([{ x: 30, y: 10 }, { x: -20, y: 5 }, { x: -5, y: 35 }]);
    expect(all(grid).arrange("grid", 10, 2)).toBe(grid);
  });

  it("uses rotated bounds and keeps the unselected layers and the offsets within a partial group", () => {
    const board: Item[] = [
      note("a", 0, 0), { ...note("b", 100, 25), groupId: "g" },
      { ...note("c", 80, 50), groupId: "g", rot: Math.PI / 2 }, note("loose", -500, 20),
    ];
    const plan = planTidy(board, new Set(["a", "b"]));
    expect(plan.count).toBe(2);
    const result = plan.arrange("left");
    expect(result).toMatchObject([{ x: 0 }, { x: 10, y: 25 }, { x: -10, y: 50 }, { x: -500 }]);
    expect(result[3]).toBe(board[3]);
  });

  it("never tears off a locked or hidden group member, even when it was omitted from selection", () => {
    const board: Item[] = [
      { ...note("a", -100, 0), groupId: "g" }, { ...note("b", 50, 0), groupId: "g", locked: true },
      { ...note("h", -300, 0), hidden: true }, note("c", 5, 50), note("d", 50, 100),
    ];
    const result = planTidy(board, new Set(["a", "h", "c", "d"])).arrange("left");
    expect(result).toEqual([...board.slice(0, 4), { ...board[4], x: 5 }]);
  });

  it("moves ink immutably, keeping the original pressure samples", () => {
    const board: Item[] = [
      note("a", 10, 0),
      { type: "stroke", id: "s", points: [30, 5, .3, 40, 7, .9], color: "#332211", width: 2, pressure: true },
    ];
    expect(all(board).arrange("left")[1]).toMatchObject({ points: [12, 5, .3, 22, 7, .9] });
    expect(board[1]).toMatchObject({ points: [30, 5, .3, 40, 7, .9] });
  });

  it("reflows attached endpoints for the preview instead of assigning the arrow its own cell", () => {
    const board = followTargets([note("a", 0, 0), note("b", 90, 40), line]);
    const plan = all(board);
    expect(plan.count).toBe(2);
    expect(plan.arrange("row", 20)).toMatchObject([
      { x: 0, y: 0 }, { x: 60, y: 0 }, { x1: 40, y1: 10, x2: 60, y2: 10, connector: line.connector },
    ]);
    expect(planTidy(board, new Set(["a", "b"])).arrange("row", 20)[2]).toMatchObject({ x2: 60, y2: 10 });
  });

  it("keeps a locked connector and both targets fixed while tidying the remaining items", () => {
    const board = followTargets([
      note("a", 0, 0), note("b", 90, 40), { ...line, locked: true }, note("c", 60, 60), note("d", 70, 80),
    ]);
    const result = all(board).arrange("left");
    expect(result).toEqual([...board.slice(0, 4), { ...board[4], x: 60 }]);
  });

  it("skips stale, single-unit and invalid edits", () => {
    expect(planTidy(items, new Set(["a", "missing"])).arrange("grid")).toBe(items);
    expect(planTidy(items, new Set()).arrange("column")).toBe(items);
    expect(all(items).arrange("grid", 5, 0)).toBe(items);
    expect(all(items).arrange("row", NaN)).toBe(items);
  });

  it("moves a folded mind map with its root without measuring the hidden branch", () => {
    const board = followTargets([
      note("a", 0, 0), { ...note("b", 100, 0), topic: { order: 0, folded: true } },
      { ...note("c", -100, 10), topic: { order: 1, parent: "b" } },
    ]);
    const plan = planTidy(board, new Set(["a", "b"]));
    expect(plan.arrange("left")).toMatchObject([{ x: 0 }, { x: 0 }, { x: -200 }]);
  });

  it("never drags an unselected second panel along through a group that spans the two panels", () => {
    const panel: Panel = { ...line, id: "p", kind: "rect", connector: undefined, panel: { radius: 0 },
      x1: 102, y1: 2, x2: 198, y2: 98 };
    const board = followTargets([
      note("a", 0, 0), panel, { ...note("b", 130, 10), panelId: "p", groupId: "g" },
      { ...panel, id: "q", x1: 300, x2: 400 }, { ...note("c", 310, 10), panelId: "q", groupId: "g" },
    ]);
    const plan = planTidy(board, new Set(["a", "p"]));
    expect(plan.count).toBe(1);
    expect(plan.arrange("left")).toBe(board);
  });

  it("keeps clipped artwork with its panel, including artwork grouped with another item", () => {
    const panel: Panel = { ...line, id: "p", kind: "rect", connector: undefined, panel: { radius: 0 },
      x1: 102, y1: 2, x2: 198, y2: 98 };
    const board = followTargets([
      note("a", 0, 0), panel, { ...note("clipped", 60, 25), panelId: "p", groupId: "g" },
      { ...note("b", 115, 20), groupId: "g" },
    ]);
    const plan = planTidy(board, new Set(["a", "p"]));
    expect(plan.count).toBe(2);
    expect(plan.arrange("left")).toMatchObject([{ x: 0 }, { x1: 2 }, { x: -40, panelId: "p" }, { x: 15 }]);
    expect(planTidy(board, new Set(["a", "clipped"])).arrange("left")).toBe(board);
  });
});
