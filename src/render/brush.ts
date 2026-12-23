// Draws strokes made with a brush (src/model/brushes.ts), the same way on screen, in
// thumbnails and in exports. Textures are made here from noise; only her own brushes use pictures.

import { getStroke } from "perfect-freehand";
import { builtinBrush, nibPieces, rng, stampsAlong, strokeSeed, type Grain, type Layer, type Stamp } from "../model/brushes";
import { itemBBox } from "../model/geometry";
import type { StrokeItem } from "../model/types";
import { outlineToPath, toInput } from "./renderer";

type Picture = HTMLCanvasElement | ImageBitmap;
let tipPicture: (name: string) => ImageBitmap | null = () => null;
let redraw = () => {};
/** Where tip pictures come from, and how to draw the board again. */
export function setBrushTips(pictures: typeof tipPicture, again: () => void): void {
  tipPicture = pictures;
  redraw = again;
}

function surface(w: number, h = w) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext("2d")! };
}

/** A few recent values, oldest out first. */
class Recent<V> {
  private map = new Map<string, V>();
  constructor(private readonly max: number) {}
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
const TILE_WIDTHS: Record<Grain, number> = { paper: 32, tooth: 12, chalk: 8, blotch: 3, dots: 1.1 };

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
          : 0.25 + 0.75 * step(w * 0.75 + m * 0.25, 0.2, 0.8);
        image.data[(y * TILE + x) * 4 + 3] = a * 255;
      }
    ctx.putImageData(image, 0, 0);
  }
  grains.set(kind, canvas);
  return canvas;
}

const grainInk = new Recent<HTMLCanvasElement>(48);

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

function drawStamps(ctx: CanvasRenderingContext2D, stamps: readonly Stamp[], tip: HTMLCanvasElement, alpha: number) {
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

// ----- vector passes ------------------------------------------------------------

interface Pass {
  path: Path2D;
  alpha: number;
  /** Stroke the path this wide instead of filling it. */
  line?: number;
  dash?: number[];
  grain?: Grain;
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
    case "fill": return [{ path: outline(s, l, last), alpha: l.a, grain: l.grain, white: l.color === "white", lift: l.lift }];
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
    ? { stamps: stampsAlong(s.points, s.width, s.pressure, { ...l, spin: l.tip !== "soft" }), tip: l.tip, alpha: l.a }
    : passesOf(s, l, last));
  if (last) partCache.set(s, parts);
  return parts;
}

/** Every pass, at full opacity. False while her tip picture is still loading. */
function paint(ctx: CanvasRenderingContext2D, s: StrokeItem, last: boolean): boolean {
  const px = s.width * Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
  if (typeof s.brush === "object") {
    const { tip, grain, ...how } = s.brush;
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
      stamps = stampsAlong(s.points, s.width, s.pressure, how);
      if (last) stampCache.set(s, stamps);
    }
    drawStamps(ctx, stamps, inkedTip(tip, picture, s.color, px), 1);
    if (texture) {
      const tile = grainInk.get(grain!, () => tinted(texture, "#000", Math.min(512, texture.width), Math.min(512, texture.height)))!;
      const b = itemBBox(s);
      ctx.save();
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = pattern(ctx, s, tile, 2.5);
      ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      ctx.restore();
    }
    return !grain || !!texture;
  }
  const base = ctx.globalAlpha;
  for (const part of partsOf(s, builtinBrush(s.brush)!.layers, last)) {
    if ("stamps" in part) {
      drawStamps(ctx, part.stamps, inkedTip(part.tip, drawnTip(part.tip), s.color, px), part.alpha);
      continue;
    }
    for (const { path, alpha, line, dash, grain, white, lift } of part) {
      const color = white ? "#ffffff" : s.color;
      ctx.globalAlpha = lift ? alpha : base * alpha;
      if (lift) ctx.globalCompositeOperation = "destination-out";
      const ink = grain
        ? pattern(ctx, s, grainInk.get(`${grain}|${color}`, () => tinted(grainTile(grain), color, TILE, TILE))!, TILE_WIDTHS[grain])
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

interface Kept { canvas: HTMLCanvasElement; scale: number; used: number }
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
const MAX_KEPT = (/Android/.test(navigator.userAgent) ? 40 : 128) * 1024 * 1024;
const MAX_SIDE = 2048;

/** Time one frame may spend sharpening strokes that already have a picture. */
const SHARPEN_MS = 12;
let spent = 0;
let waiting = false;
function sharpenLater() {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    spent = 0;
    redraw();
  });
}

const bytesOf = (k: Kept) => k.canvas.width * k.canvas.height * 4;
function drop(key: string) {
  const k = kept.get(key);
  if (!k) return;
  keptBytes -= bytesOf(k);
  k.canvas.width = k.canvas.height = 0;
  kept.delete(key);
}

/** A picture of the stroke sharp enough for `scale`, or null when it would be too big to keep. */
function keptPicture(s: StrokeItem, scale: number, onScreen: boolean): Kept | null {
  const now = performance.now();
  const key = lookOf(s);
  const had = kept.get(key);
  // Zooming out reuses the bigger one down to a quarter of its size.
  if (had && had.scale >= scale && had.scale <= scale * 4) {
    had.used = now;
    kept.delete(key);
    kept.set(key, had);
    return had;
  }
  // While she zooms, a softer picture now beats a sharp one after a pause. Exports always get sharp ones.
  if (had && onScreen && spent > SHARPEN_MS) {
    had.used = now;
    sharpenLater();
    return had;
  }
  const b = itemBBox(s);
  const k = 2 ** Math.ceil(Math.log2(scale));
  const w = Math.ceil((b.maxX - b.minX) * k), h = Math.ceil((b.maxY - b.minY) * k);
  if (!(w > 0 && h > 0) || Math.max(w, h) > MAX_SIDE) return null;
  drop(key);
  for (const [old, o] of kept) {
    if (keptBytes + w * h * 4 <= MAX_KEPT) break;
    // Everything left is on screen now. Making room would only redo that work every frame.
    if (now - o.used < 250) return null;
    drop(old);
  }
  const { canvas, ctx } = surface(w, h);
  ctx.setTransform(k, 0, 0, k, -b.minX * k, -b.minY * k);
  const next = { canvas, scale: k, used: now };
  if (!paint(ctx, s, true)) return null;
  kept.set(key, next);
  keptBytes += w * h * 4;
  if (had) spent += performance.now() - now;
  return next;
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
  if (built?.multiply) ctx.globalCompositeOperation = "multiply";
  const picture = last && slow ? keptPicture(s, Math.hypot(m.a, m.b), ctx.canvas.isConnected) : null;
  if (picture) {
    const b = itemBBox(s);
    ctx.drawImage(picture.canvas, b.minX, b.minY, picture.canvas.width / picture.scale, picture.canvas.height / picture.scale);
  } else if (slow && (ctx.globalAlpha < 1 || lifts || built?.multiply || (typeof s.brush === "object" && s.brush.grain))) {
    // Overlapping stamps must build up on their own before they meet the board.
    const { width, height } = ctx.canvas;
    scratch ??= surface(1);
    if (scratch.canvas.width !== width || scratch.canvas.height !== height) {
      scratch.canvas.width = width;
      scratch.canvas.height = height;
    } else {
      scratch.ctx.setTransform(1, 0, 0, 1, 0, 0);
      scratch.ctx.clearRect(0, 0, width, height);
    }
    scratch.ctx.setTransform(m);
    paint(scratch.ctx, s, last);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(scratch.canvas, 0, 0);
  } else paint(ctx, s, last);
  ctx.restore();
}
