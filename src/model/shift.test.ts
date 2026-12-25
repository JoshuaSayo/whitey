import { describe, expect, it } from "vitest";
import { lettering } from "./lettering";
import { hexToHsl } from "./palettes";
import { shiftItems } from "./shift";
import type { Item, ShapeItem, TableItem, TextItem } from "./types";

const shape: ShapeItem = { id: "s", type: "shape", kind: "rect", x1: 0, y1: 0, x2: 9, y2: 9, color: "#cc3333", width: 2, fill: false, paint: "#3366cc" };
const balloon: TextItem = { id: "b", type: "text", x: 0, y: 0, w: 9, h: 9, text: "Hi", color: "#884422", fontSize: 9, letter: lettering("heart") };
const table = { id: "t", type: "table", x: 0, y: 0, w: 9, h: 9, cols: [9], rows: [9], cells: [[{ text: "1", fill: "#ffeeaa" }]], color: "#334455", width: 1, fontSize: 9 } as TableItem;
const picture: Item = { id: "p", type: "image", x: 0, y: 0, w: 9, h: 9, src: "x.png" };
const all = new Set(["s", "b", "t", "p"]);

describe("shift colors", () => {
  it("turns every color of what is selected by the same amount", () => {
    const items = [shape, balloon, table, picture, { ...shape, id: "other" }];
    const next = shiftItems(items, all, { hue: 120, soft: 0, light: 0 });
    expect(next[0]).toMatchObject({ color: "#33cc33", paint: "#cc3366" });
    const b = next[1] as TextItem;
    expect(hexToHsl(b.letter!.paper).h - hexToHsl(balloon.letter!.paper).h + 360).toBeCloseTo(120, -1);
    expect(b.letter!.edge).not.toBe(balloon.letter!.edge);
    expect((next[2] as TableItem).cells[0][0]).toMatchObject({ text: "1" });
    expect((next[2] as TableItem).cells[0][0].fill).not.toBe("#ffeeaa");
    expect(next[3]).toBe(picture);
    expect(next[4]).toBe(items[4]);
    expect(shape.color).toBe("#cc3333");
  });
  it("goes from black to white and gray to vivid", () => {
    const color = (soft: number, light: number) => (shiftItems([shape], all, { hue: 0, soft, light })[0] as ShapeItem).color;
    expect(color(0, 1)).toBe("#ffffff");
    expect(color(0, -1)).toBe("#000000");
    expect(color(-1, 0)).toBe("#808080");
  });
  it("gives the same list back when the sliders are in the middle", () => {
    const items = [shape];
    expect(shiftItems(items, all, { hue: 0, soft: 0, light: 0 })).toBe(items);
  });
});
