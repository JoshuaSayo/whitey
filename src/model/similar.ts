import { bboxIntersects, isPickable, itemBBox } from "./geometry";
import { overlapsPanel } from "./panel-visibility";
import { frameState, type BBox, type Item } from "./types";

/** Keep a marker distinct from pen ink, a map topic from a sticky,
 * and an attached arrow from a plain line of the same color. */
export function similarKind(it: Item): string | undefined {
  switch (it.type) {
    case "note": return it.topic ? "Mind map topics" : "Sticky notes";
    case "stroke": return it.highlight ? "Highlighter marks" : "Pen strokes";
    case "image": return it.smudge ? "Smudges" : "Pictures";
    case "link": return "Link cards";
    case "table": return "Tables";
    case "pose": return it.pose.kind === "hand" ? "Hand guides" : "Body guides";
    case "text": return it.letter ? (it.letter.kind === "effect" ? "Sound effects" : "Balloons") : it.tex ? "Equations" : "Text boxes";
    case "shape":
      if (it.panel || it.frame) return;
      if (it.connector) return "Connectors";
      return { line:"Lines", arrow:"Arrows", ellipse:"Ovals", rect:"Rectangles", free:"Shapes",
        diamond:"Diamonds", triangle:"Triangles" }[it.kind];
  }
}

export function similarItems(items: readonly Item[], seed: Item, scope: BBox | string, sameColor: boolean): string[] {
  const kind = similarKind(seed);
  if (!kind) return [];
  const color = sameColor && "color" in seed ? seed.color.toLowerCase() : undefined;
  const matches: Item[] = [];
  const blocked = new Set<string>();
  for (const item of items) {
    const panel = item[frameState];
    if (isPickable(item) && similarKind(item) === kind &&
        (!color || ("color" in item && item.color.toLowerCase() === color)) &&
        (typeof scope === "string" ? item.frameId === scope : bboxIntersects(scope, itemBBox(item))) &&
        (!item.panelId || (panel && (item.bleed || overlapsPanel(item, panel))))) {
      matches.push(item);
    } else if (item.groupId) blocked.add(item.groupId);
  }
  // A partially matched group would drag an unexpected item into the selection.
  return matches.filter(i => !i.groupId || !blocked.has(i.groupId)).map(i => i.id);
}
