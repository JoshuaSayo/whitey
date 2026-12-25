import type { Outline, ShapeItem, Vec } from "./types";

// Free-form shapes (format 23): a closed outline of any form, kept from 0 to 1 across
// the shape's box so moving, resizing and flipping work as for a rectangle. Pure: no DOM.

export const MAX_CORNERS = 1000;

export function cleanOutline(raw: any): Outline | undefined {
  const points: unknown = raw?.points;
  if (!Array.isArray(points) || points.length < 6 || points.length % 2 || points.length > MAX_CORNERS * 2) return;
  if (!points.every((v) => Number.isFinite(v) && v >= -1e-6 && v <= 1.000001)) return;
  return { points, ...(raw.smooth === true ? { smooth: true as const } : {}) };
}

/**
 * Points along a smooth curve through `p` (Catmull-Rom, the curve Rough.js and
 * Excalidraw draw). A list that ends where it starts keeps its corner there.
 */
export function curveThrough(p: readonly Vec[], steps: number): Vec[] {
  const out: Vec[] = p.length ? [p[0]] : [];
  for (let i = 1; i < p.length; i++) {
    const a = p[Math.max(0, i - 2)], b = p[i - 1], c = p[i], d = p[Math.min(p.length - 1, i + 1)];
    for (let n = 1; n <= steps; n++) {
      const t = n / steps, u = 1 - t;
      const mix = (k: "x" | "y") =>
        u * u * u * b[k] + 3 * u * u * t * (b[k] + (c[k] - a[k]) / 6) + 3 * u * t * t * (c[k] - (d[k] - b[k]) / 6) + t * t * t * c[k];
      out.push(n === steps ? c : { x: mix("x"), y: mix("y") });
    }
  }
  return out;
}

/** The corners on the board, before the shape's turn. */
export function outlineCorners(s: ShapeItem, o: Outline): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < o.points.length; i += 2)
    out.push({ x: s.x1 + o.points[i] * (s.x2 - s.x1), y: s.y1 + o.points[i + 1] * (s.y2 - s.y1) });
  return out;
}

const cache = new WeakMap<ShapeItem, Vec[]>();
/** The outline as straight pieces, short enough to look smooth. */
export function outlineVertices(s: ShapeItem, o: Outline): Vec[] {
  let v = cache.get(s);
  if (!v) {
    const corners = outlineCorners(s, o);
    // A curve through many corners needs fewer pieces between them.
    v = o.smooth ? curveThrough([...corners, corners[0]], Math.max(3, Math.min(12, Math.ceil(240 / corners.length)))).slice(0, -1) : corners;
    cache.set(s, v);
  }
  return v;
}
