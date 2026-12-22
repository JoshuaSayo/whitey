import { expect, it } from "vitest";
import type { NoteItem } from "../model/types";
import { Editor } from "./editor";

const note = (id: string, x = 0): NoteItem => ({
  id, type: "note", x, y: 0, w: 100, h: 80, text: id, color: "#ffeaa8", fontSize: 20,
});
function board() {
  const ed = new Editor();
  ed.load([note("a"), note("b", 200)], { x: 0, y: 0, zoom: 1 });
  ed.setTool("lasso");
  return ed;
}

it("an action that changes nothing adds no Undo step and keeps Redo", () => {
  const ed = board();
  ed.commit([...ed.items, note("c", 400)], "Add");
  ed.undo();
  for (const run of [
    () => ed.duplicateSelection(), () => ed.bringSelectionToFront(), () => ed.sendSelectionToBack(),
    () => { ed.select(["b"]); ed.bringSelectionToFront(); },
    () => { ed.select(["a"]); ed.sendSelectionToBack(); },
  ]) {
    run();
    expect(ed.canUndo).toBe(false);
    expect(ed.canRedo).toBe(true);
  }
  ed.redo();
  expect(ed.items.map(i => i.id)).toEqual(["a", "b", "c"]);
});

it("an edit during a drag ends the drag, so each Undo goes back one step", () => {
  const ed = board();
  const start = ed.items;
  const moveTo = (x: number) => ed.updateTransient(ed.items.map(i => i.id === "a" ? note("a", x) : i));
  const x = () => (ed.items.find(i => i.id === "a") as NoteItem).x;
  ed.beginTransient();
  moveTo(30);
  ed.commit([...ed.items, note("pasted", 400)], "Paste");
  moveTo(90); // The finger is still down.
  ed.endTransient("Move");
  expect(x()).toBe(30);
  expect(ed.items).toHaveLength(3);
  ed.undo();
  expect(ed.items.map(i => i.id)).toEqual(["a", "b"]);
  expect(x()).toBe(30);
  ed.undo();
  expect(ed.items).toBe(start);
  expect(ed.canUndo).toBe(false);
});

it("cancelling a drag keeps something pasted while it was held", () => {
  const ed = board();
  ed.beginTransient();
  ed.updateTransient([note("a", 50), ed.items[1]]);
  ed.commit([...ed.items, note("pasted", 400)], "Paste");
  ed.cancelTransient();
  expect(ed.items.some(i => i.id === "pasted")).toBe(true);
});

it("Undo brings back a removed Spot and the old background, and naming a new Spot is one step", () => {
  const ed = board();
  const spot = { id: "s", name: "Spot 1", x: 0, y: 0, zoom: 1 };
  ed.setSpots([spot]);
  ed.setSpots([{ ...spot, name: "Chapter 1" }], true);
  ed.setSpots([]);
  ed.setLook({ paper: "mint" });
  ed.setLook({ paper: "mint" });
  ed.setSpots([]);
  ed.undo();
  expect(ed.look.paper).toBe("cream");
  ed.undo();
  expect(ed.spots.map(s => s.name)).toEqual(["Chapter 1"]);
  ed.undo();
  expect(ed.spots).toEqual([]);
  expect(ed.canUndo).toBe(false);
  ed.redo();
  expect(ed.spots.map(s => s.name)).toEqual(["Chapter 1"]);
});
