import { describe, expect, it } from "vitest";
import { Editor } from "../editor/editor";
import { followTargets } from "./connectors";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { isPickable, visibleItems } from "./geometry";
import { arrangeMap, branchIds, isIdea, mapLinks, newMap, openAncestors, reconcileMap, topicIndex, type Idea } from "./mindmap";
import { asOutline, importOutline, insertIdea, outlineRows } from "./outline";
import { parseClip, serializeClip, withNewIds } from "./paste";
import { branchState, type Item } from "./types";

const colors = ["#26262e", "#d9435a", "#2e7bd6", "#7b5bd5"];
const root = newMap({ x: 200, y: 250 }, 1, "#ffe785");
const text = "- Story\n  - Station\n    - Ticket\n    - Letter\n  - Lake\n  - Home";
const ideas = importOutline([root], root, text, colors).filter(isIdea);
const [story, station, ticket, letter, lake] = ideas;
const folded: Idea = { ...station, topic: { ...station.topic, folded: true } };

describe("mind maps", () => {
  it("migrates a format 8 board without guessing relationships", () => {
    const old = { ...createDocument(), version: 8, items: [{ ...root, topic: undefined }] };
    const loaded = parseDocument(JSON.stringify(old));
    expect(loaded.migratedFrom).toBe(8);
    expect(loaded.doc.version).toBe(28);
    expect(loaded.doc.items).toEqual(old.items);
    expect(JSON.stringify(loaded.doc.items)).not.toContain("topic");
  });

  it("preserves outline order regardless of z-order, and assigns branch colors", () => {
    expect(asOutline([...ideas].reverse(), story)).toBe(text);
    expect(ticket.color).toEqual(station.color);
    expect(lake.color).not.toEqual(station.color);
    expect(asOutline(ideas, station)).toBe("- Station\n  - Ticket\n  - Letter");
    expect(root.text).toBe("");
    const next = insertIdea(ideas, ticket, true, colors);
    expect(topicIndex(next.items).children.get(station.id)?.map(n => n.id)).toEqual([ticket.id, next.added.id, letter.id]);
    expect(asOutline(ideas, story)).toBe(text);
  });

  it("accepts mixed lists without replacing an existing title and rejects partial imports", () => {
    const parsed = importOutline(ideas, lake, "1. Birds\r\n\t• Swallow\n\n2. Shore", colors);
    expect(asOutline(parsed, lake)).toBe("- Lake\n  - Birds\n    - Swallow\n  - Shore");
    expect(outlineRows("a\n  * b\n    - c\n  + d").map(r => r.parent)).toEqual([-1, 0, 1, 0]);
    expect(() => outlineRows("- item\n".repeat(501))).toThrow(/500/);
    expect(() => outlineRows("a".repeat(100001))).toThrow();
    expect(() => outlineRows("  ")).toThrow();
  });

  for (const mode of ["balanced", "right", "down", "free"] as const) {
    it("arranges " + mode + " without moving the root or crossing other maps", () => {
      const other = newMap({ x: -1000, y: 20 }, 1, "#ffe785");
      const result = arrangeMap([...ideas, other], station, mode).filter(isIdea);
      expect(result[0]).toMatchObject({ x: story.x, y: story.y, topic: { layout: mode } });
      expect(result.at(-1)).toBe(other);
      if (mode === "free") return expect(result[1]).toBe(station);
      expect(mapLinks(result)).toHaveLength(ideas.length - 1);
      for (const [i, a] of result.entries()) for (const b of result.slice(i + 1, -1)) {
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      }
      if (mode === "balanced") expect(result[4].x).toBeLessThan(story.x);
      if (mode === "down") expect(result[4].y).toBeGreaterThan(story.y);
    });
  }

  it("folding survives reload and leaves the layer eye independent", () => {
    const raw = [story, folded, ticket, { ...letter, hidden: true as const }, lake];
    const items = reconcileMap(raw);
    expect(items[1][branchState]).toBe(2);
    expect(visibleItems(items).length).toBe(3);
    expect(mapLinks(items)).toHaveLength(2);
    expect(isPickable(items[2])).toBe(false);
    const saved = serializeDocument({ ...createDocument(), items: [...items] });
    expect(saved).not.toContain("branchState");
    const loaded = parseDocument(saved).doc.items;
    expect(loaded[2][branchState]).toBe(-1);
    const shown = reconcileMap(openAncestors(loaded, ticket.id));
    expect(isPickable(shown[2])).toBe(true);
    expect(isPickable(shown[3])).toBe(false);
    expect(reconcileMap(shown)).toBe(shown);
  });

  it("copies fresh parent IDs and detaches a partial branch, including after deletion and undo", () => {
    const ed = new Editor();
    ed.load([story, folded, ticket, letter, lake], { x: 0, y: 0, zoom: 1 });
    ed.select([station.id]);
    const branch = branchIds(ed.items, ed.selection);
    const copy = withNewIds(parseClip(serializeClip(ed.items.filter(i => branch.has(i.id))))!).filter(isIdea);
    expect(copy[0].topic.parent).toBeUndefined();
    expect(copy[1].topic.parent).toBe(copy[0].id);
    ed.deleteSelection();
    expect(ed.items).toEqual([story, lake]);
    ed.undo();
    expect(ed.items).toHaveLength(5);
    expect(ed.items[2][branchState]).toBe(-1);
    ed.duplicateSelection();
    expect(ed.items).toHaveLength(8);
    expect(ed.selection.size).toBe(1);
  });

  it("repairs cyclic, missing and malformed parent data safely", () => {
    const bad = [
      { ...story, topic: { parent: ticket.id, order: 0 } }, station, ticket,
      { ...lake, topic: { parent: "missing", order: 0 } }, { ...letter, topic: { order: -1 } },
    ];
    const loaded = parseDocument(JSON.stringify({ ...createDocument(), items: bad })).doc.items;
    expect(loaded.filter(isIdea)).toHaveLength(4);
    expect(mapLinks(loaded)).toHaveLength(2);
    expect(topicIndex(loaded).root(lake).id).toBe(lake.id);
    expect(reconcileMap(loaded)).toBe(loaded);
  });

  it("hides external connectors to a folded descendant and restores the endpoint", () => {
    const link: Item = { type: "shape", kind: "line", id: "edge", color: "#334466", width: 3, fill: false,
      x1: 0, x2: 20, y1: 0, y2: 20, connector: { from: ticket.id, route: "straight", heads: "none" } };
    const closed = followTargets([story, folded, ticket, link]);
    expect(visibleItems(closed)).toHaveLength(2);
    const opened = followTargets(openAncestors(closed, ticket.id));
    expect(visibleItems(opened)).toHaveLength(4);
    expect(opened[3]).toMatchObject({ connector: { from: ticket.id } });
  });
});
