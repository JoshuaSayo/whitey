import {poseName} from "./pose";
import { isPanel } from "./masks";
import { styles } from "./lettering";
import { bboxIntersects, itemBBox, itemsBBox } from "./geometry";
import type { BBox, Item } from "./types";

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

const SHAPE_NAMES = { diamond: "Diamond", triangle:"Triangle", rect: "Rectangle", ellipse: "Ellipse", line: "Line", arrow: "Arrow" } as const;

/** A short, friendly name for a layer row. */
export function layerLabel(entry: LayerEntry, byId: ReadonlyMap<string, Item>): string {
  if (entry.panelId) {
    const p=byId.get(entry.panelId);
    return (isPanel(p)&&p.panel.name||"Panel")+" · "+Math.max(0,entry.ids.length-1)+(entry.ids.length===2?" item":" items");
  }
  if (entry.kind === "group") return `Group · ${entry.ids.length} items`;
  if (entry.kind === "drawing") return `Drawing · ${entry.ids.length} strokes`;
  return itemLabel(byId.get(entry.ids[0])!);
}

export function itemLabel(it: Item): string {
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
    case "pose": return poseName(it.pose)+(it.pose.include?" · Pose":" · Guide");
    case "image":
      return "Image";
    case "link": {
      const title = it.title.trim().replace(/\s+/g, " ");
      return `Link: ${title.length > 28 ? `${title.slice(0, 27)}…` : title}`;
    }
    case "text": {
      const text = it.text.trim().replace(/\s+/g, " ");
      if (!text) return "Empty text";
      if(it.letter)return styles[it.letter.kind]+" · "+text.slice(0,28);
      return `Text: ${text.length > 28 ? `${text.slice(0, 27)}…` : text}`;
    }
  }
}

/** Bounding box of a layer, for highlighting and thumbnails. */
export function entryBBox(entry: LayerEntry, byId: ReadonlyMap<string, Item>): BBox {
  return itemsBBox(entry.ids.map((id) => byId.get(id)!));
}
