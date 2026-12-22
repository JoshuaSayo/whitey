import { expect, it } from "vitest";
import { makeFrame } from "./board-frames";
import { followTargets } from "./connectors";
import { frameContents } from "./frame-contents";
import type { Item, NoteItem, StrokeItem } from "./types";

const frame = { ...makeFrame({minX: 0, minY: 0, maxX: 200, maxY: 250}, "Page", 0), id: "page" };
const ink = (id: string, patch: Partial<StrokeItem> = {}): StrokeItem => ({
  id, type: "stroke", color: "#444444", width: 2, pressure: false, points: [40, 60, .5, 65, 92, .5], ...patch,
});
const note = (id: string, patch: Partial<NoteItem> = {}): NoteItem => ({
  id, type: "note", text: id, color: "#ffd555", x: 10, y: 70, w: 50, h: 50, fontSize: 16, ...patch,
});
const ids = (items: readonly Item[]) => items.map(i => i.id);

it("uses the inset PDF sheet and separates edge clipping from work wholly off that sheet", () => {
  const items: Item[] = [
    frame,
    {type: "image", id: "scan", frameId: "page", src: "sheet.jpg", x: 12, y: 44, w: 176, h: 194},
    ink("line", {frameId: "page"}),
    ink("part", {frameId: "page", points: [5, 65, .4, 40, 65, .5]}),
    note("above", {frameId: "page", x: 35, y: 10, h: 22}),
    note("below", {frameId: "page", y: 360}),
  ];
  const review = frameContents(items, "page")!;
  expect(review.box).toEqual({minX: 12, minY: 44, maxX: 188, maxY: 238});
  expect(ids(review.moving)).toEqual(["scan", "line", "part", "above", "below"]);
  expect(ids(review.printing)).toEqual(["scan", "line", "part"]);
  expect(review.clipped).toBe(1);
  expect(review.next).toBe(items);
});

it("attaches only chosen independent ink, preserving identities, order and unowned private work", () => {
  const items: Item[] = [
    frame, { ...frame, id: "other" }, note("personal"), note("away", { x: 400 }),
    ink("pen"), ink("highlighter", { highlight: true }), ink("other-page", { frameId: "other" }),
    ink("grouped", {groupId: "g"}), ink("locked", {locked: true}), ink("secret", {hidden: true}),
    ink("distant", {points: [310, 60, .5, 400, 66, .5]}),
  ];
  const choices = new Set(ids(items));
  choices.delete("pen");
  const review = frameContents(items, "page", choices)!;
  expect(ids(review.loose)).toEqual(["pen", "highlighter"]);
  expect(review.looseText).toBe(1);
  expect(ids(review.moving)).toEqual(["highlighter"]);
  expect(ids(review.printing)).toEqual(["highlighter"]);
  expect(ids(review.next)).toEqual(ids(items));
  expect(review.next.filter((i, n) => i !== items[n])).toEqual([{...items[5], frameId: "page"}]);
  expect(items[5].frameId).toBeUndefined();
  expect(frameContents(review.next, "page", choices)!.next).toBe(review.next);
});

it("keeps masked, folded, tucked and hidden work out of both previews", () => {
  const items = followTargets([
    frame,
    { ...frame, id: "panel", frame: undefined, panel: {radius: 0}, frameId: "page", x2: 100, y2: 160 },
    ink("panel ink", {panelId: "panel"}),
    ink("masked", {frameId: "page", panelId: "panel", points: [140, 50, .5, 160, 68, .5]}),
    note("root", {frameId: "page", topic: {order: 0, folded: true}}),
    note("branch", {frameId: "page", topic: {order: 1, parent: "root"}}),
    note("tucked", {frameId: "page", edge: "left"}),
    note("hidden", {frameId: "page", hidden: true}),
    note("private", {edge: "right"}),
  ]);
  const review = frameContents(items, "page", new Set(ids(items)))!;
  expect(review.next).toBe(items);
  expect(ids(review.moving)).toEqual(["panel", "panel ink", "root"]);
  expect(ids(review.printing)).toEqual(["panel", "root"]);
  expect(review.looseText).toBe(0);
  expect(review.loose).toHaveLength(0);
});

it("supports empty frames and refuses missing, hidden or locked attachment targets", () => {
  const items = [frame, ink("pen")];
  expect(frameContents(items, "missing")).toBeUndefined();
  expect(frameContents([{...frame, hidden: true}], "page")).toBeUndefined();
  const blank = frameContents(items, "page")!;
  expect(blank.moving).toHaveLength(0);
  expect(blank.printing).toHaveLength(0);
  expect(blank.box).toEqual({minX: 0, minY: 0, maxX: 200, maxY: 250});
  const locked: Item[] = [{...frame, locked: true}, ink("pen")];
  expect(frameContents(locked, "page", new Set(["pen"]))!.next).toBe(locked);
  expect(frameContents([frame, ink("locked", {frameId: "page", locked: true})], "page")!.blocked).toBe(true);
});
