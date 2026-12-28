import { describe, expect, it } from "vitest";
import { nextInPattern } from "./continue-pattern";
import { Editor } from "../editor/editor";
import type { Item, NoteItem, ShapeItem, TextItem } from "./types";

const note = (i: number, text: string, extra: Partial<NoteItem> = {}): NoteItem => ({ id: "n" + i, type: "note", x: i * 120, y: 0, w: 100, h: 80, text, color: "#fff1a6", fontSize: 18, ...extra });
const box = (i: number, extra: Partial<ShapeItem> = {}): ShapeItem => ({ id: "b" + i, type: "shape", kind: "rect", x1: i * 50, y1: i * 20, x2: i * 50 + 30, y2: i * 20 + 30, color: "#26262e", width: 2, fill: false, ...extra });
const next = (items: Item[]) => nextInPattern(items, new Set(items.map((i) => i.id)));

describe("Continue a pattern", () => {
  it("keeps the step and counts on, whatever the order they were made in", () => {
    expect(next([note(2, "Chapter 3"), note(0, "Chapter 1"), note(1, "Chapter 2")])).toMatchObject([{ x: 360, y: 0, text: "Chapter 4" }]);
    expect(next([note(0, "08"), note(1, "09"), note(2, "10")])).toMatchObject([{ text: "11" }]);
    expect(next([note(0, "001"), note(1, "002"), note(2, "003")])).toMatchObject([{ text: "004" }]);
    expect(next([box(0), box(1), box(2)])).toMatchObject([{ x1: 150, y1: 60 }]);
  });

  it("repeats alternating looks while the numbers go on", () => {
    const color = "#cfe5fb";
    expect(next([note(0, "1"), note(1, "2", { color }), note(2, "3")])).toMatchObject([{ text: "4", color }]);
    expect(next([box(0), box(1, { kind: "ellipse" }), box(2), box(3, { kind: "ellipse" })])).toMatchObject([{ kind: "rect", x1: 200 }]);
    expect(next([note(0, "A"), note(1, "B"), note(2, "A")])).toMatchObject([{ text: "B" }]);
  });

  it("starts a row of different drawings again, and moves groups as one piece", () => {
    const pair = (i: number): Item[] => [box(i, { id: "a" + i, groupId: "g" + i }), box(i, { id: "c" + i, groupId: "g" + i, kind: "ellipse", label: `No. ${i + 1}` })];
    const made = next([...pair(0), ...pair(1), ...pair(2)])!;
    expect(made).toMatchObject([{ x1: 150 }, { x1: 150, label: "No. 4" }]);
    expect(made[0].groupId).toBe(made[1].groupId);
    expect(made[0].groupId).not.toBe("g0");
    const pen = (i: number, n: number): Item => ({ id: "s" + i, type: "stroke", color: "#26262e", width: 2, pressure: false, points: Array.from({ length: n }, (_, k) => [i * 100 + (k * 40) / (n - 1), (k % 2) * 30, 0.5]).flat() });
    expect(next([pen(0, 5), pen(1, 9), pen(2, 7)])![0]).toMatchObject({ points: { length: 15 } });
  });

  it("keeps styled words in place when a number gets longer", () => {
    const text = (i: number): TextItem => ({ id: "t" + i, type: "text", x: i * 100, y: 0, w: 60, h: 20, text: `Day ${i + 7} rest`, color: "#26262e", fontSize: 16, marks: [{ from: 6, to: 10, bold: true }] });
    expect(next([text(0), text(1), text(2)])).toMatchObject([{ text: "Day 10 rest", marks: [{ from: 7, to: 11, bold: true }] }]);
  });

  it("offers nothing without a pattern", () => {
    expect(next([note(0, "1"), note(1, "2")])).toBeNull();
    expect(next([note(0, "Milk"), note(1, "Bread"), note(2, "Eggs")])).toBeNull();
    expect(next([note(0, "1"), note(1, "2"), note(2, "4")])).toBeNull();
    expect(next([note(0, ""), note(1, ""), note(4, "")])).toBeNull();
    expect(next([note(0, ""), note(1, "", { x: 0 }), note(2, "", { x: 0 })])).toBeNull();
    expect(next([note(0, "Jan 29"), note(1, "Jan 30"), note(2, "Jan 31")])).toBeNull();
    expect(next([box(0, { panel: { radius: 0 } }), box(1, { panel: { radius: 0 } }), box(2, { panel: { radius: 0 } })])).toBeNull();
  });

  it("Duplicate repeats the move of the last copy", () => {
    const ed = new Editor();
    ed.commit([box(0)], "Add", ["b0"]);
    ed.duplicateSelection();
    expect(ed.items[1]).toMatchObject({ x1: 24, y1: 24 });
    ed.commit(ed.items.map((it, i) => (i === 1 ? { ...(it as ShapeItem), x1: 100, x2: 130, y1: 10, y2: 40 } : it)), "Move");
    ed.duplicateSelection();
    ed.duplicateSelection();
    expect(ed.items[2]).toMatchObject({ x1: 200, y1: 20 });
    expect(ed.items[3]).toMatchObject({ x1: 300, y1: 30 });
    ed.select(["b0"]);
    ed.duplicateSelection();
    expect(ed.items[4]).toMatchObject({ x1: 24, y1: 24 });
  });
});
