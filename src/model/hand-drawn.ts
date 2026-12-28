import rough from "roughjs";
import { connectorPath } from "./connector-path";
import { itemBBox, inflate, unionBBox } from "./geometry";
import { closedPath, cornerPath, outlineCorners, shadowDepth, shapeLoops } from "./outline-shape";
import { tableLines } from "./table";
import type { BBox, Item, Outline, ShapeItem, Vec } from "./types";

// Hand-drawn shapes: a saved random number (`sketch`) decides everything about how
// one shape wobbles, so it looks the same after every redraw, save and export, and
// different from its neighbor. Pure: no DOM. Rough.js makes the lines.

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
  /** The same for shapes that are drawn exactly alike, wherever they are. */
  look: string;
  /** SVG path data, measured from (x, y) so a moved shape keeps its drawing. */
  line: string;
  heads: string;
  shade: string;
  shadeWidth: number;
  shadeAlpha: number;
  /** The clean outline, for a solid fill color under the wobbly line. */
  body: string;
  x: number;
  y: number;
  /** How far the ink goes past the clean shape's own box. */
  reach: number;
}

const gen = rough.generator();
type Opts = NonNullable<Parameters<typeof gen.line>[4]>;
type Set = ReturnType<typeof gen.line>["sets"][number];

// An outline can have hundreds of corners. Moving a shape keeps the same one.
const outlineKeys = new WeakMap<Outline, string>();
export function outlineKey(o?: Outline): string | undefined {
  if (!o) return;
  let key = outlineKeys.get(o);
  if (!key) outlineKeys.set(o, key = JSON.stringify(o));
  return key;
}

const byItem = new WeakMap<ShapeItem, HandDrawn>();
type Drawing = Omit<HandDrawn, "look" | "x" | "y">;
const byLook = new Map<string, Drawing>();

export function handDrawn(s: ShapeItem): HandDrawn {
  const known = byItem.get(s);
  if (known) return known;
  const straight = s.kind === "line" || s.kind === "arrow";
  const x = straight ? s.x1 : Math.min(s.x1, s.x2);
  const y = straight ? s.y1 : Math.min(s.y1, s.y2);
  // Moving a shape makes a new item each frame. Its drawing stays the same.
  const at = (p: Vec) => [p.x - x, p.y - y];
  const c = s.connector ? connectorPath(s) : null;
  const look = JSON.stringify([s.sketch, s.kind, s.width, s.fill, !!s.dash, s.x2 - s.x1, s.y2 - s.y1, !!s.paint, s.round, outlineKey(s.outline), c && [c.points.map(at), c.heads.length]],
    (_key, v) => (typeof v === "number" ? Number(v.toPrecision(7)) : v));
  let drawing = byLook.get(look);
  if (!drawing) {
    drawing = draw(s, x, y);
    if (byLook.size >= 600) byLook.clear();
    byLook.set(look, drawing);
  }
  const out = { ...drawing, look, x, y };
  byItem.set(s, out);
  return out;
}

function draw(s: ShapeItem, x: number, y: number): Drawing {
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
    } else line = ink.add(wander(path ? path.points.map(local) : [[0, 0], end], s.sketch!, opts.disableMultiStroke!));
    const tips = path ? path.heads : s.kind === "arrow" ? [arrowHead(s)] : [];
    for (const [i, tip] of tips.entries())
      heads += ink.add(gen.linearPath(tip.map(local), { ...calm, seed: s.sketch! + 7 + i, roughness: 0.6, bowing: 0.8 }).sets);
    const b = itemBBox(s);
    return { line, heads, shade, shadeWidth: 0, shadeAlpha: 0, body: "", reach: ink.past({ minX: b.minX - x, minY: b.minY - y, maxX: b.maxX - x, maxY: b.maxY - y }, s.width) };
  }

  const W = w / k, H = h / k;
  const local = (v: Vec): [number, number] => [(v.x - x) / k, (v.y - y) / k];
  // A box with its usual corners gets a corner of its own (`r`).
  const loops = s.kind === "rect" && s.round === undefined ? undefined : shapeLoops(s)?.map((l) => l.map(local));
  const trace = (all: [number, number][][]) => all.map((l) => "M" + l.map((p) => p.join(" ")).join("L") + "Z").join("");
  const r = Math.min(W, H) * hand.corner;
  const sets = s.outline?.smooth ? gen.curve(closed(outlineCorners(s, s.outline)).map(local), opts).sets
    : loops && loops.some((l) => l.length > 24) && s.outline ? loops.flatMap((l) => sidesAndCurves(l, opts))
    : loops ? (loops.length > 1 || s.round ? gen.path(cornerPath(s, local), opts) : gen.polygon(loops[0], opts)).sets
    : s.kind === "ellipse" ? gen.ellipse(W / 2, H / 2, W, H, opts).sets
    : gen.path(`M${r} 0L${W - r} 0Q${W} 0 ${W} ${r}L${W} ${H - r}Q${W} ${H} ${W - r} ${H}L${r} ${H}Q0 ${H} 0 ${H - r}L0 ${r}Q0 0 ${r} 0`, opts).sets;
  const line = s.width ? ink.add(sets) : "";
  // A shape without a line is still shaded with a pencil of ordinary size.
  const pencil = s.width || Math.min(2, size / 20);
  if (s.fill) {
    const edge = loops ?? [s.kind === "ellipse" ? around(W, H) : [[0, 0], [W, 0], [W, H], [0, H]] as [number, number][]];
    // Pull the shading in a little: loose ends then land on the outline, not far past it.
    const mid = [W / 2, H / 2];
    const inside = edge.map((l) => l.map(([a, b]): [number, number] => [mid[0] + (a - mid[0]) * 0.97, mid[1] + (b - mid[1]) * 0.97]));
    const shading: Opts = {
      ...opts,
      seed: s.sketch! + 1,
      roughness: Math.min(1.3, hand.loose),
      fill: "#000",
      stroke: "none",
      fillStyle: hand.shading,
      hachureAngle: hand.lean,
      // Never more than about 60 lines, however thin the pen or big the box.
      hachureGap: Math.max((pencil / k) * hand.gap, Math.hypot(W, H) / 60) * (hand.shading === "cross-hatch" ? 1.5 : 1),
      fillWeight: 1,
    };
    shade = ink.add((inside.length > 1 ? gen.path(trace(inside), shading) : gen.polygon(inside[0], shading)).sets.filter((set) => set.type === "fillSketch"));
  }
  const c = r * k;
  return {
    line, heads, shade,
    shadeWidth: pencil * 0.55,
    // A fill color of its own is drawn as picked. Shading in the line's color stays light.
    shadeAlpha: s.paint ? 1 : hand.shading === "hachure" ? 0.34 : 0.26,
    body: !s.paint || s.fill ? ""
      : loops ? trace(loops.map((l) => l.map(([a, b]): [number, number] => [a * k, b * k])))
      : s.kind === "ellipse" ? `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 1 0 ${h / 2}Z`
      : `M${c} 0L${w - c} 0Q${w} 0 ${w} ${c}L${w} ${h - c}Q${w} ${h} ${w - c} ${h}L${c} ${h}Q0 ${h} 0 ${h - c}L0 ${c}Q0 0 ${c} 0Z`,
    reach: ink.past(inflate({ minX: 0, minY: 0, maxX: w, maxY: h }, s.width / 2 + 1), s.width),
  };
}

/**
 * An outline with curves in it, as from joined shapes. Every curve is a row of short pieces, too short to
 * wobble one by one, so it is drawn in one go through a few of its points.
 */
function sidesAndCurves(loop: [number, number][], opts: Opts): Set[] {
  const n = loop.length, at = (i: number) => loop[(i + n) % n];
  const length = (i: number) => Math.hypot(at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1]);
  const turn = (i: number) => {
    const [a, b, c] = [at(i - 1), at(i), at(i + 1)];
    const t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    return Math.abs(Math.atan2(Math.sin(t), Math.cos(t)));
  };
  const sharp = loop.map((_p, i) => turn(i) > 0.35);
  const side = loop.map((_p, i) => (sharp[i] && sharp[(i + 1) % n]) || length(i) > 2.5 * Math.min(length(i - 1), length(i + 1)));
  // A new run starts at each corner, and before and after each straight side.
  const starts = loop.flatMap((_p, i) => (sharp[i] || side[i] || side[(i + n - 1) % n] ? [i] : []));
  if (!starts.length) starts.push(0);
  return starts.flatMap((from, k) => {
    const count = ((starts[(k + 1) % starts.length] - from + n - 1) % n) + 1;
    if (count < 3) return Array.from({ length: count }, (_v, i) => gen.line(...at(from + i), ...at(from + i + 1), { ...opts, seed: opts.seed! + from + i }).sets).flat();
    const stops = Math.min(count, Math.max(3, Math.round(count / 8)));
    const through = Array.from({ length: stops + 1 }, (_v, i) => at(from + Math.round((i * count) / stops)));
    return gen.curve(through, { ...opts, seed: opts.seed! + from }).sets;
  });
}

/**
 * Straight lines, the way a hand draws them: they bend a little and drift on the way,
 * and end exactly where they should. A second pass follows the first closely.
 * (Rough.js only bows long lines, which looks either ruled or like a leaf.)
 */
function wander(points: [number, number][], seed: number, once: boolean): Pick<Set, "ops">[] {
  const { loose, bowing } = handOf(seed);
  const next = numbers(seed + 1);
  const either = () => next() * 2 - 1;
  const passes: Set["ops"][] = once ? [[]] : [[], []];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i];
    const dx = bx - ax, dy = by - ay;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    const size = Math.min(1, length / 120);
    const stops = Math.min(5, Math.max(2, Math.round(length / 65)));
    const bow = (next() < 0.5 ? -1 : 1) * (0.8 + bowing * 0.8) * size;
    const drift = Array.from({ length: stops - 1 }, (_v, n) => bow * Math.sin(((n + 1) / stops) * Math.PI) + either() * loose * 1.1 * size);
    for (const [pass, ops] of passes.entries()) {
      const at = [0, ...drift.map((d) => d + (pass ? either() * 0.9 * size : 0)), 0].map((d, n): [number, number] =>
        [ax + (dx * n) / stops - (dy / length) * d, ay + (dy * n) / stops + (dx / length) * d]);
      ops.push({ op: "move", data: at[0] });
      // A smooth curve through every stop (Catmull-Rom).
      for (let n = 1; n < at.length; n++) {
        const a = at[Math.max(0, n - 2)], b = at[n - 1], c = at[n], d = at[Math.min(at.length - 1, n + 1)];
        ops.push({ op: "bcurveTo", data: [
          b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6,
          c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]] });
      }
    }
  }
  return passes.map((ops) => ({ ops }));
}

/** The clean arrow's two barbs, as one stroke through the tip. */
function arrowHead(s: ShapeItem): Vec[] {
  const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
  const len = Math.min(Math.max(10, s.width * 4), Math.hypot(s.x2 - s.x1, s.y2 - s.y1) * 0.6);
  const barb = (d: number) => ({ x: s.x2 - len * Math.cos(angle + d), y: s.y2 - len * Math.sin(angle + d) });
  return [barb(-0.45), { x: s.x2, y: s.y2 }, barb(0.45)];
}

const closed = (corners: Vec[]) => [...corners, corners[0]];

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

  add(sets: readonly Pick<Set, "ops">[]): string {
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

/**
 * Where a shape's shadow starts, as path data measured from its top left corner. A hand-drawn ellipse can be
 * a good deal smaller than the exact one, so without a fill color its shadow follows the line.
 */
export function shadowEdge(s: ShapeItem): string {
  if (s.sketch && s.kind === "ellipse" && s.width && !handDrawn(s).body) return `M${handDrawn(s).line.split("M")[1]}Z`;
  const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2);
  return closedPath({ ...s, x1: s.x1 - x, x2: s.x2 - x, y1: s.y1 - y, y2: s.y2 - y });
}

/** What an item really covers when drawn. Selection and layout keep using the clean box. */
export function inkedBBox(item: Item): BBox {
  const b = itemBBox(item);
  if (item.type === "table") {
    let past = item.width / 2 + 1;
    if (item.sketch) for (const line of tableLines(item)) past = Math.max(past, handDrawn(line).reach + item.width / 2);
    return inflate(b, item.rot ? past * Math.SQRT2 : past);
  }
  if (item.type !== "shape") return b;
  const reach = item.sketch ? handDrawn(item).reach : 0;
  const ink = reach ? inflate(b, item.rot ? reach * Math.SQRT2 : reach) : b;
  const d = shadowDepth(item);
  // The shadow is blurred by `d` and falls down, however the shape is turned.
  return d ? unionBBox(ink, { minX: b.minX - 2.5 * d, minY: b.minY - 1.5 * d, maxX: b.maxX + 2.5 * d, maxY: b.maxY + 3.5 * d }) : ink;
}
