import { cellName, isNumber, shownCells, totalIn, type Total } from "./formula";
import { addColumn, addRow, canGrow, setCellText, type CellAt } from "./table";
import type { TableItem } from "./types";

// Total, Average and Count from the Table menu: a formula at the end of a row or column.

export const QUICK_MATH = [["SUM", "Total"], ["AVERAGE", "Average"], ["COUNT", "Count"]] as const;
export type QuickMath = (typeof QUICK_MATH)[number][0];

/** Words that name a row or column of results. */
const LABELS: readonly (readonly [QuickMath, RegExp])[] = [
  ["SUM", /^((grand |sub)?total|sum)s?:?$/i],
  ["AVERAGE", /^(average|avg)s?:?$/i],
  ["COUNT", /^counts?:?$/i],
];

/** Whether a formula sums up the cells above it ("col") or to its left ("row"). */
function sumsUp({ from, to }: Total, at: CellAt, axis: "row" | "col"): boolean {
  return axis === "col" ? from.col === at.col && to.col === at.col && to.row < at.row : from.row === at.row && to.row === at.row && to.col < at.col;
}

/**
 * The table with the result for a whole column or row, and the cell it is in. It goes in the row that already has
 * such results, else in an empty last row, else in a new one. "empty" when there is nothing to work with.
 */
export function quickMath(t: TableItem, axis: "row" | "col", index: number, kind: QuickMath): { table: TableItem; at: CellAt } | "empty" | "full" {
  const down = axis === "col";
  // Below, a "line" is a row for a column's result, and a column for a row's result.
  const place = (line: number, other = index): CellAt => (down ? { row: line, col: other } : { row: other, col: line });
  const cell = (at: CellAt) => t.cells[at.row][at.col];
  const lines = (down ? t.rows : t.cols).length, others = (down ? t.cols : t.rows).length;
  const shown = shownCells(t.cells);
  const textAt = (line: number) => shown[place(line).row][place(line).col];
  const words = (line: number) => !!textAt(line).text.trim() && !textAt(line).error && !isNumber(textAt(line).text);

  const kindAt = (at: CellAt): QuickMath | null => {
    const total = totalIn(cell(at));
    if (!total || !sumsUp(total, at, axis)) return null;
    return total.name === "COUNTA" ? "COUNT" : (QUICK_MATH.find(([name]) => name === total.name)?.[0] ?? null);
  };
  /** What a line of results is for. Null for the lines with the numbers. */
  const kindOf = (line: number): QuickMath | null => {
    for (let other = 0; other < others; other++) {
      const found = kindAt(place(line, other));
      if (found) return found;
    }
    const name = down || t.header ? cell(place(line, 0)).text.trim() : "";
    return LABELS.find(([, label]) => label.test(name))?.[0] ?? null;
  };
  const isEmpty = (line: number) => Array.from({ length: others }, (_v, other) => cell(place(line, other)).text.trim()).every((text) => !text);

  let first = down && t.header ? 1 : 0;
  let results = first;
  while (results < lines && !(results > 0 && kindOf(results))) results++;
  const list = Array.from({ length: results - first }, (_v, i) => first + i);
  const numbers = list.some((line) => textAt(line).error || isNumber(textAt(line).text));
  const filled = list.some((line) => textAt(line).text.trim());
  if (!filled || (kind !== "COUNT" && !numbers)) return "empty";
  // The name of a row, or a title above a column of numbers.
  if (list.length > 1 && words(first) && (!down || numbers)) first++;

  let target = -1;
  for (let line = results; line < lines && target < 0; line++) {
    if (kindOf(line) === kind && (!cell(place(line)).text.trim() || kindAt(place(line)) === kind)) target = line;
  }
  for (let line = Math.max(results, first + 1); line < lines && target < 0; line++) if (isEmpty(line)) target = line;
  if (target < 0 && results === lines && lines - 1 > first && isEmpty(lines - 1)) target = lines - 1;

  let table = t;
  if (target < 0) {
    if (!canGrow(t, down ? "row" : "col")) return "full";
    target = lines;
    const grown = down ? addRow(t, lines) : addColumn(t, lines);
    // Nothing moves, and a total elsewhere shouldn't take in this result as well.
    table = { ...grown, cells: down ? [...t.cells, grown.cells[lines]] : t.cells.map((r, row) => [...r, grown.cells[row][lines]]) };
  }
  const last = Math.min(results, target) - 1;
  const name = kind === "COUNT" && !numbers ? "COUNTA" : kind;
  table = setCellText(table, place(target), `=${name}(${cellName(place(first))}:${cellName(place(last))})`);
  // Name the new row, when its first cell is where the others have their names.
  const label = place(target, 0);
  const named = down ? list.some((line) => { const text = cell(place(line, 0)).text.trim(); return text && !isNumber(text) && !text.startsWith("="); }) : !!t.header;
  if (index > 0 && named && !table.cells[label.row][label.col].text.trim()) {
    table = setCellText(table, label, QUICK_MATH.find(([k]) => k === kind)![1]);
  }
  return { table, at: place(target) };
}
