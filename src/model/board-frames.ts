import { bboxContainsPoint, itemBBox, unionBBox } from "./geometry";
import { newId } from "./ids";
import { withContents } from "./masks";
import { branchIds } from "./mindmap";
import { cleanSpotName } from "./spots";
import { isHidden, type BBox, type BoardJump, type Item, type ShapeItem, type Spot } from "./types";

export type BoardFrame = ShapeItem & { frame: string };
export function isBoardFrame(it?: Item): it is BoardFrame {
  return it?.type === "shape" && !!it.frame;
}

export function makeFrame(box: BBox, name: string, pad = 25): BoardFrame {
  return {
    id: newId("frame"), type: "shape", kind: "rect", frame: cleanSpotName(name) || "Frame",
    color: "#7153be", width: 2, fill: false,
    x1: box.minX - pad, y1: box.minY - pad - (pad ? 32 : 0),
    x2: box.maxX + pad, y2: box.maxY + pad,
  };
}

// Board frames organize editable items. Panels still own their clipping and bleed.
export function frameMembers(items: readonly Item[], ids: ReadonlySet<string>): Set<string> {
  const out = new Set(ids);
  for (const it of items) if (it.frameId && ids.has(it.frameId)) out.add(it.id);
  return withContents(items, branchIds(items, out));
}

export function placedInside(item: Item, f: BoardFrame): boolean {
  const b = itemBBox(item);
  return bboxContainsPoint(itemBBox(f), { x: (b.minX + b.maxX)/2, y: (b.minY + b.maxY)/2 });
}

export function selectionForFrame(items: readonly Item[], ids: ReadonlySet<string>): Set<string> {
  // A panel can contain grouped artwork. Resolve the whole connected selection
  // before moving anything so a protected child cannot be left behind.
  const byId = new Map(items.map(it => [it.id, it]));
  const groups = new Map<string, string>();
  const related = new Map<string, string[]>();
  const bind = (a: string, b: string) => {
    if (!related.has(a)) related.set(a, []);
    if (!related.has(b)) related.set(b, []);
    related.get(a)!.push(b);
    related.get(b)!.push(a);
  };
  for (const it of items) {
    if (it.groupId) {
      const first = groups.get(it.groupId);
      if (first) bind(first, it.id);
      else groups.set(it.groupId, it.id);
    }
    if (it.panelId) bind(it.panelId, it.id);
  }
  const members = new Set<string>();
  const seen = new Set<string>();
  for (const id of branchIds(items, ids)) {
    if (seen.has(id)) continue;
    const unit = new Set([id]);
    let movable = true;
    for (const key of unit) {
      seen.add(key);
      const it = byId.get(key);
      if (!it || it.locked || it.hidden || isBoardFrame(it)) movable = false;
      for (const other of related.get(key) ?? []) unit.add(other);
    }
    if (movable) for (const key of unit) members.add(key);
  }
  for (const it of items) {
    if (it.type === "shape" && it.connector?.from && it.connector.to && !it.locked &&
        !isHidden(it) && !related.has(it.id) && members.has(it.connector.from) && members.has(it.connector.to)) {
      members.add(it.id);
    }
  }
  return members;
}

export function frameItems(items: readonly Item[], f: BoardFrame, ids?: ReadonlySet<string>): Item[] {
  const selected = ids ?? new Set(items.filter(it => !it.frameId && !isHidden(it) && placedInside(it, f)).map(it => it.id));
  const members = selectionForFrame(items, selected);
  return [f, ...items.map(it => members.has(it.id) ? { ...it, frameId: f.id } : it)];
}

// Attach new marks, never re-parent existing art on resize or when the frame passes over it.
export function captureNew(before: readonly Item[], next: readonly Item[], preferred?: string): readonly Item[] {
  if (next.length <= before.length || !before.some(isBoardFrame)) return next;
  const frames = before.filter(isBoardFrame).filter(it => !it.locked && !isHidden(it));
  const page = preferred && frames.find(f => f.id === preferred);
  const old = new Set(before.map(it => it.id));
  let changed = false;
  const result = next.map(it => {
    if (it.frameId || it.locked || isBoardFrame(it) || old.has(it.id)) return it;
    const target = page && placedInside(it, page) ? page : frames.find(f => placedInside(it, f));
    if (!target) return it;
    changed = true;
    return { ...it, frameId: target.id };
  });
  return changed ? result : next;
}

export function resolveFrameIds(items: readonly Item[]): readonly Item[] {
  items = numberNewFrames(items);
  if (!items.some(it => it.frameId)) return items;
  const ids = new Set(items.filter(isBoardFrame).map(f => f.id));
  if (!items.some(it => it.frameId && (!ids.has(it.frameId) || isBoardFrame(it)))) return items;
  return items.map(it => {
    if (!it.frameId || (ids.has(it.frameId) && !isBoardFrame(it))) return it;
    const { frameId: _old, ...free } = it;
    return free;
  });
}

/** Original slides ran back to front. Explicit order survives layer moves. */
export function orderedFrames(items: readonly Item[]): BoardFrame[] {
  return items.filter(isBoardFrame).filter(f => !isHidden(f)).reverse()
    .sort((a, b) => (a.frameOrder ?? Infinity) - (b.frameOrder ?? Infinity));
}

export function reorderFrames(items: readonly Item[], id: string, destination: string): readonly Item[] {
  const frames = orderedFrames(items);
  const from = frames.findIndex(f => f.id === id);
  const to = frames.findIndex(f => f.id === destination);
  if (from < 0 || to < 0 || from === to) return items;
  const slots = frames.map(f => f.frameOrder);
  const useSlots = slots.every((slot,i) => slot !== undefined && (!i || slot > slots[i-1]!));
  frames.splice(to, 0, ...frames.splice(from, 1));
  const order = new Map(frames.map((f, i) => [f.id, useSlots ? slots[i]! : i]));
  return items.map(it => isBoardFrame(it) && order.has(it.id) && order.get(it.id) !== it.frameOrder
    ? { ...it, frameOrder: order.get(it.id) } : it);
}

// A paste, duplicate or new drawing gets a slot after the current slides.
function numberNewFrames(items: readonly Item[]): readonly Item[] {
  if (!items.some(it => isBoardFrame(it) && it.frameOrder === undefined)) return items;
  let next = 0;
  for (const f of items) if (isBoardFrame(f) && f.frameOrder !== undefined) next = Math.max(next, f.frameOrder + 1);
  const result = items.slice();
  for (let i = result.length-1; i >= 0; i--) {
    const f = result[i];
    if (isBoardFrame(f) && f.frameOrder === undefined) result[i] = { ...f, frameOrder: next++ };
  }
  return result;
}

// Fit all visible overflow, in a single pass even with many frames.
export function frameSlides(items: readonly Item[], w: number, h: number): Spot[] {
  const frames = orderedFrames(items);
  if (!frames.length) return [];
  const bounds = new Map(frames.map(f => [f.id, itemBBox(f)]));
  for (const it of items) {
    if (!it.frameId || isHidden(it)) continue;
    const b = bounds.get(it.frameId);
    if (b) bounds.set(it.frameId, unionBBox(b, itemBBox(it)));
  }
  const counts = new Map<string, number>();
  for (const f of frames) counts.set(f.frame, (counts.get(f.frame) ?? 0) + 1);
  return frames.map((f, i) => {
    const b = bounds.get(f.id)!;
    const zoom = Math.max(0.05, Math.min(2, (w-64)/Math.max(1,b.maxX-b.minX), (h-Math.min(238,h*0.42))/Math.max(1,b.maxY-b.minY)));
    return { id: f.id, name: counts.get(f.frame)! > 1 ? f.frame + " · " + (i + 1) : f.frame, zoom, x: (b.minX+b.maxX)/2, y: (b.minY+b.maxY)/2 };
  });
}

export function navigationTarget(jump: BoardJump, frames: readonly Spot[], spots: readonly Spot[]): Spot | undefined {
  if (jump.board) return undefined;
  return (jump.kind === "frame" ? frames : spots).find(s => s.id === jump.id);
}
