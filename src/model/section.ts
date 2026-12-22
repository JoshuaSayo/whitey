import { isBoardFrame, orderedFrames, placedInside } from "./board-frames";
import { isVisibleSource } from "./connected";
import { followTargets } from "./connectors";
import { createDocument } from "./document";
import { itemBBox } from "./geometry";
import { overlapsPanel } from "./panel-visibility";
import { isPanel, resolvePanels } from "./masks";
import { isIdea, reconcileMap } from "./mindmap";
import { clipContents, withNewIds } from "./paste";
import type { Item, StrokeItem, View, WhiteyDocument } from "./types";

export interface SectionChoices {
  frames?: ReadonlySet<string>;
  loose?: ReadonlySet<string>;
}

export interface SectionPlan {
  items: Item[];
  targets: { id: string; name: string; count: number }[];
  loose: StrokeItem[];
  droppedLinks: number;
  keptLinks: number;
  hidden: number;
  cropped: boolean;
  outside: number;
}

/** Keep source IDs until placement so the same plan can drive previews and file handoff. */
export function planSection(
  items: readonly Item[],
  selection: ReadonlySet<string>,
  choices: SectionChoices = {},
): SectionPlan {
  const source = resolvePanels(reconcileMap(items));
  const byId = new Map(source.map(i => [i.id, i]));
  const frames = orderedFrames(source);
  const available = new Set(frames.map(f => f.id));
  const hidden = new Set<string>();
  // Index ownership once, including locked members. Unlike a move, a copy never edits them.
  const children = new Map<string, Item[]>();
  function bind(id: string, child: Item) {
    const list = children.get(id);
    if (list) list.push(child);
    else children.set(id, [child]);
  }
  for (const i of source) {
    if (!isVisibleSource(i, available)) hidden.add(i.id);
    if (i.frameId) bind(i.frameId, i);
    if (isIdea(i) && i.topic.parent) bind(i.topic.parent, i);
    if (i.panelId) {
      const panel = byId.get(i.panelId);
      if (!isPanel(panel) || (!i.bleed && !overlapsPanel(i, panel))) hidden.add(i.id);
      if (isPanel(panel)) bind(panel.id, i);
    }
  }
  // A hidden parent must not reveal a child when the parent is omitted.
  for (const id of hidden) for (const child of children.get(id) ?? []) hidden.add(child.id);

  function members(roots: ReadonlySet<string>) {
    const ids = new Set<string>();
    for (const id of roots) if (byId.has(id)) ids.add(id);
    for (const id of ids) {
      const parentFrame = byId.get(id)?.frameId;
      for (const child of children.get(id) ?? []) {
        if (!child.frameId || child.frameId === parentFrame || roots.has(child.frameId)) ids.add(child.id);
      }
    }
    // A selected panel child needs its mask, but this does not select its siblings.
    const masks = new Set<string>();
    for (const id of ids) {
      const owner = byId.get(id)?.panelId;
      if (owner && !hidden.has(id)) masks.add(owner);
    }
    for (const id of masks) ids.add(id);
    return ids;
  }

  const base = members(selection);
  const direct = new Set<string>();
  for (const id of base) {
    const jump = byId.get(id)?.jump;
    if (!hidden.has(id) && jump?.kind === "frame" && !jump.board && available.has(jump.id) && !base.has(jump.id))
      direct.add(jump.id);
  }

  // Only the original selection can offer destinations. Never follow a chain implicitly.
  const targets: SectionPlan["targets"] = [];
  const roots = new Set(selection);
  const names = new Map<string, number>();
  for (const f of frames) names.set(f.frame, (names.get(f.frame) ?? 0) + 1);
  frames.forEach((f, index) => {
    if (!direct.has(f.id)) return;
    const name = names.get(f.frame)! > 1 ? f.frame + " · " + (index + 1) : f.frame;
    let count = 0;
    for (const id of members(new Set([f.id]))) if (!hidden.has(id) && !base.has(id)) count++;
    targets.push({ id: f.id, name, count });
    if (choices.frames?.has(f.id)) roots.add(f.id);
  });

  const included = roots.size === selection.size ? base : members(roots);
  const chosen = source.filter(isBoardFrame).filter(f => included.has(f.id) && !hidden.has(f.id) && !f.locked);
  const loose: StrokeItem[] = [];
  const kept: Item[] = [];
  let outside = 0, skipped = 0, links = 0;
  for (let i of source) {
    if (!included.has(i.id)) {
      if (i.type !== "stroke" || i.frameId || i.panelId || i.groupId || i.locked || hidden.has(i.id)) continue;
      const frame = chosen.find(f => placedInside(i, f));
      if (!frame) continue;
      loose.push(i);
      if (!choices.loose?.has(i.id)) continue;
      i = { ...i, frameId: frame.id };
    }
    if (hidden.has(i.id)) {
      skipped++;
      continue;
    }
    if (i.frameId && included.has(i.frameId)) {
      const f = itemBBox(byId.get(i.frameId)!);
      const b = itemBBox(i);
      if (b.minX < f.minX || b.maxX > f.maxX || b.minY < f.minY || b.maxY > f.maxY) outside++;
    }
    if (i.jump) links++;
    kept.push(i);
  }

  const result = clipContents(kept);
  const keptLinks = result.filter(i => i.jump).length;
  return {
    items: result,
    targets,
    loose,
    droppedLinks: links - keptLinks,
    keptLinks,
    hidden: skipped,
    cropped: result.some(i => (i.type === "image" && !!i.crop) || (!!i.panelId && !i.bleed)),
    outside,
  };
}

/** Preserve the section's presentation order and append it after all existing slides. */
export function copySectionItems(items: readonly Item[], destination: readonly Item[]): Item[] {
  let next = 0;
  for (const f of destination) if (isBoardFrame(f)) next = Math.max(next, (f.frameOrder ?? -1) + 1);
  const order = new Map(orderedFrames(items).map((f, index) => [f.id, next + index]));
  const copies = withNewIds(items).map((i, index) =>
    isBoardFrame(i) ? { ...i, frameOrder: order.get(items[index].id) } : i);
  return [...followTargets(copies)];
}

/** Start clean. Handoff embeds just the assets referenced by this reviewed subset. */
export function sectionDocument(doc: WhiteyDocument, items: readonly Item[], view: View): WhiteyDocument {
  return {
    ...createDocument(),
    items: copySectionItems(items, []),
    view: { ...view },
    ...(doc.look ? { look: { ...doc.look } } : {}),
  };
}
