import { describe, expect, it } from "vitest";
import { noteTint } from "./palettes";
import { copyStyle, hasStyle, pasteStyle } from "./style";
import type { ImageItem, Item, Letter, NoteItem, ShapeItem, StrokeItem, TableItem, TextItem } from "./types";

const pen = (o: Partial<StrokeItem> = {}): StrokeItem => ({ id: "p", type: "stroke", color: "#111111", width: 3, pressure: true, points: [0, 0, 0.5, 9, 9, 0.5], ...o });
const box = (o: Partial<ShapeItem> = {}): ShapeItem => ({ id: "b", type: "shape", kind: "rect", x1: 0, y1: 0, x2: 50, y2: 50, color: "#222222", width: 2, fill: false, ...o });
const text = (o: Partial<TextItem> = {}): TextItem => ({ id: "t", type: "text", x: 0, y: 0, w: 100, h: 20, text: "Hi", color: "#333333", fontSize: 20, ...o });
const note = (o: Partial<NoteItem> = {}): NoteItem => ({ id: "n", type: "note", x: 0, y: 0, w: 90, h: 80, text: "Note", color: "#ffeaa8", fontSize: 18, ...o });
const table = (o: Partial<TableItem> = {}): TableItem => ({ id: "tb", type: "table", x: 0, y: 0, w: 100, h: 40, cols: [100], rows: [40], cells: [[{ text: "a", fill: "#ffffff" }]], color: "#444444", width: 1, fontSize: 20, ...o });
const picture: ImageItem = { id: "i", type: "image", x: 0, y: 0, w: 9, h: 9, src: "x.png" };
const paste = <T extends Item>(to: T, ...from: Item[]) => pasteStyle(to, copyStyle(from)) as T;

describe("copy and paste style", () => {
  it("gives a shape everything but its place, kind, label and link", () => {
    const from = box({ id: "a", kind: "ellipse", color: "#d9435a", width: 6, fill: true, dash: true, opacity: 0.5, sketch: 7, label: "From", link: "https://a.example" });
    const to = box({ label: "Mine", rot: 1 });
    const out = paste(to, from);
    expect(out).toEqual({ ...to, color: "#d9435a", width: 6, fill: true, dash: true, opacity: 0.5, sketch: out.sketch });
    expect(out.sketch).toBeGreaterThan(0);
    expect(to).toEqual(box({ label: "Mine", rot: 1 }));
  });

  it("takes off what the copied style does not have", () => {
    const out = paste(box({ dash: true, opacity: 0.4, sketch: 5, fill: true }), box({ id: "a", color: "#d9435a" }));
    expect(out).toEqual(box({ color: "#d9435a" }));
    expect(Object.keys(out)).not.toContain("dash");
  });

  it("returns the same object when nothing changes, keeping its wobble", () => {
    const to = box({ sketch: 5 });
    expect(paste(to, box({ id: "a", sketch: 9 }))).toBe(to);
    const t = text();
    expect(paste(t, text({ id: "a", text: "Other", x: 90 }))).toBe(t);
  });

  it("carries a brush between pen lines, and never its width or a dash onto the wrong thing", () => {
    const brushed = pen({ id: "a", brush: "watercolor", width: 40, color: "#2e7bd6", opacity: 0.8 });
    expect(paste(pen({ dash: true }), brushed)).toEqual(pen({ brush: "watercolor", width: 40, color: "#2e7bd6", opacity: 0.8 }));
    expect(paste(box({ dash: true }), brushed)).toEqual(box({ color: "#2e7bd6", opacity: 0.8, dash: true }));
    expect(paste(brushed, box({ dash: true }))).toEqual({ ...pen({ id: "a", width: 2, color: "#222222", dash: true }) });
  });

  it("keeps the highlighter's width to itself", () => {
    const marker = pen({ id: "a", highlight: true, width: 24, color: "#ffee00" });
    expect(paste(pen(), marker)).toEqual(pen({ color: "#ffee00" }));
    expect(paste(marker, pen())).toEqual({ ...marker, color: "#111111" });
    expect(paste(pen({ highlight: true }), marker)).toEqual(pen({ highlight: true, width: 24, color: "#ffee00" }));
  });

  it("copies every text style, back to plain too", () => {
    const styled = text({ id: "a", bold: true, italic: true, align: "center", font: "lora", fontSize: 40, color: "#7b5bd5" });
    expect(paste(text(), styled)).toEqual(text({ bold: true, italic: true, align: "center", font: "lora", fontSize: 40, color: "#7b5bd5", w: 200, h: 40 }));
    expect(paste(text({ bold: true, align: "right", font: "lora" }), text({ id: "a" }))).toEqual(text());
  });

  it("copies a balloon's look but not its tail or kind", () => {
    const letter = (o: Partial<Letter>): Letter => ({ kind: "speech", tx: 1, ty: 2, paper: "#ffffff", edge: "#000000", padding: 8, border: 2, opacity: 1, shadow: "", offset: 0, curve: 0, stretch: 1, gradient: false, rays: "none", ...o });
    const to = text({ letter: letter({ join: "other", cue: "c1" }) });
    const out = paste(to, text({ id: "a", letter: letter({ kind: "shout", tx: 50, paper: "#ffdddd", border: 5 }) }));
    expect(out.letter).toEqual({ ...to.letter, paper: "#ffdddd", border: 5 });
    expect(paste(to, text({ id: "a", bold: true })).letter).toBe(to.letter);
  });

  it("shares only a color between different kinds, soft on notes", () => {
    expect(paste(note(), box({ color: "#2e7bd6" }))).toEqual(note({ color: noteTint("#2e7bd6") }));
    expect(paste(text(), box({ color: "#2e7bd6", width: 9 }))).toEqual(text({ color: "#2e7bd6" }));
    const b = box();
    expect(paste(b, note())).toBe(b);
    expect(paste(note(), note({ id: "a", color: "#ffdddd", fontSize: 40 }))).toEqual(note({ color: "#ffdddd" }));
  });

  it("changes a table's lines and never its cells", () => {
    const to = table({ fontSize: 40 });
    const out = paste(to, table({ id: "a", color: "#d9435a", width: 2, sketch: 4, cells: [[{ text: "z" }]] }));
    expect(out).toEqual({ ...to, color: "#d9435a", width: 4, sketch: out.sketch });
    expect(out.cells).toBe(to.cells);
  });

  it("copies arrowheads and route between connectors, keeping their ends and label", () => {
    const wire = (o: object) => box({ kind: "arrow", connector: { route: "straight", heads: "end", from: "x", label: "Yes", ...o } });
    expect(paste(wire({}), { ...wire({ route: "curved", heads: "both", from: "y", label: "No" }), id: "a" }).connector)
      .toEqual({ route: "curved", heads: "both", from: "x", label: "Yes" });
  });

  it("leaves pictures and frames alone, and has nothing to copy from them", () => {
    const frame = box({ id: "f", frame: "Scene" });
    expect(copyStyle([picture, frame])).toEqual([]);
    expect(hasStyle(frame)).toBe(false);
    expect(paste(picture as Item, box())).toBe(picture);
    expect(paste(frame, box({ color: "#d9435a" }))).toBe(frame);
  });

  it("matches kinds when several things were copied", () => {
    const from = [box({ id: "a", color: "#d9435a" }), text({ id: "c", color: "#2e7bd6", bold: true })];
    expect(paste(box(), ...from).color).toBe("#d9435a");
    expect(paste(text(), ...from)).toEqual(text({ color: "#2e7bd6", bold: true }));
    // No pen line was copied, so it follows the topmost.
    expect(paste(pen(), ...from).color).toBe("#2e7bd6");
  });
});
