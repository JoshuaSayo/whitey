import { isPanel, withinMask } from "./masks";
import { itemBBox, inflate, bboxContainsPoint, hitTest, isPickable } from "./geometry";
import { newId } from "./ids";
import type { Item, StrokeItem, Vec } from "./types";

/**
 * Interval [t0, t1] (clamped to [0, 1]) of segment a->b that lies inside the disk,
 * or null when the segment misses the disk.
 */
export function segmentDiskInterval(a: Vec, b: Vec, c: Vec, r: number): [number, number] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fx = a.x - c.x;
  const fy = a.y - c.y;
  const A = dx * dx + dy * dy;
  const C = fx * fx + fy * fy - r * r;
  if (A === 0) return C <= 0 ? [0, 1] : null;
  const B = 2 * (fx * dx + fy * dy);
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t0 = Math.max(0, (-B - s) / (2 * A));
  const t1 = Math.min(1, (-B + s) / (2 * A));
  return t0 < t1 ? [t0, t1] : null;
}

/**
 * Precise erasing: cut the stroke where it passes through the eraser disk.
 * Returns null when untouched, otherwise the remaining pieces (possibly none).
 * Pieces are new strokes with the same style and group; the original is removed.
 */
export function eraseStrokeWithDisk(stroke: StrokeItem, c: Vec, r: number): StrokeItem[] | null {
  if (!bboxContainsPoint(inflate(itemBBox(stroke), r), c)) return null;
  const p = stroke.points;
  const n = p.length / 3;
  // Treat the eraser as touching the visible ink, not just the centerline.
  const rr = r + stroke.width / 2;
  if (n === 1) {
    const dx = p[0] - c.x;
    const dy = p[1] - c.y;
    return dx * dx + dy * dy <= rr * rr ? [] : null;
  }
  const runs: number[][] = [];
  let cur: number[] = [];
  let touched = false;
  const push = (arr: number[], i: number) => arr.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
  const pushLerp = (arr: number[], i: number, t: number) => {
    const a = i * 3;
    const b = a + 3;
    arr.push(p[a] + (p[b] - p[a]) * t, p[a + 1] + (p[b + 1] - p[a + 1]) * t, p[a + 2] + (p[b + 2] - p[a + 2]) * t);
  };
  for (let i = 0; i < n - 1; i++) {
    const hit = segmentDiskInterval({ x: p[i * 3], y: p[i * 3 + 1] }, { x: p[i * 3 + 3], y: p[i * 3 + 4] }, c, rr);
    if (!hit) {
      if (cur.length === 0) push(cur, i);
      push(cur, i + 1);
      continue;
    }
    touched = true;
    const [t0, t1] = hit;
    if (t0 > 0) {
      if (cur.length === 0) push(cur, i);
      pushLerp(cur, i, t0);
    }
    if (cur.length >= 6) runs.push(cur);
    cur = [];
    if (t1 < 1) {
      pushLerp(cur, i, t1);
      push(cur, i + 1);
    }
  }
  if (cur.length >= 6) runs.push(cur);
  if (!touched) return null;
  return runs
    .filter((run) => polylineLength(run) > 0.25)
    .map((points) => ({ ...stroke, id: newId("s"), points }));
}

function polylineLength(p: number[]): number {
  let len = 0;
  for (let i = 3; i < p.length; i += 3) len += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]);
  return len;
}

export type EraserMode = "precise" | "whole";

/**
 * Apply one eraser dab to the item list. Strokes are cut ("precise") or removed
 * entirely ("whole"); shapes are removed when the eraser touches their outline.
 * Sticky notes are never erased (delete them with the selection tools instead),
 * so a note cannot vanish by brushing across it. A shape that is only color (from the fill bucket)
 * stays when ink is cut, and goes when "whole" touches the color. Hidden and locked layers are left alone.
 * Returns the same array instance when nothing changed.
 */
export function eraseAt(items: readonly Item[], c: Vec, r: number, mode: EraserMode, protectedIds?: ReadonlySet<string>): readonly Item[] {
  let changed = false;
  const out: Item[] = [];
  for (const it of items) {
    if (protectedIds?.has(it.id) || !isPickable(it) || (it.type === "shape" && it.frame) || isPanel(it) || !withinMask(it, c)) {
      // Hidden and locked layers are safe from the eraser.
      out.push(it);
    } else if (it.type === "stroke") {
      if (mode === "whole") {
        if (hitTest(it, c, r)) {
          changed = true;
          continue;
        }
        out.push(it);
        continue;
      }
      const res = eraseStrokeWithDisk(it, c, r);
      if (res === null) out.push(it);
      else {
        changed = true;
        out.push(...res);
      }
    } else if (it.type === "shape") {
      if (it.paint && !it.width) {
        if (mode === "whole" && hitTest(it, c, r)) changed = true;
        else out.push(it);
      } else if (hitTest(it.fill || it.paint ? { ...it, fill: false, paint: undefined } : it, c, r)) changed = true;
      else out.push(it);
    } else out.push(it);
  }
  return changed ? out : items;
}

/** Erase along a path from a to b, stepping so fast eraser motion leaves no gaps. */
export function eraseAlong(items: readonly Item[], a: Vec, b: Vec, r: number, mode: EraserMode, protectedIds?: ReadonlySet<string>): readonly Item[] {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(dist / (r * 0.5)));
  let cur = items;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    cur = eraseAt(cur, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, r, mode, protectedIds);
  }
  return cur;
}
