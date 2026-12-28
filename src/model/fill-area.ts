import type { Vec } from "./types";

// The fill bucket's search (D134): from a tap to the outline of the area around it, on a
// grid of small cells the renderer drew the lines into. Pure: no DOM.

/** What a cell holds. */
export const FREE = 0;
/** A line. The color runs under it, up to its middle. */
export const INK = 1;
/** Out of reach, and as good as a line: beyond the comic panel's edge, or inside another panel. */
export const SHUT = 2;
/** Beyond the colored shape that was tapped. Reaching it means that no line closes the area. */
export const BEYOND = 3;

export interface Cells {
  readonly w: number;
  readonly h: number;
  readonly at: Uint8Array;
}

export interface Area {
  /** 1 in the cells to color, half of the lines around them included. */
  readonly cells: Uint8Array;
  /** Free cells in the area, without lines. */
  readonly size: number;
  /** Lines close it. Otherwise it reaches BEYOND, or the edge of the grid (`cut`). */
  readonly closed: boolean;
  readonly cut: boolean;
}

const beside = new Int32Array(4);
/** The four cells next to `i`, -1 past the edge of the grid. The list is used again by the next call. */
function around(c: Cells, i: number): Int32Array {
  const x = i % c.w;
  beside[0] = x === c.w - 1 ? -1 : i + 1;
  beside[1] = x === 0 ? -1 : i - 1;
  beside[2] = i + c.w < c.at.length ? i + c.w : -1;
  beside[3] = i >= c.w ? i - c.w : -1;
  return beside;
}

/** Everything reachable from `start` over cells that `open` lets through, nearest first. `visit` can stop it. */
function spread(c: Cells, start: readonly number[], seen: Uint8Array, open: (i: number) => boolean, visit?: (i: number) => boolean | void): Int32Array {
  const queue = new Int32Array(c.at.length);
  let end = 0;
  for (const i of start) if (!seen[i]) { seen[i] = 1; queue[end++] = i; }
  for (let k = 0; k < end; k++) {
    if (visit?.(queue[k])) break;
    const near = around(c, queue[k]);
    for (let side = 0; side < 4; side++) {
      const j = near[side];
      if (j < 0 || seen[j] || !open(j)) continue;
      seen[j] = 1;
      queue[end++] = j;
    }
  }
  return queue.subarray(0, end);
}

/** Specks between doubled lines count as line, so they get no bare spots. The tapped one stays. */
export function dropSpecks(c: Cells, tap: number, smallest: number): Cells {
  const at = c.at.slice(), seen = new Uint8Array(at.length), stack = new Int32Array(at.length);
  for (let i = 0; i < at.length; i++) {
    if (seen[i] || at[i] !== FREE) continue;
    let end = 0, keep = false;
    stack[end++] = i;
    seen[i] = 1;
    for (let k = 0; k < end; k++) {
      if (stack[k] === tap) keep = true;
      const near = around(c, stack[k]);
      for (let side = 0; side < 4; side++) {
        const j = near[side];
        if (j < 0) keep = true;
        else if (at[j] === FREE && !seen[j]) { seen[j] = 1; stack[end++] = j; }
      }
    }
    if (!keep && end < smallest) for (let k = 0; k < end; k++) at[stack[k]] = INK;
  }
  return { ...c, at };
}

export interface Spot {
  /** The cell with the most room around it. */
  at: number;
  x0: number; y0: number; x1: number; y1: number;
  /** Free cells. */
  size: number;
  /** The widest opening that had to be closed for it. */
  gap: number;
}

/** For every cell the nearest line, as the number of the pen lines and shapes that touch each other there. */
function nearestInk(c: Cells): Int32Array {
  const { at, w } = c, owner = new Int32Array(at.length), queue = new Int32Array(at.length);
  let n = 0, end = 0;
  for (let i = 0; i < at.length; i++) {
    if (at[i] !== INK || owner[i]) continue;
    owner[i] = ++n;
    let k = end;
    for (queue[end++] = i; k < end; k++) {
      const j = queue[k], x = j % w;
      // Corner to corner touches too.
      for (const up of [-w, 0, w]) for (let side = -1; side <= 1; side++) {
        const m = j + up + side;
        if (x + side < 0 || x + side >= w || m < 0 || m >= at.length || at[m] !== INK || owner[m]) continue;
        owner[m] = n;
        queue[end++] = m;
      }
    }
  }
  for (let k = 0; k < end; k++) for (const j of around(c, queue[k])) {
    if (j < 0 || owner[j]) continue;
    owner[j] = owner[queue[k]];
    queue[end++] = j;
  }
  return owner;
}

/**
 * Every area that lines close all around, the largest first: as they are, then with openings
 * of up to each of `gaps` closed. An area that reaches BEYOND or the edge isn't one, and neither
 * is the space between drawings that have a closed area of their own and stand close together.
 */
export function closedSpots(c: Cells, gaps: readonly number[], dist: Float32Array, smallest: number): Spot[] {
  const { at, w } = c, taken = new Uint8Array(at.length), queue = new Int32Array(at.length);
  const out: (Spot & { sides?: number[] })[] = [];
  let ink: Int32Array | undefined;
  const closers: number[] = [];
  /** The lines that close an area, on their own or as most of its edge. */
  const drawings = new Set<number>();
  /** The lines around the area in `queue`. Nothing when one of them makes up most of its edge. */
  const sidesOf = (end: number, roomy: (i: number) => boolean) => {
    const sides = new Map<number, number>();
    let all = 0;
    for (let k = 0; k < end; k++) {
      if (around(c, queue[k]).every((j) => j >= 0 && roomy(j))) continue;
      const line = ink![queue[k]];
      sides.set(line, (sides.get(line) ?? 0) + 1);
      all++;
    }
    const [line, most] = [...sides].reduce((a, b) => (b[1] > a[1] ? b : a));
    if (most < all * 0.6) return [...sides.keys()];
    drawings.add(line);
    return undefined;
  };
  for (const gap of [0, ...gaps]) {
    const seen = taken.slice();
    if (gap && !ink) {
      ink = nearestInk(c);
      for (const i of closers) drawings.add(ink[i]);
    }
    const roomy = (i: number) => at[i] === FREE && dist[i] >= gap / 2;
    for (let i = 0; i < at.length; i++) {
      if (seen[i] || !roomy(i)) continue;
      let end = 0, closed = true, best = i, left = i;
      const box = { x0: w, y0: Infinity, x1: 0, y1: 0 };
      queue[end++] = i;
      seen[i] = 1;
      for (let k = 0; k < end; k++) {
        const j = queue[k], x = j % w, y = (j - x) / w;
        if (dist[j] > dist[best]) best = j;
        if (x < left % w) left = j;
        box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x);
        box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
        const near = around(c, j);
        for (let side = 0; side < 4; side++) {
          const n = near[side];
          if (n < 0 || at[n] === BEYOND) closed = false;
          else if (!seen[n] && roomy(n)) { seen[n] = 1; queue[end++] = n; }
        }
      }
      // A pocket hardly wider than the opening is a corner of the area around it.
      if (!closed || end < smallest || (gap && dist[best] < gap)) continue;
      for (let k = 0; k < end; k++) taken[queue[k]] = 1;
      if (!gap) closers.push(left - 1);
      out.push({ at: best, ...box, size: end, gap, sides: gap ? sidesOf(end, roomy) : undefined });
    }
  }
  // Only now are all drawings known.
  return out.filter(({ sides }) => !sides?.every((line) => drawings.has(line))).sort((a, b) => b.size - a.size);
}

/** The free cell nearest to a tap that landed on a line, or -1. */
export function freeCell(c: Cells, x: number, y: number, reach: number): number {
  let best = -1, bestD = Infinity;
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
    const px = x + dx, py = y + dy, d = dx * dx + dy * dy;
    if (d > reach * reach || d >= bestD || px < 0 || py < 0 || px >= c.w || py >= c.h) continue;
    if (c.at[py * c.w + px] === FREE) { best = py * c.w + px; bestD = d; }
  }
  return best;
}

/** Distance from each cell to the nearest line, in cells (3-4 chamfer, within about 8%). */
export function lineDistance(c: Cells): Float32Array {
  const { w, h, at } = c, d = new Float32Array(at.length);
  const wall = (i: number) => at[i] === INK || at[i] === SHUT;
  const near = (i: number, x: number, up: number) => {
    // `up` is the row that is already done, above on the way down and below on the way up.
    let v = d[i];
    if (up >= 0 && up < h) {
      const j = up * w + x;
      v = Math.min(v, d[j] + 1);
      if (x) v = Math.min(v, d[j - 1] + 4 / 3);
      if (x < w - 1) v = Math.min(v, d[j + 1] + 4 / 3);
    }
    return v;
  };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    d[i] = wall(i) ? 0 : 1e6;
    d[i] = near(i, x, y - 1);
    if (x) d[i] = Math.min(d[i], d[i - 1] + 1);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    d[i] = near(i, x, y + 1);
    if (x < w - 1) d[i] = Math.min(d[i], d[i + 1] + 1);
  }
  return d;
}

/**
 * Distance from each cell to the nearest loose line: one with the area on both sides, like the ends
 * beside an opening. The outline of something closed isn't loose. `thick` is half of a line's width.
 */
export function looseDistance(c: Cells, area: Area, thick: number): Float32Array {
  const past = lineDistance({ ...c, at: area.cells.map((on) => (on ? FREE : INK)) });
  return lineDistance({ ...c, at: c.at.map((v, i) => (v === INK && past[i] > thick ? INK : FREE)) });
}

/**
 * The area around a free cell. With `gap`, openings up to that many cells wide count as closed.
 * With `loose` too, only those beside a loose line do, not the space between two closed things.
 */
export function findArea(c: Cells, tap: number, gap = 0, dist?: Float32Array, loose?: Float32Array): Area | null {
  const { at } = c, r = gap / 2;
  const roomy = (i: number) => at[i] === FREE && (!gap || dist![i] >= r || (!!loose && loose[i] > gap * 1.1));
  let from = tap;
  if (!roomy(tap)) {
    // A tap close to a line: start from the nearest spot with enough room.
    from = -1;
    const x = tap % c.w, y = (tap - x) / c.w, far = gap * 3;
    spread(c, [tap], new Uint8Array(at.length), (i) => at[i] === FREE && Math.abs((i % c.w) - x) <= far && Math.abs(Math.floor(i / c.w) - y) <= far,
      (i) => roomy(i) && ((from = i), true));
    if (from < 0) return null;
  }
  const cells = new Uint8Array(at.length);
  let closed = true, cut = false;
  const core = spread(c, [from], cells, roomy, (i) => {
    const near = around(c, i);
    for (let side = 0; side < 4; side++) {
      const j = near[side];
      if (j < 0) { cut = true; closed = false; }
      else if (at[j] === BEYOND) closed = false;
    }
  });
  if (gap && !closed) return null;

  // Free cells first, then lines: each goes to whichever side gets there first. That fills the
  // corners, ends the color in the middle of a gap, and in the middle of a line.
  let size = core.length;
  if (gap) {
    // Pockets hardly wider than the gap belong to what is around them, so thin tails and corners aren't cut off.
    const seen = cells.slice(), elsewhere = new Uint8Array(at.length);
    for (let i = 0; i < at.length; i++) {
      if (seen[i] || !roomy(i)) continue;
      let real = false;
      const pocket = spread(c, [i], seen, roomy, (k) => {
        real ||= dist![k] >= gap;
        if (!real) for (const j of around(c, k)) real ||= j < 0 || at[j] === BEYOND;
      });
      if (real) for (const k of pocket) elsewhere[k] = 1;
    }
    const outside = new Uint8Array(at.length);
    if (!loose) {
      // Past an opening to the paper around, the color stops where the opening is, also when another line
      // close by makes a narrow lane there. Narrow corners that lead nowhere still belong to the area.
      const reach = lineDistance({ ...c, at: cells.map((on) => (on ? INK : FREE)) });
      const lane = (i: number) => at[i] === FREE && !elsewhere[i] && reach[i] > r + 1;
      const known = new Uint8Array(at.length);
      for (let i = 0; i < at.length; i++) {
        if (known[i] || !lane(i)) continue;
        let out = false;
        const cellsOfLane = spread(c, [i], known, lane, (k) => {
          for (const j of around(c, k)) out ||= j < 0 || at[j] === BEYOND || elsewhere[j] === 1;
        });
        if (out && !cellsOfLane.includes(tap)) for (const k of cellsOfLane) outside[k] = 1;
      }
    }
    size += share(c, cells, (i) => at[i] === FREE, (i) => elsewhere[i] === 1 || at[i] === BEYOND, outside);
    if (!cells[tap]) return null; // The tap is on the other side of the gap.
  }
  shareLines(c, cells);
  return { cells, size, closed, cut };
}

/**
 * Give the `open` cells to `cells` or to the `other` ones, whichever gets there first.
 * `cells` can't have the `barred` ones. Returns how many they gained.
 */
function share(c: Cells, cells: Uint8Array, open: (i: number) => boolean, other: (i: number) => boolean, barred?: Uint8Array): number {
  const owner = new Uint8Array(c.at.length), queue = new Int32Array(c.at.length);
  let end = 0, gained = 0;
  for (let i = 0; i < owner.length; i++) {
    if (cells[i]) owner[i] = 1;
    else if (other(i)) owner[i] = 2;
    else continue;
    queue[end++] = i;
  }
  for (let k = 0; k < end; k++) {
    const near = around(c, queue[k]), mine = owner[queue[k]];
    for (let side = 0; side < 4; side++) {
      const j = near[side];
      if (j < 0 || owner[j] || !open(j) || (mine === 1 && barred?.[j])) continue;
      owner[j] = mine;
      if (mine === 1) { cells[j] = 1; gained++; }
      queue[end++] = j;
    }
  }
  return gained;
}

const shareLines = (c: Cells, cells: Uint8Array) => share(c, cells, (i) => c.at[i] === INK, (i) => c.at[i] !== INK);

/**
 * `area` without what ran out through an opening and was stopped only by another line close by.
 * `strict` is the same area with wider openings closed. What it leaves out ran out when the way on is
 * open on two sides or more, as in the lane between a body and an arm. A corner with an open tip has one.
 */
export function withoutLeaks(c: Cells, area: Area, strict: Area, most: number): Area {
  const { at, w } = c, extra = (i: number) => at[i] === FREE && area.cells[i] === 1 && !strict.cells[i];
  const seen = new Uint8Array(at.length);
  let cells: Uint8Array | undefined, size = area.size;
  for (let i = 0; i < at.length; i++) {
    if (seen[i] || !extra(i)) continue;
    const exits = new Set<number>();
    const piece = spread(c, [i], seen, extra, (k) => {
      for (const j of around(c, k)) if (j >= 0 && at[j] === FREE && !area.cells[j]) exits.add(j);
    });
    if (piece.length > most) continue;
    let ways = 0;
    while (exits.size && ways < 2) {
      ways++;
      const way = [exits.values().next().value!];
      exits.delete(way[0]);
      for (const j of way) for (const up of [-w, 0, w]) for (const side of [-1, 0, 1]) if (exits.delete(j + up + side)) way.push(j + up + side);
    }
    if (ways < 2) continue;
    cells ??= area.cells.map((on, k) => (on && at[k] === FREE ? 1 : 0));
    for (const k of piece) cells[k] = 0;
    size -= piece.length;
  }
  if (!cells) return area;
  shareLines(c, cells);
  return { ...area, cells, size };
}

/** The edges of a set of cells as closed loops in cell units: the outer one clockwise, holes the other way. */
export function traceLoops(cells: Uint8Array, w: number, h: number): Vec[][] {
  // Each edge runs from a corner of the grid with the area on its right. Directions: right, down, left, up.
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], W = w + 1;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && cells[y * w + x] === 1;
  const edge = (x: number, y: number, dir: number) =>
    dir === 0 ? on(x, y) && !on(x, y - 1) : dir === 1 ? on(x - 1, y) && !on(x, y)
      : dir === 2 ? on(x - 1, y - 1) && !on(x - 1, y) : on(x, y - 1) && !on(x - 1, y - 1);
  const done = new Uint8Array(W * (h + 1));
  const loops: Vec[][] = [];
  for (let sy = 0; sy < h; sy++) for (let sx = 0; sx < w; sx++) {
    if (!edge(sx, sy, 0) || done[sy * W + sx] & 1) continue;
    const loop: Vec[] = [];
    let x = sx, y = sy, dir = 0;
    do {
      done[y * W + x] |= 1 << dir;
      loop.push({ x: x + DX[dir] / 2, y: y + DY[dir] / 2 });
      x += DX[dir];
      y += DY[dir];
      // Turning right first keeps cells that only touch at a corner apart.
      dir = [1, 0, 3].map((turn) => (dir + turn) % 4).find((d) => edge(x, y, d))!;
    } while (x !== sx || y !== sy || dir !== 0);
    loops.push(loop);
  }
  return loops;
}

/** Fewer corners, none further than `tol` from the loop (Douglas-Peucker from two far corners). */
export function simplifyLoop(p: readonly Vec[], tol: number): Vec[] {
  let far = 0, best = -1;
  p.forEach((v, i) => {
    const d = Math.hypot(v.x - p[0].x, v.y - p[0].y);
    if (d > best) { best = d; far = i; }
  });
  const keep = new Uint8Array(p.length + 1);
  keep[0] = keep[far] = keep[p.length] = 1;
  const stack = [[0, far], [far, p.length]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const A = p[a], B = p[b % p.length], dx = B.x - A.x, dy = B.y - A.y, len = dx * dx + dy * dy;
    let worst = tol * tol, at = -1;
    for (let i = a + 1; i < b; i++) {
      const t = len ? Math.max(0, Math.min(1, ((p[i].x - A.x) * dx + (p[i].y - A.y) * dy) / len)) : 0;
      const d = (p[i].x - A.x - t * dx) ** 2 + (p[i].y - A.y - t * dy) ** 2;
      if (d > worst) { worst = d; at = i; }
    }
    if (at >= 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i]);
}

const loopArea = (p: readonly Vec[]) =>
  Math.abs(p.reduce((sum, v, i) => { const n = p[(i + 1) % p.length]; return sum + v.x * n.y - n.x * v.y; }, 0) / 2);

/**
 * One outline with at most `max` corners. A shape has a single outline, so each hole is
 * joined to it by a line there and back, which takes up no room.
 */
export function outlineOf(cells: Uint8Array, w: number, h: number, max: number): Vec[] {
  const loops = traceLoops(cells, w, h).sort((a, b) => loopArea(b) - loopArea(a));
  if (!loops.length) return [];
  let parts: Vec[][] = [];
  for (let tol = 0.7; ; tol *= 1.5) {
    parts = loops.map((l) => simplifyLoop(l, tol)).filter((l) => l.length > 2);
    // Too many holes for one outline: the smallest get colored too.
    if (tol > 12) while (parts.length > 1 && corners(parts) > max) parts.pop();
    if (corners(parts) <= max) break;
  }
  const out = parts[0] ?? [];
  for (const hole of parts.slice(1)) {
    let a = 0, b = 0, best = Infinity;
    out.forEach((p, i) => hole.forEach((q, j) => {
      const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
      if (d < best) { best = d; a = i; b = j; }
    }));
    out.splice(a + 1, 0, ...hole.slice(b), ...hole.slice(0, b + 1), out[a]);
  }
  return out;
}
const corners = (parts: readonly Vec[][]) => parts.reduce((n, l) => n + l.length + 2, 0);
