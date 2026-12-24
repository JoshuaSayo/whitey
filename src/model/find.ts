// Find on the board (Ctrl+F): which notes and text boxes contain the words she
// typed. Matching ignores case and accents ("cafe" finds "Café"), and results
// come in reading order (top to bottom, then left to right) so "Next" walks the
// board the way she would read it.

import { orderedFrames, type BoardFrame } from "./board-frames";
import type { layoutNote } from "./checklist";
import { hitTest, itemBBox, itemsBBox, isEmptyBBox, localBox, rotatePoint } from "./geometry";
import { shownCells } from "./formula";
import { cellBox } from "./table";
import { inkTextMatches, type InkEntry } from "./ink";
import { isHidden, type BBox, type Item, type LinkItem, type NoteItem, type TextItem } from "./types";

export interface FindMatch {
  /** The note or text box id, "ink:" + the line's first stroke id, or a table's id with the row and column. */
  id: string;
  /** "ink" is handwriting, matched against the recognizer's best guesses. */
  kind: "note" | "text" | "link" | "ink" | "connector" | "frame" | "shape" | "table";
  /** The items to highlight and fly to (one note or text box, or the strokes of a written line). */
  ids: string[];
  bbox: BBox;
  /** A short piece of the text around the first hit (for handwriting: the guess that matched). */
  snippet: string;
}

/** Lower case, accents removed, runs of spaces made one, so matching is forgiving. */
export function normalizeForFind(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function searchable(it: Item): it is NoteItem | TextItem | LinkItem {
  return it.type === "note" || it.type === "text" || it.type === "link";
}

/** The words Find looks in: a note's or text box's text, a link card's title, who made it and its address. */
function findText(it: NoteItem | TextItem | LinkItem): string {
  return it.type === "link" ? [it.title, it.by ?? "", it.url].join("\n") : it.text;
}

/** Text around the first hit, at most ~`span` characters, with … where it was cut. */
export function snippetAround(text: string, query: string, span = 48): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const at = normalizeForFind(flat).indexOf(normalizeForFind(query).trim());
  if (flat.length <= span || at < 0) return flat.length <= span ? flat : `${flat.slice(0, span - 1)}…`;
  const start = Math.max(0, Math.min(at - Math.floor((span - query.length) / 2), flat.length - span));
  const end = Math.min(flat.length, start + span);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`;
}

/**
 * Notes and text boxes whose text contains `query`, plus handwritten lines whose
 * recognized text matches it, in reading order. An empty query finds nothing.
 */
export function findMatches(items: readonly Item[], query: string, ink: readonly InkEntry[] = []): FindMatch[] {
  const q = normalizeForFind(query).trim();
  if (!q) return [];
  const hits: FindMatch[] = [];
  for (const it of items) {
    if (it.hidden) continue;
    if (it.type === "shape" && it.frame && normalizeForFind(it.frame).includes(q)) {
      hits.push({ id: it.id, kind: "frame", ids: [it.id], bbox: itemBBox(it), snippet: snippetAround(it.frame, query) });
    }
    if (it.type === "shape" && it.connector?.label && normalizeForFind(it.connector.label).includes(q)) {
      hits.push({ id: it.id, kind: "connector", ids: [it.id], bbox: itemBBox(it), snippet: snippetAround(it.connector.label, query) });
    }
    if (it.type === "shape" && it.label && normalizeForFind(it.label).includes(q)) {
      hits.push({ id: it.id, kind: "shape", ids: [it.id], bbox: itemBBox(it), snippet: snippetAround(it.label, query) });
    }
    if (it.type === "table") {
      shownCells(it.cells).forEach((cells, row) => cells.forEach(({ text }, col) => {
        if (!normalizeForFind(text).includes(q)) return;
        const { x, y, w, h } = cellBox(it, { row, col });
        const { x: cx, y: cy } = rotatePoint(x + w / 2, y + h / 2, it.x + it.w / 2, it.y + it.h / 2, it.rot ?? 0);
        const c = Math.abs(Math.cos(it.rot ?? 0)), s = Math.abs(Math.sin(it.rot ?? 0));
        const dx = (w * c + h * s) / 2, dy = (w * s + h * c) / 2;
        hits.push({
          id: `${it.id}:${row}:${col}`, kind: "table", ids: [it.id], snippet: snippetAround(text, query),
          bbox: { minX: cx - dx, minY: cy - dy, maxX: cx + dx, maxY: cy + dy },
        });
      }));
      continue;
    }
    if (!searchable(it)) continue;
    const text = findText(it);
    if (!normalizeForFind(text).includes(q)) continue;
    const snippet = it.type === "link" && !normalizeForFind(it.title).includes(q) ? snippetAround(it.url, query) : snippetAround(it.type === "link" ? it.title : text, query);
    hits.push({ id: it.id, kind: it.type, ids: [it.id], bbox: itemBBox(it), snippet });
  }
  if (ink.length) {
    const byId = new Map(items.map((i) => [i.id, i]));
    for (const line of ink) {
      const guess = line.texts.find((t) => inkTextMatches(normalizeForFind(t), q));
      if (guess === undefined) continue;
      const strokes = line.ids.map((id) => byId.get(id)).filter((i): i is Item => !!i && !i.hidden);
      const bbox = itemsBBox(strokes);
      if (strokes.length === 0 || isEmptyBBox(bbox)) continue;
      hits.push({ id: `ink:${line.ids[0]}`, kind: "ink", ids: strokes.map((s) => s.id), bbox, snippet: guess });
    }
  }
  // Items whose tops are within a short distance count as one row, read left to right.
  const ROW = 24;
  hits.sort((a, b) => (Math.abs(a.bbox.minY - b.bbox.minY) < ROW ? a.bbox.minX - b.bbox.minX : a.bbox.minY - b.bbox.minY));
  return hits;
}

/** The match to show after `currentId` when stepping forward (+1) or back (-1), wrapping around. */
export function stepMatch(matches: readonly FindMatch[], currentId: string | null, dir: 1 | -1): number {
  if (matches.length === 0) return -1;
  const i = currentId === null ? -1 : matches.findIndex((m) => m.id === currentId);
  if (i < 0) return dir === 1 ? 0 : matches.length - 1;
  return (i + dir + matches.length) % matches.length;
}

export interface UncheckedMatch extends FindMatch {
  note: NoteItem;
  line: number;
  frame?: BoardFrame;
}

/** Walk visible checkboxes in frame order, then unframed stickies. A source
 * line can wrap many times but only its first visual row has a checkbox. */
export function uncheckedMatches(
  items: readonly Item[], query: string, layout: (note: NoteItem) => ReturnType<typeof layoutNote>,
): UncheckedMatch[] {
  const q = normalizeForFind(query).trim();
  const frames = new Map(orderedFrames(items).map(f => [f.id, { frame: f, hits: [] as UncheckedMatch[] }]));
  const unframed: UncheckedMatch[] = [];
  for (const note of items) {
    if (note.type !== "note" || note.topic || isHidden(note) || !note.text.includes("☐ ")) continue;
    const group = note.frameId ? frames.get(note.frameId) : undefined;
    const lines = note.text.split("\n");
    const { rows, left, box } = layout(note);
    const { cx, cy } = localBox(note);
    for (const row of rows) {
      if (row.mark !== "☐") continue;
      const snippet = lines[row.line].slice(2).trim();
      if (q && !normalizeForFind(snippet).includes(q)) continue;
      // Centre the ring on the painted checkbox, accounting for panel clipping and rotation.
      const r = box / 2;
      const { x, y } = rotatePoint(left + r, row.y + .55 * note.fontSize, cx, cy, note.rot ?? 0);
      if (!hitTest(note, { x, y }, 0)) continue;
      (group?.hits ?? unframed).push({
        id: `${note.id}:${row.line}`, ids: [note.id], kind: "note", note, line: row.line, snippet,
        frame: group?.frame, bbox: { minX: x - r, minY: y - r, maxX: x + r, maxY: y + r },
      });
    }
  }
  return [...frames.values()].flatMap(group => group.hits).concat(unframed);
}
