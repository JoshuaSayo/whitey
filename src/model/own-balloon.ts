// A balloon in a form she drew herself (format 26). The outline is kept from 0 to 1
// across the balloon's box, like a free-form shape's. Pure: no DOM.

import { cleanOutline } from "./outline-shape";
import type { OwnBalloon, Vec } from "./types";

export function cleanOwn(raw: any): OwnBalloon | undefined {
  const outline = cleanOutline(raw);
  if (!outline || !Number.isFinite(raw.tall) || raw.tall < 0.02 || raw.tall > 50) return;
  const own = { points: outline.points, tall: raw.tall };
  return ownRoom(own) ? own : undefined;
}

/** Where the words go, in parts of the box: the middle (from the balloon's middle) and the size. */
export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}

const STEPS = 40;
/** Less than this part of the box is too narrow to write in. */
const LEAST = 0.06;
const rooms = new WeakMap<readonly number[], Room | null>();

/** The largest upright box that fits inside the outline, or null when none is worth writing in. */
export function ownRoom({ points: p }: Pick<OwnBalloon, "points">): Room | null {
  const known = rooms.get(p);
  if (known !== undefined) return known;
  const n = STEPS + 1;
  const inside: boolean[][] = [];
  for (let row = 0; row < n; row++) {
    const y = row / STEPS;
    const cuts: number[] = [];
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
      if (p[i + 1] > y !== p[j + 1] > y) cuts.push(p[i] + ((y - p[i + 1]) / (p[j + 1] - p[i + 1])) * (p[j] - p[i]));
    inside.push(Array.from({ length: n }, (_, c) => cuts.filter((x) => x > c / STEPS).length % 2 === 1));
  }
  let best: Room | null = null, score = 0;
  for (let top = 0; top < STEPS; top++) {
    const open = inside[top].slice();
    for (let bottom = top + 1; bottom < n; bottom++) {
      let from = -1;
      for (let c = 0; c <= n; c++) {
        if (c < n) open[c] &&= inside[bottom][c];
        if (c < n && open[c]) {
          if (from < 0) from = c;
          continue;
        }
        if (from >= 0 && c - 1 > from) {
          const room = { x: (from + c - 1) / 2 / STEPS - 0.5, y: (top + bottom) / 2 / STEPS - 0.5, w: (c - 1 - from) / STEPS, h: (bottom - top) / STEPS };
          // Of boxes about as large, the one nearest the middle looks best.
          const s = room.w * room.h * (1 - 0.3 * Math.hypot(room.x, room.y));
          if (s > score) [best, score] = [room, s];
        }
        from = -1;
      }
    }
  }
  if (best && best.w * best.h < LEAST) best = null;
  rooms.set(p, best);
  return best;
}

function within(p: Vec, poly: readonly Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The outline around (0, 0) in a box of `w` by `h`, with the tail drawn into it when its tip is outside. */
export function ownContour(own: OwnBalloon, w: number, h: number, tip: Vec): Vec[] {
  const poly: Vec[] = [];
  for (let i = 0; i < own.points.length; i += 2) poly.push({ x: (own.points[i] - 0.5) * w, y: (own.points[i + 1] - 0.5) * h });
  if (within(tip, poly)) return poly;
  const room = ownRoom(own);
  const from = { x: (room?.x ?? 0) * w, y: (room?.y ?? 0) * h };
  // The tail grows from the last side on the way to its tip.
  const dx = tip.x - from.x, dy = tip.y - from.y;
  let side = -1, far = -1, root = from;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ex = b.x - a.x, ey = b.y - a.y;
    const d = dx * ey - dy * ex;
    if (!d) continue;
    const t = ((a.x - from.x) * ey - (a.y - from.y) * ex) / d, u = ((a.x - from.x) * dy - (a.y - from.y) * dx) / d;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t > far) {
      far = t;
      side = i;
      root = { x: a.x + u * ex, y: a.y + u * ey };
    }
  }
  if (side < 0) return poly;
  const half = 0.12 * Math.min(w, h), n = poly.length;
  /** Walk `half` along the outline. Returns where that ends and the next corner after it. */
  const walk = (step: 1 | -1) => {
    let at = root, left = half, next = step > 0 ? side + 1 : side;
    for (let i = 0; i < n; i++, next += step) {
      const c = poly[(next + n) % n], d = Math.hypot(c.x - at.x, c.y - at.y);
      if (d >= left) return { at: { x: at.x + ((c.x - at.x) * left) / d, y: at.y + ((c.y - at.y) * left) / d }, next };
      left -= d;
      at = c;
    }
    return { at, next };
  };
  const ahead = walk(1), behind = walk(-1);
  const out = [tip, ahead.at];
  for (let i = ahead.next; i <= behind.next + n; i++) out.push(poly[(i + n) % n]);
  return [...out, behind.at];
}

export function flipOwn(own: OwnBalloon, axis: "x" | "y"): OwnBalloon {
  const off = axis === "x" ? 0 : 1;
  return { ...own, points: own.points.map((v, i) => (i % 2 === off ? 1 - v : v)) };
}
