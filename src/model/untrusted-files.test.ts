import { describe, expect, it } from "vitest";
import { parseArchiveManifest } from "./archive";
import { parseExtras } from "./archive-extras";
import { createDocument, parseDocument } from "./document";
import { sanitizeRecent } from "./recent";

const ITEMS = [
  { id: "s", type: "stroke", points: [0, 0, 1], width: 2 },
  { id: "r", type: "shape", kind: "rect", x1: 0, y1: 0, x2: 9, y2: 9, width: 2 },
  { id: "t", type: "text", x: 0, y: 0, w: 9, h: 9, text: "hi", fontSize: 20 },
];
const colors = (color: unknown) =>
  parseDocument(JSON.stringify({ ...createDocument(), items: ITEMS.map((i) => ({ ...i, color })) })).doc.items.map((i) => (i as { color: string }).color);

describe("files from elsewhere", () => {
  it("keep a real color and give anything else plain ink, without dropping the item", () => {
    expect(colors("#2E7BD6")).toEqual(["#2E7BD6", "#2E7BD6", "#2E7BD6"]);
    for (const bad of ["not a color", "url(x)", "#12345"]) expect(colors(bad)).toEqual(["#26262e", "#26262e", "#26262e"]);
  });

  it("keep a preview only when it is a whole picture address", () => {
    const good = "data:image/jpeg;base64,/9j+AA==";
    for (const thumb of [good, "data:image/png,hello", "data:image/jpeg;base64,AA AA", "data:image/svg+xml;base64,AA"]) {
      const kept = thumb === good ? good : undefined;
      const manifest = { format: "whitey-backup", version: 1, boards: [{ id: "abcd1", name: "x", thumb }] };
      expect(parseArchiveManifest(JSON.stringify(manifest)).boards[0].thumb).toBe(kept);
      expect(sanitizeRecent([{ path: "a", name: "a", at: 1, thumb }])[0].thumb).toBe(kept);
      const clip = JSON.stringify({ format: "whitey-clip", items: [{ ...ITEMS[1], color: "#222222" }] });
      expect(parseExtras(JSON.stringify({ stuff: [{ id: "e", clip, thumb }] }))!.stuff[0].thumb).toBe(kept);
    }
  });
});
