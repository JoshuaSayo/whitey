import { describe, expect, it } from "vitest";
import { FONT_SIZES, nextAlign, nextFontSize, styleText, styleTextItem, textStyleOf } from "./text";
import type { Item, StrokeItem, TextItem } from "./types";

const text = (id: string, extra: Partial<TextItem> = {}): TextItem => ({
  id,
  type: "text",
  x: 0,
  y: 0,
  w: 100,
  h: 30,
  text: "Hello",
  color: "#26262e",
  fontSize: 24,
  ...extra,
});
const stroke: StrokeItem = { id: "s", type: "stroke", color: "#222", width: 2, pressure: false, points: [0, 0, 0.5, 9, 9, 0.5] };

describe("text styles", () => {
  it("steps font sizes through the list and stays inside it", () => {
    expect(nextFontSize(24, 1)).toBe(28);
    expect(nextFontSize(24, -1)).toBe(20);
    // a pasted size between list entries goes to the neighbouring entry
    expect(nextFontSize(22.7, 1)).toBe(24);
    expect(nextFontSize(22.7, -1)).toBe(20);
    expect(nextFontSize(FONT_SIZES[0], -1)).toBe(FONT_SIZES[0]);
    expect(nextFontSize(999, 1)).toBe(FONT_SIZES[FONT_SIZES.length - 1]);
  });

  it("a bigger font grows the box so the lines break in the same places", () => {
    const t = styleTextItem(text("a"), { fontSize: 48 });
    expect(t.fontSize).toBe(48);
    expect(t.w).toBe(200);
    expect(t.h).toBe(60);
  });

  it("leaves styles out of the item when they are off", () => {
    const on = styleTextItem(text("a"), { bold: true, italic: true, align: "center" });
    expect(on).toMatchObject({ bold: true, italic: true, align: "center" });
    const off = styleTextItem(on, { bold: false, italic: false, align: "left" });
    for (const k of ["bold", "italic", "align"]) expect(off).not.toHaveProperty(k);
  });

  it("returns the same object or array when nothing changes, and never mutates", () => {
    const t = text("a", { bold: true });
    expect(styleTextItem(t, { bold: true, align: "left", fontSize: 24 })).toBe(t);
    const items: Item[] = [stroke, t];
    expect(styleText(items, new Set(["a"]), { bold: true })).toBe(items);
    const copy = JSON.parse(JSON.stringify(items));
    const out = styleText(items, new Set(["a", "s"]), { color: "#d9435a", italic: true });
    expect(out).not.toBe(items);
    expect(out[0]).toBe(stroke); // only text layers change
    expect(out[1]).toMatchObject({ color: "#d9435a", italic: true, bold: true });
    expect(items).toEqual(copy);
  });

  it("only styles the selected text layers", () => {
    const items: Item[] = [text("a"), text("b")];
    const out = styleText(items, new Set(["b"]), { fontSize: 12 });
    expect(out[0]).toBe(items[0]);
    expect((out[1] as TextItem).fontSize).toBe(12);
  });

  it("can step each layer from its own size", () => {
    const items: Item[] = [text("a", { fontSize: 20 }), text("b", { fontSize: 48 })];
    const out = styleText(items, new Set(["a", "b"]), (t) => ({ fontSize: nextFontSize(t.fontSize, 1) })) as TextItem[];
    expect(out.map((t) => t.fontSize)).toEqual([24, 56]);
  });

  it("sums up a selection for the controls", () => {
    expect(textStyleOf([text("a", { bold: true, align: "right" }), text("b", { bold: true, align: "right" })])).toEqual({
      fontSize: 24,
      bold: true,
      italic: false,
      align: "right",
      color: "#26262e",
      font: "classic",
    });
    const mixed = textStyleOf([text("a", { bold: true, fontSize: 20 }), text("b", { color: "#fff" })]);
    expect(mixed.fontSize).toBeNull();
    expect(mixed.bold).toBe(false);
    expect(mixed.color).toBeNull();
    expect(textStyleOf([text("a", { fontSize: 23.6 })]).fontSize).toBe(24);
  });

  it("cycles alignment left, center, right", () => {
    expect(nextAlign("left")).toBe("center");
    expect(nextAlign("center")).toBe("right");
    expect(nextAlign("right")).toBe("left");
  });
});
