import { describe, expect, it } from "vitest";
import { Editor } from "../editor/editor";
import { filters, matchesFilter, penButton, penControls, pressure, type LassoFilter } from "./pen-controls";
import type { Item, StrokeItem } from "./types";

describe("pen controls", () => {
  it("recovers invalid settings and retains valid wheel choices", () => {
    const p = penControls(JSON.parse('{"side":"constructor","end":"pan","hover":0,"slots":["fit","__proto__"],"feel":"heavy"}'));
    expect(p).toEqual({ ...penControls(), end: "pan", slots: ["fit", ...penControls().slots.slice(1)] });
    expect(p.slots).toHaveLength(8);
    expect(p.slots).not.toBe(penControls().slots);
  });

  it("recognizes the stylus side button, eraser and chord masks", () => {
    expect(penButton(2, 0)).toBe("side");
    expect(penButton(0, 3)).toBe("side");
    expect(penButton(5, 0)).toBe("end");
    expect(penButton(-1, 32)).toBe("end");
    expect(penButton(0, 1)).toBeUndefined();
  });

  it("adjusts pressure without spikes from missing samples", () => {
    expect(pressure(.25, "soft")).toBe(.5);
    expect(pressure(.25, "normal")).toBe(.25);
    expect(pressure(.25, "firm")).toBe(.0625);
    for (const value of [0, NaN, -1]) expect(pressure(value, "soft")).toBe(.15);
    expect(pressure(2, "firm")).toBe(1);
  });

  it("includes topics with notes and connectors with shapes, and skips highlighter for handwriting", () => {
    const examples = [{ type: "stroke" }, { type: "stroke", highlight: true }, { type: "image" },
      { type: "note", topic: {} }, { type: "text" }, { type: "shape", connector: {} }, { type: "link" }] as Item[];
    const matched = Object.keys(filters).map(f => examples.filter(i => matchesFilter(i, f as LassoFilter)).length);
    expect(matched).toEqual([7, 1, 1, 2, 1, 0, 0, 0, 0]);
  });

  it("a filtered selection inside a group respects locks, visibility and shift-add", () => {
    const ed = new Editor();
    const pen: StrokeItem = { id: "a", type: "stroke", points: [10, 10, .5], width: 2, pressure: false, color: "#111111", groupId: "g" };
    ed.commit([pen, { ...pen, id: "b", highlight: true }, { ...pen, id: "c", hidden: true },
      { ...pen, id: "d", locked: true }, { ...pen, id: "e" }], "Paste");
    ed.lassoFilter = "ink";
    ed.selectWithLasso(["a", "b", "c", "d"]);
    expect([...ed.selection]).toEqual(["a"]);
    ed.selectWithLasso(["e"], true);
    expect([...ed.selection]).toEqual(["a", "e"]);
    ed.lassoFilter = "all";
    ed.selectWithLasso(["a"]);
    expect([...ed.selection]).toEqual(["a", "b", "e"]);
  });
});
