import { isWriting } from "./brushes";
import { isConnector } from "./connectors";
import { isPickable, itemsBBox } from "./geometry";
import { newId } from "./ids";
import { inkLines } from "./ink";
import { arrangeMap, isIdea, newIdea, newMap, topicIndex, type Idea } from "./mindmap";
import type { Item, StrokeItem, TextItem } from "./types";

export const canRead = (i: Item): i is StrokeItem => i.type === "stroke" && isWriting(i) && isPickable(i);
export const canAddTo = (i: Item): i is Idea => isIdea(i) && isPickable(i);

export function writingRows(selection: readonly Item[]) {
  const ink = selection.filter(canRead);
  const byId = new Map(ink.map(s => [s.id, s]));
  const lines = inkLines(ink);
  // Bound canvas previews and native requests on a phone. Never silently drop a drawing.
  if (!lines.length || lines.length > 50) return [];
  return lines.map(line => ({ ...line, strokes: line.ids.map(id => byId.get(id)!), text: "" }));
}

export type WritingRow = ReturnType<typeof writingRows>[number];
interface Options {
  zoom: number;
  keep: boolean;
  portrait?: boolean;
  noteColor: string;
  palette: string[];
  fit: (idea: Idea) => Idea;
  measure: (text: string, fontSize: number) => { w: number; h: number };
  // Omitted for text, empty for a new map, otherwise an existing topic ID.
  map?: string;
}

/** Only approved rows are replaced. Retain the actual item references for every other layer. */
export function convertWriting(items: readonly Item[], rows: WritingRow[], options: Options) {
  const { zoom, keep, noteColor, palette, fit, measure, map } = options;
  const approved = rows.filter(r => r.text.trim());
  if (!approved.length) return;
  const sources = approved.flatMap(r => r.strokes);
  const current = new Set(items);
  if (sources.some(s => !current.has(s) || !canRead(s))) return;
  const bounds = itemsBBox(sources);
  const x = bounds.minX;
  // An empty row is a request to preserve those marks. Don't cover them with the result.
  const below = keep || approved.length < rows.length;
  const y = below ? itemsBBox(rows.flatMap(r => r.strokes)).maxY + 24 / zoom : bounds.minY;
  const words = approved.map(r => r.text.trim());
  const added: (Idea | TextItem)[] = [];
  let parent: Idea | undefined;
  if (map === undefined) {
    const heights = approved.map(r => r.bbox.maxY - r.bbox.minY).sort((a, b) => a - b);
    const fontSize = Math.min(64 / zoom, Math.max(16 / zoom, heights[Math.floor(heights.length / 2)] * 0.85));
    const text = words.join("\n");
    added.push({ id: newId("t"), type: "text", x, y, fontSize, text, color: sources[0].color, ...measure(text, fontSize) });
  } else {
    if (map) {
      const target = items.find(i => i.id === map);
      if (!target || !canAddTo(target)) return;
      parent = target.topic.folded ? { ...target, topic: { ...target.topic, folded: undefined } } : target;
    } else {
      parent = fit({ ...newMap({ x, y }, zoom, noteColor), x, y, text: words[0] });
      // One or two children fit beneath the title on a narrow screen at a readable scale.
      if (options.portrait && words.length > 1 && words.length <= 3) {
        parent = { ...parent, topic: { ...parent.topic, layout: "down" } };
      }
      added.push(parent);
    }
    const index = topicIndex(items);
    const siblings = index.children.get(parent.id) ?? [];
    let order = (siblings.at(-1)?.topic.order ?? -1) + 1;
    let count = siblings.length;
    let bottom = parent.y;
    for (const text of words.slice(map ? 0 : 1)) {
      const child = fit({ ...newIdea(parent, order++, palette, count++), text });
      // Free layouts don't run the automatic spacing pass.
      const placed = { ...child, y: Math.max(bottom, child.y) };
      added.push(placed);
      bottom = placed.y + placed.h + 24 / zoom;
    }
    if (below && !map) {
      // A balanced map can grow above its root. Leave the original writing visible.
      const laidOut = arrangeMap(added, parent).filter(isIdea);
      const offset = y - itemsBBox(laidOut).minY;
      added[0] = parent = { ...parent, y: y + offset };
    }
  }

  const replaced = new Map<string, string>();
  if (!keep) approved.forEach((row, i) => {
    const id = added[map === undefined ? 0 : i].id;
    for (const stroke of row.strokes) replaced.set(stroke.id, id);
  });
  const next = items.filter(i => !replaced.has(i.id)).map(i => {
    if (i.id === parent?.id) return parent;
    if (!isConnector(i) || !replaced.size) return i;
    const { from, to } = i.connector;
    const a = (from && replaced.get(from)) ?? from;
    const b = (to && replaced.get(to)) ?? to;
    if (a === from && b === to) return i;
    return { ...i, connector: { ...i.connector, from: a, to: a === b ? undefined : b } };
  });
  const result = [...next, ...added];
  return { items: parent ? arrangeMap(result, parent) : result, selected: added[0].id };
}
