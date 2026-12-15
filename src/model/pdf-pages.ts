import { makeFrame } from "./board-frames";
import { bboxIntersects, inflate, itemBBox, unionBBox } from "./geometry";
import { newId } from "./ids";
import type { BBox, ImageItem, Item, Vec } from "./types";

export const MAX_PDF_PAGES = 12;
export type PageLayout = "column" | "row" | "grid";
export interface PagePicture {
  number: number;
  src: string;
  width: number;
  height: number;
}

/** Page numbers are one-based, unique and in document order. Bound work before expanding a range. */
export function pageNumbers(input: string, total: number): number[] {
  const pages = new Set<number>();
  if (!input.trim()) return [];
  for (const part of input.split(",")) {
    const m = /^\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*$/.exec(part);
    if (!m) throw new Error("Use page numbers or ranges, like 1, 3–5.");
    const start = Number(m[1]),
      end = Number(m[2] ?? m[1]);
    if (start < 1 || end > total || start > end)
      throw new Error("Choose pages from 1 to " + total + " in ascending ranges.");
    if (end - start >= MAX_PDF_PAGES) throw new Error("Add up to " + MAX_PDF_PAGES + " pages at a time.");
    for (let i = start; i <= end; i++) pages.add(i);
    if (pages.size > MAX_PDF_PAGES) throw new Error("Add up to " + MAX_PDF_PAGES + " pages at a time.");
  }
  return Array.from(pages).sort((a, b) => a - b);
}

export function pageSize(width: number, height: number) {
  if (
    !(width > 0 && height > 0 && Number.isFinite(width + height)) ||
    Math.max(width, height) / Math.min(width, height) > 50
  )
    throw new Error("This page has an unsupported shape.");
  const scale = Math.min(4 / 3, 1800 / Math.max(width, height));
  return { w: Math.max(4, width * scale), h: Math.max(4, height * scale) };
}

/** Each page is an ordinary framed picture. Leave a gutter for marginal notes and keep existing work clear. */
export function placePages(items: readonly Item[], pages: readonly PagePicture[], layout: PageLayout, at: Vec) {
  if (!pages.length || pages.length > MAX_PDF_PAGES) throw new Error("Select 1 to " + MAX_PDF_PAGES + " pages.");
  const sizes = pages.map((p) => pageSize(p.width, p.height));
  const cols = layout === "column" ? 1 : layout === "row" ? pages.length : Math.ceil(Math.sqrt(pages.length));
  const gap = 84;
  const pitchX = Math.max(...sizes.map((p) => p.w)) + gap,
    pitchY = Math.max(...sizes.map((p) => p.h)) + gap + 32;
  const boxes = sizes.map(({ w, h }, i) => {
    const minX = at.x - sizes[0].w / 2 + (i % cols) * pitchX,
      minY = at.y - sizes[0].h / 2 + Math.floor(i / cols) * pitchY;
    return { minX, minY, maxX: minX + w, maxY: minY + h };
  });
  const group = inflate(boxes.reduce(unionBBox), 64);
  // Find the nearest free strip to the right, including room for each frame title.
  const occupied = items
    .map(itemBBox)
    .filter((b) => b.minY <= group.maxY && b.maxY >= group.minY)
    .sort((a, b) => a.minX - b.minX);
  let space: BBox = group;
  for (const other of occupied) {
    if (!bboxIntersects(space, other)) continue;
    const offset = other.maxX + 1 - space.minX;
    space = { ...space, minX: space.minX + offset, maxX: space.maxX + offset };
  }
  const dx = space.minX - group.minX;
  const frames = boxes.map((box, i) =>
    makeFrame({ ...box, minX: box.minX + dx, maxX: box.maxX + dx }, "Page " + pages[i].number, 12),
  );
  const images: ImageItem[] = pages.map((page, i) => ({
    type: "image",
    id: newId("i"),
    src: page.src,
    frameId: frames[i].id,
    x: boxes[i].minX + dx,
    y: boxes[i].minY,
    ...sizes[i],
  }));
  // The editor numbers new frames from back to front. Preserve existing slide order.
  return { items: [...frames.slice().reverse(), ...items, ...images], first: itemBBox(frames[0]) };
}
