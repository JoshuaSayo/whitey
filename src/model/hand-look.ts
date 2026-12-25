// The random look of text in a handwriting font (D127): which version of a letter shows,
// and how far each strays. Board files keep it, so this needs no library to load. No DOM.

import { rng } from "./brushes";
import type { HandLook } from "./types";

export const MESSY_MAX = 10;
export const DEFAULT_MESSY = 4;

/** A number brought into range, or null when it isn't one. */
export const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
const SEEDS = 65536;
export const newSeed = () => Math.floor(Math.random() * SEEDS);
export const newLook = (messy = DEFAULT_MESSY): HandLook => ({ seed: newSeed(), messy });

/** A text box's look from a file: whole numbers in range, or nothing. */
export function cleanLook(raw: any): HandLook | undefined {
  const seed = num(raw?.seed, 0, SEEDS - 1);
  const messy = num(raw?.messy, 0, MESSY_MAX);
  if (seed === null || messy === null) return undefined;
  const words: unknown[] = Array.isArray(raw.words) ? raw.words.slice(0, 100_000).map((w: unknown) => num(w, 0, SEEDS - 1)) : [];
  return { seed: Math.floor(seed), messy, ...(words.length && !words.includes(null) ? { words: (words as number[]).map(Math.floor) } : {}) };
}

const mix = (a: number, b: number) => Math.imul((a + 0x9e3779b9) ^ Math.imul(b + 1, 0x85ebca6b), 0xc2b2ae35) >>> 0;
const wordsIn = (text: string) => text.match(/\S+/g) ?? [];
const wordSeed = (look: HandLook, i: number) => look.words?.[i] ?? mix(look.seed, i) % SEEDS;

/** The look after her words changed: words she didn't touch keep theirs. */
export function carryLook(look: HandLook, before: string, after: string): HandLook {
  const a = wordsIn(before), b = wordsIn(after);
  let start = 0, end = 0;
  while (start < Math.min(a.length, b.length) && a[start] === b[start]) start++;
  while (end < Math.min(a.length, b.length) - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  // Corrected in place, or nothing after it to keep.
  const inPlace = a.length === b.length || !end;
  const words = b.map((_, i) =>
    i < start || inPlace ? wordSeed(look, i) : i >= b.length - end ? wordSeed(look, i - b.length + a.length) : newSeed());
  const { words: _old, ...plain } = look;
  return words.every((w, i) => w === wordSeed(plain, i)) ? plain : { ...plain, words };
}

/** How one written letter differs from the plain one. Lengths are in font sizes, turns in radians. */
export interface Wobble { pick: number; dx: number; dy: number; turn: number; size: number; slant: number }

/** A wobble for each character of `text` that isn't a space, in order. `versions` says how many she wrote of one. */
export function wobbles(text: string, look: HandLook, versions: (letter: string) => number): Wobble[] {
  const out: Wobble[] = [];
  const m = look.messy / MESSY_MAX;
  wordsIn(text).forEach((word, i) => {
    const seed = wordSeed(look, i);
    const w = rng(mix(seed, 7));
    // Most letters stray a little and a few stray more, as by hand.
    const stray = (r: () => number, most: number) => (r() + r() - 1) * most * m;
    const lift = stray(w, 0.07), climb = stray(w, 0.012), grow = stray(w, 0.08), lean = stray(w, 0.16);
    const last = new Map<string, number>();
    const letters = Array.from(word);
    letters.forEach((letter, j) => {
      const r = rng(mix(seed, 100 + j));
      const n = versions(letter);
      let pick = 0;
      const roll = r();
      if (m && n > 1) {
        const before = last.get(letter);
        pick = before === undefined ? Math.floor(roll * n) : (before + 1 + Math.floor(roll * (n - 1))) % n;
        last.set(letter, pick);
      }
      out.push({
        pick, dx: stray(r, 0.05), dy: lift + climb * (j - (letters.length - 1) / 2) + stray(r, 0.06),
        turn: stray(r, 0.12), size: 1 + grow + stray(r, 0.14), slant: lean + stray(r, 0.1),
      });
    });
  });
  return out;
}
