// Study covers: boxes that hide parts of a picture until they are tapped (D141).

import { isHidden, type Cover, type ImageItem, type Item, type Vec } from "./types";
import { hitTest, itemRotation, rotatePoint } from "./geometry";

export const MAX_COVERS = 200;
/** Thinner covers than this share of a picture can't be tapped. */
const THIN = 0.004;

/** Readable covers only, kept inside the picture. */
export function cleanCovers(raw: unknown): Cover[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Cover[] = [];
  for (const c of raw) {
    if (out.length === MAX_COVERS) break;
    if (!c || ![c.x, c.y, c.w, c.h].every(Number.isFinite)) continue;
    const box = coverBetween({ x: c.x, y: c.y }, { x: c.x + c.w, y: c.y + c.h });
    if (box) out.push(box);
  }
  return out.length ? out : undefined;
}

const unit = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1e5) / 1e5;

/** A cover from corner to corner, or null when it is too thin. */
export function coverBetween(a: Vec, b: Vec): Cover | null {
  const x = unit(Math.min(a.x, b.x)), y = unit(Math.min(a.y, b.y));
  const w = unit(unit(Math.max(a.x, b.x)) - x), h = unit(unit(Math.max(a.y, b.y)) - y);
  return w < THIN || h < THIN ? null : { x, y, w, h };
}

/** Where a board point is in the whole picture, 0 to 1, whatever its turn, flips and crop. */
export function inPicture(im: ImageItem, p: Vec): Vec {
  const q = rotatePoint(p.x, p.y, im.x + im.w / 2, im.y + im.h / 2, -itemRotation(im));
  let x = (q.x - im.x) / im.w, y = (q.y - im.y) / im.h;
  if (im.flipX) x = 1 - x;
  if (im.flipY) y = 1 - y;
  const c = im.crop;
  return c ? { x: c.x + x * c.w, y: c.y + y * c.h } : { x, y };
}

/** The topmost cover of a picture under a board point, or -1. */
export function coverIndex(im: ImageItem, p: Vec): number {
  if (!im.covers || !hitTest(im, p, 0)) return -1;
  const { x, y } = inPicture(im, p);
  for (let i = im.covers.length - 1; i >= 0; i--) {
    const c = im.covers[i];
    if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return i;
  }
  return -1;
}

/** The cover under a point. Ink over it doesn't matter, so she can write her guess on it, but other things in front do. */
export function coverAt(items: readonly Item[], p: Vec): { id: string; index: number } | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (isHidden(it) || it.type === "stroke" || !hitTest(it, p, 0)) continue;
    const index = it.type === "image" ? coverIndex(it, p) : -1;
    return index < 0 ? undefined : { id: it.id, index };
  }
  return undefined;
}

/** The name of a cover while it is open. */
export const coverKey = (id: string, index: number): string => `${id}:${index}`;
