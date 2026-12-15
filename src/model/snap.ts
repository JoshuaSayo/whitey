// While dragging, line up edges and centers or match the space between neighbors.
import { isConnector } from "./connectors";
import { bboxIntersects, inflate, isEmptyBBox, itemBBox, itemsBBox } from "./geometry";
import { isHidden, type BBox, type Item } from "./types";

/** A guide line in board units: vertical when axis is "x" (at x = at), horizontal when "y". */
export interface Guide {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
  /** One of two equal distances. Draw only between the facing edges. */
  gap?: boolean;
}

export interface SnapResult {
  /** Extra movement to add so the moving box lines up (0 when nothing is close enough). */
  dx: number;
  dy: number;
  guides: Guide[];
}

const lines = (min: number, max: number) => [min, (min + max) / 2, max];

interface Match {
  shift: number;
  gaps?: (crossShift: number) => Guide[];
}

/**
 * One scan per axis. Only the two nearest neighbors on either side can form
 * consecutive gaps. No target pairs or full-board sorting on pointer moves.
 */
function matchAxis(m: BBox, targets: readonly BBox[], tol: number, horizontal: boolean): Match {
  const start = horizontal ? "minX" : "minY", end = horizontal ? "maxX" : "maxY";
  const top = horizontal ? "minY" : "minX", bottom = horizontal ? "maxY" : "maxX";
  const low = m[start], high = m[end], crossLow = m[top], crossHigh = m[bottom];
  const movingLines = lines(low, high);
  let shift = Infinity;
  let obstructed = false;
  let before: BBox | undefined, prev: BBox | undefined, after: BBox | undefined, next: BBox | undefined;

  for (const t of targets) {
    const left = horizontal ? t.minX : t.minY, right = horizontal ? t.maxX : t.maxY;
    if (shift !== 0 && right >= low - tol && left <= high + tol) {
      for (const tv of lines(left, right)) {
        for (const mv of movingLines) {
          const d = tv - mv;
          if (Math.abs(d) <= tol && Math.abs(d) < Math.abs(shift)) shift = d;
        }
      }
    }
    // A row or column must actually overlap, not just touch at a corner.
    const lo = horizontal ? t.minY : t.minX, hi = horizontal ? t.maxY : t.maxX;
    const overlap = Math.min(crossHigh, hi) - Math.max(crossLow, lo);
    if (overlap <= 0 || overlap < Math.min(crossHigh - crossLow, hi - lo) / 2) continue;
    if (right <= low) {
      if (!before || right > before[end]) {
        prev = before;
        before = t;
      } else if (!prev || right > prev[end]) prev = t;
    } else if (left >= high) {
      if (!after || left < after[start]) {
        next = after;
        after = t;
      } else if (!next || left < next[start]) next = t;
    } else if ((left < low && right < high) || (left > low && right > high)) {
      // A target crosses one of the facing edges. Ignore enclosing frames.
      obstructed = true;
    }
  }

  // At the editor's 7 screen pixel tolerance, limit gaps to 280 screen pixels.
  const maxGap = tol > 0 ? 40 * tol : 280;
  let gaps: Match["gaps"];
  function consider(a: BBox, b: BBox, c: BBox) {
    const first = b[start] - a[end], second = c[start] - b[end];
    const gap = b === m ? (first + second) / 2 : a === m ? second : first;
    if (gap <= 0 || gap > maxGap) return;
    // In the middle, each unit of movement changes both gaps in opposite directions.
    const d = b === m ? (second - first) / 2 : first - second;
    if (Math.abs(d) > tol || (Math.abs(d) >= Math.abs(shift) && d !== shift)) return;
    const crossMin = Math.max(a[top], b[top], c[top]);
    const crossMax = Math.min(a[bottom], b[bottom], c[bottom]);
    const smallest = Math.min(a[bottom] - a[top], b[bottom] - b[top], c[bottom] - c[top]);
    if (crossMax - crossMin < smallest / 2 || crossMax <= crossMin) return;
    shift = d;
    gaps = (crossShift) => {
      const offset = (t: BBox) => t === m ? crossShift : 0;
      const lo = Math.max(a[top] + offset(a), b[top] + offset(b), c[top] + offset(c));
      const hi = Math.min(a[bottom] + offset(a), b[bottom] + offset(b), c[bottom] + offset(c));
      const axis = horizontal ? "y" : "x", at = (lo + hi) / 2;
      return [
        { axis, at, from: a[end] + (a === m ? d : 0), to: b[start] + (b === m ? d : 0), gap: true },
        { axis, at, from: b[end] + (b === m ? d : 0), to: c[start] + (c === m ? d : 0), gap: true },
      ];
    };
  }
  if (!obstructed) {
    if (prev && before) consider(prev, before, m);
    if (after && next) consider(m, after, next);
    if (before && after) consider(before, m, after);
  }
  return { shift: shift === Infinity ? 0 : shift, gaps };
}

/** Prefer the smallest correction on each axis, keeping alignment on a tie. */
export function snapBox(moving: BBox, targets: readonly BBox[], tol: number): SnapResult {
  if (isEmptyBBox(moving) || targets.length === 0) return { dx: 0, dy: 0, guides: [] };
  const x = matchAxis(moving, targets, tol, true);
  const y = matchAxis(moving, targets, tol, false);
  const dx = x.shift, dy = y.shift;
  const m = { minX: moving.minX + dx, maxX: moving.maxX + dx, minY: moving.minY + dy, maxY: moving.maxY + dy };
  const xs = lines(m.minX, m.maxX), ys = lines(m.minY, m.maxY);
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
    if (t.maxX >= m.minX - eps && t.minX <= m.maxX + eps) {
      for (const tv of lines(t.minX, t.maxX))
        for (const mv of xs)
          if (Math.abs(tv - mv) <= eps) add("x", tv, Math.min(m.minY, t.minY), Math.max(m.maxY, t.maxY));
    }
    if (t.maxY >= m.minY - eps && t.minY <= m.maxY + eps) {
      for (const tv of lines(t.minY, t.maxY))
        for (const mv of ys)
          if (Math.abs(tv - mv) <= eps) add("y", tv, Math.min(m.minX, t.minX), Math.max(m.maxX, t.maxX));
    }
  }
  const guides = [...byKey.values()];
  if (x.gaps) guides.push(...x.gaps(dy));
  if (y.gaps) guides.push(...y.gaps(dx));
  return { dx, dy, guides };
}

/**
 * Nearby visible objects, one box per group. Connectors can follow the
 * selection. Loose handwriting would pull the selection to every letter.
 */
export function snapTargets(items: readonly Item[], moving: ReadonlySet<string>, area: BBox): BBox[] {
  const out: BBox[] = [];
  const groups = new Map<string, Item[]>();
  for (const it of items) {
    if (moving.has(it.id) || isHidden(it) || isConnector(it)) continue;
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
