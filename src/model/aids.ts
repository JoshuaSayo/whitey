import type { Vec } from "./types";

// Rulers are temporary workspace tools. All handles and resulting strokes use board coordinates.
export type RulerKind = "symmetry" | "perspective" | "ellipse" | "curve";
export type HandleKey = "a" | "b" | "c";
export interface Ruler {
  kind: RulerKind;
  a: Vec;
  b: Vec;
  c: Vec;
  snap: boolean;
  twoPoint: boolean;
}
const add = (p: Vec, q: Vec): Vec => ({ x: p.x + q.x, y: p.y + q.y });
const diff = (p: Vec, q: Vec): Vec => ({ x: p.x - q.x, y: p.y - q.y });
const mul = (p: Vec, s: number): Vec => ({ x: p.x * s, y: p.y * s });
const dot = (p: Vec, q: Vec) => p.x * q.x + p.y * q.y;
const length = (p: Vec) => Math.hypot(p.x, p.y);
const perp = (p: Vec): Vec => ({ x: -p.y, y: p.x });
const unit = (p: Vec) => mul(p, 1 / (length(p) || 1));

export function newRuler(kind: RulerKind, center: Vec, size: number): Ruler {
  const p = (x: number, y: number) => add(center, { x: x * size, y: y * size });
  const common = { kind, snap: true, twoPoint: true };
  switch (kind) {
    case "symmetry":
      return { ...common, a: p(0, -1), b: p(0, 1), c: center };
    case "perspective":
      return { ...common, a: p(-1.15, -0.28), b: p(1.15, -0.28), c: center };
    case "curve":
      return { ...common, a: p(-1, 0.43), b: p(1, 0.43), c: p(0, -1) };
    case "ellipse":
      return { ...common, a: center, b: p(1, 0), c: p(0, 0.62) };
  }
}
export function moveHandle(r: Ruler, key: HandleKey, p: Vec, zoom: number): Ruler {
  const min = 24 / zoom;
  const shift = (d: Vec) => ({ ...r, a: add(r.a, d), b: add(r.b, d), c: add(r.c, d) });
  const a = key === "a" ? p : r.a,
    b = key === "b" ? p : r.b;
  if (r.kind === "symmetry") {
    if (key === "c") return shift(diff(p, r.c));
    return length(diff(a, b)) < min ? r : { ...r, a, b, c: mul(add(a, b), 0.5) };
  }
  if (r.kind === "perspective") {
    if (r.twoPoint && Math.abs(a.x - b.x) < min) return r;
    return { ...r, a: { ...a, y: p.y }, b: { ...b, y: p.y } };
  }
  if (r.kind === "curve") return { ...r, [key]: p };
  if (key === "a") return shift(diff(p, r.a));
  const dir = diff(b, r.a);
  if (length(dir) < min) return r;
  const normal = perp(unit(dir));
  const radius = key === "b" ? length(diff(r.c, r.a)) : Math.max(min, dot(diff(p, r.a), normal));
  return { ...r, b, c: add(r.a, mul(normal, radius)) };
}

export function mirrorInk(r: Ruler, points: readonly number[], zoom: number): number[] | undefined {
  const axis = diff(r.b, r.a);
  if (!length(axis)) return;
  const n = unit(perp(axis)),
    out: number[] = [];
  let separate = false;
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i],
      y = points[i + 1],
      d = (x - r.a.x) * n.x + (y - r.a.y) * n.y;
    if (Math.abs(d) * zoom > 0.35) separate = true;
    out.push(x - 2 * d * n.x, y - 2 * d * n.y, points[i + 2]);
  }
  return separate ? out : undefined;
}

export function onPath(r: Ruler, t: number): Vec {
  if (r.kind === "ellipse") {
    const angle = t * 2 * Math.PI;
    return add(r.a, add(mul(diff(r.b, r.a), Math.cos(angle)), mul(diff(r.c, r.a), Math.sin(angle))));
  }
  return add(add(mul(r.a, (1 - t) ** 2), mul(r.b, t * t)), mul(r.c, 2 * t * (1 - t)));
}

// Coarse samples locate the nearest arc even for a flattened oval. Refine in
// parameter space to avoid visible corners at high zoom. The oval wraps at zero.
function closestPoint(r: Ruler) {
  const n = 48,
    points = Array.from({ length: n + 1 }, (_, i) => onPath(r, i / n));
  return (p: Vec) => {
    const square = (q: Vec) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    let best = 0;
    for (let i = 1; i <= n; i++) if (square(points[i]) < square(points[best])) best = i;
    let lo = (best - 1) / n,
      hi = (best + 1) / n;
    if (r.kind === "curve") {
      lo = Math.max(0, lo);
      hi = Math.min(1, hi);
    }
    for (let i = 0; i < 21; i++) {
      const d = (hi - lo) / 3;
      if (square(onPath(r, lo + d)) < square(onPath(r, hi - d))) hi -= d;
      else lo += d;
    }
    const q = onPath(r, (lo + hi) / 2);
    return square(q) < square(points[best]) ? q : points[best];
  };
}

// One projector per stroke. A perspective stroke chooses its rail from the
// initial movement and stays there, even when the pen doubles back.
export function aidProjector(r: Ruler, start: Vec, zoom: number): ((p: Vec) => Vec) | undefined {
  if (!r.snap || r.kind === "symmetry") return;
  if (r.kind === "perspective") {
    const axes = (r.twoPoint ? [r.a, r.b] : [r.a])
      .map((v) => diff(v, start))
      .filter((v) => length(v) * zoom > 1)
      .map(unit);
    axes.push({ x: 0, y: 1 });
    if (!r.twoPoint) axes.push({ x: 1, y: 0 });
    let locked: Vec | undefined;
    return (p) => {
      const delta = diff(p, start);
      const dir = locked ?? axes.reduce((a, b) => (Math.abs(dot(delta, b)) > Math.abs(dot(delta, a)) ? b : a));
      if (!locked && length(delta) * zoom >= 4) locked = dir;
      return add(start, mul(dir, dot(delta, dir)));
    };
  }
  const project = closestPoint(r);
  return length(diff(project(start), start)) * zoom <= 24 ? project : undefined;
}

export const fadeStrength = (marks: number) => Math.max(0.12, 1 - 0.11 * Math.max(0, marks));
