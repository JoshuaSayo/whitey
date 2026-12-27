import { isHidden } from "../model/types";
// Small pictures of a whole board: the backup preview, Recent boards thumbnails
// and the export preview. Drawn with the same code as the board itself.

import { exportPixelSize } from "../model/export";
import { inflate, itemsBBox, isEmptyBBox } from "../model/geometry";
import type { BBox, Item } from "../model/types";
import { rasterize } from "../render/export";
import { PAPER, type Renderer } from "../render/renderer";

/** A canvas showing `items` (or `bbox` of them) fitted into cssW × cssH, sharp on high-DPI screens. */
export function previewCanvas(
  renderer: Renderer,
  items: readonly Item[],
  cssW: number,
  cssH: number,
  background: string | null = PAPER,
  bbox?: BBox,
): HTMLCanvasElement {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const b = bbox ?? inflate(itemsBBox(items), 24);
  let canvas: HTMLCanvasElement;
  if (items.length === 0 || isEmptyBBox(b)) {
    canvas = document.createElement("canvas");
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext("2d")!;
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  } else {
    const bw = b.maxX - b.minX;
    const bh = b.maxY - b.minY;
    const k = Math.min((cssW * dpr) / bw, (cssH * dpr) / bh);
    const size = exportPixelSize(b, k, { maxSide: 4000, maxArea: 4_000_000 });
    canvas = rasterize(renderer, items, b, size.w, size.h, background);
  }
  canvas.className = "board-preview";
  canvas.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
  // A phone dialog can be narrower than the size asked for.
  canvas.style.maxWidth = `min(${cssW}px, 100%)`;
  canvas.style.maxHeight = `${cssH}px`;
  return canvas;
}

/** Lines thinner than this in a tiny picture are plain ink: the brush can't be seen, but takes long to paint. */
const BRUSH_FROM_PX = 3;

/** What a tiny picture shows and where, or null when the board is empty. */
function tiny(all: readonly Item[], W: number, H: number) {
  const items = all.filter((i) => !isHidden(i));
  const b = inflate(itemsBBox(items), 24);
  if (items.length === 0 || isEmptyBBox(b)) return null;
  const k = Math.min(W / (b.maxX - b.minX), H / (b.maxY - b.minY));
  return {
    b,
    k,
    w: Math.max(1, Math.round((b.maxX - b.minX) * k)),
    h: Math.max(1, Math.round((b.maxY - b.minY) * k)),
    items: items.map((it) => (it.type === "stroke" && it.brush && it.width * k < BRUSH_FROM_PX ? { ...it, brush: undefined } : it)),
  };
}

function framed(src: HTMLCanvasElement, W: number, H: number, paper: string): string {
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(src, (W - src.width) / 2, (H - src.height) / 2);
  return out.toDataURL("image/jpeg", 0.72);
}

/**
 * A tiny JPEG of the board (a few KB) for the Recent boards list and the board
 * tabs, or undefined if it fails or the board is empty.
 */
export function thumbnailDataUrl(renderer: Renderer, items: readonly Item[], W = 120, H = 80, paper = PAPER): string | undefined {
  try {
    const t = tiny(items, W, H);
    return t ? framed(rasterize(renderer, t.items, t.b, t.w, t.h, paper, true), W, H, paper) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The same picture made in short steps with `pause` between them, for while she is using the app.
 * Null when the board is empty or can't be drawn, undefined when `pause` said to stop.
 */
export async function thumbnailInSteps(
  renderer: Renderer, items: readonly Item[], W: number, H: number, paper: string, pause: () => Promise<boolean>,
): Promise<string | null | undefined> {
  try {
    const t = tiny(items, W, H);
    if (!t) return null;
    const canvas = document.createElement("canvas");
    canvas.width = t.w;
    canvas.height = t.h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, t.w, t.h);
    const k = t.w / Math.max(1, t.b.maxX - t.b.minX);
    ctx.setTransform(k, 0, 0, k, -t.b.minX * k, -t.b.minY * k);
    if (!(await renderer.drawItemsInSteps(ctx, t.items, k, pause, paper))) return undefined;
    return framed(canvas, W, H, paper);
  } catch {
    return null;
  }
}
