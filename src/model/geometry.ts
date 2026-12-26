import { brushReach } from "./brushes";
import { carryCuts, cutAway } from "./cut";
import { outlineVertices } from "./outline-shape";
import { minCol } from "./table";
import { GLOW, lettered, hasTail, tailTip } from "./lettering";
import { inCrop, insidePanel, isPanel, withinMask } from "./masks";
import { frameState, isHidden } from "./types";
import { connectorBounds, connectorPath } from "./connector-path";
import type { BBox, ImageItem, PoseItem, Item, LinkItem, NoteItem, ShapeItem, StrokeItem, TableItem, TextItem, Vec } from "./types";

/** Items that are a plain box: notes, pictures, text layers and link cards. */
export type BoxItem = TableItem | PoseItem | NoteItem | ImageItem | TextItem | LinkItem;

export const emptyBBox = (): BBox => ({
  minX: Infinity,
  minY: Infinity,
  maxX: -Infinity,
  maxY: -Infinity,
});

export function isEmptyBBox(b: BBox): boolean {
  return !(b.minX <= b.maxX && b.minY <= b.maxY);
}

export function unionBBox(a: BBox, b: BBox): BBox {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

export function bboxIntersects(a: BBox, b: BBox): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function inflate(b: BBox, d: number): BBox {
  return { minX: b.minX - d, minY: b.minY - d, maxX: b.maxX + d, maxY: b.maxY + d };
}

// ----- turning (rotation) ---------------------------------------------------

/** Rotate point (x, y) by `a` radians around (cx, cy). */
export function rotatePoint(x: number, y: number, cx: number, cy: number, a: number): Vec {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
}

/** An angle in (-π, π]. */
export function normalizeAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r <= -Math.PI) r += Math.PI * 2;
  if (r > Math.PI) r -= Math.PI * 2;
  return r;
}

/** How far an item is turned (radians); 0 for strokes, lines and arrows, which turn their points instead. */
export function itemRotation(item: Item): number {
  return "rot" in item && item.rot ? item.rot : 0;
}

/** The item's own unturned box (notes, pictures, text, rectangles and ellipses). */
export function localBox(item: BoxItem | ShapeItem): { cx: number; cy: number; w: number; h: number } {
  if (item.type === "shape") {
    const w = Math.abs(item.x2 - item.x1);
    const h = Math.abs(item.y2 - item.y1);
    return { cx: (item.x1 + item.x2) / 2, cy: (item.y1 + item.y2) / 2, w, h };
  }
  return { cx: item.x + item.w / 2, cy: item.y + item.h / 2, w: item.w, h: item.h };
}

/** Item with its turn taken away, and point `p` moved into that item's unturned frame. */
function unturned(item: Item, p: Vec): { item: Item; p: Vec } {
  const rot = itemRotation(item);
  if (!rot || item.type === "stroke") return { item, p };
  const { cx, cy } = localBox(item as BoxItem | ShapeItem);
  const { rot: _r, ...rest } = item as BoxItem | ShapeItem;
  return { item: rest as Item, p: rotatePoint(p.x, p.y, cx, cy, -rot) };
}

const withRot = <T extends object>(obj: T, rot: number): T => {
  const r = normalizeAngle(rot);
  const { rot: _old, ...rest } = obj as T & { rot?: number };
  return (Math.abs(r) < 1e-6 ? rest : { ...rest, rot: r }) as T;
};

/**
 * Turn an item by `a` radians around (px, py). Strokes, lines and arrows turn their
 * points; boxes (notes, pictures, text, rectangles, ellipses) move their center and
 * remember the turn in `rot`.
 */
export function rotateItem(item: Item, px: number, py: number, a: number): Item {
  if (a === 0) return item;
  const c = Math.cos(a), s = Math.sin(a);
  return carryCuts(item, turnItem(item, px, py, a), (x, y) => px + (x - px) * c - (y - py) * s, (x, y) => py + (x - px) * s + (y - py) * c);
}

function turnItem(item: Item, px: number, py: number, a: number): Item {
  switch (item.type) {
    case "stroke": {
      const pts = item.points.slice();
      const c = Math.cos(a);
      const s = Math.sin(a);
      for (let i = 0; i < pts.length; i += 3) {
        const dx = pts[i] - px;
        const dy = pts[i + 1] - py;
        pts[i] = px + dx * c - dy * s;
        pts[i + 1] = py + dx * s + dy * c;
      }
      return { ...item, points: pts };
    }
    case "shape": {
      if (item.kind === "line" || item.kind === "arrow") {
        const p1 = rotatePoint(item.x1, item.y1, px, py, a);
        const p2 = rotatePoint(item.x2, item.y2, px, py, a);
        return { ...item, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
      }
      const { cx, cy, w, h } = localBox(item);
      const c = rotatePoint(cx, cy, px, py, a);
      return withRot({ ...item, x1: c.x - w / 2, y1: c.y - h / 2, x2: c.x + w / 2, y2: c.y + h / 2 }, itemRotation(item) + a);
    }
    case "note":
    case "table":
    case "pose":
    case "image":
    case "link":
    case "text": {
      const c = rotatePoint(item.x + item.w / 2, item.y + item.h / 2, px, py, a);
      return withRot({ ...item, x: c.x - item.w / 2, y: c.y - item.h / 2 }, itemRotation(item) + a);
    }
  }
}

/** Axis-aligned bounds of a w × h box centered at (cx, cy) and turned by `rot`. */
function turnedBoxBBox(cx: number, cy: number, w: number, h: number, rot: number): BBox {
  const c = Math.abs(Math.cos(rot));
  const s = Math.abs(Math.sin(rot));
  const hw = (w * c + h * s) / 2;
  const hh = (w * s + h * c) / 2;
  return { minX: cx - hw, minY: cy - hh, maxX: cx + hw, maxY: cy + hh };
}

const bboxCache = new WeakMap<Item, BBox>();

// The extra drawing margin does not grow with the artwork.
function fixedMargin(item: StrokeItem | ShapeItem): number {
  return item.type === "shape" && item.kind === "arrow" && !item.connector ? 6 : 1;
}

export function resizeBounds(item: Item): BBox {
  const b = itemBBox(item);
  return item.type === "stroke" || item.type === "shape" ? inflate(b, -fixedMargin(item)) : b;
}

/** Visual bounds of an item, including stroke thickness. Cached per (immutable) item. */
export function itemBBox(item: Item): BBox {
  const cached = bboxCache.get(item);
  if (cached) return cached;
  let b: BBox;
  switch (item.type) {
    case "stroke": {
      b = emptyBBox();
      const p = item.points;
      for (let i = 0; i < p.length; i += 3) {
        if (p[i] < b.minX) b.minX = p[i];
        if (p[i] > b.maxX) b.maxX = p[i];
        if (p[i + 1] < b.minY) b.minY = p[i + 1];
        if (p[i + 1] > b.maxY) b.maxY = p[i + 1];
      }
      b = inflate(b, item.width * (0.5 + brushReach(item.brush)) + fixedMargin(item));
      break;
    }
    case "shape": {
      if (item.connector) {
        b = inflate(connectorBounds(item), item.width / 2 + fixedMargin(item));
        break;
      }
      const pad = item.width / 2 + (item.kind === "arrow" ? item.width * 3 : 0) + fixedMargin(item);
      const rot = itemRotation(item);
      if (rot) {
        const { cx, cy, w, h } = localBox(item);
        if (item.kind === "ellipse") {
          // Exact bounds of a turned ellipse.
          const a = w / 2;
          const e = h / 2;
          const c = Math.cos(rot);
          const s = Math.sin(rot);
          const hw = Math.sqrt(a * a * c * c + e * e * s * s);
          const hh = Math.sqrt(a * a * s * s + e * e * c * c);
          b = inflate({ minX: cx - hw, minY: cy - hh, maxX: cx + hw, maxY: cy + hh }, pad);
        } else b = inflate(turnedBoxBBox(cx, cy, w, h, rot), pad);
        break;
      }
      b = inflate(
        {
          minX: Math.min(item.x1, item.x2),
          minY: Math.min(item.y1, item.y2),
          maxX: Math.max(item.x1, item.x2),
          maxY: Math.max(item.y1, item.y2),
        },
        pad,
      );
      break;
    }
    case "note":
    case "table":
    case "pose":
    case "image":
    case "link":
    case "text": {
      const rot = itemRotation(item);
      b = rot
        ? turnedBoxBBox(item.x + item.w / 2, item.y + item.h / 2, item.w, item.h, rot)
        : { minX: item.x, minY: item.y, maxX: item.x + item.w, maxY: item.y + item.h };
      break;
    }
  }
  if(lettered(item)){
    const pad=item.fontSize*(item.letter.border/200+item.letter.offset/100+(item.letter.kind==="thought"?.2:item.letter.kind==="system"?GLOW:0));
    if(hasTail(item.letter)){
      const {x,y}=tailTip(item);
      b=unionBBox(b,{minX:x,minY:y,maxX:x,maxY:y});
    }
    b=inflate(b,pad);
  }
  bboxCache.set(item, b);
  return b;
}

export function itemsBBox(items: Iterable<Item>, bounds = itemBBox): BBox {
  let b = emptyBBox();
  for (const it of items) b = unionBBox(b, bounds(it));
  return b;
}

export function distToSegmentSq(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const x = a.x + t * dx - p.x;
  const y = a.y + t * dy - p.y;
  return x * x + y * y;
}

/** Ray-casting point-in-polygon test. `poly` is a flat [x0,y0,x1,y1,...] list. */
export function pointInPolygon(x: number, y: number, poly: number[]): boolean {
  let inside = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2];
    const yi = poly[i * 2 + 1];
    const xj = poly[j * 2];
    const yj = poly[j * 2 + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Representative sample points of an item, used for lasso selection (and snapping outlines). */
export function samplePoints(item: Item): Vec[] {
  if (item.type === "image" && item.smudge) {
    const at = item.smudge.flatMap((l) => l.flatMap((x, i) => (i % 2 ? [] : [{ x, y: l[i + 1] }])));
    const step = Math.max(1, Math.floor(at.length / 64));
    return at.filter((_, i) => i % step === 0);
  }
  const rot = itemRotation(item);
  if (rot && item.type !== "stroke") {
    const { cx, cy } = localBox(item as BoxItem | ShapeItem);
    const { item: flat } = unturned(item, { x: 0, y: 0 });
    return samplePoints(flat).map((p) => rotatePoint(p.x, p.y, cx, cy, rot));
  }
  switch (item.type) {
    case "stroke": {
      const out: Vec[] = [];
      const p = item.points;
      const n = p.length / 3;
      const step = Math.max(1, Math.floor(n / 64));
      for (let i = 0; i < n; i += step) out.push({ x: p[i * 3], y: p[i * 3 + 1] });
      out.push({ x: p[(n - 1) * 3], y: p[(n - 1) * 3 + 1] });
      return out;
    }
    case "shape": {
      if (item.connector) {
        const { points } = connectorPath(item);
        if (item.connector.route === "curved") return points;
        const out = [points[0]];
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1], b = points[i];
          for (let t = 0.125; t <= 1; t += 0.125)
            out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
        return out;
      }
      const { x1, y1, x2, y2 } = item;
      if (item.kind === "line" || item.kind === "arrow") {
        const out: Vec[] = [];
        for (let t = 0; t <= 1.0001; t += 0.125) out.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t });
        return out;
      }
      const vertices = shapeVertices(item);
      if (vertices) return vertices.flatMap((a,i) => {
        const b = vertices[(i+1)%vertices.length];
        return [a, {x:(a.x+b.x)/2,y:(a.y+b.y)/2}];
      });
      if (item.kind === "ellipse") {
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2;
        const rx = Math.abs(x2 - x1) / 2;
        const ry = Math.abs(y2 - y1) / 2;
        const out: Vec[] = [];
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) out.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
        return out;
      }
      return [
        { x: x1, y: y1 },
        { x: x2, y: y1 },
        { x: x2, y: y2 },
        { x: x1, y: y2 },
        { x: (x1 + x2) / 2, y: y1 },
        { x: (x1 + x2) / 2, y: y2 },
        { x: x1, y: (y1 + y2) / 2 },
        { x: x2, y: (y1 + y2) / 2 },
      ];
    }
    case "note":
    case "table":
    case "pose":
    case "image":
    case "link":
    case "text":
      return [
        { x: item.x, y: item.y },
        { x: item.x + item.w, y: item.y },
        { x: item.x + item.w, y: item.y + item.h },
        { x: item.x, y: item.y + item.h },
        { x: item.x + item.w / 2, y: item.y + item.h / 2 },
      ];
  }
}

/**
 * Lasso rule: an item is selected when at least `threshold` of its sample points
 * fall inside the lasso polygon. 0.75 tolerates slightly sloppy loops around handwriting.
 */
export function itemInLasso(item: Item, poly: number[], threshold = 0.75): boolean {
  if (poly.length < 6) return false;
  const pts = samplePoints(item);
  let inside = 0;
  for (const p of pts) if (pointInPolygon(p.x, p.y, poly)) inside++;
  return inside / pts.length >= threshold;
}

function strokeHit(s: StrokeItem, p: Vec, tol: number): boolean {
  const r = s.width / 2 + tol;
  const r2 = r * r;
  const pts = s.points;
  if (pts.length === 3) {
    const dx = pts[0] - p.x;
    const dy = pts[1] - p.y;
    return dx * dx + dy * dy <= r2;
  }
  for (let i = 0; i + 3 < pts.length; i += 3) {
    if (distToSegmentSq(p, { x: pts[i], y: pts[i + 1] }, { x: pts[i + 3], y: pts[i + 4] }) <= r2) return true;
  }
  return false;
}

/** Unrotated polygon vertices shared by selection, canvas and SVG. */
export function shapeVertices(s: ShapeItem): Vec[] | undefined {
  if (s.outline) return outlineVertices(s, s.outline);
  if (s.kind !== "diamond" && s.kind !== "triangle") return;
  const {cx,cy,w,h} = localBox(s);
  const apex = { x:cx, y:cy-h/2 };
  return s.kind === "diamond"
    ? [apex, {x:cx+w/2,y:cy}, {x:cx,y:cy+h/2}, {x:cx-w/2,y:cy}]
    : [apex, {x:cx+w/2,y:cy+h/2}, {x:cx-w/2,y:cy+h/2}];
}

function shapeHit(s: ShapeItem, p: Vec, tol: number): boolean {
  const r = s.width / 2 + tol;
  const { x1, y1, x2, y2 } = s;
  if (s.connector) {
    const { points, label, heads } = connectorPath(s);
    if (label && bboxContainsPoint(inflate(label, tol), p)) return true;
    return [points, ...heads].some(path =>
      path.some((v, i) => i > 0 && distToSegmentSq(p, path[i - 1], v) <= r * r));
  }
  if (s.kind === "line" || s.kind === "arrow") return distToSegmentSq(p, { x: x1, y: y1 }, { x: x2, y: y2 }) <= r * r;
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  const vertices = shapeVertices(s);
  if (vertices) {
    if ((s.label || s.fill || s.paint) && pointInPolygon(p.x, p.y, vertices.flatMap(v => [v.x, v.y]))) return true;
    return vertices.some((v, i) => distToSegmentSq(p, v, vertices[(i+1)%vertices.length]) <= r*r);
  }
  if (s.kind === "rect") {
    const inside = p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
    if (s.frame && inside && p.y < minY + 32) return true;
    if ((s.fill || s.paint || s.label) && inside) return true;
    const outer = p.x >= minX - r && p.x <= maxX + r && p.y >= minY - r && p.y <= maxY + r;
    const inner = p.x > minX + r && p.x < maxX - r && p.y > minY + r && p.y < maxY - r;
    return outer && !inner;
  }
  // ellipse
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = Math.max((maxX - minX) / 2, 0.001);
  const ry = Math.max((maxY - minY) / 2, 0.001);
  const nx = (p.x - cx) / rx;
  const ny = (p.y - cy) / ry;
  const d = Math.sqrt(nx * nx + ny * ny);
  if ((s.fill || s.paint || s.label) && d <= 1) return true;
  // approximate distance to outline in world units
  return Math.abs(d - 1) * Math.min(rx, ry) <= r;
}

function boxHit(n: BoxItem, p: Vec, tol: number): boolean {
  return p.x >= n.x - tol && p.x <= n.x + n.w + tol && p.y >= n.y - tol && p.y <= n.y + n.h + tol;
}

/** Does point `p` (world) touch the item, with a tolerance in world units? */
export function hitTest(item: Item, p: Vec, tol: number): boolean {
  if (!withinMask(item, p) || !bboxContainsPoint(inflate(itemBBox(item), tol), p) || cutAway(item, p.x, p.y)) return false;
  if (isPanel(item)) {
    const d = item.width / 2 + tol;
    return insidePanel(item, p, d) && (item.fill || !insidePanel(item, p, -d));
  }
  if (itemRotation(item)) {
    const u = unturned(item, p);
    return hitTest({ ...u.item, panelId: undefined, cut: undefined, ...(u.item.type === "image" ? { smudge: undefined } : {}) } as Item, u.p, tol);
  }
  switch (item.type) {
    case "stroke":
      return strokeHit(item, p, tol);
    case "shape":
      return shapeHit(item, p, tol);
    case "note":
    case "table":
    case "pose":
    case "image":
    case "link":
    case "text":
      return boxHit(item, p, tol) && (item.type !== "image" || inCrop(item, p));
  }
}

export function bboxContainsPoint(b: BBox, p: Vec): boolean {
  return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
}

/** Can she pick (select, move, erase) this item on the board? Hidden and locked layers can't be. */
export function isPickable(item: Item): boolean {
  return !isHidden(item) && !item.locked;
}

/** Topmost item under a point that she can pick (hidden and locked layers are skipped), or undefined. */
export function topItemAt(items: readonly Item[], p: Vec, tol: number): Item | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (!isPickable(it) || !hitTest(it, p, tol)) continue;
    // Let the user grab the frame even where its own artwork covers the edge.
    const parent = it[frameState];
    if (parent && isPickable(parent) && !insidePanel(parent, p, -tol - parent.width/2)
      && insidePanel(parent, p, tol + parent.width/2)) return parent;
    return it;
  }
  return undefined;
}

/** Are there words to read under a point, locked ones included? */
export function wordsAt(items: readonly Item[], p: Vec): boolean {
  return items.some((it) => !isHidden(it) &&
    (it.type === "shape" ? !!it.label && hitTest({ ...it, fill: true }, p, 0)
      : (it.type === "note" || it.type === "text" || it.type === "table" || it.type === "link") && hitTest(it, p, 0)));
}

/** Items that are drawn on the board (everything but hidden layers). */
export function visibleItems(items: readonly Item[]): readonly Item[] {
  return items.some((i) => isHidden(i)) ? items.filter((i) => !isHidden(i)) : items;
}

export function translateItem(item: Item, dx: number, dy: number): Item {
  if (dx === 0 && dy === 0) return item;
  return carryCuts(item, shiftItem(item, dx, dy), (x) => x + dx, (_, y) => y + dy);
}

function shiftItem(item: Item, dx: number, dy: number): Item {
  switch (item.type) {
    case "stroke": {
      const pts = item.points.slice();
      for (let i = 0; i < pts.length; i += 3) {
        pts[i] += dx;
        pts[i + 1] += dy;
      }
      return { ...item, points: pts };
    }
    case "shape":
      return { ...item, x1: item.x1 + dx, y1: item.y1 + dy, x2: item.x2 + dx, y2: item.y2 + dy };
    case "note":
    case "table":
    case "pose":
    case "image":
    case "link":
    case "text":
      return { ...item, x: item.x + dx, y: item.y + dy };
  }
}

const MIN_NOTE = { w: 40, h: 30, font: 4 };
const MIN_TEXT = { side: 8, font: 2 };
const MIN_TABLE_FONT = 2;
const MIN_MEDIA = 4;

/** Stop a proportional resize before one box in the group would distort. */
export function minimumGroupScale(items: Iterable<Item>): number {
  let min = 0;
  for (const item of items) {
    if (item.type === "note") min = Math.max(min, MIN_NOTE.w / item.w, MIN_NOTE.h / item.h, MIN_NOTE.font / item.fontSize);
    // The renderer fits text height to its lines after scaling.
    else if (item.type === "text") min = Math.max(min, MIN_TEXT.side / item.w, MIN_TEXT.font / item.fontSize);
    else if (item.type === "table") min = Math.max(min, MIN_TABLE_FONT / item.fontSize);
    else if (item.type === "pose" || item.type === "image" || item.type === "link")
      min = Math.max(min, MIN_MEDIA / item.w, MIN_MEDIA / item.h);
  }
  return Math.min(min, 1);
}

/** Project a side drag onto a sticky note's own axes. The opposite handle
 * stays in place even when a minimum dimension limits how far it can shrink. */
export function resizeNoteSide(note: NoteItem, side: "n" | "s" | "e" | "w", distance: number): NoteItem {
  const horizontal = side === "e" || side === "w";
  const a = note.rot ?? 0;
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const u = horizontal ? c : s, v = horizontal ? s : c;
  const dw = Math.max(MIN_NOTE.w - note.w, distance * u);
  const dh = Math.max(MIN_NOTE.h - note.h, distance * v);
  const travel = (side === "w" || side === "n" ? -1 : 1) * (u * dw + v * dh);
  return {
    ...note,
    w: note.w + dw,
    h: note.h + dh,
    x: note.x + ((horizontal ? travel : 0) - dw) / 2,
    y: note.y + ((horizontal ? 0 : travel) - dh) / 2,
  };
}

/**
 * Scale an item about an anchor point. `reflow` keeps the font size of notes and
 * text layers (resizing a single one gives its text more room); otherwise text
 * scales with the selection. A text layer's height is refitted by the caller.
 */
export function scaleItem(item: Item, ax: number, ay: number, sx: number, sy: number, reflow = false): Item {
  return carryCuts(item, resizeItem(item, ax, ay, sx, sy, reflow), (x) => ax + (x - ax) * sx, (_, y) => ay + (y - ay) * sy);
}

function resizeItem(item: Item, ax: number, ay: number, sx: number, sy: number, reflow: boolean): Item {
  const tx = (x: number) => ax + (x - ax) * sx;
  const ty = (y: number) => ay + (y - ay) * sy;
  const k = Math.sqrt(Math.abs(sx * sy));
  const rot = itemRotation(item);
  if (rot && item.type !== "stroke") return scaleTurned(item as BoxItem | ShapeItem, tx, ty, sx, sy, k, rot, reflow);
  switch (item.type) {
    case "stroke": {
      const pts = item.points.slice();
      for (let i = 0; i < pts.length; i += 3) {
        pts[i] = tx(pts[i]);
        pts[i + 1] = ty(pts[i + 1]);
      }
      return { ...item, points: pts, width: Math.max(0.5, item.width * k) };
    }
    case "shape":
      return {
        ...item,
        x1: tx(item.x1),
        y1: ty(item.y1),
        x2: tx(item.x2),
        y2: ty(item.y2),
        width: item.width === 0 ? 0 : Math.max(0.5, item.width * k),
      };
    case "note": {
      const xA = tx(item.x);
      const xB = tx(item.x + item.w);
      const yA = ty(item.y);
      const yB = ty(item.y + item.h);
      return {
        ...item,
        x: Math.min(xA, xB),
        y: Math.min(yA, yB),
        w: Math.max(MIN_NOTE.w, Math.abs(xB - xA)),
        h: Math.max(MIN_NOTE.h, Math.abs(yB - yA)),
        fontSize: reflow ? item.fontSize : Math.max(MIN_NOTE.font, item.fontSize * k),
      };
    }
    case "table": {
      const { x, y } = scaleBox(item, tx, ty, MIN_TABLE_FONT);
      return scaleTable(item, x, y, Math.abs(sx), Math.abs(sy), reflow ? 1 : k);
    }
    case "pose":
    case "image":
    case "link": {
      const r = scaleBox(item, tx, ty, MIN_MEDIA);
      return { ...item, ...r };
    }
    case "text": {
      const r = scaleBox(item, tx, ty, MIN_TEXT.side);
      return { ...item, ...r, fontSize: reflow ? item.fontSize : Math.max(MIN_TEXT.font, item.fontSize * k) };
    }
  }
}

/** Columns and rows change with the box. Words, and the lines with them, change by `k`. Rows are refitted by the caller. */
function scaleTable(t: TableItem, x: number, y: number, sx: number, sy: number, k: number): TableItem {
  const fontSize = Math.max(Math.min(MIN_TABLE_FONT, t.fontSize), t.fontSize * k);
  const least = Math.min(minCol(fontSize), Math.min(...t.cols) * k);
  const cols = t.cols.map((v) => Math.max(least, v * sx)), rows = t.rows.map((v) => v * sy);
  return {
    ...t, x, y, cols, rows, fontSize, width: t.width * (fontSize / t.fontSize),
    w: cols.reduce((a, b) => a + b), h: rows.reduce((a, b) => a + b),
  };
}

function scaleBox(item: BoxItem, tx: (x: number) => number, ty: (y: number) => number, min: number) {
  const xA = tx(item.x);
  const xB = tx(item.x + item.w);
  const yA = ty(item.y);
  const yB = ty(item.y + item.h);
  return {
    x: Math.min(xA, xB),
    y: Math.min(yA, yB),
    w: Math.max(min, Math.abs(xB - xA)),
    h: Math.max(min, Math.abs(yB - yA)),
  };
}

/**
 * Scale along the item's own axes. Uneven board-axis scaling would shear a
 * turned box, so keep its angle and fit its span along the dragged axis.
 */
function scaleTurned(
  item: BoxItem | ShapeItem,
  tx: (x: number) => number,
  ty: (y: number) => number,
  sx: number,
  sy: number,
  k: number,
  rot: number,
  reflow: boolean,
): Item {
  const { cx, cy, w, h } = localBox(item);
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const fw = Math.hypot(sx * c, sy * s);
  const fh = Math.hypot(sx * s, sy * c);
  if (sx < 0 || sy < 0) item = withRot(item, Math.atan2(sy * s, sx * c));
  const ncx = tx(cx);
  const ncy = ty(cy);
  switch (item.type) {
    case "shape": {
      let width = item.width === 0 ? 0 : Math.max(0.5, item.width * k);
      let nw = w * fw, nh = h * fh;
      if (sx !== sy && sx > 0 && sy > 0 && (sx === 1 || sy === 1)) {
        // Fit the projected width or height including ink. An ellipse reaches
        // its tangent, a rectangle reaches a corner.
        const horizontal = sy === 1;
        const scale = horizontal ? sx : sy;
        const u = Math.abs(horizontal ? c : s), v = Math.abs(horizontal ? s : c);
        const span = (x: number, y: number) => item.kind === "ellipse" ? Math.hypot(x * u, y * v) : x * u + y * v;
        // Shrink a heavy outline with the box so the interior cannot collapse.
        if (width > 0 && scale < 1) width = Math.max(0.5, item.width * scale);
        const target = (span(w, h) + item.width) * scale - width;
        const factor = Math.max(1e-6, target) / Math.max(1e-6, span(nw, nh));
        nw *= factor;
        nh *= factor;
      }
      // Corners are kept relative to x1 and y1, so a mirrored outline stays mirrored.
      const cornered = item.outline ?? item.panel?.outline;
      if (cornered && item.x2 < item.x1) nw = -nw;
      if (cornered && (item.y2 < item.y1) !== (sx * sy < 0)) nh = -nh;
      return { ...item, x1: ncx - nw / 2, y1: ncy - nh / 2, x2: ncx + nw / 2, y2: ncy + nh / 2, width };
    }
    case "note": {
      const nw = Math.max(MIN_NOTE.w, w * fw);
      const nh = Math.max(MIN_NOTE.h, h * fh);
      return { ...item, x: ncx - nw / 2, y: ncy - nh / 2, w: nw, h: nh, fontSize: reflow ? item.fontSize : Math.max(MIN_NOTE.font, item.fontSize * k) };
    }
    case "table": {
      const next = scaleTable(item, 0, 0, fw, fh, reflow ? 1 : k);
      return { ...next, x: ncx - next.w / 2, y: ncy - next.h / 2 };
    }
    case "pose":
    case "image":
    case "link": {
      const nw = Math.max(MIN_MEDIA, w * fw);
      const nh = Math.max(MIN_MEDIA, h * fh);
      return { ...item, x: ncx - nw / 2, y: ncy - nh / 2, w: nw, h: nh };
    }
    case "text": {
      const nw = Math.max(MIN_TEXT.side, w * fw);
      const nh = Math.max(MIN_TEXT.side, h * fh);
      return { ...item, x: ncx - nw / 2, y: ncy - nh / 2, w: nw, h: nh, fontSize: reflow ? item.fontSize : Math.max(MIN_TEXT.font, item.fontSize * k) };
    }
  }
}

// ----- flipping (mirroring) -------------------------------------------------

export type FlipAxis = "x" | "y";

/**
 * Mirror an item across the line x = `at` (axis "x": left to right) or y = `at`
 * (axis "y": upside down). Ink, lines and shapes mirror their points; pictures mirror
 * their pixels (flipX / flipY); notes, text and link cards only move to the mirrored
 * place and mirror their tilt, so their words never read backwards.
 */
export function flipItem(item: Item, axis: FlipAxis, at: number): Item {
  return carryCuts(item, mirrorItem(item, axis, at), (x) => (axis === "x" ? 2 * at - x : x), (_, y) => (axis === "y" ? 2 * at - y : y));
}

function mirrorItem(item: Item, axis: FlipAxis, at: number): Item {
  const m = (v: number) => 2 * at - v;
  const mx = axis === "x" ? m : (v: number) => v;
  const my = axis === "y" ? m : (v: number) => v;
  switch (item.type) {
    case "stroke": {
      const pts = item.points.slice();
      const off = axis === "x" ? 0 : 1;
      for (let i = off; i < pts.length; i += 3) pts[i] = m(pts[i]);
      return { ...item, points: pts };
    }
    case "shape": {
      const moved = { ...item, x1: mx(item.x1), y1: my(item.y1), x2: mx(item.x2), y2: my(item.y2) };
      return item.kind === "line" || item.kind === "arrow" ? moved : withRot(moved, (item.kind === "triangle" && axis === "y" ? Math.PI : 0) - itemRotation(item));
    }
    case "pose":
    case "image": {
      const key = axis === "x" ? "flipX" : "flipY";
      const { [key]: was, ...rest } = item;
      const flipped = (was ? rest : { ...rest, [key]: true as const }) as ImageItem | PoseItem;
      return withRot(boxMirrored(flipped, mx, my), -itemRotation(item));
    }
    case "text":
      if(item.letter) return withRot({...boxMirrored(item,mx,my),letter:{...item.letter,tx:axis==="x"?1-item.letter.tx:item.letter.tx,ty:axis==="y"?1-item.letter.ty:item.letter.ty}},-itemRotation(item));
      return withRot(boxMirrored(item,mx,my),-itemRotation(item));
    case "note":
    case "table":
    case "link":
      return withRot(boxMirrored(item, mx, my), -itemRotation(item));
  }
}

function boxMirrored<T extends BoxItem>(item: T, mx: (v: number) => number, my: (v: number) => number): T {
  const cx = mx(item.x + item.w / 2);
  const cy = my(item.y + item.h / 2);
  return { ...item, x: cx - item.w / 2, y: cy - item.h / 2 };
}

/** Can flipping change how this looks? Notes, text and link cards on their own stay as they are, except for a balloon's tail or corner. */
export function canFlip(items: readonly Item[]): boolean {
  if (items.length > 1) return true;
  const one = items[0];
  if (lettered(one)) return hasTail(one.letter) || one.letter.kind === "message";
  return !!one && one.type !== "note" && one.type !== "table" && one.type !== "text" && one.type !== "link";
}

/** Mirror a set of items together across the middle of their bounds (a group flips as one). */
export function flipItems(items: readonly Item[], ids: ReadonlySet<string>, axis: FlipAxis): readonly Item[] {
  const b = itemsBBox(items.filter((it) => ids.has(it.id)));
  if (isEmptyBBox(b)) return items;
  const at = axis === "x" ? (b.minX + b.maxX) / 2 : (b.minY + b.maxY) / 2;
  return items.map((it) => (ids.has(it.id) ? flipItem(it, axis, at) : it));
}

// ----- links -------------------------------------------------------------------

/** The web address an item opens: a link card's own, or the link put on a note, text, picture or shape. */
export function linkOf(item: Item): string | undefined {
  if (item.type === "link") return item.url;
  if (item.type === "stroke") return undefined;
  return item.link;
}

/**
 * Where the small "open link" button sits on an item with a link: just inside the
 * top-right corner of its box (turned with it), or just before the end of a line or
 * arrow. `inset` (board units) keeps it clear of the selection's resize handles.
 */
export function linkBadgeCenter(item: Item, inset = 0): Vec | null {
  if (!item.jump && !linkOf(item)) return null;
  if (item.type === "stroke") return null;
  if (item.type === "shape" && (item.kind === "line" || item.kind === "arrow")) {
    const len = Math.hypot(item.x2 - item.x1, item.y2 - item.y1);
    const t = len > 0 ? Math.min(0.5, (inset * 1.4) / len) : 0;
    return { x: item.x2 + (item.x1 - item.x2) * t, y: item.y2 + (item.y1 - item.y2) * t };
  }
  const { cx, cy, w, h } = localBox(item as BoxItem | ShapeItem);
  // Leave the middle of a zoomed-out sticky clear, even at minimum zoom.
  const divisor = item.type === "note" ? 4 : 2;
  const dx = Math.min(inset, w / divisor);
  const dy = Math.min(inset, h / divisor);
  return rotatePoint(cx + w / 2 - dx, cy - h / 2 + dy, cx, cy, itemRotation(item));
}

/** Prefer the closest marker when touch areas overlap. The topmost wins ties. */
export function linkBadgeAt(items: readonly Item[], p: Vec, radius: number, inset = 0): Item | undefined {
  let nearest: Item | undefined;
  let best = Infinity;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (isHidden(it)) continue;
    const c = linkBadgeCenter(it, inset);
    if (!c) continue;
    const distance = Math.hypot(c.x - p.x, c.y - p.y);
    if (distance <= radius && distance < best) {
      nearest = it;
      best = distance;
    }
  }
  return nearest;
}
