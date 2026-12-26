// What a board (or a backup of it) contains, in her words: used by the backup
// preview so she can see how far along a backup was before restoring it.

import { tableWords } from "./table";
import type { Item } from "./types";

export interface BoardSummary {
  drawings: number;
  shapes: number;
  notes: number;
  texts: number;
  pictures: number;
  links: number;
  tables: number;
  /** The first few note and text box contents, in reading order, shortened. */
  writing: string[];
}

export function summarizeItems(items: readonly Item[], maxWriting = 4): BoardSummary {
  const s: BoardSummary = { drawings: 0, shapes: 0, notes: 0, texts: 0, pictures: 0, links: 0, tables: 0, writing: [] };
  const written: { text: string; x: number; y: number }[] = [];
  for (const it of items) {
    switch (it.type) {
      case "stroke":
        s.drawings++;
        break;
      case "shape":
        s.shapes++;
        break;
      case "pose":
      case "image":
        // A smudge is part of a drawing.
        if (it.type === "pose" || !it.smudge) s.pictures++;
        break;
      case "link":
        s.links++;
        break;
      case "table": {
        s.tables++;
        const text = tableWords(it).replace(/\s+/g, " ");
        if (text) written.push({ text, x: it.x, y: it.y });
        break;
      }
      case "note":
      case "text": {
        if (it.type === "note") s.notes++;
        else s.texts++;
        const text = it.text.trim().replace(/\s+/g, " ");
        if (text) written.push({ text, x: it.x, y: it.y });
        break;
      }
    }
  }
  written.sort((a, b) => (Math.abs(a.y - b.y) < 24 ? a.x - b.x : a.y - b.y));
  s.writing = written.slice(0, maxWriting).map((w) => (w.text.length > 60 ? `${w.text.slice(0, 59)}…` : w.text));
  return s;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "12 pen strokes · 3 notes · 1 picture", or "An empty board". */
export function describeSummary(s: BoardSummary): string {
  const parts: string[] = [];
  if (s.drawings) parts.push(plural(s.drawings, "pen stroke", "pen strokes"));
  if (s.shapes) parts.push(plural(s.shapes, "shape", "shapes"));
  if (s.notes) parts.push(plural(s.notes, "note", "notes"));
  if (s.texts) parts.push(plural(s.texts, "text box", "text boxes"));
  if (s.pictures) parts.push(plural(s.pictures, "picture", "pictures"));
  if (s.links) parts.push(plural(s.links, "link", "links"));
  if (s.tables) parts.push(plural(s.tables, "table", "tables"));
  return parts.length ? parts.join(" · ") : "An empty board";
}

export function totalItems(s: BoardSummary): number {
  return s.drawings + s.shapes + s.notes + s.texts + s.pictures + s.links + s.tables;
}

/**
 * How the backup compares with the board now, in one plain sentence, so a
 * restore that would lose a lot of work stands out.
 */
export function compareSummaries(backup: BoardSummary, now: BoardSummary): string {
  const b = totalItems(backup);
  const n = totalItems(now);
  if (b === n) return "It has the same number of things as your board now, but they may differ.";
  if (b < n) return `It has ${plural(n - b, "fewer thing", "fewer things")} than your board now. Newer work would be replaced.`;
  return `It has ${plural(b - n, "more thing", "more things")} than your board now.`;
}

/** Friendly words for why a backup was made (the reason part of its file name). */
export function backupReason(fileName: string): string {
  const reason = fileName
    .replace(/\.whitey$/, "")
    .replace(/~[a-z0-9]{4,32}$/, "")
    .replace(/^[\dTZ-]+-(?=[a-z])/, "");
  const words: Record<string, string> = {
    "session-start": "When Whitey opened",
    periodic: "Automatic, while you worked",
    manual: "When you pressed Save",
    "before-open": "Before opening another board",
    "before-restore": "Before restoring a backup",
    "before-recovery": "Before recovering a damaged board",
    "before-update": "Before updating Whitey",
    "before-recent": "Before opening a recent board",
    "before-tabs": "Before boards moved into tabs",
    "before-close": "When you closed its tab",
    "template": "When it was made from a template",
  };
  if (words[reason]) return words[reason];
  const up = reason.match(/^before-upgrade-from-v(\d+)$/);
  if (up) return "Before upgrading the board format";
  return reason ? reason.replace(/-/g, " ") : "Backup";
}
