import { bboxIntersects, itemBBox, itemsBBox } from "./geometry";
import { cleanPanel, insidePanel, isPanel, panelBox } from "./masks";
import { newId } from "./ids";
import { forOutput,isHidden, type BBox, type Item, type Panel, type ShapeItem, type Vec } from "./types";

export type Division = "none" | "horizontal" | "vertical" | "diagonal" | "custom";
export type Cut = { from: Vec; to: Vec };
export function asPanel(shape: ShapeItem): Panel {
  return { ...shape, fill: false, panel: shape.panel ?? { radius: 0 } };
}

export function canClip(i: Item) {
  return !i.locked && !isHidden(i) && !isPanel(i) && !(i.type === "note" && i.topic) && !(i.type === "shape" && i.connector);
}

export function centeredIn(it: Item, p: Panel) {
  const b = itemBBox(it);
  return insidePanel(p, { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 });
}

/** Intersect a convex frame with each half-plane outside the gutter.
 * Normalize each result to its own bounds for subsequent cuts and transforms. */
function cutFrames(panel: Panel, { from, to }: Cut, gap: number): Panel[] {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (!(length > 0)) throw Error("Draw a longer line across the panel.");
  const nx = (from.y - to.y) / length,
    ny = (to.x - from.x) / length;
  const corners = panel.panel.outline ?? [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const source = corners.map((v) => ({
    x: panel.x1 + v.x * (panel.x2 - panel.x1),
    y: panel.y1 + v.y * (panel.y2 - panel.y1),
  }));
  if (panel.x2 < panel.x1 !== panel.y2 < panel.y1) source.reverse();
  const error = "Cut through the panel, or narrow the gap to leave room on both sides.";
  const frames = [-1, 1].map((side): Panel => {
    const distance = (p: Vec) => side * ((p.x - from.x) * nx + (p.y - from.y) * ny) - gap / 2;
    const vertices: Vec[] = [];
    for (let i = 0; i < source.length; i++) {
      const a = source[i],
        b = source[(i + 1) % source.length];
      const start = distance(a),
        end = distance(b);
      if (start >= 0) vertices.push(a);
      if (start < 0 !== end < 0) {
        const t = start / (start - end);
        vertices.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      }
    }
    const pts = vertices.filter((v, i) => {
      const next = vertices[(i + 1) % vertices.length];
      return Math.hypot(next.x - v.x, next.y - v.y) > 1e-6;
    });
    const xs = pts.map((v) => v.x),
      ys = pts.map((v) => v.y);
    const x1 = Math.min(...xs),
      x2 = Math.max(...xs),
      y1 = Math.min(...ys),
      y2 = Math.max(...ys);
    if (pts.length < 3 || x2 - x1 < 4 || y2 - y1 < 4) throw Error(error);
    const outline = pts.map((v) => ({ x: (v.x - x1) / (x2 - x1), y: (v.y - y1) / (y2 - y1) }));
    const rectangle = outline.length === 4 && outline.every((p) => (p.x === 0 || p.x === 1) && (p.y === 0 || p.y === 1));
    const style = rectangle ? { radius: panel.panel.radius } : cleanPanel({ radius: 0, outline });
    if (!style) throw Error(error);
    return { ...panel, x1, y1, x2, y2, panel: style, groupId: undefined };
  });
  frames.sort((a, b) => a.y1 - b.y1 || a.x1 - b.x1);
  return frames.map((p, i) => ({
    ...p,
    id: i ? newId("h") : p.id,
    panel: panel.panel.name ? { ...p.panel, name: panel.panel.name.slice(0, 61) + (i ? " B" : " A") } : p.panel,
  }));
}

/** A split creates real, independently movable panels. Art spanning a divider
 * gets a separate clipped instance on each side, sharing the same asset. */
export function divide(items: readonly Item[], panel: Panel, direction: Division, gap: number, line?: Cut) {
  if (direction === "none") return { items, panels: [panel] };
  const { x, y, w, h } = panelBox(panel);
  if (panel.rot || panel.kind !== "rect" || Math.min(w, h) < 16)
    throw Error("Split an upright rectangular panel at least 16 units wide and tall.");
  const g = Math.max(0, Math.min(gap, Math.min(w, h) * 0.65));
  const cut =
    direction === "custom"
      ? line
      : direction === "horizontal"
        ? { from: { x, y: y + h / 2 }, to: { x: x + w, y: y + h / 2 } }
        : direction === "vertical"
          ? { from: { x: x + w / 2, y }, to: { x: x + w / 2, y: y + h } }
          : { from: { x: x + w, y }, to: { x, y: y + h } };
  if (!cut) throw Error("Drag across the preview to draw the cut.");
  const panels = cutFrames(panel, cut, g);
  const result = items.flatMap((it): Item[] => {
    if (it.id === panel.id) return panels;
    if (it.panelId !== panel.id) return [it];
    const box = itemBBox(it);
    const hits = panels.filter((p) =>
      p.panel.outline
        ? insidePanel(
            p,
            { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 },
            Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2,
          )
        : bboxIntersects(box, itemBBox(p)),
    );
    const sides = hits.length ? hits : [panels[0]];
    if (it.bleed) sides.splice(0, sides.length, sides.find((p) => centeredIn(it, p)) ?? sides[0]);
    return sides.map((p, i) => ({ ...it, panelId: p.id, groupId: undefined, id: i ? newId("part") : it.id }));
  });
  return { items: result, panels };
}

export function episode(items: readonly Item[], id?: string) {
  const panels = items
    .filter(isPanel)
    .filter((p) => !isHidden(p) && (!id || id === p.id))
    .sort((a, b) => panelBox(a).y - panelBox(b).y || panelBox(a).x - panelBox(b).x);
  const ids = new Set(panels.map((p) => p.id));
  const art = items.filter((it) => forOutput(it) && (ids.has(it.id) || (!!it.panelId && ids.has(it.panelId))));
  const bounds = itemsBBox(art.filter((i) => isPanel(i) || i.bleed));
  return { panels, art, bounds };
}

export function slicePlan(
  b: BBox,
  width: number,
  step: number,
  art: readonly Item[] = [],
  overrides: readonly number[] = [],
) {
  const height = Math.ceil(((b.maxY - b.minY) * width) / (b.maxX - b.minX));
  if (![width, height, step].every((n) => Number.isSafeInteger(n) && n > 0) || height > 250000 || height / step > 300) {
    throw Error("This strip is too long. Choose a smaller width or one panel.");
  }
  const k = (b.maxX - b.minX) / width;
  const parts: { width: number; height: number; bbox: BBox }[] = [];
  // Sweep merged occupied vertical intervals once. Prefer the last gutter
  // in the latter half of each page, then the last safe line of pixels.
  const spans = (test: (it: Item) => boolean) => {
    const sorted = art
      .filter((i) => !isHidden(i) && test(i))
      .map((i) => itemBBox(i))
      .map((r) => ({
        start: Math.floor((r.minY - b.minY) / k) - 2,
        end: Math.ceil((r.maxY - b.minY) / k) + 2,
      }))
      .sort((a, b) => a.start - b.start);
    const merged: typeof sorted = [];
    for (const r of sorted) {
      const last = merged.at(-1);
      if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
      else merged.push(r);
    }
    return merged;
  };
  const words = spans((i) => i.type === "text" || i.type === "note");
  const occupied = spans((i) => isPanel(i) || !!i.bleed || i.type === "text" || i.type === "note");
  function before(rows: typeof words, limit: number) {
    let lo = 0,
      hi = rows.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (rows[m].start < limit) lo = m + 1;
      else hi = m;
    }
    const hit = rows[lo - 1];
    return hit && hit.end > limit ? hit.start : limit;
  }
  let start = 0;
  while (start < height) {
    if (parts.length >= 300) throw Error("Too many files. Increase the slice height or select one panel.");
    const limit = Math.min(height, start + step);
    let end = limit;
    const override = overrides[parts.length];
    if (Number.isSafeInteger(override) && override > start && override <= limit) end = override;
    else if (limit < height) {
      const gutter = before(occupied, limit),
        safe = before(words, limit);
      end = gutter >= start + step * 0.55 ? gutter : safe > start + 8 ? safe : limit;
    }
    parts.push({ width, height: end - start, bbox: { ...b, minY: b.minY + start * k, maxY: b.minY + end * k } });
    start = end;
  }
  return parts;
}
