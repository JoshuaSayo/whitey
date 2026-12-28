import { describe, expect, it } from "vitest";
import { itemBBox } from "./geometry";
import { addCards, inDoneColumn, taskColumns, todoColumn } from "./task-board";
import { buildTemplate } from "./templates";
import type { Item, ShapeItem } from "./types";

const options = { center: { x: 0, y: 0 }, color: "#fff1a6", hand: false, measure: () => 50 };

describe("Task board", () => {
  it("follows the Hand-drawn switch", () => {
    const boxes = (hand: boolean) => buildTemplate("tasks", hand).items.filter((i): i is ShapeItem => i.type === "shape");
    expect(boxes(false).some((b) => b.sketch)).toBe(false);
    expect(boxes(true).every((b) => b.sketch)).toBe(true);
    expect(buildTemplate("tasks", true).items.filter((i) => i.type === "note")).toHaveLength(4);
  });

  it("adds cards under what is in To do and makes the columns longer together", () => {
    const board = buildTemplate("tasks").items;
    const { items, notes, column } = addCards(board, ["a", "b", "c", "d", "e"], options);
    const old = board.filter((i) => i.type === "note").slice(0, 2).map(itemBBox);
    expect(notes[0].y).toBeGreaterThan(old[1].maxY);
    notes.forEach((n, i) => { if (i) expect(n.y).toBeGreaterThan(notes[i - 1].y + notes[i - 1].h); });
    const boxes = items.filter((i): i is ShapeItem => i.type === "shape");
    expect(new Set(boxes.map((b) => b.y2)).size).toBe(1);
    expect(column.y2).toBeGreaterThan(notes[4].y + notes[4].h);
    expect(boxes[0].y1).toBe((board[0] as ShapeItem).y1);
    expect(items).toHaveLength(board.length + 5);
  });

  it("finds a renamed style of title, a moved or larger column, and the closest of two", () => {
    const [box, title] = taskColumns(0, 0, false) as [ShapeItem, Item];
    const big: ShapeItem = { ...box, id: "big", x1: 5000, x2: 5600, y2: 1120 };
    const named: Item = { ...title, id: "named", x: 5040, text: "TO-DO:" } as Item;
    expect(todoColumn([box, title, big, named], { x: 5200, y: 0 })?.id).toBe("big");
    const { notes } = addCards([box, title, big, named], ["x"], { ...options, center: { x: 5200, y: 0 } });
    expect(notes[0]).toMatchObject({ x: 5040, w: 520, fontSize: 36 });
    expect(todoColumn([box, { ...title, text: "Groceries" } as Item], { x: 0, y: 0 })).toBeUndefined();
    expect(todoColumn([{ ...box, label: "To do" }], { x: 0, y: 0 })?.id).toBe(box.id);
  });

  it("makes the columns in a clear space on a board without them", () => {
    const wall: Item = { ...(taskColumns(-600, -400, false)[0] as ShapeItem), id: "wall", x2: 700, y2: 500 };
    const { items, notes } = addCards([wall], ["a"], options);
    expect(items.filter((i) => i.type === "text").map((i) => (i as any).text)).toEqual(["To do", "Doing", "Done"]);
    expect(itemBBox(items[1]).minY).toBeGreaterThan(500);
    expect(todoColumn(items, notes[0])?.id).toBe(items[1].id);
    expect(inDoneColumn(items)(notes[0])).toBe(false);
    expect(inDoneColumn(items)({ ...notes[0], x: notes[0].x + 660 })).toBe(true);
  });
});
