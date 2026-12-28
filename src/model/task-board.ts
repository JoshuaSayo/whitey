// The Task board: To do, Doing and Done columns with ordinary sticky notes as cards.
// Columns are ordinary boxes too, found by their title. Pure: no DOM.

import { itemBBox } from "./geometry";
import { newId } from "./ids";
import { clearTop } from "./ideas";
import { newSketch } from "./sketch";
import { isHidden, type BBox, type Item, type NoteItem, type ShapeItem, type TextItem, type Vec } from "./types";

export const COLUMN = { w: 300, h: 560, step: 330 };
const TITLES = [["To do", "#2e7bd6"], ["Doing", "#ee8427"], ["Done", "#3b9a5e"]] as const;

/** Empty columns, each in a group with its title. `hand`: with the Hand-drawn look. */
export function taskColumns(x: number, y: number, hand: boolean): Item[] {
  return TITLES.flatMap(([title, color], i): Item[] => {
    const left = x + i * COLUMN.step, groupId = newId("g"), fontSize = hand ? 34 : 26;
    const box: ShapeItem = { id: newId("h"), type: "shape", kind: "rect", x1: left, y1: y, x2: left + COLUMN.w, y2: y + COLUMN.h, color, width: 2, fill: true, groupId };
    if (hand) box.sketch = newSketch();
    const head: TextItem = { id: newId("t"), type: "text", x: left + 20, y: y + 18, w: COLUMN.w - 40, h: fontSize * 1.3, text: title, color, fontSize, bold: true, groupId };
    if (hand) head.font = "caveat";
    return [box, head];
  });
}

type Column = ShapeItem & { kind: "rect" };
const letters = (s?: string) => (s ?? "").toLowerCase().replace(/[^\p{L}]/gu, "");
const middle = (it: Item): Vec => {
  const b = itemBBox(it);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
};
const holds = (b: BBox, p: Vec) => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
/** The box itself, without the width of its line. */
const cornersOf = (s: ShapeItem): BBox => ({ minX: Math.min(s.x1, s.x2), minY: Math.min(s.y1, s.y2), maxX: Math.max(s.x1, s.x2), maxY: Math.max(s.y1, s.y2) });
const size = (b: BBox) => (b.maxX - b.minX) * (b.maxY - b.minY);

/** Boxes with this title on them, as a text box or as their own label. */
function columnsCalled(items: readonly Item[], title: "todo" | "done"): Column[] {
  const boxes = items.filter((it): it is Column => it.type === "shape" && it.kind === "rect" && !it.frame && !it.panel && !it.rot && !isHidden(it));
  if (!boxes.length) return [];
  const found = new Set(boxes.filter((b) => letters(b.label) === title));
  for (const it of items) {
    if (it.type !== "text" || isHidden(it) || letters(it.text) !== title) continue;
    const at = middle(it);
    const around = boxes.filter((b) => holds(itemBBox(b), at)).sort((a, b) => size(itemBBox(a)) - size(itemBBox(b)));
    if (around[0]) found.add(around[0]);
  }
  return [...found];
}

/** Is this item in a Done column? */
export function inDoneColumn(items: readonly Item[]): (it: Item) => boolean {
  const boxes = columnsCalled(items, "done").map(itemBBox);
  return (it) => boxes.length > 0 && boxes.some((b) => holds(b, middle(it)));
}

/** The To do column closest to `at`. */
export function todoColumn(items: readonly Item[], at: Vec): ShapeItem | undefined {
  const far = (c: ShapeItem) => { const m = middle(c); return Math.hypot(m.x - at.x, m.y - at.y); };
  return columnsCalled(items, "todo").sort((a, b) => far(a) - far(b))[0];
}

export interface CardOptions {
  /** The middle of the screen, on the board. */
  center: Vec;
  color: string;
  hand: boolean;
  measure: (note: NoteItem) => number;
}

/**
 * One card per text at the end of the To do column, which grows with the ones beside it
 * when it is full. A board without such a column gets the three in a clear space.
 */
export function addCards(board: readonly Item[], texts: readonly string[], o: CardOptions): { items: readonly Item[]; notes: NoteItem[]; column: ShapeItem } {
  let items = board;
  let column = todoColumn(board, o.center);
  if (!column) {
    const w = COLUMN.step * 2 + COLUMN.w, x = o.center.x - w / 2;
    const made = taskColumns(x, clearTop(board, x, o.center.y - COLUMN.h / 2, w, COLUMN.h, 40), o.hand);
    column = made[0] as ShapeItem;
    items = [...board, ...made];
  }
  const col = column, box = cornersOf(col);
  // Cards fit the column, however large it was made.
  const k = (box.maxX - box.minX) / COLUMN.w, gap = 14 * k;
  let y = box.minY + 70 * k;
  for (const it of items) {
    if (it.id === col.id || isHidden(it) || it.type === "shape" && it.kind === "rect" && size(itemBBox(it)) >= size(box)) continue;
    if (holds(box, middle(it))) y = Math.max(y, itemBBox(it).maxY + gap);
  }
  const notes = texts.map((text): NoteItem => {
    const draft: NoteItem = { id: newId("n"), type: "note", x: box.minX + 20 * k, y, w: box.maxX - box.minX - 40 * k, h: 84 * k, text, color: o.color, fontSize: 18 * k };
    if (col.frameId) draft.frameId = col.frameId;
    const note = { ...draft, h: Math.max(draft.h, o.measure(draft)) };
    y += note.h + gap;
    return note;
  });
  const bottom = Math.max(box.maxY, y - gap + 20 * k);
  if (bottom > box.maxY) {
    items = items.map((it) => {
      if (it.type !== "shape" || it.kind !== "rect" || it.locked || it.rot || it.frame || it.panel) return it;
      const b = cornersOf(it);
      if (Math.abs(b.minY - box.minY) > k || Math.abs(b.maxY - box.maxY) > k) return it;
      return it.y1 > it.y2 ? { ...it, y1: bottom } : { ...it, y2: bottom };
    });
  }
  return { items: [...items, ...notes], notes, column: items.find((it) => it.id === col.id) as ShapeItem };
}
