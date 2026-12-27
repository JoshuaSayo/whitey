import { newId } from "./ids";
import { noteTint } from "./palettes";
import { branchState, isHidden, type Item, type MapLayout, type NoteItem, type Topic, type Vec } from "./types";

export type Idea = NoteItem & { topic: Topic };
export const isIdea = (i: Item | undefined): i is Idea => i?.type === "note" && !!i.topic;
export const layouts: MapLayout[] = ["balanced", "right", "down", "free"];

export function cleanTopic(raw: unknown): Topic | undefined {
  if (!raw || typeof raw !== "object") return;
  const t = raw as Topic;
  if (!Number.isSafeInteger(t.order) || t.order < 0) return;
  return {
    order: t.order,
    ...(typeof t.parent === "string" && t.parent ? { parent: t.parent } : {}),
    ...(t.folded === true ? { folded: true } : {}),
    ...(t.layout && layouts.includes(t.layout) ? { layout: t.layout } : {}),
  };
}

/** The caller can safely walk an imported tree, even if the file contained cycles.
 * Repair one bad edge per cycle. A surviving orphan is itself a usable map. */
export function topicIndex(items: readonly Item[]) {
  const topics = new Map(items.filter(isIdea).map(i => [i.id, i]));
  const done = new Set<string>();
  for (const start of topics.values()) {
    if (done.has(start.id)) continue;
    const path = new Set<string>();
    let node: Idea | undefined = start;
    while (node && !done.has(node.id)) {
      path.add(node.id);
      const p: string | undefined = node.topic.parent;
      if (p && (path.has(p) || !topics.has(p))) {
        topics.set(node.id, { ...node, topic: { ...node.topic, parent: undefined } });
        break;
      }
      node = p ? topics.get(p) : undefined;
    }
    for (const id of path) done.add(id);
  }
  const children = new Map<string, Idea[]>();
  for (const n of topics.values()) {
    const p = n.topic.parent;
    if (!p) continue;
    if (!children.has(p)) children.set(p, []);
    children.get(p)!.push(n);
  }
  for (const list of children.values()) list.sort((a, b) => a.topic.order - b.topic.order);
  function root(n: Idea): Idea {
    let t = topics.get(n.id)!;
    while (t.topic.parent) t = topics.get(t.topic.parent)!;
    return t;
  }
  return { topics, children, root };
}

/** Keep folds independent of layer visibility, history and clipboard serialization. */
export function reconcileMap(items: readonly Item[]): readonly Item[] {
  if (!items.some(i => isIdea(i) || i[branchState])) return items;
  const { topics, children } = topicIndex(items);
  const order = [...topics.values()].filter(n => !n.topic.parent);
  const state = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const n of order) {
    for (const c of children.get(n.id) ?? []) {
      if (n.topic.folded || state.get(n.id) === -1) state.set(c.id, -1);
      order.push(c);
    }
  }
  for (let i = order.length - 1; i >= 0; --i) {
    const n = order[i], p = n.topic.parent;
    const count = counts.get(n.id) ?? 0;
    if (p) counts.set(p, (counts.get(p) ?? 0) + count + 1);
    if (n.topic.folded && !count) topics.set(n.id, { ...n, topic: { ...n.topic, folded: undefined } });
    else if (n.topic.folded && !state.has(n.id)) state.set(n.id, count);
  }
  let changed = false;
  const next = items.map(it => {
    const item = topics.get(it.id) ?? it;
    let value = state.get(it.id);
    const c = it.type === "shape" && it.connector;
    if (c && [c.from, c.to].some(id => id && state.get(id) === -1)) value = -1;
    if (item !== it || value !== item[branchState]) changed = true;
    return value === item[branchState] ? item : { ...item, [branchState]: value };
  });
  return changed ? next : items;
}

export function branchIds(items: readonly Item[], selected: ReadonlySet<string>): ReadonlySet<string> {
  if (!items.some(i => isIdea(i) && selected.has(i.id))) return selected;
  const { children } = topicIndex(items);
  const ids = new Set(selected);
  for (const id of ids) for (const c of children.get(id) ?? []) if (!c.locked) ids.add(c.id);
  return ids;
}

export function openAncestors(items: readonly Item[], id: string): readonly Item[] {
  if (!items.some(i => i.id === id && isIdea(i) && i[branchState] === -1)) return items;
  const { topics } = topicIndex(items);
  const reveal = new Set<string>();
  let parent = topics.get(id)?.topic.parent;
  while (parent) {
    const n = topics.get(parent)!;
    if (n.topic.folded) reveal.add(parent);
    parent = n.topic.parent;
  }
  if (!reveal.size) return items;
  return items.map(i => isIdea(i) && reveal.has(i.id) ? { ...i, topic: { ...i.topic, folded: undefined } } : i);
}

export function newMap(at: Vec, zoom: number, color: string): Idea {
  const w = 214 / zoom, h = 78 / zoom;
  return { id: newId("n"), type: "note", text: "", x: at.x - w / 2, y: at.y - h / 2, w, h,
    fontSize: 21 / zoom, color, topic: { order: 0 } };
}

export function newIdea(parent: Idea, order: number, palette: string[], count: number): Idea {
  const scale = parent.fontSize / (parent.topic.parent ? 18 : 21);
  const colors = palette.length ? palette : ["#7b5bd5"];
  const color = parent.topic.parent ? parent.color : noteTint(colors[(count + 1) % colors.length]);
  return { id: newId("n"), type: "note", text: "", w: 176 * scale, h: 62 * scale, fontSize: 18 * scale,
    x: parent.x + parent.w + 80 * scale, y: parent.y + count * 94 * scale,
    color, topic: { parent: parent.id, order } };
}

/** Measure subtrees bottom-up, then place them top-down. The root stays fixed.
 * Work iteratively so even a deep imported tree does not consume the call stack. */
export function arrangeMap(items: readonly Item[], member: Idea, layout?: MapLayout): readonly Item[] {
  const { root, children } = topicIndex(items);
  const center = root(member);
  const mode = layout ?? center.topic.layout ?? "balanced";
  const placed = new Map<string, Idea>();
  if (layout) placed.set(center.id, { ...center, topic: { ...center.topic, layout } });
  if (mode !== "free") {
    const down = mode === "down";
    const scale = center.fontSize / 21, gap = 30 * scale, reach = 82 * scale;
    const cross = (n: Idea) => down ? n.w : n.h;
    const axis = (n: Idea) => down ? n.h : n.w;
    const kids = (n: Idea) => n.topic.folded ? [] : children.get(n.id) ?? [];
    const span = new Map<string, number>();
    const total = (list: Idea[]) => list.reduce((sum, n) => sum + span.get(n.id)! + gap, -gap);
    const queue = [center];
    for (const n of queue) for (const c of kids(n)) queue.push(c);
    for (let i = queue.length - 1; i >= 0; --i) {
      const n = queue[i];
      span.set(n.id, Math.max(cross(n), total(kids(n))));
    }
    const side = new Map<string, number>();
    for (const n of queue) {
      const parent = placed.get(n.id) ?? n;
      const list = kids(n);
      if (!list.length) continue;
      const split = n === center && mode === "balanced";
      for (const sign of split ? [1, -1] : [side.get(n.id) ?? 1]) {
        const group = split ? list.filter((_, i) => (i % 2 ? -1 : 1) === sign) : list;
        let cursor = (down ? parent.x : parent.y) + (cross(parent) - total(group)) / 2;
        for (const child of group) {
          const size = span.get(child.id)!;
          const along = (down ? parent.y : parent.x) + (sign > 0 ? axis(parent) + reach : -axis(child) - reach);
          const across = cursor + (size - cross(child)) / 2;
          const x = down ? across : along, y = down ? along : across;
          if (!child.locked && (child.x !== x || child.y !== y)) placed.set(child.id, { ...child, x, y });
          side.set(child.id, sign);
          cursor += size + gap;
        }
      }
    }
  }
  return placed.size ? items.map(i => placed.get(i.id) ?? i) : items;
}

/** The links are derived, never separate deletable shapes. Canvas and SVG share the path. `night`: they go on dark paper. */
export function mapLinks(items: readonly Item[], night = false): { d: string; color: string; width: number }[] {
  if (!items.some(isIdea)) return [];
  const nodes = new Map(items.filter(isIdea).filter(n => !isHidden(n)).map(n => [n.id, n]));
  const paths = [];
  for (const child of nodes.values()) {
    const p = child.topic.parent && nodes.get(child.topic.parent);
    if (!p) continue;
    let x = p.x + p.w / 2, y = p.y + p.h / 2;
    let u = child.x + child.w / 2, v = child.y + child.h / 2;
    const horizontal = Math.abs(x - u) >= (p.w + child.w) / 2;
    // Start just inside the edge so the curve leaves the paper at a right angle.
    if (horizontal) {
      const sign = Math.sign(u - x);
      if (!p.rot) x += sign * p.w * 0.48;
      if (!child.rot) u -= sign * child.w * 0.48;
    } else {
      const sign = Math.sign(v - y);
      if (!p.rot) y += sign * p.h * 0.48;
      if (!child.rot) v -= sign * child.h * 0.48;
    }
    const mx = (x + u) / 2, my = (y + v) / 2;
    const controls = horizontal ? [mx, y, mx, v] : [x, my, u, my];
    paths.push({ d: "M" + x + " " + y + " C" + controls.join(" ") + " " + u + " " + v,
      color: night ? child.color : branchInk(child.color), width: child.fontSize * 0.21 });
  }
  return paths;
}

// Give pale paper enough contrast against the white canvas.
export function branchInk(color: string): string {
  const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  return "rgb(" + rgb.map(c => Math.round(Math.max(0, c * 1.6 - 242))).join(",") + ")";
}
