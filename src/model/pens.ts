// Favorite pens: three saved pens (pen or highlighter, with a color and a size)
// she can switch to with one tap or the 1, 2 and 3 keys. Kept in settings, not the board.

import { cleanBrush, currentBrush, sameBrush, type StrokeBrush } from "./brushes";
import { sanitizeSteady } from "./steady";

export type PenKind = "pen" | "highlighter";

export interface PenPreset {
  tool: PenKind;
  color: string;
  /** Index into the size buttons (0 fine, 1 medium, 2 bold). */
  widthIndex: number;
  /** Dashed lines (pens only). */
  dash?: boolean;
  /** How solid the ink is, 0.1 to 0.99 (pens only; left out when fully solid). */
  opacity?: number;
  /** Steady lines, 1 to 10 (left out at 0). */
  steady?: number;
  /** The brush, when it isn't the plain pen (pens only). */
  brush?: StrokeBrush;
}

export const FAVORITE_COUNT = 3;

export const DEFAULT_FAVORITES: readonly PenPreset[] = [
  { tool: "pen", color: "#26262e", widthIndex: 0 },
  { tool: "pen", color: "#d9435a", widthIndex: 1 },
  { tool: "highlighter", color: "#d9a514", widthIndex: 1 },
];

const COLOR_RE = /^#[0-9a-f]{6}$/i;

/** Three valid presets: anything unreadable falls back to the default for that slot. Highlighters are never dashed or see-through. */
export function sanitizeFavorites(raw: unknown): PenPreset[] {
  const list = Array.isArray(raw) ? raw : [];
  return DEFAULT_FAVORITES.map((def, i) => {
    const r = list[i];
    if (!r || typeof r !== "object") return { ...def };
    const tool: PenKind = r.tool === "highlighter" ? "highlighter" : r.tool === "pen" ? "pen" : def.tool;
    const color = typeof r.color === "string" && COLOR_RE.test(r.color) ? r.color.toLowerCase() : def.color;
    const widthIndex = Number.isInteger(r.widthIndex) && r.widthIndex >= 0 && r.widthIndex <= 2 ? r.widthIndex : def.widthIndex;
    const steady = sanitizeSteady(r.steady);
    const st = steady > 0 ? { steady } : {};
    if (tool === "highlighter") return { tool, color, widthIndex, ...st };
    const op = typeof r.opacity === "number" && Number.isFinite(r.opacity) && r.opacity < 0.995 ? Math.round(Math.max(0.1, r.opacity) * 100) / 100 : undefined;
    const brush = currentBrush(cleanBrush(r.brush));
    return { tool, color, widthIndex, ...(brush ? { brush } : {}), ...(r.dash === true ? { dash: true } : {}), ...(op !== undefined ? { opacity: op } : {}), ...st };
  });
}

export function samePreset(a: PenPreset, b: PenPreset): boolean {
  return (
    a.tool === b.tool &&
    a.color.toLowerCase() === b.color.toLowerCase() &&
    a.widthIndex === b.widthIndex &&
    !!a.dash === !!b.dash &&
    (a.opacity ?? 1) === (b.opacity ?? 1) &&
    (a.steady ?? 0) === (b.steady ?? 0) &&
    sameBrush(a.brush, b.brush)
  );
}
