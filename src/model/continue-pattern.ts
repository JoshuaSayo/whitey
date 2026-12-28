// Continue a pattern: from three or more pieces in an even row, the piece that comes
// next. Spacing, a repeating look and numbers in the words carry on. Fixed rules only,
// and nothing is offered when they don't fit. Pure: no DOM.

import { isBoardFrame } from "./board-frames";
import { datesIn } from "./dates";
import { itemBBox, itemsBBox } from "./geometry";
import { isPanel } from "./masks";
import { copyItems } from "./operations";
import type { Item, TextItem, Vec } from "./types";

/** How far a piece may be from its exact place or size, as a share. */
const SLACK = 0.15;
const MAX_PIECES = 200;

interface Piece { items: Item[]; at: Vec; size: number }

const wordsOf = (it: Item): string | undefined =>
  it.type === "note" || (it.type === "text" && !it.tex) ? it.text : it.type === "shape" ? it.label : undefined;

/** Groups count as one piece, in the order of the row. */
function piecesOf(selected: readonly Item[]): Piece[] {
  const groups = new Map<string, Item[]>();
  for (const it of selected) {
    const key = it.groupId ?? it.id;
    groups.set(key, [...(groups.get(key) ?? []), it]);
  }
  const pieces = [...groups.values()].map((items): Piece => {
    const b = itemsBBox(items);
    return { items, at: { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }, size: Math.max(b.maxX - b.minX, b.maxY - b.minY) };
  });
  const spread = (axis: "x" | "y") => Math.max(...pieces.map((p) => p.at[axis])) - Math.min(...pieces.map((p) => p.at[axis]));
  const axis = spread("x") >= spread("y") ? "x" : "y";
  return pieces.sort((a, b) => a.at[axis] - b.at[axis]);
}

/** The step from one piece to the next, or null when they aren't evenly spaced in a line. */
function stepOf(pieces: readonly Piece[]): Vec | null {
  const n = pieces.length - 1, first = pieces[0].at, last = pieces[n].at;
  const step = { x: (last.x - first.x) / n, y: (last.y - first.y) / n };
  const length = Math.hypot(step.x, step.y);
  if (!(length > 0.05 * Math.max(...pieces.map((p) => p.size)))) return null;
  return pieces.every(({ at }, i) => Math.hypot(at.x - first.x - i * step.x, at.y - first.y - i * step.y) <= SLACK * length) ? step : null;
}

/** Everything about an item's look except its place, size and words. */
function look(it: Item): string {
  const { id: _id, groupId: _group, ...rest } = it;
  const skip = new Set(["x", "y", "w", "h", "x1", "y1", "x2", "y2", "text", "label", "marks", "hand", "sketch"]);
  return JSON.stringify(rest, (key, v) => (skip.has(key) ? undefined : key === "points" ? v.length : v));
}

function dimensions(it: Item): number[] {
  if (it.type === "shape") return [it.x2 - it.x1, it.y2 - it.y1];
  if (it.type === "text") return [];
  if (it.type === "note") return [it.w];
  const b = itemBBox(it);
  return [b.maxX - b.minX, b.maxY - b.minY];
}

function alike(a: Piece, b: Piece): boolean {
  return a.items.length === b.items.length && a.items.every((it, i) => {
    const other = b.items[i];
    if (look(it) !== look(other)) return false;
    const p = dimensions(it), q = dimensions(other);
    const slack = SLACK * Math.max(...p.map(Math.abs), ...q.map(Math.abs));
    return p.every((v, d) => Math.abs(v - q[d]) <= slack);
  });
}

/** The smallest number of pieces after which `same` holds again, or the whole row when it never does. */
function periodOf(n: number, same: (a: number, b: number) => boolean): number {
  for (let k = 1; k < n; k++) {
    let fits = true;
    for (let i = k; i < n && fits; i++) fits = same(i, i - k);
    if (fits) return k;
  }
  return n;
}

const NUMBER = /\d+/g;

/** "Chapter 1", "Chapter 2", "Chapter 3" to "Chapter 4". Null when the numbers don't step evenly. */
function count(row: readonly string[]): string | null {
  const last = row[row.length - 1];
  if (row.some((t) => t.replace(NUMBER, "#") !== last.replace(NUMBER, "#"))) return null;
  const numbers = row.map((t) => (t.match(NUMBER) ?? []).map(Number));
  let i = 0, ok = true;
  const next = last.replace(NUMBER, (written) => {
    const col = numbers.map((r) => r[i]);
    i++;
    const step = col[1] - col[0], value = col[col.length - 1] + step;
    ok &&= value >= 0 && Number.isSafeInteger(value) && col.every((v, j) => !j || v - col[j - 1] === step);
    return written.startsWith("0") ? String(value).padStart(written.length, "0") : String(value);
  });
  // Counting on from "Jan 31" gives no date.
  const today = new Date();
  return ok && datesIn(last, today).length === datesIn(next, today).length ? next : null;
}

/** The words of the next piece, one for each item that has any. */
function nextWords(pieces: readonly Piece[]): string[] | null {
  const rows = pieces.map((p) => p.items.flatMap((it) => wordsOf(it) ?? []));
  if (rows.every((r) => r.every((w) => !w))) return rows[0].map(() => "");
  if (rows.every((r) => r.length === rows[0].length)) {
    const counted = rows[0].map((_, i) => count(rows.map((r) => r[i])));
    if (counted.every((w) => w !== null)) return counted;
  }
  const k = periodOf(rows.length, (a, b) => rows[a].join("\n") === rows[b].join("\n"));
  return k < rows.length ? rows[rows.length - k] : null;
}

function withWords(it: Item, words: string): Item {
  if (it.type === "shape") return { ...it, label: words };
  if (it.type === "note") return { ...it, text: words };
  if (it.type !== "text" || !it.marks) return { ...it, text: words } as TextItem;
  // Styled words keep their style where a number got longer.
  const before = [...it.text.matchAll(NUMBER)], after = [...words.matchAll(NUMBER)];
  if (before.length !== after.length) return { ...it, text: words, marks: undefined };
  const move = (p: number) => before.reduce((at, m, i) => (m.index + m[0].length <= p ? at + after[i][0].length - m[0].length : at), p);
  return { ...it, text: words, marks: it.marks.map((m) => ({ ...m, from: move(m.from), to: move(m.to) })) };
}

/** The new items after the selected row, or null when it isn't a pattern Whitey can carry on. */
export function nextInPattern(items: readonly Item[], selection: ReadonlySet<string>): Item[] | null {
  if (selection.size < 3) return null;
  const selected = items.filter((it) => selection.has(it.id));
  if (selected.some((it) => isBoardFrame(it) || isPanel(it) || (it.type === "shape" && it.connector) || (it.type === "note" && it.topic))) return null;
  const pieces = piecesOf(selected), n = pieces.length;
  if (n < 3 || n > MAX_PIECES) return null;
  const step = stepOf(pieces), words = step && nextWords(pieces);
  if (!words) return null;
  const source = pieces[n - periodOf(n, (a, b) => alike(pieces[a], pieces[b]))];
  const holders = source.items.filter((it) => wordsOf(it) !== undefined);
  if (holders.length !== words.length) return null;
  const last = pieces[n - 1].at;
  let i = 0;
  return copyItems(source.items, last.x + step!.x - source.at.x, last.y + step!.y - source.at.y)
    .map((it) => (wordsOf(it) === undefined ? it : withWords(it, words[i++])));
}
