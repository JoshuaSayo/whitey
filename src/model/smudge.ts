// The smudge tool (D135): what a drag smears, the pixels it moves, and the parts cut out of
// the drawing below, where the smeared picture takes over. Pure: no DOM.

import { brushReach } from "./brushes";
import { cutBox, inLoops } from "./cut";
import { traceLoops } from "./fill-area";
import { bboxIntersects, hitTest, isPickable } from "./geometry";
import { inkedBBox } from "./hand-drawn";
import { isPanel } from "./masks";
import { isHidden, type BBox, type Cut, type ImageItem, type Item, type Vec } from "./types";

/** Side of a cell, in pixels of the smeared picture. Cuts follow the cells, so they can be added up without gaps. */
export const CELL = 4;
/** Steps between dabs, as a part of the tool's radius. Larger ones leave thin lines dotted. */
const STEP = 0.07;
/** Strength is what is left of the color after moving this part of the radius. */
const REACH = 0.2;

export type Smudged = ImageItem & { smudge: Cut };
export const isSmudged = (it: Item): it is Smudged => it.type === "image" && !!it.smudge;

/** Pen lines, shapes, their color, and what was smudged before. Like the eraser, never notes, words or pictures. */
export function canSmudge(it: Item): boolean {
  return isPickable(it) && (it.type === "stroke" || isSmudged(it) || (it.type === "shape" && !isPanel(it) && !it.frame && !it.connector));
}

const opaque = (it: Item) => ["note", "image", "link", "table", "pose"].includes(it.type) && !isSmudged(it);

/** Does one dab of radius `r` reach the item's ink? */
export function dabHits(it: Item, at: Vec, r: number): boolean {
  const spread = it.type === "stroke" ? it.width * brushReach(it.brush) : it.type === "shape" && it.sketch ? it.width * 2 : 0;
  // The ink beside a cut counts, also when the middle of the dab is in the cut.
  return isSmudged(it) ? areaTouches(it.smudge, at, r) : hitTest(it.cut ? { ...it, cut: undefined } : it, at, r + spread);
}

/** Does a dab of radius `r` reach this area? */
export function areaTouches(area: Cut, p: Vec, r: number): boolean {
  if (inLoops(area, p.x, p.y)) return true;
  for (let a = 0; a < 12; a++) if (inLoops(area, p.x + r * Math.cos((a * Math.PI) / 6), p.y + r * Math.sin((a * Math.PI) / 6))) return true;
  return false;
}

export interface SmudgePlan {
  touched: Item[];
  /** Everything up to this place in the list is under a note or picture, so it stays as it is. */
  below: number;
  /** Where the smeared picture goes. */
  at: number;
}

/** From the items the drag reaches: which of them are smeared together, and where the result goes. */
export function planSmudge(items: readonly Item[], hits: ReadonlySet<string>, can: (it: Item) => boolean): SmudgePlan | null {
  let below = -1, any = false;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (!hits.has(it.id)) continue;
    if (can(it)) any = true;
    else if (any && opaque(it)) { below = i; break; }
  }
  const touched: Item[] = [];
  let last = -1, over = -1, seen = false;
  for (let i = below + 1; i < items.length; i++) {
    const it = items[i];
    if (!hits.has(it.id)) continue;
    if (can(it)) { touched.push(it); last = i; seen = true; }
    // Words and locked lines stay sharp on top.
    else if (seen && over < 0) over = i;
  }
  return seen ? { touched, below, at: over < 0 ? last + 1 : over } : null;
}

/** Items that a smudge can meet at all: on the board, and neither a frame nor hidden. */
export const inTheWay = (it: Item): boolean => !isHidden(it) && !(it.type === "shape" && !!it.frame);

/** A round tool being dragged over pixels, like a finger over wet paint. */
export class Smear {
  /** Cells whose pixels changed. */
  readonly cells: Uint8Array;
  readonly cols: number;
  readonly rows: number;
  private held: Float32Array;
  private readonly mask: Float32Array;
  private readonly side: number;
  private readonly half: number;
  private last: Vec | null = null;

  /** `data` is RGBA as canvases give it. `r` is the tool's radius in pixels. */
  constructor(readonly data: Uint8ClampedArray, readonly w: number, readonly h: number, private readonly r: number) {
    this.cols = Math.ceil(w / CELL);
    this.rows = Math.ceil(h / CELL);
    this.cells = new Uint8Array(this.cols * this.rows);
    this.half = Math.ceil(r);
    this.side = 2 * this.half + 1;
    this.held = new Float32Array(this.side * this.side * 4);
    this.mask = new Float32Array(this.side * this.side);
    for (let y = 0, i = 0; y < this.side; y++) for (let x = 0; x < this.side; x++, i++) {
      const t = Math.min(1, Math.max(0, (1 - Math.hypot(x - this.half, y - this.half) / r) / 0.6));
      this.mask[i] = t * t * (3 - 2 * t);
    }
  }

  /** Move on to a point. Returns the changed box in pixels, or null. */
  to(p: Vec, strength: number): BBox | null {
    if (!this.last) {
      this.last = p;
      this.dab(p, 0);
      return null;
    }
    const step = Math.max(1, this.r * STEP);
    const keep = strength ** (step / (this.r * REACH));
    let box: BBox | null = null;
    for (;;) {
      const from: Vec = this.last, dx = p.x - from.x, dy = p.y - from.y, d = Math.hypot(dx, dy);
      if (d < step) return box;
      this.last = { x: from.x + (dx * step) / d, y: from.y + (dy * step) / d };
      if (!this.dab(this.last, keep)) continue;
      const { x, y } = this.last, e = this.half + 1;
      box = box
        ? { minX: Math.min(box.minX, x - e), minY: Math.min(box.minY, y - e), maxX: Math.max(box.maxX, x + e), maxY: Math.max(box.maxY, y + e) }
        : { minX: x - e, minY: y - e, maxX: x + e, maxY: y + e };
    }
  }

  /** Mix what the tool holds into the pixels under it, and pick up the result. Colors count by how solid they are. */
  private dab(at: Vec, strength: number): boolean {
    const { data, w, h, held, mask, side } = this;
    const x0 = Math.round(at.x) - this.half, y0 = Math.round(at.y) - this.half;
    let changed = false;
    for (let j = 0, m = 0; j < side; j++) for (let i = 0; i < side; i++, m++) {
      const x = x0 + i, y = y0 + j, k = m * 4;
      if (x < 0 || y < 0 || x >= w || y >= h) { held[k] = held[k + 1] = held[k + 2] = held[k + 3] = 0; continue; }
      const o = (y * w + x) * 4;
      const a = data[o + 3], r = data[o], g = data[o + 1], b = data[o + 2], s = strength * mask[m];
      let R = r * a, G = g * a, B = b * a, A = a;
      if (s > 0 && (a > 0 || held[k + 3] > 0)) {
        R += (held[k] - R) * s;
        G += (held[k + 1] - G) * s;
        B += (held[k + 2] - B) * s;
        A += (held[k + 3] - A) * s;
        const seen = A >= 0.5;
        data[o] = seen ? R / A : 0;
        data[o + 1] = seen ? G / A : 0;
        data[o + 2] = seen ? B / A : 0;
        data[o + 3] = seen ? A : 0;
        if (data[o] !== r || data[o + 1] !== g || data[o + 2] !== b || data[o + 3] !== a) {
          changed = true;
          this.cells[Math.floor(y / CELL) * this.cols + Math.floor(x / CELL)] = 1;
        }
      }
      // Color times alpha, so see-through pixels don't add theirs. Not rounded, or faint color would never fade out.
      held[k] = R;
      held[k + 1] = G;
      held[k + 2] = B;
      held[k + 3] = A;
    }
    return changed;
  }
}

/** Cells on the board: `at` is the top left corner, `size` the side of a cell. */
export interface Region { at: Vec; size: number; w: number; h: number; on: Uint8Array }

/** The largest grid for adding up cuts. Past it, a cut is kept beside the others. */
const MAX_GRID = 4_000_000;

/** The region's edges as flat corner lists on the board, straight runs in one piece. */
export function regionCut(r: Region): Cut {
  return traceLoops(r.on, r.w, r.h).map((loop) => {
    // traceLoops gives the middle of every cell side. A corner lies between two sides that differ in direction.
    const out: number[] = [];
    loop.forEach((p, i) => {
      const q = loop[(i + 1) % loop.length];
      if (Number.isInteger(p.x) === Number.isInteger(q.x)) return;
      const x = Number.isInteger(p.x) ? p.x : q.x, y = Number.isInteger(p.y) ? p.y : q.y;
      out.push(r.at.x + x * r.size, r.at.y + y * r.size);
    });
    return out;
  });
}

const near = (v: number) => Math.abs(v - Math.round(v)) < 0.02;
/** Do all corners lie on the grid through `at`? */
const fits = (cut: Cut, at: Vec, size: number) =>
  cut.every((loop) => loop.every((v, i) => near((v - (i % 2 ? at.y : at.x)) / size)));

/** `cut` and `r` as one, or null when they aren't on the same grid. */
function joined(cut: Cut, r: Region): Region | null {
  const size = [r.size, r.size / 2, r.size / 4].find((s) => fits(cut, r.at, s));
  if (!size) return null;
  const k = Math.round(r.size / size), b = cutBox(cut);
  const x0 = Math.min(0, Math.round((b.minX - r.at.x) / size)), y0 = Math.min(0, Math.round((b.minY - r.at.y) / size));
  const w = Math.max(r.w * k, Math.round((b.maxX - r.at.x) / size)) - x0, h = Math.max(r.h * k, Math.round((b.maxY - r.at.y) / size)) - y0;
  if (w * h > MAX_GRID) return null;
  // Every upright edge flips the cells to its right. An odd number of flips is inside.
  const on = new Uint8Array(w * h);
  for (const loop of cut) for (let i = 0; i < loop.length; i += 2) {
    const n = (i + 2) % loop.length;
    const x = Math.round((loop[i] - r.at.x) / size) - x0, x2 = Math.round((loop[n] - r.at.x) / size) - x0;
    if (x !== x2 || x >= w) continue;
    const a = Math.round((loop[i + 1] - r.at.y) / size) - y0, c = Math.round((loop[n + 1] - r.at.y) / size) - y0;
    for (let y = Math.min(a, c); y < Math.max(a, c); y++) on[y * w + x] ^= 1;
  }
  for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) on[y * w + x] ^= on[y * w + x - 1];
  for (let y = 0; y < r.h * k; y++) for (let x = 0; x < r.w * k; x++) {
    if (r.on[Math.floor(y / k) * r.w + Math.floor(x / k)]) on[(y - y0) * w + x - x0] = 1;
  }
  return { at: { x: r.at.x + x0 * size, y: r.at.y + y0 * size }, size, w, h, on };
}

/** The part of a region inside a box, or null when it is empty. */
export function regionIn(r: Region, b: BBox): Region | null {
  let x0 = r.w, y0 = r.h, x1 = 0, y1 = 0;
  const minX = (b.minX - r.at.x) / r.size - 1, maxX = (b.maxX - r.at.x) / r.size;
  const minY = (b.minY - r.at.y) / r.size - 1, maxY = (b.maxY - r.at.y) / r.size;
  const inside = (x: number, y: number) => r.on[y * r.w + x] && x > minX && x < maxX && y > minY && y < maxY;
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (inside(x, y)) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  if (x1 <= x0) return null;
  const w = x1 - x0, h = y1 - y0, on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) on[y * w + x] = inside(x + x0, y + y0) ? 1 : 0;
  return { at: { x: r.at.x + x0 * r.size, y: r.at.y + y0 * r.size }, size: r.size, w, h, on };
}

/** `cuts` and one more region. */
export function addCut(cuts: readonly Cut[], region: Region): readonly Cut[] {
  let all = region;
  const apart: Cut[] = [];
  for (const c of cuts) {
    const one = joined(c, all);
    if (one) all = one;
    else apart.push(c);
  }
  return [...apart, regionCut(all)];
}

/** The item without the region, or null when nothing of it is left to see. */
export function cutOut(it: Item, region: Region): Item | null {
  const part = regionIn(region, inkedBBox(it));
  if (!part) return it;
  const next = { ...it, cut: addCut(it.cut ?? [], part) };
  return covered(next) ? null : next;
}

/** Is all of a line, or of an earlier smudge, inside one cut? Shapes only count when their whole box is. */
function covered(it: Item): boolean {
  const box = inkedBBox(it);
  return it.cut!.some((cut) => {
    const b = cutBox(cut);
    if (it.type === "stroke") {
      const r = it.width * (0.5 + brushReach(it.brush)), p = it.points;
      const inside = (x: number, y: number) => {
        for (let a = 0; a < 8; a++) if (!inLoops(cut, x + r * Math.cos((a * Math.PI) / 4), y + r * Math.sin((a * Math.PI) / 4))) return false;
        return true;
      };
      // Straight lines have points only at their ends, so look between them too.
      for (let i = 0; i < p.length; i += 3) {
        const n = Math.min(i, 3), x = p[i - n], y = p[i - n + 1];
        const steps = Math.max(1, Math.ceil(Math.hypot(p[i] - x, p[i + 1] - y) / Math.max(r, 0.5)));
        for (let k = 1; k <= steps; k++) if (!inside(x + ((p[i] - x) * k) / steps, y + ((p[i + 1] - y) * k) / steps)) return false;
      }
      return true;
    }
    return cut.length === 1 && cut[0].length === 8 && b.minX <= box.minX && b.minY <= box.minY && b.maxX >= box.maxX && b.maxY >= box.maxY;
  });
}

/** Can this earlier smudge be taken into a new one that goes in at `at`, without passing over something in between? */
export function canTakeIn(items: readonly Item[], old: Smudged, taken: ReadonlySet<string>, at: number): boolean {
  if (old.rot || old.flipX || old.flipY || old.crop || old.covers || old.opacity !== undefined || old.link || old.cut) return false;
  const box = inkedBBox(old);
  for (let i = items.indexOf(old) + 1; i < at; i++) {
    if (!isHidden(items[i]) && !taken.has(items[i].id) && bboxIntersects(inkedBBox(items[i]), box)) return false;
  }
  return true;
}
