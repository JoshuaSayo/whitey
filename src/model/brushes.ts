// Brushes for the Pen tool. Whitey's own are recipes drawn by src/render/brush.ts
// (no texture files), and hers are pictures of a brush tip stamped along the line.
// A stroke carries its own look, so a board never depends on her brush list. Pure.

import { isAssetName } from "./assets";
import type { Item } from "./types";

export type Grain = "paper" | "tooth" | "chalk" | "blotch" | "dots" | "lead" | "specks" | "hatch";

/** One pass over the stroke. Widths and offsets are fractions of the stroke's width, `tile` is how many
 * widths the texture spans when not its usual number. A `lift` pass takes paint away. A nib without
 * an angle turns with the stroke. Stamps turn at random unless `turn` says otherwise. */
export type Layer =
  | { kind: "fill"; w?: number; a: number; grain?: Grain; tile?: number; thin?: number; taper?: number; color?: "white"; lift?: true }
  | { kind: "nib"; angle?: number; flat: number; a: number }
  | { kind: "bristles"; n: number; a: number; gaps?: number }
  | { kind: "stamp"; tip: "soft" | "speckle" | "splat" | "star" | "cloud" | "leaves" | "grass" | "lace" | "dust"; a: number; spacing: number; size?: number; scatter?: number; vary?: number; turn?: "follow" | "never" };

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
  /** An earlier recipe, kept so boards painted with it don't change. Not in the menu. This one took its place. */
  now?: string;
  layers: readonly Layer[];
}

export type BrushGroup = "sketch" | "ink" | "paint" | "comic" | "effects";
export const BRUSH_GROUPS: readonly { id: BrushGroup; name: string }[] = [
  { id: "sketch", name: "Sketch" },
  { id: "ink", name: "Ink" },
  { id: "paint", name: "Paint" },
  { id: "comic", name: "Comic" },
  { id: "effects", name: "Effects" },
];

/** The plain pen has no recipe: a stroke without a brush is drawn as it always was. */
export const BRUSHES: readonly Brush[] = [
  { id: "graphite", name: "Pencil", group: "sketch", size: 1.7, writes: true, layers: [
    // Softer towards the edge, the way lead only touches the top of the paper.
    { kind: "fill", a: 0.4, grain: "lead", thin: 0.55, taper: 1.5 }, { kind: "fill", w: 0.78, a: 0.5, grain: "lead", thin: 0.55, taper: 1.5 }, { kind: "fill", w: 0.5, a: 0.45, thin: 0.55, taper: 1.5 },
  ] },
  { id: "soft-graphite", name: "Soft pencil", group: "sketch", size: 4.5, writes: true, layers: [
    { kind: "fill", a: 0.3, grain: "lead", tile: 8, thin: 0.75, taper: 1 }, { kind: "fill", w: 0.86, a: 0.45, grain: "lead", tile: 8, thin: 0.75, taper: 1 }, { kind: "fill", w: 0.62, a: 0.4, grain: "lead", tile: 8, thin: 0.75, taper: 1 }, { kind: "fill", w: 0.4, a: 0.25, thin: 0.75, taper: 1 },
  ] },
  { id: "pencil", name: "Pencil", group: "sketch", now: "graphite", size: 1.5, writes: true, layers: [{ kind: "fill", a: 0.95, grain: "paper", thin: 0.5 }] },
  { id: "soft-pencil", name: "Soft pencil", group: "sketch", now: "soft-graphite", size: 4, writes: true, layers: [{ kind: "fill", a: 0.5, grain: "tooth", thin: 0.7 }, { kind: "fill", w: 0.6, a: 0.7, grain: "paper", thin: 0.7 }] },
  { id: "charcoal", name: "Charcoal", group: "sketch", size: 7, layers: [{ kind: "fill", a: 0.55, grain: "chalk", thin: 0.4 }, { kind: "fill", w: 0.75, a: 0.75, grain: "tooth", thin: 0.4 }] },
  { id: "pastel", name: "Pastel", group: "sketch", size: 8, layers: [{ kind: "fill", a: 0.4, thin: 0.2 }, { kind: "fill", a: 0.75, grain: "tooth", thin: 0.2 }, { kind: "fill", w: 0.7, a: 0.5, grain: "chalk", thin: 0.2 }] },
  { id: "crayon", name: "Crayon", group: "sketch", size: 5, layers: [{ kind: "fill", a: 0.3, grain: "paper", thin: 0.15 }, { kind: "fill", a: 0.9, grain: "tooth", thin: 0.15 }] },

  { id: "brush-pen", name: "Brush pen", group: "ink", size: 3, writes: true, layers: [{ kind: "fill", a: 1, thin: 0.85, taper: 4 }] },
  { id: "calligraphy", name: "Calligraphy", group: "ink", size: 3.5, writes: true, layers: [{ kind: "nib", angle: -Math.PI / 4, flat: 0.16, a: 1 }] },
  { id: "monoline", name: "Monoline", group: "ink", size: 1.6, writes: true, layers: [{ kind: "fill", a: 1 }] },
  { id: "rough-ink", name: "Dry ink", group: "ink", size: 4, writes: true, layers: [
    // Loose hairs roughen the edge, then the ink runs dry in specks.
    { kind: "bristles", n: 24, a: 1, gaps: 0.25 }, { kind: "fill", w: 0.86, a: 1, thin: 0.45 }, { kind: "fill", w: 1.1, a: 0.95, grain: "specks", lift: true },
  ] },
  { id: "dry-ink", name: "Dry ink", group: "ink", now: "rough-ink", size: 5, layers: [{ kind: "bristles", n: 16, a: 0.95, gaps: 0.35 }] },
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
  { id: "square", name: "Square brush", group: "paint", size: 9, layers: [{ kind: "nib", flat: 0.08, a: 0.8 }, { kind: "bristles", n: 22, a: 0.6 }] },
  { id: "gritty", name: "Gritty brush", group: "paint", size: 9, layers: [
    { kind: "bristles", n: 26, a: 0.75, gaps: 0.5 }, { kind: "fill", w: 0.9, a: 0.85, grain: "tooth", thin: 0.3 }, { kind: "fill", w: 0.6, a: 0.7, grain: "chalk", thin: 0.3 },
  ] },
  { id: "oil", name: "Oil paint", group: "paint", size: 9, layers: [{ kind: "fill", w: 0.94, a: 0.9, thin: 0.2 }, { kind: "bristles", n: 18, a: 0.75 }, { kind: "fill", w: 0.55, a: 0.14, grain: "chalk", color: "white" }] },

  { id: "clouds", name: "Clouds", group: "comic", size: 22, layers: [{ kind: "stamp", tip: "cloud", a: 0.6, spacing: 0.22, size: 0.8, scatter: 0.22, vary: 0.4 }] },
  { id: "leaves", name: "Leaves", group: "comic", size: 18, layers: [{ kind: "stamp", tip: "leaves", a: 0.95, spacing: 0.2, size: 0.8, scatter: 0.3, vary: 0.35 }] },
  { id: "grass", name: "Grass", group: "comic", size: 16, layers: [{ kind: "stamp", tip: "grass", a: 1, spacing: 0.3, size: 1.5, vary: 0.35, turn: "never" }] },
  { id: "hatching", name: "Hatching", group: "comic", size: 14, layers: [{ kind: "fill", a: 1, grain: "hatch" }] },
  { id: "lace", name: "Lace", group: "comic", size: 10, layers: [{ kind: "stamp", tip: "lace", a: 1, spacing: 0.875, turn: "follow" }] },
  { id: "dust", name: "Sparkle dust", group: "comic", size: 16, layers: [{ kind: "stamp", tip: "dust", a: 1, spacing: 0.5, size: 0.9, scatter: 0.45, vary: 0.5, turn: "never" }] },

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
  /** How far the line thins at its start and end, in widths, when drawn without pen pressure. */
  ends?: readonly [number, number];
  /** How much pen pressure changes the width, 0 to 1. Left out: 0.6. */
  thin?: number;
  /** How many widths one tile of the paper texture covers. Left out: 2.5. */
  grainSize?: number;
}

/** What a stroke keeps: one of Whitey's ids or a tip. Left out: the plain pen. */
export type StrokeBrush = string | TipBrush;

/** Stamps closer than this look the same and only cost time. */
export const MIN_SPACING = 0.05;
export const TIP_SIZE = 9;
/** Longest thinning end, in widths. 0.2.8 allows 16 and shortens longer ones. */
export const MAX_ENDS = 40;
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
  const thin = share(raw.thin, 0, 1);
  const grainSize = share(raw.grainSize, 0.2, 40);
  const ends = Array.isArray(raw.ends) ? [share(raw.ends[0], 0, MAX_ENDS) ?? 0, share(raw.ends[1], 0, MAX_ENDS) ?? 0] as const : undefined;
  return {
    tip: raw.tip,
    ...(isAssetName(raw.grain) ? { grain: raw.grain } : {}),
    spacing: share(raw.spacing, MIN_SPACING, 3) ?? 0.15,
    ...(raw.follow === true ? { follow: true as const } : {}),
    ...(scatter ? { scatter } : {}),
    ...(raw.spin === true ? { spin: true as const } : {}),
    ...(size ? { size } : {}),
    ...(ends && (ends[0] || ends[1]) ? { ends } : {}),
    ...(thin !== undefined ? { thin } : {}),
    ...(grainSize ? { grainSize } : {}),
  };
}

/** For the pens in her hand: an earlier recipe gives way to the one in the menu. Strokes on a board keep theirs. */
export const currentBrush = (b: StrokeBrush | undefined): StrokeBrush | undefined => builtinBrush(b)?.now ?? b;

export function sameBrush(a: StrokeBrush | undefined, b: StrokeBrush | undefined): boolean {
  if (typeof a !== "object" || typeof b !== "object") return a === b;
  return a.tip === b.tip && a.grain === b.grain && brushKey(a) === brushKey(b);
}

/** The key her size choice is kept under. Two brushes can share a tip, so their settings count too. */
export const brushKey = (b: StrokeBrush | undefined): string =>
  typeof b === "object" ? [b.tip, b.spacing, b.scatter ?? 0, b.follow ? 1 : 0, b.spin ? 1 : 0, b.size ?? 0, b.grain?.slice(0, 8) ?? "",
    // Only for brushes that have them, so the sizes she chose in 0.2.7 are still found.
    ...(b.ends || b.thin !== undefined || b.grainSize ? [b.ends?.join("-") ?? "", b.thin ?? "", b.grainSize ?? ""] : [])].join("~") : (b ?? "pen");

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
    else if (l.kind === "nib") reach = Math.max(reach, Math.hypot(1, l.angle === undefined ? 1 : l.flat) / 2 - 0.5);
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

/** Highlighter, watercolor and the like: what is under it shows through. */
const showsThrough = (it: Item): boolean => it.type === "stroke" && (!!it.highlight || !!builtinBrush(it.brush)?.multiply);

/**
 * The order to paint in where paint can't be multiplied: see-through paint goes under the writing
 * it covers, so thin lines and text stay as dark as they were. Anything else keeps its place.
 */
export function writingOnTop(items: readonly Item[]): readonly Item[] {
  if (!items.some(showsThrough)) return items;
  const out: Item[] = [];
  for (const it of items) {
    let at = out.length;
    if (it.type === "stroke" && showsThrough(it))
      while (at > 0) {
        const under = out[at - 1];
        const writing = under.type === "text" || (under.type === "stroke" && !showsThrough(under) && under.width <= it.width / 2 && (under.opacity ?? 1) === 1);
        if (!writing) break;
        at--;
      }
    out.splice(at, 0, it);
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
  /** Which upright strip of the tip this is, out of STRIPS. Left out: the whole tip. */
  strip?: number;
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
  o: { spacing: number; size?: number; scatter?: number; vary?: number; follow?: boolean; spin?: boolean; ends?: readonly [number, number]; thin?: number },
  /** False while the line is still being drawn: where it ends isn't known yet. */
  last = true,
): Stamp[] {
  const step = Math.max(MIN_SPACING, o.spacing) * width;
  const rand = rng(strokeSeed(points, width));
  const out: Stamp[] = [];
  const thin = o.thin ?? 0.6;
  const n = points.length / 3;
  let long = 0;
  for (let i = 1; i < n; i++) long += Math.hypot(points[i * 3] - points[i * 3 - 3], points[i * 3 + 1] - points[i * 3 - 2]);
  // A pen thins the ends by itself. On a short line both ends share what there is.
  let [start, end] = pressure || !o.ends ? [0, 0] : [o.ends[0] * width, o.ends[1] * width];
  if (start + end > long) [start, end] = [(start * long) / (start + end), (end * long) / (start + end)];
  // The start is already shared while drawing, so a short line doesn't jump to another thickness once it is done.
  if (!last) end = 0;
  const swell = (at: number) => {
    const k = Math.min(1, start ? at / start : 1, end ? (long - at) / end : 1);
    // Between a straight taper and one that eases in and out, as in Procreate's previews.
    const t = Math.max(0, k);
    return 0.06 + 0.94 * (t + t * t * (3 - 2 * t)) * 0.5;
  };
  const put = (x: number, y: number, p: number, dir: number, along: number) => {
    const force = pressure ? Math.max(0.05, Math.min(1, p)) : 1;
    // Always three numbers a stamp, so a longer line keeps the ones before it.
    const [a, b, c] = [rand(), rand(), rand()];
    const thick = start || end ? swell(along) : 1;
    const off = (o.scatter ?? 0) * width * thick * Math.sqrt(a);
    const turn = b * Math.PI * 2;
    out.push({
      x: x + Math.cos(turn) * off,
      y: y + Math.sin(turn) * off,
      size: width * (o.size ?? 1) * (1 - thin + thin * force) * thick * (1 + (o.vary ?? 0) * (c * 2 - 1)),
      angle: (o.follow ? dir : 0) + (o.spin ? c * Math.PI * 2 : 0),
      flow: 0.35 + 0.65 * force,
    });
  };
  let left = 0, passed = 0;
  for (let i = 1; i < n; i++) {
    const [ax, ay, ap, bx, by, bp] = points.slice(i * 3 - 3, i * 3 + 3);
    const len = Math.hypot(bx - ax, by - ay);
    if (!len) continue;
    const dir = Math.atan2(by - ay, bx - ax);
    let at = left;
    for (; at <= len; at += step) {
      const t = at / len;
      put(ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t, dir, passed + at);
    }
    passed += len;
    left = at - len;
  }
  if (!out.length) put(points[0], points[1], points[2], 0, start);
  return out;
}

/** How many strips a tip is cut into when it bends with the line. */
export const STRIPS = 32;

/** A tip that follows the line, cut into strips so that it bends with it. On a straight line the strips
 * make up whole tips, `spacing` widths apart. Pressure changes how tall they are, never how long. */
export function stripsAlong(points: readonly number[], width: number, pressure: boolean, o: { spacing: number; thin?: number }): Stamp[] {
  const n = points.length / 3;
  const upTo = [0];
  for (let i = 1; i < n; i++) upTo.push(upTo[i - 1] + Math.hypot(points[i * 3] - points[i * 3 - 3], points[i * 3 + 1] - points[i * 3 - 2]));
  const long = upTo[n - 1], thin = o.thin ?? 0.6;
  let i = 1;
  const at = (along: number) => {
    const s = Math.min(long, Math.max(0, along));
    while (i < n - 1 && upTo[i] < s) i++;
    while (i > 1 && upTo[i - 1] > s) i--;
    const a = (i - 1) * 3, b = Math.min(i, n - 1) * 3;
    const t = (s - upTo[i - 1]) / (upTo[Math.min(i, n - 1)] - upTo[i - 1] || 1);
    return [0, 1, 2].map((k) => points[a + k] + (points[b + k] - points[a + k]) * t);
  };
  // Looking a little either side, so a shaky hand or a corner doesn't tear the pattern.
  const near = Math.min(width * 0.25, long / 2);
  let dir = 0;
  const out: Stamp[] = [];
  for (let mid = 0; mid <= long; mid += o.spacing * width)
    for (let strip = 0; strip < STRIPS; strip++) {
      const s = mid + ((strip + 0.5) / STRIPS - 0.5) * width;
      // The first and last tip reach past the line, straight on.
      const on = Math.min(long, Math.max(0, s)), past = s - on;
      const mids = Math.min(long - near, Math.max(near, on));
      const [ax, ay] = at(mids - near), [bx, by] = at(mids + near), [x, y, p] = at(on);
      if (Math.hypot(bx - ax, by - ay) > width * 1e-3) dir = Math.atan2(by - ay, bx - ax);
      const force = pressure ? Math.max(0.05, Math.min(1, p)) : 1;
      out.push({ x: x + Math.cos(dir) * past, y: y + Math.sin(dir) * past, size: width * (1 - thin + thin * force), angle: dir, flow: 1, strip });
    }
  return out;
}

/** Which way a stroke runs at each point, looking `reach` either side so a shaky hand doesn't spin the brush. */
function headings(points: readonly number[], reach: number): number[] {
  const n = points.length / 3;
  const far = (i: number, step: 1 | -1) => {
    let j = i;
    while (points[(j + step) * 3] !== undefined && Math.hypot(points[j * 3] - points[i * 3], points[j * 3 + 1] - points[i * 3 + 1]) < reach) j += step;
    return j * 3;
  };
  return Array.from({ length: n }, (_, i) => {
    const a = far(i, -1), b = far(i, 1);
    return Math.atan2(points[b + 1] - points[a + 1], points[b] - points[a]);
  });
}

/** The area a flat nib covers, held at one angle or, without one, square to the stroke: one piece per
 * step, all wound the same way. */
export function nibPieces(points: readonly number[], width: number, pressure: boolean, angle: number | undefined, flat: number): number[][] {
  const out: number[][] = [];
  const turns = angle === undefined ? headings(points, width * 0.25) : null;
  // A tap with a brush that turns leaves a square.
  if (turns && points.length === 3) flat = 1;
  const half = (p: number) => (width / 2) * (pressure ? 0.45 + 0.55 * Math.min(1, p) : 1);
  const thick = (width * flat) / 2;
  // The nib is a thin box: sweep each of its two diagonals' ends as a hexagon hull.
  const corners = (i: number) => {
    const [x, y, p] = points.slice(i * 3, i * 3 + 3);
    const held = turns ? turns[i] + Math.PI / 2 : angle!;
    const ux = Math.cos(held), uy = Math.sin(held);
    const h = half(p);
    return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([s, t]) => [x + ux * h * s - uy * thick * t, y + uy * h * s + ux * thick * t]);
  };
  const n = points.length / 3;
  for (let i = 0; i < Math.max(1, n - 1); i++) {
    const a = corners(i);
    const j = Math.min(n - 1, i + 1);
    out.push(hull([...a, ...corners(j)]).flat());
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
