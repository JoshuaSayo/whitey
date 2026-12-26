// Pure helpers for styling text layers (size, bold, italic, alignment, color). No DOM.

import { CLASSIC, isFontFile, isFontRef } from "./fonts";
import { partsOf, sameMarks, withParts } from "./marks";
import type { HandLook, Item, TextAlign, TextItem } from "./types";

/** Font sizes offered in the size list and stepped through by the − and + buttons (like Canva). */
export const FONT_SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 42, 48, 56, 64, 72, 96, 120, 160] as const;

/** The next size in the list above (dir 1) or below (dir -1) `size`, staying inside the list. */
export function nextFontSize(size: number, dir: 1 | -1): number {
  if (dir > 0) return FONT_SIZES.find((s) => s > size + 0.5) ?? FONT_SIZES[FONT_SIZES.length - 1];
  for (let i = FONT_SIZES.length - 1; i >= 0; i--) if (FONT_SIZES[i] < size - 0.5) return FONT_SIZES[i];
  return FONT_SIZES[0];
}

export interface TextStylePatch {
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  align?: TextAlign;
  color?: string;
  /** The highlight behind the words, or null for none. */
  back?: string | null;
  /** A font reference (see src/model/fonts.ts); "classic" takes the font off. */
  font?: string;
  /** Her font's name, kept on the text box with the font. */
  fontName?: string;
  /** How a handwriting font varies. Changing the font without it takes it off. */
  hand?: HandLook;
}

/** The same text layer with a style patch applied to all of it (the same object when nothing changes). */
export function styleTextItem(t: TextItem, patch: TextStylePatch): TextItem {
  // An equation has a size and a color. Its letters follow the rules of math.
  if (t.tex) patch = { fontSize: patch.fontSize, color: patch.color };
  const { bold, italic, color, back } = patch;
  const next: TextItem = !t.letter && (t.marks || back)
    ? withParts(t, partsOf(t).map((p) => ({
        ...p, bold: bold ?? p.bold, italic: italic ?? p.italic, color: color ?? p.color, back: back === undefined ? p.back : (back ?? undefined),
      })))
    : { ...t };
  if (patch.fontSize !== undefined && patch.fontSize > 0 && Math.abs(patch.fontSize - t.fontSize) > 1e-9) {
    // The box grows with the text, so every line breaks in the same place as before.
    next.w = t.w * (patch.fontSize / t.fontSize);
    next.h = t.h * (patch.fontSize / t.fontSize);
    next.fontSize = patch.fontSize;
  }
  if (patch.bold !== undefined) {
    if (patch.bold) next.bold = true;
    else delete next.bold;
  }
  if (patch.italic !== undefined) {
    if (patch.italic) next.italic = true;
    else delete next.italic;
  }
  if (patch.align !== undefined) {
    if (patch.align === "left") delete next.align;
    else next.align = patch.align;
  }
  if (patch.color !== undefined) next.color = patch.color;
  if (patch.font !== undefined && (patch.font === CLASSIC || isFontRef(patch.font))) {
    delete next.font;
    delete next.fontName;
    if (patch.font !== t.font) delete next.hand;
    if (patch.font !== CLASSIC) {
      next.font = patch.font;
      const name = patch.fontName ?? (t.font === patch.font ? t.fontName : undefined);
      if (isFontFile(patch.font) && name) next.fontName = name;
    }
  }
  if (patch.hand) next.hand = patch.hand;
  return sameText(t, next) ? t : next;
}

function sameText(a: TextItem, b: TextItem): boolean {
  return (
    a.fontSize === b.fontSize &&
    a.w === b.w &&
    a.h === b.h &&
    a.color === b.color &&
    !!a.bold === !!b.bold &&
    !!a.italic === !!b.italic &&
    (a.align ?? "left") === (b.align ?? "left") &&
    a.font === b.font &&
    a.fontName === b.fontName &&
    sameMarks(a.marks, b.marks) &&
    a.hand?.seed === b.hand?.seed &&
    a.hand?.messy === b.hand?.messy &&
    a.hand?.words === b.hand?.words
  );
}

/**
 * Apply a style patch to the text layers among `ids` (or a patch worked out per layer,
 * such as "one size bigger"). Other items are untouched. Returns the same array when nothing changes.
 */
export function styleText(
  items: readonly Item[],
  ids: ReadonlySet<string>,
  patch: TextStylePatch | ((t: TextItem) => TextStylePatch),
): readonly Item[] {
  let changed = false;
  const out = items.map((it) => {
    if (it.type !== "text" || !ids.has(it.id)) return it;
    const next = styleTextItem(it, typeof patch === "function" ? patch(it) : patch);
    if (next !== it) changed = true;
    return next;
  });
  return changed ? out : items;
}

export interface TextStyleSummary {
  /** Font size when all agree (rounded for display), otherwise null. */
  fontSize: number | null;
  bold: boolean;
  italic: boolean;
  align: TextAlign;
  color: string | null;
  /** The font all of them use ("classic" for none), or null when they differ. */
  font: string | null;
}

/** What the text controls should show for these text layers: a style is "on" only when all have it. */
export function textStyleOf(texts: readonly TextItem[]): TextStyleSummary {
  const first = texts[0];
  const sizes = new Set(texts.map((t) => Math.round(t.fontSize)));
  const aligns = new Set(texts.map((t) => t.align ?? "left"));
  const colors = new Set(texts.flatMap((t) => (t.marks ? partsOf(t).map((p) => p.color) : t.color)));
  const all = (style: "bold" | "italic") => texts.length > 0 && texts.every((t) => t[style] && !t.marks?.some((m) => m[style] === false));
  const fonts = new Set(texts.map((t) => t.font ?? CLASSIC));
  return {
    fontSize: first && sizes.size === 1 ? Math.round(first.fontSize) : null,
    bold: all("bold"),
    italic: all("italic"),
    align: aligns.size === 1 && first ? (first.align ?? "left") : "left",
    color: colors.size === 1 ? [...colors][0] : null,
    font: fonts.size === 1 && first ? (first.font ?? CLASSIC) : null,
  };
}

/** The alignment the align button switches to next (left → center → right → left, as in Canva). */
export function nextAlign(a: TextAlign): TextAlign {
  return a === "left" ? "center" : a === "center" ? "right" : "left";
}
