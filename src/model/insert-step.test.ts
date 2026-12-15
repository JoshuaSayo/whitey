import { describe, expect, it } from "vitest";
import { Editor } from "../editor/editor";
import { followTargets, isConnector, type Connected } from "./connectors";
import { itemBBox, translateItem } from "./geometry";
import { planInsertStep } from "./insert-step";
import type { Item, NoteItem, ShapeItem } from "./types";

const note = (id: string, x: number, y = 0): NoteItem => ({
  id, type: "note", x, y, w: 100, h: 80, text: id, color: "#ffebaa", fontSize: 16,
});
const a = note("a", 0), b = note("b", 500);
const edge: Connected = {
  id: "edge", type: "shape", kind: "arrow", x1: 100, y1: 40, x2: 500, y2: 40,
  color: "#7855cc", width: 3, fill: false, dash: true, opacity: .5, link: "https://example.com/",
  connector: { from: "a", to: "b", route: "curved", heads: "start", label: "Review" },
};
const box: ShapeItem = {
  id: "step", type: "shape", kind: "rect", x1: 0, y1: 0, x2: 140, y2: 70,
  color: "#7855cc", width: 2, fill: true, label: "Check budget",
};

describe("Insert step", () => {
  it("retains direction, paint, one original label and link, and two live connections", () => {
    const board = [a, edge, b];
    const result = planInsertStep(board, "edge", box);
    expect(result.error).toBe("");
    expect(result.items).toHaveLength(5);
    expect(result.step).toMatchObject({ id: "step", kind: "rect", label: "Check budget", x1: 230, y1: 5 });
    const lines = result.items.filter(isConnector);
    expect(lines.map(line => line.connector)).toEqual([
      { from: "a", to: "step", route: "curved", heads: "start", label: "Review" },
      { from: "step", to: "b", route: "curved", heads: "start" },
    ]);
    expect(lines.map(line => line.link)).toEqual(["https://example.com/", undefined]);
    for (const line of lines) expect(line).toMatchObject({ color: "#7855cc", width: 3, dash: true, opacity: .5 });
    expect(new Set(result.items.map(it => it.id)).size).toBe(5);
    expect(result.items.find(it => it.id === "a")).toBe(a);
    expect(result.items.find(it => it.id === "b")).toBe(b);
    expect(followTargets(result.items)).toBe(result.items);
    const moved = followTargets(result.items.map(it => it.id === "step" ? translateItem(it, 30, 0) : it));
    expect(moved.filter(isConnector)).toMatchObject([{ x2: 260 }, { x1: 400 }]);
    expect(edge.connector.to).toBe("b");
    expect(box.x1).toBe(0);
    expect(board).toHaveLength(3);
  });

  it("adds a sticky and both lines to the targets’ common frame, preserving paint order", () => {
    const frame: ShapeItem = { ...box, id: "f", frame: "Plan", label: undefined, x1: -20, y1: -80, x2: 640, y2: 180 };
    const line: Connected = { ...edge, kind: "line", connector: { from: "b", to: "a", heads: "none", route: "elbow" } };
    const board = followTargets([frame, { ...a, frameId: "f" }, line, { ...b, frameId: "f" }]);
    const plan = planInsertStep(board, line.id, note("Write brief", 0));
    expect(plan.error).toBe("");
    expect(plan.step).toMatchObject({ type: "note", text: "Write brief", x: 250, y: 0, frameId: "f" });
    expect(plan.items.map(item => item.frameId)).toEqual([undefined, "f", "f", "f", "f", "f"]);
    expect(plan.items.filter(isConnector)).toMatchObject([
      { kind: "line", connector: { from: "b", to: "Write brief", heads: "none", route: "elbow" } },
      { kind: "line", connector: { from: "Write brief", to: "a", heads: "none", route: "elbow" } },
    ]);
    expect(plan.items.filter(it => board.some(prev => prev.id === it.id)).map(it => it.id)).toEqual(["f","a","edge","b"]);
  });

  it("only opens a tight gap by request, then undoes and redoes the whole board in one step", () => {
    const ed = new Editor();
    ed.load([a, note("b", 112), edge, note("next", 245)], { x: 0, y: 0, zoom: 1 });
    ed.selectExact(["edge"]);
    const board = ed.items;
    const tight = planInsertStep(board, "edge", box);
    expect(tight.items).toBe(board);
    expect(tight.needsRoom).toBe(true);
    const plan = planInsertStep(board, "edge", box, true);
    expect(plan.error).toBe("");
    expect(plan.moved).toBe(2);
    expect(plan.axis).toBe("x");
    expect(itemBBox(plan.step!).minX).toBeGreaterThan(100);
    expect(itemBBox(plan.items[1]).minX).toBeGreaterThan(itemBBox(plan.step!).maxX);
    expect(itemBBox(plan.items.find(it => it.id === "next")!).minX - itemBBox(plan.items[1]).minX).toBe(133);
    expect(ed.items).toBe(board);
    ed.commit(plan.items, "Insert step", [plan.step!.id]);
    expect(ed.items).toEqual(plan.items);
    ed.undo();
    expect(ed.items).toBe(board);
    expect([...ed.selection]).toEqual(["edge"]);
    ed.redo();
    expect(ed.items).toEqual(plan.items);
    expect([...ed.selection]).toEqual(["step"]);
  });

  it("makes space vertically inside a frame and leaves the rest of the board alone", () => {
    const frame: ShapeItem = { ...box, id: "f", frame: "Plan", label: undefined, x1: -50, y1: -80, x2: 170, y2: 210 };
    const outside = note("outside", 300, 110);
    const board = followTargets([frame, { ...a, frameId: "f" }, { ...note("b", 0, 90), frameId: "f" },
      { ...edge, frameId: "f", connector: { from: "b", to: "a", route: "straight", heads: "both" } }, outside]);
    const plan = planInsertStep(board, "edge", box, true);
    expect(plan.error).toBe("");
    expect(plan.axis).toBe("y");
    expect(itemBBox(plan.items[0]).maxY).toBeGreaterThan(210);
    expect(itemBBox(plan.items[2]).minY).toBeGreaterThan(itemBBox(plan.step!).maxY);
    expect(plan.items.find(it => it.id === "outside")).toBe(outside);
    expect(plan.items.filter(isConnector)).toMatchObject([
      { frameId: "f", connector: { from: "b", to: "step", heads: "both" } },
      { frameId: "f", connector: { from: "step", to: "a", heads: "both" } },
    ]);
  });

  it("leaves locked anchors in place and refuses a blocked or protected gap", () => {
    const fixed = { ...b, locked: true as const };
    expect(planInsertStep([a, fixed, edge], "edge", box).items[1]).toBe(fixed);
    for (const board of [
      followTargets([a, { ...fixed, x: 120 }, edge, note("other", 700)]),
      [a, b, edge, { ...note("hidden", 255), hidden: true as const }],
      [a, b, edge, { ...note("fixed", 255), locked: true as const }],
      followTargets([a, note("b", 120), edge, { ...note("fixed", 340), locked: true as const }]),
    ]) {
      const plan = planInsertStep(board, "edge", box, true);
      expect(plan.items).toBe(board);
      expect(plan.error).toMatch(/locked|hidden|overlap|space|room|blocked/i);
    }
  });

  it("protects artwork from both rerouted curves, even when the new box fits", () => {
    const line = { ...edge, connector: { ...edge.connector, label: undefined } };
    for (const x of [145, 415]) {
      const blocker = { ...note("pin", x, 10), w: 40, h: 20, locked: true as const };
      const board = followTargets([a, b, line, blocker]);
      const plan = planInsertStep(board, "edge", box);
      expect(plan.items).toBe(board);
      expect(plan.error).toMatch(/overlap|blocked/i);
    }
  });

  it("allows a clear gap inside the bounds of an unrelated elbow without touching its path", () => {
    const diagonal: Connected = { ...edge, id: "other", x1: 200, y1: -120, x2: 700, y2: 120,
      connector: { route: "elbow", heads: "end" } };
    const board = followTargets([a, b, edge, diagonal]);
    const plan = planInsertStep(board, "edge", box);
    expect(plan.error).toBe("");
    expect(plan.step).toBeDefined();
    expect(plan.items.find(it => it.id === "other")).toBe(diagonal);
  });

  it("leaves an unrelated locked elbow on its exact route when a new step would divert it", () => {
    const protectedLine: Connected = { ...edge, id: "locked", locked: true,
      x1: 150, y1: 40, x2: 450, y2: 40, connector: { route: "elbow", heads: "none" }, kind: "line" };
    const board = followTargets([a, b, edge, protectedLine]);
    const plan = planInsertStep(board, edge.id, box);
    expect(plan.items).toBe(board);
    expect(plan.error).toMatch(/locked/i);
  });

  it("uses the shared group outline without moving a protected member", () => {
    const board = followTargets([{ ...a, groupId: "g" }, { ...note("sibling", 110), groupId: "g", locked: true }, b, edge]);
    const plan = planInsertStep(board, edge.id, box);
    expect(plan.error).toBe("");
    expect(plan.items[1]).toBe(board[1]);
    expect(plan.items.filter(isConnector)[0]).toMatchObject({ x1: 210, connector: { from: "a" } });
  });

  it("cannot assign a step to a vacated frame during Make Room", () => {
    const frame: ShapeItem = { ...box, id: "f", frame: "Plan", label: undefined, x1: 176, y1: 8, x2: 216, y2: 92 };
    const board = followTargets([a, note("b", 120), edge, frame]);
    const plan = planInsertStep(board, edge.id, box, true);
    expect(plan.items).toBe(board);
    expect(plan.error).toMatch(/frame/i);
  });

  it("refuses stale, unbound, grouped, panel and hidden links instead of damaging relationships", () => {
    const boards: Item[][] = [
      [a, b], [a, edge], [a, b, { ...edge, locked: true }], [a, b, { ...edge, hidden: true }],
      [a, b, { ...edge, connector: { ...edge.connector, from: undefined } }],
      [a, b, { ...edge, connector: { ...edge.connector, to: "a" } }],
      [a, b, { ...edge, groupId: "group" }], [a, b, { ...edge, panelId: "panel" }],
      [{ ...a, groupId: "both" }, { ...b, groupId: "both" }, edge],
      [a, { ...b, hidden: true }, edge], [a, { ...b, panelId: "panel" }, edge],
    ];
    for (const board of boards) {
      const plan = planInsertStep(board, "edge", box, true);
      expect(plan.items).toBe(board);
      expect(plan.error).toBeTruthy();
    }
  });
});
