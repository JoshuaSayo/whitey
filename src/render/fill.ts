import { bboxIntersects, hitTest, inflate, isEmptyBBox, itemBBox, itemRotation, localBox, unionBBox } from "../model/geometry";
import { BEYOND, closedSpots, dropSpecks, findArea, FREE, freeCell, INK, lineDistance, looseDistance, outlineOf, SHUT, withoutLeaks, type Area, type Cells } from "../model/fill-area";
import { newId } from "../model/ids";
import { captureInPanel, insidePanel, isPanel } from "../model/masks";
import { MAX_CORNERS } from "../model/outline-shape";
import { isSmudged } from "../model/smudge";
import { canLabel } from "../model/shape-label";
import { frameState, isHidden, type BBox, type Item, type Panel, type ShapeItem, type StrokeItem, type Vec, type View } from "../model/types";
import { visibleWorldRect } from "../editor/camera";
import { clipPanel, panelPath } from "./masks";
import { strokePath, type Renderer } from "./renderer";
import { solidAt } from "./smudge";

// The fill bucket (D134): draws the lines around a tap into a grid, and turns the area
// found there (src/model/fill-area.ts) into a shape without a line, under the ink.

/** More cells take too long: four million took two seconds on a PC. */
const MAX_CELLS = 400_000;
/** Openings Whitey closes by itself, in screen pixels, the smallest that works first. */
const GAPS = [4, 7, 11, 16, 24];
/** Up to here an opening also ends the color when the area behind it is closed too, like a head and an ear. */
const DOORWAY = 11;
/** How far a tap on a line may be from the area it means, in screen pixels. */
const TAP_REACH = 8;
/** Specks smaller than this many square screen pixels are colored with the area around them. */
const SPECK = 9;

export type FillResult = { items: readonly Item[]; note?: string } | { problem: string };
/** More closed parts than this in one loop is a texture, not a drawing to color. */
const MAX_PARTS = 150;
const EMPTY_LOOP = "No closed part is all the way inside your loop. Draw it a little wider, or tap a part to fill it.";
const OPEN = "This area is open. Close the line around it, then tap again. If it is larger than the screen, zoom out first.";
const SMUDGED = "This part is smudged, so the bucket can’t change it. Rub it out with the eraser first, then fill it.";

interface Grid { box: BBox; cell: number; w: number; h: number }
interface Scene {
  /** The lines that can close the area. */
  lines: readonly Item[];
  /** The comic panel that was tapped, and the others around it. */
  panel?: Panel;
  others: readonly Panel[];
  /** The panel's own line is under the color, so the color stops beside it. */
  overPanel: boolean;
  /** What the color goes on top of, when that isn't the paper. */
  base?: Item;
}

const drawsLine = (it: Item) =>
  it.type === "stroke" ? !it.highlight : it.type === "shape" && it.width > 0 && !it.frame && !isPanel(it);
/** Filled with a solid color, by the bucket or from the Color menu. */
const isPainted = (it: Item): it is ShapeItem => canLabel(it) && !!it.paint && !it.fill;
/** Covers what is under it. The color goes on it only inside lines drawn on it, otherwise beneath it. */
const covers = (it: Item) =>
  !(it.type === "image" && it.smudge) && (["note", "image", "link", "table", "pose"].includes(it.type) || (it.type === "text" && !!it.letter && it.letter.kind !== "effect"));

function gridFor(box: BBox, zoom: number): Grid {
  const bw = box.maxX - box.minX, bh = box.maxY - box.minY;
  const cell = Math.max(0.5 / zoom, Math.sqrt((bw * bh) / MAX_CELLS));
  return { box, cell, w: Math.max(1, Math.ceil(bw / cell)), h: Math.max(1, Math.ceil(bh / cell)) };
}

/** One byte per cell: did `draw` color it? */
function stamp(g: Grid, draw: (ctx: CanvasRenderingContext2D) => void): (i: number) => boolean {
  const canvas = document.createElement("canvas");
  canvas.width = g.w;
  canvas.height = g.h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.setTransform(1 / g.cell, 0, 0, 1 / g.cell, -g.box.minX / g.cell, -g.box.minY / g.cell);
  draw(ctx);
  const { data } = ctx.getImageData(0, 0, g.w, g.h);
  return (i) => data[i * 4 + 3] > 100;
}

function turned(ctx: CanvasRenderingContext2D, it: Exclude<Item, StrokeItem>, draw: () => void): void {
  const { cx, cy } = localBox(it);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(itemRotation(it));
  ctx.translate(-cx, -cy);
  draw();
  ctx.restore();
}

/** A shape's own line or its inside, solid. */
const lineOnly = (s: ShapeItem, thinnest: number): ShapeItem =>
  ({ ...s, width: Math.max(s.width, thinnest), fill: false, paint: undefined, dash: undefined, opacity: undefined, label: undefined, shadow: undefined, cut: undefined });
const insideOnly = (s: ShapeItem): ShapeItem =>
  ({ ...s, sketch: undefined, width: 0, fill: false, paint: "#000000", opacity: undefined, label: undefined, shadow: undefined, cut: undefined });

function drawLine(r: Renderer, ctx: CanvasRenderingContext2D, it: Item, cell: number): void {
  if (it.type === "shape") r.drawItem(ctx, lineOnly(it, cell * 1.5));
  else if (it.type === "stroke") {
    // Dashes and textured brushes count as whole lines.
    // A smudged line still closes the area.
    const plain = it.dash || it.brush || it.cut || it.opacity !== undefined ? { ...it, dash: undefined, brush: undefined, opacity: undefined, cut: undefined } : it;
    r.drawItem(ctx, plain);
    // Tapered ends and faint spots are thinner than a cell. Half a cell more on each side closes them.
    ctx.save();
    const panel = it[frameState];
    if (panel && !it.bleed) clipPanel(ctx, panel);
    ctx.lineWidth = cell;
    ctx.stroke(strokePath(plain));
    ctx.restore();
  }
}

function cellsOf(r: Renderer, g: Grid, scene: Scene): Cells {
  const { panel, base } = scene;
  const at = new Uint8Array(g.w * g.h);
  const mark = (value: number, where: (i: number) => boolean) => {
    for (let i = 0; i < at.length; i++) if (where(i)) at[i] = value;
  };
  const fill = (p: Panel) => (ctx: CanvasRenderingContext2D) => turned(ctx, p, () => ctx.fill(panelPath(p)));
  const edge = (p: Panel) => (ctx: CanvasRenderingContext2D) => turned(ctx, p, () => {
    ctx.lineWidth = Math.max(p.width, g.cell * 1.5);
    ctx.stroke(panelPath(p));
  });
  mark(INK, stamp(g, (ctx) => {
    for (const it of scene.lines) if (bboxIntersects(itemBBox(it), g.box)) drawLine(r, ctx, it, g.cell);
  }));
  if (base) {
    const body = stamp(g, (ctx) => {
      if (base.type === "shape") r.drawItem(ctx, insideOnly(base));
      else if (base.type !== "stroke") turned(ctx, base, () => {
        const b = localBox(base);
        ctx.fillRect(b.cx - b.w / 2, b.cy - b.h / 2, b.w, b.h);
      });
    });
    mark(BEYOND, (i) => !body(i));
    if (isPainted(base) && base.width) mark(BEYOND, stamp(g, (ctx) => r.drawItem(ctx, lineOnly(base, 0))));
  }
  for (const p of scene.others) {
    if (!bboxIntersects(itemBBox(p), g.box)) continue;
    mark(SHUT, stamp(g, fill(p)));
    mark(INK, stamp(g, edge(p)));
  }
  if (panel) {
    if (panel.width) mark(scene.overPanel ? SHUT : INK, stamp(g, edge(panel)));
    const inside = stamp(g, fill(panel));
    mark(SHUT, (i) => !inside(i));
  }
  return { w: g.w, h: g.h, at };
}

interface Found { grid: Grid; cells: Cells; area: Area }

/** The area around the tap: closed as it is, else with small gaps closed, else where it ran out. */
function search(r: Renderer, g: Grid, scene: Scene, tap: Vec, zoom: number): { closed?: Found; open?: Found } | null {
  const px = 1 / (zoom * g.cell);
  const raw = cellsOf(r, g, scene);
  const x = Math.floor((tap.x - g.box.minX) / g.cell), y = Math.floor((tap.y - g.box.minY) / g.cell);
  const at = freeCell(raw, x, y, Math.ceil(TAP_REACH * px));
  if (at < 0) return null;
  const cells = dropSpecks(raw, at, SPECK * px * px);
  const found = (area: Area | null) => area ? { grid: g, cells, area } : undefined;
  const plain = findArea(cells, at)!;
  const dist = lineDistance(cells);
  if (plain.closed) {
    const widest = Math.max(0, ...scene.lines.map((it) => ("width" in it && it.width) || 0)) * zoom;
    const loose = looseDistance(cells, plain, Math.min(widest / 2, DOORWAY) * px + 2);
    for (const gap of GAPS) {
      if (gap > DOORWAY) break;
      const cut = gap * px, room = findArea(cells, at, cut, dist, loose);
      // Only between two real areas: a narrow strip stays in one piece.
      if (room && room.size < plain.size && room.cells.some((on, i) => on && dist[i] >= cut)) return { closed: found(room) };
    }
    return { closed: found(plain) };
  }
  for (const gap of GAPS) {
    const area = findArea(cells, at, gap * px, dist);
    if (!area) continue;
    for (const wider of GAPS.filter((other) => other > gap).reverse()) {
      const strict = findArea(cells, at, wider * px, dist);
      if (strict) return { closed: found(withoutLeaks(cells, area, strict, (wider * px) ** 2)), open: found(plain) };
    }
    return { closed: found(area), open: found(plain) };
  }
  return { open: found(plain) };
}

function boxOf(f: Found): BBox {
  const { w, h } = f.grid;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let i = 0; i < w * h; i++) if (f.area.cells[i]) {
    const x = i % w, y = (i - x) / w;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  const { box, cell } = f.grid;
  return { minX: box.minX + x0 * cell, minY: box.minY + y0 * cell, maxX: box.minX + x1 * cell, maxY: box.minY + y1 * cell };
}

/** Is this area, give or take, all of the shape's inside? */
function isWhole(r: Renderer, f: Found, s: ShapeItem, spare: number): boolean {
  const inside = stamp(f.grid, (ctx) => r.drawItem(ctx, insideOnly(s)));
  let rest = 0;
  f.cells.at.forEach((v, i) => { if (v === FREE && !f.area.cells[i] && inside(i)) rest++; });
  return rest <= f.area.size * spare;
}

function shapeFor(f: Found, color: string): ShapeItem | null {
  const { grid: g, area } = f;
  const p = outlineOf(area.cells, g.w, g.h, MAX_CORNERS);
  if (p.length < 3) return null;
  const xs = p.map((v) => v.x), ys = p.map((v) => v.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const part = (v: number) => Math.round(v * 1e5) / 1e5;
  return {
    id: newId("h"), type: "shape", kind: "free", color, width: 0, fill: false, paint: color,
    x1: g.box.minX + x0 * g.cell, y1: g.box.minY + y0 * g.cell,
    x2: g.box.minX + (x0 + w) * g.cell, y2: g.box.minY + (y0 + h) * g.cell,
    outline: { points: p.flatMap((v) => [part((v.x - x0) / w), part((v.y - y0) / h)]) },
  };
}

/**
 * Color the closed area at `tap`. `reachable` are the items she can work on now (all, or one frame's).
 * `further`: also look past the view when the area goes on there.
 */
export function fillAt(r: Renderer, items: readonly Item[], reachable: readonly Item[], view: View, vw: number, vh: number, tap: Vec, color: string, further = true): FillResult {
  const seen = reachable.filter((it) => !isHidden(it));
  // New color would go under the smudge, where she couldn't see it.
  if (solidAt(r, seen.filter(isSmudged), tap, 2 / view.zoom)) return { problem: SMUDGED };
  const panels = seen.filter(isPanel);
  const panel = panels.filter((p) => insidePanel(p, tap)).at(-1);
  const others = panels.filter((p) => p !== panel && !insidePanel(p, tap));
  // From the top down: the colored shape under the tap, or something that covers the paper there.
  const under = seen.map((it, index) => ({ it, index })).filter(({ it }) => (isPainted(it) || covers(it)) && hitTest(it, tap, 0)).reverse();

  for (const { it: base, index } of [...under, { it: undefined, index: -1 }]) {
    const scene: Scene = {
      lines: seen.slice(index + 1).filter(drawsLine), panel, others, base,
      overPanel: !!panel && seen.indexOf(panel) < index,
    };
    const found = lookAround(r, scene, view, vw, vh, tap, further);
    const area = found?.closed ?? found?.open;
    if (!area) continue;
    if (base && !isPainted(base) && !found!.closed) continue;

    const swap = (s: ShapeItem): FillResult => {
      if (s.locked) return { problem: "This is locked. Unlock it in Layers to change its color." };
      const { fill: _soft, ...rest } = s;
      return { items: items.map((it) => (it === s ? { ...rest, fill: false, paint: color } : it)) };
    };
    // Tapping a color again changes it, instead of piling up another shape.
    if (base && isPainted(base) && isWhole(r, area, base, 0.05)) return base.paint === color && !base.locked ? { items } : swap(base);
    if (!found!.closed && (!base || area.area.cut)) return { problem: OPEN };

    // A whole shape without anything beneath takes the color itself, so they stay together.
    const b = boxOf(area), near = 3 * area.grid.cell;
    const whole = seen.slice(index + 1).find((s): s is ShapeItem => {
      if (!canLabel(s) || !s.width || s.locked) return false;
      const q = inflate(itemBBox(s), -s.width / 2);
      const slack = near + s.width + Math.max(q.maxX - q.minX, q.maxY - q.minY) * 0.1;
      return Math.abs(q.minX - b.minX) < slack && Math.abs(q.minY - b.minY) < slack && Math.abs(q.maxX - b.maxX) < slack &&
        Math.abs(q.maxY - b.maxY) < slack && hitTest({ ...s, fill: true }, tap, 0) && isWhole(r, area, s, s.sketch ? 0.03 : 0.002) &&
        !seen.slice(index + 1, seen.indexOf(s)).some((it) => !isPanel(it) && !(it.type === "shape" && it.frame) && bboxIntersects(itemBBox(it), itemBBox(s)));
    });
    if (whole) return swap(whole);

    const shape = shapeFor(sharper(r, scene, area, b, tap, view.zoom), color);
    if (!shape) return { problem: OPEN };
    const place = base ? items.indexOf(base) + 1 : 0;
    return { items: [...items.slice(0, place), captureInPanel(reachable, shape, tap), ...items.slice(place)] };
  }
  return { problem: OPEN };
}

/** Color every closed area that is all the way inside `loop` (x, y, x, y, …), each as if it was tapped. */
export function fillInside(r: Renderer, items: readonly Item[], reachable: readonly Item[], zoom: number, loop: readonly number[], color: string): FillResult {
  const xs = loop.filter((_, i) => i % 2 === 0), ys = loop.filter((_, i) => i % 2 === 1);
  const min = (v: readonly number[]) => v.reduce((a, b) => Math.min(a, b)), max = (v: readonly number[]) => v.reduce((a, b) => Math.max(a, b));
  const box: BBox = { minX: min(xs), minY: min(ys), maxX: max(xs), maxY: max(ys) };
  const g = gridFor(inflate(box, 2 / zoom), zoom), px = 1 / (zoom * g.cell);
  const seen = reachable.filter((it) => !isHidden(it));
  const lines = seen.filter((it) => drawsLine(it) && bboxIntersects(itemBBox(it), g.box));
  const edges = seen.filter(isPanel).filter((p) => bboxIntersects(itemBBox(p), g.box));
  const cells = cellsOf(r, g, { lines, others: [], overPanel: false });
  const mark = (value: number, where: (i: number) => boolean) => { for (let i = 0; i < cells.at.length; i++) if (where(i)) cells.at[i] = value; };
  if (edges.length) mark(INK, stamp(g, (ctx) => {
    for (const p of edges) turned(ctx, p, () => { ctx.lineWidth = Math.max(p.width, g.cell * 1.5); ctx.stroke(panelPath(p)); });
  }));
  const inside = stamp(g, (ctx) => {
    ctx.beginPath();
    for (let i = 0; i < loop.length; i += 2) ctx.lineTo(loop[i], loop[i + 1]);
    ctx.fill();
  });
  mark(BEYOND, (i) => !inside(i));

  const spots = closedSpots(cells, GAPS.map((gap) => gap * px), lineDistance(cells), SPECK * px * px);
  let now = items, work = reachable, problem = EMPTY_LOOP, filled = false;
  for (const s of spots.slice(0, MAX_PARTS)) {
    const x = s.at % g.w, y = (s.at - x) / g.w;
    // A window just around this part is enough to look at, and quick.
    const margin = (s.gap ? 40 : 6) / zoom, w = (s.x1 - s.x0 + 1) * g.cell + 2 * margin, h = (s.y1 - s.y0 + 1) * g.cell + 2 * margin;
    const view = { x: g.box.minX + s.x0 * g.cell - margin, y: g.box.minY + s.y0 * g.cell - margin, zoom };
    const res = fillAt(r, now, work, view, w * zoom, h * zoom, { x: g.box.minX + (x + 0.5) * g.cell, y: g.box.minY + (y + 0.5) * g.cell }, color, false);
    if ("problem" in res) {
      if (res.problem !== OPEN) problem = res.problem;
      continue;
    }
    const before = new Set(now), ids = new Set(now.map((it) => it.id));
    const changed = res.items.filter((it) => !before.has(it));
    // Part of something larger that goes on outside the loop.
    if (changed.some((it) => { const b = itemBBox(it); return b.minX < g.box.minX || b.minY < g.box.minY || b.maxX > g.box.maxX || b.maxY > g.box.maxY; })) continue;
    const mine = new Set(work.map((it) => it.id));
    now = res.items;
    work = now.filter((it) => mine.has(it.id) || !ids.has(it.id));
    filled = true;
  }
  return filled ? { items: now, note: spots.length > MAX_PARTS ? `Filled the ${MAX_PARTS} largest parts in your loop. Tap or circle the rest.` : undefined } : { problem };
}

/** Search what is on the screen, then further out when the area goes on beyond it. */
function lookAround(r: Renderer, scene: Scene, view: View, vw: number, vh: number, tap: Vec, further: boolean) {
  const screen = visibleWorldRect(view, vw, vh);
  const margin = 40 / view.zoom;
  // Nothing can close the area beyond the outermost lines.
  let content = scene.base ? itemBBox(scene.base) : scene.panel ? itemBBox(scene.panel) : undefined;
  if (!content) {
    content = [...scene.lines, ...scene.others].reduce((b, it) => unionBBox(b, itemBBox(it)), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
    if (isEmptyBBox(content)) return null;
  }
  content = inflate(content, margin);
  let best: ReturnType<typeof search> = null, last = "";
  for (const out of further ? [0, Math.max(vw, vh) / view.zoom] : [0]) {
    const s = inflate(screen, out);
    const box = {
      minX: Math.max(s.minX, content.minX), minY: Math.max(s.minY, content.minY),
      maxX: Math.min(s.maxX, content.maxX), maxY: Math.min(s.maxY, content.maxY),
    };
    if (box.minX >= box.maxX || box.minY >= box.maxY || JSON.stringify(box) === last) continue;
    last = JSON.stringify(box);
    const found = search(r, gridFor(box, view.zoom), scene, tap, view.zoom);
    // `open` too means that a gap had to be closed. Lines beyond the screen may close it without.
    if (found?.closed && (!found.open || !best?.closed)) best = found;
    else if (!best?.closed) best = found ?? best;
    if (!best?.open?.area.cut) break;
  }
  return best;
}

/** The same area again with smaller cells, when it takes up only a part of the grid. */
function sharper(r: Renderer, scene: Scene, f: Found, b: BBox, tap: Vec, zoom: number): Found {
  const g = gridFor(inflate(b, 30 / zoom), zoom);
  if (g.cell > f.grid.cell * 0.75) return f;
  const again = search(r, g, scene, tap, zoom);
  const better = f.area.closed ? again?.closed : again?.open;
  // At another size a gap can look different. The answer she'd see first is the one to keep.
  return better && Math.abs(better.area.size * g.cell ** 2 / (f.area.size * f.grid.cell ** 2) - 1) < 0.15 ? better : f;
}
