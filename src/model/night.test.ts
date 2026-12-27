import { describe, expect, it } from "vitest";
import { createDocument, migrate, parseDocument, serializeDocument } from "./document";
import { CHALK, inkFor, inkPoint, isLost, NIGHT, PAPER_VALUES, penColor, readableOn, under, VISIBLE, visibleOn } from "./night";
import { contrast } from "./color";
import { DEFAULT_INK, STARTER_THEMES, WHITEY_COLORS } from "./palettes";
import { buildTemplate, TEMPLATES } from "./templates";
import { DOC_VERSION, type ImageItem, type Item, type NoteItem, type ShapeItem, type StrokeItem, type TextItem } from "./types";

const ink: StrokeItem = { id: "s", type: "stroke", color: DEFAULT_INK, width: 4, pressure: false, points: [200, 0, 0.5, 220, 0, 0.5, 240, 0, 0.5] };
const text: TextItem = { id: "t", type: "text", x: 200, y: 50, w: 60, h: 20, text: "hello you", color: DEFAULT_INK, fontSize: 16 };
const note: NoteItem = { id: "n", type: "note", x: 0, y: 0, w: 100, h: 100, text: "", color: "#fff1a6", fontSize: 16 };
const box: ShapeItem = { id: "b", type: "shape", kind: "rect", x1: 0, y1: 200, x2: 100, y2: 300, color: DEFAULT_INK, width: 2, fill: false };
const picture: ImageItem = { id: "p", type: "image", x: 300, y: 0, w: 100, h: 100, src: "a.png" };
const at = (it: StrokeItem, dx: number, dy: number): StrokeItem => ({ ...it, id: `s${dx}`, points: it.points.map((v, i) => v + [dx, dy, 0][i % 3]) });
const color = (items: readonly Item[], id: string) => (items.find((it) => it.id === id) as { color: string }).color;

describe("colors on Night paper", () => {
  it("shows every palette color, and leaves the ones that can be seen alone", () => {
    for (const c of [...WHITEY_COLORS.map((w) => w.value), ...STARTER_THEMES.flatMap((t) => t.colors)]) {
      expect(contrast(penColor(c, NIGHT), NIGHT), c).toBeGreaterThanOrEqual(VISIBLE);
      if (contrast(c, NIGHT) >= VISIBLE) expect(penColor(c, NIGHT)).toBe(c);
    }
    expect(penColor(DEFAULT_INK, NIGHT)).toBe(CHALK);
  });

  it("draws a color she added with its exact code, also when it is hard to see", () => {
    for (const c of ["#2e0002", "#123456", "#0000ff", "#000000", "#3ad0e6"]) expect(penColor(c, NIGHT)).toBe(c);
  });

  it("draws with the picked color on every light paper", () => {
    for (const paper of Object.values(PAPER_VALUES).filter((p) => p !== NIGHT)) {
      for (const { value } of WHITEY_COLORS) expect(penColor(value, paper)).toBe(value);
      expect(penColor(CHALK, paper)).toBe(DEFAULT_INK);
    }
  });

  it("keeps the shade when it lightens a dark color", () => {
    const red = readableOn("#5a1010", NIGHT);
    expect(contrast(red, NIGHT)).toBeGreaterThanOrEqual(4.5);
    expect(parseInt(red.slice(1, 3), 16)).toBeGreaterThan(parseInt(red.slice(3, 5), 16) * 1.5);
  });
});

describe("making dark ink light", () => {
  it("changes ink, words and lines on the board, and nothing else", () => {
    const berry = { ...at(ink, 0, 80), id: "berry", color: "#d9435a" };
    const items: Item[] = [note, picture, ink, text, box, berry];
    const out = inkFor(items, NIGHT);
    for (const id of ["s", "t", "b"]) expect(color(out, id)).toBe(CHALK);
    for (const i of [0, 1, 5]) expect(out[i]).toBe(items[i]);
    expect(items[2]).toBe(ink);
    expect(ink.color).toBe(DEFAULT_INK);
  });

  it("goes back to the same ink on light paper", () => {
    const items: Item[] = [ink, text, box];
    expect(inkFor(inkFor(items, NIGHT), PAPER_VALUES.cream)).toEqual(items);
    // Pale colors on light paper were her choice.
    const honey: Item[] = [{ ...ink, color: "#ffcc00" }];
    expect(inkFor(honey, PAPER_VALUES.cream)).toBe(honey);
  });

  it("leaves ink on notes, pictures and painted shapes, but not ink under them", () => {
    const paint: ShapeItem = { ...box, id: "paint", paint: "#ffffff" };
    const over = [at(ink, -180, 50), at(ink, 120, 50), at(ink, -170, 250)];
    const items: Item[] = [note, picture, paint, ...over];
    expect(inkFor(items, NIGHT)).toBe(items);
    expect(color(inkFor([over[0], note], NIGHT), over[0].id)).toBe(CHALK);
  });

  it("changes only the dark parts of a text, and not words with a highlight", () => {
    const marks = [{ from: 0, to: 2, color: "#d9435a" }, { from: 2, to: 4, color: "#101010" }, { from: 4, to: 6, color: "#101010", back: "#fff1a6" }];
    const [out] = inkFor([{ ...text, marks }], NIGHT) as TextItem[];
    expect(out.color).toBe(CHALK);
    expect(out.marks).toEqual([marks[0], { ...marks[1], color: CHALK }, marks[2]]);
  });

  it("leaves nothing lost on any template", () => {
    for (const t of TEMPLATES) {
      const items = inkFor(buildTemplate(t.id).items, NIGHT);
      items.forEach((it, i) => {
        if ((it.type === "stroke" || (it.type === "text" && !it.letter) || (it.type === "shape" && !it.paint)) && under(items, inkPoint(it), i) === null)
          expect(isLost(it.color, NIGHT), `${t.id} ${it.id}`).toBe(false);
      });
    }
  });
});

it("knows what ink is drawn on", () => {
  const items: Item[] = [note, picture, { ...note, id: "gone", x: 500, hidden: true }];
  expect(under(items, { x: 50, y: 50 })).toBe(note.color);
  expect(under(items, { x: 350, y: 50 })).toBe(picture);
  expect(under(items, { x: 550, y: 50 })).toBeNull();
  expect(under(items, { x: 50, y: 50 }, 0)).toBeNull();
});

describe("format 29", () => {
  it("opens format 28 boards unchanged", () => {
    const old = { ...createDocument(), version: 28, items: [ink], look: { pattern: "grid", paper: "mint" } };
    const res = parseDocument(JSON.stringify(old));
    expect(res.migratedFrom).toBe(28);
    expect(res.doc).toMatchObject({ version: DOC_VERSION, items: [ink], look: old.look });
    expect(migrate({ version: 28 }).version).toBe(DOC_VERSION);
  });

  it("keeps Night paper through a save", () => {
    const doc = { ...createDocument(), look: { pattern: "dots" as const, paper: "night" as const } };
    expect(parseDocument(serializeDocument(doc)).doc.look).toEqual(doc.look);
  });
});

describe("words on a painted shape or in a balloon", () => {
  it("leave Chalk behind, and keep what can be read", () => {
    expect(visibleOn(CHALK, "#ffffff")).toBe("#26262e");
    expect(visibleOn(CHALK, "#d9a514")).toBe("#26262e");
    expect(visibleOn(CHALK, "#26262e")).toBe(CHALK);
    expect(visibleOn("#d9435a", "#ffffff")).toBe("#d9435a");
  });
});
