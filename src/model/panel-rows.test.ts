import { describe, expect, it } from "vitest";
import { makeFrame } from "./board-frames";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { itemBBox } from "./geometry";
import { insidePanel, panelBox } from "./masks";
import { addRow, PANEL_ROWS, ROW_WIDTH, rowHeight } from "./panel-rows";
import { asPanel, episode } from "./panels";
import { buildTemplate } from "./templates";
import type { Item, NoteItem, ShapeItem } from "./types";

const view = { minX: -600, minY: -400, maxX: 600, maxY: 400 };
const row = (id: string) => PANEL_ROWS.find((r) => r.id === id)!;
const shape = (id: string, x1: number, y1: number, x2: number, y2: number, more: Partial<ShapeItem> = {}): ShapeItem => ({
  id, type: "shape", kind: "rect", x1, y1, x2, y2, color: "#123456", width: 4, fill: false, ...more,
});
const note = (id: string, x: number, y: number, w: number, h: number): NoteItem => ({
  id, type: "note", x, y, w, h, text: "caption", color: "#ffeeaa", fontSize: 18,
});
const top = (items: readonly Item[]) => Math.min(...items.map((p) => panelBox(p as any).y));

describe("ready-made rows", () => {
  it.each(PANEL_ROWS.map((r) => [r.name, r] as const))("%s fills the strip with separate panels that survive a save", (_name, r) => {
    const { items, added } = addRow([], r, view);
    const xs = r.panels.flat().map(([x]) => x);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, ROW_WIDTH]);
    expect(added).toHaveLength(r.panels.length);
    // No point of the row belongs to two panels.
    for (let x = -390; x < 400; x += 20)
      for (let y = 0; y < rowHeight(r); y += 20)
        expect(added.filter((p) => insidePanel(p, { x, y: top(added) + y })).length).toBeLessThan(2);
    const { doc, droppedItems } = parseDocument(serializeDocument({ ...createDocument(), items: [...items] }));
    expect(droppedItems).toBe(0);
    expect(doc.items.map((i) => (i as ShapeItem).panel?.outline?.length)).toEqual(added.map((p) => p.panel.outline?.length));
  });

  it("starts in the middle of the view, then stacks each row below the last", () => {
    const one = addRow([], row("wide"), view);
    expect(one.first).toBe(true);
    expect(one.added[0]).toMatchObject({ x1: -400, x2: 400, y1: -225, y2: 225 });
    const two = addRow(one.items, row("big-right"), view);
    expect(two.first).toBe(false);
    expect(top(two.added)).toBe(225 + 160);
    const three = addRow(two.items, row("two"), view);
    expect(top(three.added)).toBe(385 + 620 + 160);
    expect(episode(three.items).panels).toHaveLength(6);
  });

  it("copies the width and the border of the strip", () => {
    const mine = asPanel(shape("p", 100, 0, 500, 300, { panel: { radius: 12 } }));
    const { added } = addRow([mine], row("two"), view);
    expect(added[0]).toMatchObject({ x1: 100, y1: 380, y2: 590, color: "#123456", width: 4, panel: { radius: 12 } });
    expect(added[1].x2).toBe(500);
  });

  it("continues the selected strip, else the newest one in view, and a drag goes where it is dropped", () => {
    const left = asPanel(shape("l", -400, 0, 0, 100));
    const right = asPanel(shape("r", 5000, 0, 5400, 900));
    const art = { ...note("a", 5050, 50, 90, 90), panelId: "r" };
    const items = [left, right, art];
    expect(addRow(items, row("wide"), view).added[0].x1).toBe(-400);
    for (const id of ["r", "a"])
      expect(addRow(items, row("wide"), view, { selected: new Set([id]) }).added[0]).toMatchObject({ x1: 5000, y1: 980 });
    expect(addRow(items, row("wide"), { minX: 0, minY: 3000, maxX: 100, maxY: 3100 }).added[0].x1).toBe(5000);
    const { added } = addRow(items, row("wide"), view, { at: { x: 1000, y: 2000 } });
    expect(panelBox(added[0])).toEqual({ x: 800, y: 1887.5, w: 400, h: 225 });
  });

  it("steps past a caption under the strip, but not past hidden or clipped things", () => {
    const p = asPanel(shape("p", 0, 0, 800, 100));
    const caption = note("n", 100, 200, 200, 150);
    expect(top(addRow([p, caption], row("wide"), view).added)).toBe(350 + 160);
    expect(top(addRow([p, { ...caption, hidden: true }], row("wide"), view).added)).toBe(260);
    expect(top(addRow([p, { ...caption, panelId: "p" }], row("wide"), view).added)).toBe(260);
  });

  it("grows the template's dashed border and a frame around the new row", () => {
    const items = buildTemplate("webtoon").items;
    const border = items.find((i): i is ShapeItem => i.type === "shape" && !!i.dash)!;
    const result = addRow(items, row("wide"), view);
    const b = result.items.find((i) => i.id === border.id) as ShapeItem;
    expect(b.y1).toBe(border.y1);
    expect(b.y2 - result.added[0].y2).toBeCloseTo(40);
    expect(items).toContain(border);

    const p = asPanel(shape("p", 0, 0, 800, 100));
    const frame = makeFrame(itemBBox(p), "Page");
    const framed = addRow([frame, p], row("wide"), view);
    expect(framed.added[0].frameId).toBe(frame.id);
    expect(itemBBox(framed.items[0]).maxY).toBeGreaterThan(itemBBox(framed.added[0]).maxY);
    expect(addRow([{ ...frame, locked: true }, p], row("wide"), view).items[0]).toMatchObject({ y2: frame.y2, locked: true });
  });
});
