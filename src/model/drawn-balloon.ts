// From a drawn line or a closed shape to the outline of a balloon. Pure: no DOM.

import { isBoardFrame } from "./board-frames";
import { isPanel } from "./masks";
import { shapeVertices } from "./geometry";
import { curveThrough } from "./outline-shape";
import { ownRoom } from "./own-balloon";
import { simplify } from "./straighten";
import type { BBox, Item, OwnBalloon, ShapeItem, StrokeItem, Vec } from "./types";

export interface DrawnBalloon {
  own: OwnBalloon;
  box: BBox;
}

const MAX_SAMPLES = 400;
const MAX_POINTS = 240;
/** Ends further apart than this part of the drawing's size mean it was left open. */
const MOST_GAP = 0.2;

function bounds(p: readonly Vec[]): BBox {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const { x, y } of p) {
    b.minX = Math.min(b.minX, x);
    b.minY = Math.min(b.minY, y);
    b.maxX = Math.max(b.maxX, x);
    b.maxY = Math.max(b.maxY, y);
  }
  return b;
}
const sizeOf = (b: BBox) => Math.max(b.maxX - b.minX, b.maxY - b.minY);

/** The line without what sticks out where its ends meet, or null when they don't meet. */
function joinEnds(line: readonly Vec[], anyGap: boolean): Vec[] | null {
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y));
  const total = along[line.length - 1], size = sizeOf(bounds(line));
  if (!total) return null;
  let best = Infinity, gap = Infinity, from = 0, to = line.length - 1;
  for (let i = 0; along[i] <= total / 4; i++)
    for (let j = line.length - 1; along[j] >= (total * 3) / 4; j--) {
      const d = Math.hypot(line[i].x - line[j].x, line[i].y - line[j].y);
      const cost = d + 0.05 * (along[i] + total - along[j]);
      if (cost < best) [best, gap, from, to] = [cost, d, i, j];
    }
  return anyGap || gap <= MOST_GAP * size ? line.slice(from, to + 1) : null;
}

function fromOutline(corners: readonly Vec[]): DrawnBalloon | null {
  const box = bounds(corners), size = sizeOf(box), w = box.maxX - box.minX, h = box.maxY - box.minY;
  if (!(Math.min(w, h) > 0.1 * size)) return null;
  let eps = size * 0.002, line = simplify(corners, eps);
  while (line.length > MAX_POINTS) line = simplify(corners, (eps *= 1.6));
  const part = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1e4) / 1e4));
  const own = { points: line.flatMap((p) => [part((p.x - box.minX) / w), part((p.y - box.minY) / h)]), tall: h / w };
  return line.length > 2 && ownRoom(own) ? { own, box } : null;
}

/** A freehand line as a balloon. With `anyGap` its ends are joined however far apart they are. */
export function balloonFromLine(points: readonly Vec[], anyGap = false): DrawnBalloon | null {
  const every = Math.ceil(points.length / MAX_SAMPLES);
  const line = points.filter((_, i) => i % every === 0 || i === points.length - 1).filter((p, i, all) => !i || p.x !== all[i - 1].x || p.y !== all[i - 1].y);
  if (line.length < 4) return null;
  const joined = joinEnds(line, anyGap);
  // A quick drag leaves few points, and ink is drawn as a curve through them.
  return joined && joined.length > 3 ? fromOutline(curveThrough([...joined, joined[0]], 4).slice(0, -1)) : null;
}

export type BalloonSource = StrokeItem | ShapeItem;

const found = new WeakMap<Item, DrawnBalloon | null>();

/** Pen lines and ordinary closed shapes that can become a balloon. Highlighter, panels and frames can't. */
export function balloonFrom(it: Item): DrawnBalloon | null {
  // The selection bar asks again each time it is drawn.
  let balloon = found.get(it);
  if (balloon === undefined) found.set(it, (balloon = traced(it)));
  return balloon;
}

function traced(it: Item): DrawnBalloon | null {
  if (it.type === "stroke") {
    if (it.highlight) return null;
    const points: Vec[] = [];
    for (let i = 0; i < it.points.length; i += 3) points.push({ x: it.points[i], y: it.points[i + 1] });
    return balloonFromLine(points);
  }
  if (it.type !== "shape" || it.kind === "line" || it.kind === "arrow" || isPanel(it) || isBoardFrame(it)) return null;
  const { x1, y1, x2, y2 } = it, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  if (it.kind === "ellipse")
    return fromOutline(Array.from({ length: 96 }, (_, i) => ({ x: cx + ((x2 - x1) / 2) * Math.cos((i * Math.PI) / 48), y: cy + ((y2 - y1) / 2) * Math.sin((i * Math.PI) / 48) })));
  return fromOutline(shapeVertices(it) ?? [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }]);
}
