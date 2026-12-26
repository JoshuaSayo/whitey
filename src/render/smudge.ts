import type { AssetStore } from "../editor/assets";
import type { Editor } from "../editor/editor";
import { visibleWorldRect } from "../editor/camera";
import { cutBox } from "../model/cut";
import { bboxIntersects, inflate, unionBBox } from "../model/geometry";
import { inkedBBox } from "../model/hand-drawn";
import { newId } from "../model/ids";
import { addCut, areaTouches, canSmudge, canTakeIn, CELL, cutOut, dabHits, inTheWay, isSmudged, planSmudge, regionCut, regionIn, Smear, type Region, type SmudgePlan, type Smudged } from "../model/smudge";
import { frameState, type BBox, type Cut, type ImageItem, type Item, type Vec, type View } from "../model/types";
import { canvasBlob } from "./canvas-blob";
import type { Renderer } from "./renderer";

// The smudge tool (D135): smears a copy of the drawing's pixels while she drags, then puts the
// smeared part on the board as a picture and cuts it out of the lines and colors it came from.

/** The copy is as sharp as the screen, but never larger than this. */
const MAX_PIXELS = 6_000_000;
/** Extra pixels around the smeared cells, so no paper shows through the soft edge of the cut when zoomed out. */
const MARGIN = 3;
/** Smudges in the same spot become one picture, up to this size. */
const MAX_SIDE = 4096;

type Scene = {
  view: View;
  plan: SmudgePlan;
  /** Pixels per board unit in the copy, and its top left corner. */
  k: number;
  at: Vec;
  work: HTMLCanvasElement;
  smear: Smear;
  image: ImageData;
  /** What lies under and over the smeared items, and all of it together as she sees it. */
  under: HTMLCanvasElement;
  over: HTMLCanvasElement;
  seen: HTMLCanvasElement;
  /** The smeared pixels on their way to `seen`, and where they changed since the last frame. */
  patch: HTMLCanvasElement;
  dirty: BBox | null;
};

const canvasOf = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

export class SmudgeDrag {
  private readonly path: { p: Vec; strength: number }[] = [];
  private readonly hits = new Set<string>();
  /** The comic panel the drag works in, set by the first thing it touches. */
  private place: string | null = null;
  private scene: Scene | null = null;
  private readonly items: readonly Item[];
  private readonly reach: { it: Item; reach: number; box: BBox }[];

  constructor(private readonly r: Renderer, private readonly ed: Editor, private readonly radius: number) {
    this.items = ed.items;
    // What stays sharp is met a little earlier, as the smeared cells reach past the tool.
    const past = (2 * CELL + 2 * MARGIN) / (ed.view.zoom * r.pixelRatio);
    this.reach = r.screenItems(ed.interactionItems).filter(inTheWay).map((it) => {
      const reach = radius + (canSmudge(it) ? 0 : past);
      return { it, reach, box: inflate(inkedBBox(it), reach) };
    });
  }

  /** What to show on top of the board while she drags. */
  get picture(): { image: HTMLCanvasElement; view: View } | undefined {
    const s = this.scene;
    if (!s) return undefined;
    const show = () => this.show(s);
    // Drawn when a frame asks for it: a fast mouse sends many points per frame.
    return { view: s.view, get image() { show(); return s.seen; } };
  }

  add(p: Vec, strength: number): void {
    const before = this.path.at(-1)?.p ?? p;
    this.path.push({ p, strength });
    const found = this.hits.size;
    const steps = Math.max(1, Math.ceil(Math.hypot(p.x - before.x, p.y - before.y) / (this.radius / 2)));
    const step = { minX: Math.min(p.x, before.x), minY: Math.min(p.y, before.y), maxX: Math.max(p.x, before.x), maxY: Math.max(p.y, before.y) };
    for (const { it, reach, box } of this.reach) {
      if (this.hits.has(it.id) || !bboxIntersects(box, step)) continue;
      for (let i = 1; i <= steps; i++) {
        const at = { x: before.x + ((p.x - before.x) * i) / steps, y: before.y + ((p.y - before.y) * i) / steps };
        if (dabHits(it, at, reach)) { this.hits.add(it.id); break; }
      }
    }
    const old = this.scene;
    let plan = old?.plan ?? null;
    if (this.hits.size !== found) {
      if (this.place === null) {
        const first = this.items.filter((it) => this.hits.has(it.id) && canSmudge(it)).at(-1);
        if (first) this.place = placeOf(first);
      }
      plan = planSmudge(this.items, this.hits, this.can);
    }
    if (!plan) return;
    if (!old || old.view !== this.ed.view || old.plan.below !== plan.below || !this.sameOrder(old.plan.at, plan.at)) this.start(plan);
    else {
      old.plan = plan;
      const box = old.smear.to(this.local(old, p), strength);
      if (box) old.dirty = old.dirty ? unionBBox(old.dirty, box) : box;
    }
  }

  /** Does the smudge look the same in both places? Only what stays sharp can lie over or under it. */
  private sameOrder(a: number, b: number): boolean {
    return this.items.slice(Math.min(a, b), Math.max(a, b)).every(this.can);
  }

  private can = (it: Item): boolean => canSmudge(it) && placeOf(it) === this.place;

  private local(s: Scene, p: Vec): Vec {
    return { x: (p.x - s.at.x) * s.k, y: (p.y - s.at.y) * s.k };
  }

  /** Copy the drawing and smear along the whole path so far. */
  private start(plan: SmudgePlan): void {
    this.free();
    const { r, ed, items } = this, view = ed.view;
    const area = inflate(visibleWorldRect(view, ed.viewportW, ed.viewportH), this.radius);
    // Powers of two, on a grid shared by the whole board, so later smudges line up with earlier ones.
    let k = 2 ** Math.ceil(Math.log2(view.zoom * r.pixelRatio) - 0.25);
    while ((area.maxX - area.minX) * (area.maxY - area.minY) * k * k > MAX_PIXELS) k /= 2;
    const size = CELL / k, grid = gridPoint(plan.touched);
    const at = { x: grid.x + Math.floor((area.minX - grid.x) / size) * size, y: grid.y + Math.floor((area.minY - grid.y) / size) * size };
    const work = canvasOf(Math.ceil((area.maxX - at.x) / size) * CELL, Math.ceil((area.maxY - at.y) / size) * CELL);
    const ctx = work.getContext("2d")!;
    ctx.setTransform(k, 0, 0, k, -at.x * k, -at.y * k);
    const smeared = new Set(items.filter((it, i) => i > plan.below && this.can(it) && !ed.focusProtection?.has(it.id)));
    const ids = new Set([...smeared].map((it) => it.id)), above = new Set(items.slice(plan.at).map((it) => it.id));
    r.drawItemsAt(ctx, [...smeared].filter((it) => bboxIntersects(inkedBBox(it), area)), k);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const image = ctx.getImageData(0, 0, work.width, work.height);
    const under = r.boardPicture((it) => !ids.has(it.id) && !above.has(it.id), true);
    const s: Scene = this.scene = {
      view, plan, k, at, work, image, under,
      smear: new Smear(image.data, work.width, work.height, this.radius * k),
      over: r.boardPicture((it) => !ids.has(it.id) && above.has(it.id), false),
      seen: canvasOf(under.width, under.height),
      patch: canvasOf(1, 1), dirty: null,
    };
    for (const { p, strength } of this.path) {
      const box = s.smear.to(this.local(s, p), strength);
      if (box) s.dirty = s.dirty ? unionBBox(s.dirty, box) : box;
    }
  }

  /** Redraw the part of what she sees that changed. */
  private show(s: Scene): void {
    const { dirty: box, patch, work } = s;
    if (!box) return;
    s.dirty = null;
    const x = Math.max(0, Math.floor(box.minX)), y = Math.max(0, Math.floor(box.minY));
    const w = Math.min(work.width, Math.ceil(box.maxX)) - x, h = Math.min(work.height, Math.ceil(box.maxY)) - y;
    if (w <= 0 || h <= 0) return;
    const z = s.view.zoom * this.r.pixelRatio, f = z / s.k;
    const ox = (s.at.x - s.view.x) * z, oy = (s.at.y - s.view.y) * z;
    const l = Math.max(0, Math.floor(ox + x * f)), t = Math.max(0, Math.floor(oy + y * f));
    const cw = Math.min(s.seen.width, Math.ceil(ox + (x + w) * f)) - l, ch = Math.min(s.seen.height, Math.ceil(oy + (y + h) * f)) - t;
    if (cw <= 0 || ch <= 0) return;
    // Scaling reads some pixels around the box too.
    const pad = Math.ceil(4 / Math.min(1, f));
    const px = Math.max(0, x - pad), py = Math.max(0, y - pad);
    const pw = Math.min(work.width, x + w + pad) - px, ph = Math.min(work.height, y + h + pad) - py;
    if (patch.width < pw || patch.height < ph) {
      patch.width = Math.max(patch.width, pw);
      patch.height = Math.max(patch.height, ph);
    }
    patch.getContext("2d")!.putImageData(s.image, -px, -py, px, py, pw, ph);
    const ctx = s.seen.getContext("2d")!;
    ctx.save();
    ctx.beginPath();
    ctx.rect(l, t, cw, ch);
    ctx.clip();
    ctx.drawImage(s.under, l, t, cw, ch, l, t, cw, ch);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(patch, 0, 0, pw, ph, ox + px * f, oy + py * f, pw * f, ph * f);
    ctx.drawImage(s.over, l, t, cw, ch, l, t, cw, ch);
    ctx.restore();
  }

  /** The board with the smudge on it, or null when nothing changed. */
  async finish(assets: AssetStore): Promise<readonly Item[] | null> {
    const s = this.scene;
    if (!s) return null;
    const { smear, plan, k } = s, { items } = this;
    const everywhere = { minX: -Infinity, minY: -Infinity, maxX: Infinity, maxY: Infinity };
    const region = regionIn({ at: s.at, size: CELL / k, w: smear.cols, h: smear.rows, on: smear.cells }, everywhere);
    if (!region) return null;
    const { taken, area } = this.takeIn(plan, region);
    await assets.whenLoaded(taken.map((it) => it.src));
    s.work.getContext("2d")!.putImageData(s.image, 0, 0);
    const made = this.draw(s, region, area, taken, assets);
    const blob = await canvasBlob(made.canvas, "image/png");
    if (!blob) throw Error("The smudge could not be stored.");
    const { name } = await assets.add(blob);
    made.canvas.width = made.canvas.height = 0;

    const same = <T,>(get: (it: Item) => T): T | undefined => {
      const v = get(plan.touched[0]);
      return plan.touched.every((it) => get(it) === v) ? v : undefined;
    };
    const group = same((it) => it.groupId), frame = same((it) => it.frameId), first = plan.touched[0];
    const smudge: ImageItem = {
      id: newId("i"), type: "image", ...made.box, src: name, smudge: area,
      ...(group ? { groupId: group } : {}), ...(frame ? { frameId: frame } : {}),
      ...(first.panelId ? { panelId: first.panelId, [frameState]: first[frameState], ...(first.bleed ? { bleed: true as const } : {}) } : {}),
    };
    const touched = new Set(plan.touched), gone = new Set<Item>(taken);
    return items.flatMap((it, i) => {
      const here = i === plan.at ? [smudge] : [];
      if (gone.has(it)) return here;
      const next = touched.has(it) ? cutOut(it, region) : it;
      return next ? [...here, next] : here;
    }).concat(plan.at === items.length ? [smudge] : []);
  }

  /** Earlier smudges that become part of this one, and the area they cover together. */
  private takeIn(plan: SmudgePlan, region: Region): { taken: Smudged[]; area: Cut } {
    let taken = plan.touched.filter(isSmudged);
    for (;;) {
      const ids = new Set(taken.map((it) => it.id));
      const ok = taken.filter((it) => canTakeIn(this.items, it, ids, plan.at));
      if (ok.length === taken.length) break;
      taken = ok;
    }
    let area = regionCut(region);
    const k = CELL / region.size;
    taken = taken.filter((it) => {
      const both = addCut([area, it.smudge], region), b = cutBox(both[0]);
      if (both.length > 1 || Math.max(b.maxX - b.minX, b.maxY - b.minY) * k * 2 > MAX_SIDE) return false;
      area = both[0];
      return true;
    });
    return { taken, area };
  }

  /** The smeared cells, over the pixels of the smudges they join. */
  private draw(s: Scene, region: Region, area: Cut, taken: readonly Smudged[], assets: AssetStore) {
    const scales = taken.map((it) => (assets.bitmap(it.src)?.width ?? 0) / it.w);
    // Keep the finest pixels, so what was smudged up close stays as it was.
    const k = Math.min(s.k * 2, Math.max(s.k, ...scales)), f = k / s.k;
    const b = inflate(cutBox(area), MARGIN / k);
    const canvas = canvasOf(Math.round((b.maxX - b.minX) * k), Math.round((b.maxY - b.minY) * k));
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    taken.forEach((it, i) => {
      const bitmap = assets.bitmap(it.src);
      if (!bitmap) throw Error("An earlier smudge could not be read.");
      ctx.imageSmoothingEnabled = Math.abs(scales[i] / k - 1) > 0.01;
      ctx.drawImage(bitmap, Math.round((it.x - b.minX) * k), Math.round((it.y - b.minY) * k), Math.round(it.w * k), Math.round(it.h * k));
    });
    const x0 = Math.round((region.at.x - b.minX) * k), y0 = Math.round((region.at.y - b.minY) * k), side = CELL * f;
    const cells = (more: number) => {
      const path = new Path2D();
      for (let y = 0; y < region.h; y++) for (let x = 0; x < region.w; x++) {
        if (!region.on[y * region.w + x]) continue;
        const from = x;
        while (x < region.w && region.on[y * region.w + x]) x++;
        path.rect(x0 + from * side - more, y0 + y * side - more, (x - from) * side + 2 * more, side + 2 * more);
      }
      return path;
    };
    ctx.save();
    ctx.clip(cells(MARGIN));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = f !== 1;
    ctx.drawImage(s.work, Math.round((s.at.x - b.minX) * k), Math.round((s.at.y - b.minY) * k), s.work.width * f, s.work.height * f);
    ctx.restore();
    this.trimEdge(ctx, area, b, k);
    return { canvas, box: { x: b.minX, y: b.minY, w: canvas.width / k, h: canvas.height / k } };
  }

  /** The margin lies over the drawing's own color. That is right for solid color, but would darken see-through color. */
  private trimEdge(ctx: CanvasRenderingContext2D, area: Cut, b: BBox, k: number): void {
    const { width, height } = ctx.canvas, image = ctx.getImageData(0, 0, width, height), { data } = image;
    const inside = canvasOf(width, height).getContext("2d")!;
    for (const loop of area) {
      for (let i = 0; i < loop.length; i += 2) {
        const x = Math.round((loop[i] - b.minX) * k), y = Math.round((loop[i + 1] - b.minY) * k);
        if (i) inside.lineTo(x, y);
        else inside.moveTo(x, y);
      }
      inside.closePath();
    }
    inside.fill("evenodd");
    const mask = inside.getImageData(0, 0, width, height).data;
    for (let i = 3; i < data.length; i += 4) if (data[i] < 250 && mask[i] < 128) data[i] = 0;
    ctx.putImageData(image, 0, 0);
  }

  /** Give the pictures' memory back. */
  free(): void {
    const s = this.scene;
    if (s) for (const c of [s.work, s.under, s.over, s.seen, s.patch]) c.width = c.height = 0;
    this.scene = null;
  }
}

/** Items in different comic panels are never smeared into each other. */
const placeOf = (it: Item) => (it.panelId ? it.panelId + (it.bleed ? " bleed" : "") : "");

/** A corner of what was smudged before, so the new cells line up with it even after it was moved. */
function gridPoint(items: readonly Item[]): Vec {
  const old = items.filter(isSmudged).at(-1)?.smudge ?? items.find((it) => it.cut)?.cut?.[0];
  return old ? { x: old[0][0], y: old[0][1] } : { x: 0, y: 0 };
}

// ----- the eraser on smudges ---------------------------------------------------

/** From board units to pixels of a picture. */
function toPixels(ctx: CanvasRenderingContext2D, im: ImageItem, w: number, h: number): void {
  const c = im.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.translate(c.x * w, c.y * h);
  ctx.scale((c.w * w) / im.w, (c.h * h) / im.h);
  ctx.translate(im.w / 2, im.h / 2);
  ctx.scale(im.flipX ? -1 : 1, im.flipY ? -1 : 1);
  ctx.rotate(-(im.rot ?? 0));
  ctx.translate(-im.x - im.w / 2, -im.y - im.h / 2);
}

function rub(canvas: HTMLCanvasElement, im: ImageItem, a: Vec, b: Vec, r: number): void {
  const ctx = canvas.getContext("2d")!;
  toPixels(ctx, im, canvas.width, canvas.height);
  ctx.globalCompositeOperation = "destination-out";
  ctx.lineCap = "round";
  ctx.lineWidth = 2 * r;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function copyOf(bitmap: ImageBitmap): HTMLCanvasElement {
  const canvas = canvasOf(bitmap.width, bitmap.height);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  return canvas;
}

/** Is there anything to see of these items within `r` of a point? */
export function solidAt(r: Renderer, items: readonly Item[], p: Vec, reach: number): boolean {
  const side = 24, k = side / (2 * reach);
  const ctx = canvasOf(side, side).getContext("2d", { willReadFrequently: true })!;
  ctx.setTransform(k, 0, 0, k, (reach - p.x) * k, (reach - p.y) * k);
  r.drawItemsAt(ctx, items, k);
  const { data } = ctx.getImageData(0, 0, side, side);
  for (let y = 0, i = 3; y < side; y++) for (let x = 0; x < side; x++, i += 4) {
    if (data[i] > 60 && Math.hypot(x + 0.5 - side / 2, y + 0.5 - side / 2) <= side / 2) return true;
  }
  return false;
}

/** Rubs out smudges, which are pictures, along with the ink that eraseAlong cuts. */
export class SmudgeEraser {
  private readonly rubbed = new Map<string, { a: Vec; b: Vec }[]>();

  constructor(private readonly r: Renderer, private readonly assets: AssetStore, private readonly radius: number, private readonly whole: boolean) {}

  /** One step of the eraser. Returns the items, without the smudges that "Whole strokes" removed. */
  along(items: readonly Item[], a: Vec, b: Vec, blocked?: ReadonlySet<string>): readonly Item[] {
    const { radius, r } = this;
    const step = { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
    const near = items.filter((it): it is Smudged => isSmudged(it) && canSmudge(it) && !blocked?.has(it.id) && bboxIntersects(inflate(inkedBBox(it), radius), step));
    if (!near.length) return items;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / radius));
    const dabs = Array.from({ length: n }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / n, y: a.y + ((b.y - a.y) * (i + 1)) / n }));
    const gone = new Set<Item>();
    for (const it of near) {
      if (!dabs.some((p) => areaTouches(it.smudge, p, radius) && (!this.whole || solidAt(r, [it], p, radius)))) continue;
      if (this.whole) { gone.add(it); continue; }
      const path = this.rubbed.get(it.id) ?? [];
      this.rubbed.set(it.id, path);
      path.push({ a, b });
      const bitmap = r.wet.get(it.id) ?? this.assets.bitmap(it.src);
      if (!bitmap) continue;
      const canvas = bitmap instanceof HTMLCanvasElement ? bitmap : copyOf(bitmap);
      rub(canvas, it, a, b, radius);
      r.setWet(it.id, canvas);
    }
    return gone.size ? items.filter((it) => !gone.has(it)) : items;
  }

  get touched(): boolean {
    return this.rubbed.size > 0;
  }

  /** Store what is left of each smudge. */
  async finish(items: readonly Item[]): Promise<readonly Item[]> {
    const old = items.filter((it): it is Smudged => isSmudged(it) && this.rubbed.has(it.id));
    await this.assets.whenLoaded(old.map((it) => it.src));
    const next = new Map<Item, Item | null>();
    for (const it of old) {
      const bitmap = this.assets.bitmap(it.src);
      if (!bitmap) continue;
      const canvas = copyOf(bitmap);
      for (const { a, b } of this.rubbed.get(it.id)!) rub(canvas, it, a, b, this.radius);
      if (blank(canvas)) { next.set(it, null); continue; }
      const blob = await canvasBlob(canvas, "image/png");
      if (!blob) throw Error("The smudge could not be stored.");
      next.set(it, { ...it, src: (await this.assets.add(blob)).name });
    }
    return items.flatMap((it) => (next.has(it) ? (next.get(it) ?? []) : it));
  }

  free(): void {
    for (const id of this.rubbed.keys()) this.r.setWet(id, null);
  }
}

function blank(canvas: HTMLCanvasElement): boolean {
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] > 8) return false;
  return true;
}
