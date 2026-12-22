import { describe, expect, it } from "vitest";
import { isFolder, itemLabel, layerEntries, layerLabel, layerRows, moveLayer, overlappingEntries, placeLayers, type LayerFilter } from "./layers";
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

describe("finding layers", () => {
  const items: Item[] = [
    box("page", 0, 0, { frame: "Chapter" }),
    { ...note("first", "Notes from the long weekend at Café  Rose"), frameId: "page", groupId: "g" },
    { ...note("second", "Café noir"), locked: true, groupId: "g" },
    { ...note("secret", "Birthday surprise"), hidden: true },
    line("writing"), line("yellow", 0, 0, { frameId: "page", highlight: true }),
  ];
  const byId = new Map(items.map(i => [i.id, i]));
  const find = (filter: Partial<LayerFilter>) =>
    layerRows(layerEntries(items), byId, new Set(), filter).map(row => row.childId ?? row.entry.key);

  it("matches full visible names inside folders, ignoring accents and spacing", () => {
    expect(find({ query: "  CAFE rose " })).toEqual(["first"]);
    expect(find({ query: "noir" })).toEqual(["second"]);
    expect(find({ query: "group" })).toEqual(["group:g"]);
    expect(find({ query: "chapter" })).toEqual(["page"]);
  });

  it("applies all filters to the same child without picking unrelated group members", () => {
    expect(find({ frame: "page", type: "note" })).toEqual(["first"]);
    expect(find({ query: "café", state: "locked", frame: "page" })).toEqual([]);
    expect(find({ query: "cafe", state: "locked" })).toEqual(["second"]);
    expect(find({ type: "highlight" })).toEqual(["yellow"]);
    expect(find({ type: "stroke" })).toEqual(["writing"]);
  });

  it("locates hidden rows without searching or displaying their text", () => {
    expect(find({ state: "hidden" })).toEqual(["secret"]);
    expect(find({ query: "surprise" })).toEqual([]);
    expect(itemLabel(byId.get("secret")!)).toBe("Hidden note");
  });
});

describe("placing layers", () => {
  const board: Item[] = [box("bottom"), line("s1"), line("s2"), box("middle"), box("top")];

  it("keeps nonadjacent picks in paint order and supports either side of a row", () => {
    const picked = new Set(["top", "bottom"]);
    const result = placeLayers(board, picked, ["middle"], "above");
    expect(ids(result)).toEqual(["s1", "s2", "middle", "bottom", "top"]);
    expect(ids(placeLayers(board, picked, ["middle"], "below"))).toEqual(["s1", "s2", "bottom", "top", "middle"]);
    expect(result.at(-1)).toBe(board.at(-1));
    expect(ids(board)).toEqual(["bottom", "s1", "s2", "middle", "top"]);
  });

  it("places a loose stroke without dragging the rest of the Drawing", () => {
    expect(ids(placeLayers(board, new Set(["s1"]), ["top"], "above"))).toEqual(["bottom", "s2", "middle", "top", "s1"]);
    expect(ids(placeLayers(board, new Set(["s2"]), ["s1"], "below"))).toEqual(["bottom", "s2", "s1", "middle", "top"]);
  });

  it("keeps off-frame slots untouched and rejects stale, blocked or unchanged moves", () => {
    const scope = [board[0], board[3], board[4]];
    expect(ids(placeLayers(board, new Set(["bottom"]), ["top"], "above", scope))).toEqual(["middle", "s1", "s2", "top", "bottom"]);
    expect(placeLayers(board, new Set(["s1"]), ["top"], "above", scope)).toBe(board);
    expect(placeLayers(board, new Set(["middle"]), ["s1"], "below", scope)).toBe(board);
    expect(placeLayers(board, new Set(["unknown", "bottom"]), ["top"], "above")).toBe(board);
    expect(placeLayers(board, new Set(["top"]), ["middle"], "above")).toBe(board);
    const protectedBoard = [box("a", 0, 0, { locked: true }), box("b"), box("c", 0, 0, { hidden: true })];
    expect(placeLayers(protectedBoard, new Set(["a"]), ["b"], "above")).toBe(protectedBoard);
    expect(placeLayers(protectedBoard, new Set(["c"]), ["b"], "below")).toBe(protectedBoard);
  });

  it("moves clipped content with its panel and never breaks apart a real group or panel", () => {
    const layers = [box("panel", 0, 0, { panel: { radius: 0 } }), line("ink", 0, 0, { panelId: "panel" }),
      box("g1", 0, 0, { groupId: "g" }), line("g2", 0, 0, { groupId: "g" }), box("target")];
    for (const id of ["ink", "g1"]) expect(placeLayers(layers, new Set([id]), ["target"], "above")).toBe(layers);
    expect(ids(placeLayers(layers, new Set(["panel"]), ["target"], "above"))).toEqual(["g1", "g2", "target", "panel", "ink"]);
    expect(ids(placeLayers(layers, new Set(["g1", "g2"]), ["panel", "ink"], "below"))).toEqual(["g1", "g2", "panel", "ink", "target"]);
  });
});
