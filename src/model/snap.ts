import { isHidden } from "./types";
// Alignment guides (like Canva's pink lines): while she drags things, their edges
// and middle line up with the edges and middles of other things nearby, and a guide
// shows what they line up with. Pure geometry, no DOM.

import { bboxIntersects, inflate, isEmptyBBox, itemBBox, itemsBBox } from "./geometry";
import type { BBox, Item } from "./types";

/** A guide line in board units: vertical when axis is "x" (at x = at), horizontal when "y". */
export interface Guide {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
}

export interface SnapResult {
  /** Extra movement to add so the moving box lines up (0 when nothing is close enough). */
  dx: number;
  dy: number;
  guides: Guide[];
}

const lines = (min: number, max: number) => [min, (min + max) / 2, max];

/** Best correction on one axis: the smallest move that puts one of `moving` on one of a target's lines. */
function bestShift(moving: number[], targets: readonly number[][], tol: number): number | null {
  let best: number | null = null;
  for (const t of targets) {
    for (const tv of t) {
      for (const mv of moving) {
        const d = tv - mv;
        if (Math.abs(d) <= tol && (best === null || Math.abs(d) < Math.abs(best))) best = d;
      }
    }
  }
  return best;
}

/**
 * Line up a box being moved with `targets`. `tol` is how close (in board units) an edge
 * or middle has to come before it snaps. Guides are drawn for every target that lines
 * up after the snap, spanning both boxes, one guide per line.
 */
export function snapBox(moving: BBox, targets: readonly BBox[], tol: number): SnapResult {
  if (isEmptyBBox(moving) || targets.length === 0) return { dx: 0, dy: 0, guides: [] };
  const xs = targets.map((t) => lines(t.minX, t.maxX));
  const ys = targets.map((t) => lines(t.minY, t.maxY));
  const dx = bestShift(lines(moving.minX, moving.maxX), xs, tol) ?? 0;
  const dy = bestShift(lines(moving.minY, moving.maxY), ys, tol) ?? 0;
  const m = { minX: moving.minX + dx, maxX: moving.maxX + dx, minY: moving.minY + dy, maxY: moving.maxY + dy };
  const eps = Math.max(tol * 0.02, 1e-6);
  const byKey = new Map<string, Guide>();
  const add = (axis: "x" | "y", at: number, from: number, to: number) => {
    const key = `${axis}:${Math.round(at / eps)}`;
    const g = byKey.get(key);
    if (g) {
      g.from = Math.min(g.from, from);
      g.to = Math.max(g.to, to);
    } else byKey.set(key, { axis, at, from, to });
  };
  for (const t of targets) {
    if (dx !== 0 || bestShift(lines(m.minX, m.maxX), [lines(t.minX, t.maxX)], eps) !== null) {
      for (const tv of lines(t.minX, t.maxX))
        for (const mv of lines(m.minX, m.maxX))
          if (Math.abs(tv - mv) <= eps) add("x", tv, Math.min(m.minY, t.minY), Math.max(m.maxY, t.maxY));
    }
    if (dy !== 0 || bestShift(lines(m.minY, m.maxY), [lines(t.minY, t.maxY)], eps) !== null) {
      for (const tv of lines(t.minY, t.maxY))
        for (const mv of lines(m.minY, m.maxY))
          if (Math.abs(tv - mv) <= eps) add("y", tv, Math.min(m.minX, t.minX), Math.max(m.maxX, t.maxX));
    }
  }
  return { dx, dy, guides: [...byKey.values()] };
}

/**
 * What a moving selection can line up with: other things near the screen, one box
 * per group, and every shape, note, picture and text box on its own. Loose pen
 * strokes are skipped: handwriting has so many small strokes that guides would flicker
 * on every letter. Hidden layers are skipped too.
 */
export function snapTargets(items: readonly Item[], moving: ReadonlySet<string>, area: BBox): BBox[] {
  const out: BBox[] = [];
  const groups = new Map<string, Item[]>();
  for (const it of items) {
    if (moving.has(it.id) || isHidden(it)) continue;
    if (it.groupId) {
      const g = groups.get(it.groupId);
      if (g) g.push(it);
      else groups.set(it.groupId, [it]);
      continue;
    }
    if (it.type === "stroke") continue;
    const b = itemBBox(it);
    if (bboxIntersects(b, area)) out.push(b);
  }
  for (const members of groups.values()) {
    const b = itemsBBox(members);
    if (!isEmptyBBox(b) && bboxIntersects(b, area)) out.push(b);
  }
  return out;
}

/** The area worth snapping to: the visible board plus a margin. */
export function snapArea(visible: BBox, margin: number): BBox {
  return inflate(visible, margin);
}
