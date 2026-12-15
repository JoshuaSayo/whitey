import { describe, expect, it } from "vitest";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { bboxIntersects, itemBBox, itemsBBox } from "./geometry";
import { writingRows } from "./ink-text";
import { ideaLines, makeStickyNotes, reviewedIdeas } from "./ideas";
import { isConnector } from "./connectors";
import type { Item, StrokeItem } from "./types";

const pen = (id: string, y: number): StrokeItem => ({
  id, type: "stroke", width: 3, color: "#473982", pressure: false,
  points: [120, y, .5, 150, y + 30, .5],
});
const marks = [pen("c", 220), pen("b", 120), pen("a", 20)];
const fromInk = () => writingRows(marks).map((source, i) => ({
  source, text: ["Find the", "ticket", "Call Bea"][i], join: i === 1,
}));
const options = { zoom: 1, center: { x: 0, y: 0 }, aspect: 1.6, color: "#fff1a6", measure: () => 80 };

describe("Ideas to sticky notes", () => {
  it("reads a pasted list in order, ignoring empty lines without rewriting punctuation or duplicates", () => {
    const rows = ideaLines(" \r\n   A & B \r\n A & B\n\t \r<draft>\r 1. Start!  ");
    expect(rows.map(r => r.text)).toEqual(["A & B", "A & B", "<draft>", "1. Start!"]);
  });

  it("joins wrapping in the preview without destroying editable lines or crossing a skipped line", () => {
    const lines = fromInk();
    const preview = () => reviewedIdeas(lines).map(i => i.text);
    expect(preview()).toEqual(["Find the ticket", "Call Bea"]);
    lines[2].join = true;
    expect(preview()).toEqual(["Find the ticket Call Bea"]);
    lines[1].text = "  ";
    expect(preview()).toEqual(["Find the", "Call Bea"]);
    expect(lines[0].text).toBe("Find the");
  });

  it("retains all ink by default, places notes below it and creates ordinary editable notes", () => {
    const output = makeStickyNotes(marks, fromInk(), options)!;
    marks.forEach((m, i) => expect(output.items[i]).toBe(m));
    expect(itemsBBox(output.notes).minY).toBeGreaterThan(itemsBBox(marks).maxY);
    expect(new Set(output.notes.map(n => n.id)).size).toBe(2);
    const { doc } = parseDocument(serializeDocument({ ...createDocument(), items: output.items }));
    expect(doc.items.slice(-2)).toMatchObject([
      { type: "note", text: "Find the ticket", color: "#fff1a6" }, { type: "note", text: "Call Bea" },
    ]);
    expect(output.notes.every(n => !n.topic && !n.groupId)).toBe(true);
  });

  it("only replaces reviewed ink on request and transfers both joined sources to the new note", () => {
    const arrow = (id: string, from: string): Item => ({
      id, type: "shape", kind: "arrow", width: 2, color: "#343434", fill: false,
      x1: 2, y1: 10, x2: 5, y2: 7, connector: { from, route: "straight", heads: "end" },
    });
    const board = [...marks, { ...pen("high", 330), highlight: true as const }, arrow("l", "a"), arrow("r", "b")];
    const lines = fromInk();
    lines[2].text = " ";
    const { items, notes } = makeStickyNotes(board, lines, { ...options, keep: false })!;
    expect(items.slice(0, 2)).toEqual([marks[0], board[3]]);
    expect(items.map(i => i.id)).toEqual(["c", "high", "l", "r", notes[0].id]);
    expect(items.filter(isConnector).map(a => a.connector.from)).toEqual([notes[0].id, notes[0].id]);
    expect(board.filter(isConnector).map(a => a.connector.from)).toEqual(["a", "b"]);
  });

  it("refuses empty, stale, locked and oversized batches without creating partial notes", () => {
    expect(makeStickyNotes([], ideaLines("\n   "), options)).toBeUndefined();
    expect(makeStickyNotes(marks.slice(1), fromInk(), options)).toBeUndefined();
    const locked = { ...marks[0], locked: true as const };
    const source = { ...fromInk()[2].source, strokes: [locked] };
    expect(makeStickyNotes([locked], [{ source, text: "A" }], { ...options, keep: false })).toBeUndefined();
    expect(makeStickyNotes([], ideaLines("Idea\n".repeat(51)), options)).toBeUndefined();
  });

  it("lays out tall notes without overlap, in reading order, away from previous work", () => {
    const lines = ideaLines("one\ntwo\nthree\nfour");
    const board = [pen("old", 0)];
    const { notes } = makeStickyNotes(board, lines, { ...options, measure: n => n.text === "two" ? 480 : 80 })!;
    expect(notes[1].h).toBeGreaterThanOrEqual(480);
    expect(notes[0].x).toBeLessThan(notes[1].x);
    for (const [i, n] of notes.entries()) {
      for (const other of [...board, ...notes.slice(0, i)]) expect(bboxIntersects(itemBBox(n), itemBBox(other))).toBe(false);
    }
    const phone = makeStickyNotes([], lines.slice(0, 3), { ...options, aspect: .5, zoom: 2 })!;
    expect(phone.notes.map(n => n.x)).toEqual([phone.notes[0].x, phone.notes[0].x, phone.notes[0].x]);
    expect(phone.notes[2].y).toBeGreaterThan(phone.notes[1].y);
    expect(phone.notes[0].w).toBeCloseTo(notes[0].w / 2);
  });
});
