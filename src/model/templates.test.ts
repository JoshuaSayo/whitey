import { describe, expect, it } from "vitest";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { History } from "./history";
import { TEMPLATES, buildTemplate, templateById, type TemplateId } from "./templates";
import type { Item } from "./types";

describe("board templates", () => {
  it("has a blank board first, and every template has a name and a tab name", () => {
    expect(TEMPLATES[0].id).toBe("blank");
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    for (const t of TEMPLATES) {
      expect(t.name.length).toBeGreaterThan(0);
      expect(t.tabName.length).toBeGreaterThan(0);
      expect(templateById(t.id)).toBe(t);
    }
    expect(templateById("nope")).toBeUndefined();
  });

  it("starts the blank board empty, on the usual paper", () => {
    const b = buildTemplate("blank");
    expect(b.items).toEqual([]);
    expect(b.spots).toEqual([]);
    expect(b.look).toEqual({ pattern: "dots", paper: "cream" });
    expect(b.focus).toBeNull();
  });

  it.each(TEMPLATES.filter((t) => t.id !== "blank").map((t) => t.id))("builds %s as a board that saves and loads unchanged", (id: TemplateId) => {
    const b = buildTemplate(id);
    expect(b.items.length).toBeGreaterThan(5);
    expect(new Set(b.items.map((i) => i.id)).size).toBe(b.items.length);
    expect(b.focus).not.toBeNull();
    const doc = { ...createDocument(), items: b.items, look: b.look, spots: b.spots };
    const res = parseDocument(serializeDocument(doc));
    expect(res.droppedItems).toBe(0);
    expect(res.doc.items).toEqual(b.items);
    expect(res.doc.spots ?? []).toEqual(b.spots);
  });

  it("gives every new board its own ids", () => {
    const a = buildTemplate("story").items.map((i) => i.id);
    const b = new Set(buildTemplate("story").items.map((i) => i.id));
    expect(a.some((id) => b.has(id))).toBe(false);
  });

  it("starts the webtoon strip 800 wide, at the top", () => {
    const b = buildTemplate("webtoon");
    const panels = b.items.filter((i): i is Extract<Item, { type: "shape" }> => i.type === "shape" && i.kind === "rect" && i.width === 3);
    expect(Math.min(...panels.map((p) => p.x1))).toBe(-400);
    expect(Math.max(...panels.map((p) => p.x2))).toBe(400);
    expect(b.focus!.minY).toBeLessThan(Math.min(...panels.map((p) => p.y1)));
    expect(b.look).toEqual({ pattern: "plain", paper: "white" });
  });
});

describe("undo kept per tab", () => {
  const entry = (label: string) => ({ label, before: [], after: [{ id: label } as unknown as Item], selectionBefore: [], selectionAfter: [] });

  it("saves and restores undo and redo steps", () => {
    const h = new History(5);
    h.push(entry("a"));
    h.push(entry("b"));
    h.push(entry("c"));
    h.undo();
    const saved = h.save();
    h.clear();
    expect(h.canUndo).toBe(false);
    h.restore(saved);
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(true);
    expect(h.redo()?.label).toBe("c");
    expect(h.undo()?.label).toBe("c");
    expect(h.undo()?.label).toBe("b");
  });

  it("is not changed by later steps in the same history", () => {
    const h = new History(5);
    h.push(entry("a"));
    const saved = h.save();
    h.push(entry("b"));
    h.restore(saved);
    expect(h.undo()?.label).toBe("a");
    expect(h.canUndo).toBe(false);
  });
});
