import type { TableCell, TableItem } from "./types";

// Math in table cells: =SUM(A1:A5), =B2*3. Pure. The saved text stays as typed and the
// result is worked out from it, so nothing here is written to a board.
// Text that can't be read as math ("=)", "= done") is ordinary words.

/** Longer text is words. This also limits how deep brackets can nest. */
const MAX_FORMULA = 1000;

interface Ref { row: number; col: number }
type Op = "+" | "-" | "*" | "/" | "^";
type Node =
  | { kind: "number"; value: number }
  | { kind: "ref"; at: Ref }
  | { kind: "gone" }
  | { kind: "negative"; of: Node }
  | { kind: "op"; op: Op; a: Node; b: Node }
  | { kind: "call"; name: string; args: Arg[] };
interface Range { from: Ref; to: Ref }
type Arg = Node | ({ kind: "range" } & Range) | { kind: "goneRange" };
/** `needs`: the cells it looks at. */
interface Formula { root: Node; needs: readonly Range[] }

class MathError {
  /** `loop`: cells that need each other all say so, instead of pointing at one another. */
  constructor(readonly message: string, readonly loop = false) {}
}
type Value = number | string | MathError;

const LOOP = new MathError("Goes in a circle", true);
const GONE = "#REF!";

/** 0 is A, 26 is AA. */
export function columnName(col: number): string {
  return (col >= 26 ? columnName(Math.floor(col / 26) - 1) : "") + String.fromCharCode(65 + (col % 26));
}
const columnIndex = (name: string) => [...name.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
export const cellName = ({ row, col }: Ref) => columnName(col) + (row + 1);

/** Whether someone is typing a formula, finished or not. */
export const startsFormula = (text: string) => text.trimStart().startsWith("=");

// ----- reading ---------------------------------------------------------------

const TOKEN = /\s*(?:(\d+(?:\.\d*)?|\.\d+)(?![\w.])|\$?([A-Za-z]{1,2})\$?([1-9]\d{0,3})(?![\w(])|([A-Za-z]+)(?=\s*\()|(#REF!)|([-+*/^(),;:]))/iy;
type Token = { kind: "number"; value: number } | { kind: "ref"; at: Ref } | { kind: "name"; name: string } | { kind: "gone" } | { kind: "sign"; sign: string };

function tokens(text: string): Token[] | null {
  // A phone keyboard has these signs.
  const src = text.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").trim();
  const out: Token[] = [];
  TOKEN.lastIndex = 1;
  while (TOKEN.lastIndex < src.length) {
    const m = TOKEN.exec(src);
    if (!m) return null;
    if (m[1]) out.push({ kind: "number", value: Number(m[1]) });
    else if (m[2]) out.push({ kind: "ref", at: { col: columnIndex(m[2]), row: Number(m[3]) - 1 } });
    else if (m[4]) out.push({ kind: "name", name: m[4].toUpperCase() });
    else if (m[5]) out.push({ kind: "gone" });
    else out.push({ kind: "sign", sign: m[6] });
  }
  return out;
}

/** The formula as a tree, or null when the text isn't one. */
function read(text: string): Formula | null {
  if (!startsFormula(text) || text.length > MAX_FORMULA) return null;
  const list = tokens(text);
  if (!list) return null;
  const needs: Range[] = [];
  let i = 0;
  const take = (signs: string): string | null => {
    const t = list[i];
    if (t?.kind !== "sign" || !signs.includes(t.sign)) return null;
    i++;
    return t.sign;
  };
  // As in Excel, the last brackets can be left open.
  const close = () => !!take(")") || i === list.length;
  const chain = (signs: string, next: () => Node | null) => (): Node | null => {
    let a = next();
    for (let op; a && (op = take(signs)); ) {
      const b = next();
      a = b && { kind: "op", op: op as Op, a, b };
    }
    return a;
  };
  const single = (): Node | null => {
    const t = list[i++];
    if (!t) return null;
    if (t.kind === "sign") {
      if (t.sign === "+") return single();
      if (t.sign === "-") {
        const of = single();
        return of && { kind: "negative", of };
      }
      const inner = t.sign === "(" ? sum() : null;
      return inner && close() ? inner : null;
    }
    if (t.kind === "ref") needs.push({ from: t.at, to: t.at });
    if (t.kind !== "name") return t;
    take("(");
    const args: Arg[] = [];
    do {
      const a = arg();
      if (!a) return null;
      args.push(a);
    } while (take(",;"));
    return close() ? { kind: "call", name: t.name, args } : null;
  };
  const sum = chain("+-", chain("*/", chain("^", single)));
  const arg = (): Arg | null => {
    const from = sum();
    if (!from || !take(":")) return from;
    const to = list[i++];
    if (from.kind === "gone" && to?.kind === "gone") return { kind: "goneRange" };
    if (from.kind !== "ref" || to?.kind !== "ref") return null;
    const a = from.at, b = to.at;
    const range = {
      from: { row: Math.min(a.row, b.row), col: Math.min(a.col, b.col) },
      to: { row: Math.max(a.row, b.row), col: Math.max(a.col, b.col) },
    };
    needs.push(range);
    return { kind: "range", ...range };
  };
  const root = sum();
  return root && i === list.length ? { root, needs } : null;
}

const formulas = new WeakMap<TableCell, Formula | null>();
function formulaOf(cell: TableCell): Formula | null {
  if (!startsFormula(cell.text)) return null;
  let formula = formulas.get(cell);
  if (formula === undefined) formulas.set(cell, (formula = read(cell.text)));
  return formula;
}

/** A formula that is one function of one range, as in =SUM(A1:A5). */
export interface Total extends Range { name: string }
export function totalIn(cell: TableCell): Total | null {
  const root = formulaOf(cell)?.root;
  if (root?.kind !== "call" || root.args.length !== 1) return null;
  const [range] = root.args;
  return range.kind === "range" ? { name: root.name, from: range.from, to: range.to } : null;
}

// ----- working it out ----------------------------------------------------------

/** 1200, 1,200, -3.5 and .5 are numbers. Everything else is words, also "3 days". */
const NUMBER = /^[-+−]?(?:\d{1,3}(?:,\d{3})+(?:\.\d*)?|\d+(?:\.\d*)?|\.\d+)$/;
export const isNumber = (text: string) => NUMBER.test(text.trim());
const numberIn = (text: string) => (NUMBER.test(text) ? Number(text.replace(/,/g, "").replace("−", "-")) : null);

const add = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
/** What a function makes of the cells and numbers it is given. SUM, AVERAGE and COUNT skip words and empty cells. */
const FUNCTIONS = new Map<string, (numbers: number[], filled: number) => number | MathError>([
  ["SUM", add],
  ["AVERAGE", (n) => (n.length ? add(n) / n.length : new MathError("No numbers"))],
  ["COUNT", (n) => n.length],
  ["COUNTA", (_n, filled) => filled],
]);

/** Up to 4 decimals, or 4 digits below 1. `commas` when the numbers it came from have them. */
function show(n: number, commas: boolean): string {
  if (Math.abs(n) >= 1e15) return String(Number(n.toPrecision(12)));
  const digits = Math.abs(n) < 1 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 4 };
  return (n + 0).toLocaleString("en-US", { ...digits, useGrouping: commas });
}

/** A cell as the board shows it. `typed` shows the formula itself, for the cell being typed in. */
export interface ShownCell extends TableCell { readonly error?: true; readonly typed?: true }
type Cells = TableItem["cells"];

function workOut(cells: Cells): readonly (readonly ShownCell[])[] {
  interface Done { value: Value; commas: boolean }
  // Null while a formula waits for the cells it needs. One that needs a waiting cell is in a loop.
  const done = new Map<TableCell, Done | null>();

  const valueAt = (at: Ref): Done => {
    const cell = cells[at.row]?.[at.col];
    if (!cell) return { value: new MathError(`No cell ${cellName(at)}`), commas: false };
    if (formulaOf(cell)) return done.get(cell) ?? { value: LOOP, commas: false };
    let result = done.get(cell);
    if (!result) {
      const text = cell.text.trim();
      const n = numberIn(text);
      done.set(cell, (result = { value: n ?? text, commas: n !== null && text.includes(",") }));
    }
    return result;
  };

  const solve = (tree: Node): Done => {
    let commas = false;
    const look = (at: Ref): Value => {
      const got = valueAt(at);
      commas ||= got.commas;
      const { value } = got;
      // The cell with the problem says what it is. A missing one can't.
      return value instanceof MathError && !value.loop && cells[at.row]?.[at.col] ? new MathError(`Check ${cellName(at)}`) : value;
    };
    const number = (node: Node): number | MathError => {
      const v = run(node);
      if (typeof v !== "string") return v;
      return v ? new MathError(node.kind === "ref" ? `${cellName(node.at)} isn't a number` : "Not a number") : 0;
    };
    const call = (name: string, args: readonly Arg[]): number | MathError => {
      const make = FUNCTIONS.get(name);
      if (!make) return new MathError(`Can't do ${name}`);
      const numbers: number[] = [];
      let filled = 0;
      for (const a of args) {
        if (a.kind === "goneRange") return new MathError("Cells were deleted");
        const [from, to] = a.kind === "range" ? [a.from, a.to] : a.kind === "ref" ? [a.at, a.at] : [];
        if (!from || !to) {
          const n = number(a as Node);
          if (n instanceof MathError) return n;
          numbers.push(n);
          filled++;
          continue;
        }
        if (!cells[to.row]?.[to.col]) return new MathError(`No cell ${cellName(to)}`);
        for (let row = from.row; row <= to.row; row++) for (let col = from.col; col <= to.col; col++) {
          const v = look({ row, col });
          if (v instanceof MathError) return v;
          if (typeof v === "number") numbers.push(v);
          if (v !== "") filled++;
        }
      }
      return make(numbers, filled);
    };
    const run = (node: Node): Value => {
      switch (node.kind) {
        case "number": return node.value;
        case "ref": return look(node.at);
        case "gone": return new MathError("Cell was deleted");
        case "call": return call(node.name, node.args);
        case "negative": {
          const n = number(node.of);
          return n instanceof MathError ? n : -n;
        }
        case "op": {
          const a = number(node.a);
          if (a instanceof MathError) return a;
          const b = number(node.b);
          if (b instanceof MathError) return b;
          if (node.op === "/" && b === 0) return new MathError("Can't divide by 0");
          return node.op === "+" ? a + b : node.op === "-" ? a - b : node.op === "*" ? a * b : node.op === "/" ? a / b : a ** b;
        }
      }
    };
    let value = run(tree);
    // =A1 of an empty cell is 0, as in Excel.
    if (value === "") value = 0;
    if (typeof value === "number" && !Number.isFinite(value)) value = new MathError("No answer");
    return { value, commas };
  };

  // The cells a formula needs come first. A list instead of recursion: 2,000 cells can build on each other.
  const waiting = cells.flat().filter(formulaOf);
  for (let cell; (cell = waiting[waiting.length - 1]); ) {
    const { root, needs } = formulaOf(cell)!;
    if (!done.has(cell)) {
      done.set(cell, null);
      for (const { from, to } of needs) for (const r of cells.slice(from.row, to.row + 1)) for (const c of r.slice(from.col, to.col + 1)) {
        if (!done.has(c) && formulaOf(c)) waiting.push(c);
      }
    } else {
      if (!done.get(cell)) done.set(cell, solve(root));
      waiting.pop();
    }
  }

  return cells.map((r, row) => r.map((cell, col): ShownCell => {
    if ((cell as ShownCell).typed || !formulaOf(cell)) return cell;
    const { value, commas } = valueAt({ row, col });
    if (value instanceof MathError) return { ...cell, text: value.message, error: true };
    return { ...cell, text: typeof value === "number" ? show(value, commas) : value };
  }));
}

const shown = new WeakMap<Cells, readonly (readonly ShownCell[])[]>();
/** The cells with results instead of formulas: the same list when there are none. */
export function shownCells(cells: Cells): readonly (readonly ShownCell[])[] {
  let result = shown.get(cells);
  if (!result) shown.set(cells, (result = cells.some((r) => r.some(formulaOf)) ? workOut(cells) : cells));
  return result;
}

// ----- keeping up with rows and columns --------------------------------------------

/** What happened to the rows or columns. `swap` trades `at` with the one after it. */
export interface LineChange { axis: "row" | "col"; kind: "add" | "remove" | "swap"; at: number }

const REFS = /(?<![\w$])(\$?)([A-Za-z]{1,2})(\$?)([1-9]\d{0,3})(?:\s*:\s*(\$?)([A-Za-z]{1,2})(\$?)([1-9]\d{0,3}))?(?![\w(])/g;

/** Where one row or column went, or null when it is gone. */
function moved({ kind, at }: LineChange, i: number): number | null {
  if (kind === "add") return i >= at ? i + 1 : i;
  if (kind === "remove") return i === at ? null : i > at ? i - 1 : i;
  return i === at ? at + 1 : i === at + 1 ? at : i;
}

interface Around {
  /** The formula's own row or column. */
  own: number;
  /** The formula stands in line with the range, as a total under a list does. */
  inLine: boolean;
  /** A list in the other direction: one row, when rows change. */
  across: boolean;
  header: boolean;
}

/** Where a range went. */
function movedRange(change: LineChange, lo: number, hi: number, { own, inLine, across, header }: Around): [number, number] | null {
  const { axis, kind, at } = change;
  if (kind === "remove") return lo === hi && lo === at ? null : [lo > at ? lo - 1 : lo, hi >= at ? hi - 1 : hi];
  if (kind === "add") {
    // A row added right after the list, or between the header row and the list, belongs to it.
    // A formula beside the first or last row is a sum so far, which keeps its rows.
    const joinsEnd = !across && own !== hi && hi === at - 1;
    const joinsStart = !across && own !== lo && lo === at && at === 1 && axis === "row" && header;
    return [lo >= at && !joinsStart ? lo + 1 : lo, hi >= at || joinsEnd ? hi + 1 : hi];
  }
  // A total that moves up or down past the end of its list takes a row out of it or into it.
  if (inLine && !across) {
    if (own === at + 1 && hi === at && lo < hi) return [lo, hi - 1];
    if (own === at && hi === at - 1) return [lo, hi + 1];
    if (own === at && lo === at + 1 && lo < hi) return [lo + 1, hi];
    if (own === at + 1 && lo === at + 2) return [lo - 1, hi];
  }
  if (lo === hi) lo = hi = moved(change, lo)!;
  return [lo, hi];
}

/** Cells whose formulas point at the same cells as before `change`. Call it with the cells from before. */
export function followLines(cells: Cells, change: LineChange, header: boolean): Cells {
  const { axis } = change;
  return cells.map((r, row) => r.map((cell, col) => {
    if (!formulaOf(cell)) return cell;
    const text = cell.text.replace(REFS, (whole, c1: string, colA: string, r1: string, rowA: string, c2?: string, colB?: string, r2?: string, rowB?: string) => {
      const a = { row: Number(rowA) - 1, col: columnIndex(colA) };
      const write = (at: Ref, c: string, r: string) => `${c}${columnName(at.col)}${r}${at.row + 1}`;
      if (!colB || !rowB) {
        const to = moved(change, a[axis]);
        return to === null ? GONE : to === a[axis] ? whole : write({ ...a, [axis]: to }, c1, r1);
      }
      const b = { row: Number(rowB) - 1, col: columnIndex(colB) };
      const lo = { row: Math.min(a.row, b.row), col: Math.min(a.col, b.col) };
      const hi = { row: Math.max(a.row, b.row), col: Math.max(a.col, b.col) };
      const here = { row, col }, other = axis === "row" ? "col" : "row";
      const inLine = here[other] >= lo[other] && here[other] <= hi[other];
      const across = lo[axis] === hi[axis] && lo[other] < hi[other];
      const to = movedRange(change, lo[axis], hi[axis], { own: here[axis], inLine, across, header });
      if (!to) return `${GONE}:${GONE}`;
      if (to[0] === lo[axis] && to[1] === hi[axis]) return whole;
      return `${write({ ...lo, [axis]: to[0] }, c1, r1)}:${write({ ...hi, [axis]: to[1] }, c2 ?? "", r2 ?? "")}`;
    });
    return text === cell.text ? cell : { ...cell, text };
  }));
}
