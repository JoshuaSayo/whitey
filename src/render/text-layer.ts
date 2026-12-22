// Finds the typed words a PDF page shows, for its invisible text layer.
//
// Words come from the drawing code itself, so notes, text boxes, balloons, labels,
// link cards and frame names all land exactly where the picture has them. Only words
// that can be seen are kept: something under a picture, painted over, cropped by a
// panel or past the page edge must not be copyable from the file.

import { bboxIntersects, inflate } from "../model/geometry";
import type { TextRun } from "../model/pdf-text";
import type { BBox, Item } from "../model/types";
import { checkedSurface } from "./capacity";
import { outputBounds } from "./export";
import type { Renderer } from "./renderer";
import { textProbe } from "./text-probe";

const TILE = 1024;
/** A letter counts as covered when less than this much of it shows through (0 to 255). */
const SEEN = 64;
/** Shadows and thick outlines reach a little past an item's box. */
const REACH = 64;

/** Part of a line that is either shown or left out. */
interface Piece {
  /** Positions in the line's letters. */
  from: number;
  to: number;
  x0: number;
  x1: number;
  blank: boolean;
  samples: number;
  seen: number;
}

interface Line {
  chars: string[];
  face: string;
  size: number;
  baseline: number;
  matrix: DOMMatrix;
  pieces: Piece[];
}

interface Sample {
  x: number;
  y: number;
  item: number;
  piece: Piece;
}

const isBlank = (char: string) => /\s/.test(char);

/** Split at spaces, and long words (or lines in scripts without spaces) every six letters. */
function splitLine(chars: string[]): [number, number][] {
  const out: [number, number][] = [];
  let from = 0;
  while (from < chars.length) {
    const blank = isBlank(chars[from]);
    let to = from + 1;
    while (to < chars.length && isBlank(chars[to]) === blank) to++;
    const step = !blank && to - from > 12 ? 6 : to - from;
    for (let i = from; i < to; i += step) out.push([i, Math.min(to, i + step)]);
    from = to;
  }
  return out;
}

/** Read one fillText call: its letters, and where each piece sits in the current transform. */
function readLine(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth = Infinity): Line | null {
  const size = Number(/([\d.]+(?:e-?\d+)?)px/.exec(ctx.font)?.[1]);
  const chars = Array.from(text);
  const whole = ctx.measureText(text);
  if (!(size > 0 && whole.width > 0 && maxWidth > 0)) return null;
  const squeeze = Math.min(1, maxWidth / whole.width);
  const align = ctx.textAlign === "center" ? 0.5 : ctx.textAlign === "right" || ctx.textAlign === "end" ? 1 : 0;
  const left = x - whole.width * squeeze * align;
  const pieces = splitLine(chars).map(([from, to]): Piece => {
    const edge = (n: number) => left + ctx.measureText(chars.slice(0, n).join("")).width * squeeze;
    return { from, to, x0: edge(from), x1: edge(to), blank: isBlank(chars[from]), samples: 0, seen: 0 };
  });
  // The baseline is as far below `y` as the two measured ascents differ.
  const above = whole.fontBoundingBoxAscent;
  const set = ctx.textBaseline;
  ctx.textBaseline = "alphabetic";
  const ascent = ctx.measureText(text).fontBoundingBoxAscent;
  ctx.textBaseline = set;
  const drop = Number.isFinite(ascent - above) ? ascent - above : size * (set === "top" ? 0.8 : set === "middle" ? 0.3 : 0);
  return {
    chars,
    face: ctx.font.replace(/[\d.]+(?:e-?\d+)?px/, "100px"),
    size,
    baseline: y + drop,
    matrix: ctx.getTransform(),
    pieces,
  };
}

/** The words on one item, in drawing order. */
function readItem(renderer: Renderer, ctx: CanvasRenderingContext2D, item: Item, lines: (Line | null)[]): void {
  textProbe(ctx, (text, x, y, maxWidth) => lines.push(readLine(ctx, text, x, y, maxWidth)));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  renderer.drawItemsAt(ctx, [item], 1);
}

function samplesOf(line: Line, item: number, k: number): Sample[] {
  const out: Sample[] = [];
  const m = line.matrix;
  const px = k * Math.hypot(m.a, m.b);
  for (const piece of line.pieces) {
    if (piece.blank) continue;
    const across = Math.max(2, Math.min(24, Math.ceil((piece.x1 - piece.x0) * px)));
    for (let i = 0; i < across; i++) {
      const x = piece.x0 + ((i + 0.5) / across) * (piece.x1 - piece.x0);
      for (const up of [0.12, 0.28, 0.44]) {
        const y = line.baseline - up * line.size;
        out.push({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f, item, piece });
      }
    }
    piece.samples = across * 3;
  }
  return out;
}

/** The color standing for an item in one pass: three bits of its number, one per channel. */
const bits = (n: number, pass: number) => (n >> (pass * 3)) & 7;
const paint = (code: number) => `rgb(${code & 1 ? 255 : 0},${code & 2 ? 255 : 0},${code & 4 ? 255 : 0})`;

/**
 * Count which samples show. Each word is painted as a solid block in its item's color,
 * then again in the opposite color, with everything above drawn as usual. Where the two
 * pictures differ, the word shows through. The way they differ says whose word it is.
 */
function countSeen(
  renderer: Renderer,
  ctx: CanvasRenderingContext2D,
  items: readonly Item[],
  lines: ReadonlyMap<number, (Line | null)[]>,
  samples: readonly Sample[],
  area: BBox,
  k: number,
): void {
  const { width, height } = ctx.canvas;
  const own = new Map<number, number>();
  for (const s of samples) if (!own.has(s.item)) own.set(s.item, own.size);
  // What lies under the lowest word can't cover any.
  const first = Math.min(...own.keys());
  const near = inflate(area, REACH);
  const drawn: number[] = [];
  for (let i = first; i < items.length; i++) if (own.has(i) || bboxIntersects(outputBounds(renderer, items[i]), near)) drawn.push(i);

  let color = "";
  let queue: (Line | null)[] = [];
  let at = 0;
  textProbe(ctx, () => {
    const line = queue[at++];
    if (!line) return;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    for (const p of line.pieces) if (!p.blank) ctx.fillRect(p.x0, line.baseline - line.size * 0.75, p.x1 - p.x0, line.size * 0.9);
    ctx.restore();
  });
  const picture = (pass: number, flip: number) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    for (const i of drawn) {
      const n = own.get(i);
      queue = n === undefined ? [] : lines.get(i)!;
      at = 0;
      color = paint(bits(n ?? 0, pass) ^ flip);
      ctx.setTransform(k, 0, 0, k, -area.minX * k, -area.minY * k);
      renderer.drawItemsAt(ctx, [items[i]], k);
    }
    return ctx.getImageData(0, 0, width, height).data;
  };

  let shown = samples;
  for (let pass = 0; pass === 0 || (own.size - 1) >> (pass * 3) > 0; pass++) {
    const plain = picture(pass, 0);
    const opposite = picture(pass, 7);
    shown = shown.filter((s) => {
      const px = Math.min(width - 1, Math.floor((s.x - area.minX) * k));
      const py = Math.min(height - 1, Math.floor((s.y - area.minY) * k));
      const p = (py * width + px) * 4;
      const code = bits(own.get(s.item)!, pass);
      return [0, 1, 2].every((c) => (plain[p + c] - opposite[p + c]) * (code & (1 << c) ? 1 : -1) >= SEEN);
    });
  }
  for (const s of shown) s.piece.seen++;
}

/** Neighbouring words that show become one run, so a phrase can be found as typed. */
function runsOf(line: Line, advance: (face: string, char: string) => number): TextRun[] {
  const out: TextRun[] = [];
  const shows = line.pieces.map((p) => p.blank || p.seen * 2 >= p.samples);
  for (let i = 0; i < line.pieces.length; i++) {
    if (!shows[i] || line.pieces[i].blank) continue;
    let end = i;
    for (let j = i + 1; j < line.pieces.length && shows[j]; j++) if (!line.pieces[j].blank) end = j;
    const start = line.pieces[i];
    const last = line.pieces[end];
    const chars = line.chars.slice(start.from, last.to).map((c) => (isBlank(c) ? " " : /^[\ud800-\udfff]$/.test(c) ? "\ufffd" : c));
    const { a, b, c, d, e, f } = line.matrix;
    out.push({
      text: chars.join(""),
      face: line.face,
      size: line.size,
      advances: chars.map((char) => advance(line.face, char)),
      width: last.x1 - start.x0,
      at: [a, b, c, d, a * start.x0 + c * line.baseline + e, b * start.x0 + d * line.baseline + f],
    });
    i = end;
  }
  return out;
}

/** The typed text that shows in a picture of `bbox` drawn at `scale` pixels per board unit. */
export async function visibleText(renderer: Renderer, items: readonly Item[], bbox: BBox, scale: number): Promise<TextRun[]> {
  const scratch = document.createElement("canvas");
  scratch.width = scratch.height = 1;
  const ctx = scratch.getContext("2d")!;
  // Words stay readable at 100%, so there is no need to check them any larger.
  const k = Math.min(1, scale);
  const lines = new Map<number, (Line | null)[]>();
  const tiles = new Map<string, { col: number; row: number; samples: Sample[] }>();
  const step = TILE / k;
  for (const [i, item] of items.entries()) {
    if (item.type === "stroke" || item.type === "pose") continue;
    const found: (Line | null)[] = [];
    readItem(renderer, ctx, item, found);
    if (!found.some(Boolean)) continue;
    lines.set(i, found);
    for (const line of found) {
      if (!line) continue;
      for (const s of samplesOf(line, i, k)) {
        if (!(s.x >= bbox.minX && s.x < bbox.maxX && s.y >= bbox.minY && s.y < bbox.maxY)) continue;
        const col = Math.floor((s.x - bbox.minX) / step);
        const row = Math.floor((s.y - bbox.minY) / step);
        const key = `${col} ${row}`;
        const tile = tiles.get(key) ?? { col, row, samples: [] };
        tile.samples.push(s);
        tiles.set(key, tile);
      }
    }
  }
  const canvas = document.createElement("canvas");
  try {
    for (const { col, row, samples } of tiles.values()) {
      const minX = bbox.minX + col * step;
      const minY = bbox.minY + row * step;
      const area = { minX, minY, maxX: Math.min(bbox.maxX, minX + step), maxY: Math.min(bbox.maxY, minY + step) };
      canvas.width = Math.max(1, Math.ceil((area.maxX - minX) * k));
      canvas.height = Math.max(1, Math.ceil((area.maxY - minY) * k));
      countSeen(renderer, checkedSurface(canvas, false), items, lines, samples, area, k);
      // Let the window respond between parts of a big board.
      await new Promise((r) => setTimeout(r));
    }
  } finally {
    canvas.width = canvas.height = 0;
  }
  const widths = new Map<string, number>();
  const advance = (face: string, char: string) => {
    const key = `${face}\n${char}`;
    let w = widths.get(key);
    if (w === undefined) {
      ctx.font = face;
      widths.set(key, (w = ctx.measureText(char).width / 100));
    }
    return w;
  };
  return [...lines.values()].flatMap((found) => found.flatMap((line) => (line ? runsOf(line, advance) : [])));
}
