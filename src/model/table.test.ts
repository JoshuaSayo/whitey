import { describe, expect, it } from "vitest";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { hitTest, itemBBox, rotateItem, scaleItem, translateItem } from "./geometry";
import { findMatches } from "./find";
import { inkedBBox } from "./hand-drawn";
import { plainTextOf } from "./paste";
import {
  addColumn, addRow, alongLine, blankCells, canGrow, cellAt, cellBox, dragLine, fillCells, makeTable, MAX_CELLS, moveLine, parseTable,
  removeColumn, removeRow, setCellText, styleCells, tableLineAt, tableToText,
} from "./table";
import { DOC_VERSION, type TableItem } from "./types";

const table = (cells: string[][] = [["Day", "Plan"], ["Mon", "Pack"], ["Tue", "Fly"]]): TableItem =>
  makeTable({ id: "t", cells, cols: cells[0].map(() => 100), fontSize: 16, color: "#2e7bd6" }, { x: 300, y: 300 });
const words = (t: TableItem) => t.cells.map((r) => r.map((c) => c.text));
const sum = (l: readonly number[]) => l.reduce((a, b) => a + b, 0);
const reload = (t: unknown) => parseDocument(JSON.stringify({ ...JSON.parse(serializeDocument(createDocument())), items: [t] })).doc.items;

describe("table rows and columns", () => {
  it("adds, removes and moves them, and stays as big as its parts", () => {
    let t = addRow(table(), 1);
    expect(words(t)).toEqual([["Day", "Plan"], ["", ""], ["Mon", "Pack"], ["Tue", "Fly"]]);
    t = addColumn(t, 2);
    expect(t.cols).toHaveLength(3);
    expect(t.w).toBeCloseTo(sum(t.cols));
    expect(t.h).toBeCloseTo(sum(t.rows));
    expect(t.x).toBeCloseTo(table().x);
    expect(t.y).toBeCloseTo(table().y);
    expect(words(removeRow(removeColumn(t, 2), 1))).toEqual(words(table()));
    expect(words(moveLine(table(), "row", 2, -1))[1]).toEqual(["Tue", "Fly"]);
    expect(words(moveLine(table(), "col", 0, 1))[0]).toEqual(["Plan", "Day"]);
    expect(moveLine(table(), "row", 0, -1)).toEqual(table());
  });
  it("keeps the last row and column, and stops at the limit", () => {
    const one = table([["a"]]);
    expect(removeRow(one, 0)).toBe(one);
    expect(removeColumn(one, 0)).toBe(one);
    const big = makeTable({ id: "b", cells: blankCells(MAX_CELLS / 10, 10), cols: Array(10).fill(80), fontSize: 16, color: "#000000" }, { x: 0, y: 0 });
    expect(canGrow(big, "row")).toBe(false);
    expect(addColumn(big, 0)).toBe(big);
  });
  it("copies a row's style to a new row, but not the header's", () => {
    const t = styleCells(table(), "row", { row: 2, col: 0 }, { fill: "#fff1a6", align: "center" });
    expect(addRow(t, 3).cells[3][0]).toEqual({ text: "", fill: "#fff1a6", align: "center" });
    const head = styleCells(table(), "row", { row: 0, col: 0 }, { fill: "#fff1a6" });
    expect(addRow(head, 1).cells[1][0]).toEqual({ text: "" });
  });
  it("styles one cell, a row, a column or everything, and clears it again", () => {
    const count = (scope: "cell" | "row" | "col" | "table") =>
      styleCells(table(), scope, { row: 1, col: 1 }, { fill: "#fff1a6" }).cells.flat().filter((c) => c.fill).length;
    expect([count("cell"), count("row"), count("col"), count("table")]).toEqual([1, 2, 3, 6]);
    const on = styleCells(table(), "table", { row: 0, col: 0 }, { fill: "#fff1a6", bold: true, align: "right" });
    expect(styleCells(on, "table", { row: 0, col: 0 }, { fill: null, bold: false, align: "left" })).toEqual(table());
    expect(styleCells(on, "table", { row: 0, col: 0 }, { bold: true })).toBe(on);
  });
});

describe("table geometry", () => {
  it("finds cells and lines, turned or not", () => {
    const t = table(), b = cellBox(t, { row: 2, col: 1 });
    const p = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    expect(cellAt(t, p)).toEqual({ row: 2, col: 1 });
    const turned = rotateItem(t, 300, 300, Math.PI / 2) as TableItem;
    expect(cellAt(turned, { x: 300 - (p.y - 300), y: 300 + (p.x - 300) })).toEqual({ row: 2, col: 1 });
    expect(tableLineAt(t, { x: t.x + 101, y: p.y }, 5)).toEqual({ axis: "col", index: 0 });
    expect(tableLineAt(t, p, 5)).toBeNull();
    // Small on screen: there is no line to grab, so a drag moves the table.
    expect(tableLineAt(t, { x: t.x + 101, y: p.y }, 5, 120)).toBeNull();
  });
  it("drags a column wider without moving the table's corner", () => {
    const t = table(), line = { axis: "col", index: 0 } as const;
    const wide = dragLine(t, line, alongLine(t, line, { x: 0, y: 0 }, { x: 40, y: 9 }));
    expect(wide.cols).toEqual([140, 100]);
    expect([wide.x, wide.y, wide.w]).toEqual([t.x, t.y, 240]);
    expect(dragLine(t, line, -500).cols[0]).toBeGreaterThan(10);
  });
  it("keeps hand-drawn lines close to the edges of a big table", () => {
    const big = { ...makeTable({ id: "b", cells: blankCells(200, 10), cols: Array(10).fill(120), fontSize: 16, color: "#000000" }, { x: 0, y: 0 }) };
    for (let sketch = 1; sketch < 400; sketch += 13) {
      const b = inkedBBox({ ...big, sketch }), box = itemBBox(big);
      expect(Math.max(box.minX - b.minX, box.minY - b.minY, b.maxX - box.maxX, b.maxY - box.maxY)).toBeLessThan(20);
    }
  });
  it("moves and scales as a whole", () => {
    const t = table();
    expect(translateItem(t, 5, 6)).toMatchObject({ x: t.x + 5, y: t.y + 6 });
    const big = scaleItem(t, t.x, t.y, 2, 2) as TableItem;
    expect(big).toMatchObject({ w: t.w * 2, fontSize: 32, cols: [200, 200] });
    expect(big.h).toBeCloseTo(t.h * 2);
    expect(itemBBox(big).maxX).toBeGreaterThanOrEqual(t.x + 400);
    // Made while zoomed far in: its small letters stay the size they are.
    const tiny = makeTable({ id: "z", cells: blankCells(2, 2), cols: [9, 9], fontSize: 1, color: "#000000" }, { x: 0, y: 0 });
    expect(scaleItem(tiny, tiny.x, tiny.y, 1.1, 1, true)).toMatchObject({ fontSize: 1 });
    expect(hitTest(t, { x: 300, y: 300 }, 1)).toBe(true);
    expect(hitTest(t, { x: 900, y: 300 }, 1)).toBe(false);
  });
});

describe("tables from other apps", () => {
  it("reads spreadsheet cells, with line breaks and quotes inside them", () => {
    expect(parseTable('Day\tPlan\r\nMon\t"Pack\nbags"\r\nTue\t"Say ""hi"""\r\n')).toEqual({
      cells: [["Day", "Plan"], ["Mon", "Pack\nbags"], ["Tue", 'Say "hi"']], header: false, cut: false,
    });
    expect(parseTable("a\tb")?.cells).toEqual([["a", "b"]]);
  });
  it("reads Markdown", () => {
    expect(parseTable("| Day | Plan |\n|:--|--:|\n| Mon | a \\| b |")).toMatchObject({ cells: [["Day", "Plan"], ["Mon", "a | b"]], header: true });
  });
  it("leaves other text alone", () => {
    for (const text of ["", "hello", "one\ntwo", "\tindented\n\t\toutline", "a | b", "if x:\n\treturn 1"]) expect(parseTable(text)).toBeNull();
  });
  it("copies out as text that pastes back the same", () => {
    const t = table([["= A1 and 1", 'say "hi"'], ["two\nlines", '"quoted"']]);
    expect(parseTable(tableToText(t))?.cells).toEqual(words(t));
    expect(plainTextOf([t])).toContain("= A1 and 1");
  });
  it("puts copied cells in from one cell, growing the table", () => {
    const { table: t, cut } = fillCells(table(), { row: 2, col: 1 }, [["x", "y"], ["z", "w"]]);
    expect(cut).toBe(false);
    expect(words(t)).toEqual([["Day", "Plan", ""], ["Mon", "Pack", ""], ["Tue", "x", "y"], ["", "z", "w"]]);
  });
});

describe("saved tables", () => {
  it("come back exactly as typed", () => {
    const t = styleCells(setCellText(table(), { row: 1, col: 1 }, "  =SUM(A1:A3) \n"), "cell", { row: 0, col: 1 }, { fill: "#cfe5fb", align: "right", bold: true });
    const [back] = reload(t) as TableItem[];
    expect(back.cells).toEqual(t.cells);
    expect(back).toMatchObject({ x: t.x, y: t.y, header: true, color: t.color, fontSize: 16 });
  });
  it("opens boards from before tables", () => {
    const doc = { ...JSON.parse(serializeDocument(createDocument())), version: 21, items: [{ id: "n", type: "note", x: 0, y: 0, w: 100, h: 80, text: "hi", color: "#fff1a6", fontSize: 20 }] };
    const { doc: back } = parseDocument(JSON.stringify(doc));
    expect(back.version).toBe(DOC_VERSION);
    expect(back.items).toHaveLength(1);
  });
  it("repairs damaged ones and drops hopeless ones", () => {
    const [t] = reload({ ...table(), cells: [["x"], null, [{ text: 5 }, { text: "ok", fill: "url(evil)" }]], cols: [100, "wide"], rows: [-4] }) as TableItem[];
    if (t) {
      expect(t.rows).toHaveLength(t.cells.length);
      expect(t.cells.every((r) => r.length === t.cols.length)).toBe(true);
      expect(t.cells.flat().some((c) => c.fill)).toBe(false);
      expect(t.w).toBeCloseTo(sum(t.cols));
      expect(t.rows.every((h) => h > 0)).toBe(true);
    }
    expect(reload({ id: "t", type: "table", x: 0, y: 0, cells: "no" })).toEqual([]);
  });
  it("are found cell by cell", () => {
    const found = findMatches([table()], "fly");
    expect(found).toHaveLength(1);
    expect(found[0].id).toContain("t");
  });
});
