import { describe, expect, it } from "vitest";
import { dashPattern, dashRuns } from "./dash";
import { createDocument, noteColorValue, parseDocument, sanitizeOpacity, serializeDocument } from "./document";
import {
  MAX_COLORS,
  STARTER_THEMES,
  WHITEY_PALETTE,
  addColor,
  addPalette,
  colorAt,
  deletePalette,
  describeColor,
  hexToHsv,
  hsvToHex,
  isDefaultPalettes,
  noteTint,
  normalizeHex,
  removeColorAt,
  sanitizeActivePalette,
  sanitizePalettes,
  setColorAt,
  shiftColors,
  uniqueName,
  updatePalette,
} from "./palettes";
import { sanitizeFavorites, samePreset } from "./pens";
import { straightenedItem } from "./straighten";
import { DOC_VERSION, type Item, type NoteItem, type ShapeItem, type StrokeItem } from "./types";

const stroke = (id: string, pts: number[], extra: Partial<StrokeItem> = {}): StrokeItem => {
  const points: number[] = [];
  for (let i = 0; i < pts.length; i += 2) points.push(pts[i], pts[i + 1], 0.5);
  return { id, type: "stroke", color: "#26262e", width: 4, pressure: false, points, ...extra };
};

describe("palettes", () => {
  it("reads hex codes the way people type them", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex(" 7466E8 ")).toBe("#7466e8");
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex("red")).toBeNull();
    expect(normalizeHex(42)).toBeNull();
  });

  it("turns colors through the wheel and back without drifting", () => {
    for (const c of [...WHITEY_PALETTE.colors, "#ffffff", "#000000", "#ff0000", "#00b4d8"]) expect(hsvToHex(hexToHsv(c))).toBe(c);
    expect(hexToHsv("#ff0000")).toEqual({ h: 0, s: 1, v: 1 });
  });

  it("names colors in plain words", () => {
    expect(describeColor("#d9435a")).toBe("Berry");
    expect(describeColor("#fff1a6")).toBe("Lemon");
    expect(describeColor("#000000")).toBe("Black");
    expect(describeColor("#ffffff")).toBe("White");
    expect(describeColor("#808080")).toBe("Gray");
    expect(describeColor("#a9c8f0")).toBe("Light blue");
    expect(describeColor("#0a2a66")).toBe("Dark blue");
    expect(describeColor("#8c4a2f")).toBe("Brown");
    expect(describeColor("#22c55e")).toBe("Green");
  });

  it("keeps only good palettes, never none, and drops repeated ids", () => {
    expect(sanitizePalettes(undefined)).toEqual([WHITEY_PALETTE]);
    expect(sanitizePalettes("nope")).toEqual([WHITEY_PALETTE]);
    expect(sanitizePalettes([{ id: "x", name: "Empty", colors: ["oops"] }])).toEqual([WHITEY_PALETTE]);
    const list = sanitizePalettes([
      { id: "a", name: "  Moody  ", colors: ["#ABC", "nope", "#112233", "#445566", "#778899", "#aabbcc", "#ddeeff", "#000000", "#111111", "#222222"] },
      { id: "a", name: "", colors: ["#ff0000"] },
      null,
    ]);
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual({ id: "a", name: "Moody", colors: ["#aabbcc", "#112233", "#445566", "#778899", "#aabbcc", "#ddeeff", "#000000", "#111111"] });
    expect(list[0].colors).toHaveLength(MAX_COLORS);
    expect(list[1].id).not.toBe("a");
    expect(list[1].name).toBe("Palette 2");
    expect(sanitizeActivePalette("a", list)).toBe("a");
    expect(sanitizeActivePalette("gone", list)).toBe("a");
  });

  it("saves nothing while she only has Whitey's own palette", () => {
    expect(isDefaultPalettes([WHITEY_PALETTE])).toBe(true);
    expect(isDefaultPalettes(updatePalette([WHITEY_PALETTE], "whitey", { name: "Mine" }))).toBe(false);
    expect(isDefaultPalettes(addPalette([WHITEY_PALETTE], ["#ff0000"], "Red").list)).toBe(false);
  });

  it("adds, renames, recolors and deletes palettes without touching the others", () => {
    const start = [WHITEY_PALETTE];
    const { list, id } = addPalette(start, STARTER_THEMES[0].colors, "Pastel");
    expect(start).toHaveLength(1);
    expect(list[1]).toMatchObject({ id, name: "Pastel" });
    expect(addPalette(list, ["#000000"], "Pastel").list[2].name).toBe("Pastel 2");
    expect(uniqueName(list, "Whitey")).toBe("Whitey 2");
    const renamed = updatePalette(list, id, { name: "   " });
    expect(renamed[1].name).toBe("Pastel");
    expect(renamed[0]).toBe(list[0]);
    const recolored = updatePalette(list, id, { colors: ["nope"] });
    expect(recolored[1].colors).toEqual(STARTER_THEMES[0].colors);
    expect(deletePalette(list, id)).toEqual(start);
    expect(deletePalette(start, "whitey")).toEqual(start);
  });

  it("edits one color at a time, between 1 and 8 colors", () => {
    const c = ["#111111", "#222222"];
    expect(setColorAt(c, 1, "#ABCDEF")).toEqual(["#111111", "#abcdef"]);
    expect(setColorAt(c, 5, "#abcdef")).toEqual(c);
    expect(addColor(c, "#333")).toEqual(["#111111", "#222222", "#333333"]);
    expect(addColor(Array(8).fill("#000000"), "#ffffff")).toHaveLength(8);
    expect(removeColorAt(c, 0)).toEqual(["#222222"]);
    expect(removeColorAt(["#111111"], 0)).toEqual(["#111111"]);
    expect(c).toEqual(["#111111", "#222222"]);
  });

  it("shifts a whole palette softer, bolder, lighter or darker", () => {
    const base = ["#d9435a", "#808080"];
    expect(shiftColors(base, 0, 0)).toEqual(base);
    const softer = shiftColors(base, -1, 0);
    expect(softer[0]).toMatch(/^#([0-9a-f]{2})\1\1$/); // all the way soft is gray
    expect(shiftColors(base, 0, 1)).toEqual(["#ffffff", "#ffffff"]);
    expect(shiftColors(base, 0, -1)).toEqual(["#000000", "#000000"]);
    expect(shiftColors(base, 0.5, 0)[1]).toBe("#808080"); // grays have nothing to make bolder
  });

  it("gives sticky notes a soft, light version of a color", () => {
    expect(noteTint("#fff1a6")).toBe("#fff1a6");
    const berry = noteTint("#d9435a");
    expect(berry).not.toBe("#d9435a");
    const { v, s } = hexToHsv(berry);
    expect(v).toBeGreaterThan(0.85);
    expect(s).toBeLessThan(0.35);
    expect(noteTint("not a color")).toBe("#fff1a6");
  });

  it("the eyedropper finds the color of the topmost thing it can see", () => {
    const note: NoteItem = { id: "n", type: "note", x: 0, y: 0, w: 100, h: 100, text: "", color: "#cdeedb", fontSize: 18 };
    const ink = stroke("s", [0, 50, 100, 50], { color: "#2E7BD6" });
    const items: Item[] = [note, ink];
    expect(colorAt(items, { x: 50, y: 50 }, 2)).toBe("#2e7bd6");
    expect(colorAt(items, { x: 50, y: 10 }, 2)).toBe("#cdeedb");
    expect(colorAt([note, { ...ink, hidden: true }], { x: 50, y: 50 }, 2)).toBe("#cdeedb");
    expect(colorAt(items, { x: 500, y: 500 }, 2)).toBeNull();
    expect(colorAt([{ id: "i", type: "image", x: 0, y: 0, w: 10, h: 10, src: "a.png" }], { x: 5, y: 5 }, 1)).toBe("picture");
  });
});

describe("dashed lines", () => {
  it("makes dashes about 3 widths long with 2-width gaps, counting the round ends", () => {
    expect(dashPattern(4)).toEqual({ on: 12, off: 16 });
    expect(dashPattern(0).on).toBeGreaterThan(0);
  });

  it("cuts a long line into dashes of the right length, ends blended", () => {
    const pts = [0, 0, 0.2, 100, 0, 1];
    const runs = dashRuns(pts, 4); // on 12, off 16 → dashes start at 0, 28, 56, 84
    expect(runs.map((r) => [r[0], r[r.length - 3]])).toEqual([
      [0, 12],
      [28, 40],
      [56, 68],
      [84, 96],
    ]);
    expect(runs[1][2]).toBeCloseTo(0.2 + 0.8 * 0.28);
    for (const r of runs) expect(r.length % 3).toBe(0);
  });

  it("follows the line around corners and keeps short strokes whole", () => {
    const corner = dashRuns([0, 0, 0.5, 10, 0, 0.5, 10, 30, 0.5], 4);
    expect(corner[0]).toEqual([0, 0, 0.5, 10, 0, 0.5, 10, 2, 0.5]);
    expect(dashRuns([0, 0, 0.5, 5, 0, 0.5], 4)).toEqual([[0, 0, 0.5, 5, 0, 0.5]]);
    expect(dashRuns([3, 4, 0.5], 4)).toEqual([[3, 4, 0.5]]);
  });

  it("a dashed line straightened into a neat shape stays dashed and see-through", () => {
    const s = stroke("s", [0, 0, 50, 0, 100, 0], { dash: true, opacity: 0.5 });
    const shape = straightenedItem({ kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 } } as never, s, "h1") as ShapeItem;
    expect(shape).toMatchObject({ type: "shape", dash: true, opacity: 0.5 });
  });
});

describe("format 5", () => {
  it("turns the five note names of older boards into real colors", () => {
    const v4 = {
      format: "whitey",
      version: 4,
      items: [
        { id: "a", type: "note", x: 0, y: 0, w: 10, h: 10, text: "", color: "mint", fontSize: 18 },
        { id: "b", type: "note", x: 0, y: 0, w: 10, h: 10, text: "", color: "sparkly", fontSize: 18 },
        stroke("s", [0, 0, 1, 1]),
      ],
      view: { x: 0, y: 0, zoom: 1 },
      meta: {},
    };
    const res = parseDocument(JSON.stringify(v4));
    expect(res.migratedFrom).toBe(4);
    expect(res.doc.version).toBe(DOC_VERSION);
    expect(DOC_VERSION).toBeGreaterThanOrEqual(5);
    expect((res.doc.items[0] as NoteItem).color).toBe("#cdeedb");
    expect((res.doc.items[1] as NoteItem).color).toBe("#fff1a6");
    expect(res.doc.items[2]).toEqual(v4.items[2]);
    expect(noteColorValue("lilac")).toBe("#e4dafb");
    expect(noteColorValue("#ABCDEF")).toBe("#abcdef");
  });

  it("keeps dashes and opacity on ink and shapes, never on the highlighter", () => {
    const raw = JSON.parse(serializeDocument(createDocument()));
    raw.items = [
      stroke("a", [0, 0, 1, 1], { dash: true, opacity: 0.456 }),
      { ...stroke("b", [0, 0, 1, 1]), highlight: true, dash: true, opacity: 0.5 },
      { id: "r", type: "shape", kind: "rect", x1: 0, y1: 0, x2: 9, y2: 9, color: "#000000", width: 2, fill: false, dash: true, opacity: 1 },
      stroke("c", [0, 0, 1, 1], { dash: "yes" as never, opacity: 0.01 }),
      { id: "n", type: "note", x: 0, y: 0, w: 10, h: 10, text: "", color: "#E4DAFB", fontSize: 18 },
    ];
    const items = parseDocument(JSON.stringify(raw)).doc.items;
    expect(items[0]).toMatchObject({ dash: true, opacity: 0.46 });
    expect(items[1]).not.toHaveProperty("dash");
    expect(items[1]).not.toHaveProperty("opacity");
    expect(items[2]).toMatchObject({ dash: true });
    expect(items[2]).not.toHaveProperty("opacity");
    expect(items[3]).not.toHaveProperty("dash");
    expect(items[3]).toMatchObject({ opacity: 0.1 });
    expect((items[4] as NoteItem).color).toBe("#e4dafb");
    expect(sanitizeOpacity(1)).toBeUndefined();
    expect(sanitizeOpacity(Number.NaN)).toBeUndefined();
    expect(sanitizeOpacity(0.5)).toBe(0.5);
  });

  it("round-trips a dashed, see-through board", () => {
    const doc = createDocument();
    doc.items = [stroke("a", [0, 0, 10, 10], { dash: true, opacity: 0.5 })];
    const back = parseDocument(serializeDocument(doc)).doc;
    expect(back.version).toBe(DOC_VERSION);
    expect(back.items).toEqual(doc.items);
  });
});

describe("favorite pens with dashes and opacity", () => {
  it("keeps a pen's dashes and opacity, but never a highlighter's", () => {
    const [a, b, c] = sanitizeFavorites([
      { tool: "pen", color: "#123456", widthIndex: 1, dash: true, opacity: 0.333 },
      { tool: "highlighter", color: "#d9a514", widthIndex: 2, dash: true, opacity: 0.5 },
      { tool: "pen", color: "#123456", widthIndex: 0, dash: "no", opacity: 1 },
    ]);
    expect(a).toEqual({ tool: "pen", color: "#123456", widthIndex: 1, dash: true, opacity: 0.33 });
    expect(b).toEqual({ tool: "highlighter", color: "#d9a514", widthIndex: 2 });
    expect(c).toEqual({ tool: "pen", color: "#123456", widthIndex: 0 });
    expect(samePreset(a, { ...a, dash: false })).toBe(false);
    expect(samePreset(c, { ...c, opacity: 1 })).toBe(true);
  });
});
