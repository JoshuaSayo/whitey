import { afterEach, describe, expect, it, vi } from "vitest";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { duplicateItems } from "./operations";
import { findMatches } from "./find";
import { ideaLines, makeStickyNotes } from "./ideas";
import { writingRows } from "./ink-text";
import { parseClip, serializeClip } from "./paste";
import { checklistIdeas, checklistLineAt, layoutNote, styleLines, toggleCheck } from "./checklist";
import { buildSvg } from "../render/export";
import { noteLayout, wrapLines } from "../render/renderer";
import { frameState, type NoteItem, type Panel, type StrokeItem } from "./types";

const note: NoteItem = {
  type: "note", id: "n", x: 10, y: 20, w: 128, h: 240, fontSize: 20, color: "#fff1a6",
  text: "Title\n☑ Send a postcard\n• Travel\n☐ Read",
};

// Fixed glyph widths stand in for the device font in this headless test.
const ctx = { measureText: (s: string) => ({ width: [...s].length * 10 }) } as CanvasRenderingContext2D;
afterEach(() => vi.unstubAllGlobals());

describe("checklist drawing", () => {
  it("wraps long words after a space without letting the end vanish off the sticky", () => {
    expect(wrapLines(ctx, "a watermelon", 50)).toEqual(["a", "water", "melon"]);
  });

  it("exports a single progress count and strikes every wrapped part of a completed task", () => {
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) });
    const svg = buildSvg([note], { minX: 10, minY: 20, maxX: 138, maxY: 260 }, null, {});
    expect(svg).toContain(">1/2 done</text>");
    expect(svg.match(/text-decoration="line-through"/g)).toHaveLength(3);
    expect(svg).toContain(">Read</text>");
    expect(svg).toContain(">Travel</text>");
    expect(svg).toContain(">Title</text>");
  });
});

describe("editing checklist lines", () => {
  it("changes only the highlighted lines, excluding the line at a trailing selection boundary", () => {
    const text = "Title\nCall\nVisit\nFooter";
    expect(styleLines(text, "check", 7, 17)).toEqual({ start: 6, end: 16, text: "☐ Call\n☐ Visit" });
    expect(styleLines(text, "bullet", 8, 9).text).toBe("• Call");
  });

  it("styles all nonblank lines without a selection, preserves checked states and avoids stacked markers", () => {
    const text = "Plan\n \n☑ Eat\n• Sleep\n☐ Ask";
    expect(styleLines(text, "check", 8, 8).text).toBe("☐ Plan\n \n☑ Eat\n☐ Sleep\n☐ Ask");
    expect(styleLines(text, "bullet").text).toBe("• Plan\n \n• Eat\n• Sleep\n• Ask");
    expect(styleLines(text, "plain").text).toBe("Plan\n \nEat\nSleep\nAsk");
    expect(styleLines("•dot\n☐symbol\n-24", "plain").text).toBe("•dot\n☐symbol\n-24");
  });

  it("does not duplicate pasted Markdown markers when converting to bullets", () => {
    expect(styleLines("- Book\n* Share\n- [x] Finish", "bullet").text).toBe("• Book\n• Share\n• Finish");
  });

  it("only toggles the requested task, not its heading, bullet or adjacent duplicate", () => {
    const text = "Today\n• Ask\n☐ Ask\n☐ Ask";
    const checked = toggleCheck(text, 2);
    expect(checked).toBe("Today\n• Ask\n☑ Ask\n☐ Ask");
    expect(toggleCheck(checked, 2)).toBe(text);
    for (const n of [-1, 0, 1, 4]) expect(toggleCheck(text, n)).toBe(text);
  });

  it("keeps checked tasks readable to Find and unchanged in duplicate, clipboard and board round trips", () => {
    const item = { ...note, text: toggleCheck("☐ Café\n☐ Tea", 0) };
    const saved = serializeDocument({ ...createDocument(), items: [item] });
    const after = parseDocument(saved).doc.items;
    expect(findMatches(after, "cafe").map(m => m.id)).toEqual(["n"]);
    const copies = duplicateItems(after, new Set(["n"])).items;
    expect(parseClip(serializeClip(copies))).toMatchObject([
      { id: "n", text: "☑ Café\n☐ Tea" }, { text: "☑ Café\n☐ Tea" },
    ]);
  });
});

describe("checklist layout", () => {
  const layout = (n: NoteItem) => layoutNote(n, 14, (s, w) => wrapLines(ctx, s, w));

  it("keeps wrapped continuations indented, with one checkbox per source line", () => {
    const body = layout(note);
    expect(body.rows.map(r => r.text)).toEqual(["Title", "Send a", "postcar", "d", "Travel", "Read"]);
    expect(body.rows[2].x).toBe(body.rows[1].x);
    expect(body.rows[0].x).toBeLessThan(body.rows[2].x);
    const tap = (x: number, y: number) => checklistLineAt(note, body, { x, y });
    expect(tap(32, 70)).toBe(1);
    expect(tap(32, 96)).toBeUndefined(); // continuation
    expect(tap(32, 148)).toBeUndefined(); // bullet
    expect(tap(32, 174)).toBe(3);
    expect(tap(60, 174)).toBeUndefined(); // text
    expect(tap(32, 44)).toBeUndefined(); // title
  });

  it("checks the same box after a turn and ignores locked, hidden or clipped tasks", () => {
    const turned = { ...note, rot: Math.PI / 2 };
    // Rotate (32, 70) by a quarter turn about (74, 140).
    expect(checklistLineAt(turned, layout(turned), { x: 144, y: 98 })).toBe(1);
    for (const n of [{ ...note, hidden: true as const }, { ...note, locked: true as const }, { ...note, h: 40 }]) {
      expect(checklistLineAt(n, layout(n), { x: 32, y: 70 })).toBeUndefined();
    }
  });

  it("keeps a checklist created at maximum zoom inside its paper", () => {
    const tiny = { ...note, x: 0, y: 0, w: 220 / 16, h: 160 / 16, text: "☐ A", fontSize: 20 / 16 };
    const body = noteLayout(ctx, tiny);
    expect(body.rows[0].x).toBeLessThan(tiny.w / 2);
    expect(body.progress?.y).toBeLessThan(tiny.h);
    expect(checklistLineAt(tiny, body, { x: 22 / 16, y: 25 / 16 })).toBe(0);
  });

  it("ignores checks outside a cropped panel unless the note can bleed", () => {
    const panel: Panel = { id: "p", type: "shape", kind: "rect", color: "#000000", width: 1, fill: false,
      x1: 50, y1: 10, x2: 180, y2: 260, panel: { radius: 0 } };
    const clipped = { ...note, panelId: "p", [frameState]: panel };
    const tap = { x: 32, y: 70 };
    expect(checklistLineAt(clipped, layout(clipped), tap)).toBeUndefined();
    expect(checklistLineAt({ ...clipped, bleed: true }, layout(clipped), tap)).toBe(1);
  });

  it("leaves literal symbols alone on map topics and gives no progress count to bullets", () => {
    const topic = { ...note, text: "☐ Title", topic: { order: 0 } };
    expect(layout(topic).rows.map(r => r.text)).toEqual(["☐ Title"]);
    expect(layout(topic).progress).toBeUndefined();
    expect(layout({ ...note, text: "• Title" }).progress).toBeUndefined();
  });
});

describe("one checklist from reviewed ideas", () => {
  const options = { zoom: 1, center: { x: 0, y: 0 }, aspect: 1.6, color: "#fff1a6", measure: () => 190 };

  it("reads pasted checkbox states and skips blanks without evading the review limit", () => {
    const rows = ideaLines(" - [x] Call Bea\r\n\n[ ] Read\n• Travel\n☑ Eat");
    expect(makeStickyNotes([], checklistIdeas(rows), options)?.notes).toMatchObject([
      { text: "☑ Call Bea\n☐ Read\n☐ Travel\n☑ Eat" },
    ]);
    expect(checklistIdeas(ideaLines("a\n".repeat(51)))).toEqual([]);
    expect(checklistIdeas(ideaLines(" \n"))).toEqual([]);
  });

  it("keeps skipped handwriting and merges only approved lines on replacement", () => {
    const strokes = [20, 120, 220, 320].map((y, i): StrokeItem => ({
      id: String(i), type: "stroke", width: 2, color: "#222222", pressure: false, points: [0, y, .5, 30, y + 20, .5],
    }));
    const lines = writingRows(strokes).map((source, i) => ({
      source, text: ["Write", "the story", "", "Share"][i], join: i === 1,
    }));
    const list = checklistIdeas(lines);
    expect(makeStickyNotes(strokes, list, options)?.items).toHaveLength(5);
    const result = makeStickyNotes(strokes, list, { ...options, keep: false })!;
    expect(result.items).toMatchObject([{ id: "2" }, { text: "☐ Write the story\n☐ Share" }]);
    expect(makeStickyNotes(strokes.slice(0, 3), list, options)).toBeUndefined();
  });
});
