// Draws strokes made with a brush (src/model/brushes.ts), the same way on screen, in
// thumbnails and in exports. Textures are made here from noise; only her own brushes use pictures.

import { getStroke } from "perfect-freehand";
import { builtinBrush, nibPieces, rng, stampsAlong, STRIPS, stripsAlong, strokeSeed, type Grain, type Layer, type Stamp } from "../model/brushes";
import { itemBBox } from "../model/geometry";
import { writingOnTop } from "../model/paint-order";
import type { BBox, Item, StrokeItem } from "../model/types";
import { outlineToPath, toInput } from "./renderer";

type Picture = HTMLCanvasElement | ImageBitmap;
let tipPicture: (name: string) => ImageBitmap | null = () => null;
let redraw = () => {};
let lost = () => {};
/** Where tip pictures come from, how to draw the board again, and what to do when the graphics chip lost its pictures. */
export function setBrushTips(pictures: typeof tipPicture, again: () => void, onLost: () => void): void {
  tipPicture = pictures;
  redraw = again;
  lost = onLost;
}

/** Every picture made here is blank after the graphics process restarts. The next drawing makes them again. */
export function forgetBrushPictures(): void {
  grains.clear();
  grainInk.clear();
  tips.clear();
  tipInk.clear();
  growing.clear();
  scratch = null;
  for (const key of [...kept.keys()]) drop(key);
}

function surface(w: number, h = w) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  // The board's own canvas may be in ordinary memory while these were on the graphics chip.
  canvas.addEventListener("contextrestored", () => lost());
  return { canvas, ctx: canvas.getContext("2d")! };
}

const ANDROID = /Android/.test(navigator.userAgent);
/**
 * How paint that lets the lines under it show through meets the board. Not multiplied on Android: on a
 * Xiaomi (Mali-G52) that punched blocks into the board in 55 of 60 pictures of a zoom, and none without it.
 * "darken" did the same. Writing under it is painted after it instead (`paintOrder`).
 */
export const MULTIPLY: GlobalCompositeOperation = ANDROID ? "source-over" : "multiply";
export const paintOrder = (items: readonly Item[]): readonly Item[] => (ANDROID ? writingOnTop(items) : items);

/** A few recent values, oldest out first. */
class Recent<V> {
  private map = new Map<string, V>();
  constructor(private readonly max: number) {}
  clear(): void {
    this.map.clear();
  }
  get(key: string, make: () => V | null): V | null {
    const had = this.map.get(key);
    const v = had ?? make();
    if (v === null) return null;
    this.map.delete(key);
    this.map.set(key, v);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value!);
    return v;
  }
}

/** The shape of `src` in one color. */
function tinted(src: Picture, color: string, w: number, h: number) {
  const { canvas, ctx } = surface(w, h);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, w, h);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  return canvas;
}

// ----- textures ---------------------------------------------------------------

const TILE = 256;
/** How many stroke widths one tile covers. */
const TILE_WIDTHS: Record<Grain, number> = { paper: 32, tooth: 12, chalk: 8, blotch: 3, dots: 1.1, lead: 20, specks: 9, hatch: 0.8 };

/** Smooth noise that repeats every TILE pixels. */
function noise(cells: number, rand: () => number): (x: number, y: number) => number {
  const grid = Float32Array.from({ length: cells * cells }, rand);
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const gx = (x / TILE) * cells, gy = (y / TILE) * cells;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const at = (i: number, j: number) => grid[(j % cells) * cells + (i % cells)];
    const fx = ease(gx - x0), fy = ease(gy - y0);
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const low = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return top + (low - top) * fy;
  };
}

const grains = new Map<Grain, HTMLCanvasElement>();
function grainTile(kind: Grain): HTMLCanvasElement {
  const had = grains.get(kind);
  if (had) return had;
  const { canvas, ctx } = surface(TILE);
  if (kind === "dots") {
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        ctx.beginPath();
        ctx.arc(x * 32 + (y % 2 ? 16 : 0), y * 32 + 16, 10, 0, 7);
        ctx.arc(x * 32 + (y % 2 ? 16 : 0) + TILE, y * 32 + 16, 10, 0, 7);
        ctx.fill();
      }
  } else if (kind === "hatch") {
    // Slanted lines that meet themselves at the tile's edges.
    ctx.lineWidth = 11;
    for (let i = -9; i <= 9; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 32 - 8, TILE + 8);
      ctx.lineTo(i * 32 + TILE + 8, -8);
      ctx.stroke();
    }
  } else {
    const rand = rng(kind.length * 977 + kind.charCodeAt(0));
    const [fine, mid, wide] = [noise(128, rand), noise(48, rand), noise(6, rand)];
    const image = ctx.createImageData(TILE, TILE);
    const step = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (v - from) / (to - from)));
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const f = fine(x, y), m = mid(x, y), w = wide(x, y);
        const a =
          kind === "paper" ? 0.35 + 0.65 * step(f * 0.7 + m * 0.3, 0.28, 0.6)
          : kind === "tooth" ? step(f * 0.6 + m * 0.4, 0.34, 0.58)
          : kind === "chalk" ? step(f * 0.35 + m * 0.5 + w * 0.15, 0.42, 0.56)
          : kind === "lead" ? 0.15 + 0.85 * step(f * 0.8 + m * 0.2, 0.3, 0.62)
          : kind === "specks" ? step(f * 0.25 + m * 0.45 + w * 0.3, 0.66, 0.72)
          : 0.25 + 0.75 * step(w * 0.75 + m * 0.25, 0.2, 0.8);
        image.data[(y * TILE + x) * 4 + 3] = a * 255;
      }
    ctx.putImageData(image, 0, 0);
  }
  grains.set(kind, canvas);
  return canvas;
}

const grainInk = new Recent<HTMLCanvasElement>(48);

/** How large a texture must be when one tile of it covers `px` pixels. Drawn much smaller than it is, it
 * loses whole dots and lines and flickers while zooming. Fine paper may lose a little: that keeps it crisp. */
function tileSide(px: number, full: number, regular: boolean): number {
  return Math.min(full, 2 ** Math.ceil(Math.log2(Math.max(4, px * (regular ? 1 : 4)))));
}

/** A texture that sticks to the stroke: it starts at the first point and grows with the width. */
function pattern(ctx: CanvasRenderingContext2D, s: StrokeItem, tile: HTMLCanvasElement, widths: number): CanvasPattern {
  const p = ctx.createPattern(tile, "repeat")!;
  const k = (s.width * widths) / tile.width;
  const shift = (strokeSeed(s.points, s.width) & 255) / 256;
  p.setTransform(new DOMMatrix([k, 0, 0, k, s.points[0] - shift * s.width * widths, s.points[1] - shift * s.width * widths]));
  return p;
}

// ----- tips -------------------------------------------------------------------

type Tip = Extract<Layer, { kind: "stamp" }>["tip"];
const tips = new Map<Tip, HTMLCanvasElement>();
function drawnTip(kind: Tip): HTMLCanvasElement {
  const had = tips.get(kind);
  if (had) return had;
  const { canvas, ctx } = surface(TILE);
  const mid = TILE / 2;
  const rand = rng(kind.length * 31 + 5);
  if (kind === "soft") {
    const g = ctx.createRadialGradient(mid, mid, 0, mid, mid, mid);
    for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgba(0,0,0,${(Math.cos((i / 10) * Math.PI) + 1) / 2})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, TILE, TILE);
  } else if (kind === "star") {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? mid * 0.42 : mid * 0.96, a = (i * Math.PI) / 5;
      ctx.lineTo(mid + Math.sin(a) * r, mid - Math.cos(a) * r);
    }
    ctx.fill();
  } else if (kind === "cloud") {
    // Small puffs around a full middle, each soft at its rim.
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, far = i ? mid * 0.52 * Math.sqrt(0.35 + 0.65 * rand()) : 0, r = mid * (i ? 0.26 + rand() * 0.2 : 0.55);
      const x = mid + Math.cos(a) * far, y = mid + Math.sin(a) * far;
      const g = ctx.createRadialGradient(x, y, r * 0.45, x, y, r);
      g.addColorStop(0, "rgba(0,0,0,0.85)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  } else if (kind === "leaves") {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, far = i ? mid * (0.25 + 0.42 * rand()) : 0, long = mid * (0.3 + 0.16 * rand());
      ctx.save();
      ctx.translate(mid + Math.cos(a) * far, mid + Math.sin(a) * far);
      ctx.rotate(rand() * 7);
      ctx.globalAlpha = 0.55 + 0.45 * rand();
      ctx.beginPath();
      ctx.moveTo(-long, 0);
      ctx.quadraticCurveTo(-long * 0.1, -long * 0.62, long, 0);
      ctx.quadraticCurveTo(-long * 0.1, long * 0.62, -long, 0);
      ctx.fill();
      ctx.restore();
    }
  } else if (kind === "grass") {
    // Blades stand on the line she draws, which is the middle of the tip.
    for (let i = 0; i < 9; i++) {
      const x = TILE * (0.3 + 0.05 * i), tall = mid * (0.45 + 0.5 * rand()), lean = (rand() - 0.5) * TILE * 0.28, w = 3 + rand() * 3, foot = mid + rand() * mid * 0.16;
      ctx.globalAlpha = 0.65 + 0.35 * rand();
      ctx.beginPath();
      ctx.moveTo(x, foot);
      ctx.quadraticCurveTo(x - w * 1.6, mid - tall * 0.5, x + lean, mid - tall);
      ctx.quadraticCurveTo(x + w * 1.6, mid - tall * 0.4, x, foot);
      ctx.fill();
    }
  } else if (kind === "lace") {
    // A band along the top, then a scallop with holes. Stamps share an eighth, one step of the lattice,
    // so the band stays whole on a bend.
    ctx.fillRect(0, TILE * 0.14, TILE, TILE * 0.07);
    ctx.fillRect(0, TILE * 0.3, TILE, TILE * 0.05);
    ctx.lineWidth = TILE * 0.045;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo((i * TILE) / 8, TILE * 0.2);
      ctx.lineTo(((i + 1) * TILE) / 8, TILE * 0.31);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(mid, TILE * 0.34, mid * 0.875, 0, Math.PI);
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 7; i++) {
      const a = (Math.PI * (i + 0.5)) / 7;
      ctx.beginPath();
      ctx.arc(mid + Math.cos(a) * mid * 0.69, TILE * 0.35 + Math.sin(a) * mid * 0.69, TILE * 0.041, 0, 7);
      ctx.fill();
    }
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (0.1 + 0.2 * i);
      ctx.beginPath();
      ctx.ellipse(mid + Math.cos(a) * mid * 0.35, TILE * 0.36 + Math.sin(a) * mid * 0.35, TILE * 0.077, TILE * 0.036, a, 0, 7);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  } else if (kind === "dust") {
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4, far = mid * 0.8 * Math.sqrt(i / 16), x = mid + Math.cos(a) * far, y = mid + Math.sin(a) * far;
      const r = i % 4 === 1 ? 20 + rand() * 22 : 2 + rand() * 4;
      ctx.beginPath();
      if (i % 4 === 1)
        for (let k = 0; k < 4; k++) {
          const t = (k * Math.PI) / 2;
          if (!k) ctx.moveTo(x, y - r);
          ctx.quadraticCurveTo(x, y, x + Math.sin(t + Math.PI / 2) * r, y - Math.cos(t + Math.PI / 2) * r);
        }
      else ctx.arc(x, y, r, 0, 7);
      ctx.fill();
    }
  } else {
    const dots = kind === "speckle" ? 420 : 26;
    for (let i = 0; i < dots; i++) {
      const far = kind === "speckle" ? Math.abs(rand() + rand() - 1) : i ? Math.sqrt(rand()) * 0.85 : 0;
      const r = kind === "speckle" ? 0.8 + rand() * 1.8 : i ? 2 + rand() ** 3 * 22 : 34;
      const a = rand() * 7;
      ctx.beginPath();
      ctx.arc(mid + Math.cos(a) * far * (mid - r), mid + Math.sin(a) * far * (mid - r), r, 0, 7);
      ctx.fill();
    }
  }
  tips.set(kind, canvas);
  return canvas;
}

const tipInk = new Recent<HTMLCanvasElement>(64);

/** The tip in the stroke's color, at about the size it is needed. */
function inkedTip(key: string, src: Picture, color: string, px: number): HTMLCanvasElement {
  const side = Math.min(512, 2 ** Math.ceil(Math.log2(Math.max(8, px))));
  const k = side / Math.max(src.width, src.height);
  return tipInk.get(`${key}|${color}|${side}`, () => tinted(src, color, Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k))))!;
}

/** `long` is how much of the line a tip cut into strips covers, whatever the pressure. */
function drawStamps(ctx: CanvasRenderingContext2D, stamps: readonly Stamp[], tip: HTMLCanvasElement, alpha: number, long: number) {
  // Skip what is off the canvas: a long line seen up close is mostly elsewhere.
  const m = ctx.getTransform();
  const before = ctx.globalAlpha;
  const longest = Math.max(tip.width, tip.height);
  const { width, height } = ctx.canvas;
  const k = Math.hypot(m.a, m.b);
  for (const st of stamps) {
    const x = m.a * st.x + m.c * st.y + m.e, y = m.b * st.x + m.d * st.y + m.f, r = st.size * k;
    if (x < -r || y < -r || x > width + r || y > height + r) continue;
    ctx.globalAlpha = before * alpha * st.flow;
    if (st.strip !== undefined) {
      // Each strip shows half of its neighbors too, which closes the outside of a bend.
      const one = tip.width / STRIPS, from = Math.max(0, (st.strip - 0.5) * one), to = Math.min(tip.width, (st.strip + 1.5) * one);
      const wide = long / tip.width;
      ctx.translate(st.x, st.y);
      ctx.rotate(st.angle);
      ctx.drawImage(tip, from, 0, to - from, tip.height, (from - (st.strip + 0.5) * one) * wide, -st.size / 2, (to - from) * wide, st.size);
      ctx.setTransform(m);
      continue;
    }
    const w = (st.size * tip.width) / longest, h = (st.size * tip.height) / longest;
    if (st.angle) {
      ctx.translate(st.x, st.y);
      ctx.rotate(st.angle);
      ctx.drawImage(tip, -w / 2, -h / 2, w, h);
      ctx.setTransform(m);
    } else ctx.drawImage(tip, st.x - w / 2, st.y - h / 2, w, h);
  }
  ctx.globalAlpha = before;
}

// While a line is being drawn, the stamps that no longer change stay on a surface of their own,
// so a big soft brush doesn't repaint thousands of them for every move of the pen.
interface Growing { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; seen: readonly Stamp[]; drawn: number }
const growing = new Map<string, Growing>();
/** Mirrored drawing has several lines at once. */
const MAX_GROWING = (ANDROID ? 48 : 128) * 1024 * 1024;
let tidyGrowing = 0;

function drawGrowing(ctx: CanvasRenderingContext2D, s: StrokeItem, stamps: readonly Stamp[], tip: HTMLCanvasElement, alpha: number) {
  const { width, height } = ctx.canvas;
  const m = ctx.getTransform();
  const key = [s.points[0], s.points[1], s.width, s.color, JSON.stringify(s.brush), width, height, m.a, m.b, m.c, m.d, m.e, m.f].join();
  let g = growing.get(key);
  let same = 0;
  if (g) {
    const { seen } = g, most = Math.min(seen.length, stamps.length);
    while (same < most && seen[same].x === stamps[same].x && seen[same].y === stamps[same].y && seen[same].size === stamps[same].size && seen[same].angle === stamps[same].angle) same++;
  } else {
    if (stamps.length < 200 || (growing.size + 1) * width * height * 4 > MAX_GROWING) return drawStamps(ctx, stamps, tip, alpha, s.width);
    g = { ...surface(width, height), seen: [], drawn: 0 };
    growing.set(key, g);
  }
  clearTimeout(tidyGrowing);
  tidyGrowing = window.setTimeout(() => {
    for (const { canvas } of growing.values()) canvas.width = canvas.height = 0;
    growing.clear();
  }, 1000);
  if (same < g.drawn) {
    // The line changed earlier on, as when it snaps to a neat shape.
    g.ctx.setTransform(1, 0, 0, 1, 0, 0);
    g.ctx.clearRect(0, 0, width, height);
    g.drawn = 0;
  }
  g.ctx.setTransform(m);
  drawStamps(g.ctx, stamps.slice(g.drawn, same), tip, alpha, s.width);
  g.drawn = same;
  g.seen = stamps;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(g.canvas, 0, 0);
  ctx.setTransform(m);
  drawStamps(ctx, stamps.slice(same), tip, alpha, s.width);
}

// ----- vector passes ------------------------------------------------------------

interface Pass {
  path: Path2D;
  alpha: number;
  /** Stroke the path this wide instead of filling it. */
  line?: number;
  dash?: number[];
  grain?: Grain;
  tile?: number;
  white?: boolean;
  lift?: true;
}

function outline(s: StrokeItem, l: Extract<Layer, { kind: "fill" }>, last: boolean): Path2D {
  const size = s.width * (l.w ?? 1);
  const thin = l.thin ?? 0;
  if (s.points.length === 3) {
    const path = new Path2D();
    path.arc(s.points[0], s.points[1], (size / 2) * (s.pressure ? Math.max(0.35, s.points[2]) : 1), 0, Math.PI * 2);
    return path;
  }
  // Without a pen, brushes that swell and taper take it from the speed of the hand.
  const guess = !s.pressure && thin >= 0.6;
  const taper = l.taper ? { taper: l.taper * s.width, cap: true } : undefined;
  return outlineToPath(getStroke(toInput(s.points), {
    size, thinning: s.pressure || guess ? thin : 0, smoothing: 0.5, streamline: 0.35, simulatePressure: guess, last,
    ...(taper ? { start: taper, end: taper } : {}),
  }));
}

function bristles(s: StrokeItem, l: Extract<Layer, { kind: "bristles" }>): Pass[] {
  const p = s.points;
  const n = p.length / 3;
  // A tap with the square brush is a plain square: there is no direction for hairs to run in.
  if (n === 1 && s.brush === "square") return [];
  const rand = rng(strokeSeed(p, s.width));
  const out: Pass[] = [];
  const normals: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2) * 3, b = Math.min(n - 1, i + 2) * 3;
    const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], len = Math.hypot(dx, dy) || 1;
    normals.push([-dy / len, dx / len]);
  }
  for (let j = 0; j < l.n; j++) {
    const off = ((j + 0.5) / l.n - 0.5) * s.width * 0.94;
    const [thick, dark, long, start] = [rand(), rand(), rand(), rand()];
    const path = new Path2D();
    for (let i = 0; i < n; i++) {
      const o = off * (s.pressure ? 0.45 + 0.55 * Math.min(1, p[i * 3 + 2]) : 1);
      path.lineTo(p[i * 3] + normals[i][0] * o, p[i * 3 + 1] + normals[i][1] * o);
    }
    if (n === 1) path.lineTo(p[0] + 0.01, p[1] + off);
    const dash = l.gaps ? [s.width * (1 + long * 7), s.width * l.gaps * (0.4 + start * 3)] : undefined;
    out.push({ path, alpha: l.a * (0.35 + 0.65 * dark), line: (s.width / l.n) * (0.5 + thick * 1.1), dash });
  }
  return out;
}

function passesOf(s: StrokeItem, l: Exclude<Layer, { kind: "stamp" }>, last: boolean): Pass[] {
  switch (l.kind) {
    case "fill": return [{ path: outline(s, l, last), alpha: l.a, grain: l.grain, tile: l.tile, white: l.color === "white", lift: l.lift }];
    case "nib": {
      const path = new Path2D();
      for (const piece of nibPieces(s.points, s.width, s.pressure, l.angle, l.flat)) {
        path.moveTo(piece[0], piece[1]);
        for (let i = 2; i < piece.length; i += 2) path.lineTo(piece[i], piece[i + 1]);
        path.closePath();
      }
      return [{ path, alpha: l.a }];
    }
    case "bristles": return bristles(s, l);
  }
}

type Part = Pass[] | { stamps: Stamp[]; tip: Tip; alpha: number };
const partCache = new WeakMap<StrokeItem, Part[]>();
const stampCache = new WeakMap<StrokeItem, Stamp[]>();

function partsOf(s: StrokeItem, layers: readonly Layer[], last: boolean): Part[] {
  const had = last ? partCache.get(s) : undefined;
  if (had) return had;
  const parts = layers.map((l): Part => l.kind === "stamp"
    ? { stamps: l.turn === "follow" ? stripsAlong(s.points, s.width, s.pressure, l) : stampsAlong(s.points, s.width, s.pressure, { ...l, spin: l.tip !== "soft" && !l.turn }), tip: l.tip, alpha: l.a }
    : passesOf(s, l, last));
  if (last) partCache.set(s, parts);
  return parts;
}

/** Every pass, at full opacity. False while her tip picture is still loading. */
function paint(ctx: CanvasRenderingContext2D, s: StrokeItem, last: boolean): boolean {
  const px = s.width * Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
  if (typeof s.brush === "object") {
    // Its size is already in the stroke's width.
    const { tip, grain, grainSize, size: _size, ...how } = s.brush;
    const picture = tipPicture(tip);
    const texture = grain ? tipPicture(grain) : null;
    if (!picture) {
      // Show where the line is until the tip arrives, or if its file is gone.
      ctx.save();
      ctx.globalAlpha *= 0.35;
      ctx.fillStyle = s.color;
      ctx.fill(outline(s, { kind: "fill", w: 0.4, a: 1 }, last));
      ctx.restore();
      return false;
    }
    let stamps = last ? stampCache.get(s) : undefined;
    if (!stamps) {
      stamps = stampsAlong(s.points, s.width, s.pressure, how, last);
      if (last) stampCache.set(s, stamps);
    }
    const ink = inkedTip(tip, picture, s.color, px);
    if (last) drawStamps(ctx, stamps, ink, 1, s.width);
    else drawGrowing(ctx, s, stamps, ink, 1);
    if (texture) {
      const side = tileSide(px * (grainSize ?? 2.5), Math.min(512, texture.width), false);
      const tile = grainInk.get(`${grain}|${side}`, () => tinted(texture, "#000", side, Math.max(1, Math.round((side * texture.height) / texture.width))))!;
      const b = itemBBox(s);
      ctx.save();
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = pattern(ctx, s, tile, grainSize ?? 2.5);
      ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      ctx.restore();
    }
    return !grain || !!texture;
  }
  const base = ctx.globalAlpha;
  for (const part of partsOf(s, builtinBrush(s.brush)!.layers, last)) {
    if ("stamps" in part) {
      const ink = inkedTip(part.tip, drawnTip(part.tip), s.color, px);
      if (last) drawStamps(ctx, part.stamps, ink, part.alpha, s.width);
      else drawGrowing(ctx, s, part.stamps, ink, part.alpha);
      continue;
    }
    for (const { path, alpha, line, dash, grain, tile, white, lift } of part) {
      const color = white ? "#ffffff" : s.color;
      ctx.globalAlpha = lift ? alpha : base * alpha;
      if (lift) ctx.globalCompositeOperation = "destination-out";
      const widths = grain ? tile ?? TILE_WIDTHS[grain] : 0;
      const side = grain ? tileSide(px * widths, TILE, grain === "hatch" || grain === "dots") : 0;
      const ink = grain
        ? pattern(ctx, s, grainInk.get(`${grain}|${color}|${side}`, () => tinted(grainTile(grain), color, side, side))!, widths)
        : color;
      if (line) {
        ctx.strokeStyle = ink;
        ctx.lineWidth = line;
        ctx.lineCap = ctx.lineJoin = "round";
        ctx.setLineDash(dash ?? []);
        ctx.stroke(path);
      } else {
        ctx.fillStyle = ink;
        ctx.fill(path);
      }
      if (lift) ctx.globalCompositeOperation = "source-over";
    }
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = base;
  return true;
}

// ----- finished strokes that need their own surface are kept as pictures -----------------

interface Kept { canvas: HTMLCanvasElement | ImageBitmap; scale: number; used: number; by: HTMLCanvasElement }
const kept = new Map<string, Kept>();
const keys = new WeakMap<StrokeItem, string>();

/** The same for strokes that look the same, wherever they are: moving one reuses its picture. */
function lookOf(s: StrokeItem): string {
  let key = keys.get(s);
  if (key) return key;
  const p = s.points;
  let [a, b] = [0x811c9dc5, 5381];
  for (let i = 0; i < p.length; i++) {
    const n = Math.round(i % 3 === 2 ? p[i] * 255 : ((p[i] - p[i % 3]) / s.width) * 100);
    a = Math.imul(a ^ n, 16777619);
    b = Math.imul(b, 33) + n;
  }
  key = `${a >>> 0}.${b >>> 0}.${p.length}|${s.width}|${s.color}|${s.pressure}|${JSON.stringify(s.brush)}`;
  keys.set(s, key);
  return key;
}

let keptBytes = 0;
const MAX_KEPT = (ANDROID ? 64 : 128) * 1024 * 1024;
const MAX_SIDE = 4096;
/** Shrunk more than this, a picture looks jagged. */
const MOST = 1.6;

/** Time one frame may spend sharpening strokes that already have a picture. */
const SHARPEN_MS = 12;
/** The same while she is still zooming in, for pictures stretched more than STRETCH times. */
const ZOOMING_MS = 4;
const STRETCH = 1.4;
/** The same while she zooms out, for pictures this many times too big. */
const TOO_BIG = 2;
/** Time one frame may spend on strokes that have none yet, before the rest wait as a simple line. */
const FIRST_MS = 60;
/** A canvas off the screen with no more pixels than this is a preview, not an export. */
const PREVIEW = 200_000;
/** Zooming counts as finished after this long. */
const SETTLE_MS = 140;
let spent = 0;
let counting = false;
function spend(ms: number) {
  spent += ms;
  if (counting) return;
  counting = true;
  requestAnimationFrame(() => {
    counting = false;
    spent = 0;
  });
}
let waiting = false;
function drawAgain(after: number) {
  if (waiting) return;
  waiting = true;
  setTimeout(() => requestAnimationFrame(() => {
    waiting = false;
    redraw();
  }), after);
}

const zooms = new WeakMap<HTMLCanvasElement, { scale: number; at: number }>();
/** False while she is zooming on this canvas. */
function settled(canvas: HTMLCanvasElement, scale: number, now: number): boolean {
  const z = zooms.get(canvas);
  if (z && Math.abs(z.scale - scale) < scale * 1e-4) return now - z.at > SETTLE_MS;
  zooms.set(canvas, { scale, at: z ? now : -Infinity });
  return !z;
}

const bytesOf = (k: Kept) => k.canvas.width * k.canvas.height * 4;
function drop(key: string) {
  const k = kept.get(key);
  if (!k) return;
  keptBytes -= bytesOf(k);
  if (k.canvas instanceof HTMLCanvasElement) k.canvas.width = k.canvas.height = 0;
  else k.canvas.close();
  kept.delete(key);
}

/**
 * A finished bitmap draws faster than a canvas, which may keep its drawing steps and repeat them.
 * Not on Android: 300 bitmaps ran at 5 frames per second on a Xiaomi, and 300 canvases at 60.
 * Canvases on its graphics chip are slow too once they are bigger (40 of 190 by 125 pixels: 32,
 * against 60 in ordinary memory), and slower still when shrunk smoothly (40 brush lines: 29 against 46).
 */
function offSurface(w: number, h: number): { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D } {
  if (ANDROID) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    return { canvas, ctx: canvas.getContext("2d", { willReadFrequently: true })! };
  }
  const canvas = typeof OffscreenCanvas === "undefined" ? null : new OffscreenCanvas(w, h);
  const ctx = canvas?.getContext("2d");
  return canvas && ctx ? { canvas, ctx: ctx as unknown as CanvasRenderingContext2D } : surface(w, h);
}

/**
 * A picture of `b` for `scale`, null to paint it directly, or "wait" when this frame has done enough.
 * `key` is the same for everything that looks the same. A picture more than MOST times too big is made again.
 */
function keptPicture(key: string, b: BBox, scale: number, canvas: HTMLCanvasElement, draw: (ctx: CanvasRenderingContext2D) => boolean, { first = FIRST_MS, shrink = ANDROID } = {}): Kept | null | "wait" {
  const now = performance.now();
  const had = kept.get(key);
  const onScreen = canvas.isConnected;
  const use = (k: Kept) => {
    k.used = now;
    kept.delete(key);
    kept.set(key, k);
    return k;
  };
  const still = !onScreen || settled(canvas, scale, now);
  // Zooming out reuses the bigger one. Only the canvas that made it asks for a smaller one, or
  // the board and its mini-map would take turns.
  if (had && had.scale >= scale * 0.999) {
    const fits = had.scale <= scale * MOST || had.by !== canvas;
    if (!fits && !still) drawAgain(SETTLE_MS + 10);
    // Android can't shrink a brush line smoothly, so there a few are made again on the way.
    if (fits || (!still && !(shrink && had.scale > scale * TOO_BIG && spent <= ZOOMING_MS))) return use(had);
  }
  // A small preview paints its lines straight onto itself. A picture for each line of a full board, all at
  // once and with no frame between them, made the graphics process restart on a PC as the board opened.
  if (!onScreen && canvas.width * canvas.height <= PREVIEW) return null;
  // While she zooms, a softer picture now beats a sharp one after a pause. Exports always get sharp ones.
  // Stretched or shrunk too far it is blurry or jagged enough to notice, so a few are made again on the way.
  const worn = !!had && (had.scale * STRETCH < scale || had.scale > scale);
  if (onScreen && (had ? (still ? spent > SHARPEN_MS : !worn || spent > ZOOMING_MS) : spent > first)) {
    drawAgain(still ? 0 : SETTLE_MS + 10);
    return had ? use(had) : "wait";
  }
  const size = (k: number): [number, number] => [Math.ceil((b.maxX - b.minX) * k), Math.ceil((b.maxY - b.minY) * k)];
  const bytes = (k: number) => size(k)[0] * size(k)[1] * 4;
  // A little to spare, so that a small zoom doesn't need a new one.
  let k = Math.min(scale * 1.2, MAX_SIDE / Math.max(b.maxX - b.minX, b.maxY - b.minY));
  if (!(k >= scale) || bytes(k) > MAX_KEPT / 3) return null;
  const mine = had ? bytesOf(had) : 0;
  for (const [old, o] of kept) {
    if (keptBytes - mine + bytes(k) <= MAX_KEPT) break;
    // Everything left is on screen now. Making room would only redo that work every frame.
    if (now - o.used < 250) break;
    if (old !== key) drop(old);
  }
  if (keptBytes - mine + bytes(k) > MAX_KEPT) {
    if (!onScreen) return null;
    // A very full screen: half as sharp is better than a board that stutters.
    if (had && had.scale >= scale * 0.45) return use(had);
    k = scale / 2;
    if (keptBytes - mine + bytes(k) > MAX_KEPT * 1.5) return null;
  }
  const [w, h] = size(k);
  if (!(w > 0 && h > 0)) return null;
  const made = offSurface(w, h);
  made.ctx.setTransform(k, 0, 0, k, -b.minX * k, -b.minY * k);
  if (!draw(made.ctx)) return null;
  drop(key);
  const next: Kept = { canvas: made.canvas instanceof HTMLCanvasElement ? made.canvas : made.canvas.transferToImageBitmap(), scale: k, used: now, by: canvas };
  kept.set(key, next);
  keptBytes += w * h * 4;
  if (onScreen) spend(performance.now() - now);
  return next;
}

const asked = new Set<string>();

/**
 * Something detailed on the board that rarely changes, drawn from a kept picture. It is painted
 * directly in exports, the first time, and whenever a picture has to wait.
 */
export function drawKept(ctx: CanvasRenderingContext2D, key: string, b: BBox, draw: (ctx: CanvasRenderingContext2D) => void): void {
  // Something she is still resizing looks new every frame. Only what stays the same gets a picture.
  // Clean lines look fine shrunk for a moment. Making 300 shapes again on the way slowed a zoom on a Xiaomi.
  const again = asked.has(key);
  if (!again) {
    if (asked.size >= 5000) asked.clear();
    asked.add(key);
  }
  const m = ctx.getTransform();
  const picture = again && ctx.canvas.isConnected
    ? keptPicture(key, b, Math.hypot(m.a, m.b), ctx.canvas, (to) => { draw(to); return true; }, { first: SHARPEN_MS, shrink: false })
    : null;
  if (picture && picture !== "wait")
    ctx.drawImage(picture.canvas, b.minX, b.minY, picture.canvas.width / picture.scale, picture.canvas.height / picture.scale);
  else draw(ctx);
}

let scratch: ReturnType<typeof surface> | null = null;

export function drawBrush(ctx: CanvasRenderingContext2D, s: StrokeItem, last = true): void {
  const built = builtinBrush(s.brush);
  if (!built && typeof s.brush !== "object") return;
  // Stamps are many small drawings, and lifting paint must not lift the board under it.
  const lifts = !!built?.layers.some((l) => l.kind === "fill" && l.lift);
  // Anything drawn in many passes is quicker as a picture.
  const slow = !built || built.layers.length > 1 || built.layers[0].kind === "stamp" || built.layers[0].kind === "bristles";
  const m = ctx.getTransform();
  ctx.save();
  ctx.globalAlpha *= s.opacity ?? 1;
  if (built?.multiply) ctx.globalCompositeOperation = MULTIPLY;
  const picture = last && slow ? keptPicture(lookOf(s), itemBBox(s), Math.hypot(m.a, m.b), ctx.canvas, (to) => paint(to, s, true)) : null;
  if (picture === "wait") {
    // For a moment, while a board full of paint opens.
    ctx.globalAlpha *= 0.4;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width * 0.6;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.beginPath();
    for (let i = 0; i < s.points.length; i += 3) ctx.lineTo(s.points[i], s.points[i + 1]);
    ctx.stroke();
  } else if (picture) {
    const b = itemBBox(s);
    // Much too big for a moment, while she zooms out: without this its edges look jagged.
    // Not on Android: on a Xiaomi (Mali-G52) that left small blocks in the paint now and then.
    if (!ANDROID && picture.scale > Math.hypot(m.a, m.b) * MOST) ctx.imageSmoothingQuality = "medium";
    ctx.drawImage(picture.canvas, b.minX, b.minY, picture.canvas.width / picture.scale, picture.canvas.height / picture.scale);
  } else if (slow && (ctx.globalAlpha < 1 || lifts || built?.multiply || (typeof s.brush === "object" && s.brush.grain))) {
    // Overlapping stamps must build up on their own before they meet the board.
    const { width, height } = ctx.canvas;
    scratch ??= surface(1);
    if (scratch.canvas.width !== width || scratch.canvas.height !== height) {
      scratch.canvas.width = width;
      scratch.canvas.height = height;
    }
    // Only the part this stroke covers.
    const b = itemBBox(s);
    const xs: number[] = [], ys: number[] = [];
    for (const [x, y] of [[b.minX, b.minY], [b.maxX, b.minY], [b.minX, b.maxY], [b.maxX, b.maxY]]) {
      xs.push(m.a * x + m.c * y + m.e);
      ys.push(m.b * x + m.d * y + m.f);
    }
    const x = Math.max(0, Math.floor(Math.min(...xs)) - 1), y = Math.max(0, Math.floor(Math.min(...ys)) - 1);
    const w = Math.min(width, Math.ceil(Math.max(...xs)) + 1) - x, h = Math.min(height, Math.ceil(Math.max(...ys)) + 1) - y;
    if (w > 0 && h > 0) {
      const to = scratch.ctx;
      to.setTransform(1, 0, 0, 1, 0, 0);
      to.save();
      to.beginPath();
      to.rect(x, y, w, h);
      to.clip();
      to.clearRect(x, y, w, h);
      to.setTransform(m);
      paint(to, s, last);
      to.restore();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(scratch.canvas, x, y, w, h, x, y, w, h);
    }
  } else paint(ctx, s, last);
  ctx.restore();
}
