import { isBoardFrame, type BoardFrame } from "./board-frames";
import { followTargets, isConnector } from "./connectors";
import { bboxIntersects, inflate, isEmptyBBox, itemBBox, itemsBBox, translateItem, unionBBox } from "./geometry";
import { isIdea } from "./mindmap";
import { isHidden, type BBox, type Item } from "./types";

export type RoomAxis = "x" | "y";
type Unit = { members: Item[]; box: BBox; fixed: boolean };
type RoomPreview = { items: readonly Item[]; moved: number; error: string; conflict?: BBox };

// A clipped picture can extend far beyond its panel. Its panel already occupies
// the visible footprint. An attached arrow follows the layout instead of driving it.
function footprint(it: Item) {
  return !isHidden(it) && (!it.panelId || it.bleed) &&
    !(isConnector(it) && (it.connector.from || it.connector.to));
}

function freeEnd(it: Item): BBox | undefined {
  if (!isConnector(it) || isHidden(it) || (it.panelId && !it.bleed)) return;
  const { from, to } = it.connector;
  if (!!from === !!to) return;
  const x = from ? it.x2 : it.x1, y = from ? it.y2 : it.y1;
  return { minX: x, minY: y, maxX: x, maxY: y };
}

function unitsFor(items: readonly Item[], frame?: BoardFrame) {
  const byId = new Map(items.map(it => [it.id, it]));
  const links = new Map<Item, Item[]>();
  const groups = new Map<string, string>();
  const pinned = new Set<string>();
  function bind(it: Item, id: string) {
    const other = byId.get(id);
    if (!other) { pinned.add(it.id); return; }
    if (!links.has(it)) links.set(it, []);
    if (!links.has(other)) links.set(other, []);
    links.get(it)!.push(other);
    links.get(other)!.push(it);
  }
  for (const it of items) {
    if (it.groupId) {
      const first = groups.get(it.groupId);
      if (first) bind(it, first);
      else groups.set(it.groupId, it.id);
    }
    if (it.panelId) bind(it, it.panelId);
    if (it.frameId && it.frameId !== frame?.id) bind(it, it.frameId);
    if (isIdea(it) && it.topic.parent) bind(it, it.topic.parent);
    if (it.type === "text" && it.letter?.join) bind(it, it.letter.join);
    // A locked connector is also an instruction not to move either anchor.
    if (it.locked || it.hidden) {
      pinned.add(it.id);
      if (isConnector(it)) {
        if (it.connector.from) pinned.add(it.connector.from);
        if (it.connector.to) pinned.add(it.connector.to);
      }
    }
    if (frame && it.frameId !== frame.id) pinned.add(it.id);
  }

  const units: Unit[] = [];
  const seen = new Set<Item>();
  for (const first of items) {
    if (seen.has(first)) continue;
    const members = [first];
    seen.add(first);
    for (const it of members) {
      for (const next of links.get(it) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        members.push(next);
      }
    }
    let box = itemsBBox(members.filter(footprint));
    // A connector with only one target still has a free point on the board.
    for (const it of members) {
      const point = freeEnd(it);
      if (point) box = unionBBox(box, point);
    }
    if (!isEmptyBBox(box)) units.push({ members, box, fixed: members.some(it => pinned.has(it.id)) });
  }
  return units;
}

function grow(f: BoardFrame, axis: RoomAxis, gap: number): BoardFrame {
  const edge = axis === "x" ? (f.x2 >= f.x1 ? "x2" : "x1") : (f.y2 >= f.y1 ? "y2" : "y1");
  return { ...f, [edge]: f[edge] + gap };
}

function overlap(a: BBox, b: BBox) {
  return Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)) *
    Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY));
}

// Index the snapshot once. A group straddling the divider can leave one child
// far beyond it, so check actual footprints, including those stationary children.
type CollisionTest = (before: BBox, after: BBox, moving: Set<Item>) => BBox | undefined;
function collisionTest(items: Item[]): CollisionTest {
  const box = itemsBBox(items);
  if (items.length <= 12) return (before, after, moving) => {
    for (const it of items) {
      if (moving.has(it)) continue;
      const b = itemBBox(it);
      if (overlap(after, b) > overlap(before, b) + 1e-6) return b;
    }
  };
  const key = box.maxX - box.minX > box.maxY - box.minY ? "minX" : "minY";
  const sorted = items.slice().sort((a, b) => itemBBox(a)[key] - itemBBox(b)[key]);
  const mid = Math.floor(sorted.length / 2);
  const left = collisionTest(sorted.slice(0, mid)), right = collisionTest(sorted.slice(mid));
  return (before, after, moving) => bboxIntersects(box, after)
    ? left(before, after, moving) ?? right(before, after, moving) : undefined;
}

/** A board-wide move treats each frame as one unit. In frame scope the far
 * edge expands with its contents. The same plan can preview every drag. */
export function planMakeRoom(items: readonly Item[], frameId?: string) {
  const frame = frameId ? items.find((it): it is BoardFrame => it.id === frameId && isBoardFrame(it)) : undefined;
  const units = unitsFor(items, frame);
  const inScope = (it: Item) => !frame || it === frame || it.frameId === frame.id;
  const visible = items.filter(it => !isHidden(it) && (!it.panelId || it.bleed));
  const bounds = itemsBBox(visible.filter(inScope));
  // Keep eye-hidden layers protected without painting them in the preview.
  const obstacles = items.filter(it => it !== frame && (!it.panelId || it.bleed) &&
    (footprint(it) || it.locked || it.hidden));
  const collide = collisionTest(obstacles);
  const outside = frame ? collisionTest(obstacles.filter(it => !inScope(it))) : undefined;
  const movable = units.filter(unit => !unit.fixed);
  const pinned = units.filter(u => u.fixed && u.members.some(it => it !== frame && inScope(it))).length;
  const invalidFrame = frameId !== undefined && (!frame || frame.locked || frame.hidden || frame.groupId);

  function suggest(axis: RoomAxis) {
    const key = axis === "x" ? "minX" : "minY";
    const far = axis === "x" ? "maxX" : "maxY";
    const starts = movable.map(u => u.box[key]).sort((a, b) => a - b);
    if (!starts.length) return Math.floor(isEmptyBBox(bounds) ? 0 : bounds[key]);
    const start = starts[Math.floor(starts.length / 2)];
    let prior = -Infinity;
    for (const u of movable) if (u.box[key] < start) prior = Math.max(prior, u.box[far]);
    return Math.floor(Number.isFinite(prior) && prior < start ? (prior + start) / 2 : start);
  }

  function preview(axis: RoomAxis, at: number, gap: number): RoomPreview {
    const stop = (error: string, conflict?: BBox): RoomPreview => ({ items, moved: 0, error, conflict });
    if (invalidFrame) return stop("Choose an unlocked, ungrouped frame or the whole board.");
    if (!Number.isFinite(at) || !Number.isInteger(gap) || gap <= 0 || gap > 10000)
      return stop("Use a valid position and a gap from 1 to 10,000.");
    const key = axis === "x" ? "minX" : "minY";
    const moving = new Set<Item>();
    for (const unit of movable) {
      if (unit.box[key] >= at) for (const it of unit.members) moving.add(it);
    }
    if (!moving.size) return stop(movable.length
      ? "Nothing moves here. Place the divider before an item."
      : "No movable items here. Check locked or hidden layers.");
    const dx = axis === "x" ? gap : 0, dy = axis === "y" ? gap : 0;
    const expanded = frame && grow(frame, axis, gap);
    if (frame && expanded) {
      const hit = outside!(itemBBox(frame), itemBBox(expanded), moving);
      if (hit) return stop("The frame would overlap other work. Try a smaller gap.", hit);
    }
    for (const it of moving) {
      const point = freeEnd(it);
      if (!point && !footprint(it)) continue;
      const b = point && it.type === "shape" ? inflate(point, it.width / 2 + 1) : itemBBox(it);
      const hit = collide(b, { minX: b.minX + dx, maxX: b.maxX + dx, minY: b.minY + dy, maxY: b.maxY + dy }, moving);
      if (hit) return stop("Items would overlap work that stays put. Try a smaller gap.", hit);
    }
    const next = followTargets(items.map(it => it === frame && expanded ? expanded :
      moving.has(it) ? translateItem(it, dx, dy) : it));
    // Even a stationary elbow can reroute if nearby artwork changes.
    const locked = items.find((it, i) => it.locked && next[i] !== it);
    if (locked) return stop("This would change a locked item. Try a different gap.", itemBBox(locked));
    return { items: next, moved: moving.size, error: "" };
  }
  return { bounds, pinned, suggest, preview };
}
