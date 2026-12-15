import { isBoardFrame, orderedFrames, type BoardFrame } from "./board-frames";
import { bboxIntersects, itemBBox } from "./geometry";
import { forOutput, type BBox, type Item } from "./types";

export interface FramePage {
  id: string;
  name: string;
  box: BBox;
  items: Item[];
  locked: boolean;
  paper: boolean;
}

/** Only a full inset picture is a page. A renamed import still fits, and editing the
 * picture or the frame later naturally falls back to the full frame rectangle. */
function pageBox(f: BoardFrame, items: readonly Item[]) {
  const minX = Math.min(f.x1, f.x2),
    minY = Math.min(f.y1, f.y2),
    maxX = Math.max(f.x1, f.x2),
    maxY = Math.max(f.y1, f.y2);
  const sheet = items.find(
    (i) =>
      i.type === "image" &&
      !i.rot &&
      Math.abs(i.x - minX - 12) < 0.1 &&
      Math.abs(i.y - minY - 44) < 0.1 &&
      Math.abs(i.x + i.w - maxX + 12) < 0.1 &&
      Math.abs(i.y + i.h - maxY + 12) < 0.1,
  );
  if (sheet?.type === "image")
    return { box: { minX: sheet.x, minY: sheet.y, maxX: sheet.x + sheet.w, maxY: sheet.y + sheet.h }, paper: true };
  return { box: { minX, minY, maxX, maxY }, paper: false };
}

// Membership matters. A private sticky or a second frame can occupy the same
// coordinates. Only explicit members of this page can appear in its preview or PDF.
export function framePages(items: readonly Item[]): FramePage[] {
  const byFrame = new Map<string, Item[]>();
  for (const it of items) {
    if (!it.frameId || isBoardFrame(it) || !forOutput(it) || ((it.type === "image" || it.type === "note") && it.edge))
      continue;
    const members = byFrame.get(it.frameId) ?? [];
    members.push(it);
    byFrame.set(it.frameId, members);
  }
  const result: FramePage[] = [];
  for (const frame of orderedFrames(items)) {
    const members = byFrame.get(frame.id);
    if (!members) continue;
    const { box, paper } = pageBox(frame, members);
    if (!(box.maxX > box.minX && box.maxY > box.minY)) continue;
    const visible = members.filter((i) => bboxIntersects(itemBBox(i), box));
    if (visible.length)
      result.push({ id: frame.id, name: frame.frame, box, paper, items: visible, locked: !!frame.locked });
  }
  return result;
}
