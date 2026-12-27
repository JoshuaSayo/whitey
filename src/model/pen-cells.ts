import { bboxIntersects, flipItems, isPickable, itemBBox, itemsBBox, rotateItem, rotatePoint, translateItem, type FlipAxis } from "./geometry";
import { isNumber } from "./formula";
import { pointBounds } from "./ink";
import { deleteItems } from "./operations";
import { plainSum } from "./pen-sums";
import type { ReadSign } from "./sum-match";
import { cellAt, cellBox, setCellText, type CellAt } from "./table";
import type { BBox, Item, StrokeItem, TableItem } from "./types";

// Numbers written with the pen on a table: which cell each stroke belongs to, what the
// device's handwriting reader's guesses are as numbers, and putting them in the cells. Pure.

/** The ink on one cell. */
export interface PenCell {
  at: CellAt;
  /** The strokes on the board. */
  ink: StrokeItem[];
  /** The same strokes as if the table weren't turned, for reading and for the preview. */
  strokes: StrokeItem[];
  bbox: BBox;
}

/** A number has few strokes. More than this is a drawing. */
const MAX_STROKES = 40;

const width = (b: BBox) => b.maxX - b.minX;
const height = (b: BBox) => b.maxY - b.minY;
const middle = (b: BBox) => ({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 });
const gapX = (a: BBox, b: BBox) => Math.max(a.minX, b.minX) - Math.min(a.maxX, b.maxX);
const gapY = (a: BBox, b: BBox) => Math.max(a.minY, b.minY) - Math.min(a.maxY, b.maxY);

/** `box` is the path of the pen, since a wide brush would reach into other cells. */
interface Mark { strokes: StrokeItem[]; box: BBox }
const markOf = (stroke: StrokeItem): Mark => ({ strokes: [stroke], box: pointBounds(stroke) });

/** Join marks that belong together, directly or through others. */
function join(marks: readonly Mark[], together: (a: BBox, b: BBox) => boolean): Mark[] {
  const out: Mark[] = [];
  for (const mark of marks) {
    let all = mark;
    for (let i = out.length - 1; i >= 0; i--) {
      if (!together(all.box, out[i].box)) continue;
      all = merge(out[i], all);
      out.splice(i, 1);
      i = out.length;
    }
    out.push(all);
  }
  return out;
}
const merge = (a: Mark, b: Mark): Mark => ({
  strokes: [...a.strokes, ...b.strokes],
  box: {
    minX: Math.min(a.box.minX, b.box.minX), minY: Math.min(a.box.minY, b.box.minY),
    maxX: Math.max(a.box.maxX, b.box.maxX), maxY: Math.max(a.box.maxY, b.box.maxY),
  },
});

/** Strokes of one digit cross each other. Digits in two rows can touch too, but together they are much taller. */
const crossing = (a: BBox, b: BBox) =>
  -gapX(a, b) >= 0.3 * Math.min(width(a), width(b)) && -gapY(a, b) >= 0.25 * Math.min(height(a), height(b)) &&
  Math.max(a.maxY, b.maxY) - Math.min(a.minY, b.minY) <= 1.35 * Math.max(height(a), height(b));
const isSmall = (b: BBox, big: BBox) => height(b) <= 0.35 * height(big) && width(b) <= 1.2 * height(big);

/** Whether a stroke goes on with the number written just before it. */
function goesOn(a: BBox, b: BBox): boolean {
  const tall = Math.max(height(a), height(b));
  if (gapX(a, b) > 0.35 * tall) return false;
  const small = isSmall(a, b) || isSmall(b, a);
  return small ? gapY(a, b) <= 0.2 * tall : Math.abs(middle(a).y - middle(b).y) <= 0.45 * tall;
}

/** Strokes in the order they were written, cut wherever the pen went on to another number. */
function inTurn(marks: readonly Mark[]): Mark[] {
  const out: Mark[] = [];
  for (const mark of marks) {
    const last = out.at(-1);
    if (last && goesOn(last.box, mark.box)) out[out.length - 1] = merge(last, mark);
    else out.push(mark);
  }
  return out;
}

/** The top of a 5 or a decimal point can sit on a line of the table: it goes with the digit it is close to. */
function attachSmall(marks: readonly Mark[], row: (b: BBox) => number | undefined): Mark[] {
  const groups = new Map(marks.map((m) => [m, [m]]));
  // From small to big, so that what a mark has gathered goes along with it.
  for (const mark of [...marks].sort((a, b) => height(a.box) - height(b.box))) {
    let near: Mark | null = null, best = Infinity;
    for (const other of groups.keys()) {
      if (other === mark || !isSmall(mark.box, other.box)) continue;
      const reach = 0.3 * height(other.box);
      const apart = Math.hypot(Math.max(0, gapX(mark.box, other.box)), Math.max(0, gapY(mark.box, other.box)));
      if (apart > reach) continue;
      // A digit in the same row wins.
      const d = apart + (row(mark.box) === row(other.box) ? 0 : reach);
      if (d < best) [near, best] = [other, d];
    }
    if (!near) continue;
    groups.get(near)!.push(...groups.get(mark)!);
    groups.delete(mark);
  }
  return [...groups.values()].map((g) => g.reduce(merge));
}

/** The pen writing on each cell of a table, row by row. Lines across it and drawings on it are left out. */
export function penCells(items: readonly Item[], table: TableItem): PenCell[] {
  const flat = { ...table, rot: undefined };
  const cx = table.x + table.w / 2, cy = table.y + table.h / 2;
  const around = itemBBox(table);
  const own = new Map<string, StrokeItem>();
  const marks: Mark[] = [];
  // Ink under the table is hidden by its paper.
  for (const it of items.slice(items.indexOf(table) + 1)) {
    // Any brush counts here, also ones Find takes for paint: marks as small as a cell are likely writing.
    if (it.type !== "stroke" || it.highlight || !isPickable(it) || !bboxIntersects(itemBBox(it), around)) continue;
    const stroke = rotateItem(it, cx, cy, -(table.rot ?? 0)) as StrokeItem;
    const mark = markOf(stroke), { box } = mark, at = cellAt(flat, middle(box));
    if (!at || height(box) > 2 * table.rows[at.row] || width(box) > 1.1 * table.cols[at.col]) continue;
    own.set(it.id, it);
    marks.push(mark);
  }
  if (marks.length > MAX_STROKES * 50) return [];
  const found = new Map<string, PenCell>();
  const add = (at: CellAt | null, strokes: StrokeItem[]) => {
    if (!at) return;
    const key = `${at.row},${at.col}`;
    const all = [...(found.get(key)?.strokes ?? []), ...strokes];
    found.set(key, { at, strokes: all, ink: [], bbox: itemsBBox(all) });
  };
  // Row by row, writing can be taller than the cells and touch the row above. The order of the strokes
  // still tells the numbers apart, and a number belongs where its middle is.
  for (const number of attachSmall(inTurn(marks), (b) => cellAt(flat, middle(b))?.row)) {
    const at = cellAt(flat, middle(number.box));
    if (at && width(number.box) <= 1.1 * table.cols[at.col]) add(at, number.strokes);
    // Two numbers side by side that nearly touch: digit by digit.
    else for (const digit of join(number.strokes.map(markOf), crossing)) add(cellAt(flat, middle(digit.box)), digit.strokes);
  }
  const order = new Map([...own.keys()].map((id, i) => [id, i]));
  return [...found.values()]
    .filter((c) => c.strokes.length <= MAX_STROKES)
    .map((c) => {
      const strokes = [...c.strokes].sort((a, b) => order.get(a.id)! - order.get(b.id)!);
      return { ...c, strokes, ink: strokes.map((s) => own.get(s.id)!) };
    })
    .sort((a, b) => a.at.row - b.at.row || a.at.col - b.at.col);
}

/** These items and the ink on the cells of the tables among them, which goes wherever its table goes. */
export function withCellInk(items: readonly Item[], ids: ReadonlySet<string>): Set<string> {
  const out = new Set(ids);
  for (const it of items) {
    if (it.type === "table" && ids.has(it.id)) for (const cell of penCells(items, it)) for (const s of cell.ink) out.add(s.id);
  }
  return out;
}

/** Where a cell goes when its table changes. Null when it is deleted. */
export type CellMove = (at: CellAt) => CellAt | null;

/** What adding a row or column at `at`, deleting it or swapping it with the one `by` away does to each cell. */
export function lineMove(axis: "row" | "col", kind: "add" | "remove" | "swap", at: number, by = 0): CellMove {
  return (cell) => {
    const i = cell[axis];
    if (kind === "remove" && i === at) return null;
    const to = kind === "add" ? (i >= at ? i + 1 : i) : kind === "remove" ? (i > at ? i - 1 : i) : i === at ? at + by : i === at + by ? at : i;
    return to === i ? cell : { ...cell, [axis]: to };
  };
}

/** The board with `next` in place of its table. The ink on its cells, from `penCells`, goes where they go. */
export function followCells(items: readonly Item[], ink: readonly PenCell[], before: TableItem, next: TableItem, move: CellMove = (at) => at): readonly Item[] {
  const corner = (t: TableItem, at: CellAt) => {
    const box = cellBox(t, at);
    return rotatePoint(box.x, box.y, t.x + t.w / 2, t.y + t.h / 2, t.rot ?? 0);
  };
  const turn = (next.rot ?? 0) - (before.rot ?? 0);
  const gone = new Set<string>(), moved = new Map<string, Item>();
  for (const cell of ink) {
    const to = move(cell.at);
    if (!to) {
      for (const s of cell.ink) gone.add(s.id);
      continue;
    }
    const a = corner(before, cell.at), b = corner(next, to);
    // Turned tables leave rounding errors, which are no movement.
    const still = !turn && Math.hypot(b.x - a.x, b.y - a.y) < 1e-6;
    for (const s of cell.ink) moved.set(s.id, still ? s : translateItem(rotateItem(s, a.x, a.y, turn), b.x - a.x, b.y - a.y));
  }
  return deleteItems(items, gone).map((it) => (it.id === next.id ? next : moved.get(it.id) ?? it));
}

/** Flip a selection. A table keeps its words readable, so the ink on its cells goes along instead of being mirrored. */
export function flipWithInk(items: readonly Item[], ids: ReadonlySet<string>, axis: FlipAxis): readonly Item[] {
  let out = flipItems(items, ids, axis);
  for (const it of items) {
    if (it.type !== "table" || !ids.has(it.id)) continue;
    const ink = penCells(items, it);
    if (ink.length) out = followCells(out, ink, it, out.find((t) => t.id === it.id) as TableItem);
  }
  return out;
}

/** Letters a reader mistakes digits for. */
const ALIKE: Record<string, string> = {
  O: "0", o: "0", D: "0", Q: "0", l: "1", I: "1", i: "1", "|": "1", "!": "1", Z: "2", z: "2",
  A: "4", S: "5", s: "5", b: "6", G: "6", T: "7", "?": "7", B: "8", g: "9", q: "9",
};

/** One guess as a number, or null. A lone slash is a slanted 1, but 1/2 is not a number. */
function asNumber(guess: string): { text: string; exact: boolean } | null {
  // Readers put spaces between digits written far apart, and see a comma for a point.
  const text = guess.replace(/\s+/g, "").replace(/[−–—_]/g, "-").replace(/[.,]+$/, "").replace(/^([^,]*),(\d{1,2}|\d{4,})$/, "$1.$2");
  if (isNumber(text)) return { text, exact: true };
  const alike = text === "/" ? "1" : [...text].map((c) => ALIKE[c] ?? c).join("");
  return isNumber(alike) ? { text: alike, exact: false } : null;
}

/**
 * What a cell can say as numbers, most likely first. `signs` is the reading that learns from her
 * (`readNumber`): it comes before the guesses of the device's reader, which can't learn. It takes words
 * for numbers, so it doesn't count when the device's reader only saw something else.
 */
export function penNumbers(guesses: readonly string[], signs: readonly ReadSign[] | null = null): string[] {
  const found = guesses.flatMap((guess, i) => {
    const n = asNumber(guess);
    return n ? [{ text: n.text, rank: n.exact ? i : i + 1.5 }] : [];
  });
  const own = guesses.length && !found.length ? "" : signs?.map((s) => s.sign).join("") ?? "";
  return [...new Set([...(isNumber(own) ? [own] : []), ...found.sort((a, b) => a.rank - b.rank).map((f) => f.text)])].slice(0, 4);
}

/** Whether a number is likely: at least one guess has a digit in it. "so" could be 50, but most likely isn't. */
export const readsAsNumber = (guesses: readonly string[]) => guesses.some((g) => /\d/.test(g) && asNumber(g));

/** Which strokes of a cell are which sign, now that its number is known. Whitey learns from these. */
export function numberSigns(signs: readonly ReadSign[] | null | undefined, text: string, strokes: number): { sign: string; strokes: readonly number[] }[] {
  const right = plainSum(text).replace(/−/g, "-");
  if (!/^-?[\d.]+$/.test(right)) return [];
  if (signs?.length === right.length) return signs.map((s, i) => ({ sign: right[i], strokes: s.strokes }));
  // One digit is all of the ink, also when it was taken for two or for nothing.
  return right.length === 1 && strokes <= 4 ? [{ sign: right, strokes: Array.from({ length: strokes }, (_v, i) => i) }] : [];
}

export interface PenAnswer extends PenCell { text: string; signs?: readonly ReadSign[] | null }

/**
 * The board with the numbers in their cells instead of the ink. Cells with nothing typed keep their ink.
 * Null when the table or some of the ink has changed since it was read.
 */
export function fillFromPen(items: readonly Item[], table: TableItem, answers: readonly PenAnswer[], fit: (next: TableItem, before: TableItem) => TableItem): readonly Item[] | null {
  const filled = answers.filter((a) => a.text.trim());
  const here = new Set(items);
  if (!filled.length || !here.has(table) || filled.some((a) => a.ink.some((s) => !here.has(s)))) return null;
  const next = fit(filled.reduce((t, a) => setCellText(t, a.at, a.text.trim()), table), table);
  const rest = deleteItems(items, new Set(filled.flatMap((a) => a.ink.map((s) => s.id))));
  // A long number can make its row taller.
  return followCells(rest, penCells(rest, table), table, next);
}
