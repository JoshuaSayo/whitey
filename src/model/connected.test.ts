import { expect, it } from "vitest";
import { makeFrame, navigationTarget } from "./board-frames";
import { captions, catalog, destination, frameTitles, matches, region } from "./connected";
import { remapConnections } from "./connectors";
import { parseDocument, serializeDocument } from "./document";
import { parseClip, serializeClip } from "./paste";
import { portableItem } from "./portable";
import { sketchTape, visibleItems } from "./replay";
import { branchState, type Item, type NoteItem } from "./types";

const f = { ...makeFrame({ minX: 100, minY: 100, maxX: 600, maxY: 500 }, "Station"), id: "station" };
const note: NoteItem = {
  type: "note",
  id: "a",
  x: 140,
  y: 145,
  w: 130,
  h: 91,
  frameId: f.id,
  text: "☐ Train window\n☑ Ticket",
  fontSize: 16,
  color: "#ffeeaa",
};
const jump = { kind: "frame" as const, id: f.id, board: "ref2" };
const source = { items: [f, note], spots: [{ id: "lake", name: "Lake", x: 155, y: 175, zoom: 2 }] };
const read = (version: number, board?: string) =>
  parseDocument(JSON.stringify({ version, format: "whitey", items: [{ ...note, jump: { ...jump, board } }, f] }));

it("upgrades v17 without granting old or malicious files a local address", () => {
  const prior = read(17);
  expect(prior.migratedFrom).toBe(17);
  expect(prior.doc.version).toBe(24);
  expect(prior.doc.items[0].jump).toEqual({ kind: "frame", id: f.id });
  expect(read(17, "ref2").doc.items[0].jump).toBeUndefined();
  for (const id of ["", "../../log", "C:/files", "https://example.org", "a".repeat(33)])
    expect(read(18, id).doc.items[0].jump).toBeUndefined();
});
it("keeps stable device targets on restart and duplication but never in portable files or recordings", () => {
  const items = parseDocument(serializeDocument(read(18, "ref2").doc)).doc.items;
  expect(items[0].jump).toEqual(jump);
  expect(
    remapConnections(
      items,
      items.map((it) => ({ ...it, id: it.id + "2" })),
    )[0].jump,
  ).toEqual(jump);
  expect(navigationTarget(jump, [{ ...source.spots[0], id: f.id }], [])).toBeUndefined();
  expect(serializeClip(items)).not.toContain("ref2");
  expect(parseClip(JSON.stringify({ format: "whitey-clip", items }))?.[0].jump).toBeUndefined();
  expect(visibleItems(items)[0].jump).toBeUndefined();
  expect(JSON.stringify(sketchTape(items))).not.toContain("ref2");
  expect(portableItem(items[0])).toBe(portableItem(items[0]));
  expect(items[0].jump).toEqual(jump);
  expect(portableItem(f)).toBe(f);
});
it("protects folded, tucked, hidden, unframed and masked material", () => {
  const items: Item[] = [
    f,
    note,
    { ...note, id: "b", hidden: true },
    { ...note, id: "c", edge: "right" },
    { ...note, id: "d", [branchState]: -1 },
    { ...note, id: "e", panelId: "p" },
    { ...note, id: "u", frameId: undefined, text: "outside" },
  ];
  const rows = catalog({ ...source, items });
  expect(matches(rows, "window", true, false).map((r) => r.id)).toEqual(["a"]);
  expect(matches(rows, "Ticket", true, false)).toHaveLength(0);
  expect(matches(rows, "", false, true).map((r) => r.id)).toEqual(["station", "lake"]);
  expect(region({ ...source, items }, rows[0], 400, 400)?.items.map((r) => r.id)).toEqual(["station", "a", "e"]);
  expect(matches(catalog({ ...source, items: [{ ...f, hidden: true }, note] }), "train", false, false)).toHaveLength(
    0,
  );
  expect(destination({ board: "ref2", entry: rows[2] }, "main")).toEqual(jump);
  expect(destination({ board: "ref2", entry: rows[2] }, "ref2")).toEqual({ kind: "frame", id: f.id });
  expect(region(source, rows[1], 400, 400)?.box.minX).toBe(55);
  expect(region({ ...source, items: [note] }, rows[0], 400, 400)).toBeNull();
});
it("only indexes a reading when every stroke is still present and visible", () => {
  const stroke: Item = {
    type: "stroke",
    id: "ink",
    pressure: true,
    color: "#000",
    width: 3,
    points: [0, 0, 0.5, 10, 10, 0.5],
  };
  const ink = [{ ids: ["ink", "ink2"], texts: ["Cafe", "Stationery"] }];
  for (const hidden of [true, undefined] as const) {
    const rows = catalog({ items: [stroke, { ...stroke, id: "ink2", hidden }], spots: [] }, ink);
    expect(matches(rows, "stationery", false, false)).toHaveLength(hidden ? 0 : 1);
  }
});
it("keeps titles readable and nonoverlapping without changing artwork", () => {
  const frames = frameTitles([f, note, { ...f, id: "copy" }, { ...note, id: "hidden", hidden: true }]);
  expect(frames.find((r) => r.id === f.id)?.count).toBe(1);
  for (const zoom of [1, 0.58, 0.2, 0.05]) {
    const labels = captions(frames, { zoom, x: 0, y: 0 }, 320, 480, () => 144);
    expect(labels).toHaveLength(zoom >= 0.58 ? 0 : 1);
    for (const l of labels) expect(l.left + l.width).toBeLessThan(320);
  }
  expect(captions(frames, { zoom: 0.1, x: 9999, y: 9999 }, 320, 480, () => 144)).toHaveLength(0);
});
it("keeps tap targets off both rows of a tightly fitted frame grid", () => {
  const grid = Array.from({ length: 6 }, (_, i) => {
    const x = (i % 3) * 1450, y = Math.floor(i / 3) * 957;
    return { ...f, id: String(i), x1: x, x2: x + 1200, y1: y, y2: y + 694 };
  });
  const frames = frameTitles(grid);
  const view = { zoom: 0.064, x: -750, y: -4750 };
  const labels = captions(frames, view, 360, 716, () => 142);
  expect(labels).toHaveLength(6);
  for (const l of labels) {
    for (const { box } of frames) {
      const top = (box.minY - view.y) * view.zoom, bottom = (box.maxY - view.y) * view.zoom;
      expect(l.top + 40 <= top || l.top >= bottom).toBe(true);
    }
    for (const other of labels) {
      if (other === l || Math.abs(l.top - other.top) >= 40) continue;
      expect(l.left + l.width <= other.left || other.left + other.width <= l.left).toBe(true);
    }
  }
});

it("lets a title use its frame without squeezing out a close neighbor", () => {
  const frames = frameTitles([f, { ...f, id: "next", x1: f.x2 + 36, x2: f.x2 + 536 }]);
  const wide = captions(frames, { zoom: 0.5, x: 0, y: 0 }, 640, 480, () => 225);
  expect(wide.map(c => c.width)).toEqual([225, 225]);
  const tight = captions(frames, { zoom: 0.25, x: 0, y: 0 }, 320, 480, () => 225);
  expect(tight).toHaveLength(2);
  const [left, right] = tight.sort((a, b) => a.left - b.left);
  expect(left.left + left.width + 6).toBeLessThanOrEqual(right.left);
});

it("previews a match up close even when the whole frame stretches far offscreen", () => {
  const distant = { ...note, id: "far", x: 9000 };
  const board = { ...source, items: [...source.items, distant] };
  const match = matches(catalog(board), "window", false, false)[0];
  const peek = region(board, match, 360, 640)!;
  expect(peek.box.maxX).toBeLessThan(500);
  expect(peek.items.map((it) => it.id)).not.toContain("far");
  expect(region(board, { kind: "frame", id: f.id, label: "Station" }, 360, 640)!.box.maxX).toBeGreaterThan(9000);
  expect(region({ ...board, items: [f] }, match, 360, 640)).toBeNull();
});
