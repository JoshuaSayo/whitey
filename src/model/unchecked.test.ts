import { describe, expect, it } from "vitest";
import { layoutNote, toggleCheck } from "./checklist";
import { findMatches, uncheckedMatches, stepMatch } from "./find";
import { frameState, type NoteItem, type Panel, type ShapeItem } from "./types";

const note: NoteItem = {
  type: "note", id: "n", x: 10, y: 20, w: 180, h: 240, fontSize: 20, color: "#fff1a6",
  text: "Trip\n☑ Book\n• Café\n☐ Café\n☐ Café\n☐literal\n[ ] Other",
};
const frame: ShapeItem = {
  type: "shape", id: "f", kind: "rect", x1: 0, y1: 0, x2: 300, y2: 500,
  fill: false, width: 2, color: "#000000", frame: "Trip", frameOrder: 1,
};
const layout = (n: NoteItem) => layoutNote(n, 14, s => [s]);

describe("Unchecked in Find", () => {
  it("lists each open line once even with an empty query and walks duplicate labels separately", () => {
    const hits = uncheckedMatches([note], "", layout);
    expect(hits.map(m => [m.ids, m.line, m.snippet])).toEqual([[["n"], 3, "Café"], [["n"], 4, "Café"]]);
    expect(stepMatch(hits, hits[1].id, -1)).toBe(0);
    expect(stepMatch(hits, hits[0].id, 1)).toBe(1);
    expect(uncheckedMatches([note], "cafe", layout)).toEqual(hits);
    expect(uncheckedMatches([note], "Trip", layout)).toEqual([]);
    expect(uncheckedMatches([note], "Book", layout)).toEqual([]);
    const changed = { ...note, text: toggleCheck(note.text, 3) };
    expect(uncheckedMatches([changed], "", layout).map(m => m.id)).toEqual([hits[1].id]);
    expect(uncheckedMatches([note], "", layout)).toEqual(hits);
  });

  it("uses membership and frame order even with identical names, overlap and overflow", () => {
    const first = { ...frame, id: "first", frameOrder: 0 };
    const inFrame = { ...note, id: "assigned", frameId: "f", text: "☐ B", x: 2000 };
    const earlier = { ...inFrame, id: "earlier", frameId: "first", text: "☐ A" };
    const hits = uncheckedMatches([note, frame, first, inFrame, earlier], " ", layout);
    expect(hits.map(m => [m.frame?.id, m.ids[0]])).toEqual([
      ["first", "earlier"], ["f", "assigned"], [undefined, "n"], [undefined, "n"],
    ]);
  });

  it("skips map topics, hidden and clipped boxes while keeping locked notes read-only", () => {
    const panel: Panel = { ...frame, frame: undefined, x1: 50, panel: { radius: 0 } };
    const clipped = { ...note, panelId: panel.id, [frameState]: panel };
    const hits = uncheckedMatches([
      { ...note, id: "map", topic: { order: 0 } },
      { ...note, id: "hidden", hidden: true },
      { ...note, id: "short", h: 40 },
      { ...clipped, id: "clipped" },
      { ...clipped, id: "hidden-panel", bleed: true, [frameState]: { ...panel, hidden: true } },
      { ...note, id: "locked", locked: true },
    ], "", layout);
    expect(hits.map(m => [m.ids[0], m.note.locked])).toEqual([["locked", true], ["locked", true]]);
  });

  it("targets the drawn checkbox after preceding wraps and rotation", () => {
    const turned = { ...note, rot: Math.PI / 2, text: "Two lines\n☐ Send mail" };
    const hits = uncheckedMatches([turned], "send mail", n => layoutNote(n, 14, s => s.split(" ")));
    // Pad 14, two previous visual rows, checkbox centre (32, 97).
    // Rotate 90° about (100, 140) to (143, 72).
    expect(hits).toHaveLength(1);
    const b = hits[0].bbox;
    expect((b.minX + b.maxX) / 2).toBeCloseTo(143);
    expect((b.minY + b.maxY) / 2).toBeCloseTo(72);
    expect(hits[0].line).toBe(1);
  });
});

it("normal Find includes shape labels alongside checked lines without changing empty-query behaviour", () => {
  const shape: ShapeItem = { ...frame, frame: undefined, label: "Café sign" };
  expect(findMatches([shape, { ...shape, id: "hidden", hidden: true }], "cafe")).toMatchObject([
    { id: "f", ids: ["f"], snippet: "Café sign" },
  ]);
  expect(findMatches([note], "book").map(m => m.id)).toEqual(["n"]);
  expect(findMatches([note, shape], "")).toEqual([]);
});
