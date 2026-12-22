import { describe, expect, it } from "vitest";
import { findMatches } from "./find";
import { editDistance, inkLines, inkStrokesForRecognizer, inkTextMatches, MAX_INK_STROKES, MAX_LINE_STROKES, strokesLink } from "./ink";
import type { NoteItem, StrokeItem } from "./types";

/** A letter-sized squiggle: `w` wide, `h` tall, top-left at (x, y). */
const letter = (id: string, x: number, y: number, w = 18, h = 30): StrokeItem => ({
  id,
  type: "stroke",
  color: "#000",
  width: 2,
  pressure: false,
  points: [x, y, 0.5, x + w / 2, y + h, 0.5, x + w, y + h / 3, 0.5],
});

/** A handwritten word: `n` letters side by side with small gaps. */
const word = (prefix: string, n: number, x: number, y: number) =>
  Array.from({ length: n }, (_, i) => letter(`${prefix}${i}`, x + i * 22, y));

const box = (minX: number, minY: number, maxX: number, maxY: number) => ({ minX, minY, maxX, maxY });

describe("grouping handwriting into lines", () => {
  it("links neighbouring letters, dots and accents, but not the next line or a far stroke", () => {
    expect(strokesLink(box(0, 0, 18, 30), box(22, 2, 40, 30))).toBe(true); // next letter
    expect(strokesLink(box(0, 10, 6, 40), box(1, 0, 4, 4))).toBe(true); // the dot of an i
    expect(strokesLink(box(0, 0, 18, 30), box(0, 60, 18, 90))).toBe(false); // the line below
    expect(strokesLink(box(0, 0, 18, 30), box(200, 0, 218, 30))).toBe(false); // far away
    expect(strokesLink(box(0, 0, 18, 30), box(20, -200, 400, 300))).toBe(false); // a big drawing next to a word
  });

  it("reads two words on a line as one line, and the line below as another, in reading order", () => {
    const items = [...word("b", 3, 0, 80), ...word("a", 4, 0, 0), ...word("c", 3, 4 * 22 + 14, 2)];
    const lines = inkLines(items);
    expect(lines).toHaveLength(2);
    expect(lines[0].ids).toEqual(["a0", "a1", "a2", "a3", "c0", "c1", "c2"]);
    expect(lines[1].ids).toEqual(["b0", "b1", "b2"]);
  });

  /** A plain pen line through the given points. */
  const pen = (id: string, ...points: number[]): StrokeItem => ({
    ...letter(id, 0, 0),
    points: points.flatMap((v, i) => (i % 2 ? [v, 0.5] : [v])),
  });
  /** A comic panel with a head and shading in it, its right edge at x = 0. */
  const panel = [
    pen("p-top", -200, -20, 0, -24), pen("p-left", -200, -20, -198, 180), pen("p-right", -2, -24, 0, 180), pen("p-bottom", -198, 180, 0, 178),
    pen("p-head", -180, 50, -130, -10, -80, 50, -130, 110, -180, 50), pen("p-face", -130, -10, -125, 110), pen("p-arm", -90, 110, -40, 140, -30, 175),
    ...Array.from({ length: 12 }, (_, i) => pen(`p-shade${i}`, -90 + i * 3, 60 + i * 2, -75 + i * 3, 30 + i * 2)),
  ];
  const sloped = (s: StrokeItem[], rise: number) => s.map((k) => ({ ...k, points: k.points.map((v, i) => (i % 3 === 1 ? v + rise * k.points[i - 1] : v)) }));

  it("takes notes written close beside a drawing apart from it, sloping rows included", () => {
    const rows = ["a", "b", "c"].map((id, i) => sloped(word(id, 9, 14, i * 44), -0.2));
    const written = rows.map((r) => r.map((s) => s.id));
    const lines = inkLines([...panel, ...rows.flat()]);
    expect(lines.filter((l) => !l.drawing && l.ids.some((id) => !id.startsWith("p-"))).map((l) => l.ids)).toEqual(written);
    // Nothing is lost: the rest of the sketch is there too, marked as a drawing.
    expect(lines.flatMap((l) => l.ids).sort()).toEqual([...panel, ...rows.flat()].map((s) => s.id).sort());
    expect(lines.filter((l) => l.drawing)).toHaveLength(1);
    // The rows are the same wherever the board is and whatever the zoom was.
    const small = [...panel, ...rows.flat()].map((s) => ({ ...s, width: 0.7, points: s.points.map((v, i) => (i % 3 === 2 ? v : v / 3 + 5000)) }));
    expect(inkLines(small).filter((l) => l.ids[0].startsWith("a")).map((l) => l.ids)).toEqual([written[0]]);
  });

  it("does not take a written line apart for a tall question mark or a steep slope", () => {
    const line = [...word("q", 14, 0, 0), pen("mark", 316, -60, 345, -50, 330, 20), pen("dot", 332, 44, 333, 44)];
    expect(inkLines(line).map((l) => l.ids)).toEqual([line.map((s) => s.id)]);
    const steep = sloped(word("s", 10, 0, 0), -0.5);
    expect(inkLines(steep).map((l) => l.ids)).toEqual([steep.map((s) => s.id)]);
  });

  it("keeps a line's key when it moves, so it isn't read again", () => {
    const a = word("w", 3, 0, 0);
    const moved = a.map((s) => ({ ...s, points: s.points.map((v, i) => (i % 3 === 0 ? v + 500 : v)) }));
    expect(inkLines(moved)[0].key).toBe(inkLines(a)[0].key);
    expect(inkLines(a.slice(0, 2))[0].key).not.toBe(inkLines(a)[0].key);
  });

  it("skips scribbles too big to be a line and boards too big to read", () => {
    const scribble = Array.from({ length: MAX_LINE_STROKES + 1 }, (_, i) => letter(`s${i}`, i * 2, 0));
    expect(inkLines(scribble)).toEqual([]);
    const huge = Array.from({ length: MAX_INK_STROKES + 1 }, (_, i) => letter(`h${i}`, (i % 100) * 400, Math.floor(i / 100) * 400));
    expect(inkLines(huge)).toEqual([]);
    const note: NoteItem = { id: "n", type: "note", x: 0, y: 0, w: 100, h: 100, text: "hi", color: "#fff1a6", fontSize: 18 };
    expect(inkLines([note])).toEqual([]);
  });

  it("scales strokes to a normal writing size at the origin, whatever the zoom she wrote at", () => {
    const tiny = word("t", 2, 1000, 1000).map((s) => ({ ...s, points: s.points.map((v, i) => (i % 3 === 2 ? v : 1000 + (v - 1000) / 10)) }));
    const out = inkStrokesForRecognizer(tiny);
    expect(out).toHaveLength(2);
    const ys = out.flatMap((s) => s.filter((_, i) => i % 2 === 1));
    const xs = out.flatMap((s) => s.filter((_, i) => i % 2 === 0));
    expect(Math.min(...xs)).toBeCloseTo(10, 0);
    expect(Math.min(...ys)).toBeCloseTo(10, 0);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(60, 0);
    // A dot still gets two points.
    const dot: StrokeItem = { ...letter("d", 0, 0), points: [5, 5, 0.5] };
    expect(inkStrokesForRecognizer([dot])[0]).toHaveLength(4);
  });
});

describe("matching recognizer guesses", () => {
  it("measures edit distance and gives up early", () => {
    expect(editDistance("kwento", "kwento")).toBe(0);
    expect(editDistance("kwento", "kuento")).toBe(1);
    expect(editDistance("flower", "flawer")).toBe(1);
    expect(editDistance("abc", "abcdefgh", 2)).toBe(3);
  });

  it("forgives a letter or two in longer words, and finds the start of a word", () => {
    expect(inkTextMatches("moon flower tea", "flower")).toBe(true);
    expect(inkTextMatches("moon flawer tea", "flower")).toBe(true); // one slip
    expect(inkTextMatches("moon flower tea", "flowr")).toBe(true); // she typed it short
    expect(inkTextMatches("ang kwento ni hana", "kwent")).toBe(true); // start of a word
    expect(inkTextMatches("ang kuento ni hana", "kwento")).toBe(true);
    expect(inkTextMatches("the festival night", "festivl nigh")).toBe(true); // two words
    expect(inkTextMatches("chapter four", "chaptr")).toBe(true);
    expect(inkTextMatches("paper lantern", "lantrn")).toBe(true); // a missing letter mid-word
    expect(inkTextMatches("moon flower", "sunflower")).toBe(false);
    expect(inkTextMatches("moon flower", "tree")).toBe(false);
  });

  it("only takes exact hits for very short words, so 'cat' doesn't find 'car'", () => {
    expect(inkTextMatches("my car", "cat")).toBe(false);
    expect(inkTextMatches("my cat", "cat")).toBe(true);
    expect(inkTextMatches("anything", "")).toBe(false);
  });

  it("finds handwritten lines with notes, in reading order, by any of the guesses", () => {
    const strokes = word("h", 3, 0, 300);
    const note: NoteItem = { id: "n1", type: "note", x: 0, y: 0, w: 200, h: 100, text: "moon flower recipe", color: "#fff1a6", fontSize: 18 };
    const ink = [
      { ids: strokes.map((s) => s.id), texts: ["moan flower", "moon flower"] },
      { ids: ["gone"], texts: ["moon flower"] }, // erased since it was read
    ];
    const hits = findMatches([note, ...strokes], "MOON flower", ink);
    expect(hits.map((h) => h.id)).toEqual(["n1", "ink:h0"]);
    expect(hits[1]).toMatchObject({ kind: "ink", ids: ["h0", "h1", "h2"], snippet: "moan flower" });
    expect(hits[1].bbox.minY).toBeCloseTo(300, -1);
    expect(findMatches([note, ...strokes], "recipe", ink).map((h) => h.id)).toEqual(["n1"]);
  });
});
