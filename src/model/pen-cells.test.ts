import { describe, expect, it } from "vitest";
import { shownCells } from "./formula";
import { fillFromPen, flipWithInk, followCells, lineMove, penCells, penNumbers, readsAsNumber, withCellInk } from "./pen-cells";
import { rotateItem } from "./geometry";
import { addColumn, addRow, dragLine, makeTable, moveLine, removeRow } from "./table";
import type { Item, StrokeItem, TableItem } from "./types";

// Three columns of 120 and rows of 36.8, from 0,0.
const table = (cells: string[][] = [["Day", "Plan", "Cost"], ["Mon", "Pack", ""], ["Tue", "Fly", ""]]): TableItem => {
  const t = makeTable({ id: "t", cells, cols: [120, 120, 120], fontSize: 16, color: "#2e7bd6" }, { x: 0, y: 0 });
  return { ...t, x: 0, y: 0 };
};
/** A stroke through these points. */
const pen = (id: string, ...p: [number, number][]): StrokeItem => ({
  id, type: "stroke", color: "#222222", width: 2, pressure: false, points: p.flatMap(([x, y]) => [x, y, 0.5]),
});
/** Something as tall and wide as a digit, with its middle at x, y. */
const digit = (id: string, x: number, y: number, h = 26) => pen(id, [x - h / 4, y - h / 2], [x + h / 4, y], [x - h / 4, y + h / 2]);
const where = (items: Item[], t: TableItem) => penCells([t, ...items], t).map((c) => [c.at.row, c.at.col, c.ink.map((s) => s.id).join()]);

describe("which cell the pen wrote on", () => {
  const t = table();
  it("keeps the numbers of a column and of a row apart", () => {
    expect(where([digit("a", 280, 55), digit("b", 298, 55), digit("c", 280, 92), digit("d", 150, 92)], t))
      .toEqual([[1, 2, "a,b"], [2, 1, "d"], [2, 2, "c"]]);
  });
  it("keeps a number together when it sticks out of its cell", () => {
    // The first digit is mostly over the line between two columns.
    expect(where([digit("a", 235, 55), digit("b", 252, 55), digit("c", 269, 55)], t)).toEqual([[1, 2, "a,b,c"]]);
    // Taller than the row, and a little low.
    expect(where([digit("a", 280, 60, 50), digit("b", 305, 66, 50)], t)).toEqual([[1, 2, "a,b"]]);
  });
  it("keeps rows apart when the writing is taller than they are", () => {
    const ink = [1, 2, 3].flatMap((row) => [digit(`${row}a`, 270, row * 36.8 + 18, 46), digit(`${row}b`, 296, row * 36.8 + 20, 46)]);
    const tall = table([["", "", ""], ["", "", ""], ["", "", ""], ["", "", ""]]);
    expect(where(ink, tall)).toEqual([[1, 2, "1a,1b"], [2, 2, "2a,2b"], [3, 2, "3a,3b"]]);
  });
  it("splits two numbers that fill their cells and nearly touch", () => {
    const xs = [140, 160, 180, 200, 220, 252, 272, 292, 312];
    const got = where(xs.map((x, i) => digit(String(i), x, 55, 34)), t);
    expect(got).toEqual([[1, 1, "0,1,2,3,4"], [1, 2, "5,6,7,8"]]);
  });
  it("gives the top of a 5, both strokes of a 4 and a decimal point to their number", () => {
    // The bar is above the line at 36.8.
    expect(where([digit("5", 280, 52), pen("bar", [277, 36], [290, 35])], t)).toEqual([[1, 2, "5,bar"]]);
    expect(where([pen("4a", [280, 28], [272, 44], [292, 44]), pen("4b", [288, 34], [286, 66])], t)).toEqual([[1, 2, "4a,4b"]]);
    expect(where([digit("a", 270, 58, 30), pen("dot", [283, 75], [284, 76]), digit("b", 294, 58, 30)], t)).toEqual([[1, 2, "a,dot,b"]]);
  });
  it("leaves out lines across the table, big drawings, highlighter, hidden and locked ink, and ink under the table", () => {
    const line = pen("line", [10, 55], [350, 56]), big = pen("big", [130, 5], [200, 100], [130, 100]);
    expect(where([line, big, { ...digit("h", 280, 55), highlight: true }, { ...digit("l", 280, 55), locked: true }, digit("off", 500, 55)], t)).toEqual([]);
    expect(penCells([digit("under", 280, 55), t], t)).toEqual([]);
  });
  it("takes any brush, and goes by the pen's path when the brush is wide", () => {
    const tip = { tip: `${"a".repeat(64)}.png`, spacing: 0.1, scatter: 1 };
    const wide = { brush: tip, width: 24 };
    const ink = [{ ...digit("a", 280, 55), ...wide }, { ...digit("b", 298, 55), ...wide }, { ...digit("c", 280, 92), ...wide }, { ...digit("d", 150, 92), brush: "watercolor" as const, width: 20 }];
    expect(where(ink, t)).toEqual([[1, 2, "a,b"], [2, 1, "d"], [2, 2, "c"]]);
  });
  it("reads a turned table upright", () => {
    const turned = { ...t, rot: 0.6 };
    const cx = t.w / 2, cy = t.h / 2;
    const ink = [digit("a", 280, 55), digit("b", 298, 55)];
    const [cell, ...rest] = penCells([turned, ...ink.map((s) => rotateItem(s, cx, cy, 0.6))], turned);
    expect(rest).toEqual([]);
    expect(cell.at).toEqual({ row: 1, col: 2 });
    cell.strokes.forEach((s, i) => s.points.forEach((v, n) => expect(v).toBeCloseTo(ink[i].points[n], 5)));
    expect(cell.ink[0].points).not.toEqual(ink[0].points);
  });
});

describe("ink when the table changes", () => {
  const t = table([["Day", "Plan", "Cost"], ["Mon", "", ""], ["Tue", "", ""], ["Wed", "", ""]]);
  const ink = [digit("a", 280, 55), digit("b", 280, 92), digit("c", 280, 129), digit("off", 500, 92)];
  /** Which cell each number is on, by the name in the first column, after a change. */
  const after = (base: TableItem, strokes: Item[], next: TableItem, move?: ReturnType<typeof lineMove>) => {
    const items = [base, ...strokes];
    const out = followCells(items, penCells(items, base), base, next, move);
    return { out, on: penCells(out, next).map((c) => [next.cells[c.at.row][0].text, c.at.col, c.ink.map((s) => s.id).join()]) };
  };
  const home = [["Mon", 2, "a"], ["Tue", 2, "b"], ["Wed", 2, "c"]];
  it("stays beside the same words when rows and columns are added or moved", () => {
    expect(after(t, ink, addRow(t, 1), lineMove("row", "add", 1)).on).toEqual(home);
    expect(after(t, ink, addRow(t, 3), lineMove("row", "add", 3)).on).toEqual(home);
    expect(after(t, ink, addColumn(t, 1), lineMove("col", "add", 1)).on).toEqual(home.map(([day, , id]) => [day, 3, id]));
    expect(after(t, ink, moveLine(t, "row", 1, 1), lineMove("row", "swap", 1, 1)).on).toEqual([home[1], home[0], home[2]]);
    expect(after(t, ink, moveLine(t, "col", 2, -1), lineMove("col", "swap", 2, -1)).on).toEqual(home.map(([day, , id]) => [day, 1, id]));
  });
  it("goes with a deleted row, and with a row or column that is resized", () => {
    const { out, on } = after(t, ink, removeRow(t, 2), lineMove("row", "remove", 2));
    expect(on).toEqual([home[0], home[2]]);
    expect(out.map((i) => i.id)).toEqual(["t", "a", "c", "off"]);
    expect(out[3]).toBe(ink[3]);
    expect(after(t, ink, dragLine(t, { axis: "row", index: 1 }, 60)).on).toEqual(home);
    expect(after(t, ink, dragLine(t, { axis: "col", index: 0 }, 90)).on).toEqual(home);
  });
  it("belongs to its table, but not the other way around", () => {
    expect([...withCellInk([t, ...ink], new Set(["t"]))]).toEqual(["t", "a", "b", "c"]);
    expect([...withCellInk([t, ...ink], new Set(["a", "off"]))]).toEqual(["a", "off"]);
  });
  it("keeps its cell and stays readable when the table is flipped", () => {
    for (const rot of [undefined, 0.4]) for (const axis of ["x", "y"] as const) {
      const table = { ...t, rot }, line = pen("line", [600, 0], [650, 300]);
      const strokes = ink.slice(0, 3).map((s) => rotateItem(s, t.w / 2, t.h / 2, rot ?? 0) as StrokeItem);
      const items = [table, ...strokes, line];
      const out = flipWithInk(items, new Set(items.map((i) => i.id)), axis);
      const next = out[0] as TableItem;
      expect(next.x).not.toBe(axis === "x" ? table.x : NaN);
      const cells = penCells(out, next), was = penCells(items, table);
      expect(cells.map((c) => [c.at, c.ink.map((s) => s.id)])).toEqual(was.map((c) => [c.at, c.ink.map((s) => s.id)]));
      // Seen upright, each stroke is where it was in the table.
      cells.forEach((c, i) => c.strokes[0].points.forEach((v, n) =>
        expect(v - [next.x, next.y, 0][n % 3]).toBeCloseTo(was[i].strokes[0].points[n] - [table.x, table.y, 0][n % 3], 5)));
      expect(out[4]).not.toEqual(line);
    }
  });
  it("follows a turned table", () => {
    const turned = { ...t, rot: 0.6 };
    const strokes = ink.slice(0, 3).map((s) => rotateItem(s, t.w / 2, t.h / 2, 0.6));
    const { out, on } = after(turned, strokes, addRow(turned, 2), lineMove("row", "add", 2));
    expect(on).toEqual(home);
    // The row above the new one didn't move.
    expect(out[1]).toBe(strokes[0]);
  });
});

describe("guesses as numbers", () => {
  it.each([
    [["12", "17", "l2"], ["12", "17"]],
    [["l2", "12"], ["12"]],
    [["1 200"], ["1200"]],
    [["1,200"], ["1,200"]],
    [["12,5", "125"], ["12.5", "125"]],
    [["-5."], ["-5"]],
    [["SO", "50"], ["50"]],
    [["/"], ["1"]],
    [["1/2", "Mon", "$20", "-"], []],
  ])("%j", (guesses, numbers) => expect(penNumbers(guesses)).toEqual(numbers));
  it("puts the reading that learns first, but not for words", () => {
    const signs = [..."17"].map((sign, i) => ({ sign, strokes: [i], others: [], unsure: false }));
    expect(penNumbers(["11", "17", "77"], signs)).toEqual(["17", "11", "77"]);
    expect(penNumbers([], signs)).toEqual(["17"]);
    expect(penNumbers(["Mon", "Non"], signs)).toEqual([]);
  });
  it("needs a digit before it offers anything", () => {
    expect(readsAsNumber(["so", "SO", "go"])).toBe(false);
    expect(readsAsNumber(["Mon", "1/2"])).toBe(false);
    expect(readsAsNumber(["l2"])).toBe(true);
    expect(readsAsNumber(["O", "0"])).toBe(true);
  });
});

describe("filling in", () => {
  const same = (next: TableItem) => next;
  it("swaps the ink for the numbers, which then count in a total", () => {
    const t = table([["Cost"], [""], [""], ["=SUM(A2:A3)"]]);
    const ink = [digit("a", 60, 55), digit("b", 60, 92), digit("elsewhere", 500, 55)];
    const items = [t, ...ink];
    const cells = penCells(items, t);
    const next = fillFromPen(items, t, cells.map((c, i) => ({ ...c, text: ["12", " 30 "][i] })), same)!;
    expect(next.map((i) => i.id)).toEqual(["t", "elsewhere"]);
    expect(shownCells((next[0] as TableItem).cells).map((r) => r[0].text)).toEqual(["Cost", "12", "30", "42"]);
    expect(t.cells[1][0].text).toBe("");
    expect(next[1]).toBe(ink[2]);
  });
  it("keeps the ink of a cell left empty, and does nothing on a changed board", () => {
    const t = table(), items = [t, digit("a", 280, 55), digit("b", 280, 92)];
    const [a, b] = penCells(items, t);
    expect(fillFromPen(items, t, [{ ...a, text: "7" }, { ...b, text: " " }], same)!.map((i) => i.id)).toEqual(["t", "b"]);
    expect(fillFromPen(items, t, [{ ...a, text: "" }], same)).toBeNull();
    expect(fillFromPen([{ ...t }, ...items.slice(1)], t, [{ ...a, text: "7" }], same)).toBeNull();
    expect(fillFromPen(items.slice(0, 1), t, [{ ...a, text: "7" }], same)).toBeNull();
  });
});
