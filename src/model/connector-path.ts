import { routeHint } from "./types";
import type { BBox, ShapeItem, Vec } from "./types";

// Geometry shared by the canvas, export, hit tests, the lasso and the eraser.
// Coordinates here are world units. The selection rings are drawn separately.
export interface ConnectorPath {
  d: string;
  points: Vec[];
  heads: Vec[][];
  label?: BBox;
  fontSize: number;
}
const cache = new WeakMap<ShapeItem, ConnectorPath>();
const pair = (p: Vec) => p.x + " " + p.y;

export function connectorPath(s: ShapeItem): ConnectorPath {
  const known = cache.get(s);
  if (known) return known;
  const c = s.connector!;
  const a = { x: s.x1, y: s.y1 }, b = { x: s.x2, y: s.y2 };
  const dx = b.x - a.x, dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const mid = { x: a.x + dx / 2, y: a.y + dy / 2 };
  const points = [a];
  let d = "M" + pair(a);
  if (c.route === "curved") {
    const bend = Math.min(0.36, 168 / Math.max(1, length));
    const control = { x: mid.x + dy * bend, y: mid.y - dx * bend };
    d += " Q" + pair(control) + " " + pair(b);
    mid.x += dy * bend / 2;
    mid.y -= dx * bend / 2;
    // The curve stays exact in the drawing. Sample it only for hit tests and bounds.
    for (let i = 1; i < 32; i++) {
      const t = i / 32, u = 1 - t;
      points.push({ x: u*u*a.x + 2*u*t*control.x + t*t*b.x, y: u*u*a.y + 2*u*t*control.y + t*t*b.y });
    }
  } else {
    if (c.route === "elbow" && c[routeHint]?.bends) points.push(...c[routeHint].bends);
    else if (c.route === "elbow" && dx && dy) {
      const horizontal = c.elbowAxis ? c.elbowAxis === "x" : Math.abs(dx) >= Math.abs(dy);
      if (horizontal) points.push({ x: mid.x, y: a.y }, { x: mid.x, y: b.y });
      else points.push({ x: a.x, y: mid.y }, { x: b.x, y: mid.y });
    }
    for (const p of [...points.slice(1), b]) d += " L" + pair(p);
  }
  points.push(b);
  const heads: Vec[][] = [];
  const addHead = (tip: Vec, prev: Vec) => {
    const angle = Math.atan2(tip.y - prev.y, tip.x - prev.x);
    const len = Math.min(Math.max(12, s.width * 4), length * 0.36);
    const wing = (offset: number) => ({
      x: tip.x - len * Math.cos(angle + offset),
      y: tip.y - len * Math.sin(angle + offset),
    });
    heads.push([wing(-0.48), tip, wing(0.48)]);
  };
  if (c.heads === "start" || c.heads === "both") addHead(a, points[1]);
  if (c.heads === "end" || c.heads === "both") addHead(b, points[points.length - 2]);
  const fontSize = Math.max(14, Math.min(36, 11 + s.width * 1.7));
  const result: ConnectorPath = { d, points, heads, fontSize };
  if (c.label) {
    if (c[routeHint]?.center) Object.assign(mid, c[routeHint].center);
    const em = Array.from(c.label).reduce((sum, ch) => sum + (/[^\x00-\xff]/.test(ch) ? 1 : 0.59), 0);
    const half = fontSize * (0.58 + em / 2);
    result.label = { minX: mid.x - half, maxX: mid.x + half, minY: mid.y - fontSize * 0.84, maxY: mid.y + fontSize * 0.84 };
  }
  cache.set(s, result);
  return result;
}

export function connectorBounds(item: ShapeItem): BBox {
  const path = connectorPath(item);
  const points = [...path.points, ...path.heads.flat()];
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const b = path.label;
  return {
    minX: Math.min(...xs, b?.minX ?? Infinity), maxX: Math.max(...xs, b?.maxX ?? -Infinity),
    minY: Math.min(...ys, b?.minY ?? Infinity), maxY: Math.max(...ys, b?.maxY ?? -Infinity),
  };
}
