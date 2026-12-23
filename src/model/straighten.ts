// Hold to straighten: when she holds the pen still at the end of a stroke, a rough
// line, arrow, box, triangle or circle becomes a clean one. Pure geometry, no DOM.
//
// How it decides: an open stroke is a line when every point stays close to the
// line between its ends, or an arrow when it is a long straight part followed by a
// short head. A closed stroke is fitted as a box, an ellipse and (when it has three
// corners) a triangle, and the shape whose outline is closest to the points wins,
// as long as it is close enough to be what she meant.

import type { Item, ShapeItem, StrokeItem, Vec } from "./types";

export type Straightened =
  | { kind: "line"; a: Vec; b: Vec }
  | { kind: "arrow"; a: Vec; b: Vec }
  /** A box of w × h centered at (cx, cy), turned by `rot` radians. */
  | { kind: "rect"; cx: number; cy: number; w: number; h: number; rot: number }
  | { kind: "ellipse"; cx: number; cy: number; w: number; h: number }
  /** A closed polygon (a triangle), corners in drawing order. */
  | { kind: "polygon"; points: Vec[] };

/** Largest average distance from the outline, as a share of the shape's size, still taken as that shape. */
const MAX_FIT_ERROR = 0.06;
/** Points may stray this share of a line's length from it. */
const LINE_TOLERANCE = 0.07;
/** Turns smaller than this (degrees) are not corners. */
const MIN_CORNER_DEG = 28;
/** Boxes this close (degrees) to level are made level. */
const LEVEL_SNAP_DEG = 8;
/** Ellipses whose sides differ by less than this share become circles. */
const CIRCLE_SNAP = 0.1;

function toPoints(flat: readonly number[], stride: number): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i + 1 < flat.length; i += stride) {
    const p = { x: flat[i], y: flat[i + 1] };
    const last = out[out.length - 1];
    if (!last || last.x !== p.x || last.y !== p.y) out.push(p);
  }
  return out;
}

function pathLength(pts: readonly Vec[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return len;
}

function distToSegment(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

/** Ramer–Douglas–Peucker: the corners of a polyline, keeping points more than `eps` off the simplified path. */
export function simplify(pts: readonly Vec[], eps: number): Vec[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let best = -1;
    let bestD = eps;
    for (let k = i + 1; k < j; k++) {
      const d = distToSegment(pts[k], pts[i], pts[j]);
      if (d > bestD) {
        bestD = d;
        best = k;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([i, best], [best, j]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

function turnDeg(a: Vec, b: Vec, c: Vec): number {
  const a1 = Math.atan2(b.y - a.y, b.x - a.x);
  const a2 = Math.atan2(c.y - b.y, c.x - b.x);
  let d = Math.abs(a2 - a1);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return (d * 180) / Math.PI;
}

/** Corners of a closed loop: simplified, the closing point merged, and straight-through points dropped. */
function loopCorners(pts: readonly Vec[], eps: number): Vec[] {
  let v = simplify(pts, eps);
  // The loop's start is wherever she put the pen down, usually not a corner: drop
  // the end point (it is the start again) and any point the outline passes straight through.
  if (v.length > 2) v = v.slice(0, -1);
  let changed = true;
  while (changed && v.length > 3) {
    changed = false;
    for (let i = 0; i < v.length; i++) {
      const prev = v[(i - 1 + v.length) % v.length];
      const next = v[(i + 1) % v.length];
      if (turnDeg(prev, v[i], next) < MIN_CORNER_DEG) {
        v = v.filter((_, k) => k !== i);
        changed = true;
        break;
      }
    }
  }
  return v;
}

function bounds(pts: readonly Vec[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

/** Points spaced evenly along the path, so slow and fast parts of the stroke count the same. */
function resample(pts: readonly Vec[], n: number): Vec[] {
  const total = pathLength(pts);
  if (total === 0) return [pts[0]];
  const step = total / (n - 1);
  const out: Vec[] = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    let seg = Math.hypot(b.x - a.x, b.y - a.y);
    let start = a;
    while (carry + seg >= step && out.length < n) {
      const t = (step - carry) / seg;
      const p = { x: start.x + (b.x - start.x) * t, y: start.y + (b.y - start.y) * t };
      out.push(p);
      seg -= step - carry;
      start = p;
      carry = 0;
    }
    carry += seg;
  }
  while (out.length < n) out.push(pts[pts.length - 1]);
  return out;
}

/** Average distance from the points to a box outline (w × h, centered, turned by rot). */
function rectError(pts: readonly Vec[], cx: number, cy: number, w: number, h: number, rot: number): number {
  const c = Math.cos(-rot);
  const s = Math.sin(-rot);
  const hw = w / 2;
  const hh = h / 2;
  let sum = 0;
  for (const p of pts) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const x = Math.abs(dx * c - dy * s);
    const y = Math.abs(dx * s + dy * c);
    // Distance to the nearest side of the box, from inside or outside.
    const ox = x - hw;
    const oy = y - hh;
    sum += ox > 0 || oy > 0 ? Math.hypot(Math.max(ox, 0), Math.max(oy, 0)) : Math.min(-ox, -oy);
  }
  return sum / pts.length;
}

function ellipseError(pts: readonly Vec[], cx: number, cy: number, rx: number, ry: number): number {
  let sum = 0;
  const r = (rx + ry) / 2;
  for (const p of pts) {
    const nx = (p.x - cx) / rx;
    const ny = (p.y - cy) / ry;
    sum += Math.abs(Math.hypot(nx, ny) - 1) * r;
  }
  return sum / pts.length;
}

function polygonError(pts: readonly Vec[], poly: readonly Vec[]): number {
  let sum = 0;
  for (const p of pts) {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) best = Math.min(best, distToSegment(p, poly[i], poly[(i + 1) % poly.length]));
    sum += best;
  }
  return sum / pts.length;
}

/** The box that best wraps the points when its sides follow angle `rot`. */
function fitRect(pts: readonly Vec[], rot: number) {
  const c = Math.cos(-rot);
  const s = Math.sin(-rot);
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const p of pts) {
    const u = p.x * c - p.y * s;
    const v = p.x * s + p.y * c;
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  const mu = (minU + maxU) / 2;
  const mv = (minV + maxV) / 2;
  // Back from the turned frame to the board.
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  return { cx: mu * cr - mv * sr, cy: mu * sr + mv * cr, w: maxU - minU, h: maxV - minV };
}

/** Average direction of a polygon's sides, folded into a quarter turn (−45°…45°). */
function sideAngle(poly: readonly Vec[]): number {
  // Average on a circle of four-fold angles, so 89° and −1° agree.
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const ang = Math.atan2(b.y - a.y, b.x - a.x) * 4;
    sx += Math.cos(ang) * len;
    sy += Math.sin(ang) * len;
  }
  return Math.atan2(sy, sx) / 4;
}

function straightenOpen(pts: readonly Vec[], length: number): Straightened | null {
  const a = pts[0];
  const b = pts[pts.length - 1];
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  if (chord > 0 && pts.every((p) => distToSegment(p, a, b) <= LINE_TOLERANCE * chord)) return { kind: "line", a, b };

  // Arrow: a long straight shaft, then a short head drawn back from its tip.
  const corners = simplify(pts, Math.max(chord, length / 3) * 0.08);
  if (corners.length < 3 || corners.length > 5) return null;
  const tail = corners[0];
  const tip = corners[1];
  const shaft = Math.hypot(tip.x - tail.x, tip.y - tail.y);
  if (shaft < 0.55 * length) return null;
  // The shaft itself must be straight.
  const i1 = pts.indexOf(tip);
  if (i1 < 0 || pts.slice(0, i1 + 1).some((p) => distToSegment(p, tail, tip) > LINE_TOLERANCE * shaft)) return null;
  const head = corners.slice(2);
  if (head.some((p) => Math.hypot(p.x - tip.x, p.y - tip.y) > 0.45 * shaft)) return null;
  // At least one barb has to point back toward the tail.
  const ux = (tip.x - tail.x) / shaft;
  const uy = (tip.y - tail.y) / shaft;
  const back = head.some((p) => (p.x - tip.x) * ux + (p.y - tip.y) * uy < -0.05 * shaft);
  return back ? { kind: "arrow", a: tail, b: tip } : null;
}

function straightenClosed(pts: readonly Vec[], size: number): Straightened | null {
  const even = resample(pts, 96);
  const bb = bounds(even);
  const candidates: { shape: Straightened; err: number }[] = [];

  // Ellipse (or circle) in the stroke's bounds.
  const cx = (bb.minX + bb.maxX) / 2;
  const cy = (bb.minY + bb.maxY) / 2;
  let w = bb.maxX - bb.minX;
  let h = bb.maxY - bb.minY;
  if (Math.abs(w - h) / Math.max(w, h) < CIRCLE_SNAP) w = h = (w + h) / 2;
  candidates.push({ shape: { kind: "ellipse", cx, cy, w, h }, err: ellipseError(even, cx, cy, Math.max(w / 2, 1e-6), Math.max(h / 2, 1e-6)) });

  const corners = loopCorners(pts, size * 0.07);
  if (corners.length >= 4 && corners.length <= 6) {
    let rot = sideAngle(corners);
    if (Math.abs(rot) < (LEVEL_SNAP_DEG * Math.PI) / 180) rot = 0;
    const r = fitRect(even, rot);
    candidates.push({ shape: { kind: "rect", ...r, rot }, err: rectError(even, r.cx, r.cy, r.w, r.h, rot) });
  }
  if (corners.length === 3) candidates.push({ shape: { kind: "polygon", points: corners }, err: polygonError(even, corners) });

  candidates.sort((x, y) => x.err - y.err);
  const best = candidates[0];
  return best.err <= MAX_FIT_ERROR * size ? best.shape : null;
}

/**
 * The clean shape a stroke was meant to be, or null when it doesn't look like one.
 * `flat` is a stroke's point list ([x, y, pressure] triplets by default; `stride` 2
 * for plain [x, y] pairs). Strokes smaller than `minSize` are left alone.
 */
export function straighten(flat: readonly number[], minSize: number, stride = 3): Straightened | null {
  const pts = toPoints(flat, stride);
  if (pts.length < 3) return null;
  const bb = bounds(pts);
  const size = Math.hypot(bb.maxX - bb.minX, bb.maxY - bb.minY);
  if (size < minSize) return null;
  const length = pathLength(pts);
  const gap = Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
  // A loop ends near where it started, and is much longer than that gap.
  const closed = gap < Math.max(0.2 * size, 0.12 * length) && length > 1.8 * size;
  return closed ? straightenClosed(pts, size) : straightenOpen(pts, length);
}

/**
 * The board item for a straightened stroke, in the stroke's color and about its
 * width. Lines, arrows, boxes and ellipses become shapes (so they can be resized
 * like the shape tools' ones); a triangle stays ink, with straight sides. A
 * highlighter only straightens into a straight highlighter line. Null when the
 * stroke can't become this shape.
 */
export function straightenedItem(res: Straightened, stroke: StrokeItem, shapeId: string): Item | null {
  const width = stroke.pressure ? stroke.width * 0.7 : stroke.width;
  if (stroke.highlight) {
    if (res.kind !== "line" && res.kind !== "arrow") return null;
    return { ...stroke, pressure: false, points: [res.a.x, res.a.y, 0.5, res.b.x, res.b.y, 0.5] };
  }
  if (stroke.brush) return brushedShape(res, stroke, width);
  const base = {
    id: shapeId,
    type: "shape" as const,
    color: stroke.color,
    width,
    fill: false,
    ...(stroke.groupId ? { groupId: stroke.groupId } : {}),
    // A dashed or see-through line stays that way when it becomes a neat shape.
    ...(stroke.dash ? { dash: true as const } : {}),
    ...(stroke.opacity !== undefined ? { opacity: stroke.opacity } : {}),
  };
  switch (res.kind) {
    case "line":
    case "arrow":
      return { ...base, kind: res.kind, x1: res.a.x, y1: res.a.y, x2: res.b.x, y2: res.b.y };
    case "rect":
    case "ellipse": {
      const shape: ShapeItem = {
        ...base,
        kind: res.kind,
        x1: res.cx - res.w / 2,
        y1: res.cy - res.h / 2,
        x2: res.cx + res.w / 2,
        y2: res.cy + res.h / 2,
      };
      return res.kind === "rect" && Math.abs(res.rot) > 1e-6 ? { ...shape, rot: res.rot } : shape;
    }
    case "polygon":
      return { ...stroke, pressure: false, width, points: sidePoints(res.points, width) };
  }
}

/** Points along a closed outline, sampled closely so the ink smoothing can't round the corners off. */
function sidePoints(outline: readonly Vec[], width: number): number[] {
  const pts: number[] = [];
  const step = Math.max(width, 1);
  const corners = [...outline, outline[0]];
  for (let i = 0; i + 1 < corners.length; i++) {
    const a = corners[i];
    const b = corners[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 0; k < n; k++) pts.push(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n, 0.5);
  }
  pts.push(corners[corners.length - 1].x, corners[corners.length - 1].y, 0.5);
  return pts;
}

/** A brush keeps its look: the neat shape is another stroke of the same paint. Arrows need the plain pen. */
function brushedShape(res: Straightened, stroke: StrokeItem, width: number): Item | null {
  const neat = (points: number[]): StrokeItem => ({ ...stroke, pressure: false, width, points });
  switch (res.kind) {
    case "arrow": return null;
    case "line": return neat([res.a.x, res.a.y, 0.5, res.b.x, res.b.y, 0.5]);
    case "polygon": return neat(sidePoints(res.points, width));
    case "rect": {
      const [c, s] = [Math.cos(res.rot), Math.sin(res.rot)];
      const corner = (u: number, v: number) => ({ x: res.cx + (u * res.w * c - v * res.h * s) / 2, y: res.cy + (u * res.w * s + v * res.h * c) / 2 });
      return neat(sidePoints([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], width));
    }
    case "ellipse": {
      const points: number[] = [];
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        points.push(res.cx + (Math.cos(a) * res.w) / 2, res.cy + (Math.sin(a) * res.h) / 2, 0.5);
      }
      return neat(points);
    }
  }
}
