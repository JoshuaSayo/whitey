import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findMatches, normalizeForFind, snippetAround, stepMatch } from "./find";
import { addRecent, folderOf, RECENT_LIMIT, removeRecent, sanitizeRecent, timeAgo, type RecentFile } from "./recent";
import { backupReason, compareSummaries, describeSummary, summarizeItems } from "./summary";
import { buildPdf, pdfPageSize, PDF_MAX_POINTS } from "./pdf";
import {
  DESKTOP_LIMITS,
  EXPORT_PADDING,
  exportFileName,
  exportPixelSize,
  exportRegion,
  supportsTransparency,
  usesScale,
} from "./export";
import type { Item, NoteItem, StrokeItem, TextItem } from "./types";

const note = (id: string, text: string, x = 0, y = 0): NoteItem => ({ id, type: "note", x, y, w: 200, h: 120, text, color: "#fff1a6", fontSize: 18 });
const text = (id: string, t: string, x = 0, y = 0): TextItem => ({ id, type: "text", x, y, w: 300, h: 30, text: t, color: "#222", fontSize: 22 });
const stroke = (id: string, x = 0, y = 0): StrokeItem => ({ id, type: "stroke", color: "#000", width: 2, pressure: false, points: [x, y, 0.5, x + 50, y + 10, 0.5] });

describe("find", () => {
  const items: Item[] = [
    note("b", "The torn RECIPE page", 400, 10),
    stroke("ink"),
    text("a", "Hana bakes at the café", 0, 0),
    note("c", "recipe twist: moon flower", 0, 500),
    { id: "pic", type: "image", x: 0, y: 0, w: 10, h: 10, src: "0123456789abcdef.png" },
  ];

  it("ignores case, accents and extra spaces", () => {
    expect(normalizeForFind("Café   Crème")).toBe("cafe creme");
    expect(findMatches(items, "CAFE").map((m) => m.id)).toEqual(["a"]);
    expect(findMatches(items, "torn   recipe").map((m) => m.id)).toEqual(["b"]);
  });

  it("returns notes and text boxes in reading order: rows top to bottom, then left to right", () => {
    expect(findMatches([...items, text("d", "a recipe", 900, 20)], "recipe").map((m) => m.id)).toEqual(["b", "d", "c"]);
    expect(findMatches(items, "e").map((m) => m.id)).toEqual(["a", "b", "c"]);
  });

  it("finds nothing for an empty query and never matches drawings or pictures", () => {
    expect(findMatches(items, "   ")).toEqual([]);
    expect(findMatches(items, "png")).toEqual([]);
  });

  it("steps forward and back, wrapping around", () => {
    const m = findMatches(items, "e");
    expect(stepMatch(m, null, 1)).toBe(0);
    expect(stepMatch(m, null, -1)).toBe(m.length - 1);
    expect(stepMatch(m, m[m.length - 1].id, 1)).toBe(0);
    expect(stepMatch(m, m[0].id, -1)).toBe(m.length - 1);
    expect(stepMatch([], null, 1)).toBe(-1);
  });

  it("shows a short snippet around the hit", () => {
    const long = "Chapter four opens in the bakery at dawn while Hana searches for the missing recipe her grandmother hid";
    const s = snippetAround(long, "recipe", 40);
    expect(s).toContain("recipe");
    expect(s.startsWith("…")).toBe(true);
    expect(s.length).toBeLessThanOrEqual(42);
    expect(snippetAround("short one", "one")).toBe("short one");
  });
});

describe("recent boards", () => {
  const entry = (path: string, at: number): RecentFile => ({ path, name: path.split(/[\\/]/).pop()!, at, action: "opened" });

  it("puts the newest first, replaces the same file, and keeps the last 8", () => {
    let list: RecentFile[] = [];
    for (let i = 0; i < 12; i++) list = addRecent(list, entry(`C:\\Boards\\b${i}.whitey`, i));
    expect(list).toHaveLength(RECENT_LIMIT);
    expect(RECENT_LIMIT).toBe(8);
    expect(list[0].name).toBe("b11.whitey");
    list = addRecent(list, entry("c:\\boards\\B5.WHITEY", 99));
    expect(list[0].at).toBe(99);
    expect(list.filter((r) => r.path.toLowerCase() === "c:\\boards\\b5.whitey")).toHaveLength(1);
    expect(removeRecent(list, "C:\\BOARDS\\B5.whitey").some((r) => r.at === 99)).toBe(false);
  });

  it("compares Android addresses exactly", () => {
    const a = addRecent([entry("content://x/Board", 1)], entry("content://x/board", 2));
    expect(a).toHaveLength(2);
  });

  it("drops broken entries from a hand-edited settings file", () => {
    const out = sanitizeRecent([
      { path: "C:\\a.whitey", name: "a.whitey", at: 1, action: "saved", thumb: "data:image/jpeg;base64,AAA" },
      { path: "", name: "x", at: 1 },
      { name: "no path", at: 1 },
      "junk",
      { path: "C:\\b.whitey", name: "b.whitey", at: 2, thumb: "javascript:alert(1)" },
    ]);
    expect(out.map((r) => r.name)).toEqual(["a.whitey", "b.whitey"]);
    expect(out[0].action).toBe("saved");
    expect(out[1].action).toBe("opened");
    expect(out[1].thumb).toBeUndefined();
    expect(sanitizeRecent(null)).toEqual([]);
  });

  it("shows the folder and how long ago", () => {
    expect(folderOf("C:\\Users\\Ana\\Documents\\Plan.whitey")).toBe("C:\\Users\\Ana\\Documents");
    expect(folderOf("content://com.android/document/primary%3APlan.whitey")).toBe("");
    const now = 1_000_000_000_000;
    expect(timeAgo(now - 10_000, now)).toBe("just now");
    expect(timeAgo(now - 5 * 60_000, now)).toBe("5 min ago");
    expect(timeAgo(now - 3 * 3600_000, now)).toBe("3 hours ago");
    expect(timeAgo(now - 26 * 3600_000, now)).toBe("yesterday");
    expect(timeAgo(now - 4 * 86_400_000, now)).toBe("4 days ago");
  });
});

describe("backup summary", () => {
  it("counts what a board holds and lists its writing in reading order", () => {
    const s = summarizeItems([stroke("1"), stroke("2"), note("n", "  second   idea ", 300, 0), text("t", "First idea", 0, 0), note("e", "", 0, 400)]);
    expect(s).toMatchObject({ drawings: 2, notes: 2, texts: 1, shapes: 0, pictures: 0 });
    expect(s.writing).toEqual(["First idea", "second idea"]);
    expect(describeSummary(s)).toBe("2 pen strokes · 2 notes · 1 text box");
    expect(describeSummary(summarizeItems([]))).toBe("An empty board");
  });

  it("says when restoring would replace newer work", () => {
    const small = summarizeItems([stroke("1")]);
    const big = summarizeItems([stroke("1"), stroke("2"), note("n", "x")]);
    expect(compareSummaries(small, big)).toMatch(/2 fewer things.*replaced/);
    expect(compareSummaries(big, small)).toMatch(/2 more things/);
    expect(compareSummaries(small, small)).toMatch(/same number/);
  });

  it("names why a backup was made, for app and browser file names", () => {
    expect(backupReason("20261205-131415-123-session-start.whitey")).toBe("When Whitey opened");
    expect(backupReason("2026-12-05T13-14-15-123Z-periodic.whitey")).toBe("Automatic, while you worked");
    expect(backupReason("20261205-131415-123-manual.whitey")).toBe("When you pressed Save");
    expect(backupReason("20261205-131415-123-before-upgrade-from-v2.whitey")).toBe("Before upgrading the board format");
    expect(backupReason("20261205-131415-123-something-new.whitey")).toBe("something new");
  });
});

describe("export", () => {
  const items: Item[] = [stroke("a", 0, 0), note("b", "hi", 500, 300), text("c", "far", 5000, 5000)];

  it("covers the whole board or just the selection, with padding", () => {
    const all = exportRegion(items, "board", new Set(), { minX: 0, minY: 0, maxX: 10, maxY: 10 })!;
    expect(all.items).toHaveLength(3);
    const sel = exportRegion(items, "selection", new Set(["b"]), { minX: 0, minY: 0, maxX: 10, maxY: 10 })!;
    expect(sel.items.map((i) => i.id)).toEqual(["b"]);
    expect(sel.bbox).toEqual({ minX: 500 - EXPORT_PADDING, minY: 300 - EXPORT_PADDING, maxX: 700 + EXPORT_PADDING, maxY: 420 + EXPORT_PADDING });
    expect(exportRegion(items, "selection", new Set(), { minX: 0, minY: 0, maxX: 1, maxY: 1 })).toBeNull();
    expect(exportRegion([], "board", new Set(), { minX: 0, minY: 0, maxX: 1, maxY: 1 })).toBeNull();
  });

  it("uses exactly the screen area for 'what's on screen'", () => {
    const screen = { minX: -10, minY: -10, maxX: 800, maxY: 600 };
    const r = exportRegion(items, "screen", new Set(), screen)!;
    expect(r.bbox).toBe(screen);
    expect(r.items.map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("scales the pixel size and lowers it for huge boards", () => {
    const b = { minX: 0, minY: 0, maxX: 1000, maxY: 500 };
    expect(exportPixelSize(b, 2, DESKTOP_LIMITS)).toEqual({ w: 2000, h: 1000, scale: 2, reduced: false });
    const huge = exportPixelSize({ minX: 0, minY: 0, maxX: 40000, maxY: 30000 }, 3, DESKTOP_LIMITS);
    expect(huge.reduced).toBe(true);
    expect(Math.max(huge.w, huge.h)).toBeLessThanOrEqual(DESKTOP_LIMITS.maxSide);
    expect(huge.w * huge.h).toBeLessThanOrEqual(DESKTOP_LIMITS.maxArea * 1.001);
  });

  it("knows which formats can be see-through or sized", () => {
    expect(supportsTransparency("png")).toBe(true);
    expect(supportsTransparency("svg")).toBe(true);
    expect(supportsTransparency("jpg")).toBe(false);
    expect(supportsTransparency("pdf")).toBe(false);
    expect(usesScale("svg")).toBe(false);
    expect(usesScale("pdf")).toBe(true);
    expect(exportFileName("pdf", "selection", new Date(2026, 11, 5))).toBe("Whitey selection 2026-12-05.pdf");
    expect(exportFileName("png", "screen", new Date(2026, 0, 9))).toBe("Whitey board 2026-01-09.png");
  });
});

describe("pdf", () => {
  it("writes a valid one-page PDF with the picture and a correct cross-reference table", () => {
    // A real 1600 × 1200 JPEG with a single purple mark.
    const jpeg = readFileSync(new URL("./fixtures/pdf-page.jpg", import.meta.url));
    const page = pdfPageSize(800, 600);
    expect(page).toEqual({ w: 600, h: 450 });
    const pdf = buildPdf({ jpeg, width: 1600, height: 1200 }, page, "Plan (draft) — ch.4");
    const text = new TextDecoder("latin1").decode(pdf);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain("/MediaBox [0 0 600 450]");
    expect(text).toContain("/Width 1600 /Height 1200");
    expect(text).toContain(`/Length ${jpeg.length}`);
    expect(Buffer.from(pdf).indexOf(jpeg)).toBeGreaterThan(0);
    expect(text).toContain("/Title (Plan \\(draft\\)  ch.4)");
    // Every xref offset points at the start of its object.
    const startxref = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(startxref, startxref + 4)).toBe("xref");
    const offsets = [...text.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(6);
    offsets.forEach((o, i) => expect(text.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });

  it("keeps huge pages within Acrobat's limit", () => {
    const p = pdfPageSize(40000, 10000);
    expect(Math.max(p.w, p.h)).toBeLessThanOrEqual(PDF_MAX_POINTS);
    expect(p.w / p.h).toBeCloseTo(4, 2);
  });
});
