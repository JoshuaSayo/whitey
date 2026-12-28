// Styles on part of a text box (format 26). Pure: no DOM.

import { normalizeHex } from "./palettes";
import type { MarkStyle, TextItem, TextMark } from "./types";

/** Part of a text box and how it looks there, with the box's own style filled in. */
export interface TextPart {
  readonly from: number;
  readonly to: number;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly color: string;
  readonly back?: string;
}

type Marked = Pick<TextItem, "text" | "color" | "bold" | "italic" | "marks">;

/** The characters `from` to `to`, split wherever the style changes. */
export function partsOf(t: Marked, from = 0, to = t.text.length): TextPart[] {
  const base = { bold: !!t.bold, italic: !!t.italic, color: t.color };
  const out: TextPart[] = [];
  let at = from;
  for (const { from: start, to: end, ...style } of t.marks ?? []) {
    if (end <= at) continue;
    if (start >= to) break;
    if (start > at) out.push({ ...base, from: at, to: start });
    out.push({ ...base, ...style, from: Math.max(start, at), to: Math.min(end, to) });
    at = Math.min(end, to);
  }
  if (at < to) out.push({ ...base, from: at, to });
  return out;
}

/** `t` in these styles. What the whole box shares becomes its own style, and only the differences are kept as marks. */
export function withParts(t: TextItem, parts: readonly TextPart[]): TextItem {
  const { marks: _marks, bold: _bold, italic: _italic, ...rest } = t;
  const all = <K extends "bold" | "italic" | "color">(key: K, own: TextPart[K]): TextPart[K] =>
    parts.length && parts.every((p) => p[key] === parts[0][key]) ? parts[0][key] : own;
  const bold = all("bold", !!t.bold), italic = all("italic", !!t.italic), color = all("color", t.color);
  const marks: TextMark[] = [];
  for (const p of parts) {
    const style: MarkStyle = {
      ...(p.bold !== bold ? { bold: p.bold } : {}),
      ...(p.italic !== italic ? { italic: p.italic } : {}),
      ...(p.color !== color ? { color: p.color } : {}),
      ...(p.back ? { back: p.back } : {}),
    };
    if (p.from >= p.to || !Object.keys(style).length) continue;
    const last = marks[marks.length - 1];
    if (last?.to === p.from && sameStyle(last, style)) marks[marks.length - 1] = { ...last, to: p.to };
    else marks.push({ from: p.from, to: p.to, ...style });
  }
  return { ...rest, color, ...(bold ? { bold: true as const } : {}), ...(italic ? { italic: true as const } : {}), ...(marks.length ? { marks } : {}) };
}

const sameStyle = (a: MarkStyle, b: MarkStyle) => a.bold === b.bold && a.italic === b.italic && a.color === b.color && a.back === b.back;

/** Words added at `at`, in the style of the letter before them. */
export function insertWords(t: TextItem, at: number, words: string): TextItem {
  const n = words.length;
  const parts = partsOf(t).map((p) => ({ ...p, from: p.from >= at ? p.from + n : p.from, to: p.to >= at ? p.to + n : p.to }));
  return withParts({ ...t, text: t.text.slice(0, at) + words + t.text.slice(at) }, parts);
}

export function sameMarks(a: readonly TextMark[] = [], b: readonly TextMark[] = []): boolean {
  return a === b || (a.length === b.length && a.every((m, i) => m.from === b[i].from && m.to === b[i].to && sameStyle(m, b[i])));
}

/** The highlight behind every word, or undefined when it differs or there is none. */
export function wholeBack(t: Marked): string | undefined {
  const [first, ...rest] = partsOf(t);
  return first && rest.every((p) => p.back === first.back) ? first.back : undefined;
}

/** Marks from a file: in order, inside the text and not overlapping. Anything else is left out. */
export function cleanMarks(raw: unknown, length: number): readonly TextMark[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: TextMark[] = [];
  let at = 0;
  for (const m of raw) {
    if (!m || !Number.isInteger(m.from) || !Number.isInteger(m.to) || m.from < at || m.to <= m.from || m.to > length) continue;
    const color = normalizeHex(m.color), back = normalizeHex(m.back);
    const style: MarkStyle = {
      ...(typeof m.bold === "boolean" ? { bold: m.bold } : {}),
      ...(typeof m.italic === "boolean" ? { italic: m.italic } : {}),
      ...(color ? { color } : {}),
      ...(back ? { back } : {}),
    };
    if (!Object.keys(style).length) continue;
    out.push({ from: m.from, to: m.to, ...style });
    at = m.to;
  }
  return out.length ? out : undefined;
}
