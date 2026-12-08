import { describe, expect, it } from "vitest";
import { cleanPastedText, parseClip, pasteOffset, plainTextOf, serializeClip, translateAll, withNewIds } from "./paste";
import type { Item, NoteItem, TextItem } from "./types";

const text = (id: string, x = 0, extra: Partial<TextItem> = {}): TextItem => ({
  id,
  type: "text",
  x,
  y: 0,
  w: 100,
  h: 31.2,
  text: "Hi",
  color: "#26262e",
  fontSize: 24,
  ...extra,
});
const note = (id: string): NoteItem => ({ id, type: "note", x: 0, y: 0, w: 200, h: 150, text: " Buy milk ", color: "#fff1a6", fontSize: 20 });

describe("copy and paste helpers", () => {
  it("round-trip Whitey items through the clipboard payload, dropping invalid ones", () => {
    const items: Item[] = [text("a"), note("n")];
    expect(parseClip(serializeClip(items))).toEqual(items);
    expect(parseClip("plain words")).toBeNull();
    expect(parseClip('{"format":"other","items":[]}')).toBeNull();
    expect(parseClip('{"format":"whitey-clip","items":[{"type":"image","id":"x","src":"../evil.png","x":0,"y":0,"w":1,"h":1}]}')).toBeNull();
  });

  it("give pasted items new ids and a new shared group", () => {
    const out = withNewIds([text("a", 0, { groupId: "g" }), text("b", 0, { groupId: "g" }), text("c")]);
    expect(out.map((i) => i.id)).not.toContain("a");
    expect(out[0].groupId).toBe(out[1].groupId);
    expect(out[0].groupId).not.toBe("g");
    expect(out[2].groupId).toBeUndefined();
  });

  it("step a paste diagonally until it no longer sits exactly on a copy", () => {
    const board = [text("a", 0), text("b", 10)];
    expect(pasteOffset([text("p", 500)], board, 10)).toBe(0);
    // lands on a, then on b (10 to the right is not the same spot: b is at y 0, the step also moves y)
    expect(pasteOffset([text("p", 0)], board, 10)).toBe(10);
    const stacked = [text("a", 0), { ...text("b", 10), y: 10 }];
    expect(pasteOffset([text("p", 0)], stacked, 10)).toBe(20);
    // a different kind of item in the same spot does not count
    expect(pasteOffset([{ ...note("p"), x: 0 }], board, 10)).toBe(0);
    expect(translateAll([text("p", 0)], 5, 5)[0]).toMatchObject({ x: 5, y: 5 });
  });

  it("extract plain text and clean pasted text", () => {
    expect(plainTextOf([note("n"), text("t"), text("e", 0, { text: "  " })])).toBe("Buy milk\n\nHi");
    expect(cleanPastedText("\r\n\r\nline one  \r\n\tline two\r\n\r\n")).toBe("line one\n    line two");
    expect(cleanPastedText("x".repeat(30), 10)).toHaveLength(10);
  });
});
