// Find on the board (Ctrl+F): which notes and text boxes contain the words she
// typed. Matching ignores case and accents ("cafe" finds "Café"), and results
// come in reading order (top to bottom, then left to right) so "Next" walks the
// board the way she would read it.

import { itemBBox } from "./geometry";
import type { Item, NoteItem, TextItem } from "./types";

export interface FindMatch {
  id: string;
  kind: "note" | "text";
  /** A short piece of the text around the first hit, for the result count tooltip and tests. */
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

function searchable(it: Item): it is NoteItem | TextItem {
  return it.type === "note" || it.type === "text";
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

/** Notes and text boxes whose text contains `query`, in reading order. An empty query finds nothing. */
export function findMatches(items: readonly Item[], query: string): FindMatch[] {
  const q = normalizeForFind(query).trim();
  if (!q) return [];
  const hits: { item: NoteItem | TextItem; y: number; x: number }[] = [];
  for (const it of items) {
    if (!searchable(it) || !normalizeForFind(it.text).includes(q)) continue;
    const b = itemBBox(it);
    hits.push({ item: it, x: b.minX, y: b.minY });
  }
  // Items whose tops are within a short distance count as one row, read left to right.
  const ROW = 24;
  hits.sort((a, b) => (Math.abs(a.y - b.y) < ROW ? a.x - b.x : a.y - b.y));
  return hits.map((h) => ({ id: h.item.id, kind: h.item.type, snippet: snippetAround(h.item.text, query) }));
}

/** The match to show after `currentId` when stepping forward (+1) or back (-1), wrapping around. */
export function stepMatch(matches: readonly FindMatch[], currentId: string | null, dir: 1 | -1): number {
  if (matches.length === 0) return -1;
  const i = currentId === null ? -1 : matches.findIndex((m) => m.id === currentId);
  if (i < 0) return dir === 1 ? 0 : matches.length - 1;
  return (i + dir + matches.length) % matches.length;
}
