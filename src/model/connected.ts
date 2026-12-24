import { isBoardFrame, orderedFrames } from "./board-frames";
import { normalizeForFind, snippetAround } from "./find";
import { tableWords } from "./table";
import { inkTextMatches, type InkEntry } from "./ink";
import { bboxIntersects, inflate, itemBBox, itemsBBox } from "./geometry";
import { isHidden, type BoardJump, type BBox, type Item, type Spot, type View } from "./types";

export interface Entry {
  kind: "frame" | "spot" | "note" | "text" | "link" | "label" | "ink" | "board";
  id: string;
  label: string;
  frame?: string;
  words?: string[];
  box?: BBox;
  tasks?: string[];
}
export type Source = { items: readonly Item[]; spots: readonly Spot[] };
export interface Reference {
  board: string;
  entry: Entry;
}

/** A reference never resolves by title. A frame/Spot can be linked even after renaming. */
export function destination(ref: Reference, active: string): BoardJump | undefined {
  const { kind, id, frame } = ref.entry;
  const local = ref.board === active ? {} : { board: ref.board };
  if (kind === "spot" || kind === "frame") return { kind, id, ...local };
  if (frame) return { kind: "frame", id: frame, ...local };
}

/** Compact metadata only. No stroke coordinates, bitmaps or previous tab history. */
export function catalog(source: Source, ink: readonly InkEntry[] = []): Entry[] {
  const frames = orderedFrames(source.items);
  const ids = new Set(frames.map((f) => f.id));
  const rows: Entry[] = frames.map((f) => ({ kind: "frame", id: f.id, label: f.frame }));
  for (const s of source.spots) rows.push({ kind: "spot", id: s.id, label: s.name });
  const strokes = new Map<string, Item>();
  for (const it of source.items) {
    // A panel can obscure part of a line. Never publish a full snippet for masked text.
    if (it.panelId || !isVisibleSource(it, ids)) continue;
    const frame = it.frameId;
    const id = it.id;
    if (it.type === "stroke") {
      if (ink.length) strokes.set(id, it);
    } else if (it.type === "note" || it.type === "text") {
      const tasks =
        it.type === "note" && !it.topic && it.text.includes("☐ ")
          ? it.text
              .split("\n")
              .filter((l) => l.startsWith("☐ "))
              .map((l) => l.slice(2))
          : undefined;
      rows.push({ kind: it.type, id, frame, label: it.text, tasks });
    } else if (it.type === "link") {
      rows.push({ kind: "link", id, frame, label: [it.title, it.by, it.url].filter(Boolean).join(" ") });
    } else if (it.type === "table") {
      const words = tableWords(it);
      if (words) rows.push({ kind: "label", id, frame, label: words });
    } else if (it.type === "shape" && !it.frame) {
      const text = it.connector?.label || it.label;
      if (text) rows.push({ kind: "label", id, frame, label: text });
    }
  }
  for (const line of ink) {
    const marks = line.ids.flatMap((id) => strokes.get(id) ?? []);
    if (!marks.length || marks.length !== line.ids.length || !line.texts.length) continue;
    rows.push({
      kind: "ink",
      id: marks[0].id,
      frame: marks[0].frameId,
      label: line.texts[0],
      words: line.texts,
      box: itemsBBox(marks),
    });
  }
  return rows;
}

export function matches(
  rows: readonly Entry[],
  query: string,
  tasks: boolean,
  targets: boolean,
  limit = 80,
): Entry[] {
  const q = normalizeForFind(query).trim();
  const hits: Entry[] = [];
  for (const row of rows) {
    if (hits.length >= limit) break;
    const place = row.kind === "frame" || row.kind === "spot";
    if (targets && !place) continue;
    if (tasks) {
      for (const line of row.tasks ?? []) {
        if (hits.length >= limit) break;
        if (!q || normalizeForFind(line).includes(q)) hits.push({ ...row, label: "☐ " + snippetAround(line, query) });
      }
    } else if (!q) {
      if (place || row.kind === "board") hits.push(row);
    } else {
      const word = row.words?.find((w) => inkTextMatches(normalizeForFind(w), q));
      if (word || normalizeForFind(row.label).includes(q))
        hits.push({ ...row, label: snippetAround(word || row.label, query) });
    }
  }
  return hits;
}

export function isVisibleSource(it: Item, frames: Set<string>): boolean {
  return (
    !isHidden(it) &&
    !((it.type === "image" || it.type === "note") && it.edge) &&
    (!it.frameId || frames.has(it.frameId))
  );
}

/** Only a frame's visible members should appear in a frame preview.
 * Never include unrelated work just because it lies underneath the frame. */
export function region(source: Source, e: Entry, w: number, h: number) {
  const frames = new Set(orderedFrames(source.items).map((f) => f.id));
  const visible = source.items.filter((it) => isVisibleSource(it, frames));
  const frame = e.kind === "frame" ? e.id : e.frame;
  if (frame) {
    if (!frames.has(frame)) return null;
    const contents = visible.filter((it) => it.frameId === frame || (it.id === frame && isBoardFrame(it)));
    const whole = itemsBBox(contents);
    if (e.kind === "frame") return { items: contents, box: whole };
    // A matching note can disappear into a thin strip on a very wide board.
    // Keep enough context to recognize it. Pin still opens the complete frame.
    const target = contents.find((it) => it.id === e.id);
    if (!target) return null;
    const focus = e.box ?? itemBBox(target);
    const radius = Math.max(40, focus.maxX - focus.minX, focus.maxY - focus.minY);
    if (Math.max(whole.maxX - whole.minX, whole.maxY - whole.minY) <= radius * 4)
      return { items: contents, box: whole };
    const box = inflate(focus, radius * 0.4);
    return { items: contents.filter((it) => bboxIntersects(itemBBox(it), box)), box };
  }
  if (e.kind === "spot") {
    const s = source.spots.find((s) => s.id === e.id);
    if (!s) return null;
    const dx = w / 2 / s.zoom,
      dy = h / 2 / s.zoom;
    const box = { minX: s.x - dx, minY: s.y - dy, maxX: s.x + dx, maxY: s.y + dy };
    return { items: visible.filter((it) => bboxIntersects(itemBBox(it), box)), box };
  }
  if (e.kind === "board") return { items: visible, box: itemsBBox(visible) };
  const item = visible.find((i) => i.id === e.id);
  if (!item) return null;
  const box = e.box ?? itemBBox(item);
  return { items: visible.filter((it) => bboxIntersects(itemBBox(it), box)), box };
}

export interface Caption {
  id: string;
  name: string;
  left: number;
  top: number;
  width: number;
  count: number;
  compact: boolean;
}
export function frameTitles(items: readonly Item[]) {
  const counts = new Map<string, number>();
  for (const it of items) if (it.frameId && !isHidden(it)) counts.set(it.frameId, (counts.get(it.frameId) ?? 0) + 1);
  return orderedFrames(items).map((f) => ({
    id: f.id,
    name: f.frame,
    box: itemBBox(f),
    count: counts.get(f.id) ?? 0,
  }));
}

/** Keep the screen-sized buttons outside the artwork, including adjacent rows. */
export function captions(
  frames: ReturnType<typeof frameTitles>, view: View, w: number, h: number,
  measure: (frame: ReturnType<typeof frameTitles>[number]) => number,
  insets = { left: 8, right: 8, top: 8, bottom: 8 },
): Caption[] {
  const available = w - insets.left - insets.right;
  if (view.zoom >= 0.58 || available < 72 || h < 80) return [];
  const visible = [];
  for (const frame of frames) {
    const { box } = frame;
    const minX = (box.minX - view.x) * view.zoom, maxX = (box.maxX - view.x) * view.zoom;
    const minY = (box.minY - view.y) * view.zoom, maxY = (box.maxY - view.y) * view.zoom;
    if (maxX <= insets.left || minX >= w - insets.right || maxY <= insets.top || minY >= h - insets.bottom) continue;
    visible.push({ frame, minX, minY, maxX, maxY });
  }

  const out: Caption[] = [];
  const height = 40, gap = 6;
  for (const { frame, minX, maxX, minY, maxY } of visible) {
    const full = measure(frame);
    const width = Math.min(available, 320, Math.max(72, maxX - minX), Math.max(104, full));
    const left = Math.min(w - insets.right - width, Math.max(insets.left, (minX + maxX - width) / 2));
    // A tight row may have no room above it. Try the lower edge before skipping it.
    for (const top of [minY - height - gap, maxY + gap]) {
      if (top < insets.top || top + height > h - insets.bottom) continue;
      if (out.some(o => Math.abs(o.top - top) < height + gap && o.left < left + width + gap && left < o.left + o.width + gap))
        break;
      const label = { minX: left, maxX: left + width, minY: top, maxY: top + height };
      if (visible.some(box => bboxIntersects(box, label))) continue;
      out.push({ id: frame.id, name: frame.name, count: frame.count, left, top, width, compact: width < full });
      break;
    }
    if (out.length >= 50) break;
  }
  return out;
}
