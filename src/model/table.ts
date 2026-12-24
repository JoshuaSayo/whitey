import { followLines, shownCells, type LineChange } from "./formula";
import { normalizeHex } from "./palettes";
import type { ShapeItem, TableCell, TableItem, Vec } from "./types";

// Tables: sizes, cells, rows and columns, and reading one from a spreadsheet or
// Markdown. Pure: how tall words are comes from the renderer (src/render/table.ts).

export const MAX_ROWS = 200;
export const MAX_COLS = 40;
/** Enough for a long character list, and few enough to draw in every frame. */
export const MAX_CELLS = 2000;
const MAX_TEXT = 5000;

/** Line height of cell text, in font sizes. */
export const TABLE_LINE = 1.3;
export const TABLE_PAPER = "#fffdf8";
export const TABLE_INK = "#2b2733";
/** Thin, medium and bold lines, in font sizes, so they scale with the table. */
export const TABLE_WIDTHS = [0.08, 0.15, 0.28] as const;

export const cellPad = (t: Pick<TableItem, "fontSize">) => ({ x: t.fontSize * 0.6, y: t.fontSize * 0.5 });
/** The height of a row with one line of words. */
export const lineRow = (fontSize: number) => fontSize * TABLE_LINE + 2 * cellPad({ fontSize }).y;
export const minCol = (fontSize: number) => fontSize * 2.4;

const sum = (list: readonly number[], to = list.length) => {
  let total = 0;
  for (let i = 0; i < to; i++) total += list[i];
  return total;
};

const insert = <T>(list: readonly T[], at: number, v: T): T[] => [...list.slice(0, at), v, ...list.slice(at)];
const without = <T>(list: readonly T[], at: number): T[] => list.filter((_v, i) => i !== at);
const put = <T>(list: readonly T[], at: number, v: T): T[] => list.map((old, i) => (i === at ? v : old));

/** New sizes for the table. Its top-left corner stays where it is, also when it is turned. */
export function resizeTable(t: TableItem, cols: readonly number[], rows: readonly number[]): TableItem {
  const w = sum(cols), h = sum(rows);
  const a = t.rot ?? 0, c = Math.cos(a), s = Math.sin(a);
  const dw = (w - t.w) / 2, dh = (h - t.h) / 2;
  return { ...t, cols, rows, w, h, x: t.x + dw * c - dh * s - dw, y: t.y + dw * s + dh * c - dh };
}

export interface NewTable {
  id: string;
  cells: readonly (readonly string[])[];
  cols: readonly number[];
  fontSize: number;
  color: string;
  header?: boolean;
  sketch?: number;
}

/** A table with its middle at `at`. Rows start one line tall. */
export function makeTable(o: NewTable, at: Vec): TableItem {
  const rows = o.cells.map(() => lineRow(o.fontSize));
  const w = sum(o.cols), h = sum(rows);
  return {
    id: o.id, type: "table", x: at.x - w / 2, y: at.y - h / 2, w, h, cols: o.cols, rows,
    cells: o.cells.map((r) => r.map((text) => ({ text }))),
    color: o.color, width: o.fontSize * TABLE_WIDTHS[0], fontSize: o.fontSize,
    ...(o.header === false ? {} : { header: true as const }),
    ...(o.sketch ? { sketch: o.sketch } : {}),
  };
}

export const blankCells = (rows: number, cols: number): string[][] => Array.from({ length: rows }, () => Array<string>(cols).fill(""));

// ----- where things are ------------------------------------------------------

export interface CellAt { row: number; col: number }

/** A cell's box, before the table's turn. */
export function cellBox(t: TableItem, { row, col }: CellAt) {
  return { x: t.x + sum(t.cols, col), y: t.y + sum(t.rows, row), w: t.cols[col], h: t.rows[row] };
}

/** A board point in the table's own upright space, measured from its top-left corner. */
function inside(t: TableItem, p: Vec): Vec {
  const cx = t.x + t.w / 2, cy = t.y + t.h / 2;
  const a = -(t.rot ?? 0), c = Math.cos(a), s = Math.sin(a);
  const dx = p.x - cx, dy = p.y - cy;
  return { x: dx * c - dy * s + t.w / 2, y: dx * s + dy * c + t.h / 2 };
}

function indexAt(sizes: readonly number[], v: number): number {
  let end = 0;
  for (let i = 0; i < sizes.length; i++) if (v < (end += sizes[i])) return i;
  return sizes.length - 1;
}

/** The cell under a board point, or null outside the table. */
export function cellAt(t: TableItem, p: Vec): CellAt | null {
  const { x, y } = inside(t, p);
  if (x < 0 || y < 0 || x > t.w || y > t.h) return null;
  return { row: indexAt(t.rows, y), col: indexAt(t.cols, x) };
}

export interface TableLine { axis: "col" | "row"; index: number }

/**
 * The line under a board point that can be dragged: the right side of a column or the bottom of a row.
 * The reach never covers more than a sixth of a cell on each side, and rows or columns smaller than
 * `least` have no lines to grab, so a table that is small on screen moves instead.
 */
export function tableLineAt(t: TableItem, p: Vec, reach: number, least = 0): TableLine | null {
  const { x, y } = inside(t, p);
  if (x < -reach || y < -reach || x > t.w + reach || y > t.h + reach) return null;
  let best: TableLine | null = null;
  let near = Infinity;
  for (const [axis, sizes, v] of [["col", t.cols, x], ["row", t.rows, y]] as const) {
    let end = 0;
    sizes.forEach((size, index) => {
      end += size;
      const d = Math.abs(v - end);
      const here = v < end ? size : (sizes[index + 1] ?? size);
      const room = here < least ? -1 : Math.min(reach, here / 6);
      if (d <= room && d < near) [best, near] = [{ axis, index }, d];
    });
  }
  return best;
}

/** How far a drag moves along a table's column or row direction. */
export function alongLine(t: TableItem, line: TableLine, from: Vec, to: Vec): number {
  const a = inside(t, from), b = inside(t, to);
  return line.axis === "col" ? b.x - a.x : b.y - a.y;
}

/** The column or row before the line gets `d` wider or taller, and the rest of the table moves along. */
export function dragLine(t: TableItem, { axis, index }: TableLine, d: number): TableItem {
  const least = axis === "col" ? minCol(t.fontSize) : lineRow(t.fontSize);
  const sizes = axis === "col" ? t.cols : t.rows;
  const next = sizes.map((v, i) => (i === index ? Math.max(Math.min(v, least), v + d) : v));
  return axis === "col" ? resizeTable(t, next, t.rows) : resizeTable(t, t.cols, next);
}

/** The lines as plain or hand-drawn shapes: the outline first, then the ones between columns and rows. */
const lineCache = new WeakMap<TableItem, ShapeItem[]>();
export function tableLines(t: TableItem): ShapeItem[] {
  const known = lineCache.get(t);
  if (known) return known;
  const right = t.x + t.w, bottom = t.y + t.h;
  const out: ShapeItem[] = [];
  const add = (kind: "rect" | "line", x1: number, y1: number, x2: number, y2: number) => out.push({
    id: t.id, type: "shape", kind, x1, y1, x2, y2, color: t.color, width: t.width, fill: false,
    ...(t.sketch ? { sketch: 1 + ((t.sketch + out.length * 7919) % (2 ** 31 - 2)) } : {}),
  });
  if (t.sketch) {
    // Four loose lines that run past the corners a little. A hand-drawn box bows more the bigger it is, far off a tall table.
    const past = (n: number) => t.fontSize * (0.05 + 0.04 * ((t.sketch! + n * 5) % 7));
    add("line", t.x - past(0), t.y, right + past(1), t.y);
    add("line", right, t.y - past(2), right, bottom + past(3));
    add("line", right + past(4), bottom, t.x - past(5), bottom);
    add("line", t.x, bottom + past(6), t.x, t.y - past(7));
  } else add("rect", t.x, t.y, right, bottom);
  let x = t.x, y = t.y;
  for (const w of t.cols.slice(0, -1)) add("line", (x += w), t.y, x, bottom);
  for (const h of t.rows.slice(0, -1)) add("line", t.x, (y += h), right, y);
  lineCache.set(t, out);
  return out;
}

// ----- rows, columns and cells -------------------------------------------------

/** A new row takes its look from the one beside it, without the words. */
const like = (c: TableCell | undefined): TableCell => ({ ...c, text: "" });

export function canGrow(t: TableItem, axis: "row" | "col"): boolean {
  const rows = t.rows.length + (axis === "row" ? 1 : 0), cols = t.cols.length + (axis === "col" ? 1 : 0);
  return rows <= MAX_ROWS && cols <= MAX_COLS && rows * cols <= MAX_CELLS;
}

/** The cells once their formulas know about a row or column that is about to change. */
const follow = (t: TableItem, axis: LineChange["axis"], kind: LineChange["kind"], at: number) => followLines(t.cells, { axis, kind, at }, !!t.header);

/** Insert an empty row so that it becomes row `at`. */
export function addRow(t: TableItem, at: number): TableItem {
  if (!canGrow(t, "row")) return t;
  // Copy the row above, unless that is the header row.
  const source = t.cells[at - 1 > 0 || (at === 1 && !t.header) ? at - 1 : Math.min(at, t.cells.length - 1)];
  const plain = t.header && t.cells.length === 1;
  return {
    ...resizeTable(t, t.cols, insert(t.rows, at, lineRow(t.fontSize))),
    cells: insert(follow(t, "row", "add", at), at, source.map((c) => (plain ? { text: "" } : like(c)))),
  };
}

/** Insert an empty column, as wide as the one beside it, so that it becomes column `at`. */
export function addColumn(t: TableItem, at: number): TableItem {
  if (!canGrow(t, "col")) return t;
  const from = Math.max(0, at - 1);
  return {
    ...resizeTable(t, insert(t.cols, at, t.cols[from]), t.rows),
    cells: follow(t, "col", "add", at).map((r) => insert(r, at, like(r[from]))),
  };
}

export function removeRow(t: TableItem, at: number): TableItem {
  if (t.rows.length < 2) return t;
  return { ...resizeTable(t, t.cols, without(t.rows, at)), cells: without(follow(t, "row", "remove", at), at) };
}

export function removeColumn(t: TableItem, at: number): TableItem {
  if (t.cols.length < 2) return t;
  return { ...resizeTable(t, without(t.cols, at), t.rows), cells: follow(t, "col", "remove", at).map((r) => without(r, at)) };
}

const swapped = <T>(list: readonly T[], a: number, b: number): readonly T[] => put(put(list, a, list[b]), b, list[a]);

/** Swap a row or column with the next one (`by` 1) or the one before (-1). */
export function moveLine(t: TableItem, axis: "row" | "col", at: number, by: 1 | -1): TableItem {
  const to = at + by;
  if (to < 0 || to >= (axis === "row" ? t.rows : t.cols).length) return t;
  const cells = follow(t, axis, "swap", Math.min(at, to));
  return axis === "row"
    ? { ...t, rows: swapped(t.rows, at, to), cells: swapped(cells, at, to) }
    : { ...t, cols: swapped(t.cols, at, to), cells: cells.map((r) => swapped(r, at, to)) };
}

export function setCellText(t: TableItem, { row, col }: CellAt, text: string): TableItem {
  if (t.cells[row][col].text === text) return t;
  return { ...t, cells: put(t.cells, row, put(t.cells[row], col, { ...t.cells[row][col], text })) };
}

export type CellScope = "cell" | "row" | "col" | "table";
export interface CellStyle { fill?: string | null; align?: "left" | "center" | "right"; bold?: boolean }

export function inScope(scope: CellScope, at: CellAt, row: number, col: number): boolean {
  return scope === "table" || ((scope === "col" || row === at.row) && (scope === "row" || col === at.col));
}

/** The same table when every cell in the scope already looks like that. */
export function styleCells(t: TableItem, scope: CellScope, at: CellAt, style: CellStyle): TableItem {
  let changed = false;
  const cells = t.cells.map((cells, row) => cells.map((c, col) => {
    if (!inScope(scope, at, row, col)) return c;
    const next = { ...c };
    if (style.fill !== undefined) style.fill ? (next.fill = style.fill) : delete next.fill;
    if (style.align) style.align === "left" ? delete next.align : (next.align = style.align);
    if (style.bold !== undefined) style.bold ? (next.bold = true) : delete next.bold;
    if (next.fill === c.fill && next.align === c.align && next.bold === c.bold) return c;
    changed = true;
    return next;
  }));
  return changed ? { ...t, cells } : t;
}

export const isBold = (t: TableItem, row: number, col: number): boolean => !!t.cells[row][col].bold || (!!t.header && row === 0);

/** Put a copied block of cells in from `at`, adding rows and columns it needs. `cut` says some didn't fit. */
export function fillCells(t: TableItem, at: CellAt, block: readonly (readonly string[])[]): { table: TableItem; cut: boolean } {
  let table = t;
  const rows = at.row + block.length, cols = at.col + Math.max(...block.map((r) => r.length));
  while (table.cols.length < cols && canGrow(table, "col")) table = addColumn(table, table.cols.length);
  while (table.rows.length < rows && canGrow(table, "row")) table = addRow(table, table.rows.length);
  const cells = table.cells.map((r, row) => r.map((c, col) => {
    const text = block[row - at.row]?.[col - at.col];
    return text === undefined ? c : { ...c, text };
  }));
  return { table: { ...table, cells }, cut: table.cols.length < cols || table.rows.length < rows };
}

// ----- words -----------------------------------------------------------------

/** All the words and results, row by row, for Find and Layers. */
export const tableWords = (t: TableItem): string => shownCells(t.cells).map((r) => r.map((c) => c.text.trim()).filter(Boolean).join(" ")).filter(Boolean).join("\n");

/** Tab-separated, the way spreadsheets copy, so the cells paste into one. Results instead of formulas, also like them. */
export function tableToText(t: TableItem): string {
  return shownCells(t.cells).map((r) => r.map((c) => (/^"|[\t\n]/.test(c.text) ? `"${c.text.replace(/"/g, '""')}"` : c.text)).join("\t")).join("\n");
}

export interface PastedTable { cells: string[][]; header: boolean; cut: boolean }

/** A table copied from Excel, Google Sheets or Markdown. Null for any other text. `cut` says some of it didn't fit. */
export function parseTable(text: string): PastedTable | null {
  const clean = text.replace(/\r\n?/g, "\n").replace(/^\n+|\n+$/g, "");
  const markdown = readMarkdown(clean);
  const rows = markdown ?? readTabs(clean);
  if (!rows) return null;
  const width = Math.max(...rows.map((r) => r.length));
  const cols = Math.min(width, MAX_COLS);
  const count = Math.min(rows.length, MAX_ROWS, Math.floor(MAX_CELLS / cols));
  const long = rows.some((r) => r.some((c) => c.length > MAX_TEXT));
  const cells = rows.slice(0, count).map((r) => Array.from({ length: cols }, (_v, i) => (r[i] ?? "").slice(0, MAX_TEXT)));
  return { cells, header: !!markdown, cut: long || cols < width || count < rows.length };
}

/** Every line of a spreadsheet's copy has the same number of tabs. Indented code and lists don't. */
function readTabs(text: string): string[][] | null {
  if (!text.includes("\t")) return null;
  const rows: string[][] = [[]];
  const quotes = /"([^"]*(?:""[^"]*)*)"(?=[\t\n]|$)/y;
  const ends = /[\t\n]/g;
  let i = 0;
  for (;;) {
    // A cell with a line break or tab inside comes in quotes, with its own quotes doubled.
    quotes.lastIndex = ends.lastIndex = i;
    const quoted = text[i] === '"' ? quotes.exec(text) : null;
    let cell: string;
    if (quoted && /[\t\n]|""/.test(quoted[1])) {
      cell = quoted[1].replace(/""/g, '"');
      i += quoted[0].length;
    } else {
      const end = ends.exec(text)?.index ?? text.length;
      cell = text.slice(i, end);
      i = end;
    }
    rows[rows.length - 1].push(cell.replace(/\t/g, " "));
    if (i >= text.length) break;
    if (text[i++] === "\n") rows.push([]);
  }
  const width = rows[0].length;
  if (width < 2 || rows.some((r) => r.length !== width)) return null;
  // One indented line, or a block of code where every line starts with a tab.
  if (rows.every((r) => !r[0].trim()) && (rows.length === 1 || width === 2)) return null;
  return rows;
}

function readMarkdown(text: string): string[][] | null {
  const lines = text.split("\n").map((l) => l.trim());
  if (lines.length < 2 || !lines.every((l) => l.includes("|"))) return null;
  const split = (line: string) => line.replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());
  const rule = split(lines[1]);
  const head = split(lines[0]);
  if (!rule.every((c) => /^:?-+:?$/.test(c)) || rule.length !== head.length) return null;
  const words = (c: string) => c.replace(/\\\|/g, "|").replace(/<br\s*\/?>/gi, "\n").replace(/\*\*(.+?)\*\*/g, "$1");
  return [head, ...lines.slice(2).map(split)].map((r) => r.slice(0, head.length).map(words));
}

// ----- reading a saved table --------------------------------------------------

const isSize = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

function cleanCell(raw: any): TableCell {
  const fill = normalizeHex(raw?.fill);
  return {
    text: typeof raw?.text === "string" ? raw.text : "",
    ...(fill ? { fill } : {}),
    ...(raw?.align === "center" || raw?.align === "right" ? { align: raw.align } : {}),
    ...(raw?.bold === true ? { bold: true as const } : {}),
  };
}

/** The table part of a saved item, or null when it can't be read. Missing cells become empty ones. */
export function cleanTable(raw: any): Omit<TableItem, "id" | "type"> | null {
  const { cols, rows } = raw;
  if (!Array.isArray(cols) || !Array.isArray(rows) || !Array.isArray(raw.cells)) return null;
  if (!cols.length || !rows.length || !cols.every(isSize) || !rows.every(isSize)) return null;
  if (rows.length > MAX_ROWS || cols.length > MAX_COLS || rows.length * cols.length > MAX_CELLS) return null;
  if (![raw.x, raw.y].every(Number.isFinite) || !isSize(raw.fontSize) || !isSize(raw.width)) return null;
  return {
    x: raw.x, y: raw.y, w: sum(cols), h: sum(rows), cols, rows,
    cells: rows.map((_r, r) => cols.map((_c, c) => cleanCell(raw.cells[r]?.[c]))),
    color: normalizeHex(raw.color) ?? TABLE_INK,
    width: raw.width,
    fontSize: raw.fontSize,
    ...(raw.header === true ? { header: true as const } : {}),
  };
}
