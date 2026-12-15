import { describe, expect, it } from "vitest";
import { createDocument } from "./document";
import { boardTitle, transferCode, transferName, expectedCode, handoffCopy, manifest, transferSize } from "./handoff";
import type { NoteItem } from "./types";
const note: NoteItem = {
  id: "a",
  type: "note",
  x: 0,
  y: 0,
  w: 120,
  h: 100,
  text: "Letter",
  color: "#fff",
  fontSize: 18,
};
describe("device handoff", () => {
  it("keeps local navigation but excludes other tabs and hidden attachments from a visible copy", () => {
    const image = "a".repeat(64) + ".png";
    const doc = {
      ...createDocument(),
      spots: [{ id: "lake", name: "Lake", x: 0, y: 0, zoom: 1 }],
      items: [
        { ...note, jump: { kind: "spot" as const, id: "lake" } },
        { ...note, id: "b", jump: { board: "ref1", kind: "spot" as const, id: "lake" } },
        { ...note, id: "h", hidden: true as const, edge: "left" as const, photo: image },
      ],
      assets: { [image]: "AQID" },
    };
    const copy = handoffCopy(doc, false);
    expect(copy.items).toHaveLength(2);
    expect(copy.items[0].jump?.id).toBe("lake");
    expect(copy.items[1].jump).toBeUndefined();
    expect(copy.assets).toBeUndefined();
    expect(manifest(copy).images).toEqual([]);
    expect(manifest(handoffCopy(doc, true)).images).toEqual([image]);
    expect(manifest(doc)).toMatchObject({ count: 3, hidden: 1, localLinks: 1 });
    expect(doc.items[1].jump?.board).toBe("ref1");
  });
  it("matches the same code after a common duplicate save suffix and keeps titles readable", () => {
    const code = transferCode("abcdef012345" + "0".repeat(52));
    expect(code).toBe("ABCD-EF01-2345");
    const name = transferName(" Trip / Tokyo: 旅", code);
    expect(boardTitle(name)).toBe("Trip Tokyo 旅");
    expect(expectedCode(name.replace(".whitey", " (1).whitey"))).toBe(code);
    expect(expectedCode("My board.whitey")).toBeUndefined();
    expect(transferSize(100)).toBe("100 B");
    expect(transferSize(1048576)).toBe("1.0 MB");
  });
});
