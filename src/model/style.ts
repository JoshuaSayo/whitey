// Copy style / Paste style: how something looks, without its words, size or place.
// Each kind of item takes what it can show. Pure: no DOM.

import { isBoardFrame } from "./board-frames";
import { isConnector, isLine } from "./connectors";
import { CLASSIC } from "./fonts";
import { wholeBack } from "./marks";
import { isPanel } from "./masks";
import { canRound, canShade } from "./outline-shape";
import { noteTint } from "./palettes";
import { canSketch, withSketch } from "./sketch";
import { styleTextItem } from "./text";
import type { Item, Letter, NoteItem, ShapeItem, StrokeItem, TableItem, TextItem } from "./types";

type Styled = StrokeItem | ShapeItem | NoteItem | TextItem | TableItem;

/** Pictures, link cards, pose guides and board frames have no style to give or take. */
export function hasStyle(it: Item): it is Styled {
  return it.type !== "image" && it.type !== "link" && it.type !== "pose" && !isBoardFrame(it);
}

function kindOf(it: Styled): string {
  if (it.type === "stroke") return it.highlight ? "highlighter" : "pen";
  if (it.type === "shape") return isPanel(it) ? "panel" : isLine(it) ? "line" : "shape";
  return it.type;
}

/** One item for each kind that was selected, the topmost first. */
export type StyleClip = readonly Styled[];

export function copyStyle(selected: readonly Item[]): StyleClip {
  const byKind = new Map<string, Styled>();
  for (const it of [...selected].reverse()) if (hasStyle(it) && !byKind.has(kindOf(it))) byKind.set(kindOf(it), it);
  return [...byKind.values()];
}

/** The item in the copied style. Its own kind is followed when it was copied, otherwise the topmost item. The same object when nothing changes. */
export function pasteStyle(it: Item, clip: StyleClip): Item {
  if (!hasStyle(it)) return it;
  const from = clip.find((s) => kindOf(s) === kindOf(it)) ?? clip[0];
  if (!from) return it;
  return withStyle(it, from);
}

function withStyle(it: Styled, from: Styled): Item {
  // A note's paper is too pale for lines and words.
  if (from.type === "note") return it.type === "note" ? patch(it, { color: from.color }) : it;
  if (it.type === "note") return patch(it, { color: noteTint(from.color) });
  if (it.type === "text") {
    if (from.type !== "text") return patch(it, { color: from.color });
    const text = styleTextItem(it, {
      fontSize: from.fontSize, bold: !!from.bold, italic: !!from.italic, align: from.align ?? "left",
      color: from.color, back: wholeBack(from) ?? null, font: from.font ?? CLASSIC, fontName: from.fontName,
      hand: from.hand && { seed: from.hand.seed, messy: from.hand.messy },
    });
    return text.letter && from.letter ? patch(text, { letter: patch(text.letter, letterLook(from.letter)) }) : text;
  }
  if (it.type === "table") {
    const table = patch(it, { color: from.color });
    if (from.type === "table") return sketched(patch(table, { width: (from.width / from.fontSize) * it.fontSize }), from);
    return from.type === "shape" ? sketched(table, from) : table;
  }
  if (from.type === "text") return patch(it, { color: from.color });
  if (from.type === "table") return it.type === "shape" ? sketched(patch(it, { color: from.color }), from) : patch(it, { color: from.color });

  // Ink and shapes. A highlighter only shares its width with another highlighter.
  if (kindOf(it) !== kindOf(from) && (kindOf(it) === "highlighter" || kindOf(from) === "highlighter")) return patch(it, { color: from.color });
  const line = { color: from.color, opacity: from.opacity };
  // Only a filled shape can go without a line. Panels may too.
  const bare = from.type === "shape" && !from.width && !(it.type === "shape" && !isLine(it) && isPanel(it) === isPanel(from));
  const width = bare ? it.width || 2 : from.width;
  if (it.type === "stroke") {
    if (from.type === "stroke") return patch(it, { ...line, width: from.width, dash: from.dash, brush: from.brush });
    return patch(it, { ...line, width, dash: from.dash, brush: undefined });
  }
  // A brush is many times wider than the pen, which would swallow a shape.
  if (from.type === "stroke") return patch(it, from.brush ? line : { ...line, width: from.width, dash: from.dash });
  let shape: ShapeItem = patch(it, { ...line, width, dash: from.dash });
  if (!isLine(it) && !isLine(from)) shape = patch(shape, { fill: from.fill, paint: isPanel(it) ? undefined : from.paint });
  if (canShade(shape) && canShade(from)) shape = patch(shape, { shadow: from.shadow });
  if (canRound(shape) && canRound(from)) shape = patch(shape, { round: from.round });
  if (isPanel(shape) && isPanel(from)) shape = patch(shape, { panel: patch(shape.panel, { radius: from.panel.radius }) });
  if (isConnector(shape) && isConnector(from)) {
    shape = patch(shape, { connector: patch(shape.connector, { route: from.connector.route, heads: from.connector.heads }) });
  }
  return sketched(shape, from);
}

/** Hand-drawn or clean, like `from`. Something hand-drawn already keeps its own wobble. */
function sketched<T extends ShapeItem | TableItem>(it: T, from: ShapeItem | TableItem): T {
  return canSketch(it) && canSketch(from) && !!it.sketch !== !!from.sketch ? withSketch(it, !!from.sketch) : it;
}

/** A balloon's look, without its kind, its tail and its place in the script. */
function letterLook(l: Letter): Partial<Letter> {
  const { kind: _kind, tx: _tx, ty: _ty, join: _join, cue: _cue, ...look } = l;
  return look;
}

/** `it` with these fields. Undefined takes a field off, and the same object comes back when nothing changes. */
function patch<T extends object>(it: T, fields: Partial<T>): T {
  const keys = Object.keys(fields) as (keyof T)[];
  if (keys.every((k) => it[k] === fields[k])) return it;
  const next = { ...it, ...fields };
  for (const k of keys) if (next[k] === undefined) delete next[k];
  return next;
}
