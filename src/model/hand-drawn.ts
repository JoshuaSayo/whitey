import rough from "roughjs";
import { connectorPath } from "./connector-path";
import { itemBBox, inflate, shapeVertices } from "./geometry";
import type { BBox, Item, ShapeItem, Vec } from "./types";

// Hand-drawn shapes: a saved random number (`sketch`) decides everything about how
// one shape wobbles, so it looks the same after every redraw, save and export, and
// different from its neighbor. Pure: no DOM. Rough.js makes the lines.

const MAX_SEED = 2 ** 31 - 1;

/** A new look for one shape. */
export function newSketch(): number {
  return 1 + Math.floor(Math.random() * (MAX_SEED - 1));
}

export function cleanSketch(raw: unknown): number | undefined {
  return Number.isSafeInteger(raw) && (raw as number) > 0 && (raw as number) <= MAX_SEED ? (raw as number) : undefined;
}

/** The bundled font for labels on hand-drawn shapes. */
export const HAND_FONT = "caveat";

/** Does this item show words in the handwritten font? */
export function handLabel(it: Item): boolean {
  return it.type === "shape" && !!it.sketch && !!(it.label || it.connector?.label);
}

/** Everything except frames and comic panels, whose edges cut other artwork. */
export function canSketch(it?: Item): it is ShapeItem {
  return it?.type === "shape" && !it.frame && !it.panel;
}

/** A copy of a hand-drawn shape is drawn again, so two copies never match exactly. */
export function redrawn<T extends Item>(it: T): T {
  return it.type === "shape" && it.sketch ? { ...it, sketch: newSketch() } : it;
}

/** Hand-drawn (with a fresh wobble) or clean. The same object when nothing changes. */
export function withSketch(it: ShapeItem, on: boolean): ShapeItem {
  if (on) return { ...it, sketch: newSketch() };
  if (!it.sketch) return it;
  const { sketch: _sketch, ...clean } = it;
  return clean;
}

/** Mulberry32: a short, steady list of numbers from 0 to 1 for one seed. */
function numbers(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How this one shape was "drawn": calm or loose, one pass or two, and how it was shaded. */
export function handOf(seed: number) {
  const next = numbers(seed);
  const between = (a: number, b: number) => a + (b - a) * next();
  const loose = between(0.7, 1.8);
  const bowing = between(0.5, 2.4);
  const once = next() < 0.25;
  const corner = between(0.02, 0.2);
  const lean = between(28, 58) * (next() < 0.7 ? -1 : 1);
  const gap = between(3.4, 5.4);
  const pick = next();
  const shading = pick < 0.65 ? "hachure" : pick < 0.85 ? "zigzag" : "cross-hatch";
  return { loose, bowing, once, corner, lean, gap, shading };
}

export interface HandDrawn {
  /** SVG path data, measured from (x, y) so a moved shape keeps its drawing. */
  line: string;
  heads: string;
  shade: string;
  shadeWidth: number;
  shadeAlpha: number;
  x: number;
  y: number;
  /** How far the ink goes past the clean shape's own box. */
  reach: number;
}

const gen = rough.generator();
type Opts = NonNullable<Parameters<typeof gen.line>[4]>;
type Set = ReturnType<typeof gen.line>["sets"][number];

const byItem = new WeakMap<ShapeItem, HandDrawn>();
const byLook = new Map<string, Omit<HandDrawn, "x" | "y">>();

export function handDrawn(s: ShapeItem): HandDrawn {
  const known = byItem.get(s);
  if (known) return known;
  const straight = s.kind === "line" || s.kind === "arrow";
  const x = straight ? s.x1 : Math.min(s.x1, s.x2);
  const y = straight ? s.y1 : Math.min(s.y1, s.y2);
  // Moving a shape makes a new item each frame. Its drawing stays the same.
  const at = (p: Vec) => [p.x - x, p.y - y];
  const c = s.connector ? connectorPath(s) : null;
  const look = JSON.stringify([s.sketch, s.kind, s.width, s.fill, !!s.dash, s.x2 - s.x1, s.y2 - s.y1, c && [c.points.map(at), c.heads.length]],
    (_key, v) => (typeof v === "number" ? Number(v.toPrecision(7)) : v));
  let drawing = byLook.get(look);
  if (!drawing) {
    drawing = draw(s, x, y);
    if (byLook.size >= 600) byLook.clear();
    byLook.set(look, drawing);
  }
  const out = { ...drawing, x, y };
  byItem.set(s, out);
  return out;
}

function draw(s: ShapeItem, x: number, y: number): Omit<HandDrawn, "x" | "y"> {
  const hand = handOf(s.sketch!);
  const w = Math.abs(s.x2 - s.x1), h = Math.abs(s.y2 - s.y1);
  const size = Math.max(w, h, 1e-6);
  // Rough.js wobbles by about 2 units. Scale that to the pen and the shape, so
  // something drawn zoomed far in or out has the same character.
  const k = Math.min(Math.max(s.width / 3, size / 320), s.width * 2.5) || 1;
  const opts: Opts = {
    seed: s.sketch!,
    roughness: hand.loose,
    bowing: hand.bowing,
    disableMultiStroke: hand.once || !!s.dash,
  };
  const ink = new Ink(k);
  let heads = "";
  let shade = "";

  if (s.kind === "line" || s.kind === "arrow") {
    // Ends stay exact, so arrows still touch what they point at.
    const calm: Opts = { ...opts, roughness: Math.min(1.2, hand.loose), preserveVertices: true };
    const path = s.connector ? connectorPath(s) : null;
    const local = (p: Vec): [number, number] => [(p.x - x) / k, (p.y - y) / k];
    const end = local({ x: s.x2, y: s.y2 });
    let line: string;
    if (path && s.connector!.route === "curved") {
      // The bend's control point, from the curve's own middle.
      const [mx, my] = local(path.points[path.points.length >> 1]);
      line = ink.add(gen.path(`M0 0Q${2 * mx - end[0] / 2} ${2 * my - end[1] / 2} ${end[0]} ${end[1]}`, calm).sets);
    } else line = ink.add(gen.linearPath(path ? path.points.map(local) : [[0, 0], end], calm).sets);
    const tips = path ? path.heads : s.kind === "arrow" ? [arrowHead(s)] : [];
    for (const [i, tip] of tips.entries())
      heads += ink.add(gen.linearPath(tip.map(local), { ...calm, seed: s.sketch! + 7 + i, roughness: 0.6, bowing: 0.8 }).sets);
    const b = itemBBox(s);
    return { line, heads, shade, shadeWidth: 0, shadeAlpha: 0, reach: ink.past({ minX: b.minX - x, minY: b.minY - y, maxX: b.maxX - x, maxY: b.maxY - y }, s.width) };
  }

  const W = w / k, H = h / k;
  const vertices = shapeVertices(s)?.map((v): [number, number] => [(v.x - x) / k, (v.y - y) / k]);
  const r = Math.min(W, H) * hand.corner;
  const sets = vertices ? gen.polygon(vertices, opts).sets
    : s.kind === "ellipse" ? gen.ellipse(W / 2, H / 2, W, H, opts).sets
    : gen.path(`M${r} 0L${W - r} 0Q${W} 0 ${W} ${r}L${W} ${H - r}Q${W} ${H} ${W - r} ${H}L${r} ${H}Q0 ${H} 0 ${H - r}L0 ${r}Q0 0 ${r} 0`, opts).sets;
  const line = ink.add(sets);
  if (s.fill) {
    const edge = vertices ?? (s.kind === "ellipse" ? around(W, H) : [[0, 0], [W, 0], [W, H], [0, H]] as [number, number][]);
    // Pull the shading in a little: loose ends then land on the outline, not far past it.
    const mid = [W / 2, H / 2];
    const inside = edge.map(([a, b]): [number, number] => [mid[0] + (a - mid[0]) * 0.97, mid[1] + (b - mid[1]) * 0.97]);
    shade = ink.add(gen.polygon(inside, {
      ...opts,
      seed: s.sketch! + 1,
      roughness: Math.min(1.3, hand.loose),
      fill: "#000",
      stroke: "none",
      fillStyle: hand.shading,
      hachureAngle: hand.lean,
      // Never more than about 60 lines, however thin the pen or big the box.
      hachureGap: Math.max((s.width / k) * hand.gap, Math.hypot(W, H) / 60) * (hand.shading === "cross-hatch" ? 1.5 : 1),
      fillWeight: 1,
    }).sets.filter((set) => set.type === "fillSketch"));
  }
  return {
    line, heads, shade,
    shadeWidth: s.width * 0.55,
    shadeAlpha: hand.shading === "hachure" ? 0.34 : 0.26,
    reach: ink.past(inflate({ minX: 0, minY: 0, maxX: w, maxY: h }, s.width / 2 + 1), s.width),
  };
}

/** The clean arrow's two barbs, as one stroke through the tip. */
function arrowHead(s: ShapeItem): Vec[] {
  const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
  const len = Math.min(Math.max(10, s.width * 4), Math.hypot(s.x2 - s.x1, s.y2 - s.y1) * 0.6);
  const barb = (d: number) => ({ x: s.x2 - len * Math.cos(angle + d), y: s.y2 - len * Math.sin(angle + d) });
  return [barb(-0.45), { x: s.x2, y: s.y2 }, barb(0.45)];
}

function around(w: number, h: number): [number, number][] {
  return Array.from({ length: 36 }, (_v, i) => {
    const a = (i / 36) * Math.PI * 2;
    return [w / 2 + (w / 2) * Math.cos(a), h / 2 + (h / 2) * Math.sin(a)];
  });
}

/** Writes Rough.js output as path data and remembers how far it went. */
class Ink {
  private box: BBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  constructor(private k: number) {}

  add(sets: readonly Set[]): string {
    let d = "";
    const places = Math.max(2, Math.ceil(-Math.log10(this.k)) + 2);
    for (const { ops } of sets) for (const { op, data } of ops) {
      d += op === "move" ? "M" : op === "lineTo" ? "L" : "C";
      for (let i = 0; i < data.length; i++) {
        const v = data[i] * this.k;
        // Control points hold the curve between them, so these bounds are never too small.
        if (i % 2) {
          this.box.minY = Math.min(this.box.minY, v);
          this.box.maxY = Math.max(this.box.maxY, v);
        } else {
          this.box.minX = Math.min(this.box.minX, v);
          this.box.maxX = Math.max(this.box.maxX, v);
        }
        d += (i ? " " : "") + Number(v.toFixed(places));
      }
    }
    return d;
  }

  past(clean: BBox, width: number): number {
    const b = this.box;
    return Math.max(0, clean.minX - b.minX, clean.minY - b.minY, b.maxX - clean.maxX, b.maxY - clean.maxY) + width / 2;
  }
}

/** What an item really covers when drawn. Selection and layout keep using the clean box. */
export function inkedBBox(item: Item): BBox {
  const b = itemBBox(item);
  if (item.type !== "shape" || !item.sketch) return b;
  const { reach } = handDrawn(item);
  return inflate(b, item.rot ? reach * Math.SQRT2 : reach);
}
