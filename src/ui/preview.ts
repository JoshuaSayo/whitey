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

/**
 * A tiny JPEG of the board (a few KB) for the Recent boards list and the board
 * tabs, or undefined if it fails or the board is empty.
 */
export function thumbnailDataUrl(renderer: Renderer, items: readonly Item[], W = 120, H = 80, paper = PAPER): string | undefined {
  try {
    const shown = items.filter((i) => !isHidden(i));
    const b = inflate(itemsBBox(shown), 24);
    if (shown.length === 0 || isEmptyBBox(b)) return undefined;
    const k = Math.min(W / (b.maxX - b.minX), H / (b.maxY - b.minY));
    const src = rasterize(renderer, shown, b, Math.max(1, Math.round((b.maxX - b.minX) * k)), Math.max(1, Math.round((b.maxY - b.minY) * k)), paper);
    const out = document.createElement("canvas");
    out.width = W;
    out.height = H;
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(src, (W - src.width) / 2, (H - src.height) / 2);
    return out.toDataURL("image/jpeg", 0.72);
  } catch {
    return undefined;
  }
}
