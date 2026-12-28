import { describe, expect, it } from "vitest";
import { sanitizeItem } from "./document";
import { insertWords, partsOf } from "./marks";
import { shiftItems } from "./shift";
import { copyStyle, pasteStyle } from "./style";
import { styleTextItem, textStyleOf } from "./text";
import type { TextItem } from "./types";

const text = (o: Partial<TextItem> = {}): TextItem => ({ id: "t", type: "text", x: 0, y: 0, w: 200, h: 26, text: "The last train", color: "#26262e", fontSize: 20, ...o });
const red = { from: 4, to: 8, bold: true, color: "#d9435a" };
const gold = { from: 9, to: 14, back: "#ffe45c" };

describe("styles on part of a text box", () => {
  it("adds words in the style of the letter before them, and moves the styles after them", () => {
    const out = insertWords(text({ marks: [red, gold] }), 8, " (Dec 29)");
    expect(out.text).toBe("The last (Dec 29) train");
    expect(out.marks).toEqual([{ ...red, to: 17 }, { ...gold, from: 18, to: 23 }]);
  });

  it("splits a line at the styles, also when they start or end outside it", () => {
    const parts = partsOf(text({ marks: [red, gold] }), 6, 12);
    expect(parts.map((p) => [p.from, p.to, p.bold, p.color, p.back])).toEqual([
      [6, 8, true, "#d9435a", undefined], [8, 9, false, "#26262e", undefined], [9, 12, false, "#26262e", "#ffe45c"],
    ]);
  });

  it("gives way to a style for the whole box, which leaves the other styles alone", () => {
    const t = text({ marks: [red, gold] });
    expect(styleTextItem(t, { color: "#2e7bd6" })).toMatchObject({ color: "#2e7bd6", marks: [{ from: 4, to: 8, bold: true }, gold] });
    const bold = styleTextItem(t, { bold: true });
    expect(bold).toMatchObject({ bold: true, marks: [{ from: 4, to: 8, color: "#d9435a" }, gold] });
    const plain = styleTextItem(styleTextItem(bold, { bold: false, color: "#26262e" }), { back: null });
    expect(plain).toEqual(text());
    expect(styleTextItem(t, { italic: false })).toBe(t);
    expect(styleTextItem(t, { fontSize: 40 })).toMatchObject({ w: 400, marks: [red, gold] });
  });

  it("keeps regular words in a bold box", () => {
    const t = text({ bold: true, marks: [{ from: 0, to: 3, bold: false }] });
    expect(partsOf(t).map((p) => p.bold)).toEqual([false, true]);
    expect(textStyleOf([t]).bold).toBe(false);
    expect(textStyleOf([text({ marks: [red] })]).color).toBeNull();
  });

  it("copies the box's style and a highlight behind every word, not the parts", () => {
    const paste = (from: TextItem) => pasteStyle(text({ id: "to", marks: [red] }), copyStyle([from]));
    expect(paste(text({ color: "#3b9a5e", marks: [gold] }))).toEqual(text({ id: "to", color: "#3b9a5e" }));
    expect(paste(text({ marks: [{ from: 0, to: 14, back: "#aee0ff" }] }))).toEqual(text({ id: "to", marks: [{ from: 0, to: 14, back: "#aee0ff" }] }));
  });

  it("shifts the colors of the parts too", () => {
    const [t] = shiftItems([text({ marks: [red, gold] })], new Set(["t"]), { hue: 0, soft: -1, light: 0 }) as TextItem[];
    for (const c of [t.marks![0].color!, t.marks![1].back!]) expect(new Set(c.slice(1).match(/../g))).toHaveProperty("size", 1);
    expect(t.marks![0]).toMatchObject({ from: 4, to: 8, bold: true });
  });

  it("leaves damaged parts of a file out", () => {
    const load = (marks: unknown, o = {}) => (sanitizeItem({ ...text(), marks, ...o }) as TextItem).marks;
    expect(load([red, { from: 6, to: 9, bold: true }, { from: 9, to: 99, bold: true }, { from: 9, to: 10 }, { ...gold, color: "red", font: "x" }])).toEqual([red, gold]);
    expect(load("bold")).toBeUndefined();
    expect(load([{ from: 0.5, to: 3, bold: true }, null])).toBeUndefined();
    expect(load([red], { letter: { kind: "speech", tx: 0, ty: 1 } })).toBeUndefined();
  });
});
