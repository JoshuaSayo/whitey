import { frameMembers, isBoardFrame, placedInside } from "./board-frames";
import { framePages, visibleFrameArt } from "./frame-pages";
import { itemBBox } from "./geometry";
import { frameState, isHidden, type Item, type StrokeItem } from "./types";

/** Review an editor snapshot. Only the chosen, independent ink changes ownership.
 * Movement follows panel and map children, but a PDF requires explicit membership. */
export function frameContents(
  items: readonly Item[],
  id: string,
  chosen: ReadonlySet<string> = new Set(),
  bounds = itemBBox,
) {
  const frame = items.find(i => i.id === id);
  if (!isBoardFrame(frame) || isHidden(frame)) return;

  const members = frameMembers(items, new Set([id]));
  const loose: StrokeItem[] = [];
  const attach = new Set<string>();
  let looseText = 0;
  for (const i of items) {
    if (members.has(i.id) || i.frameId || i.panelId || isHidden(i)) continue;
    if (i.type === "stroke" && !i.groupId && !i.locked && placedInside(i, frame)) {
      loose.push(i);
      if (!frame.locked && chosen.has(i.id)) attach.add(i.id);
    }
    // Count unowned text without drawing it or revealing what it says.
    if ((i.type === "text" || (i.type === "note" && !i.edge)) && placedInside(i, frame)) looseText++;
  }

  const next = attach.size ? items.map(i => attach.has(i.id) ? { ...i, frameId: id } : i) : items;
  const blocked = items.some(i => members.has(i.id) && i.locked);
  const moving = next.filter(i => (members.has(i.id) || attach.has(i.id)) && visibleFrameArt(i, id));
  const page = framePages(next, bounds).find(p => p.id === id);
  const box = page?.box ?? {
    minX: Math.min(frame.x1, frame.x2), maxX: Math.max(frame.x1, frame.x2),
    minY: Math.min(frame.y1, frame.y2), maxY: Math.max(frame.y1, frame.y2),
  };
  const printing = page?.items ?? [];
  let clipped = 0;
  for (const i of printing) {
    const b = bounds(i);
    const mask = i[frameState] && !i.bleed ? itemBBox(i[frameState]) : b;
    if (Math.max(b.minX, mask.minX) < box.minX || Math.max(b.minY, mask.minY) < box.minY ||
        Math.min(b.maxX, mask.maxX) > box.maxX || Math.min(b.maxY, mask.maxY) > box.maxY) clipped++;
  }
  return { frame, moving, printing, box, blocked, clipped, loose, looseText, next };
}
