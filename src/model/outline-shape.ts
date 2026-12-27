import type { Outline, ShapeItem, Vec } from "./types";

// Free-form shapes (format 23): a closed outline of any form, kept from 0 to 1 across
// the shape's box so moving, resizing and flipping work as for a rectangle.
// Also the corners of every closed shape (format 30). Pure: no DOM.

export const MAX_CORNERS = 1000;

const isLoop = (raw: unknown): raw is number[] =>
  Array.isArray(raw) && raw.length >= 6 && raw.length % 2 === 0 && raw.every((v) => Number.isFinite(v) && v >= -1e-6 && v <= 1.000001);

export function cleanOutline(raw: any): Outline | undefined {
  const points: unknown = raw?.points;
  if (!isLoop(points)) return;
  const holes: number[][] = Array.isArray(raw.holes) ? raw.holes.filter(isLoop) : [];
  if ([points, ...holes].reduce((n, l) => n + l.length, 0) > MAX_CORNERS * 2) return;
  return { points, ...(raw.smooth === true ? { smooth: true as const } : {}), ...(holes.length ? { holes } : {}) };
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

/** One loop of an outline on the board, before the shape's turn. */
function onBoard(s: ShapeItem, points: readonly number[]): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < points.length; i += 2)
    out.push({ x: s.x1 + points[i] * (s.x2 - s.x1), y: s.y1 + points[i + 1] * (s.y2 - s.y1) });
  return out;
}
export const outlineCorners = (s: ShapeItem, o: Outline): Vec[] => onBoard(s, o.points);

/** Shapes with corners to round. Frames and comic panels have their own. */
export function canRound(s: ShapeItem): boolean {
  return !s.frame && !s.panel && s.kind !== "ellipse" && s.kind !== "line" && s.kind !== "arrow" && !s.outline?.smooth;
}

const shortSide = (s: ShapeItem) => Math.min(Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1));

/** How round a shape's corners are now, 0 to 1. A box starts a little round. */
export function roundOf(s: ShapeItem): number {
  if (!canRound(s)) return 0;
  const side = shortSide(s);
  return s.round ?? (s.kind === "rect" && side ? Math.min(10, side / 6) / (side / 2) : 0);
}
/** The same as a radius in board units. */
export const cornerRadius = (s: ShapeItem): number => (roundOf(s) * shortSide(s)) / 2;

/** Corners that turn less than this are part of a curve already. */
const CURVE = 0.35;

/** A rounded corner as a Bézier curve, or a corner that stays. */
type Corner = [Vec] | [Vec, Vec, Vec, Vec];
function roundCorners(p: readonly Vec[], radius: number): Corner[] {
  return p.map((v, i): Corner => {
    const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length];
    const la = Math.hypot(a.x - v.x, a.y - v.y), lb = Math.hypot(b.x - v.x, b.y - v.y);
    if (!la || !lb) return [v];
    const ua = { x: (a.x - v.x) / la, y: (a.y - v.y) / la }, ub = { x: (b.x - v.x) / lb, y: (b.y - v.y) / lb };
    const turn = Math.PI - Math.acos(Math.max(-1, Math.min(1, ua.x * ub.x + ua.y * ub.y)));
    if (turn < CURVE || turn > Math.PI - 1e-3) return [v];
    // Two corners share a side, so each gets at most half of it.
    const reach = Math.min(radius * Math.tan(turn / 2), la / 2, lb / 2);
    const handle = reach - (4 / 3) * Math.tan(turn / 4) * (reach / Math.tan(turn / 2));
    const at = (u: Vec, d: number) => ({ x: v.x + u.x * d, y: v.y + u.y * d });
    return [at(ua, reach), at(ua, handle), at(ub, handle), at(ub, reach)];
  });
}

const STEPS = 12;
function straightened(corners: readonly Corner[]): Vec[] {
  return corners.flatMap(([a, b, c, d]) => {
    if (!b || !c || !d) return [a];
    return Array.from({ length: STEPS + 1 }, (_v, n) => {
      const t = n / STEPS, u = 1 - t;
      const mix = (k: "x" | "y") => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
      return { x: mix("x"), y: mix("y") };
    });
  });
}

/** The sharp corners of a shape with straight sides, before its turn: the outer loop, then the holes. */
export function sharpLoops(s: ShapeItem): Vec[][] | undefined {
  if (s.outline) return [s.outline.points, ...(s.outline.holes ?? [])].map((l) => onBoard(s, l));
  const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2), w = Math.abs(s.x2 - s.x1), h = Math.abs(s.y2 - s.y1);
  const of = (...p: [number, number][]) => [p.map(([a, b]) => ({ x: x + a * w, y: y + b * h }))];
  if (s.kind === "rect") return of([0, 0], [1, 0], [1, 1], [0, 1]);
  if (s.kind === "diamond") return of([0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]);
  if (s.kind === "triangle") return of([0.5, 0], [1, 1], [0, 1]);
}

const cache = new WeakMap<ShapeItem, Vec[][]>();
/** The sides as straight pieces, short enough to look smooth: the outer loop, then the holes. Ellipses have none. */
export function shapeLoops(s: ShapeItem): Vec[][] | undefined {
  const known = cache.get(s);
  if (known) return known;
  let loops = sharpLoops(s);
  if (!loops) return;
  const radius = cornerRadius(s);
  // A curve through many corners needs fewer pieces between them.
  if (s.outline?.smooth) loops = loops.map((l) => curveThrough([...l, l[0]], Math.max(3, Math.min(12, Math.ceil(240 / l.length)))).slice(0, -1));
  else if (radius) loops = loops.map((l) => straightened(roundCorners(l, radius)));
  cache.set(s, loops);
  return loops;
}

/** Loops as SVG path data, with `at` placing each point. Round corners are real curves. */
export function cornerPath(s: ShapeItem, at: (p: Vec) => readonly [number, number]): string {
  const radius = cornerRadius(s);
  return (sharpLoops(s) ?? []).map((loop) =>
    roundCorners(loop, radius).map((c, i) => (i ? "L" : "M") + at(c[0]).join(" ") + (c[1] ? "C" + c.slice(1).map((p) => at(p!).join(" ")).join(" ") : "")).join("") + "Z").join("");
}

/** The edge of a closed shape as SVG path data, before its turn. */
export function closedPath(s: ShapeItem): string {
  const loops = shapeLoops(s);
  if (loops) return loops.map((l) => "M" + l.map((p) => `${p.x} ${p.y}`).join("L") + "Z").join("");
  const rx = Math.abs(s.x2 - s.x1) / 2, ry = Math.abs(s.y2 - s.y1) / 2, y = (s.y1 + s.y2) / 2, x = Math.min(s.x1, s.x2);
  return `M${x} ${y}A${rx} ${ry} 0 1 1 ${x + rx * 2} ${y}A${rx} ${ry} 0 1 1 ${x} ${y}Z`;
}

/** Can this have a shadow? Lines have no body to cast one. */
export const canShade = (s: ShapeItem): boolean => !s.frame && !s.panel && s.kind !== "line" && s.kind !== "arrow";

/** How far a shape's shadow falls, in board units, or 0. It follows the line, so shapes drawn at any zoom look alike. */
export function shadowDepth(s: ShapeItem): number {
  if (!s.shadow || !canShade(s)) return 0;
  const side = shortSide(s);
  return Math.max(side * 0.02, Math.min(side * 0.12, s.width ? s.width * 2.2 : side * 0.04));
}
