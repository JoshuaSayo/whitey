// Draws text in a handwriting font from its strokes, each letter a little different.

import { DEFAULT_MESSY, wobbles } from "../model/hand-look";
import { EM, SPACE, glyphOf, type Handwriting } from "../model/handwriting";
import type { HandLook, TextItem } from "../model/types";
import { partsOf, type TextPart } from "../model/marks";
import { outlineToPath, textFont } from "./renderer";

/** One piece of a line: outlines in font units (y down from the baseline), or words in another font. */
export interface Piece {
  /** From the piece's own units to the line: x from its left end, y from the baseline. */
  readonly matrix: readonly [number, number, number, number, number, number];
  readonly outlines?: readonly (readonly number[][])[];
  readonly text?: string;
  /** In a text box with styled parts: this letter's own style. */
  readonly style?: TextPart;
}
export interface HandLine {
  readonly pieces: readonly Piece[];
  readonly width: number;
  /** Highlighted stretches, `x` from the line's left end. */
  readonly backs?: readonly { x: number; width: number; back: string }[];
}

type Look = Pick<TextItem, "text" | "fontSize" | "bold" | "italic" | "hand" | "marks" | "font" | "fontName"> & { color?: string };
const PLAIN: HandLook = { seed: 1, messy: DEFAULT_MESSY };
/** Scripts whose letters stand alone can vary one by one. The rest is drawn in runs, so they join properly. */
const ALONE = /^[!-\u024f\u2000-\u2bff]$/;

/**
 * Lay out the wrapped `lines` of a text box. `ctx.font` is its font, for characters she hasn't written.
 * With styled parts, `starts` says where each line starts in the text.
 */
export function handLines(ctx: CanvasRenderingContext2D, h: Handwriting, t: Look, lines: readonly string[], starts?: readonly number[]): HandLine[] {
  const size = t.fontSize;
  const letters = wobbles(t.text, t.hand ?? PLAIN, (c) => glyphOf(h, c)?.versions.length ?? 1);
  let next = 0;
  const plain = ctx.font;
  const parts = starts && partsOf({ color: "", ...t });
  let part = 0;
  return lines.map((line, row) => {
    const pieces: Piece[] = [];
    const backs: { x: number; width: number; back: string }[] = [];
    let style: TextPart | undefined;
    let offset = starts?.[row] ?? 0;
    const advance = (width: number) => {
      const last = backs[backs.length - 1];
      if (style?.back && last?.back === style.back && Math.abs(last.x + last.width - x) < 1e-6) last.width += width;
      else if (style?.back) backs.push({ x, width, back: style.back });
      x += width;
    };
    let x = 0, run = "", runAt = 0;
    const chars = Array.from(line);
    // Wrapping only drops spaces, so the letters of all lines are those of the text, in order.
    const place = (at: number, width: number, unit: number, lean: number) => {
      const w = letters[at] ?? { dx: 0, dy: 0, turn: 0, size: 1, slant: 0 };
      const k = unit * w.size, cos = Math.cos(w.turn), sin = Math.sin(w.turn), skew = w.slant + lean;
      // Around the middle of the letter's foot: slant, then turn, then shift.
      const [a, b, c, d] = [k * cos, k * sin, k * (-skew * cos - sin), k * (-skew * sin + cos)];
      const mid = width / 2 / unit;
      return [a, b, c, d, x + width / 2 + w.dx * size - a * mid, w.dy * size - b * mid] as const;
    };
    const flush = () => {
      if (!run) return;
      if (style) ctx.font = textFont(size, { ...t, ...style });
      const width = ctx.measureText(run).width;
      ctx.font = plain;
      pieces.push({ text: run, matrix: place(runAt, width, 1, 0), ...(style ? { style } : {}) });
      advance(width);
      run = "";
    };
    chars.forEach((ch, i) => {
      if (parts) {
        while (parts[part].to <= offset) part++;
        if (style !== parts[part]) flush();
        style = parts[part];
        offset += ch.length;
      }
      if (/\s/.test(ch)) {
        flush();
        advance(ch === " " || ch === "\u00a0" ? (SPACE / EM) * size : ctx.measureText(ch).width);
        return;
      }
      const at = next++;
      // An emoji or an accent built from several characters stays whole.
      const whole = !/^[\p{M}\u200d]/u.test(chars[i + 1] ?? "");
      const glyph = whole ? glyphOf(h, ch) : null;
      if (glyph) {
        flush();
        const width = (glyph.advance / EM) * size;
        const pick = letters[at]?.pick ?? 0;
        pieces.push({ outlines: glyph.versions[pick % glyph.versions.length].outlines, matrix: place(at, width, size / EM, (style ?? t).italic ? 0.2 : 0), ...(style ? { style } : {}) });
        advance(width);
        return;
      }
      if (!run) runAt = at;
      run += ch;
      if (whole && ALONE.test(ch)) flush();
    });
    flush();
    return { pieces, width: x, ...(backs.length ? { backs } : {}) };
  });
}

interface Laid { hand: Handwriting; font: string; text: string; marks: Look["marks"]; color?: string; lines: readonly string[]; laid: HandLine[] }
let kept = new WeakMap<HandLook, Laid[]>();
/** Duplicated boxes share one look, and each can have its own width or size. */
const MAX_LAID = 100;
/** Forget laid-out text, e.g. once the font for unwritten characters has loaded. */
export function resetHandLines(): void {
  kept = new WeakMap();
}

/** `handLines`, kept while a text box is only moved or turned: its `hand` stays the same object then. */
export function keptHandLines(ctx: CanvasRenderingContext2D, h: Handwriting, t: Look, lines: readonly string[], starts?: readonly number[]): HandLine[] {
  const key = t.hand ?? PLAIN;
  let all = kept.get(key);
  if (!all) kept.set(key, (all = []));
  const font = ctx.font;
  const had = all.find((k) => k.hand === h && k.font === font && k.text === t.text && k.marks === t.marks && (!t.marks || k.color === t.color) && k.lines.length === lines.length && k.lines.every((l, i) => l === lines[i]));
  if (had) return had.laid;
  const laid = handLines(ctx, h, t, lines, starts);
  if (all.length >= MAX_LAID) all.shift();
  all.push({ hand: h, font, text: t.text, marks: t.marks, color: t.color, lines, laid });
  return laid;
}

const keys = new WeakMap<readonly HandLine[], number>();
let lastKey = 0;
/** Names a laid-out text box: the same for as long as `keptHandLines` returns the same lines. */
export function handKey(laid: readonly HandLine[]): number {
  let key = keys.get(laid);
  if (!key) keys.set(laid, (key = ++lastKey));
  return key;
}

/** How much wider each stroke gets in bold, in font sizes. */
export const BOLD = 0.04;

/** Letters per path. Short paths fill about twice as fast as whole lines. */
const TOGETHER = 6;
/** Below this many pixels, letters are drawn with fewer points, at least COARSE thousandths of the font size apart. */
const SMALL = 40;
const COARSE = 60;

interface Inked { paths: { path: Path2D; style?: TextPart }[]; words: Piece[] }
/** Laid-out lines ready to fill, in full and with fewer points. */
const inked = [new WeakMap<HandLine, Inked>(), new WeakMap<HandLine, Inked>()];
function inkOf(line: HandLine, small: boolean): Inked {
  const known = inked[+small];
  let ink = known.get(line);
  if (!ink) {
    const paths: Inked["paths"] = [], words: Piece[] = [];
    let letters = 0;
    for (const p of line.pieces) {
      if (!p.outlines) words.push(p);
      else {
        if (letters++ % TOGETHER === 0 || paths[paths.length - 1].style !== p.style) paths.push({ path: new Path2D(), style: p.style });
        for (const o of p.outlines) paths[paths.length - 1].path.addPath(glyphPath(o, small), new DOMMatrix([...p.matrix]));
      }
    }
    known.set(line, (ink = { paths, words }));
  }
  return ink;
}
const glyphPaths = [new WeakMap<readonly number[][], Path2D>(), new WeakMap<readonly number[][], Path2D>()];
function glyphPath(o: readonly number[][], small: boolean): Path2D {
  const known = glyphPaths[+small];
  let path = known.get(o);
  if (!path) known.set(o, (path = outlineToPath((small ? fewerPoints(o) : o) as number[][])));
  return path;
}
function fewerPoints(o: readonly number[][]): readonly number[][] {
  let last = o[0];
  const kept = o.filter((p, i) => !i || (Math.hypot(p[0] - last[0], p[1] - last[1]) >= COARSE && !!(last = p)));
  return kept.length > 3 ? kept : o;
}

/** Fill a line (or draw its edge) with its left end at `x` and its baseline at `y`, in the context's colors. */
export function paintHandLine(ctx: CanvasRenderingContext2D, line: HandLine, x: number, y: number, look: { fontSize: number; bold?: boolean; font?: string; fontName?: string }, edge = false): void {
  const { a, b } = ctx.getTransform();
  const { paths, words } = inkOf(line, Math.hypot(a, b) * look.fontSize < SMALL);
  ctx.save();
  ctx.translate(x, y);
  if (edge) {
    if (look.bold) ctx.lineWidth += BOLD * look.fontSize;
  } else if (look.bold) {
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = BOLD * look.fontSize;
    ctx.lineJoin = "round";
  }
  for (const { path, style } of paths) {
    if (style) {
      ctx.fillStyle = ctx.strokeStyle = style.color;
      ctx.lineWidth = BOLD * look.fontSize;
      ctx.lineJoin = "round";
    }
    if (!edge) ctx.fill(path);
    if (edge || (style ?? look).bold) ctx.stroke(path);
  }
  if (words.length) {
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    for (const w of words) {
      ctx.save();
      if (w.style) {
        ctx.fillStyle = w.style.color;
        ctx.font = textFont(look.fontSize, { ...look, ...w.style });
      }
      ctx.transform(...w.matrix);
      if (edge) ctx.strokeText(w.text!, 0, 0);
      else ctx.fillText(w.text!, 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
}
