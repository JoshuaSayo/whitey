import { obstacles, routeAround } from "./routing";
import { isBoardFrame, resolveFrameIds } from "./board-frames";
import { cleanAt } from "./connector-path";
import { shapeLoops } from "./outline-shape";
import { linkBalloons, lettered } from "./lettering";
import { resolvePanels } from "./masks";
import { isHidden } from "./types";
import { isIdea, reconcileMap } from "./mindmap";
import { bboxContainsPoint, hitTest, inflate, itemBBox, itemRotation, localBox, rotatePoint, unionBBox } from "./geometry";
import type { BBox, Connector, Item, ShapeItem, Vec } from "./types";

export type Line = ShapeItem & { kind: "line" | "arrow" };
export function isLine(it: Item | undefined): it is Line {
  return it?.type === "shape" && (it.kind === "line" || it.kind === "arrow");
}

export function pinned(s: ShapeItem): boolean {
  return !!(s.connector?.from || s.connector?.to);
}

/** Keep the other point fixed, even when the two ends cross. */
export function aimEnd(s: ShapeItem, end: "from" | "to", p: Vec, constrain = false): ShapeItem {
  const first = end === "from";
  let { x, y } = p;
  if (constrain) {
    const ax = first ? s.x2 : s.x1, ay = first ? s.y2 : s.y1;
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(y - ay, x - ax) / step) * step;
    const length = Math.hypot(x - ax, y - ay);
    x = ax + length * Math.cos(angle);
    y = ay + length * Math.sin(angle);
  }
  return first ? { ...s, x1: x, y1: y } : { ...s, x2: x, y2: y };
}

/** Older drawings could acquire pins just by crossing two items. Restore a
 * plain vector where possible. Labels, routes and nonstandard heads survive. */
export function detachLine(s: ShapeItem): ShapeItem {
  const { connector, ...shape } = s;
  if (!connector) return s;
  const { route, heads, label, at } = connector;
  const kind = heads === "none" ? "line" : "arrow";
  if (route === "straight" && !label && (heads === "none" || heads === "end")) return { ...shape, kind };
  return { ...shape, kind, connector: { route, heads, ...(label ? { label, ...(at !== undefined ? { at } : {}) } : {}) } };
}

export type Connected = ShapeItem & { connector: Connector };
export function isConnector(it: Item | undefined): it is Connected {
  return it?.type === "shape" && !!it.connector;
}

export const LABEL_LIMIT = 48;
export function cleanConnector(raw: unknown): Connector | undefined {
  if (!raw || typeof raw !== "object") return;
  const c = raw as Partial<Connector>;
  const label = typeof c.label === "string" ? Array.from(c.label.trim().replace(/\s+/g, " ")).slice(0, LABEL_LIMIT).join("") : "";
  return {
    route: c.route === "curved" || c.route === "elbow" ? c.route : "straight",
    heads: c.heads === "start" || c.heads === "both" || c.heads === "none" ? c.heads : "end",
    ...(typeof c.from === "string" && c.from ? { from: c.from } : {}),
    ...(typeof c.to === "string" && c.to ? { to: c.to } : {}),
    ...(label ? { label, ...(cleanAt(c.at) !== undefined ? { at: cleanAt(c.at) } : {}) } : {}),
  };
}

// Connect to a member by ID. Outside a group it stands for the whole group.
// Inside the same group, the two members remain separate targets.
type Target = { x: number; y: number; w: number; h: number; rot: number; ellipse: boolean; kind?: ShapeItem['kind']; sides?: Vec[] };
function boxTarget(b: BBox): Target {
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, w: b.maxX - b.minX, h: b.maxY - b.minY, rot: 0, ellipse: false };
}

function targetBox(item: Item, groups: Map<string, BBox>, other?: Item): Target {
  if (item.groupId && item.groupId !== other?.groupId) return boxTarget(groups.get(item.groupId)!);
  if (item.type === "stroke" || (item.type === "shape" && (item.kind === "line" || item.kind === "arrow"))) return boxTarget(itemBBox(item));
  const { cx, cy, w, h } = localBox(item);
  // Round corners and free forms leave parts of the box empty.
  const sides = item.type === "shape" && !item.panel && (item.round || item.outline) ? shapeLoops(item)?.[0].map(p => ({ x: p.x - cx, y: p.y - cy })) : undefined;
  return { x: cx, y: cy, w, h, sides, rot: itemRotation(item), kind: item.type === "shape" ? item.kind : undefined, ellipse: item.type === "shape" && item.kind === "ellipse" };
}

/** How many times `d` it takes to leave the outline for good, going from (0, 0). */
function farthest(sides: readonly Vec[], d: Vec): number {
  let best = 0;
  sides.forEach((a, i) => {
    const b = sides[(i + 1) % sides.length], ex = b.x - a.x, ey = b.y - a.y;
    const cross = d.x * ey - d.y * ex;
    if (!cross) return;
    const t = (a.x * ey - a.y * ex) / cross, u = (a.x * d.y - a.y * d.x) / cross;
    if (u >= 0 && u <= 1) best = Math.max(best, t);
  });
  return best;
}

// Cast a ray in the unturned frame so attachment points follow rotation too.
function boundary(t: Target, towards: Vec, axis: Connector["elbowAxis"], fallback: number): Vec {
  let dx = towards.x - t.x, dy = towards.y - t.y;
  if (dx === 0 && dy === 0) dx = fallback;
  if (axis === "x") { dx ||= fallback; dy = 0; }
  if (axis === "y") { dy ||= fallback; dx = 0; }
  const d = rotatePoint(dx, dy, 0, 0, -t.rot);
  const u = Math.abs(d.x) / Math.max(t.w / 2, 0.5);
  const v = Math.abs(d.y) / Math.max(t.h / 2, 0.5);
  const hit = t.sides && farthest(t.sides, d);
  if (hit) return { x: t.x + dx * hit, y: t.y + dy * hit };
  const signedY = d.y < 0 ? -v : v;
  const scale = 1 / (t.kind === "diamond" ? u + v :
    t.kind === "triangle" ? Math.max(signedY, 2*u - signedY) :
    t.ellipse ? Math.hypot(u, v) : Math.max(u, v));
  return { x: t.x + dx * scale, y: t.y + dy * scale };
}

function indexTargets(items: readonly Item[]) {
  const byId = new Map<string, Item>();
  const groups = new Map<string, BBox>();
  for (const it of items) {
    if (isConnector(it)) continue; // No cycles, even with imported boards.
    byId.set(it.id, it);
    if (it.groupId) {
      const prev = groups.get(it.groupId);
      groups.set(it.groupId, prev ? unionBBox(prev, itemBBox(it)) : itemBBox(it));
    }
  }
  return { byId, groups };
}

function resolve(s: Connected, index: ReturnType<typeof indexTargets>): Connected {
  const { byId, groups } = index;
  const c = s.connector;
  const from = c.from ? byId.get(c.from) : undefined;
  const to = c.to && c.to !== c.from ? byId.get(c.to) : undefined;
  const a = from ? targetBox(from, groups, to) : null;
  const b = to ? targetBox(to, groups, from) : null;
  const start = a ?? { x: s.x1, y: s.y1 };
  const end = b ?? { x: s.x2, y: s.y2 };
  const axis = c.route === "elbow" && (a || b)
    ? (Math.abs(end.x - start.x) >= Math.abs(end.y - start.y) ? "x" : "y") : undefined;
  const p = a ? boundary(a, end, axis, 1) : start;
  const q = b ? boundary(b, start, axis, -1) : end;
  const kind = c.heads === "none" ? "line" : "arrow";
  if (from?.id === c.from && to?.id === c.to && kind === s.kind && c.elbowAxis === axis &&
      p.x === s.x1 && p.y === s.y1 && q.x === s.x2 && q.y === s.y2) return s;
  return { ...s, kind, x1: p.x, y1: p.y, x2: q.x, y2: q.y,
    connector: { ...c, from: from?.id, to: to?.id, elbowAxis: axis } };
}

/** Reflow before recording history. Deletion frees just the orphaned end. */
export function followTargets(items: readonly Item[]): readonly Item[] {
  items = linkBalloons(resolvePanels(reconcileMap(resolveFrameIds(items))));
  if (!items.some(isConnector)) return items;
  const index = indexTargets(items);
  const nearby = items.some(i => isConnector(i) && (i.connector.label || i.connector.route === "elbow")) ? obstacles(items) : null;
  let changed = false;
  const next = items.map(it => {
    if (!isConnector(it)) return it;
    const line = resolve(it, index);
    const resolved = nearby ? routeAround(line, nearby) : line;
    if (resolved !== it) changed = true;
    return resolved;
  });
  return changed ? next : items;
}

function targetAt(items: readonly Item[], at: Vec, reach: number, skip?: string): Item | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (isBoardFrame(it) || it.id === skip || isHidden(it) || isConnector(it) || (it.type === "stroke" && !it.groupId)) continue;
    if (!bboxContainsPoint(inflate(itemBBox(it), reach), at)) continue;
    if (it.type === "shape" && it.kind !== "line" && it.kind !== "arrow") {
      if (hitTest({ ...it, fill: true }, at, reach)) return it;
    } else if (hitTest(it, at, reach)) return it;
  }
}

export function connectShape(s: ShapeItem, items: readonly Item[], reach: number, explicit = false): ShapeItem {
  if (s.kind !== "line" && s.kind !== "arrow") return s;
  const a = targetAt(items, { x: s.x1, y: s.y1 }, reach, s.id);
  const b = targetAt(items, { x: s.x2, y: s.y2 }, reach, s.id);
  // Drawing across one photo or in empty space should still make ordinary ink.
  if (!explicit && (!a || !b || a === b)) return s;
  const connector: Connector = {
    route: "straight", heads: s.kind === "arrow" ? "end" : "none", ...s.connector,
    from: a?.id, to: a === b ? undefined : b?.id,
  };
  return resolve({ ...s, connector }, indexTargets(items));
}

export function dragEnd(s: Connected, end: "from" | "to", p: Vec, items: readonly Item[], reach: number): Connected {
  const other = s.connector[end === "from" ? "to" : "from"];
  const target = targetAt(items, p, reach, other);
  return {
    ...aimEnd(s, end, p),
    connector: { ...s.connector, [end]: target?.id },
  };
}

/** A copied endpoint may only bind to an object in the same copy. */
export function remapConnections(originals: readonly Item[], copies: Item[]): Item[] {
  if (!copies.some(i => isBoardFrame(i) || i.jump || i.frameId || isConnector(i) || isIdea(i) || i.panelId || lettered(i))) return copies;
  const ids = new Map(originals.map((it, i) => [it.id, copies[i].id]));
  return copies.map(it => {
    if (isBoardFrame(it)) it = { ...it, frameOrder: undefined };
    if (it.frameId) it = { ...it, frameId: ids.get(it.frameId) };
    if (it.jump?.kind === "frame" && !it.jump.board && ids.has(it.jump.id)) {
      it = { ...it, jump: { kind: "frame", id: ids.get(it.jump.id)! } };
    }
    if(lettered(it)){
      const {cue: _cue, join,...style}=it.letter;
      return {...it,panelId:it.panelId&&ids.get(it.panelId),letter:{...style,join:join&&ids.get(join)}};
    }
    if (it.panelId && ids.has(it.panelId)) it = { ...it, panelId: ids.get(it.panelId) };
    if (isIdea(it) && it.topic.parent) {
      return { ...it, topic: { ...it.topic, parent: ids.get(it.topic.parent) } };
    }
    if (!isConnector(it)) return it;
    const c = it.connector;
    return { ...it, connector: { ...c, from: c.from && ids.get(c.from), to: c.to && ids.get(c.to) } };
  });
}
