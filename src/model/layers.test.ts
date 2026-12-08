import { describe, expect, it } from "vitest";
import { isFolder, itemLabel, layerEntries, layerLabel, moveLayer, overlappingEntries } from "./layers";
import type { Item, NoteItem, ShapeItem, StrokeItem } from "./types";

const line = (id: string, x = 0, y = 0, extra: Partial<StrokeItem> = {}): StrokeItem => ({
  id,
  type: "stroke",
  color: "#222",
  width: 2,
  pressure: false,
  points: [x, y, 0.5, x + 50, y, 0.5],
  ...extra,
});
const box = (id: string, x = 0, y = 0, extra: Partial<ShapeItem> = {}): ShapeItem => ({
  id,
  type: "shape",
  kind: "rect",
  x1: x,
  y1: y,
  x2: x + 100,
  y2: y + 50,
  color: "#333",
  width: 2,
  fill: false,
  ...extra,
});
const note = (id: string, text: string): NoteItem => ({ id, type: "note", x: 0, y: 0, w: 100, h: 80, text, color: "#fff1a6", fontSize: 20 });

const ids = (items: readonly Item[]) => items.map((i) => i.id);

describe("layers", () => {
  // bottom-first: a (bottom) ... d (top)
  const items: Item[] = [line("a"), box("b", 0, 0, { groupId: "g" }), line("c", 0, 0, { groupId: "g" }), note("d", "Buy flowers")];

  it("lists the top of the stack first, with a group as one layer", () => {
    const e = layerEntries(items);
    expect(e.map((x) => x.key)).toEqual(["d", "group:g", "a"]);
    expect(e[1].ids).toEqual(["c", "b"]); // topmost member first
    expect(e[1].kind).toBe("group");
  });

  it("shows a group where its topmost member is, even if members are apart", () => {
    const apart: Item[] = [line("a", 0, 0, { groupId: "g" }), line("b"), line("c", 0, 0, { groupId: "g" })];
    expect(layerEntries(apart).map((x) => x.key)).toEqual(["group:g", "b"]);
  });

  it("moves a layer to the top or bottom", () => {
    expect(ids(moveLayer(items, "a", 0))).toEqual(["b", "c", "d", "a"]);
    expect(ids(moveLayer(items, "d", 2))).toEqual(["d", "a", "b", "c"]);
  });

  it("moves a whole group as one block and keeps its members together", () => {
    const moved = moveLayer(items, "group:g", 0);
    expect(ids(moved)).toEqual(["a", "d", "b", "c"]);
    const apart: Item[] = [line("a", 0, 0, { groupId: "g" }), line("b"), line("c", 0, 0, { groupId: "g" }), line("x")];
    // move the group below "x"... it is already there; move it to the bottom instead
    expect(ids(moveLayer(apart, "group:g", 2))).toEqual(["a", "c", "b", "x"]);
  });

  it("returns the same array when nothing moves or the key is unknown", () => {
    expect(moveLayer(items, "d", 0)).toBe(items);
    expect(moveLayer(items, "nope", 1)).toBe(items);
  });

  it("never mutates the input", () => {
    const copy = items.slice();
    moveLayer(items, "a", 0);
    expect(items).toEqual(copy);
  });

  it("finds layers that overlap an area", () => {
    const spread: Item[] = [box("far", 1000, 1000), box("near", 0, 0), line("touch", 90, 40)];
    const e = layerEntries(spread);
    const hit = overlappingEntries(spread, e, { minX: 0, minY: 0, maxX: 100, maxY: 50 });
    expect(hit.map((x) => x.key)).toEqual(["touch", "near"]);
  });

  it("folds strokes drawn one after another into one drawing row", () => {
    // bottom-first: three strokes, a picture-like box, two strokes, a grouped stroke, one stroke
    const hand: Item[] = [
      line("s1"),
      line("s2"),
      line("s3"),
      box("b"),
      line("s4"),
      line("s5"),
      line("g1", 0, 0, { groupId: "g" }),
      line("s6"),
    ];
    const e = layerEntries(hand);
    expect(e.map((x) => x.key)).toEqual(["s6", "group:g", "drawing:s4", "b", "drawing:s1"]);
    expect(e.map((x) => x.kind)).toEqual(["item", "group", "drawing", "item", "drawing"]);
    expect(e[4].ids).toEqual(["s3", "s2", "s1"]);
    const byId = new Map(hand.map((i) => [i.id, i]));
    expect(layerLabel(e[4], byId)).toBe("Drawing · 3 strokes");
    expect(layerLabel(e[0], byId)).toBe("Drawing");
    expect(isFolder(e[2]) && isFolder(e[1]) && !isFolder(e[0])).toBe(true);
  });

  it("a drawing keeps its key while more strokes are added on top", () => {
    const a: Item[] = [box("b"), line("s1"), line("s2")];
    const b: Item[] = [...a, line("s3")];
    expect(layerEntries(a)[0].key).toBe("drawing:s1");
    expect(layerEntries(b)[0].key).toBe("drawing:s1");
  });

  it("moves a whole drawing as one block", () => {
    const hand: Item[] = [box("b"), line("s1"), line("s2"), box("top")];
    expect(ids(moveLayer(hand, "drawing:s1", 2))).toEqual(["s1", "s2", "b", "top"]);
    expect(ids(moveLayer(hand, "b", 1))).toEqual(["s1", "s2", "b", "top"]);
  });

  it("names layers in plain words", () => {
    const byId = new Map(items.map((i) => [i.id, i]));
    const e = layerEntries(items);
    expect(layerLabel(e[0], byId)).toBe("Note: Buy flowers");
    expect(layerLabel(e[1], byId)).toBe("Group · 2 items");
    expect(itemLabel(line("s"))).toBe("Drawing");
    expect(itemLabel(box("r", 0, 0, { kind: "arrow" }))).toBe("Arrow");
    expect(itemLabel(note("n", "   "))).toBe("Empty note");
    expect(itemLabel(note("n", "a very long note that keeps going and going"))).toMatch(/…$/);
  });
});
