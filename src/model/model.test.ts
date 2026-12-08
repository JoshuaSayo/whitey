import { describe, expect, it } from "vitest";
import { eraseAlong, eraseAt, eraseStrokeWithDisk, segmentDiskInterval } from "./erase";
import { hitTest, itemBBox, itemInLasso, scaleItem, translateItem } from "./geometry";
import { History } from "./history";
import {
  bringToFront,
  deleteItems,
  duplicateItems,
  expandToGroups,
  groupItems,
  isOneGroup,
  sendToBack,
  ungroupItems,
} from "./operations";
import { createDocument, DocumentError, migrate, parseDocument, serializeDocument } from "./document";
import { assetMime, hexOf, isAssetName, referencedAssets, sanitizeAssets } from "./assets";
import { DOC_VERSION, type ImageItem, type Item, type NoteItem, type ShapeItem, type StrokeItem, type TextItem } from "./types";

const PIC = "0123456789abcdef0123456789abcdef.png";
const image = (id: string, extra: Partial<ImageItem> = {}): ImageItem => ({
  id,
  type: "image",
  x: 10,
  y: 20,
  w: 200,
  h: 100,
  src: PIC,
  ...extra,
});
const text = (id: string, extra: Partial<TextItem> = {}): TextItem => ({
  id,
  type: "text",
  x: 0,
  y: 0,
  w: 120,
  h: 31,
  text: "Hello",
  color: "#26262e",
  fontSize: 24,
  ...extra,
});

const stroke = (id: string, pts: [number, number][], extra: Partial<StrokeItem> = {}): StrokeItem => ({
  id,
  type: "stroke",
  color: "#222",
  width: 2,
  pressure: false,
  points: pts.flatMap(([x, y]) => [x, y, 0.5]),
  ...extra,
});
const hline = (id: string, x0 = 0, x1 = 100, y = 0, step = 10) => {
  const pts: [number, number][] = [];
  for (let x = x0; x <= x1; x += step) pts.push([x, y]);
  return stroke(id, pts);
};
const rect = (id: string, extra: Partial<ShapeItem> = {}): ShapeItem => ({
  id,
  type: "shape",
  kind: "rect",
  x1: 0,
  y1: 0,
  x2: 100,
  y2: 50,
  color: "#333",
  width: 2,
  fill: false,
  ...extra,
});
const note = (id: string): NoteItem => ({ id, type: "note", x: 0, y: 0, w: 100, h: 80, text: "hi", color: "#fff1a6", fontSize: 20 });

describe("eraser", () => {
  it("computes segment/disk intervals", () => {
    expect(segmentDiskInterval({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, 1)).toEqual([0.4, 0.6]);
    expect(segmentDiskInterval({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 5 }, 1)).toBeNull();
  });

  it("splits a stroke into two pieces when erasing its middle", () => {
    const s = hline("a");
    const res = eraseStrokeWithDisk(s, { x: 50, y: 0 }, 5)!;
    expect(res).toHaveLength(2);
    // eraser radius 5 + half width 1 = 6 -> cut at x=44 and x=56
    const left = res[0].points;
    const right = res[1].points;
    expect(left[left.length - 3]).toBeCloseTo(44, 5);
    expect(right[0]).toBeCloseTo(56, 5);
    expect(left[0]).toBe(0);
    expect(right[right.length - 3]).toBe(100);
    for (const piece of res) {
      expect(piece.id).not.toBe("a");
      expect(piece.color).toBe(s.color);
    }
  });

  it("leaves untouched strokes as the same object", () => {
    const s = hline("a");
    expect(eraseStrokeWithDisk(s, { x: 50, y: 40 }, 5)).toBeNull();
    const items = [s];
    expect(eraseAt(items, { x: 50, y: 40 }, 5, "precise")).toBe(items);
  });

  it("trims an end and removes fully covered strokes", () => {
    const s = hline("a", 0, 20, 0, 10);
    const res = eraseStrokeWithDisk(s, { x: 0, y: 0 }, 4)!;
    expect(res).toHaveLength(1);
    expect(res[0].points[0]).toBeCloseTo(5, 5);
    expect(eraseStrokeWithDisk(s, { x: 10, y: 0 }, 30)).toEqual([]);
  });

  it("removes single-point dots", () => {
    expect(eraseStrokeWithDisk(stroke("d", [[5, 5]]), { x: 6, y: 5 }, 2)).toEqual([]);
  });

  it("whole-stroke mode removes the entire stroke; notes are never erased", () => {
    const items: Item[] = [hline("a"), note("n"), rect("r")];
    const out = eraseAt(items, { x: 50, y: 0 }, 3, "whole");
    expect(out.map((i) => i.id)).toEqual(["n"]);
  });

  it("does not erase a filled rectangle from its interior", () => {
    const items: Item[] = [rect("r", { fill: true })];
    expect(eraseAt(items, { x: 50, y: 25 }, 3, "precise")).toBe(items);
  });

  it("erases along a fast path without gaps", () => {
    const vertical = [stroke("v1", [[30, -10], [30, 10]]), stroke("v2", [[60, -10], [60, 10]])];
    const out = eraseAlong(vertical, { x: 0, y: 0 }, { x: 100, y: 0 }, 3, "precise");
    // each vertical stroke is cut in two
    expect(out).toHaveLength(4);
  });
});

describe("geometry", () => {
  it("bbox includes stroke width", () => {
    const b = itemBBox(hline("a"));
    expect(b.minX).toBeLessThan(0);
    expect(b.maxX).toBeGreaterThan(100);
  });

  it("hit-tests strokes, outlines and notes", () => {
    expect(hitTest(hline("a"), { x: 50, y: 2 }, 2)).toBe(true);
    expect(hitTest(hline("a"), { x: 50, y: 10 }, 2)).toBe(false);
    expect(hitTest(rect("r"), { x: 50, y: 25 }, 2)).toBe(false);
    expect(hitTest(rect("r"), { x: 50, y: 0.5 }, 2)).toBe(true);
    expect(hitTest(rect("r", { fill: true }), { x: 50, y: 25 }, 2)).toBe(true);
    expect(hitTest(note("n"), { x: 50, y: 40 }, 0)).toBe(true);
  });

  it("lasso selects items mostly inside the loop", () => {
    const poly = [-10, -10, 120, -10, 120, 10, -10, 10];
    expect(itemInLasso(hline("a"), poly)).toBe(true);
    expect(itemInLasso(hline("b", 0, 100, 50), poly)).toBe(false);
  });

  it("translate and scale produce new objects and keep vector data", () => {
    const s = hline("a");
    const t = translateItem(s, 5, 5) as StrokeItem;
    expect(t).not.toBe(s);
    expect(t.points[0]).toBe(5);
    expect(s.points[0]).toBe(0);
    const sc = scaleItem(s, 0, 0, 2, 2) as StrokeItem;
    expect(sc.points[sc.points.length - 3]).toBe(200);
    expect(sc.width).toBe(4);
    const n = scaleItem(note("n"), 0, 0, 2, 2, true) as NoteItem;
    expect(n.w).toBe(200);
    expect(n.fontSize).toBe(20);
  });
});

describe("operations", () => {
  const items: Item[] = [hline("a"), hline("b"), rect("r"), note("n")];

  it("groups, expands selection to groups, and ungroups", () => {
    const g = groupItems(items, new Set(["a", "r"]));
    const gid = g.find((i) => i.id === "a")!.groupId;
    expect(gid).toBeTruthy();
    expect(g.find((i) => i.id === "r")!.groupId).toBe(gid);
    expect([...expandToGroups(g, ["a"])].sort()).toEqual(["a", "r"]);
    const u = ungroupItems(g, new Set(["a", "r"]));
    expect(u.every((i) => !i.groupId)).toBe(true);
  });

  it("tells whether a selection is exactly one whole group", () => {
    const g = groupItems(items, new Set(["a", "r"]));
    const pick = (...ids: string[]) => g.filter((i) => ids.includes(i.id));
    expect(isOneGroup(pick("a", "r"))).toBe(true);
    expect(isOneGroup(pick("a", "r", "b"))).toBe(false); // a group plus a loose item can be grouped further
    expect(isOneGroup(pick("b", "n"))).toBe(false);
    expect(isOneGroup([])).toBe(false);
    const two = groupItems(g, new Set(["b", "n"]));
    expect(isOneGroup(two)).toBe(false); // two separate groups
  });

  it("orders front/back keeping relative order", () => {
    expect(bringToFront(items, new Set(["a", "b"])).map((i) => i.id)).toEqual(["r", "n", "a", "b"]);
    expect(sendToBack(items, new Set(["n"])).map((i) => i.id)).toEqual(["n", "a", "b", "r"]);
  });

  it("deletes and duplicates", () => {
    expect(deleteItems(items, new Set(["b"])).map((i) => i.id)).toEqual(["a", "r", "n"]);
    const g = groupItems(items, new Set(["a", "b"]));
    const d = duplicateItems(g, new Set(["a", "b"]));
    expect(d.items).toHaveLength(6);
    const copies = d.items.slice(4);
    expect(copies[0].groupId).toBeTruthy();
    expect(copies[0].groupId).toBe(copies[1].groupId);
    expect(copies[0].groupId).not.toBe(g[0].groupId);
  });
});

describe("picture and text layers", () => {
  it("have box bounds, hit tests and lasso points", () => {
    const p = image("p");
    expect(itemBBox(p)).toEqual({ minX: 10, minY: 20, maxX: 210, maxY: 120 });
    expect(hitTest(p, { x: 100, y: 60 }, 1)).toBe(true);
    expect(hitTest(p, { x: 300, y: 60 }, 1)).toBe(false);
    expect(itemInLasso(text("t"), [-10, -10, 200, -10, 200, 60, -10, 60])).toBe(true);
  });

  it("move and scale as new objects; text font follows unless reflowing", () => {
    const p = image("p");
    const moved = translateItem(p, 5, 5) as ImageItem;
    expect(moved).not.toBe(p);
    expect([moved.x, moved.y, p.x]).toEqual([15, 25, 10]);
    const big = scaleItem(p, 10, 20, 2, 2) as ImageItem;
    expect([big.x, big.y, big.w, big.h, big.src]).toEqual([10, 20, 400, 200, PIC]);
    const t = text("t");
    expect((scaleItem(t, 0, 0, 2, 2) as TextItem).fontSize).toBe(48);
    const wider = scaleItem(t, 0, 0, 2, 1, true) as TextItem;
    expect([wider.w, wider.fontSize]).toEqual([240, 24]);
  });

  it("are never erased", () => {
    const items = [image("p"), text("t", { x: 10, y: 20 })];
    expect(eraseAt(items, { x: 50, y: 50 }, 30, "whole")).toBe(items);
    expect(eraseAt(items, { x: 50, y: 50 }, 30, "precise")).toBe(items);
  });

  it("duplicate keeps the picture file and gets new ids", () => {
    const r = duplicateItems([image("p")], new Set(["p"]), 10);
    const copy = r.items[1] as ImageItem;
    expect(copy.id).not.toBe("p");
    expect(copy.src).toBe(PIC);
    expect(copy.x).toBe(20);
  });
});

describe("asset names", () => {
  it("accept only hash.ext names", () => {
    expect(isAssetName(PIC)).toBe(true);
    expect(isAssetName("abc.png")).toBe(false);
    expect(isAssetName("0123456789abcdef.exe")).toBe(false);
    expect(isAssetName("../0123456789abcdef.png")).toBe(false);
    expect(isAssetName("0123456789ABCDEF.png")).toBe(false);
    expect(assetMime("0123456789abcdef.jpg")).toBe("image/jpeg");
    expect(hexOf(new Uint8Array([0, 15, 255]))).toBe("000fff");
  });

  it("list the pictures used by items, once each", () => {
    expect(referencedAssets([image("a"), image("b"), text("t"), hline("s")])).toEqual([PIC]);
  });

  it("sanitize embedded maps", () => {
    expect(sanitizeAssets(null)).toEqual({});
    expect(sanitizeAssets(["x"])).toEqual({});
    expect(sanitizeAssets({ [PIC]: "AAA" })).toEqual({});
  });
});

describe("history", () => {
  it("undoes and redoes snapshots", () => {
    const h = new History(3);
    const s0: Item[] = [];
    const s1 = [hline("a")];
    const s2 = [...s1, hline("b")];
    h.push({ label: "draw", before: s0, after: s1, selectionBefore: [], selectionAfter: [] });
    h.push({ label: "draw", before: s1, after: s2, selectionBefore: [], selectionAfter: [] });
    expect(h.undo()!.before).toBe(s1);
    expect(h.undo()!.before).toBe(s0);
    expect(h.canUndo).toBe(false);
    expect(h.redo()!.after).toBe(s1);
    h.push({ label: "x", before: s1, after: [], selectionBefore: [], selectionAfter: [] });
    expect(h.canRedo).toBe(false);
  });

  it("ignores no-op entries and caps its size", () => {
    const h = new History(2);
    const s: Item[] = [];
    h.push({ label: "noop", before: s, after: s, selectionBefore: [], selectionAfter: [] });
    expect(h.canUndo).toBe(false);
    for (let i = 0; i < 5; i++) h.push({ label: "x", before: [], after: [], selectionBefore: [], selectionAfter: [] });
    expect(h.undo()).toBeTruthy();
    expect(h.undo()).toBeTruthy();
    expect(h.undo()).toBeUndefined();
  });
});

describe("document format", () => {
  it("round-trips items and view through serialize/parse", () => {
    const doc = createDocument();
    doc.items = [hline("a"), rect("r", { groupId: "g1" }), note("n")];
    doc.view = { x: 12.3456, y: -7, zoom: 1.5 };
    const json = serializeDocument(doc);
    const { doc: back, droppedItems } = parseDocument(json);
    expect(droppedItems).toBe(0);
    expect(back.items).toEqual(doc.items);
    expect(back.view).toEqual({ x: 12.35, y: -7, zoom: 1.5 });
    expect(JSON.parse(json).version).toBe(DOC_VERSION);
  });

  it("round-trips picture and text layers, and embeds pictures only when asked", () => {
    const doc = createDocument();
    doc.items = [image("p", { groupId: "g" }), text("t", { groupId: "g" })];
    const plain = serializeDocument(doc);
    expect(JSON.parse(plain).assets).toBeUndefined();
    const res = parseDocument(plain);
    expect(res.doc.items).toEqual(doc.items);
    expect(res.assets).toEqual({});

    const withPics = serializeDocument(doc, new Date(), { [PIC]: "iVBORw0K" });
    const back = parseDocument(withPics);
    expect(back.assets).toEqual({ [PIC]: "iVBORw0K" });
    expect(back.doc).not.toHaveProperty("assets");
  });

  it("drops picture layers with unsafe or missing file names", () => {
    const doc = createDocument();
    const raw = JSON.parse(serializeDocument(doc));
    raw.items = [
      image("ok"),
      { ...image("a"), src: "../../evil.png" },
      { ...image("b"), src: "C:\\Windows\\x.png" },
      { ...image("c"), src: undefined },
      { ...image("d"), w: 0 },
      { ...text("t2"), text: 5 },
    ];
    raw.assets = { [PIC]: "AAAA", "../x.png": "AAAA", "abcdefabcdefabcd.png": "not base64!" };
    const res = parseDocument(JSON.stringify(raw));
    expect(res.doc.items.map((i) => i.id)).toEqual(["ok"]);
    expect(res.droppedItems).toBe(5);
    expect(Object.keys(res.assets)).toEqual([PIC]);
  });

  it("upgrades a version 1 board without changing its items", () => {
    const v1 = { format: "whitey", version: 1, items: [hline("a"), note("n")], view: { x: 1, y: 2, zoom: 1 }, meta: {} };
    const res = parseDocument(JSON.stringify(v1));
    expect(res.migratedFrom).toBe(1);
    expect(res.doc.version).toBe(DOC_VERSION);
    expect(res.doc.items).toEqual(v1.items);
    expect(res.droppedItems).toBe(0);
  });

  it("upgrades a version 2 board (text layers without styles) unchanged", () => {
    const v2 = { format: "whitey", version: 2, items: [text("t"), hline("a")], view: { x: 0, y: 0, zoom: 1 }, meta: {} };
    const res = parseDocument(JSON.stringify(v2));
    expect(res.migratedFrom).toBe(2);
    expect(res.doc.version).toBe(DOC_VERSION);
    expect(res.doc.items).toEqual(v2.items);
  });

  it("keeps bold, italic and alignment on text, and drops styles it does not know", () => {
    const doc = createDocument();
    const raw = JSON.parse(serializeDocument(doc));
    raw.items = [
      { ...text("a"), bold: true, italic: true, align: "center" },
      { ...text("b"), bold: "yes", italic: 1, align: "justify" },
      { ...text("c"), align: "right" },
      { ...text("d"), align: "left", bold: false },
    ];
    const items = parseDocument(JSON.stringify(raw)).doc.items as any[];
    expect(items[0]).toMatchObject({ bold: true, italic: true, align: "center" });
    for (const k of ["bold", "italic", "align"]) expect(items[1]).not.toHaveProperty(k);
    expect(items[2].align).toBe("right");
    for (const k of ["bold", "align"]) expect(items[3]).not.toHaveProperty(k);
    // round trip
    const again = parseDocument(serializeDocument({ ...doc, items })).doc.items;
    expect(again).toEqual(items);
  });

  it("drops invalid and duplicate items instead of failing", () => {
    const doc = createDocument();
    const raw = JSON.parse(serializeDocument(doc));
    raw.items = [hline("a"), { id: "x", type: "stroke", points: [1, 2] }, hline("a"), { type: "alien" }];
    const res = parseDocument(JSON.stringify(raw));
    expect(res.doc.items).toHaveLength(1);
    expect(res.droppedItems).toBe(3);
  });

  it("rejects non-Whitey and newer files", () => {
    expect(() => parseDocument("not json")).toThrow(DocumentError);
    expect(() => parseDocument('{"format":"other"}')).toThrow(/Not a Whitey/);
    try {
      parseDocument('{"format":"whitey","version":99,"items":[]}');
      expect.unreachable();
    } catch (e) {
      expect((e as DocumentError).code).toBe("too-new");
    }
  });

  it("runs migrations step by step", () => {
    const migrations = {
      0: (d: any) => ({ ...d, version: 1, items: d.strokes }),
      1: (d: any) => ({ ...d, version: 2, renamed: true }),
    };
    const out = migrate({ version: 0, strokes: [1] }, migrations, 2);
    expect(out).toEqual({ version: 2, strokes: [1], items: [1], renamed: true });
    expect(() => migrate({ version: 0 }, {}, 1)).toThrow(/No migration/);
  });
});
