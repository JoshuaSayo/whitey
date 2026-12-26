import {poseName} from "./pose";
import { isPanel } from "./masks";
import { styles } from "./lettering";
import { tableWords } from "./table";
import { bboxIntersects, itemBBox, itemsBBox } from "./geometry";
import { isHidden, type BBox, type Item } from "./types";
import { normalizeForFind } from "./find";

/**
 * One row of the Layers panel. A group is one row (with its members inside it),
 * shown where its topmost member sits. Pen strokes drawn one after another, with
 * nothing else in between, share one "drawing" row, because handwriting makes
 * many strokes and a row for each would bury everything else. A loose item is one row.
 */
export interface LayerEntry {
  /** Stable key: the item id, "group:<groupId>", or "drawing:<id of its bottom stroke>". */
  key: string;
  kind: "item" | "group" | "drawing" | "panel";
  panelId?: string;
  /** Member ids, topmost first. */
  ids: string[];
  groupId?: string;
}

/** Layers in the order the panel shows them: the top of the stack first. */
export function layerEntries(items: readonly Item[]): LayerEntry[] {
  const groups = new Map<string, LayerEntry>();
  const out: LayerEntry[] = [];
  const frames=new Set(items.filter(isPanel).map(i=>i.id));
  let run: LayerEntry | null = null;
  const endRun = () => {
    if (run && run.ids.length > 1) {
      run.kind = "drawing";
      run.key = `drawing:${run.ids[run.ids.length - 1]}`;
    }
    run = null;
  };
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    const frame=isPanel(it)?it.id:it.panelId;
    if(frame && frames.has(frame)){
      endRun();
      const key="panel:"+frame;
      const present=groups.get(key);
      if(present)present.ids.push(it.id);
      else {
        const e:LayerEntry={key,kind:"panel",ids:[it.id],panelId:frame};
        groups.set(key,e);out.push(e);
      }
    } else if (it.groupId) {
      endRun();
      const g = groups.get("group:"+it.groupId);
      if (g) g.ids.push(it.id);
      else {
        const e: LayerEntry = { key: `group:${it.groupId}`, kind: "group", ids: [it.id], groupId: it.groupId };
        groups.set(e.key, e);
        out.push(e);
      }
    } else if (it.type === "stroke") {
      if (run) (run as LayerEntry).ids.push(it.id);
      else {
        run = { key: it.id, kind: "item", ids: [it.id] };
        out.push(run);
      }
    } else {
      endRun();
      out.push({ key: it.id, kind: "item", ids: [it.id] });
    }
  }
  endRun();
  return out;
}

/**
 * Move one layer (an item or a whole group) so it ends up at `toIndex` in the
 * top-first list. Group members end up next to each other. Returns the same
 * array when nothing moves.
 */
export function moveLayer(items: readonly Item[], key: string, toIndex: number): readonly Item[] {
  const entries = layerEntries(items);
  const from = entries.findIndex((e) => e.key === key);
  if (from < 0) return items;
  const to = Math.max(0, Math.min(entries.length - 1, toIndex));
  if (to === from) return items;
  const order = entries.slice();
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  const byId = new Map(items.map((it) => [it.id, it]));
  const out: Item[] = [];
  for (let i = order.length - 1; i >= 0; i--) {
    const ids = order[i].ids;
    for (let j = ids.length - 1; j >= 0; j--) out.push(byId.get(ids[j])!);
  }
  return out;
}

/** Rows that fold open to show their members (groups and drawings). */
export function isFolder(entry: LayerEntry): boolean {
  return entry.kind !== "item";
}

/** Layers whose area touches `area` (the "Overlapping" tab). */
export function overlappingEntries(items: readonly Item[], entries: readonly LayerEntry[], area: BBox): LayerEntry[] {
  const byId = new Map(items.map((it) => [it.id, it]));
  return entries.filter((e) => e.ids.some((id) => bboxIntersects(itemBBox(byId.get(id)!), area)));
}

const SHAPE_NAMES = { diamond: "Diamond", triangle:"Triangle", rect: "Rectangle", ellipse: "Ellipse", line: "Line", arrow: "Arrow", free: "Shape" } as const;

/** A short, friendly name for a layer row. */
export function layerLabel(entry: LayerEntry, byId: ReadonlyMap<string, Item>): string {
  if (entry.panelId) {
    const p=byId.get(entry.panelId);
    if (p && isHidden(p)) return "Hidden panel";
    return (isPanel(p)&&p.panel.name||"Panel")+" · "+Math.max(0,entry.ids.length-1)+(entry.ids.length===2?" item":" items");
  }
  if (entry.kind === "group") return `Group · ${entry.ids.length} items`;
  if (entry.kind === "drawing") return `Drawing · ${entry.ids.length} strokes`;
  return itemLabel(byId.get(entry.ids[0])!);
}

export function itemLabel(it: Item): string {
  if (isHidden(it)) return `Hidden ${layerType(it)}`;
  switch (it.type) {
    case "stroke":
      return it.highlight ? "Highlight" : "Drawing";
    case "shape":
      if(it.frame) return "Frame · " + it.frame;
      if(isPanel(it))return "Panel border";
      return it.connector ? (it.connector.label ? "Connector · " + it.connector.label : "Connector") : it.label || SHAPE_NAMES[it.kind];
    case "note": {
      const text = it.text.trim().replace(/\s+/g, " ");
      if (it.topic) return (it.topic.parent ? "Idea · " : "Mind map · ") + (text.slice(0, 28) || "Untitled");
      if (!text) return "Empty note";
      return `Note: ${text.length > 28 ? `${text.slice(0, 27)}…` : text}`;
    }
    case "table": {
      const words = tableWords(it).replace(/\s+/g, " ");
      return words ? `Table: ${words.length > 28 ? `${words.slice(0, 27)}…` : words}` : `Table · ${it.rows.length} × ${it.cols.length}`;
    }
    case "pose": return poseName(it.pose)+(it.pose.include?" · Pose":" · Guide");
    case "image":
      return it.smudge ? "Smudge" : "Image";
    case "link": {
      const title = it.title.trim().replace(/\s+/g, " ");
      return `Link: ${title.length > 28 ? `${title.slice(0, 27)}…` : title}`;
    }
    case "text": {
      const text = it.text.trim().replace(/\s+/g, " ");
      if (!text) return "Empty text";
      if(it.letter)return styles[it.letter.kind]+" · "+text.slice(0,28);
      return `${it.tex ? "Equation" : "Text"}: ${text.length > 28 ? `${text.slice(0, 27)}…` : text}`;
    }
  }
}

/** Bounding box of a layer, for highlighting and thumbnails. */
export function entryBBox(entry: LayerEntry, byId: ReadonlyMap<string, Item>): BBox {
  return itemsBBox(entry.ids.map((id) => byId.get(id)!));
}

export const layerTypes = {
  note: "Notes", text: "Text", stroke: "Pen", highlight: "Highlights", image: "Pictures",
  shape: "Shapes", connector: "Connectors", link: "Links", table: "Tables", frame: "Frames", panel: "Panels", pose: "Poses",
};

function layerType(it: Item): keyof typeof layerTypes {
  if (it.type === "shape") return it.frame ? "frame" : it.panel ? "panel" : it.connector ? "connector" : "shape";
  return it.type === "stroke" && it.highlight ? "highlight" : it.type;
}

export interface LayerFilter {
  query?: string;
  type?: string;
  frame?: string;
  state?: string;
}

export interface LayerRow {
  entry: LayerEntry;
  childId?: string;
}

/** All filters must match the same item. A match inside a folder reveals just that child. */
export function layerRows(
  entries: readonly LayerEntry[], byId: ReadonlyMap<string, Item>, expanded: ReadonlySet<string>, filter: LayerFilter,
): LayerRow[] {
  const query = normalizeForFind(filter.query ?? "").trim();
  const rows: LayerRow[] = [];
  const active = query || filter.type || filter.frame || filter.state;
  for (const entry of entries) {
    if (active) {
      const parentHit = !query || normalizeForFind(layerLabel(entry, byId)).includes(query);
      const matches = entry.ids.filter(id => {
        const it = byId.get(id)!;
        if (filter.type && layerType(it) !== filter.type) return false;
        if (filter.frame && it.frameId !== filter.frame) return false;
        if (filter.state === "locked" && !it.locked) return false;
        if (filter.state === "unlocked" && it.locked) return false;
        if (filter.state === "hidden" && !isHidden(it)) return false;
        if (filter.state === "visible" && isHidden(it)) return false;
        if (parentHit || normalizeForFind(itemLabel(it)).includes(query)) return true;
        if (isHidden(it)) return false;
        const full = it.type === "note" || it.type === "text" ? it.text : it.type === "link" ? it.title : it.type === "table" ? tableWords(it) : "";
        return normalizeForFind(full).includes(query);
      });
      if (!matches.length) continue;
      if (matches.length !== entry.ids.length || (!parentHit && isFolder(entry))) {
        for (const childId of matches) rows.push({ entry, childId });
        continue;
      }
    }
    rows.push({ entry });
    if (isFolder(entry) && expanded.has(entry.key)) for (const childId of entry.ids) rows.push({ entry, childId });
  }
  return rows;
}

/** Drawing rows are only a convenience. Real groups and clipped panels move as units. */
export function movableLayers(items: readonly Item[], picked: ReadonlySet<string>): Set<string> | null {
  const ids = new Set(picked);
  const groups = new Set<string>();
  let found = 0;
  for (const it of items) {
    if (it.panelId && picked.has(it.panelId)) ids.add(it.id);
    if (!ids.has(it.id)) continue;
    if (it.locked || isHidden(it) || (it.panelId && !picked.has(it.panelId))) return null;
    if (it.groupId) groups.add(it.groupId);
    found++;
  }
  if (!found || found !== ids.size) return null;
  if (groups.size && items.some(it => it.groupId && groups.has(it.groupId) && !ids.has(it.id))) return null;
  return ids;
}

/** Move to an explicit reference, independent of search results or collapsed rows.
 * Focused moves reuse the frame's original slots so outside artwork stays put. */
export function placeLayers(
  items: readonly Item[], picked: ReadonlySet<string>, target: readonly string[], side: "above" | "below",
  scope: readonly Item[] = items,
): readonly Item[] {
  const moving = movableLayers(items, picked);
  if (!moving) return items;
  const anchor = new Set(target.filter(id => !moving.has(id)));
  if (!anchor.size) return items;
  const block: Item[] = [], remaining: Item[] = [];
  let at = -1;
  for (const it of scope) {
    if (moving.has(it.id)) block.push(it);
    else {
      if (anchor.delete(it.id) && (at < 0 || side === "above")) at = remaining.length + (side === "above" ? 1 : 0);
      remaining.push(it);
    }
  }
  if (anchor.size || at < 0 || block.length !== moving.size) return items;
  const next = [...remaining.slice(0, at), ...block, ...remaining.slice(at)];
  if (next.every((it, i) => it === scope[i])) return items;
  if (scope === items) return next;
  const members = new Set(scope.map(it => it.id));
  let i = 0;
  return items.map(it => members.has(it.id) ? next[i++] : it);
}
