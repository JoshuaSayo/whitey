import { isHidden } from "./types";
// Color palettes she makes (Preferences > Colors) and the color math behind them:
// the color wheel, shifting a whole palette at once, soft sticky-note tints, and
// friendly names for colors. Kept in settings, not the board. Pure: no DOM.

import type { Item, Vec } from "./types";
import { hitTest } from "./geometry";
import { hexToHsl, hslToHex, normalizeHex } from "./color";

export * from "./color";

export interface Palette {
  id: string;
  name: string;
  /** 1 to 8 colors, as "#rrggbb". */
  colors: string[];
}

export const MAX_COLORS = 8;
export const NAME_MAX = 40;

export const DEFAULT_INK = "#26262e";

/** Whitey's own eight colors, with their names. */
export const WHITEY_COLORS: readonly { value: string; name: string }[] = [
  { value: DEFAULT_INK, name: "Ink" },
  { value: "#d9435a", name: "Berry" },
  { value: "#ee8427", name: "Tangerine" },
  { value: "#d9a514", name: "Honey" },
  { value: "#3b9a5e", name: "Leaf" },
  { value: "#2e7bd6", name: "Ocean" },
  { value: "#7b5bd5", name: "Grape" },
  { value: "#8a8f99", name: "Pebble" },
];

export const WHITEY_PALETTE: Palette = { id: "whitey", name: "Whitey", colors: WHITEY_COLORS.map((c) => c.value) };

/** The sticky-note papers Whitey has always had. */
export const NOTE_PAPERS: readonly { value: string; name: string; id: string }[] = [
  { id: "lemon", value: "#fff1a6", name: "Lemon" },
  { id: "peach", value: "#ffd8c4", name: "Peach" },
  { id: "mint", value: "#cdeedb", name: "Mint" },
  { id: "sky", value: "#cfe5fb", name: "Sky" },
  { id: "lilac", value: "#e4dafb", name: "Lilac" },
];
export const DEFAULT_NOTE_COLOR = NOTE_PAPERS[0].value;
export const DEFAULT_HIGHLIGHTER_COLOR = "#d9a514";

/** Ready-made palettes to start from ("+ Add new color palette" and "Start from a theme"). */
export const STARTER_THEMES: readonly Palette[] = [
  { id: "pastel", name: "Pastel", colors: ["#6e6577", "#f19bb0", "#f7b98f", "#f3d77a", "#a9d99a", "#8fd0c8", "#9dbdf0", "#c3a9ec"] },
  { id: "earthy", name: "Earthy", colors: ["#3d3229", "#8c4a2f", "#c0793a", "#c9a24a", "#6b7a3a", "#3f6f68", "#7a5c78", "#a39787"] },
  { id: "bright", name: "Bright", colors: ["#141414", "#ff2d55", "#ff8a00", "#ffcc00", "#22c55e", "#00b4d8", "#3a5bff", "#c13cff"] },
  { id: "grays", name: "Grays", colors: ["#1b1b1f", "#3a3a40", "#5a5a62", "#7b7b84", "#9c9ca5", "#bdbdc5", "#dcdce2", "#ffffff"] },
];

const NAMES = new Map<string, string>([...WHITEY_COLORS, ...NOTE_PAPERS, { value: "#f1ede4", name: "Chalk" }].map((c) => [c.value, c.name]));

// ----- names --------------------------------------------------------------------

/** A friendly name for a color: Whitey's own names, otherwise words like "Light blue". */
export function describeColor(hex: string): string {
  const h = normalizeHex(hex);
  if (!h) return "Color";
  const known = NAMES.get(h);
  if (known) return known;
  const { h: hue, s, l } = hexToHsl(h);
  if (l < 0.12) return "Black";
  if (l > 0.94) return "White";
  if (s < 0.14) return l > 0.7 ? "Light gray" : l < 0.32 ? "Dark gray" : "Gray";
  let base: string;
  if (hue < 14 || hue >= 340) base = "red";
  else if (hue < 42) base = l < 0.42 ? "brown" : "orange";
  else if (hue < 66) base = l < 0.36 ? "olive" : "yellow";
  else if (hue < 160) base = "green";
  else if (hue < 196) base = "teal";
  else if (hue < 252) base = "blue";
  else if (hue < 292) base = "purple";
  else base = "pink";
  const word = base[0].toUpperCase() + base.slice(1);
  if (base === "brown" || base === "olive") return word;
  if (l > 0.76) return `Light ${base}`;
  if (l < 0.3) return `Dark ${base}`;
  return word;
}

// ----- palette-wide changes and note tints ---------------------------------------

/**
 * Shift every color together ("edit as a whole"): `soft` from -1 (gray) to 1
 * (as bold as it gets) and `light` from -1 (black) to 1 (white). 0 keeps a color.
 * `hue` turns the color around the wheel, in degrees.
 */
export function shiftColors(colors: readonly string[], soft: number, light: number, hue = 0): string[] {
  const toward = (v: number, amt: number) => (amt >= 0 ? v + (1 - v) * amt : v * (1 + amt));
  return colors.map((c) => {
    const hsl = hexToHsl(c);
    return hslToHex({ h: hsl.h + hue, s: hsl.s === 0 ? 0 : toward(hsl.s, clampAmt(soft)), l: toward(hsl.l, clampAmt(light)) });
  });
}

const clampAmt = (n: number) => (Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0);

/**
 * A sticky note's paper for a picked color: a soft, light version, so the writing
 * on the note stays easy to read. Colors that are already light stay as they are.
 */
export function noteTint(hex: string): string {
  const h = normalizeHex(hex) ?? DEFAULT_NOTE_COLOR;
  const { h: hue, s, l } = hexToHsl(h);
  if (l >= 0.8) return h;
  return hslToHex({ h: hue, s: Math.min(s, 0.85), l: 0.87 });
}

// ----- palette lists -----------------------------------------------------------

export const clonePalette = (p: Palette): Palette => ({ id: p.id, name: p.name, colors: p.colors.slice() });
export const defaultPalettes = (): Palette[] => [clonePalette(WHITEY_PALETTE)];

/** Valid palettes only: named, 1 to 8 good colors, unique ids. Never empty (falls back to Whitey's). */
export function sanitizePalettes(raw: unknown): Palette[] {
  if (!Array.isArray(raw)) return defaultPalettes();
  const out: Palette[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const colors = (Array.isArray(r.colors) ? r.colors : [])
      .map(normalizeHex)
      .filter((c: string | null): c is string => !!c)
      .slice(0, MAX_COLORS);
    if (!colors.length) continue;
    let id = typeof r.id === "string" && r.id.trim() ? r.id.trim().slice(0, 40) : "";
    if (!id || seen.has(id)) id = newPaletteId(out, seen);
    seen.add(id);
    const name = typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, NAME_MAX) : `Palette ${out.length + 1}`;
    out.push({ id, name, colors });
  }
  return out.length ? out : defaultPalettes();
}

/** The palette in use: the saved one if it still exists, otherwise the first. */
export function sanitizeActivePalette(raw: unknown, list: readonly Palette[]): string {
  return typeof raw === "string" && list.some((p) => p.id === raw) ? raw : list[0].id;
}

/** True when she has only Whitey's own palette, unchanged (then nothing is saved). */
export function isDefaultPalettes(list: readonly Palette[]): boolean {
  return list.length === 1 && samePalette(list[0], WHITEY_PALETTE);
}

export function samePalette(a: Palette, b: Palette): boolean {
  return a.id === b.id && a.name === b.name && a.colors.length === b.colors.length && a.colors.every((c, i) => c === b.colors[i]);
}

function newPaletteId(list: readonly Palette[], taken: ReadonlySet<string> = new Set()): string {
  for (let n = list.length + 1; ; n++) {
    const id = `p${n}`;
    if (!taken.has(id) && !list.some((p) => p.id === id)) return id;
  }
}

/** "My palette", or "My palette 2" if that name is taken. */
export function uniqueName(list: readonly Palette[], base: string): string {
  const b = base.trim().slice(0, NAME_MAX - 3) || "My palette";
  if (!list.some((p) => p.name === b)) return b;
  for (let n = 2; ; n++) if (!list.some((p) => p.name === `${b} ${n}`)) return `${b} ${n}`;
}

/** Add a palette at the end. Returns the new list and the new palette's id. */
export function addPalette(list: readonly Palette[], colors: readonly string[], name: string): { list: Palette[]; id: string } {
  const id = newPaletteId(list);
  const clean = colors.map(normalizeHex).filter((c): c is string => !!c).slice(0, MAX_COLORS);
  const p: Palette = { id, name: uniqueName(list, name), colors: clean.length ? clean : [WHITEY_COLORS[0].value] };
  return { list: [...list, p], id };
}

/** Remove a palette; the last one can't be removed. */
export function deletePalette(list: readonly Palette[], id: string): Palette[] {
  if (list.length <= 1) return list.slice();
  return list.filter((p) => p.id !== id);
}

/** Change one palette's name or colors (names trimmed; colors checked, 1 to 8). */
export function updatePalette(list: readonly Palette[], id: string, patch: { name?: string; colors?: readonly string[] }): Palette[] {
  return list.map((p) => {
    if (p.id !== id) return p;
    const name = patch.name !== undefined ? patch.name.trim().slice(0, NAME_MAX) || p.name : p.name;
    let colors = p.colors;
    if (patch.colors) {
      const clean = patch.colors.map(normalizeHex).filter((c): c is string => !!c).slice(0, MAX_COLORS);
      if (clean.length) colors = clean;
    }
    return { id: p.id, name, colors: colors.slice() };
  });
}

export function setColorAt(colors: readonly string[], i: number, hex: string): string[] {
  const h = normalizeHex(hex);
  if (!h || i < 0 || i >= colors.length) return colors.slice();
  const out = colors.slice();
  out[i] = h;
  return out;
}

export function addColor(colors: readonly string[], hex: string): string[] {
  const h = normalizeHex(hex);
  return !h || colors.length >= MAX_COLORS ? colors.slice() : [...colors, h];
}

export function removeColorAt(colors: readonly string[], i: number): string[] {
  if (colors.length <= 1 || i < 0 || i >= colors.length) return colors.slice();
  return colors.filter((_, j) => j !== i);
}

// ----- the eyedropper ----------------------------------------------------------

/**
 * What the eyedropper finds at a board point: the color of the topmost thing she
 * can see there (ink, a shape, text or a note), "picture" when it is a picture
 * (the app then reads the pixel), or null when there is only paper.
 */
export function colorAt(items: readonly Item[], p: Vec, tol: number): string | "picture" | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (isHidden(it) || !hitTest(it, p, tol)) continue;
    if (it.type === "pose" || it.type === "image") return "picture";
    if (it.type === "link") return "#ffffff";
    return normalizeHex(it.color) ?? null;
  }
  return null;
}
