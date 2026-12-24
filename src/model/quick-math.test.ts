import { describe, expect, it } from "vitest";
import { shownCells } from "./formula";
import { quickMath, type QuickMath } from "./quick-math";
import { makeTable, MAX_ROWS } from "./table";
import type { TableItem } from "./types";

const table = (cells: string[][], header = true): TableItem =>
  makeTable({ id: "t", cells, cols: cells[0].map(() => 100), fontSize: 16, color: "#2e7bd6", header }, { x: 300, y: 300 });
const typed = (t: TableItem) => t.cells.map((r) => r.map((c) => c.text));
function run(t: TableItem, axis: "row" | "col", index: number, kind: QuickMath) {
  const made = quickMath(t, axis, index, kind);
  if (typeof made === "string") throw new Error(made);
  return { ...made, words: typed(made.table), text: made.table.cells[made.at.row][made.at.col].text, result: shownCells(made.table.cells)[made.at.row][made.at.col].text };
}
const chapters = () => table([["Chapter", "Words", "Panels"], ["One", "1,200", "4"], ["Two", "950", "3"]]);

describe("totals from the Table menu", () => {
  it("adds a named row, and the next column uses the same one", () => {
    const words = run(chapters(), "col", 1, "SUM");
    expect(words).toMatchObject({ at: { row: 3, col: 1 }, result: "2,150" });
    expect(words.words[3]).toEqual(["Total", "=SUM(B2:B3)", ""]);
    const panels = run(words.table, "col", 2, "SUM");
    expect(panels.words[3]).toEqual(["Total", "=SUM(B2:B3)", "=SUM(C2:C3)"]);
    const average = run(panels.table, "col", 1, "AVERAGE");
    expect(average.words[4]).toEqual(["Average", "=AVERAGE(B2:B3)", ""]);
    expect(average.words[3]).toEqual(panels.words[3]);
    // Again changes nothing.
    expect(run(average.table, "col", 1, "SUM").table.cells).toEqual(average.table.cells);
  });

  it("uses an empty last row, a row that is already named, and leaves a typed total alone", () => {
    expect(run(table([["", "N"], ["a", "1"], ["", ""], ["", ""]]), "col", 1, "SUM")).toMatchObject({ at: { row: 3 }, text: "=SUM(B2:B3)" });
    expect(run(table([["", "N"], ["a", "1"], ["total:", ""]]), "col", 1, "SUM").words).toEqual([["", "N"], ["a", "1"], ["total:", "=SUM(B2:B2)"]]);
    expect(run(table([["", "N"], ["a", "1"], ["Total", "9"]]), "col", 1, "SUM")).toMatchObject({ at: { row: 3 }, result: "1" });
    // A name still waiting for its number isn't a place for the total.
    expect(run(table([["", "N"], ["a", "1"], ["b", ""]]), "col", 1, "SUM")).toMatchObject({ at: { row: 3 }, text: "=SUM(B2:B3)" });
  });

  it("sums a row to its right, without its name", () => {
    const one = run(chapters(), "row", 1, "SUM");
    expect(one).toMatchObject({ at: { row: 1, col: 3 }, text: "=SUM(B2:C2)", result: "1,204" });
    expect(one.words[0][3]).toBe("Total");
    const two = run(one.table, "row", 2, "SUM");
    expect(two).toMatchObject({ at: { row: 2, col: 3 }, text: "=SUM(B3:C3)" });
    // The total of the totals.
    expect(run(two.table, "col", 3, "SUM")).toMatchObject({ at: { row: 3, col: 3 }, result: "2,157" });
  });

  it("counts numbers, or words when there are no numbers", () => {
    expect(run(chapters(), "col", 1, "COUNT")).toMatchObject({ text: "=COUNT(B2:B3)", result: "2" });
    expect(run(chapters(), "col", 0, "COUNT")).toMatchObject({ text: "=COUNTA(A2:A3)", result: "2" });
  });

  it("works without a header or names, and doesn't count a result twice", () => {
    const t = table([["1", "2", "=SUM(A1:A2)"], ["3", "4", ""]], false);
    const made = run(t, "col", 0, "SUM");
    expect(made.words).toEqual([["1", "2", "=SUM(A1:A2)"], ["3", "4", ""], ["=SUM(A1:A2)", "", ""]]);
    expect(run(table([["Words"], ["5"], ["6"]], false), "col", 0, "AVERAGE")).toMatchObject({ text: "=AVERAGE(A2:A3)", result: "5.5" });
  });

  it("totals a column of formulas", () => {
    expect(run(table([["Price", "Pieces", "Cost"], ["2", "3", "=A2*B2"], ["5", "1", "=A3*B3"]]), "col", 2, "SUM")).toMatchObject({ text: "=SUM(C2:C3)", result: "11" });
  });

  it("says when there is nothing to work with or no room", () => {
    expect(quickMath(chapters(), "col", 0, "SUM")).toBe("empty");
    expect(quickMath(table([["", ""], ["", ""]]), "row", 1, "COUNT")).toBe("empty");
    expect(quickMath(table([["", ""]]), "col", 1, "COUNT")).toBe("empty");
    expect(quickMath(table(Array.from({ length: MAX_ROWS }, () => ["1"]), false), "col", 0, "SUM")).toBe("full");
  });
});
