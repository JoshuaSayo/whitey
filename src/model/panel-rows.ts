// Ready-made rows of comic panels. A row becomes ordinary panels, so everything that
// works on a panel (cutting, clipping, the reader, slices) works on these too.
import { isBoardFrame } from "./board-frames";
import { isConnector } from "./connectors";
import { bboxIntersects, itemBBox, unionBBox } from "./geometry";
import { newId } from "./ids";
import { isPanel, panelBox } from "./masks";
import { asPanel } from "./panels";
import { isHidden, type BBox, type Item, type Panel, type ShapeItem, type Vec } from "./types";

/** Width of a new strip, the same as the Webtoon episode template. */
export const ROW_WIDTH = 800;
/** Space above a row at that width, as when adding a single panel in the reader. */
const ROW_GAP = 160;

type Corner = readonly [x: number, y: number];
export interface PanelRow {
  id: string;
  name: string;
  /** Clockwise convex corners of each panel, for a row ROW_WIDTH wide. */
  panels: readonly (readonly Corner[])[];
}

const box = (x1: number, y1: number, x2: number, y2: number): Corner[] => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];

export const PANEL_ROWS: readonly PanelRow[] = [
  { id: "wide", name: "Wide", panels: [box(0, 0, 800, 450)] },
  { id: "tall", name: "Tall", panels: [box(0, 0, 800, 1200)] },
  { id: "two", name: "Two", panels: [box(0, 0, 388, 420), box(412, 0, 800, 420)] },
  { id: "three", name: "Three", panels: [box(0, 0, 250, 360), box(275, 0, 525, 360), box(550, 0, 800, 360)] },
  { id: "slanted", name: "Slanted", panels: [
    [[0, 0], [458, 0], [318, 460], [0, 460]],
    [[482, 0], [800, 0], [800, 460], [342, 460]],
  ] },
  { id: "action", name: "Action", panels: [
    [[0, 0], [800, 0], [800, 300], [0, 460]],
    [[0, 484], [800, 324], [800, 760], [0, 760]],
  ] },
  { id: "steps", name: "Steps", panels: [box(0, 0, 460, 320), box(340, 344, 800, 664)] },
  { id: "big-left", name: "Big left", panels: [box(0, 0, 508, 620), box(532, 0, 800, 298), box(532, 322, 800, 620)] },
  { id: "big-right", name: "Big right", panels: [box(0, 0, 268, 298), box(0, 322, 268, 620), box(292, 0, 800, 620)] },
];

export function rowHeight(row: PanelRow): number {
  return Math.max(...row.panels.flat().map(([, y]) => y));
}

function toPanel(corners: readonly Corner[], x: number, y: number, scale: number, style: ShapeItem | undefined): Panel {
  const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
  const left = Math.min(...xs), top = Math.min(...ys);
  const w = Math.max(...xs) - left, h = Math.max(...ys) - top;
  const outline = corners.map(([cx, cy]) => ({ x: (cx - left) / w, y: (cy - top) / h }));
  const upright = outline.every((p) => p.x % 1 === 0 && p.y % 1 === 0);
  return asPanel({
    type: "shape", kind: "rect", id: newId("h"), fill: false,
    color: style?.color ?? "#302940", width: style?.width ?? 3,
    x1: x + left * scale, y1: y + top * scale,
    x2: x + (left + w) * scale, y2: y + (top + h) * scale,
    panel: upright ? { radius: style?.panel?.radius ?? 0 } : { radius: 0, outline },
  });
}

/** The panels stacked with `from`: every panel that shares some width with the strip.
 * A second episode beside the first one is a strip of its own. */
function stripOf(panels: readonly Panel[], from: Panel): Panel[] {
  const strip = new Set([from]);
  for (const member of strip) {
    const a = itemBBox(member);
    for (const p of panels) {
      const b = itemBBox(p);
      if (b.minX < a.maxX && b.maxX > a.minX) strip.add(p);
    }
  }
  return [...strip];
}

const encloses = (a: BBox, b: BBox) => a.minX <= b.minX && a.maxX >= b.maxX && a.minY <= b.minY && a.maxY >= b.maxY;

/** Outline of a strip without the border width, so new rows line up with it. */
function edges(panels: readonly Panel[]): BBox {
  return panels
    .map((p): BBox => {
      if (p.rot) return itemBBox(p);
      const { x, y, w, h } = panelBox(p);
      return { minX: x, minY: y, maxX: x + w, maxY: y + h };
    })
    .reduce(unionBBox);
}

/**
 * Add a row below a strip of panels: the one with a selected panel, else the one with the
 * newest panel in view, else the newest on the board. With no panels yet, it starts in the
 * middle of the view. `at` puts the row's middle there instead, for a drag.
 */
export function addRow(
  items: readonly Item[],
  row: PanelRow,
  view: BBox,
  { selected = new Set(), at }: { selected?: ReadonlySet<string>; at?: Vec } = {},
): { items: readonly Item[]; added: Panel[]; first: boolean } {
  const chosen = items.find((i) => selected.has(i.id) && (isPanel(i) || i.panelId));
  const newest = items.filter(isPanel).filter((p) => !isHidden(p)).reverse();
  const anchor =
    newest.find((p) => p.id === chosen?.id || p.id === chosen?.panelId) ??
    newest.find((p) => bboxIntersects(itemBBox(p), view)) ??
    newest[0];
  const strip = anchor && edges(stripOf(newest, anchor));

  const width = strip ? strip.maxX - strip.minX : ROW_WIDTH;
  const scale = width / ROW_WIDTH;
  const height = rowHeight(row) * scale;
  const build = (x: number, y: number) => row.panels.map((c) => toPanel(c, x, y, scale, anchor));
  if (at) {
    const added = build(at.x - width / 2, at.y - height / 2);
    return { items: [...items, ...added], added, first: !strip };
  }

  const gap = ROW_GAP * scale;
  const x = strip ? strip.minX : (view.minX + view.maxX - width) / 2;
  let y = strip ? strip.maxY + gap : (view.minY + view.maxY - height) / 2;
  // A border, a frame or a backdrop around the strip is not in the way. Captions and sketches are.
  const home = strip ?? { minX: x, minY: y, maxX: x + width, maxY: y + height };
  const around = items.filter((i) => !isHidden(i) && !isPanel(i) && encloses(itemBBox(i), home));
  const skip = new Set(around);
  const blocks = items
    .filter((i) => !isHidden(i) && !skip.has(i) && !isConnector(i) && (!i.panelId || i.bleed))
    .map(itemBBox)
    .sort((a, b) => a.minY - b.minY);
  for (const b of blocks)
    if (b.minX < x + width && b.maxX > x && b.minY < y + height && b.maxY > y) y = b.maxY + gap;

  const bottom = y + height;
  const frame = around.find((i) => isBoardFrame(i) && !i.locked);
  const added = build(x, y).map((p) => (frame ? { ...p, frameId: frame.id } : p));
  // The template's dashed border, or a frame, grows to keep the new row inside.
  const grown = items.map((i) => {
    if (!strip || !skip.has(i) || i.type !== "shape" || i.kind !== "rect" || i.rot || i.locked) return i;
    const edge = itemBBox(i).maxY;
    if (bottom <= edge) return i;
    const by = bottom + Math.min(edge - strip.maxY, gap) - edge;
    return i.y2 >= i.y1 ? { ...i, y2: i.y2 + by } : { ...i, y1: i.y1 + by };
  });
  return { items: [...grown, ...added], added, first: !strip };
}
