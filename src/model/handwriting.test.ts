import { describe, expect, it } from "vitest";
import { carryLook, cleanLook, wobbles } from "./hand-look";
import { cleanHandwriting, glyphOf, oneChar, type Handwriting, type HandVersion } from "./handwriting";
import { handwritingFont, readHandwriting } from "./handwriting-file";
import { parseDocument } from "./document";
import { readFontNames } from "./fonts";
import { copyStyle, pasteStyle } from "./style";
import type { TextItem } from "./types";

const line = (...points: number[]): HandVersion => [{ pen: true, points }];
const hand: Handwriting = {
  name: "Test hand",
  thick: 58,
  chars: new Map([
    ["l", [line(0, -600, 0.5, 5, 0, 0.7), line(300, -640, 0.4, 420, 10, 0.6), line(-50, -580, 0.5, -40, 0, 0.5)]],
    ["'", [line(0, -650, 0.5, 0, -560, 0.5)]],
  ]),
};
const three = (c: string) => (c === "l" ? 3 : 1);
const words = (text: string, look: Parameters<typeof wobbles>[1]) => {
  const all = wobbles(text, look, three);
  let at = 0;
  return text.split(/\s+/).map((w) => all.slice(at, (at += Array.from(w).length)));
};

describe("a handwriting font", () => {
  it("is a real font file that gives her strokes back", () => {
    const bytes = handwritingFont(hand);
    expect([...bytes.slice(0, 4)]).toEqual([0, 1, 0, 0]);
    expect(readFontNames(bytes)?.family).toBe("Test hand");
    expect(readHandwriting(bytes)).toEqual(hand);
  });

  it("carries every version, so other apps can vary the letters", () => {
    const tables = (h: Handwriting) => {
      const dv = new DataView(handwritingFont(h).buffer), at: Record<string, number> = {};
      for (let i = 0; i < dv.getUint16(4); i++) at[String.fromCharCode(...[0, 1, 2, 3].map((k) => dv.getUint8(12 + i * 16 + k)))] = dv.getUint32(12 + i * 16 + 8);
      return { dv, at };
    };
    const { dv, at } = tables(hand);
    expect(at.GSUB).toBeGreaterThan(0);
    // .notdef, two spaces, ', l and the two curly quotes; then 2 more of each space and 2 more of l.
    expect(dv.getUint16(at.maxp + 4)).toBe(7 + 4 + 2);
  });

  it("ignores other fonts and damaged files", () => {
    const bytes = handwritingFont(hand);
    expect(readHandwriting(bytes.slice(0, 40))).toBeNull();
    expect(readHandwriting(new Uint8Array(200))).toBeNull();
    expect(cleanHandwriting({ chars: [["ab", [line(0, 0, 0)]], ["a", [[{ points: [0, NaN, 0] }]]], ["b", "x"]] })?.chars.size).toBe(0);
  });

  it("gives every version of a letter the same room, and curly quotes the straight ones", () => {
    const l = glyphOf(hand, "l")!;
    expect(l.versions).toHaveLength(3);
    for (const v of l.versions) {
      const xs = v.outlines.flatMap((o) => o.map((p) => p[0]));
      expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(l.advance / 2);
    }
    expect(glyphOf(hand, "’")).toEqual(glyphOf(hand, "'"));
    expect(glyphOf(hand, "z")).toBeNull();
  });

  it("takes one character at a time", () => {
    expect(oneChar(" ₱ ")).toBe("₱");
    expect(oneChar("n\u0303")).toBe("ñ");
    expect(oneChar("♥️")).toBe("♥");
    expect([oneChar("ab"), oneChar(" "), oneChar("👩‍🎨")]).toEqual([null, null, null]);
  });
});

describe("the random look", () => {
  it("never shows the same version of a letter twice in a row", () => {
    for (let seed = 0; seed < 50; seed++) {
      const picks = wobbles("llllllll", { seed, messy: 4 }, three).map((w) => w.pick);
      expect(new Set(picks).size).toBeGreaterThan(1);
      picks.forEach((p, i) => i && expect(p).not.toBe(picks[i - 1]));
    }
  });

  it("is the same each time, and gone when fully neat", () => {
    const look = { seed: 9, messy: 6 };
    expect(wobbles("all well", look, three)).toEqual(wobbles("all well", look, three));
    for (const w of wobbles("all well", { seed: 9, messy: 0 }, three)) {
      expect({ ...w, dx: w.dx + 0, dy: w.dy + 0, turn: w.turn + 0, slant: w.slant + 0 }).toEqual({ pick: 0, dx: 0, dy: 0, turn: 0, size: 1, slant: 0 });
    }
  });

  it("stays on the words she didn't touch", () => {
    const look = { seed: 5, messy: 4 };
    const before = words("one two three four", look);
    const fixed = words("one twoo three four", carryLook(look, "one two three four", "one twoo three four"));
    expect([fixed[0], fixed[2], fixed[3]]).toEqual([before[0], before[2], before[3]]);
    const longer = carryLook(look, "one two three four", "one and two three four");
    const added = words("one and two three four", longer);
    expect([added[0], added[2], added[3], added[4]]).toEqual(before);
    const back = words("one three four", carryLook(longer, "one and two three four", "one three four"));
    expect(back).toEqual([before[0], before[2], before[3]]);
  });
});

describe("saved text", () => {
  const file = `${"a".repeat(64)}.ttf`;
  const text = { id: "t", type: "text", x: 0, y: 0, w: 100, h: 40, text: "hello", color: "#000000", fontSize: 24, font: file, fontName: "Test hand" };
  const load = (version: number, more: object) => {
    return parseDocument(JSON.stringify({ format: "whitey", version, items: [{ ...text, ...more }], view: { x: 0, y: 0, zoom: 1 } })).doc;
  };

  it("keeps its look, and boards from before it load unchanged", () => {
    expect(load(24, { hand: { seed: 7, messy: 3, words: [1, 2] } }).items[0]).toMatchObject({ hand: { seed: 7, messy: 3, words: [1, 2] } });
    const old = load(23, {});
    expect(old.version).toBe(25);
    expect(old.items[0]).not.toHaveProperty("hand");
  });

  it("drops a damaged look", () => {
    expect(cleanLook({ seed: "x", messy: 2 })).toBeUndefined();
    expect(cleanLook({ seed: 1, messy: 99, words: [1, null] })).toEqual({ seed: 1, messy: 10 });
    expect(load(24, { font: undefined, hand: { seed: 7, messy: 3 } }).items[0]).not.toHaveProperty("hand");
  });

  it("copies with the style and goes when the font changes", () => {
    const from = load(24, { hand: { seed: 7, messy: 3, words: [1] } }).items[0] as TextItem;
    const plain = { ...from, id: "p", font: undefined, fontName: undefined, hand: undefined } as TextItem;
    expect(pasteStyle(plain, copyStyle([from]))).toMatchObject({ font: file, hand: { seed: 7, messy: 3 } });
    expect(pasteStyle(from, copyStyle([plain]))).not.toHaveProperty("hand");
  });
});
