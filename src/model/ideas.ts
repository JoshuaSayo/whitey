import { isConnector } from "./connectors";
import { itemBBox, itemsBBox } from "./geometry";
import { newId } from "./ids";
import { canRead, type WritingRow } from "./ink-text";
import { isHidden, type Item, type NoteItem, type StrokeItem, type Vec } from "./types";

export const MAX_IDEAS = 50;

export interface IdeaLine {
  text: string;
  join?: boolean;
  source?: WritingRow;
}

interface Options {
  center: Vec;
  zoom: number;
  aspect: number;
  color: string;
  keep?: boolean;
  measure: (note: NoteItem) => number;
}

export function ideaLines(text: string): IdeaLine[] {
  return text.split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean).map(text => ({ text }));
}

/** Keep each line editable during review, even when several lines share a note. */
export function reviewedIdeas(lines: readonly IdeaLine[]) {
  const ideas: { text: string; strokes: StrokeItem[] }[] = [];
  for (const [i, line] of lines.entries()) {
    const text = line.text.trim();
    if (!text) continue;
    const strokes = line.source?.strokes ?? [];
    const previous = line.join && lines[i - 1]?.text.trim() && ideas.at(-1);
    if (previous) {
      previous.text += " " + text;
      previous.strokes.push(...strokes);
    } else ideas.push({ text, strokes: [...strokes] });
  }
  return ideas;
}

/** Put the whole batch in the first clear space below the target. */
export function clearTop(board: readonly Item[], x: number, y: number, w: number, h: number, gap: number): number {
  const obstacles = board.filter(i => !isHidden(i)).map(itemBBox)
    .filter(b => b.maxX + gap > x && b.minX < x + w + gap && b.maxY + gap > y)
    .sort((a, b) => a.minY - b.minY);
  for (const b of obstacles) {
    if (b.minY >= y + h + gap) break;
    y = Math.max(y, b.maxY + gap);
  }
  return y;
}

export function makeStickyNotes(board: readonly Item[], lines: readonly IdeaLine[], options: Options) {
  const ideas = reviewedIdeas(lines);
  if (!ideas.length || lines.length > MAX_IDEAS) return;
  const sources = lines.flatMap(line => line.source?.strokes ?? []);
  const current = new Set(board);
  if (sources.some(s => !current.has(s) || !canRead(s))) return;

  // At extreme zoom the renderer's fixed paper padding still needs room.
  const zoom = Math.min(options.zoom, 4);
  const w = 220 / zoom, gap = 20 / zoom;
  const columns = Math.min(ideas.length, Math.max(1, Math.round(Math.sqrt(ideas.length * options.aspect * .65))));
  const width = columns * (w + gap) - gap;
  const replaced = new Map<string, string>();
  const heights: number[] = [];
  const drafts = ideas.map(({ text, strokes }, i) => {
    const note: NoteItem = {
      id: newId("n"), type: "note", x: 0, y: 0, w, h: 140 / zoom,
      text, color: options.color, fontSize: 20 / zoom,
    };
    const h = Math.max(note.h, options.measure(note));
    const row = Math.floor(i / columns);
    heights[row] = Math.max(heights[row] ?? 0, h);
    if (options.keep === false) for (const s of strokes) replaced.set(s.id, note.id);
    return { ...note, h };
  });
  const kept = board.filter(i => !replaced.has(i.id)).map(i => {
    if (!isConnector(i) || !replaced.size) return i;
    const c = i.connector;
    const from = c.from && (replaced.get(c.from) ?? c.from);
    const to = c.to && (replaced.get(c.to) ?? c.to);
    if (from === c.from && to === c.to) return i;
    return { ...i, connector: { ...c, from, to: from === to ? undefined : to } };
  });

  const height = heights.reduce((sum, h) => sum + h + gap, -gap);
  const ink = sources.length ? itemsBBox(sources) : null;
  const x = ink ? ink.minX : options.center.x - width / 2;
  const top = ink ? (replaced.size === sources.length ? ink.minY : ink.maxY + gap) : options.center.y - height / 2;
  let y = clearTop(kept, x, top, width, height, gap);
  const notes = drafts.map((note, i) => {
    if (i && i % columns === 0) y += heights[i / columns - 1] + gap;
    return { ...note, x: x + (i % columns) * (w + gap), y };
  });
  return { items: [...kept, ...notes], notes };
}
