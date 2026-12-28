import clipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import { simplifyLoop } from "./fill-area";
import { bboxIntersects, inflate, itemBBox, localBox, rotatePoint } from "./geometry";
import { newId } from "./ids";
import { canRound, cornerRadius, MAX_CORNERS, roundOf, shapeLoops, sharpLoops } from "./outline-shape";
import { canLabel } from "./shape-label";
import { redrawn } from "./sketch";
import type { Item, ShapeItem, Vec } from "./types";

// Joining closed shapes, or cutting the upper ones out of the lowest (D138).
// The result is an ordinary free-form shape. Pure: no DOM.

export type CombineHow = "join" | "cut";
export type Combined = { items: readonly Item[]; selected: string[] } | { problem: string };

/** Corners up to this round (1 is as round as fits) count as small. */
const SMALL = 0.35;
/** Pieces of an ellipse, so that no side can be seen. */
const ELLIPSE = 128;

/** Everything with an inside of its own: boxes, ellipses, diamonds, triangles and free forms. */
export function combinable(items: readonly Item[], ids: ReadonlySet<string>): ShapeItem[] {
  return items.filter((it): it is ShapeItem => ids.has(it.id) && canLabel(it) && it.x1 !== it.x2 && it.y1 !== it.y2);
}

function loopsOf(s: ShapeItem, sharp: boolean): Vec[][] {
  const loops = sharp && canRound(s) ? sharpLoops(s) : shapeLoops(s);
  if (loops) return loops;
  const { cx, cy, w, h } = localBox(s);
  return [Array.from({ length: ELLIPSE }, (_v, i) => {
    const a = (i / ELLIPSE) * Math.PI * 2;
    return { x: cx + (w / 2) * Math.cos(a), y: cy + (h / 2) * Math.sin(a) };
  })];
}

type Frame = { x: number; y: number; rot: number; size: number };
/** Where a shape is, seen from the frame of the one that keeps its turn. Whole numbers keep nearly equal corners equal. */
function placed(s: ShapeItem, f: Frame, grid: number, sharp = false): MultiPolygon {
  const { cx, cy } = localBox(s);
  const round = (v: number) => Math.round((v / f.size) * grid);
  const loops = loopsOf(s, sharp).map((l) => l.map((p): [number, number] => {
    const w = rotatePoint(p.x, p.y, cx, cy, s.rot ?? 0), q = rotatePoint(w.x, w.y, f.x, f.y, -f.rot);
    return [round(q.x - f.x), round(q.y - f.y)];
  }));
  // Overlapping loops leave holes, as when the shape is drawn.
  return clipping.xor([loops[0]], ...loops.slice(1).map((l): Polygon => [l]));
}

/** Try again on a coarser grid when nearly parallel sides are too much for the library. */
function robustly<T>(run: (grid: number) => T): T | undefined {
  for (const grid of [1e6, 1e5, 1e4, 2e3]) {
    try { return run(grid); } catch { /* Coarser. */ }
  }
}

const ringArea = (r: readonly [number, number][]) =>
  Math.abs(r.reduce((sum, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return sum + x * b - a * y; }, 0) / 2);
const ringLength = (r: readonly [number, number][]) => r.reduce((sum, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return sum + Math.hypot(a - x, b - y); }, 0);
const areaOf = (m: MultiPolygon) => m.reduce((sum, p) => sum + p.reduce((n, r, i) => n + (i ? -1 : 1) * ringArea(r), 0), 0);

function frameOf(base: ShapeItem, parts: readonly ShapeItem[]): Frame {
  const { cx, cy } = localBox(base);
  const size = Math.max(...parts.flatMap((p) => { const b = itemBBox(p); return [b.maxX - cx, cx - b.minX, b.maxY - cy, cy - b.minY]; }));
  return { x: cx, y: cy, rot: base.rot ?? 0, size };
}

/** One piece of the result, looking like `base`. Null for a sliver. */
function pieceOf(piece: Polygon, grid: number, f: Frame, base: ShapeItem, radius: number): ShapeItem | null {
  const least = (grid * 1e-3) ** 2;
  if (ringArea(piece[0]) < least) return null;
  const rings = piece.filter((r) => ringArea(r) >= least).map((r) => r.slice(0, -1).map(([x, y]) => ({ x: (x / grid) * f.size, y: (y / grid) * f.size })));
  // Corners nobody can see are left out, and more only when there are too many to keep.
  let loops = rings;
  for (let tol = f.size * 2e-5; ; tol *= 1.6) {
    loops = rings.map((l) => simplifyLoop(l, tol)).filter((l) => l.length > 2);
    if (loops.reduce((n, l) => n + l.length, 0) <= MAX_CORNERS) break;
  }
  if (!loops.length) return null;
  const xs = loops[0].map((p) => p.x), ys = loops[0].map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  const part = (v: number) => Math.max(0, Math.min(1, Math.round(v * 1e7) / 1e7));
  const flat = (l: readonly Vec[]) => l.flatMap((p) => [part((p.x - x) / w), part((p.y - y) / h)]);
  const at = rotatePoint(x + w / 2, y + h / 2, 0, 0, f.rot);
  const cx = f.x + at.x, cy = f.y + at.y;
  const { round: _round, label: _label, ...look } = base;
  return {
    ...look, kind: "free", x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2,
    outline: { points: flat(loops[0]), ...(loops.length > 1 ? { holes: loops.slice(1).map(flat) } : {}) },
    ...(radius ? { round: Math.min(1, radius / (Math.min(w, h) / 2)) } : {}),
  };
}

/** The new shapes in place of `parts`, biggest first. The first keeps the base's id, so arrows stay attached. */
function shapesFrom(how: CombineHow, base: ShapeItem, parts: readonly ShapeItem[]): ShapeItem[] | null {
  const f = frameOf(base, parts);
  // With the same small corners everywhere they stay adjustable, and the new inner corners get them too.
  // Otherwise each shape keeps its own: the ends of a pill would be lost.
  const cornered = parts.filter(canRound), radii = cornered.map(cornerRadius);
  const even = cornered.every((s) => roundOf(s) <= SMALL) && radii.every((r) => Math.abs(r - radii[0]) <= 0.01 * f.size);
  const done = robustly((grid) => {
    const all = parts.map((p) => placed(p, f, grid, even)), own = all[parts.indexOf(base)];
    const rest = all.filter((p) => p !== own);
    const result = how === "join" ? clipping.union(own, ...rest) : clipping.difference(own, ...rest);
    return { grid, result, changed: Math.abs(areaOf(own) - areaOf(result)) > 1e-6 * grid * grid };
  });
  if (!done || (how === "cut" && !done.changed)) return null;
  // Cutting along an edge can leave crumbs thinner than their own line. Nobody wants those as shapes of their own.
  const crumb = (Math.max(base.width / 2, f.size * 2e-3) / f.size) * done.grid;
  return done.result
    .sort((a, b) => areaOf([b]) - areaOf([a]))
    .filter((p, i) => !i || (2 * areaOf([p])) / ringLength(p[0]) > crumb)
    .map((p) => pieceOf(p, done.grid, f, base, even ? (radii[0] ?? 0) : 0))
    .filter((s) => !!s)
    .map((s, i) => (i ? redrawn({ ...s, id: newId("h") }) : s));
}

/** The shapes that hang together, each set in stacking order. */
function touching(shapes: readonly ShapeItem[]): ShapeItem[][] {
  let sets: ShapeItem[][] = [];
  const meet = (a: ShapeItem, b: ShapeItem) => {
    const f = frameOf(a, [a, b]);
    if (!bboxIntersects(inflate(itemBBox(a), f.size * 1e-6), itemBBox(b))) return false;
    // Two shapes side by side share no area, but become one piece.
    return !!robustly((grid) => clipping.union(placed(a, f, grid), placed(b, f, grid)).length < placed(a, f, grid).length + placed(b, f, grid).length);
  };
  for (const s of shapes) {
    const near = sets.filter((set) => set.some((o) => meet(o, s)));
    sets = [...sets.filter((set) => !near.includes(set)), [...near.flat(), s]];
  }
  return sets.map((set) => shapes.filter((s) => set.includes(s)));
}

const without = <K extends "label" | "cut">(s: ShapeItem, key: K, value: ShapeItem[K] | undefined): ShapeItem => {
  const { [key]: _old, ...rest } = s;
  return (value ? { ...rest, [key]: value } : rest) as ShapeItem;
};

/** Join: the top shape's look, in its place. Cut: the lowest shape without the ones on top of it, which go away. */
export function combineShapes(items: readonly Item[], ids: ReadonlySet<string>, how: CombineHow): Combined {
  const shapes = combinable(items, ids);
  if (shapes.length < 2) return { problem: "Select two or more shapes first" };
  const swap = new Map<string, readonly ShapeItem[]>(), renamed = new Map<string, string>();
  if (how === "cut") {
    const base = shapes[0], left = shapesFrom("cut", base, shapes);
    if (!left) return { problem: "The shapes have to overlap. The one on top is cut out of the one below." };
    if (!left.length) return { problem: "The shape on top covers all of the one below, so nothing would be left" };
    for (const s of shapes) swap.set(s.id, []);
    swap.set(base.id, left.map((s, i) => (i || !base.label ? s : { ...s, label: base.label })));
  } else {
    for (const set of touching(shapes)) {
      if (set.length < 2) continue;
      const base = set[set.length - 1], made = shapesFrom("join", base, set);
      if (!made?.length) return { problem: "These shapes can't be joined" };
      const label = Array.from([...new Set(set.map((s) => s.label).filter((l) => !!l))].join(" ")).slice(0, 240).join("");
      const cut = set.flatMap((s) => s.cut ?? []);
      for (const s of set) { swap.set(s.id, []); renamed.set(s.id, base.id); }
      swap.set(base.id, made.map((s, i) => without(without(s, "label", i ? undefined : label), "cut", cut.length ? cut : undefined)));
    }
    if (!swap.size) return { problem: "Move the shapes together first, so they touch" };
  }
  const next = items.flatMap((it): readonly Item[] => {
    const made = swap.get(it.id);
    if (made) return made;
    if (it.type !== "shape" || !it.connector) return [it];
    const { from, to } = it.connector, a = from && renamed.get(from), b = to && renamed.get(to);
    // Arrows to any of the joined shapes now go to the whole.
    return a || b ? [{ ...it, connector: { ...it.connector, ...(a ? { from: a } : {}), ...(b ? { to: b } : {}) } }] : [it];
  });
  const kept = shapes.filter((s) => !swap.has(s.id));
  return { items: next, selected: [...swap.values()].flat().concat(kept).map((s) => s.id) };
}
