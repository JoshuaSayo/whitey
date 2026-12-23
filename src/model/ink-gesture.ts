import { isWriting } from "./brushes";
import { bboxIntersects, isPickable, itemBBox, itemInLasso } from "./geometry";
import type { Item, StrokeItem } from "./types";

export type InkIntent = { kind: "select" | "erase"; ids: string[] };

// Work in screen distances so a gesture feels the same at any zoom. Require
// four complete sweeps between the outer bands, not four jittery changes of sign.
function sweeps(points: number[], axis: number, min: number, span: number) {
  const cuts: number[] = [];
  let last = 0;
  for (let i = 0; i < points.length; i += 3) {
    const u = (points[i + axis] - min) / span;
    const side = u <= 0.22 ? -1 : u >= 0.78 ? 1 : 0;
    if (!side) continue;
    if (side !== last) cuts.push(i);
    else cuts[cuts.length - 1] = i;
    last = side;
  }
  return cuts;
}

// Count distinct passes across a stroke, including sparse two-point lines.
// An intersection on a shared vertex is still only one hit per sweep.
function crossed(points: number[], cuts: number[], ink: number[]) {
  let passes = 0;
  for (let k = 1; k < cuts.length; k++) {
    let hit = false;
    for (let i = cuts[k - 1]; i < cuts[k] && !hit; i += 3) {
      const ax = points[i],
        ay = points[i + 1],
        dx = points[i + 3] - ax,
        dy = points[i + 4] - ay;
      for (let j = 0; j + 3 < ink.length; j += 3) {
        const vx = ink[j + 3] - ink[j],
          vy = ink[j + 4] - ink[j + 1];
        const det = dx * vy - dy * vx;
        if (det === 0) continue;
        const x = ink[j] - ax,
          y = ink[j + 1] - ay;
        const t = (x * vy - y * vx) / det,
          u = (x * dy - y * dx) / det;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
          hit = true;
          break;
        }
      }
    }
    if (hit && ++passes >= 2) return true;
  }
  return false;
}

/** Offer only. A normal stroke stays in history until the user accepts. */
export function inkIntent(mark: StrokeItem, items: readonly Item[], zoom: number): InkIntent | undefined {
  const p = mark.points;
  if (!isWriting(mark) || mark.panelId || p.length < 15 || p.length > 3072 || !(zoom > 0)) return;
  let x = p[0],
    y = p[1],
    X = x,
    Y = y,
    length = 0,
    area = 0;
  const loop: number[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const a = p[i],
      b = p[i + 1];
    x = Math.min(a, x);
    X = Math.max(a, X);
    y = Math.min(b, y);
    Y = Math.max(Y, b);
    if (i) {
      length += Math.hypot(a - p[i - 3], b - p[i - 2]);
      area += (p[i - 3] - p[0]) * (b - p[1]) - (a - p[0]) * (p[i - 2] - p[1]);
    }
    loop.push(a, b);
  }
  const w = X - x,
    h = Y - y,
    span = Math.max(w, h),
    minor = Math.min(w, h);
  if (span * zoom < 42 || minor * zoom < 10) return;
  const gap = Math.hypot(p[0] - p.at(-3)!, p[1] - p.at(-2)!);
  const circle =
    p.length >= 27 &&
    minor * zoom >= 32 &&
    gap <= minor * 0.24 &&
    Math.abs(area) >= w * h * 1.06 &&
    length <= 2.5 * (w + h);
  const cuts = circle ? [] : sweeps(p, w >= h ? 0 : 1, w >= h ? x : y, span);
  if (!circle && (cuts.length < 5 || cuts.length > 14 || length < span * 3.2 || span * zoom > 480)) return;
  const box = { minX: x, minY: y, maxX: X, maxY: Y };
  const ids: string[] = [];
  let budget = 3_000_000;
  for (const it of items) {
    if (
      it.type !== "stroke" ||
      it.id === mark.id ||
      !isWriting(it) ||
      it.panelId ||
      it.groupId ||
      !isPickable(it) ||
      it.frameId !== mark.frameId
    )
      continue;
    if (!bboxIntersects(itemBBox(it), box)) continue;
    // Stop rather than suggesting a partial match on a dense illustration.
    budget -= (p.length * (circle ? Math.min(384, it.points.length) : it.points.length)) / 9;
    if (budget < 0) return;
    if (circle ? itemInLasso(it, loop, 0.9) : crossed(p, cuts, it.points)) ids.push(it.id);
    if (!circle && ids.length > 32) return;
  }
  if (ids.length) return { kind: circle ? "select" : "erase", ids };
}
