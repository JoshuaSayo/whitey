import { describe, expect, it } from "vitest";
import { Editor } from "./editor";
import { continueConnector } from "./continue-connector";
import { makeFrame } from "../model/board-frames";
import { eraseAlong } from "../model/erase";
import type { Item, NoteItem, StrokeItem } from "../model/types";

const desk = { x: -81, y: -55, zoom: 0.7 };
const area = { minX: 0, minY: 0, maxX: 500, maxY: 400 };
const frame = makeFrame(area, "First", 0);
const overlap = makeFrame(area, "Second", 0);
const note = (id: string, frameId?: string): NoteItem =>
  ({ type: "note", id, x: 60, y: 90, text: id, w: 120, h: 80, fontSize: 18, color: "#fecc99", frameId });
const ink: StrokeItem = { id: "ink", frameId: frame.id, type: "stroke", color: "#3f3878", width: 2, pressure: false,
  points: [5, 130, .5, 75, 130, .5, 140, 130, .5] };
function setup(extra: Item[] = []) {
  const ed = new Editor();
  ed.load([overlap, frame, note("in", frame.id), note("out", overlap.id), note("loose"), ...extra], desk);
  ed.setTool("lasso");
  ed.commit([...ed.items, note("other")], "Earlier");
  return ed;
}

describe("Frame Focus", () => {
  it("scopes selection by ownership even when everything overlaps, then restores view and tool", () => {
    const ed = setup([ink, { ...note("locked", frame.id), locked: true }]);
    const before = ed.items;
    ed.select([frame.id]);
    expect(ed.enterFrameFocus(frame.id)).toBe(true);
    expect(ed.selection.size).toEqual(0);
    ed.selectAll();
    expect([...ed.selection]).toEqual(["in", "ink"]);
    ed.selectExact(["out", "in", "loose"]);
    expect([...ed.selection]).toEqual(["in"]);
    ed.setTool("pen");
    ed.setView({ x: 10, y: 11, zoom: 3 });
    expect(ed.documentView).toEqual(desk);
    expect(ed.leaveFrameFocus()).toBe(true);
    expect(ed.view).toEqual(desk);
    expect(ed.tool).toBe("lasso");
    expect(ed.items).toBe(before);
    expect(ed.interactionItems).toBe(before);
    expect(ed.history.peek()?.label).toBe("Earlier");
  });

  it("keeps the active frame flat even when the last shape was a board frame", () => {
    const ed = setup();
    ed.shapeKind = "boardFrame";
    ed.enterFrameFocus(frame.id);
    expect(ed.shapeKind).toBe("rect");
    ed.leaveFrameFocus();
    expect(ed.shapeKind).toBe("boardFrame");
  });

  it("keeps the full board, gives new marks to this frame and stops Undo at entry", () => {
    const ed = setup();
    ed.enterFrameFocus(frame.id);
    const snapshot = ed.items;
    ed.undo();
    expect(ed.items).toBe(snapshot);
    ed.commit([...ed.items, { ...note("margin"), x: 510 }], "Add note", ["margin", "out"]);
    expect(ed.items.at(-1)?.frameId).toBe(frame.id);
    expect([...ed.selection]).toEqual(["margin"]);
    ed.undo();
    expect(ed.items).toBe(snapshot);
    ed.redo();
    expect(ed.items.at(-1)?.frameId).toBe(frame.id);
    ed.leaveFrameFocus();
    ed.undo();
    ed.undo();
    expect(ed.items.some(i => i.id === "other")).toBe(false);
  });

  it("continues a new connection over another frame's panel without losing the line", () => {
    const panel = { ...overlap, id: "outside-panel", frame: undefined, panel: { radius: 0 }, frameId: overlap.id };
    const ed = setup([panel]);
    ed.enterFrameFocus(frame.id);
    const start = ed.items;
    ed.commit([...start, { type: "shape", id: "line", kind: "arrow", fill: false, color: "#333333",
      width: 2, x1: 160, y1: 110, x2: 260, y2: 110,
      connector: { from: "in", heads: "end", route: "straight" } }], "Connect");
    const placed = continueConnector(ed, "line", note("next"));
    expect(placed?.panelId).toBeUndefined();
    expect(ed.items.find(i => i.id === "next")).toMatchObject({ frameId: frame.id });
    expect(ed.items.find(i => i.id === "line")).toMatchObject({ connector: { to: "next" } });
    expect(ed.items).toContain(panel);
    ed.undo();
    expect(ed.items).toBe(start);
  });

  it("preserves a loose stroke on top through precise erasing, undo and redo", () => {
    const loose = { ...ink, frameId: undefined, id: "outside" };
    const ed = setup([ink, loose]);
    ed.enterFrameFocus(frame.id);
    const point = { x: 75, y: 130 };
    ed.beginTransient();
    ed.updateTransient(eraseAlong(ed.items, point, point, 10, "precise", ed.focusProtection));
    ed.endTransient("Erase");
    expect(ed.items.filter(i => i.type === "stroke" && i.frameId === frame.id)).toHaveLength(2);
    expect(ed.items.find(i => i.id === "outside")).toBe(loose);
    ed.undo();
    expect(ed.items).toContain(ink);
    ed.redo();
    expect(ed.items).toContain(loose);
  });

  it("rejects outside edits, cross-frame groups and attached targets on every write path", () => {
    const ed = setup([{ ...note("mixed", frame.id), groupId: "g" }, { ...note("outside"), groupId: "g" },
      { type: "shape", id: "line", kind: "arrow", fill: false, color: "#333333", width: 2, x1: 0, y1: 0, x2: 80, y2: 80,
        connector: { from: "in", heads: "end", route: "straight" } }]);
    ed.enterFrameFocus(frame.id);
    const original = ed.items;
    ed.selectAll();
    expect(ed.selection.size).toBe(0);
    ed.setHidden(["loose"], true);
    ed.commit(ed.items.slice().reverse(), "Reorder");
    ed.beginTransient();
    ed.updateTransient(ed.items.filter(i => i.id !== "in"));
    ed.endTransient("Erase");
    expect(ed.patchItem("other", i => ({ ...i, hidden: true }), "Patch", "Earlier")).toBe(false);
    expect(ed.items).toBe(original);
    expect(ed.history.peek()?.label).toBe("Earlier");
  });

  it("refuses a locked frame and clears temporary scope before a tab switch or read-only state", () => {
    const ed = setup();
    ed.setLocked([overlap.id], true);
    expect(ed.enterFrameFocus(overlap.id)).toBe(false);
    expect(ed.enterFrameFocus(frame.id)).toBe(true);
    ed.readOnly = true;
    expect(ed.focusFrameId).toBeUndefined();
    ed.readOnly = false;
    ed.enterFrameFocus(frame.id);
    ed.load([note("fresh")], {x:0,y:0,zoom:1});
    expect(ed.focusFrameId).toBeUndefined();
    expect(ed.view.zoom).toBe(1);
    expect(ed.canUndo).toBe(false);
  });
});
