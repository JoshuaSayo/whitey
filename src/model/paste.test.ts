import { describe, expect, it } from "vitest";
import { cleanPastedText, parseClip, pasteOffset, plainTextOf, serializeClip, translateAll, withNewIds } from "./paste";
import { frameState, type Item, type NoteItem, type TextItem } from "./types";
import { lettering } from "./lettering";
import { duplicateItems } from "./operations";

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

  it("recovers a partial clip for paste but refuses to use it to decide which files are unused", () => {
    const invalid = { id: "lost", type: "image", src: "f".repeat(64) + ".png", x: 1, y: 2, w: 0, h: 50 };
    const raw = JSON.stringify({ format: "whitey-clip", items: [note("keep"), invalid] });
    expect(parseClip(raw)?.map(i => i.id)).toEqual(["keep"]);
    expect(parseClip(raw, { strict: true })).toBeNull();
  });

  it("never pastes an orphaned destination, even from an older My Stuff entry", () => {
    const items: Item[] = [
      { ...note("plan"), jump: { kind: "frame", id: "rings" } },
      { ...note("local"), jump: { kind: "spot", id: "secret" } },
      { ...text("link"), jump: { kind: "frame", id: "local" } },
    ];
    const legacy = JSON.stringify({ format: "whitey-clip", items });
    expect(parseClip(legacy)?.map((i) => i.jump)).toEqual([undefined, undefined, undefined]);
    expect(serializeClip(items)).not.toContain('"jump"');
    expect(withNewIds(items).some((i) => i.jump)).toBe(false);
    expect(items[0].jump).toEqual({ kind: "frame", id: "rings" });
  });

  it("rejects an ambiguous legacy payload and removes references to missing panels and private cues", () => {
    const duplicate = [text("one"), note("one")];
    expect(parseClip(JSON.stringify({ format: "whitey-clip", items: duplicate }))).toBeNull();
    const old = text("letter", 0, {
      panelId: "old-mask", bleed: true, frameId: "old-page",
      letter: { ...lettering(), cue: "old-cue", join: "old-balloon" },
    });
    const raw = JSON.stringify({ format: "whitey-clip", items: [old] });
    const parsed = parseClip(raw)!;
    expect(parsed).toHaveLength(1);
    expect(JSON.stringify(parsed)).not.toContain("old-");
    expect(serializeClip([old])).not.toContain("old-");
  });

  it("remaps imported panel ownership together with topic parents and connector endpoints", () => {
    const items: Item[] = [
      { id: "panel", type: "shape", kind: "rect", x1: 0, y1: 0, x2: 500, y2: 500,
        width: 2, fill: false, color: "#222222", panel: { radius: 0 } },
      { ...note("root"), panelId: "panel", topic: { order: 0 } },
      { ...note("child"), x: 260, panelId: "panel", topic: { parent: "root", order: 0 } },
      { id: "edge", type: "shape", kind: "arrow", panelId: "panel", x1: 2, y1: 3, x2: 330, y2: 80,
        width: 2, fill: false, color: "#222222", connector: { from: "root", to: "child", route: "straight", heads: "end" } },
    ];
    const [panel, root, child, edge] = withNewIds(parseClip(serializeClip(items))!);
    expect(child).toMatchObject({ panelId: panel.id, topic: { parent: root.id } });
    expect(edge).toMatchObject({ panelId: panel.id, connector: { from: root.id, to: child.id } });
    expect(child[frameState]).toBe(panel);
  });

  it("keeps a same-board Duplicate's local destination", () => {
    const linked = { ...note("one"), jump: { kind: "spot" as const, id: "saved" } };
    const dup = duplicateItems([linked], new Set(["one"]));
    expect(dup.items.find(i => i.id === dup.newIds[0])?.jump).toEqual(linked.jump);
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
