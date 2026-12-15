import { photoSpace } from "./edge";
import { hitTest, isPickable, localBox, rotatePoint } from "./geometry";
import { MAX_IDEAS, reviewedIdeas, type IdeaLine } from "./ideas";
import type { NoteItem, Vec } from "./types";

// The marker belongs to the line, so ordinary text edits, copies and board
// files keep the right state even when lines move or have identical labels.
const marker = /^[☐☑•] /;
type ListStyle = "check" | "bullet" | "plain";

function styled(line: string, style: ListStyle) {
  if (!line.trim()) return line;
  if (style === "plain") return line.replace(marker, "");
  // Interpret pasted Markdown only when the user explicitly formats a list.
  const task = /^(?:[-*] )?\[([ xX])\] /.exec(line);
  const body = task ? line.slice(task[0].length) : line.replace(/^[☐☑•*-] /, "");
  if (style === "bullet") return "• " + body;
  const done = line.startsWith("☑ ") || !!task && task[1] !== " ";
  return (done ? "☑ " : "☐ ") + body;
}

/** Expand a text selection to its whole lines. With no highlight, format the note. */
export function styleLines(value: string, style: ListStyle, from = 0, to = 0) {
  const start = from === to || from === 0 ? 0 : value.lastIndexOf("\n", from - 1) + 1;
  const stop = from === to ? -1 : value.indexOf("\n", to - 1);
  const end = stop < 0 ? value.length : stop;
  const text = value.slice(start, end).split("\n").map(line => styled(line, style)).join("\n");
  return { start, end, text };
}

export function toggleCheck(text: string, line: number): string {
  const lines = text.split("\n");
  const src = lines[line];
  if (!src || !/^[☐☑] /.test(src)) return text;
  lines[line] = (src[0] === "☑" ? "☐" : "☑") + src.slice(1);
  return lines.join("\n");
}

/** Reuse the existing ink replacement, connector transfer and placement rules.
 * Skipped ink stays in the batch so the new sticky clears those strokes. */
export function checklistIdeas(lines: readonly IdeaLine[]): IdeaLine[] {
  if (lines.length > MAX_IDEAS) return [];
  const ideas = reviewedIdeas(lines);
  if (!ideas.length) return [];
  const text = styleLines(ideas.map(idea => idea.text).join("\n"), "check").text;
  const first = lines.find(l => l.source && l.text.trim())?.source;
  const source = first && { ...first, strokes: ideas.flatMap(i => i.strokes) };
  return [{ text, source }, ...lines.filter(l => l.source && !l.text.trim())];
}

export function hasList(note: NoteItem): boolean {
  return !note.topic && /^[☐☑•] /m.test(note.text);
}

interface NoteRow {
  line: number;
  text: string;
  x: number;
  y: number;
  mark?: string;
  done: boolean;
}

/** One layout for the canvas, SVG and pointer hit testing. Wrapped text stays
 * indented, but only the first visual row has a control. */
export function layoutNote(note: NoteItem, pad: number, wrap: (text: string, width: number) => string[]) {
  const rows: NoteRow[] = [];
  const font = note.fontSize;
  const left = note.x + pad;
  const marked = hasList(note);
  const width = Math.max(marked ? 1 : 10, note.w - 2 * pad);
  const extra = photoSpace(note,pad);
  const top = note.y + pad + extra;
  const step = 1.3 * font;
  let total = 0, completed = 0;
  for (const [line, paragraph] of note.text.split("\n").entries()) {
    const mark = marked && marker.test(paragraph) ? paragraph[0] : undefined;
    const done = mark === "☑";
    if (mark === "☐" || done) total++;
    if (done) completed++;
    const indent = mark ? 1.2 * font : 0;
    const chunks = wrap(mark ? paragraph.slice(2) : paragraph, Math.max(1, width - indent));
    chunks.forEach((text, i) => rows.push({
      line, text, x: left + indent, y: top + rows.length * step, mark: i === 0 ? mark : undefined, done,
    }));
  }
  const height = pad * 2 + extra + rows.length * step + (total ? font : 0);
  const progress = total ? {
    text: completed + "/" + total + " done",
    x: left, y: note.y + Math.max(note.h, height) - pad - .8 * font, size: Math.min(font * .66, width / 6),
  } : undefined;
  return { rows, marked, height, progress, left, top, step, box: font * .8 };
}

export function checklistLineAt(note: NoteItem, layout: ReturnType<typeof layoutNote>, p: Vec): number | undefined {
  if (!layout.progress || !isPickable(note) || !hitTest(note, p, 0)) return;
  const { cx, cy } = localBox(note);
  const local = note.rot ? rotatePoint(p.x, p.y, cx, cy, -note.rot) : p;
  if (Math.abs(local.x - layout.left - layout.box / 2) > layout.step / 2) return;
  const row = layout.rows[Math.floor((local.y - layout.top) / layout.step)];
  if (row?.mark === "☑" || row?.mark === "☐") return row.line;
}
