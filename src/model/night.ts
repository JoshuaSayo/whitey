// Dark paper and the colors that can be read on it (D137). Pure: no DOM.

import { contrast, hexToHsl, hexToRgb, hslToHex, luminance, normalizeHex } from "./color";
import { hitTest, itemBBox } from "./geometry";
import { DEFAULT_INK, STARTER_THEMES, WHITEY_PALETTE } from "./palettes";
import { isHidden, type Item, type PaperColor, type Vec } from "./types";

/** Night paper. Not pure black, so light ink on it doesn't glare. */
export const NIGHT = "#1e1c23";
/** The colors of a board's paper. */
export const PAPER_VALUES: Record<PaperColor, string> = {
  cream: "#f8f5ef", white: "#ffffff", blush: "#fbefee", mint: "#edf6ef", sky: "#edf3fb", night: NIGHT,
};
/** What Ink is on Night paper: a soft white, like chalk. */
export const CHALK = "#f1ede4";
/** Lines and large shapes need this much contrast to be seen well (WCAG 1.4.11). */
export const VISIBLE = 3;
const READABLE = 4.5;

export const isDark = (hex: string): boolean => luminance(hex) < 0.18;

/** `color` in the same shade, made lighter (or darker, on light paper) until it reads well on `paper`. */
export function readableOn(color: string, paper: string): string {
  const c = normalizeHex(color);
  if (!c) return color;
  const dark = isDark(paper);
  const { r, g, b } = hexToRgb(c);
  // Black, white and grays become the pen's own ink.
  if (Math.max(r, g, b) - Math.min(r, g, b) < 26) return dark ? CHALK : DEFAULT_INK;
  const { h, s, l } = hexToHsl(c);
  let at = l;
  while (at > 0 && at < 1) {
    at += dark ? 0.02 : -0.02;
    const next = hslToHex({ h, s, l: at });
    if (contrast(next, paper) >= READABLE) return next;
  }
  return dark ? CHALK : DEFAULT_INK;
}

/** Can `color` hardly be seen on `paper`? Light paper is only strict about chalk: pale colors there are a choice. */
export const isLost = (color: string, paper: string): boolean => contrast(color, paper) < (isDark(paper) ? VISIBLE : 1.25);

/** `color`, or a readable shade of it when it can hardly be seen on `paper`. Chalk is for dark paper only. */
export const visibleOn = (color: string, paper: string): string => 
  (isLost(color, paper) || (color === CHALK && !isDark(paper)) ? readableOn(color, paper) : color);

/** The colors that come with Whitey. Any other one is a color she chose herself. */
const OURS = new Set([CHALK, ...[WHITEY_PALETTE, ...STARTER_THEMES].flatMap((p) => p.colors)]);

/**
 * The color a pen draws with on `paper` when `color` is picked from a palette. Only dark paper
 * changes it, and only a color of Whitey's own that couldn't be seen there: a color she added is
 * drawn with its exact code. Chalk is Ink again on light paper.
 */
export function penColor(color: string, paper: string): string {
  if (isDark(paper)) return OURS.has(color) ? visibleOn(color, paper) : color;
  return color === CHALK ? DEFAULT_INK : color;
}

// ----- things that lie on the paper ----------------------------------------------

/** The color `it` puts behind what is drawn over it, "picture" for a picture, or null when the board shows through. */
function cover(it: Item): string | "picture" | null {
  if (isHidden(it)) return null;
  if (it.type === "image") return "picture";
  if (it.type === "note") return it.color;
  if (it.type === "table" || it.type === "link") return "#ffffff";
  if (it.type === "shape" && it.paint && !it.fill && (it.opacity ?? 1) > 0.5) return it.paint;
  if (it.type === "text" && it.letter && it.letter.kind !== "effect" && it.letter.opacity > 50) return it.letter.paper;
  return null;
}

/** What ink at `p` would be on, from the top of `items` (or the one before `end`) down: a color, a picture, or null for the board's paper. */
export function under(items: readonly Item[], p: Vec, end = items.length): string | Extract<Item, { type: "image" }> | null {
  for (let i = end - 1; i >= 0; i--) {
    const it = items[i];
    const c = cover(it);
    if (c !== null && hitTest(it, p, 0)) return it.type === "image" ? it : c;
  }
  return null;
}

const middle = (it: Item): Vec => {
  const b = itemBBox(it);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
};

/** A stroke's middle can be beside it (a circle), so its ink is looked up at a point on the line. */
export const inkPoint = (it: Item): Vec => {
  if (it.type !== "stroke") return middle(it);
  const i = Math.floor(it.points.length / 6) * 3;
  return { x: it.points[i], y: it.points[i + 1] };
};

/** `it` with every color that is lost on `paper` made readable, or `it` itself when all can be seen. */
function readable(it: Item, paper: string): Item {
  const fix = (c: string) => visibleOn(c, paper);
  // These bring their own paper.
  if (cover(it) !== null) return it;
  if (it.type === "text") {
    const color = fix(it.color);
    const marks = it.marks?.some((m) => m.color && !m.back && isLost(m.color, paper))
      ? it.marks.map((m) => (m.color && !m.back ? { ...m, color: fix(m.color) } : m)) : it.marks;
    return color === it.color && marks === it.marks ? it : { ...it, color, ...(marks ? { marks } : {}) };
  }
  if (it.type !== "stroke" && it.type !== "shape") return it;
  const color = fix(it.color);
  return color === it.color ? it : { ...it, color };
}

/**
 * The same items with ink that can't be seen on `paper` made light (or dark, on light paper). Ink on a
 * note, table, link card, picture or painted shape stays. The same array when nothing has to change.
 */
export function inkFor(items: readonly Item[], paper: string): readonly Item[] {
  const covers: Item[] = [];
  let changed = false;
  const out = items.map((it) => {
    if (cover(it) !== null) {
      covers.push(it);
      return it;
    }
    if (isHidden(it)) return it;
    const next = readable(it, paper);
    if (next === it || under(covers, inkPoint(it)) !== null) return it;
    changed = true;
    return next;
  });
  return changed ? out : items;
}
