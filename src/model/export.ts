import { frameMembers } from "./board-frames";
import { forOutput } from "./types";
// Export options and the arithmetic behind them (what to include, how big the
// picture gets). Drawing the picture itself is in src/render/export.ts.

import { bboxIntersects, inflate, itemBBox, itemsBBox, isEmptyBBox } from "./geometry";
import type { BBox, Item } from "./types";

export type ReplayFormat = "gif" | "mp4" | "webm";
export type FileFormat = ExportFormat | ReplayFormat | "zip" | "ttf";
export function fileInfo(format: FileFormat) {
  if (format === "zip") return { label: "ZIP", ext: "zip", mime: "application/zip" };
  if (format === "ttf") return { label: "Font", ext: "ttf", mime: "font/ttf" };
  if (format === "gif" || format === "mp4" || format === "webm") {
    return { label: format.toUpperCase(), ext: format, mime: format === "gif" ? "image/gif" : "video/" + format };
  }
  return FORMAT_INFO[format];
}
export type ExportFormat = "png" | "jpg" | "svg" | "pdf";
export type ExportArea = "board" | "selection" | "screen";
export type ExportBackground = "paper" | "white" | "transparent";

export interface ExportOptions {
  format: ExportFormat;
  area: ExportArea;
  /** 1, 2 or 3: how many pixels per board unit (2× is sharp on most screens and prints). */
  scale: number;
  background: ExportBackground;
}

export const defaultExportOptions = (): ExportOptions => ({ format: "png", area: "board", scale: 2, background: "white" });

/** Space around the drawing in an export, in board units (pixels at 100%). */
export const EXPORT_PADDING = 32;

export const FORMAT_INFO: Record<ExportFormat, { label: string; ext: string; mime: string; hint: string }> = {
  png: { label: "PNG", ext: "png", mime: "image/png", hint: "Best for sharing and posting. Sharp lines, can be see-through." },
  jpg: { label: "JPG", ext: "jpg", mime: "image/jpeg", hint: "Smaller file, good for photos. No see-through background." },
  svg: { label: "SVG", ext: "svg", mime: "image/svg+xml", hint: "Stays sharp at any size. Opens in Canva, Figma and browsers." },
  pdf: { label: "PDF", ext: "pdf", mime: "application/pdf", hint: "For printing or sending as a document. Typed text can be searched and copied." },
};

/** Transparent backgrounds only exist in PNG and SVG; others fall back to white. */
export function supportsTransparency(f: ExportFormat): boolean {
  return f === "png" || f === "svg";
}

/** Only raster formats (and the picture inside a PDF) have a pixel size. */
export function usesScale(f: ExportFormat): boolean {
  return f !== "svg";
}

/** What goes into the export and the board area it covers, or null when there is nothing to export. */
export function exportRegion(
  items: readonly Item[],
  area: ExportArea,
  selection: ReadonlySet<string>,
  screen: BBox,
  bounds = itemBBox,
): { items: Item[]; bbox: BBox } | null {
  // Hidden layers stay out of exports, like in a design tool.
  items = items.filter(forOutput);
  if (area === "screen") {
    const inView = items.filter((it) => bboxIntersects(bounds(it), screen));
    return { items: inView, bbox: screen };
  }
  if (area === "selection") selection = frameMembers(items, selection);
  const chosen = area === "selection" ? items.filter((it) => selection.has(it.id)) : [...items];
  if (chosen.length === 0) return null;
  const b = itemsBBox(chosen, bounds);
  if (isEmptyBBox(b)) return null;
  return { items: chosen, bbox: inflate(b, EXPORT_PADDING) };
}

export interface PixelLimits {
  /** Longest side in pixels. */
  maxSide: number;
  /** Total pixels (canvas memory: 4 bytes each). */
  maxArea: number;
}

/** WebView2 on Windows handles big canvases; phones get a smaller limit to stay within memory. */
export const DESKTOP_LIMITS: PixelLimits = { maxSide: 12000, maxArea: 64_000_000 };
export const MOBILE_LIMITS: PixelLimits = { maxSide: 6000, maxArea: 20_000_000 };

/**
 * Pixel size of the export at `scale`. When it would pass the limits the scale
 * is lowered just enough to fit, and `reduced` says so (the dialog tells her).
 */
export function exportPixelSize(bbox: BBox, scale: number, limits: PixelLimits): { w: number; h: number; scale: number; reduced: boolean } {
  const bw = Math.max(1, bbox.maxX - bbox.minX);
  const bh = Math.max(1, bbox.maxY - bbox.minY);
  let k = scale;
  k = Math.min(k, limits.maxSide / Math.max(bw, bh));
  k = Math.min(k, Math.sqrt(limits.maxArea / (bw * bh)));
  const reduced = k < scale - 1e-9;
  return { w: Math.max(1, Math.round(bw * k)), h: Math.max(1, Math.round(bh * k)), scale: k, reduced };
}

/** "Whitey board 2026-12-05.png" (or "Whitey selection …"). */
export function exportFileName(format: ExportFormat, area: ExportArea, now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const what = area === "selection" ? "selection" : "board";
  return `Whitey ${what} ${stamp}.${FORMAT_INFO[format].ext}`;
}
