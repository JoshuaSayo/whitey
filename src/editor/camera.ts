import type { BBox, Vec, View } from "../model/types";

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 16;

export function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

export function screenToWorld(view: View, sx: number, sy: number): Vec {
  return { x: view.x + sx / view.zoom, y: view.y + sy / view.zoom };
}

export function worldToScreen(view: View, wx: number, wy: number): Vec {
  return { x: (wx - view.x) * view.zoom, y: (wy - view.y) * view.zoom };
}

/** Zoom by `factor` keeping the world point under screen point (sx, sy) fixed. */
export function zoomAt(view: View, sx: number, sy: number, factor: number): View {
  const zoom = clampZoom(view.zoom * factor);
  const w = screenToWorld(view, sx, sy);
  return { zoom, x: w.x - sx / zoom, y: w.y - sy / zoom };
}

/**
 * Two-finger pinch: the world point that was under the midpoint of the fingers when
 * the pinch began stays under their current midpoint, and the zoom follows the change
 * in distance between them. Moving both fingers together therefore pans.
 */
export function pinchView(start: View, a0: Vec, b0: Vec, a1: Vec, b1: Vec): View {
  const d0 = Math.max(1, Math.hypot(b0.x - a0.x, b0.y - a0.y));
  const d1 = Math.max(1, Math.hypot(b1.x - a1.x, b1.y - a1.y));
  const zoom = clampZoom(start.zoom * (d1 / d0));
  const w = screenToWorld(start, (a0.x + b0.x) / 2, (a0.y + b0.y) / 2);
  const mx = (a1.x + b1.x) / 2;
  const my = (a1.y + b1.y) / 2;
  return { zoom, x: w.x - mx / zoom, y: w.y - my / zoom };
}

export function panBy(view: View, dsx: number, dsy: number): View {
  return { ...view, x: view.x - dsx / view.zoom, y: view.y - dsy / view.zoom };
}

/** View that fits `b` into a viewport of size (w, h) with a margin, never zooming past `maxZoom`. */
export function fitView(b: BBox, w: number, h: number, margin = 48, maxZoom = 2): View {
  const bw = Math.max(1, b.maxX - b.minX);
  const bh = Math.max(1, b.maxY - b.minY);
  const zoom = clampZoom(Math.min((w - margin * 2) / bw, (h - margin * 2) / bh, maxZoom));
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return { zoom, x: cx - w / 2 / zoom, y: cy - h / 2 / zoom };
}

export function visibleWorldRect(view: View, w: number, h: number): BBox {
  return { minX: view.x, minY: view.y, maxX: view.x + w / view.zoom, maxY: view.y + h / view.zoom };
}

/** Smooth start and stop. */
export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * The view part-way (t from 0 to 1) through a camera glide from `a` to `b` in a
 * (w × h) viewport. The center moves in a straight line and the zoom changes
 * evenly on a log scale; when the two places are far apart the camera pulls back
 * in the middle so she can see where it is going.
 */
export function glideView(a: View, b: View, t: number, w: number, h: number): View {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const ca = { x: a.x + w / 2 / a.zoom, y: a.y + h / 2 / a.zoom };
  const cb = { x: b.x + w / 2 / b.zoom, y: b.y + h / 2 / b.zoom };
  const mid = Math.exp((Math.log(a.zoom) + Math.log(b.zoom)) / 2);
  const dist = Math.hypot(cb.x - ca.x, cb.y - ca.y);
  // Zoom that keeps both centers on screen at the halfway point.
  const both = Math.min(w, h) / Math.max(1, dist * 1.25);
  const dip = both < mid ? Math.min(0.8, 1 - both / mid) : 0;
  const zoom = clampZoom(Math.exp(Math.log(a.zoom) + (Math.log(b.zoom) - Math.log(a.zoom)) * t) * (1 - dip * Math.sin(Math.PI * t)));
  const cx = ca.x + (cb.x - ca.x) * t;
  const cy = ca.y + (cb.y - ca.y) * t;
  return { zoom, x: cx - w / 2 / zoom, y: cy - h / 2 / zoom };
}
