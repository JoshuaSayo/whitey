// Handwriting for Find: pen strokes are grouped into written lines here, the
// device's handwriting recognizer reads each line (Windows Ink on Windows, ML Kit
// on Android, a bundled reader on Linux; see src-tauri/src/ink.rs), and Find matches the
// words it guessed. Pure functions only: no DOM, unit-tested.

import { itemBBox, itemsBBox } from "./geometry";
import type { BBox, Item, StrokeItem } from "./types";

/** A group of strokes that reads as one line of handwriting. */
export interface InkLine {
  /** Stable while the same strokes exist (moving or resizing keeps it). */
  key: string;
  ids: string[];
  bbox: BBox;
}

/** Recognizer guesses for one line: the most likely reading first. */
export interface InkEntry {
  ids: string[];
  texts: string[];
}

/** Boards with more strokes than this are not read (it would take too long on a phone). */
export const MAX_INK_STROKES = 6000;
/** A line with more strokes than this is almost certainly a drawing. */
export const MAX_LINE_STROKES = 300;

const height = (b: BBox) => b.maxY - b.minY;
const width = (b: BBox) => b.maxX - b.minX;

/**
 * Should strokes a and b be read together? Letters of a word sit side by side at
 * a similar height with small gaps; dots and accents sit just above a taller
 * letter; strokes on the next line don't overlap vertically.
 */
export function strokesLink(a: BBox, b: BBox): boolean {
  const ha = Math.max(height(a), 1);
  const hb = Math.max(height(b), 1);
  const large = Math.max(ha, hb);
  const small = Math.min(ha, hb);
  const xGap = Math.max(0, Math.max(a.minX, b.minX) - Math.min(a.maxX, b.maxX));
  const yOverlap = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  const yGap = Math.max(0, -yOverlap);
  // Dots, accents and t-crossings: a small mark close to a letter.
  const big = ha >= hb ? a : b;
  const tiny = ha >= hb ? b : a;
  const tinySize = Math.max(width(tiny), height(tiny), 1);
  if (tinySize <= 0.45 * large && large <= 15 * tinySize + 10 && width(big) <= 3 * large) {
    if (xGap <= 0.4 * large && yGap <= 0.6 * large) return true;
  }
  // A capital T or H can have a wide horizontal stroke crossing a narrow stem.
  // Require overlap so underlines and writing on the next row remain separate.
  if (small < large * 0.32 && width(tiny) <= large * 1.4 && width(big) < large * 0.6 &&
      xGap === 0 && yOverlap > 0) return true;
  if (large > 4 * small + 4) return false;
  return yOverlap >= 0.3 * small && xGap <= 0.9 * large;
}

/** Group strokes into lines of handwriting, in reading order. */
export function inkLines(items: readonly Item[]): InkLine[] {
  // Highlighter marks and hidden layers are not handwriting to read.
  const strokes = items.filter((i): i is StrokeItem => i.type === "stroke" && !i.highlight && !i.hidden);
  if (strokes.length === 0 || strokes.length > MAX_INK_STROKES) return [];
  const boxes = strokes.map(itemBBox);
  const parent = strokes.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  // Sweep left to right so only nearby strokes are compared.
  const order = boxes.map((_, i) => i).sort((p, q) => boxes[p].minX - boxes[q].minX);
  for (let oi = 0; oi < order.length; oi++) {
    const i = order[oi];
    const a = boxes[i];
    // The farthest any stroke can be from `a` and still link to it (see strokesLink).
    const ha = Math.max(height(a), 1);
    const reach = Math.max(0.9 * (4 * ha + 4), 0.4 * (15 * Math.max(width(a), ha, 1) + 10)) + 1;
    for (let oj = oi + 1; oj < order.length; oj++) {
      const j = order[oj];
      if (boxes[j].minX - a.maxX > reach) break;
      if (strokesLink(a, boxes[j])) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, number[]>();
  strokes.forEach((_, i) => {
    const r = find(i);
    const g = groups.get(r);
    if (g) g.push(i);
    else groups.set(r, [i]);
  });
  const lines: InkLine[] = [];
  for (const g of groups.values()) {
    if (g.length > MAX_LINE_STROKES) continue;
    // Keep the order she wrote them in (the board order), which recognizers like.
    g.sort((p, q) => p - q);
    const ids = g.map((i) => strokes[i].id);
    lines.push({ key: [...ids].sort().join("|"), ids, bbox: itemsBBox(g.map((i) => strokes[i])) });
  }
  lines.sort((a, b) => (Math.abs(a.bbox.minY - b.bbox.minY) < 0.5 * Math.min(height(a.bbox), height(b.bbox)) ? a.bbox.minX - b.bbox.minX : a.bbox.minY - b.bbox.minY));
  return lines;
}

function pointBounds(s: StrokeItem): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < s.points.length; i += 3) {
    minX = Math.min(minX, s.points[i]);
    maxX = Math.max(maxX, s.points[i]);
    minY = Math.min(minY, s.points[i + 1]);
    maxY = Math.max(maxY, s.points[i + 1]);
  }
  return minX <= maxX ? { minX, minY, maxX, maxY } : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
}

/** Writing height recognizers expect, in pixels (roughly a line written at 100%). */
const TARGET_HEIGHT = 60;

/**
 * The strokes of a line as flat [x0, y0, x1, y1, …] lists, moved to the origin and
 * scaled to a normal handwriting size, so text written while zoomed far in or
 * out reads the same. Points closer than half a pixel are dropped.
 */
export function inkStrokesForRecognizer(strokes: readonly StrokeItem[]): number[][] {
  // The pen's path itself, without the line width that item boxes include.
  const boxes = strokes.map(pointBounds);
  const b = boxes.reduce((u, x) => ({ minX: Math.min(u.minX, x.minX), minY: Math.min(u.minY, x.minY), maxX: Math.max(u.maxX, x.maxX), maxY: Math.max(u.maxY, x.maxY) }), boxes[0] ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 });
  const hs = boxes.map(height).sort((p, q) => p - q);
  // The median stroke height is about one letter tall.
  const letter = Math.max(hs[Math.floor(hs.length / 2)] ?? 1, (b.maxY - b.minY) / 4, 0.5);
  const k = TARGET_HEIGHT / letter;
  return strokes.map((s) => {
    const out: number[] = [];
    let lx = Infinity;
    let ly = Infinity;
    for (let i = 0; i < s.points.length; i += 3) {
      const x = Math.round(((s.points[i] - b.minX) * k + 10) * 10) / 10;
      const y = Math.round(((s.points[i + 1] - b.minY) * k + 10) * 10) / 10;
      if (Math.abs(x - lx) < 0.5 && Math.abs(y - ly) < 0.5 && i + 3 < s.points.length) continue;
      out.push(x, y);
      lx = x;
      ly = y;
    }
    if (out.length === 2) out.push(out[0] + 0.5, out[1] + 0.5); // a dot still needs two points
    return out;
  });
}

// ----- matching recognizer guesses -----------------------------------------------

/** Edit distance, stopping early once it passes `max`. */
export function editDistance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** How many letters a handwritten word may be off by and still count as a match. */
function allowedSlips(word: string): number {
  if (word.length >= 8) return 2;
  if (word.length >= 4) return 1;
  return 0;
}

/**
 * Does a recognizer guess (already normalized) contain the query (normalized)?
 * Exact containment first; otherwise each query word may be one or two letters
 * off a guessed word, because handwriting guesses are rarely perfect.
 */
export function inkTextMatches(guess: string, query: string): boolean {
  if (!query) return false;
  if (guess.includes(query)) return true;
  const qw = query.split(" ").filter(Boolean);
  const gw = guess.replace(/[^\p{L}\p{N} ]+/gu, " ").split(" ").filter(Boolean);
  if (qw.length === 0 || gw.length < qw.length) return false;
  if (qw.every((w) => allowedSlips(w) === 0)) return false;
  for (let start = 0; start + qw.length <= gw.length; start++) {
    let ok = true;
    for (let k = 0; k < qw.length && ok; k++) {
      const q = qw[k];
      const g = gw[start + k];
      // The last query word may be the start of a longer word ("rec" finds "recipe").
      const last = k === qw.length - 1;
      const slips = allowedSlips(q);
      ok =
        g === q ||
        (last && g.startsWith(q)) ||
        editDistance(q, g, 2) <= slips ||
        (last && g.length > q.length && editDistance(q, g.slice(0, q.length), 2) <= slips);
    }
    if (ok) return true;
  }
  return false;
}
