import { shownCells } from "../model/formula";
import { HAND_FONT } from "../model/sketch";
import { cellBox, cellPad, isBold, lineRow, resizeTable, TABLE_INK, TABLE_LINE, TABLE_PAPER, tableLines, type CellAt } from "../model/table";
import type { ShapeItem, TableCell, TableItem } from "../model/types";
import { drawShape, roundRect, textFont, wrapLines } from "./renderer";

/** How strongly the header row takes the lines' color. */
export const HEADER_TINT = 0.14;
/** A formula that can't be worked out says why in this color. */
const ERROR_INK = "#b3261e";

/** Words on a hand-drawn table are handwritten. Caveat is a small face, so it gets more points. */
export function tableFont(t: TableItem, bold: boolean): string {
  return t.sketch ? textFont(t.fontSize * 1.25, { font: HAND_FONT, bold }) : textFont(t.fontSize, { bold });
}

export interface TableLayout {
  /** Wrapped lines of every cell. */
  lines: string[][][];
  /** The height each row needs for its words. */
  need: number[];
}

interface Kept extends TableLayout { fontSize: number; hand: boolean; header: boolean }
// By its cells and columns: a table that is moved or turned is a new item with the same ones. While a
// column is dragged, the table from before the drag keeps its layout too.
let layouts = new WeakMap<TableItem["cells"], WeakMap<TableItem["cols"], Kept>>();

interface Wrapped { look: string; wide: number; room: number; lines: string[] }
// By cell, and for a letter size of 1: resizing a big table only wraps the cells whose words no longer fit the same way.
let wrapped = new WeakMap<TableCell, Wrapped>();

function wrapCell(ctx: CanvasRenderingContext2D, cell: TableCell, font: string, look: string, fontSize: number, width: number): string[] {
  if (!cell.text) return [];
  const room = width / fontSize;
  let known = wrapped.get(cell);
  if (known?.look !== look) {
    ctx.font = font;
    const paras = cell.text.split("\n");
    known = { look, wide: Math.max(...paras.map((p) => ctx.measureText(p).width)) / fontSize, room: Infinity, lines: paras.map((p) => p.trimEnd()) };
    wrapped.set(cell, known);
  }
  // Everything fits without wrapping, now and before.
  if (known!.room === room || (known!.wide <= room && known!.room >= known!.wide)) return known!.lines;
  ctx.font = font;
  const lines = wrapLines(ctx, cell.text, width);
  wrapped.set(cell, { ...known!, room, lines });
  return lines;
}
/** Forget wrapped words, e.g. once the handwritten font has loaded. */
export function resetTableLayout(): void {
  layouts = new WeakMap();
  wrapped = new WeakMap();
}

export function tableLayout(ctx: CanvasRenderingContext2D, t: TableItem): TableLayout {
  let sizes = layouts.get(t.cells);
  if (!sizes) layouts.set(t.cells, (sizes = new WeakMap()));
  const known = sizes.get(t.cols);
  const hand = !!t.sketch, header = !!t.header;
  if (known && known.fontSize === t.fontSize && known.hand === hand && known.header === header) return known;
  const pad = cellPad(t);
  const need: number[] = [];
  const fonts = [tableFont(t, false), tableFont(t, true)];
  const lines = shownCells(t.cells).map((cells, row) => {
    const out = cells.map((cell, col) => {
      const bold = isBold(t, row, col);
      return wrapCell(ctx, cell, fonts[+bold], `${hand}${bold}`, t.fontSize, Math.max(1, t.cols[col] - 2 * pad.x));
    });
    const most = Math.max(1, ...out.map((l) => l.length));
    need.push(lineRow(t.fontSize) + (most - 1) * t.fontSize * TABLE_LINE);
    return out;
  });
  const layout = { lines, need, fontSize: t.fontSize, hand, header };
  sizes.set(t.cols, layout);
  return layout;
}

const sized = (t: TableItem, rows: readonly number[]) => (rows.some((h, i) => Math.abs(h - t.rows[i]) > 0.01) ? resizeTable(t, t.cols, rows) : t);

/** Rows at least as tall as their words (the same object when they already are). */
export function fitTable(ctx: CanvasRenderingContext2D, t: TableItem): TableItem {
  const { need } = tableLayout(ctx, t);
  return sized(t, t.rows.map((h, i) => Math.max(h, need[i])));
}

/** Rows after an edit: one that just fitted its words in `before` fits them again, and one she made taller stays that way. */
export function refitTable(ctx: CanvasRenderingContext2D, t: TableItem, before: TableItem): TableItem {
  const { need } = tableLayout(ctx, t);
  const old = tableLayout(ctx, before).need;
  return sized(t, t.rows.map((h, i) => (before.rows[i] <= old[i] * 1.01 ? need[i] : Math.max(h, need[i]))));
}

export interface CellText { x: number; y: number; lines: string[]; font: string; align: "left" | "center" | "right" }

/** Where a cell's words go: `y` is the middle of the first line. */
export function cellText(ctx: CanvasRenderingContext2D, t: TableItem, at: CellAt): CellText {
  const lines = tableLayout(ctx, t).lines[at.row][at.col];
  const { x, y, w, h } = cellBox(t, at);
  const pad = cellPad(t).x;
  const align = t.cells[at.row][at.col].align ?? "left";
  const step = t.fontSize * TABLE_LINE;
  return {
    lines, align, font: tableFont(t, isBold(t, at.row, at.col)),
    x: align === "center" ? x + w / 2 : align === "right" ? x + w - pad : x + pad,
    y: y + h / 2 - ((Math.max(1, lines.length) - 1) * step) / 2,
  };
}

/** The outline's corner, the same as a box's in drawShape. Hand-drawn lines cross at the corners. */
export const tableCorner = (t: TableItem) => t.sketch ? 0 : Math.min(10, t.w / 6, t.h / 6);

/** `skip` is the cell being typed in: the text box over it shows its words. */
export function drawTable(ctx: CanvasRenderingContext2D, t: TableItem, skip?: CellAt | null): void {
  ctx.save();
  roundRect(ctx, t.x, t.y, t.w, t.h, tableCorner(t));
  ctx.clip();
  ctx.fillStyle = TABLE_PAPER;
  ctx.fillRect(t.x, t.y, t.w, t.h);
  if (t.header) {
    ctx.save();
    ctx.globalAlpha *= HEADER_TINT;
    ctx.fillStyle = t.color;
    ctx.fillRect(t.x, t.y, t.w, t.rows[0]);
    ctx.restore();
  }
  t.cells.forEach((cells, row) => cells.forEach(({ fill }, col) => {
    if (!fill) return;
    const b = cellBox(t, { row, col });
    ctx.fillStyle = fill;
    ctx.fillRect(b.x, b.y, b.w, b.h);
  }));
  ctx.restore();

  ctx.save();
  ctx.textBaseline = "middle";
  shownCells(t.cells).forEach((cells, row) => cells.forEach(({ text, error }, col) => {
    if (!text || (skip && skip.row === row && skip.col === col)) return;
    const words = cellText(ctx, t, { row, col });
    ctx.fillStyle = error ? ERROR_INK : TABLE_INK;
    ctx.font = words.font;
    ctx.textAlign = words.align;
    words.lines.forEach((line, i) => {
      if (line) ctx.fillText(line, words.x, words.y + i * t.fontSize * TABLE_LINE);
    });
  }));
  ctx.restore();
  for (const line of tableLines(t)) drawShape(ctx, line);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (n: number) => String(Math.round(n * 100) / 100);

/** The same table as SVG. `line` writes one of its lines, `clipId` names the rounded paper. */
export function tableSvg(ctx: CanvasRenderingContext2D, t: TableItem, clipId: string, line: (s: ShapeItem) => string): string {
  const box = (b: { x: number; y: number; w: number; h: number }, more: string) =>
    `<rect x="${num(b.x)}" y="${num(b.y)}" width="${num(b.w)}" height="${num(b.h)}" ${more}/>`;
  let paper = box(t, `fill="${TABLE_PAPER}"`);
  if (t.header) paper += box({ ...t, h: t.rows[0] }, `fill="${esc(t.color)}" fill-opacity="${HEADER_TINT}"`);
  let words = "";
  shownCells(t.cells).forEach((cells, row) => cells.forEach(({ text, fill, error }, col) => {
    if (fill) paper += box(cellBox(t, { row, col }), `fill="${fill}"`);
    if (!text) return;
    const at = cellText(ctx, t, { row, col });
    const [, bold, px, family] = /^(700 )?([\d.e-]+)px (.*)$/.exec(at.font)!;
    const anchor = at.align === "center" ? "middle" : at.align === "right" ? "end" : "start";
    at.lines.forEach((l, i) => {
      if (l) words += `<text x="${num(at.x)}" y="${num(at.y + i * t.fontSize * TABLE_LINE)}" text-anchor="${anchor}" dominant-baseline="central" font-family="${esc(family)}" font-size="${num(Number(px))}"${bold ? ' font-weight="700"' : ""}${error ? ` fill="${ERROR_INK}"` : ""} xml:space="preserve">${esc(l)}</text>`;
    });
  }));
  return `<g><clipPath id="${clipId}">${box(t, `rx="${num(tableCorner(t))}"`)}</clipPath><g clip-path="url(#${clipId})">${paper}</g>` +
    `<g fill="${TABLE_INK}">${words}</g>${tableLines(t).map(line).join("")}</g>`;
}
