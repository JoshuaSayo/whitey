import { describe, expect, it } from "vitest";
import { shownCells } from "./formula";
import { fillFromPen, penCells, penNumbers, readsAsNumber } from "./pen-cells";
import { rotateItem } from "./geometry";
import { makeTable } from "./table";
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
