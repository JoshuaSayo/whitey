import { describe, expect, it } from "vitest";
import { findMatches } from "./find";
import { cellName, columnName, shownCells } from "./formula";
import { plainTextOf } from "./paste";
import { addColumn, addRow, fillCells, makeTable, moveLine, removeColumn, removeRow, tableWords } from "./table";
import type { TableItem } from "./types";

const table = (cells: string[][], header = false): TableItem =>
  makeTable({ id: "t", cells, cols: cells[0].map(() => 100), fontSize: 16, color: "#2e7bd6", header }, { x: 300, y: 300 });
const shown = (t: TableItem) => shownCells(t.cells).map((r) => r.map((c) => c.text));
const typed = (t: TableItem) => t.cells.map((r) => r.map((c) => c.text));
/** The result of one formula, with these cells under it from A2. */
const result = (formula: string, ...rows: string[][]) => shown(table([[formula, ...(rows[0] ?? []).slice(1).map(() => "")], ...rows]))[0][0];

describe("math in cells", () => {
  it("does sums in the usual order", () => {
    const cases: [string, string][] = [
      ["=1+2*3", "7"], ["=(1+2)*3", "9"], [" = 10 / 4 ", "2.5"], ["=2^3^2", "64"], ["=-2^2", "4"], ["=2*-3", "-6"], ["=5-2-1", "2"],
      ["=0.1+0.2", "0.3"], ["=10/3", "3.3333"], ["=1/3000", "0.0003333"], ["=6×2÷3−1", "3"], ["=0*-1", "0"], ["=2026+1", "2027"], ["=7", "7"],
      ["=sum(1,2;3)", "6"], ["=SUM(1, 2", "3"], ["=(1+2", "3"],
    ];
    for (const [text, out] of cases) expect([text, result(text)]).toEqual([text, out]);
  });

  it("adds, averages and counts cells, and skips words and empty ones", () => {
    const list = [["1,200"], ["800"], ["Total"], [""], ["-50.5"]];
    expect(result("=SUM(A2:A6)", ...list)).toBe("1,949.5");
    expect(result("=SUM(A6:A2)", ...list)).toBe("1,949.5");
    expect(result("=average($A$2:a3)", ...list)).toBe("1,000");
    expect(result("=COUNT(A2:A6)", ...list)).toBe("3");
    expect(result("=COUNTA(A2:A6)", ...list)).toBe("4");
    expect(result("=SUM(A2, A3*2, 1)", ...list)).toBe("2,801");
    expect(result("=A3*2", ...list)).toBe("1600");
    expect(result("=A5+1", ...list)).toBe("1");
    expect(result("=A4", ...list)).toBe("Total");
    expect(result("=A5", ...list)).toBe("0");
  });

  it("leaves text that isn't math alone", () => {
    for (const text of ["=", "=)", "= done", "=== Part 1 ===", "=>", "=3 days", "=SUM", "=SUM(", "=SUM()", "=1+", "=A1 A2", "=A0", "=1,200+3", "1+1", "=(".repeat(600)]) {
      expect(result(text)).toBe(text);
    }
    const plain = table([["Day", "=)"]]);
    expect(shownCells(plain.cells)).toBe(plain.cells);
  });

  it("says what is wrong", () => {
    const cases: [string, string][] = [
      ["=1/0", "Can't divide by 0"], ["=1/A3", "Can't divide by 0"], ["=D9", "No cell D9"], ["=SUM(A1:A50)", "No cell A50"], ["=A2*2", "A2 isn't a number"],
      ["=MEDIAN(1,2)", "Can't do MEDIAN"], ["=AVERAGE(A2:A3)", "No numbers"], ["=A1+1", "Goes in a circle"], ["=SUM(A1:A3)", "Goes in a circle"],
      ["=9^9999", "No answer"], ["=(0-1)^0.5", "No answer"], ["=#REF!+1", "Cell was deleted"], ["=SUM(#REF!:#REF!)", "Cells were deleted"],
    ];
    for (const [text, out] of cases) expect([text, result(text, ["Fly"], [""])]).toEqual([text, out]);
    expect(shown(table([["=B1", "=C1+1", "=1/0", "=SUM(A1:B1)"]]))).toEqual([["Check B1", "Check C1", "Can't divide by 0", "Check A1"]]);
    expect(shown(table([["=B1", "=C1", "=A1", "=A1"]]))[0]).toEqual(Array(4).fill("Goes in a circle"));
    expect(shownCells(table([["=1/0"]]).cells)[0][0].error).toBe(true);
  });

  it("works through a full table of cells that build on each other", () => {
    const rows = Array.from({ length: 200 }, (_r, row) => Array.from({ length: 10 }, (_c, col) =>
      row === 199 && col === 9 ? "1" : `=${cellName(col === 9 ? { row: row + 1, col: 0 } : { row, col: col + 1 })}+1`));
    expect(shown(table(rows))[0][0]).toBe("2000");
  });

  it("names columns past Z", () => {
    expect([0, 25, 26, 39].map(columnName)).toEqual(["A", "Z", "AA", "AN"]);
    expect(shown(table([["=AB1", ...Array(26).fill(""), "5"]]))[0][0]).toBe("5");
  });

  it("copies and finds the results", () => {
    const t = table([["Words", "1200"], ["Total", "=B1+34"]]);
    expect(plainTextOf([t])).toBe("Words\t1200\nTotal\t1234");
    expect(tableWords(t)).toContain("1234");
    expect(findMatches([t], "1234")).toHaveLength(1);
    expect(findMatches([t], "=B1")).toHaveLength(0);
  });
});

describe("formulas when rows and columns change", () => {
  const list = () => table([["Chapter", "Words"], ["One", "10"], ["Two", "20"], ["Total", "=SUM(B2:B3)"]], true);
  const total = (t: TableItem) => typed(t).flat().filter((s) => s.startsWith("="));

  it("a new row in, after or on top of the list is part of it", () => {
    for (const at of [1, 2, 3]) expect([at, total(addRow(list(), at))]).toEqual([at, ["=SUM(B2:B4)"]]);
    expect(total(addRow(list(), 4))).toEqual(["=SUM(B2:B3)"]);
    expect(total(addRow(list(), 0))).toEqual(["=SUM(B3:B4)"]);
    // Without a header, a row above the list is above it.
    expect(total(addRow(table([["Note", ""], ["", "1"], ["", "=SUM(B2:B2)"]]), 1))).toEqual(["=SUM(B3:B3)"]);
  });

  it("sums beside a list and sums so far keep their own rows", () => {
    const t = table([["1", "2", "=SUM(A1:B1)", "=SUM(A$1:A1)"], ["3", "4", "=SUM(A2:B2)", "=SUM(A$1:A2)"]]);
    expect(total(addRow(t, 1))).toEqual(["=SUM(A1:B1)", "=SUM(A$1:A1)", "=SUM(A3:B3)", "=SUM(A$1:A3)"]);
    expect(total(addRow(t, 2))).toEqual(total(t));
    expect(total(addColumn(t, 2))).toEqual(["=SUM(A1:C1)", "=SUM(A$1:A1)", "=SUM(A2:C2)", "=SUM(A$1:A2)"]);
  });

  it("deleting keeps the rest, and says so when nothing is left", () => {
    expect(total(removeRow(list(), 1))).toEqual(["=SUM(B2:B2)"]);
    expect(total(removeRow(removeRow(list(), 1), 1))).toEqual(["=SUM(#REF!:#REF!)"]);
    expect(shown(removeRow(removeRow(list(), 1), 1))[1][1]).toBe("Cells were deleted");
    expect(total(removeColumn(list(), 0))).toEqual(["=SUM(A2:A3)"]);
    expect(typed(removeRow(table([["1"], ["2"], ["= $A$1 + a2*2"]]), 0))).toEqual([["2"], ["= #REF! + A1*2"]]);
  });

  it("moving follows single cells, and a total takes in what is above it", () => {
    const t = table([["1", "=A1"], ["2", ""], ["3", ""]]);
    expect(typed(moveLine(t, "row", 0, 1))).toEqual([["2", ""], ["1", "=A2"], ["3", ""]]);
    expect(typed(moveLine(t, "col", 0, 1))[0]).toEqual(["=B1", "1"]);
    expect(total(moveLine(list(), "row", 1, 1))).toEqual(["=SUM(B2:B3)"]);
    const up = moveLine(list(), "row", 3, -1);
    expect([total(up), shown(up)[2][1]]).toEqual([["=SUM(B2:B2)"], "10"]);
    expect(typed(moveLine(up, "row", 2, 1))).toEqual(typed(list()));
    expect(typed(moveLine(moveLine(t, "row", 1, 1), "row", 2, -1))).toEqual(typed(t));
  });

  it("leaves words and untouched cells as they are", () => {
    const t = table([["= B2 or not", "x"], ["=A3", ""], ["5", "SUM(A1:A2)"]]);
    const next = addRow(t, 3);
    expect(next.cells[0][0]).toBe(t.cells[0][0]);
    expect(typed(addRow(t, 0)).slice(1)).toEqual([["= B2 or not", "x"], ["=A4", ""], ["5", "SUM(A1:A2)"]]);
  });

  it("pasted cells under a list count too", () => {
    const { table: t } = fillCells(table([["1"], ["2"]]), { row: 1, col: 0 }, [["2"], ["3"], ["=SUM(A1:A3)"]]);
    expect(shown(t)[3][0]).toBe("6");
  });
});
