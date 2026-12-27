// Reads one line of handwritten math by comparing shapes: each symbol's path is laid over saved
// samples of 0 to 9 and the signs, and the closest one wins. No trained model and nothing leaves
// the device (D132). Pure.

/** A pen stroke as [x, y, x, y, …], in the order it was drawn. */
export type Path = readonly number[];
/** Points each symbol is compared at. */
export const POINTS = 24;
/** How far apart in time two points may be matched. */
const BAND = 4;
/** What the direction of the pen counts for beside its place. */
const TURN = 0.15;
/** Her own writing wins from other people's when they are about as close. */
const OWN = 0.8;
/** A symbol has no more strokes than this. */
const MAX_PARTS = 4;
const MAX_STROKES = 60;
/** What each symbol costs, and one that sits over the one before it: a 4 isn't a 2 on a 1. */
const SPLIT = 0.03, OVER = 0.3, GAP = 0.5;
/** How far the signs of a sum are from their samples on average, at most. Of 250 simulated sums 4 went past it, and most words do. */
const WORDS = 0.095, GRAIN = 1;
/** How much nearer a letter has to be than the sign. */
const LETTER = 0.6;

export interface Sample { readonly sign: string; readonly shape: Float32Array; readonly own?: boolean }
interface Box { x0: number; y0: number; x1: number; y1: number }

export function boxOf(paths: readonly Path[]): Box {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of paths) for (let i = 0; i + 1 < p.length; i += 2) {
    b.x0 = Math.min(b.x0, p[i]); b.x1 = Math.max(b.x1, p[i]);
    b.y0 = Math.min(b.y0, p[i + 1]); b.y1 = Math.max(b.y1, p[i + 1]);
  }
  return b;
}

const union = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });

/** A stroke without the shake of a mouse or a hand: even steps, each pulled halfway to its neighbors. */
function calm(p: Path, step: number): number[] {
  const out: number[] = [p[0], p[1]];
  let left = step;
  for (let i = 2; i + 1 < p.length; i += 2) {
    const dx = p[i] - p[i - 2], dy = p[i + 1] - p[i - 1], d = Math.hypot(dx, dy);
    for (; left <= d; left += step) out.push(p[i - 2] + (dx * left) / d, p[i - 1] + (dy * left) / d);
    left -= d;
  }
  out.push(p[p.length - 2], p[p.length - 1]);
  for (let round = 0; round < 2; round++) {
    const was = out.slice();
    for (let i = 2; i < out.length - 2; i++) out[i] = (was[i - 2] + 2 * was[i] + was[i + 2]) / 4;
  }
  return out;
}

/** The path at POINTS even steps, centered and one unit big, as [x, y, dx, dy] each. Lifting the pen takes no steps. */
export function shapeOf(raw: readonly Path[]): Float32Array {
  const around = boxOf(raw), step = Math.max(around.x1 - around.x0, around.y1 - around.y0) / 24;
  const paths = step > 0 ? raw.map((p) => calm(p, step)) : raw;
  const xs: number[] = [], ys: number[] = [], at: number[] = [];
  let length = 0;
  for (const p of paths) for (let i = 0; i + 1 < p.length; i += 2) {
    if (i) length += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    length += 1e-6;
    xs.push(p[i]); ys.push(p[i + 1]); at.push(length);
  }
  const out = new Float32Array(POINTS * 4);
  const b = boxOf(paths), size = Math.max(b.x1 - b.x0, b.y1 - b.y0) || 1;
  let k = 0, mx = 0, my = 0;
  for (let n = 0; n < POINTS; n++) {
    const want = at[0] + ((length - at[0]) * n) / (POINTS - 1);
    while (k < at.length - 2 && at[k + 1] < want) k++;
    const j = Math.min(k + 1, at.length - 1);
    const t = j === k ? 0 : Math.max(0, Math.min(1, (want - at[k]) / (at[j] - at[k])));
    out[n * 4] = xs[k] + (xs[j] - xs[k]) * t;
    out[n * 4 + 1] = ys[k] + (ys[j] - ys[k]) * t;
    mx += out[n * 4] / POINTS; my += out[n * 4 + 1] / POINTS;
  }
  for (let n = 0; n < POINTS; n++) {
    out[n * 4] = (out[n * 4] - mx) / size;
    out[n * 4 + 1] = (out[n * 4 + 1] - my) / size;
  }
  return turned(out);
}

/** Fill in the directions from the places. */
function turned(out: Float32Array): Float32Array {
  for (let n = 0; n < POINTS; n++) {
    const a = Math.max(0, n - 1) * 4, b = Math.min(POINTS - 1, n + 1) * 4;
    const dx = out[b] - out[a], dy = out[b + 1] - out[a + 1], d = Math.hypot(dx, dy) || 1;
    out[n * 4 + 2] = (dx / d) * TURN;
    out[n * 4 + 3] = (dy / d) * TURN;
  }
  return out;
}

const row = new Float64Array(POINTS + 1), next = new Float64Array(POINTS + 1);
/** How far one shape is from another, 0 for the same. Gives up past `limit`. */
export function distance(a: Float32Array, b: Float32Array, limit = Infinity): number {
  row.fill(Infinity); row[0] = 0;
  const stop = limit * POINTS;
  for (let i = 0; i < POINTS; i++) {
    next.fill(Infinity);
    let least = Infinity;
    for (let j = Math.max(0, i - BAND), end = Math.min(POINTS - 1, i + BAND); j <= end; j++) {
      const p = i * 4, q = j * 4;
      const x = a[p] - b[q], y = a[p + 1] - b[q + 1], u = a[p + 2] - b[q + 2], v = a[p + 3] - b[q + 3];
      const d = Math.sqrt(x * x + y * y + u * u + v * v) + Math.min(row[j], row[j + 1], next[j]);
      next[j + 1] = d;
      if (d < least) least = d;
    }
    if (least > stop) return Infinity;
    row.set(next);
  }
  return row[POINTS] / POINTS;
}

/** The nearest signs with how far they are, closest first. */
export function nearest(shape: Float32Array, samples: readonly Sample[], ok: (sign: string) => boolean = () => true): [string, number][] {
  const best = new Map<string, number>();
  for (const s of samples) {
    if (!ok(s.sign)) continue;
    const w = s.own ? OWN : 1, known = best.get(s.sign) ?? Infinity;
    const d = distance(shape, s.shape, Math.min(known, 0.5) / w) * w;
    if (d < known) best.set(s.sign, d);
  }
  return [...best].sort((a, b) => a[1] - b[1]);
}

/** Ways to write a number that the 60 people of the samples hardly used, on a grid of 10 by 16. */
const RARE: [string, number[][]][] = [
  // A 4 in one go: across, up to the top and down through it.
  ["4", [[10, 10, 0, 10, 7, 0, 7, 16]]], ["4", [[10, 11, 1, 11, 5, 0, 5, 16]]], ["4", [[9, 10, 0, 10, 8, 0, 8, 16]]],
  // The same from the top, back up to it or over to the right.
  ["4", [[6, 0, 0, 11, 7, 11, 7, 0, 7, 16]]], ["4", [[1, 0, 0, 9, 8, 9, 8, 0, 8, 16]]], ["4", [[6, 0, 0, 11, 10, 11, 7, 5, 7, 16]]],
  // A 7 that starts with a hook, with and without a line through it.
  ["7", [[0, 3, 0, 0, 9, 0, 3, 16]]], ["7", [[1, 3, 0, 0, 9, 0, 6, 7, 5, 16]]], ["7", [[0, 4, 1, 0, 10, 1, 4, 16]]],
  ["7", [[0, 3, 0, 0, 9, 0, 3, 16], [2, 8, 9, 8]]], ["7", [[0, 0, 9, 0, 3, 16], [2, 8, 9, 8]]],
  // A narrow 2 that comes straight down into a loop, small or large.
  ["2", [[0, 4, 0, 2, 5, 0, 7, 4, 6, 10, 4, 16, 2, 15, 2, 11, 5, 10, 10, 13]]],
  ["2", [[0, 4, 2, 0, 6, 0, 8, 4, 6, 10, 2, 16, 0, 14, 2, 12, 5, 14, 10, 16]]],
  ["2", [[0, 3, 3, 0, 7, 1, 7, 6, 4, 13, 1, 16, 0, 13, 3, 12, 6, 15, 10, 14]]],
  ["2", [[3, 5, 3, 2, 5, 0, 8, 2, 8, 7, 6, 13, 2, 16, 0, 14, 1, 12, 3, 11, 7, 13, 10, 14]]],
  // An 8 as two circles, from the top or from the bottom.
  ["8", [[5, 0, 2, 2, 2, 5, 5, 7, 8, 5, 8, 2, 5, 0], [5, 7, 1, 10, 1, 14, 5, 16, 9, 14, 9, 10, 5, 7]]],
  ["8", [[5, 7, 1, 10, 1, 14, 5, 16, 9, 14, 9, 10, 5, 7], [5, 0, 2, 2, 2, 5, 5, 7, 8, 5, 8, 2, 5, 0]]],
  // A 5 with its own top line, a 4 with a slanted corner, and a 1 with a line under it.
  ["5", [[2, 0, 9, 0], [2, 0, 1, 7, 6, 6, 9, 9, 8, 14, 5, 16, 1, 15]]],
  ["5", [[0, 2, 14, 0], [4, 3, 3, 9, 9, 8, 13, 11, 11, 15, 5, 16]]],
  ["4", [[6, 0, 0, 6, 6, 9], [6, 0, 4, 16]]], ["4", [[5, 0, 0, 10, 10, 10], [7, 0, 7, 16]]],
  ["1", [[0, 6, 5, 0, 5, 16], [1, 16, 10, 16]]], ["1", [[0, 6, 5, 0], [5, 0, 5, 16], [1, 16, 10, 16]]],
];

/** The same strokes in every order, each drawn from either end. */
function everyWay(paths: number[][]): number[][][] {
  if (!paths.length) return [[]];
  return paths.flatMap((p, i) => {
    const back = p.map((_v, k) => p[p.length - 2 - (k - (k % 2)) + (k % 2)]);
    return everyWay(paths.filter((_p, k) => k !== i)).flatMap((rest) => [[p, ...rest], [back, ...rest]]);
  });
}

/** Signs people write in more ways than anyone needs samples of: straight lines and dots, and the rare numbers. */
export function madeSigns(): Sample[] {
  const out: Sample[] = [];
  const line = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y1];
  const add = (sign: string, ...paths: number[][]) => out.push({ sign, shape: shapeOf(paths) });
  for (const [sign, paths] of RARE) for (const way of paths.length > 1 ? everyWay(paths) : [paths]) add(sign, ...way);
  for (const w of [0.8, 1.2]) for (const lean of [0, 0.12]) {
    const across = line(-w / 2, 0.03, w / 2, -0.03), down = line(lean, -0.5, -lean, 0.5);
    add("+", across, down); add("+", down, across);
    add("+", across, [...down.slice(2), ...down.slice(0, 2)]); add("+", [...down.slice(2), ...down.slice(0, 2)], across);
  }
  for (const gap of [0.25, 0.4, 0.6]) {
    const top = line(-0.5, 0, 0.5, 0), low = line(-0.5, gap, 0.5, gap), back = line(0.5, gap, -0.5, gap);
    add("=", top, low); add("=", low, top); add("=", top, back);
  }
  for (const w of [0.45, 0.7, 1]) { add("/", line(w / 2, -0.5, -w / 2, 0.5)); add("/", line(-w / 2, 0.5, w / 2, -0.5)); }
  add("-", line(-0.5, 0, 0.5, 0)); add("-", line(0.5, 0, -0.5, 0)); add("-", line(-0.5, 0.06, 0.5, -0.06)); add("-", line(-0.5, -0.06, 0.5, 0.06));
  for (const w of [0.7, 1]) for (const flip of [false, true]) {
    const a = line(-w / 2, -0.5, w / 2, 0.5), b = flip ? line(w / 2, -0.5, -w / 2, 0.5) : line(-w / 2, 0.5, w / 2, -0.5);
    add("×", a, b); add("×", b, a);
  }
  return out;
}

export interface ReadSign {
  readonly sign: string;
  /** Which strokes, by their place in the list given. */
  readonly strokes: readonly number[];
  /** Other readings, closest first. */
  readonly others: readonly string[];
  /** Another reading was nearly as close. */
  readonly unsure: boolean;
}

const isLetter = (s: string) => s >= "a" && s <= "z";
const isDigit = (s: string) => s >= "0" && s <= "9";
const LONG = /[()/]/;
type Kind = "start" | "digit" | "dot" | "op" | "minus" | "open" | "close" | "equals";
const kindOf = (s: string): Kind => isDigit(s) ? "digit" : s === "." ? "dot" : s === "-" ? "minus" : s === "(" ? "open" : s === ")" ? "close" : s === "=" ? "equals" : "op";
const AFTER: Record<Kind, readonly Kind[]> = {
  start: ["digit", "dot", "minus", "open"],
  digit: ["digit", "dot", "op", "minus", "open", "close", "equals"],
  dot: ["digit"], // 1.2.3 is caught when the sum is worked out
  op: ["digit", "dot", "minus", "open"],
  minus: ["digit", "dot", "open"],
  open: ["digit", "dot", "minus", "open"],
  close: ["op", "minus", "open", "close", "equals"],
  equals: [],
};

/** Where a stroke is between two heights, left to right. */
function within(p: Path, y0: number, y1: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i], y = p[i + 1];
    if (y >= y0 && y <= y1) out.push(x);
    if (i) for (const edge of [y0, y1]) if ((p[i - 1] < edge) !== (y < edge)) out.push(p[i - 2] + ((x - p[i - 2]) * (edge - p[i - 1])) / (y - p[i - 1]));
  }
  return out;
}

const length = (p: Path) => { let d = 0; for (let i = 2; i < p.length; i += 2) d += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return d; };
/** Whether a longer stroke runs over all of a shorter one. */
function covers(long: Path, short: Path, near: number): boolean {
  if (length(long) <= 2 * length(short)) return false;
  for (let i = 0; i < short.length; i += 2) {
    let on = false;
    for (let k = 0; k < long.length - 2 && !on; k += 2) {
      const x = long[k], y = long[k + 1], dx = long[k + 2] - x, dy = long[k + 3] - y;
      const t = Math.max(0, Math.min(1, ((short[i] - x) * dx + (short[i + 1] - y) * dy) / (dx * dx + dy * dy || 1)));
      on = Math.hypot(short[i] - x - t * dx, short[i + 1] - y - t * dy) <= near;
    }
    if (!on) return false;
  }
  return true;
}

/** One line of math that ends in "=", see `read`. */
export const readLine = (strokes: readonly Path[], all: readonly Sample[], grain = 0) => read(strokes, all, grain, false);
/** A plain number such as 12, 3.5 or -4, see `read`. Words come out as numbers too: something else has to know that this is one. */
export const readNumber = (strokes: readonly Path[], all: readonly Sample[]) => read(strokes, all, 0, true);

/**
 * One line of math that ends in "=", or just a number, sign by sign from left to right, or null when it isn't one.
 * Every way to divide the strokes into symbols is weighed, and only readings that make sense
 * as a sum count: "1 + + 2 =" never does. `grain` is the size of a screen pixel: the shake in
 * tiny writing is large beside it.
 */
function read(strokes: readonly Path[], all: readonly Sample[], grain: number, number: boolean): ReadSign[] | null {
  const least = number ? 1 : 3;
  if (strokes.length < least || strokes.length > MAX_STROKES) return null;
  const samples = all.filter((s) => (number ? isDigit(s.sign) || s.sign === "-" : !isLetter(s.sign))), letters = all.filter((s) => isLetter(s.sign));
  let order = strokes.map((_s, i) => i);
  const boxes = strokes.map((s) => boxOf([s]));
  const mid = (i: number) => (boxes[i].x0 + boxes[i].x1) / 2;
  order.sort((a, b) => mid(a) - mid(b));
  // Strokes over each other are one number, as far as its height goes: the two circles of an 8, a 7 and its line.
  const stacks: Box[] = [];
  for (const i of order) {
    const b = boxes[i], last = stacks.at(-1);
    if (last && Math.min(last.x1, b.x1) - Math.max(last.x0, b.x0) > 0.4 * Math.min(last.x1 - last.x0, b.x1 - b.x0)) stacks[stacks.length - 1] = union(last, b);
    else stacks.push(b);
  }
  const tall = stacks.map((b) => b.y1 - b.y0).sort((a, b) => b - a);
  // How tall her numbers are: brackets and long strokes may be taller.
  const H = tall[Math.min(tall.length - 1, Math.floor(tall.length * 0.25))];
  if (!(H > 0)) return null;
  const big = stacks.filter((b) => b.y1 - b.y0 >= 0.5 * H).map((b) => (b.y0 + b.y1) / 2).sort((a, b) => a - b);
  const middle = big[big.length >> 1];
  // A bracket can curve over the number beside it: its place is where it is at the height of the numbers.
  const place = strokes.map((s, i) => {
    const xs = within(s, middle - 0.2 * H, middle + 0.2 * H);
    return xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : mid(i);
  });
  order.sort((a, b) => place[a] - place[b]);
  // A mouse button that bounces leaves a dot or a short piece on the ink of the same sign: it says nothing.
  order = order.filter((i) => !strokes.some((s, k) => k !== i && covers(s, strokes[i], 0.08 * H)));
  const n = order.length;
  if (n < least) return null;

  const small = (i: number, most = 0.24) => Math.max(boxes[i].x1 - boxes[i].x0, boxes[i].y1 - boxes[i].y0) < most * H;

  interface Group { ids: number[]; box: Box; signs: [string, number][] }
  const group = (from: number, to: number): Group | null => {
    // Strokes of one symbol are compared in the order they were written.
    const ids = order.slice(from, to).sort((a, b) => a - b);
    let gap = 0;
    for (let i = from + 1; i < to; i++) {
      const before = Math.max(...order.slice(from, i).map((k) => boxes[k].x1));
      gap = Math.max(gap, (boxes[order[i]].x0 - before) / H);
      if (gap > 0.2) return null;
    }
    // A dot is a sign by itself, or one of the two of a ÷ with its line between them.
    const dots = ids.filter((i) => small(i)), bar = boxes[ids.find((i) => !small(i)) ?? ids[0]];
    const divide = ids.length === 3 && dots.length === 2 && dots.some((i) => boxes[i].y1 <= bar.y0 + 0.05 * H) && dots.some((i) => boxes[i].y0 >= bar.y1 - 0.05 * H);
    // The top line of a small 5 between tall brackets is short too, but no dot.
    if (ids.length > 1 && dots.some((i) => small(i, 0.15)) && !divide) return null;
    const paths = ids.map((i) => strokes[i]), box = boxOf(paths);
    const w = box.x1 - box.x0, h = box.y1 - box.y0, y = (box.y0 + box.y1) / 2;
    if (w > 2 * H || h > 3 * H) return null;
    if (Math.max(w, h) < 0.24 * H) return ids.length === 1 && y > middle ? { ids, box, signs: [[".", 0.02]] } : null;
    if (divide) return { ids, box, signs: [["÷", 0.02]] };
    const [a, b] = ids.map((i) => boxes[i]);
    const apart = b ? Math.abs(a.y0 + a.y1 - b.y0 - b.y1) / 2 : 0;
    const signs = nearest(shapeOf(paths), samples, (s) => {
      if (isDigit(s)) return h >= 0.4 * H && Math.abs(y - middle) < 0.45 * H;
      if (s === "(" || s === ")") return h >= 0.6 * H && w < 0.7 * h;
      if (s === "/") return h >= 0.5 * H;
      if (s === "-") return h < 0.5 * w && Math.abs(y - middle) < 0.35 * H;
      if (s === "=") return ids.length === 2 && h < 1.1 * w && Math.abs(y - middle) < 0.5 * H;
      // The lines of a + or × cross somewhere in the middle. A number with a line under it doesn't.
      return Math.min(w, h) > 0.3 * Math.max(w, h) && (ids.length === 2 ? apart < 0.4 * h : s === "×");
    }).slice(0, 5);
    // Strokes with space between them are rather two symbols, like the 1 and 0 of a small 10.
    return signs.length ? { ids, box, signs: signs.map(([s, d]) => [s, d + GAP * gap]) } : null;
  };

  // How far one symbol reaches into the next at the heights they share.
  const overlap = (a: Group, b: Group) => {
    const y0 = Math.max(a.box.y0, b.box.y0), y1 = Math.min(a.box.y1, b.box.y1);
    if (a.box.x1 <= b.box.x0 || y1 <= y0) return a.box.x1 - b.box.x0;
    const xs = (g: Group) => g.ids.flatMap((i) => within(strokes[i], y0, y1));
    return Math.max(...xs(a)) - Math.min(...xs(b));
  };

  interface Step { cost: number; group?: Group; sign?: string; from?: Step; depth: number; ops: number; kind: Kind }
  // The best way to read the first `i` strokes, for each kind of last sign, open brackets and whether there was a sign to work out.
  const ways: Map<string, Step>[] = Array.from({ length: n + 1 }, () => new Map());
  ways[0].set("start", { cost: 0, depth: 0, ops: 0, kind: "start" });
  for (let i = 0; i < n; i++) {
    if (!ways[i].size) continue;
    for (let j = i + 1; j <= Math.min(n, i + MAX_PARTS); j++) {
      const g = group(i, j);
      if (!g) continue;
      for (const step of ways[i].values()) {
        const last = step.group?.box;
        // Two symbols don't sit on top of each other.
        const narrow = last ? Math.max(1e-6, Math.min(last.x1 - last.x0, g.box.x1 - g.box.x0, H)) : 1;
        const over = last ? Math.max(0, last.x1 - g.box.x0) / narrow : 0;
        // A bracket or a / goes around a number: only ink beside ink counts.
        const around = over && step.group ? Math.max(0, overlap(step.group, g)) / narrow : 0;
        for (const [sign, d] of g.signs) {
          const kind = kindOf(sign);
          if (!AFTER[step.kind].includes(kind) || (kind === "equals" && (j < n || step.depth || !step.ops))) continue;
          if (number && (kind === "op" || (kind === "minus" && i > 0))) continue; // The ÷ and signs between numbers.
          const depth = step.depth + (kind === "open" ? 1 : kind === "close" ? -1 : 0);
          if (depth < 0) continue;
          const ops = step.ops || kind === "op" || (kind === "minus" && step.kind !== "start") ? 1 : 0;
          const cost = step.cost + d * (j - i) + SPLIT + OVER * Math.min(1, LONG.test(sign) || LONG.test(step.sign ?? "") ? around : over);
          const key = `${kind} ${depth} ${ops}`, known = ways[j].get(key);
          if (!known || cost < known.cost) ways[j].set(key, { cost, group: g, sign, from: step, depth, ops, kind });
        }
      }
    }
  }
  const end = [...ways[n].values()].find((s) => s.kind === (number ? "digit" : "equals"));
  if (!end) return null;
  const out: ReadSign[] = [];
  let far = 0;
  for (let s: Step | undefined = end; s?.group; s = s.from) {
    const { group: g, sign } = s, mine = g.signs.find((x) => x[0] === sign)![1];
    const others = g.signs.filter((x) => x[0] !== sign);
    // A drawing, a sign Whitey doesn't know, or one that only makes sense here as something it doesn't look like.
    if (mine > 0.3 || mine > 0.06 + 2 * g.signs[0][1]) return null;
    // An "e" or an "h" that could pass for a number, but looks much more like a letter.
    if (!number && nearest(shapeOf(g.ids.map((i) => strokes[i])), letters).some((x) => x[1] < LETTER * mine)) return null;
    far += mine;
    out.unshift({ sign: sign!, strokes: g.ids, others: others.map((x) => x[0]), unsure: others.some((x) => x[1] < mine * 1.2) });
  }
  // One odd sign can be corrected and learned. When all of them are a bit off, these are words.
  return !number && far / out.length > WORDS + GRAIN * (grain / H) ? null : out;
}

/** A shape's places as whole numbers from -127 to 127, to save. */
export const packShape = (shape: Float32Array): number[] =>
  Array.from({ length: POINTS * 2 }, (_v, i) => Math.round(Math.max(-1, Math.min(1, shape[(i >> 1) * 4 + (i % 2)])) * 127));
export function unpackShape(packed: ArrayLike<number>): Float32Array {
  const shape = new Float32Array(POINTS * 4);
  for (let i = 0; i < POINTS * 2; i++) shape[(i >> 1) * 4 + (i % 2)] = packed[i] / 127;
  return turned(shape);
}

/** The samples that come with Whitey (src/assets/sums): a sign and a shape each, a byte per number. */
export function unpackSamples(file: { signs: string; shapes: string }): Sample[] {
  const bytes = Int8Array.from(atob(file.shapes), (c) => c.charCodeAt(0));
  return [...file.signs].map((sign, i) => ({ sign, shape: unpackShape(bytes.subarray(i * POINTS * 2, (i + 1) * POINTS * 2)) }));
}
