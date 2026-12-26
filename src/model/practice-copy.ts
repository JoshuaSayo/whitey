import { SHEET } from "./academy";
import { frameView } from "./framing";
import { isPickable } from "./geometry";
import { newId } from "./ids";
import type { BBox, Item, StrokeItem } from "./types";

export function canPracticeCopy(items: readonly Item[]): boolean {
  return items.length > 0 && items.every((item) => isPickable(item) && (
    (item.type === "image" && items.length === 1) ||
    item.type === "stroke" ||
    (item.type === "shape" && !item.panel && !item.connector && !item.frame)
  ));
}

export function practiceView(box: BBox) {
  return frameView(box, SHEET.width, SHEET.height, 20);
}

/** Invert the guide's scale, keeping the sheet legible on very small or large references.
 * Leave space between the reference and even a mark at the left edge of the sheet. */
export function practiceInk(ink: readonly StrokeItem[], box: BBox, zoom: number, w: number, h: number): StrokeItem[] {
  const fit = Math.min(0.8 * w / SHEET.width, 0.8 * h / SHEET.height) / zoom;
  const k = Math.min(fit, Math.max(0.25 / zoom, 1 / practiceView(box).zoom));
  const x = box.maxX + 24 / zoom;
  const y = (box.minY + box.maxY - SHEET.height * k) / 2;
  return ink.map((s) => ({
    ...s,
    cut: undefined,
    id: newId(),
    width: s.width * k,
    points: s.points.map((v, i) => i % 3 === 2 ? v : (i % 3 === 0 ? x : y) + v * k),
  }));
}
