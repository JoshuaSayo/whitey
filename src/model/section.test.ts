import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isBoardFrame, makeFrame, orderedFrames } from "./board-frames";
import { followTargets, isConnector } from "./connectors";
import { createDocument, parseDocument } from "./document";
import { lettering } from "./lettering";
import { parseClip, serializeClip, translateAll, withNewIds } from "./paste";
import { planSection, sectionDocument } from "./section";
import { frameState, type Item, type NoteItem, type StrokeItem } from "./types";

const frame = (id: string, name = id, x = 0) => ({
  ...makeFrame({ minX: x, minY: 0, maxX: x + 200, maxY: 200 }, name, 0), id,
});
const note = (id: string, rest: Partial<NoteItem> = {}): NoteItem => ({
  id, type: "note", x: 25, y: 30, w: 100, h: 70, text: id, fontSize: 16, color: "#ffffaa", ...rest,
});
const ink = (id: string, rest: Partial<StrokeItem> = {}): StrokeItem => ({
  id, type: "stroke", points: [15, 15, .3, 18, 19, .7], color: "#222222", width: 3, pressure: true, ...rest,
});
const ids = (...values: string[]) => new Set(values);
const example = (name: string) => parseDocument(readFileSync("website/boards/Whitey-" + name + ".whitey", "utf8")).doc;
const jump = (id: string) => ({ kind: "frame" as const, id });

describe("editable sections", () => {
  const night = example("Night-Class");
  const destinations = ["source", "rings", "angle"];

  it.each([13, 15, 47, 49, 39, 41, 73, 75].map((count, bits) => ({ count, bits })))(
    "Night Class choice $bits keeps $count items and only its own destinations after two placements",
    ({ count, bits }) => {
      const frames = new Set(destinations.filter((_, index) => bits & (1 << index)));
      const result = planSection(night.items, ids("plan"), { frames });
      expect(Object.fromEntries(result.targets.map(t => [t.id, t.count]))).toEqual({ source: 2, rings: 34, angle: 26 });
      expect(result.items).toHaveLength(count);
      expect(result.keptLinks).toBe(frames.size);
      expect(result.droppedLinks).toBe(3 - frames.size);
      expect(new Set(result.items.flatMap(i => i.jump ? [i.jump.id] : []))).toEqual(frames);
      const clip = parseClip(serializeClip(result.items))!;
      const seen = new Set(night.items.map(i => i.id));
      for (const offset of [100, 300]) {
        const copy = translateAll(withNewIds(clip), offset, offset);
        const targets = new Set(copy.filter(isBoardFrame).map(f => f.id));
        expect(copy.filter(i => i.jump)).toHaveLength(frames.size);
        for (const i of copy) {
          expect(seen.has(i.id)).toBe(false);
          seen.add(i.id);
          if (i.jump) expect(targets.has(i.jump.id)).toBe(true);
          if (i.frameId) expect(targets.has(i.frameId)).toBe(true);
        }
      }
      expect(night.items.filter(i => i.jump)).toHaveLength(3);
    },
  );

  it("keeps the three Paper Flight arrows attached to the copied steps", () => {
    const plan = planSection(example("Paper-Flight").items, ids("plan"));
    const placed = withNewIds(plan.items);
    const arrows = placed.filter(isConnector);
    expect(placed).toHaveLength(13);
    expect(placed.filter(i => i.type === "stroke")).toHaveLength(4);
    expect(arrows).toHaveLength(3);
    const steps = new Set(placed.map(i => i.id));
    for (const { connector } of arrows) {
      expect(steps.has(connector.from!)).toBe(true);
      expect(steps.has(connector.to!)).toBe(true);
    }
    const before = arrows[0];
    const moved = followTargets(placed.map(i => i.id === before.connector.from ? translateAll([i], 140, 0)[0] : i));
    expect(moved.find(i => i.id === before.id)).not.toMatchObject({ x1: before.x1, y1: before.y1 });
  });

  it("deduplicates by frame ID and handles cycles without following transitive or private links", () => {
    const items = [
      frame("a"), frame("b", "Twins"), frame("c", "Twins"), frame("d"),
      note("self", { frameId: "a", jump: jump("a") }),
      note("first", { frameId: "a", jump: jump("b") }),
      note("second", { frameId: "a", jump: jump("b") }),
      note("third", { frameId: "a", jump: jump("c") }),
      note("cross", { frameId: "a", jump: { ...jump("d"), board: "private" } }),
      note("spot", { frameId: "a", jump: { kind: "spot", id: "private" } }),
      note("cycle", { frameId: "b", jump: jump("a") }),
      note("next", { frameId: "b", jump: jump("d") }),
    ];
    const before = JSON.stringify(items);
    const plan = planSection(items, ids("a"), { frames: ids("b", "d") });
    expect(plan.targets).toEqual(planSection(items, ids("a")).targets);
    expect(new Set(plan.targets.map(t => t.name)).size).toBe(2);
    expect(plan.targets.map(t => t.id).sort()).toEqual(["b", "c"]);
    expect(plan.items.filter(isBoardFrame).map(f => f.id)).toEqual(["a", "b"]);
    expect([plan.keptLinks, plan.droppedLinks]).toEqual([4, 4]);
    expect(serializeClip(plan.items)).not.toContain("private");
    expect(JSON.stringify(items)).toBe(before);
  });

  it("offers eligible ink per included frame, preserves pressure and locked members outside it", () => {
    const items = [
      frame("a"), frame("b", "B", 300), note("to", { frameId: "a", jump: jump("b") }),
      ink("near"), ink("other", { points: [355, 45, .2, 367, 50, .8] }),
      ink("outside", { frameId: "a", locked: true, points: [160, 15, .3, 230, 19, .7] }),
      ink("fixed", { locked: true }), ink("group", { groupId: "g" }),
      ink("hidden", { hidden: true }), ink("belongs", { frameId: "b" }),
    ];
    const initial = planSection(items, ids("a"));
    expect(initial.loose.map(i => i.id)).toEqual(["near"]);
    expect(initial.outside).toBe(1);
    expect(initial.items.map(i => i.id)).toEqual(["a", "to", "outside"]);
    expect(initial.items[2].locked).toBe(true);
    const checked = planSection(items, ids("a"), { frames: ids("b"), loose: ids("other", "group", "fixed") });
    expect(checked.loose.map(i => i.id)).toEqual(["near", "other"]);
    expect(checked.items.map(i => i.id)).toEqual(["a", "b", "to", "other", "outside", "belongs"]);
    expect(checked.items[3]).toEqual({ ...items[4], frameId: "b" });
    expect(items[4].frameId).toBeUndefined();
  });

  it("omits tucked, hidden and folded branches even on a tab without rendering caches", () => {
    const items = [
      frame("a"), frame("b"), { ...frame("hidden"), hidden: true as const },
      note("bad", { frameId: "a", jump: jump("hidden") }),
      note("tucked", { frameId: "a", edge: "right", jump: jump("b") }),
      note("private", { frameId: "a", hidden: true, topic: { order: 0 } }),
      note("child", { topic: { order: 0, parent: "private" }, jump: jump("b") }),
      note("root", { frameId: "a", topic: { order: 0, folded: true } }),
      note("folded", { topic: { order: 0, parent: "root" }, jump: jump("b") }),
      note("visible", { frameId: "hidden", jump: jump("b") }),
    ];
    const plan = planSection(items, ids("a", "visible"));
    expect(plan.items.map(i => i.id)).toEqual(["a", "bad", "root"]);
    expect(plan.targets).toEqual([]);
    expect(plan.hidden).toBe(5);
    expect(plan.droppedLinks).toBe(1);
  });

  it("keeps a selected child clipped without its siblings, excluding entirely masked or hidden artwork", () => {
    const panel = { ...frame("panel"), frame: undefined, panel: { radius: 0 } };
    const items = [
      panel, ink("child", { panelId: panel.id }), ink("sibling", { panelId: panel.id }),
      ink("off", { panelId: panel.id, points: [330, 3, 1, 350, 4, 1] }),
    ];
    const result = planSection(items, ids("child"));
    expect(result.items.map(i => i.id)).toEqual(["panel", "child"]);
    expect(result.items[1][frameState]).toBe(panel);
    expect(result.cropped).toBe(true);
    const all = planSection(items, ids("panel"));
    expect(all.items.map(i => i.id)).toEqual(["panel", "child", "sibling"]);
    expect(all.hidden).toBe(1);
    expect(planSection([{ ...panel, hidden: true }, ...items.slice(1)], ids("child")).items).toEqual([]);
  });

  it("excludes files outside the actual panel shape while retaining visible edges and intentional bleed", () => {
    const base = { ...frame("panel"), frame: undefined, panel: { radius: 0 } };
    const asset = { id: "private", type: "image" as const, src: "a".repeat(64) + ".png",
      panelId: "panel", x: 3, y: 3, w: 16, h: 16 };
    const masks = [
      { ...base, kind: "ellipse" as const },
      { ...base, panel: { radius: 90 } },
      { ...base, rot: Math.PI / 4 },
      { ...base, panel: { radius: 0, outline: [{x:1,y:0},{x:1,y:1},{x:0,y:1}] } },
    ];
    for (const panel of masks) {
      const result = planSection([panel, asset, { ...asset, id: "across", x: -100, y: 93, w: 410 },
        { ...asset, id: "allowed", bleed: true }], ids("panel"));
      expect(result.items.map(i => i.id)).toEqual(["panel", "across", "allowed"]);
      expect(result.hidden).toBe(1);
    }
  });

  it("keeps the edge of a circle crop and a crossing stroke but drops fully masked corners", () => {
    const panel = { ...frame("panel"), frame: undefined, kind: "ellipse" as const, panel: { radius: 0 } };
    const asset = { id: "outside", type: "image" as const, src: "e".repeat(64) + ".png", panelId: panel.id,
      x: 0, y: 0, w: 31, h: 31, crop: { kind: "circle" as const, x: 0, y: 0, w: 1, h: 1 } };
    const items = [panel, asset, { ...asset, id: "edge", x: 8, y: 8 },
      ink("gap", { panelId: panel.id, points: [0,40,1, 40,0,1] }),
      ink("cross", { panelId: panel.id, points: [-5,100,1, 210,100,1] })];
    expect(planSection(items, ids(panel.id)).items.map(i => i.id)).toEqual(["panel", "edge", "cross"]);
  });

  it("keeps ownership when checking a legacy hidden frame for private children", () => {
    const items = [{ ...frame("a"), hidden: true as const }, note("private", { frameId: "a" }), note("public")];
    const clip = parseClip(JSON.stringify({ format: "whitey-clip", items }))!;
    expect(planSection(clip, ids(...items.map(i => i.id))).items.map(i => i.id)).toEqual(["public"]);
  });

  it("copies a selected topic or panel with its same-frame descendants, without their containing frame", () => {
    const items = [
      frame("a"), frame("b"), note("sibling", { frameId: "a" }),
      note("root", { frameId: "a", topic: { order: 0 } }),
      note("child", { frameId: "a", topic: { order: 0, parent: "root" } }),
      note("leaf", { frameId: "a", topic: { order: 0, parent: "child" } }),
      note("other", { frameId: "b", topic: { order: 1, parent: "root" } }),
      { ...frame("panel"), frame: undefined, frameId: "a", panel: { radius: 0 } },
      ink("mark", { panelId: "panel", frameId: "a" }),
      ink("elsewhere", { panelId: "panel", frameId: "b" }),
    ];
    const branch = planSection(items, ids("root")).items;
    expect(branch.map(i => i.id)).toEqual(["root", "child", "leaf"]);
    expect(branch.every(i => !i.frameId)).toBe(true);
    const panel = planSection(items, ids("panel")).items;
    expect(panel.map(i => i.id)).toEqual(["panel", "mark"]);
    expect(panel[1].frameId).toBeUndefined();
    expect(panel[1][frameState]).toBe(panel[0]);
  });

  it("detaches missing endpoints and topic parents without importing the rest of the graph", () => {
    const items: Item[] = [
      note("root", { topic: { order: 0 } }), note("leaf", { topic: { parent: "root", order: 0 } }),
      { id: "edge", type: "shape", kind: "arrow", x1: 20, y1: 20, x2: 220, y2: 150, color: "#222222",
        fill: false, width: 2, connector: { from: "leaf", to: "root", route: "straight", heads: "end" } },
    ];
    const result = planSection(items, ids("leaf", "edge"));
    expect(result.items.map(i => i.id)).toEqual(["leaf", "edge"]);
    const [leaf, edge] = result.items;
    expect(leaf.type === "note" && leaf.topic?.parent).toBeUndefined();
    expect(isConnector(edge) && edge.connector.from).toBe("leaf");
    expect(isConnector(edge) && edge.connector.to).toBeUndefined();
  });

  it("makes an independent, format-compatible handoff with the same paper and frame order", () => {
    const doc = createDocument(new Date(0));
    doc.items = [
      { ...frame("a"), frameOrder: 0 }, { ...frame("b"), frameOrder: 1 },
      note("first", { frameId: "a", jump: jump("b") }),
      { id: "balloon", type: "text", frameId: "a", x: 20, y: 20, w: 55, h: 30, text: "Hi", color: "#000000",
        fontSize: 16, letter: { ...lettering(), cue: "private-script" } },
      { id: "image", type: "image", src: "a".repeat(64) + ".png", frameId: "a", x: 10, y: 10, w: 100, h: 70,
        crop: { kind: "box", x: 0, y: 0, w: .5, h: 1 } },
      note("private-note"),
    ];
    doc.spots = [{ id: "spot", name: "private-place", x: 0, y: 0, zoom: 1 }];
    doc.assets = { other: "private-image" };
    doc.fonts = { other: "private-font" };
    doc.look = { paper: "mint", pattern: "lines" };
    const plan = planSection(doc.items, ids("a"), { frames: ids("b") });
    expect(plan.cropped).toBe(true);
    const view = { x: 1, y: 2, zoom: .5 };
    const file = sectionDocument(doc, plan.items, view);
    const encoded = JSON.stringify(file);
    expect(encoded).not.toContain("private");
    expect(file.meta.created).not.toBe(doc.meta.created);
    const { doc: reopened, droppedItems } = parseDocument(encoded);
    expect(droppedItems).toBe(0);
    expect(reopened.items).toHaveLength(5);
    expect(reopened.look).toEqual(doc.look);
    expect(reopened.view).toEqual(view);
    expect(orderedFrames(reopened.items).map(i => i.frame)).toEqual(["a", "b"]);
    expect(reopened.items.some(i => doc.items.some(old => old.id === i.id))).toBe(false);
    expect(reopened.items.find(i => i.jump)?.jump?.id).toBe(orderedFrames(reopened.items)[1].id);
  });
});
