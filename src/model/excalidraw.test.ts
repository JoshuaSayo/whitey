import lz from "lz-string";
import { describe, expect, it } from "vitest";
import { drawing, library } from "../../e2e/fixtures/excalidraw";
import { parseDocument } from "./document";
import { describeLost, fromExcalidraw, readExcalidraw, usedPictures, type Drawing, type Help, type Library } from "./excalidraw";
import { flipItem, hitTest, scaleItem } from "./geometry";
import type { Item, ShapeItem } from "./types";

const PIC = "a".repeat(32) + ".png";
const help: Help = {
  pictures: new Map([["pic", PIC], ["vector", PIC]]),
  measure: (text, size) => ({ w: text.length * size * 0.45, h: size * 1.3 }),
  color: (css) => (css === "tomato" ? "#ff6347" : null),
};
const read = (raw: unknown) => readExcalidraw(JSON.stringify(raw)) as Drawing;
const plain = { x: 0, y: 0, width: 100, height: 60, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", strokeWidth: 2, roughness: 0, opacity: 100 };
const convert = (...elements: object[]) => fromExcalidraw(elements.map((e, i) => ({ ...plain, id: "e" + i, ...e })), help);
const one = (e: object) => convert(e).items[0] as any;

describe("an Excalidraw drawing", () => {
  const found = read(drawing);
  const { items, lost } = fromExcalidraw(found.elements, help);
  const kind = (k: string) => items.find((i) => i.type === "shape" && i.kind === k && !i.frame) as ShapeItem;

  it("keeps boxes, labels, arrows, fills, ink, pictures and words", () => {
    expect(found.look).toEqual({ pattern: "grid", paper: "cream" });
    expect([...usedPictures(found.elements)]).toEqual(["pic", "vector", "missing"]);
    const box = kind("rect"), circle = kind("ellipse");
    expect(box).toMatchObject({ paint: "#ffec99", fill: false, label: "Opening", sketch: 7 });
    expect(circle).toMatchObject({ paint: "#a5d8ff", fill: true });
    expect(kind("arrow").connector).toMatchObject({ from: box.id, to: circle.id, heads: "end" });
    expect(kind("free")).toMatchObject({ paint: "#2f9e44", outline: { smooth: true } });
    expect(kind("diamond")).toMatchObject({ width: 0, paint: "#ffc9c9" });
    expect(items.find((i) => i.type === "stroke")).toMatchObject({ pressure: true });
    expect(items.filter((i) => i.type === "image")).toHaveLength(2);
    expect(items.find((i) => i.type === "text")).toMatchObject({ text: "To the station", link: "https://example.com/" });
  });
  it("a dark drawing opens on Night paper", () => {
    const doc = { type: "excalidraw", elements: [], appState: { viewBackgroundColor: "#121212" } };
    expect(read(doc).look?.paper).toBe("night");
  });
  it("counts what it had to leave out", () => {
    expect(lost).toEqual({ pictures: 1, unknown: 1 });
    expect(describeLost(lost)).toHaveLength(2);
    expect(describeLost({})).toEqual([]);
  });
  it("makes items a Whitey board accepts unchanged", () => {
    const res = parseDocument(JSON.stringify({ format: "whitey", version: 27, items, view: { x: 0, y: 0, zoom: 1 } }));
    expect(res.droppedItems).toBe(0);
    // Connected arrows settle on their shapes' edges when a board loads.
    const rest = (list: readonly Item[]) => list.filter((i) => !(i.type === "shape" && i.connector));
    expect(rest(res.doc.items)).toEqual(rest(items));
  });
});

describe("the Obsidian plugin's notes", () => {
  const note = (block: string) => `---\nexcalidraw-plugin: parsed\n---\n# Text Elements\nOpening ^ab\n\n%%\n## Drawing\n${block}\n%%`;
  const json = JSON.stringify(drawing);
  it("reads compressed and plain drawings", () => {
    const packed = lz.compressToBase64(json).replace(/(.{256})/g, "$1\n\n");
    for (const block of ["```compressed-json\n" + packed + "\n```", "```json\n" + json + "\n```"])
      expect((readExcalidraw(note(block)) as Drawing).elements).toHaveLength(read(drawing).elements.length);
  });
  it("finds nothing in other notes", () => {
    for (const s of ["", "# Shopping", note("```compressed-json\n!!!\n```"), note('```json\n{"a":1}\n```')]) expect(readExcalidraw(s)).toBeNull();
  });
});

it("reads both library versions and drops empty parts", () => {
  const two = readExcalidraw(JSON.stringify(library)) as Library;
  expect(two.parts.map((p) => p.name)).toEqual(["Leaf", "Box", ""]);
  const one = readExcalidraw(JSON.stringify({ type: "excalidrawlib", version: 1, library: library.libraryItems.map((i) => i.elements) })) as Library;
  expect(one.parts.map((p) => p.elements.length)).toEqual([2, 1, 1]);
});

describe("single elements", () => {
  it("turns three-point arrows into curves and longer ones into ink that says so", () => {
    const a = { type: "arrow", roundness: { type: 2 }, endArrowhead: "arrow", startBinding: { elementId: "e0" } };
    const curve = convert({ type: "rectangle" }, { ...a, points: [[0, 0], [50, 20], [100, 0]] });
    expect(curve.items[1]).toMatchObject({ type: "shape", connector: { route: "curved" } });
    expect(curve.lost).toEqual({});
    const long = convert({ type: "rectangle" }, { ...a, points: [[0, 0], [50, 20], [100, 0], [150, 20]] });
    expect(long.items.slice(1).map((i) => i.type)).toEqual(["stroke", "stroke"]);
    expect(long.items[1].groupId).toBe(long.items[2].groupId);
    expect(long.lost).toEqual({ loose: 1 });
  });
  it("reads named and see-through colors, and skips shapes nobody can see", () => {
    expect(one({ type: "rectangle", strokeColor: "tomato" }).color).toBe("#ff6347");
    expect(one({ type: "rectangle", backgroundColor: "#ff000080" }).paint).toMatch(/^#ff7[ef]7[ef]$/);
    expect(convert({ type: "rectangle", strokeColor: "transparent" }).items).toEqual([]);
  });
  it("never keeps a script link", () => {
    const { items, lost } = convert({ type: "rectangle", link: "javascript:alert(1)" });
    expect(items[0]).not.toHaveProperty("link");
    expect(lost).toEqual({ links: 1 });
  });
  it("survives damaged files", () => {
    const bad = [null, 7, "x", [], {}, { type: "rectangle", width: "wide", x: null }, { type: "line", points: "none" }, { type: "line", points: [[NaN, 1], null, [1e99, 2]] },
      { type: "freedraw", points: [[0, 0]], pressures: 4 }, { type: "text", text: 9 }, { type: "image", crop: { width: "a" }, scale: 3 },
      { type: "arrow", points: [[0, 0], [9, 9]], startBinding: 5, endBinding: { elementId: "__proto__" } }, { type: "text", text: "Hi", containerId: "constructor", id: "constructor" }];
    const found = read({ type: "excalidraw", elements: bad, files: [1], appState: "x" });
    const { items } = fromExcalidraw(found.elements, help);
    const res = parseDocument(JSON.stringify({ format: "whitey", version: 27, items, view: {} }));
    expect(res.droppedItems).toBe(0);
    expect(items.some((i) => i.type === "text")).toBe(true);
    for (const s of ["null", "[]", "{}", '{"type":"excalidraw"}', '{"type":"excalidrawlib","libraryItems":[null,3,{"elements":5}]}']) expect(() => readExcalidraw(s)).not.toThrow();
  });
});

describe("free-form outlines and fill colors", () => {
  // A triangle whose right half is empty at the top.
  const leaf = { id: "l", type: "shape", kind: "free", x1: 0, y1: 0, x2: 100, y2: 100, color: "#000000", width: 0, fill: false, paint: "#2f9e44",
    outline: { points: [0, 0, 1, 1, 0, 1] } } as ShapeItem;
  it("can be picked up by its fill, but not beside it", () => {
    expect(hitTest(leaf, { x: 25, y: 75 }, 2)).toBe(true);
    expect(hitTest(leaf, { x: 80, y: 20 }, 2)).toBe(false);
    expect(hitTest({ ...leaf, paint: undefined, width: 2 }, { x: 25, y: 75 }, 2)).toBe(false);
  });
  it("mirrors and grows, and a missing line stays missing", () => {
    const flipped = flipItem(leaf, "x", 50) as ShapeItem;
    expect(hitTest(flipped, { x: 75, y: 75 }, 2)).toBe(true);
    expect(hitTest(flipped, { x: 20, y: 20 }, 2)).toBe(false);
    const big = scaleItem(leaf as Item, 0, 0, 2, 2) as ShapeItem;
    expect(big.width).toBe(0);
    expect(big.x2).toBe(200);
  });
  it("is dropped from a board when its outline is damaged", () => {
    const load = (s: object) => parseDocument(JSON.stringify({ format: "whitey", version: 27, items: [{ ...leaf, ...s }], view: {} }));
    expect(load({}).doc.items).toHaveLength(1);
    for (const outline of [undefined, {}, { points: [0, 0, 1] }, { points: "abc" }, { points: [0, 0, 1, null, 0, 1] }]) expect(load({ outline }).droppedItems).toBe(1);
    expect(load({ paint: "url(x)" }).doc.items[0]).not.toHaveProperty("paint");
  });
});
