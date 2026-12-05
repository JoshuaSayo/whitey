import type { BBox, ImageItem, Item, NoteItem, ShapeItem, StrokeItem, TextItem, Vec } from "./types";

/** Items that are a plain box: notes, pictures and text layers. */
type BoxItem = NoteItem | ImageItem | TextItem;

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

const bboxCache = new WeakMap<Item, BBox>();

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
      b = inflate(b, item.width / 2 + 1);
      break;
    }
    case "shape": {
      const pad = item.width / 2 + (item.kind === "arrow" ? item.width * 3 + 6 : 1);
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
    case "image":
    case "text":
      b = { minX: item.x, minY: item.y, maxX: item.x + item.w, maxY: item.y + item.h };
      break;
  }
  bboxCache.set(item, b);
  return b;
}

export function itemsBBox(items: Iterable<Item>): BBox {
  let b = emptyBBox();
  for (const it of items) b = unionBBox(b, itemBBox(it));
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

/** Representative sample points of an item, used for lasso selection. */
export function samplePoints(item: Item): Vec[] {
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
      const { x1, y1, x2, y2 } = item;
      if (item.kind === "line" || item.kind === "arrow") {
        const out: Vec[] = [];
        for (let t = 0; t <= 1.0001; t += 0.125) out.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t });
        return out;
      }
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
    case "image":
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

function shapeHit(s: ShapeItem, p: Vec, tol: number): boolean {
  const r = s.width / 2 + tol;
  const { x1, y1, x2, y2 } = s;
  if (s.kind === "line" || s.kind === "arrow") return distToSegmentSq(p, { x: x1, y: y1 }, { x: x2, y: y2 }) <= r * r;
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  if (s.kind === "rect") {
    const inside = p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
    if (s.fill && inside) return true;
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
  if (s.fill && d <= 1) return true;
  // approximate distance to outline in world units
  return Math.abs(d - 1) * Math.min(rx, ry) <= r;
}

function boxHit(n: BoxItem, p: Vec, tol: number): boolean {
  return p.x >= n.x - tol && p.x <= n.x + n.w + tol && p.y >= n.y - tol && p.y <= n.y + n.h + tol;
}

/** Does point `p` (world) touch the item, with a tolerance in world units? */
export function hitTest(item: Item, p: Vec, tol: number): boolean {
  if (!bboxContainsPoint(inflate(itemBBox(item), tol), p)) return false;
  switch (item.type) {
    case "stroke":
      return strokeHit(item, p, tol);
    case "shape":
      return shapeHit(item, p, tol);
    case "note":
    case "image":
    case "text":
      return boxHit(item, p, tol);
  }
}

export function bboxContainsPoint(b: BBox, p: Vec): boolean {
  return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
}

/** Topmost item under a point, or undefined. */
export function topItemAt(items: readonly Item[], p: Vec, tol: number): Item | undefined {
  for (let i = items.length - 1; i >= 0; i--) if (hitTest(items[i], p, tol)) return items[i];
  return undefined;
}

export function translateItem(item: Item, dx: number, dy: number): Item {
  if (dx === 0 && dy === 0) return item;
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
    case "image":
    case "text":
      return { ...item, x: item.x + dx, y: item.y + dy };
  }
}

/**
 * Scale an item about an anchor point. `reflow` keeps the font size of notes and
 * text layers (resizing a single one gives its text more room); otherwise text
 * scales with the selection. A text layer's height is refitted by the caller.
 */
export function scaleItem(item: Item, ax: number, ay: number, sx: number, sy: number, reflow = false): Item {
  const tx = (x: number) => ax + (x - ax) * sx;
  const ty = (y: number) => ay + (y - ay) * sy;
  const k = Math.sqrt(Math.abs(sx * sy));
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
        width: Math.max(0.5, item.width * k),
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
        w: Math.max(40, Math.abs(xB - xA)),
        h: Math.max(30, Math.abs(yB - yA)),
        fontSize: reflow ? item.fontSize : Math.max(4, item.fontSize * k),
      };
    }
    case "image": {
      const r = scaleBox(item, tx, ty, 4);
      return { ...item, ...r };
    }
    case "text": {
      const r = scaleBox(item, tx, ty, 8);
      return { ...item, ...r, fontSize: reflow ? item.fontSize : Math.max(2, item.fontSize * k) };
    }
  }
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
