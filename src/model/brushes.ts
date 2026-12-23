// Brushes for the Pen tool. Whitey's own are recipes drawn by src/render/brush.ts
// (no texture files), and hers are pictures of a brush tip stamped along the line.
// A stroke carries its own look, so a board never depends on her brush list. Pure.

import { isAssetName } from "./assets";

export type Grain = "paper" | "tooth" | "chalk" | "blotch" | "dots";

/** One pass over the stroke. Widths and offsets are fractions of the stroke's width. A `lift` pass takes paint away. */
export type Layer =
  | { kind: "fill"; w?: number; a: number; grain?: Grain; thin?: number; taper?: number; color?: "white"; lift?: true }
  | { kind: "nib"; angle: number; flat: number; a: number }
  | { kind: "bristles"; n: number; a: number; gaps?: number }
  | { kind: "stamp"; tip: "soft" | "speckle" | "splat" | "star"; a: number; spacing: number; size?: number; scatter?: number; vary?: number };

export interface Brush {
  id: string;
  name: string;
  group: BrushGroup;
  /** Times the pen's width for the chosen size. */
  size: number;
  /** Darkens what is under it, like real paint. */
  multiply?: true;
  /** Neat enough that Find and Make it text should try to read it. */
  writes?: true;
  layers: readonly Layer[];
}

export type BrushGroup = "sketch" | "ink" | "paint" | "effects";
export const BRUSH_GROUPS: readonly { id: BrushGroup; name: string }[] = [
  { id: "sketch", name: "Sketch" },
  { id: "ink", name: "Ink" },
  { id: "paint", name: "Paint" },
  { id: "effects", name: "Effects" },
];

/** The plain pen has no recipe: a stroke without a brush is drawn as it always was. */
export const BRUSHES: readonly Brush[] = [
  { id: "pencil", name: "Pencil", group: "sketch", size: 1.5, writes: true, layers: [{ kind: "fill", a: 0.95, grain: "paper", thin: 0.5 }] },
  { id: "soft-pencil", name: "Soft pencil", group: "sketch", size: 4, writes: true, layers: [{ kind: "fill", a: 0.5, grain: "tooth", thin: 0.7 }, { kind: "fill", w: 0.6, a: 0.7, grain: "paper", thin: 0.7 }] },
  { id: "charcoal", name: "Charcoal", group: "sketch", size: 7, layers: [{ kind: "fill", a: 0.55, grain: "chalk", thin: 0.4 }, { kind: "fill", w: 0.75, a: 0.75, grain: "tooth", thin: 0.4 }] },
  { id: "pastel", name: "Pastel", group: "sketch", size: 8, layers: [{ kind: "fill", a: 0.4, thin: 0.2 }, { kind: "fill", a: 0.75, grain: "tooth", thin: 0.2 }, { kind: "fill", w: 0.7, a: 0.5, grain: "chalk", thin: 0.2 }] },
  { id: "crayon", name: "Crayon", group: "sketch", size: 5, layers: [{ kind: "fill", a: 0.3, grain: "paper", thin: 0.15 }, { kind: "fill", a: 0.9, grain: "tooth", thin: 0.15 }] },

  { id: "brush-pen", name: "Brush pen", group: "ink", size: 3, writes: true, layers: [{ kind: "fill", a: 1, thin: 0.85, taper: 4 }] },
  { id: "calligraphy", name: "Calligraphy", group: "ink", size: 3.5, writes: true, layers: [{ kind: "nib", angle: -Math.PI / 4, flat: 0.16, a: 1 }] },
  { id: "dry-ink", name: "Dry ink", group: "ink", size: 5, layers: [{ kind: "bristles", n: 16, a: 0.95, gaps: 0.35 }] },
  { id: "comic-ink", name: "Comic ink", group: "ink", size: 2.5, writes: true, layers: [{ kind: "fill", a: 1, thin: 0.7, taper: 9 }] },

  { id: "marker", name: "Marker", group: "paint", size: 6, multiply: true, layers: [{ kind: "nib", angle: -Math.PI / 3, flat: 0.45, a: 0.72 }] },
  { id: "watercolor", name: "Watercolor", group: "paint", size: 10, multiply: true, layers: [
    // Pigment gathers at the rim of a wet line: paint it dark, then lift the middle and some blotches.
    { kind: "fill", a: 0.78, thin: 0.35 },
    { kind: "fill", w: 0.93, a: 0.16, thin: 0.35, lift: true }, { kind: "fill", w: 0.86, a: 0.16, thin: 0.35, lift: true }, { kind: "fill", w: 0.76, a: 0.12, thin: 0.35, lift: true },
    { kind: "fill", a: 0.5, grain: "blotch", thin: 0.35, lift: true },
  ] },
  { id: "wash", name: "Wet wash", group: "paint", size: 18, multiply: true, layers: [{ kind: "stamp", tip: "soft", a: 0.09, spacing: 0.08 }, { kind: "fill", w: 1.1, a: 0.6, grain: "blotch", lift: true }] },
  { id: "gouache", name: "Gouache", group: "paint", size: 8, layers: [{ kind: "fill", a: 0.88, thin: 0.25 }, { kind: "bristles", n: 9, a: 0.3 }] },
  { id: "oil", name: "Oil paint", group: "paint", size: 9, layers: [{ kind: "fill", w: 0.94, a: 0.9, thin: 0.2 }, { kind: "bristles", n: 18, a: 0.75 }, { kind: "fill", w: 0.55, a: 0.14, grain: "chalk", color: "white" }] },

  { id: "airbrush", name: "Airbrush", group: "effects", size: 16, layers: [{ kind: "stamp", tip: "soft", a: 0.09, spacing: 0.08 }] },
  { id: "spray", name: "Spray paint", group: "effects", size: 15, layers: [{ kind: "stamp", tip: "speckle", a: 0.5, spacing: 0.22 }] },
  { id: "splatter", name: "Splatter", group: "effects", size: 14, layers: [{ kind: "stamp", tip: "splat", a: 0.95, spacing: 0.55, size: 0.75, scatter: 0.25, vary: 0.5 }] },
  { id: "halftone", name: "Halftone", group: "effects", size: 13, layers: [{ kind: "fill", a: 1, grain: "dots" }] },
  { id: "glow", name: "Glow", group: "effects", size: 7, layers: [{ kind: "stamp", tip: "soft", a: 0.16, spacing: 0.1 }, { kind: "fill", w: 0.24, a: 0.9 }, { kind: "fill", w: 0.12, a: 0.9, color: "white" }] },
  { id: "stars", name: "Stars", group: "effects", size: 10, layers: [{ kind: "stamp", tip: "star", a: 1, spacing: 0.9, size: 0.55, scatter: 0.4, vary: 0.6 }] },
];

const BY_ID = new Map(BRUSHES.map((b) => [b.id, b]));

/** A tip picture stamped along the line. Everything a stroke needs is here. */
export interface TipBrush {
  /** Picture of the tip: what is solid paints. */
  tip: string;
  /** Picture of the paper texture, repeated across the stroke. */
  grain?: string;
  /** Distance between stamps, as a fraction of the width. */
  spacing: number;
  /** Turn with the line. */
  follow?: true;
  /** How far stamps wander, as a fraction of the width. */
  scatter?: number;
  /** Each stamp turned at random. */
  spin?: true;
  /** Times the pen's width, when the file says how big the brush is. */
  size?: number;
}

/** What a stroke keeps: one of Whitey's ids or a tip. Left out: the plain pen. */
export type StrokeBrush = string | TipBrush;

/** Stamps closer than this look the same and only cost time. */
export const MIN_SPACING = 0.05;
export const TIP_SIZE = 9;
export const MAX_BRUSHES = 60;
export const BRUSH_SIZES = { min: 0.5, max: 4, step: 0.25 } as const;

export function builtinBrush(b: StrokeBrush | undefined): Brush | undefined {
  return typeof b === "string" ? BY_ID.get(b) : undefined;
}

const share = (raw: unknown, min: number, max: number) =>
  typeof raw === "number" && Number.isFinite(raw) ? Math.round(Math.min(max, Math.max(min, raw)) * 1000) / 1000 : undefined;

/** A brush read from a file or settings, or undefined for the plain pen. */
export function cleanBrush(raw: any): StrokeBrush | undefined {
  if (typeof raw === "string") return BY_ID.has(raw) ? raw : undefined;
  if (!raw || typeof raw !== "object" || !isAssetName(raw.tip)) return undefined;
  const scatter = share(raw.scatter, 0, 1);
  const size = share(raw.size, 0.5, 20);
  return {
    tip: raw.tip,
    ...(isAssetName(raw.grain) ? { grain: raw.grain } : {}),
    spacing: share(raw.spacing, MIN_SPACING, 3) ?? 0.15,
    ...(raw.follow === true ? { follow: true as const } : {}),
    ...(scatter ? { scatter } : {}),
    ...(raw.spin === true ? { spin: true as const } : {}),
    ...(size ? { size } : {}),
  };
}

export function sameBrush(a: StrokeBrush | undefined, b: StrokeBrush | undefined): boolean {
  if (typeof a !== "object" || typeof b !== "object") return a === b;
  return a.tip === b.tip && a.grain === b.grain && a.spacing === b.spacing && a.follow === b.follow && a.scatter === b.scatter && a.spin === b.spin && a.size === b.size;
}

/** The key her size choice is kept under. Two brushes can share a tip, so their settings count too. */
export const brushKey = (b: StrokeBrush | undefined): string =>
  typeof b === "object" ? [b.tip, b.spacing, b.scatter ?? 0, b.follow ? 1 : 0, b.spin ? 1 : 0, b.size ?? 0, b.grain?.slice(0, 8) ?? ""].join("~") : (b ?? "pen");

/** Times the pen's width. */
export const brushWidth = (b: StrokeBrush | undefined): number => (typeof b === "object" ? (b.size ?? TIP_SIZE) : (builtinBrush(b)?.size ?? 1));

/** Pen marks worth reading as handwriting: not the highlighter, not paint. */
export function isWriting(s: { highlight?: true; brush?: StrokeBrush }): boolean {
  return !s.highlight && (!s.brush || !!builtinBrush(s.brush)?.writes);
}

/** How far paint reaches past half the width, for bounds and exports. */
export function brushReach(b: StrokeBrush | undefined): number {
  if (!b) return 0;
  // A square tip turned 45 degrees reaches its corner.
  if (typeof b === "object") return 0.21 + (b.scatter ?? 0);
  let reach = 0;
  for (const l of builtinBrush(b)?.layers ?? [])
    // A pen pressed all the way swells a line past its width.
    if (l.kind === "fill") reach = Math.max(reach, ((l.w ?? 1) * (1 + (l.thin ?? 0))) / 2 - 0.5);
    else if (l.kind === "nib") reach = Math.max(reach, Math.hypot(1, l.flat) / 2 - 0.5);
    else if (l.kind === "bristles") reach = Math.max(reach, 0.47 + 0.8 / l.n - 0.5);
    else if (l.kind === "stamp") reach = Math.max(reach, (l.size ?? 1) * 0.71 * (1 + (l.vary ?? 0)) - 0.5 + (l.scatter ?? 0));
  return reach;
}

/** One of her brushes: a tip with the name it shows. */
export interface MyBrush {
  name: string;
  brush: TipBrush;
}

export function cleanBrushName(raw: unknown): string {
  return typeof raw === "string" ? Array.from(raw.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim()).slice(0, 40).join("") : "";
}

/** Her brushes from settings: readable ones, each once. */
export function cleanMyBrushes(raw: unknown): MyBrush[] {
  const out: MyBrush[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    const brush = cleanBrush(r?.brush);
    if (typeof brush !== "object" || out.some((b) => sameBrush(b.brush, brush))) continue;
    out.push({ name: cleanBrushName(r.name) || "My brush", brush });
    if (out.length === MAX_BRUSHES) break;
  }
  return out;
}

/** Size choices per brush, only the changed ones. */
export function cleanBrushSizes(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === "object")
    for (const [k, v] of Object.entries(raw)) {
      const size = share(v, BRUSH_SIZES.min, BRUSH_SIZES.max);
      if (size && size !== 1 && (BY_ID.has(k) || (k.length < 200 && isAssetName(k.split("~")[0])))) out[k] = size;
    }
  return out;
}

export interface Stamp {
  x: number;
  y: number;
  /** Side of the stamp in board units. */
  size: number;
  angle: number;
  /** 0 to 1, from pen pressure. */
  flow: number;
}

/** The same numbers every time, so a stroke looks the same on screen, in exports and after a move. */
export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Differs between strokes but not when one is moved or resized. */
export function strokeSeed(points: readonly number[], width: number): number {
  if (points.length < 6) return 1;
  const f = (n: number) => Math.round((n / width) * 100);
  return (Math.imul(f(points[3] - points[0]), 73856093) ^ Math.imul(f(points[4] - points[1]), 19349663)) | 0;
}

/** Where stamps go along a stroke, evenly spaced whatever the pen's speed. */
export function stampsAlong(
  points: readonly number[],
  width: number,
  pressure: boolean,
  o: { spacing: number; size?: number; scatter?: number; vary?: number; follow?: boolean; spin?: boolean },
): Stamp[] {
  const step = Math.max(MIN_SPACING, o.spacing) * width;
  const rand = rng(strokeSeed(points, width));
  const out: Stamp[] = [];
  const put = (x: number, y: number, p: number, dir: number) => {
    const force = pressure ? Math.max(0.05, Math.min(1, p)) : 1;
    // Always three numbers a stamp, so a longer line keeps the ones before it.
    const [a, b, c] = [rand(), rand(), rand()];
    const off = (o.scatter ?? 0) * width * Math.sqrt(a);
    const turn = b * Math.PI * 2;
    out.push({
      x: x + Math.cos(turn) * off,
      y: y + Math.sin(turn) * off,
      size: width * (o.size ?? 1) * (0.4 + 0.6 * force) * (1 + (o.vary ?? 0) * (c * 2 - 1)),
      angle: (o.follow ? dir : 0) + (o.spin ? c * Math.PI * 2 : 0),
      flow: 0.35 + 0.65 * force,
    });
  };
  const n = points.length / 3;
  let left = 0;
  for (let i = 1; i < n; i++) {
    const [ax, ay, ap, bx, by, bp] = points.slice(i * 3 - 3, i * 3 + 3);
    const len = Math.hypot(bx - ax, by - ay);
    if (!len) continue;
    const dir = Math.atan2(by - ay, bx - ax);
    let at = left;
    for (; at <= len; at += step) {
      const t = at / len;
      put(ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t, dir);
    }
    left = at - len;
  }
  if (!out.length) put(points[0], points[1], points[2], 0);
  return out;
}

/** The area a flat nib held at one angle covers: one four-sided piece per step, all wound the same way. */
export function nibPieces(points: readonly number[], width: number, pressure: boolean, angle: number, flat: number): number[][] {
  const out: number[][] = [];
  const ux = Math.cos(angle), uy = Math.sin(angle);
  const half = (p: number) => (width / 2) * (pressure ? 0.45 + 0.55 * Math.min(1, p) : 1);
  const thick = (width * flat) / 2;
  // The nib is a thin box: sweep each of its two diagonals' ends as a hexagon hull.
  const corners = (x: number, y: number, p: number) => {
    const h = half(p);
    return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([s, t]) => [x + ux * h * s - uy * thick * t, y + uy * h * s + ux * thick * t]);
  };
  const n = points.length / 3;
  for (let i = 0; i < Math.max(1, n - 1); i++) {
    const a = corners(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
    const j = Math.min(n - 1, i + 1);
    out.push(hull([...a, ...corners(points[j * 3], points[j * 3 + 1], points[j * 3 + 2])]).flat());
  }
  return out;
}

function hull(pts: number[][]): number[][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: number[][]) => {
    const h: number[][] = [];
    for (const c of list) {
      while (h.length > 1) {
        const [a, b] = h.slice(-2);
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break;
        h.pop();
      }
      h.push(c);
    }
    return h.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}
