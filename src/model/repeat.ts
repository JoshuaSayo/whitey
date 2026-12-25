// Repeat a pattern: copies of a drawing in even rows across an area. Pure: no DOM.

import { isConnector } from "./connectors";
import { bboxIntersects, itemBBox } from "./geometry";
import { newId } from "./ids";
import { bindPanel, insidePanel, isPanel } from "./masks";
import { copyItems } from "./operations";
import type { BBox, Item, Panel, Vec } from "./types";

export type RepeatLayout = "grid" | "brick";

/** More than this would make a board slow, above all on a phone. A long pen line counts as several items. */
const MAX_REPEATED = 1000;
const POINTS_PER_ITEM = 900;

export function mostCopies(drawing: readonly Item[]): number {
  const weight = drawing.reduce((n, it) => n + 1 + (it.type === "stroke" ? it.points.length / POINTS_PER_ITEM : 0), 0);
  return Math.floor(MAX_REPEATED / Math.max(1, weight));
}

export interface RepeatPlan {
  /** How far each copy is from the drawing. The drawing's own place is left out. */
  offsets: Vec[];
  /** The drawing stands in the area, so it is one piece of the pattern. */
  includesOriginal: boolean;
}

/**
 * Where the copies go: every place whose middle is in the area. An area over the drawing
 * continues from it, an area elsewhere starts at its top left corner. Where the area reaches
 * the edge of `panel`, pieces go over the edge, since the panel hides what sticks out.
 * Null when that is more than `most` copies.
 */
export function planRepeat(drawing: BBox, area: BBox, layout: RepeatLayout, gap: number, most: number, panel?: Panel): RepeatPlan | null {
  const w = drawing.maxX - drawing.minX, h = drawing.maxY - drawing.minY;
  const stepX = w + gap, stepY = h + gap;
  const over = bboxIntersects(drawing, area);
  const x0 = over ? drawing.minX : area.minX, y0 = over ? drawing.minY : area.minY;
  let { minX, minY, maxX, maxY } = area;
  if (panel) {
    const edge = itemBBox(panel), line = panel.width;
    if (minX <= edge.minX + line) minX -= w / 2;
    if (minY <= edge.minY + line) minY -= h / 2;
    if (maxX >= edge.maxX - line) maxX += w / 2;
    if (maxY >= edge.maxY - line) maxY += h / 2;
  }
  // Checked before listing them: a dot across a whole board could be millions.
  if (!(((maxX - minX) / stepX) * ((maxY - minY) / stepY) <= most * 2 + 100)) return null;
  const offsets: Vec[] = [];
  let includesOriginal = false;
  const firstRow = Math.ceil((minY - y0 - h / 2) / stepY);
  for (let row = firstRow; y0 + row * stepY + h / 2 <= maxY; row++) {
    const left = x0 + (layout === "brick" && row % 2 ? stepX / 2 : 0);
    for (let col = Math.ceil((minX - left - w / 2) / stepX); left + col * stepX + w / 2 <= maxX; col++) {
      const x = left + col * stepX, y = y0 + row * stepY;
      if (over && row === 0 && col === 0) includesOriginal = true;
      else if (!panel || insidePanel(panel, { x: x + w / 2, y: y + h / 2 }, Math.hypot(w, h) / 2)) {
        offsets.push({ x: x - drawing.minX, y: y - drawing.minY });
      }
    }
  }
  return offsets.length > most ? null : { offsets, includesOriginal };
}

/** The board with the pattern on it, as one group. Inside `panel` the copies are clipped to it. */
export function repeatItems(items: readonly Item[], ids: ReadonlySet<string>, plan: RepeatPlan, panel?: Panel): { items: readonly Item[]; pattern: string[] } {
  const drawing = items.filter((it) => ids.has(it.id));
  const groupId = newId("g");
  // Panels, connectors and mind maps never belong to a panel.
  const free = drawing.some(isPanel);
  const place = (it: Item) => (free ? it : bindPanel(it, isConnector(it) || (it.type === "note" && it.topic) ? undefined : panel));
  const copies = plan.offsets.flatMap((o) => copyItems(drawing, o.x, o.y)).map((it): Item => ({ ...place(it), groupId }));
  const kept = plan.includesOriginal ? items.map((it) => (ids.has(it.id) ? { ...it, groupId } : it)) : items;
  // Right above the drawing, so what lies over it stays on top.
  const at = items.reduce((top, it, i) => (ids.has(it.id) ? i + 1 : top), 0);
  return {
    items: [...kept.slice(0, at), ...copies, ...kept.slice(at)],
    pattern: [...(plan.includesOriginal ? ids : []), ...copies.map((it) => it.id)],
  };
}
