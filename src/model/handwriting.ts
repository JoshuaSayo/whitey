// Handwriting fonts she makes inside Whitey (D127): the strokes she wrote for each
// character, and the small differences that make typed words look written. No DOM.

import { getStroke } from "perfect-freehand";
import { num } from "./hand-look";

/** Characters are written in thousandths of the font size, from the baseline: x to the right, y down. */
export const EM = 1000;
/** Guide lines on the writing pad, above (-) and below the baseline. */
export const GUIDES = { top: -660, middle: -420, bottom: 220 } as const;
/** A font's height above and below the baseline. Together one font size, so the board and a text box put it on the same line. */
export const ASCENT = 780;
export const DESCENT = 220;
export const MAX_VERSIONS = 4;
export const THICK = { min: 30, max: 110, usual: 58 } as const;
/** Room on each side of a character. */
const SIDE = 45;
/** Width of a space. */
export const SPACE = 300;

export interface HandStroke {
  /** True when the points carry real pen pressure. */
  readonly pen: boolean;
  /** [x, y, pressure] triplets. */
  readonly points: readonly number[];
}
/** One way she wrote a character. */
export type HandVersion = readonly HandStroke[];
export interface Handwriting {
  readonly name: string;
  /** Thickness of the pen, in thousandths of the font size. */
  readonly thick: number;
  /** Written characters, each with 1 to MAX_VERSIONS versions. */
  readonly chars: ReadonlyMap<string, readonly HandVersion[]>;
}

export interface CharSet { readonly name: string; readonly chars: readonly string[] }
export const CHAR_SETS: readonly CharSet[] = [
  { name: "Small letters", chars: [..."abcdefghijklmnopqrstuvwxyz"] },
  { name: "Capitals", chars: [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"] },
  { name: "Numbers", chars: [..."0123456789"] },
  { name: "Punctuation", chars: [...".,!?'\":;-_()[]{}…"] },
  { name: "Symbols", chars: [..."@#&%+=/\\*<>~^|`$₱€£¥°×÷"] },
  { name: "Extras", chars: [..."ñÑáéíóúüàèçÁÉÍÓÚ¿¡→←↑↓♥★✓"] },
];

const NAMES: Record<string, string> = {
  "0": "zero", "1": "one", O: "capital O", I: "capital I", l: "small L", ".": "period", ",": "comma", "'": "apostrophe", '"': "quotation mark",
  ":": "colon", ";": "semicolon", "-": "dash", _: "underscore", "…": "three dots", "`": "backtick", "|": "upright line", "~": "wave", "^": "caret",
  "°": "degree sign", "×": "times sign", "÷": "divide sign", "₱": "peso sign", "\\": "backslash", "/": "slash",
};
/** What to call a character that is easy to mistake for another one. */
export function charName(ch: string): string {
  return NAMES[ch] ?? (/^\p{Lu}$/u.test(ch) ? `capital ${ch}` : ch);
}

/** Typing often gives these instead of the plain ones, so they borrow them. */
const STAND_INS: Record<string, string> = { "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-" };
/** The versions she wrote for a character, or undefined when she hasn't. */
export function versionsOf(h: Handwriting, ch: string): readonly HandVersion[] | undefined {
  return h.chars.get(ch) ?? h.chars.get(STAND_INS[ch] ?? "");
}
/** Every character this font can show, borrowed ones included. */
export function coveredChars(h: Handwriting): string[] {
  return [...h.chars.keys(), ...Object.keys(STAND_INS).filter((c) => !h.chars.has(c) && h.chars.has(STAND_INS[c]))];
}

/** One typed character she can write, or null: a space, several characters, or an emoji built from several. */
export function oneChar(typed: string): string | null {
  const chars = Array.from(typed.trim().normalize("NFC").replace(/\ufe0f/g, ""));
  return chars.length === 1 && !/[\p{C}\p{Z}\p{M}]/u.test(chars[0]) ? chars[0] : null;
}

function cleanVersion(raw: unknown): HandVersion | null {
  if (!Array.isArray(raw)) return null;
  const out: HandStroke[] = [];
  for (const s of raw.slice(0, 60)) {
    if (!s || !Array.isArray(s.points) || s.points.length < 3 || s.points.length > 15_000 || s.points.length % 3) continue;
    const points = s.points.map((v: unknown, i: number) => (i % 3 === 2 ? num(v, 0, 1) : num(v, -4 * EM, 4 * EM)));
    if (!points.includes(null)) out.push({ pen: s.pen === true, points: points as number[] });
  }
  return out.length ? out : null;
}

/** Handwriting from a file or a draft, or null when there is nothing usable in it. `chars` is a list of [character, versions]. */
export function cleanHandwriting(raw: any): Handwriting | null {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.chars)) return null;
  const chars = new Map<string, readonly HandVersion[]>();
  for (const entry of raw.chars.slice(0, 2000)) {
    if (!Array.isArray(entry) || typeof entry[0] !== "string" || oneChar(entry[0]) !== entry[0] || !Array.isArray(entry[1])) continue;
    const versions = entry[1].slice(0, MAX_VERSIONS).map(cleanVersion).filter((v: HandVersion | null): v is HandVersion => !!v);
    if (versions.length) chars.set(entry[0], versions);
  }
  return { name: typeof raw.name === "string" ? raw.name.slice(0, 80) : "", thick: num(raw.thick, THICK.min, THICK.max) ?? THICK.usual, chars };
}

/** The plain data `cleanHandwriting` reads back. Whole numbers keep font files small. */
export function packHandwriting(h: Handwriting): object {
  const pack = (s: HandStroke) => ({ pen: s.pen, points: s.points.map((v, i) => (i % 3 === 2 ? Math.round(v * 100) / 100 : Math.round(v))) });
  return { name: h.name, thick: h.thick, chars: [...h.chars].map(([c, versions]) => [c, versions.map((v) => v.map(pack))]) };
}

/** The outline of one stroke, drawn like the board's pen. */
function strokeOutline(s: HandStroke, thick: number): number[][] {
  const pts: number[][] = [];
  for (let i = 0; i < s.points.length; i += 3) pts.push([s.points[i], s.points[i + 1], s.points[i + 2]]);
  if (pts.length === 1) {
    const r = ((s.pen ? Math.max(0.6, pts[0][2]) : 1) * thick * 1.15) / 2;
    return Array.from({ length: 12 }, (_, k) => [pts[0][0] + r * Math.cos((k / 6) * Math.PI), pts[0][1] + r * Math.sin((k / 6) * Math.PI)]);
  }
  return getStroke(pts, { size: thick, thinning: s.pen ? 0.55 : 0, smoothing: 0.5, streamline: 0.3, simulatePressure: false, last: true });
}

export interface Glyph {
  /** Closed outlines, one per stroke, already in place. Smooth curves run through the middles of their points. */
  readonly outlines: readonly (readonly number[][])[];
}
export interface GlyphSet {
  readonly advance: number;
  readonly versions: readonly Glyph[];
}

const glyphs = new WeakMap<Handwriting, Map<string, GlyphSet | null>>();
/**
 * A character ready to draw, or null when she hasn't written it. All its versions take the
 * same room, so words wrap in the same place whichever one shows.
 */
export function glyphOf(h: Handwriting, ch: string): GlyphSet | null {
  let known = glyphs.get(h);
  if (!known) glyphs.set(h, (known = new Map()));
  let set = known.get(ch);
  if (set === undefined) known.set(ch, (set = makeGlyph(h, ch)));
  return set;
}

function makeGlyph(h: Handwriting, ch: string): GlyphSet | null {
  const versions = versionsOf(h, ch);
  if (!versions) return null;
  const drawn = versions.map((v) => {
    const outlines = v.map((s) => strokeOutline(s, h.thick)).filter((o) => o.length > 2);
    let min = Infinity, max = -Infinity;
    for (const o of outlines) for (const [x] of o) { min = Math.min(min, x); max = Math.max(max, x); }
    return { outlines, min, max };
  }).filter((d) => d.outlines.length);
  if (!drawn.length) return null;
  const ink = drawn.reduce((sum, d) => sum + d.max - d.min, 0) / drawn.length;
  const advance = Math.round(ink + 2 * SIDE);
  return {
    advance,
    versions: drawn.map((d) => {
      const dx = (advance - d.min - d.max) / 2;
      return { outlines: d.outlines.map((o) => o.map(([x, y]) => [x + dx, y])) };
    }),
  };
}
