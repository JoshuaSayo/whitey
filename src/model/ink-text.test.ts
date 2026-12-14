import { describe, expect, it } from "vitest";
import { isConnector } from "./connectors";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { itemsBBox } from "./geometry";
import { convertWriting, writingRows } from "./ink-text";
import { isIdea, newIdea, newMap, type Idea } from "./mindmap";
import type { Item, StrokeItem } from "./types";

const pen = (id: string, y: number, x = 10): StrokeItem => ({
  id, type: "stroke", width: 2, color: "#623bdf", pressure: false,
  points: [x, y, 0.5, x + 2, y + 36, 0.5],
});
const input = [pen("c", 180), pen("b", 90), pen("a", 0)];
const text = ["Trip", "Train", "Fuji"];
const read = () => writingRows(input).map((r, i) => ({ ...r, text: text[i] }));
const options = {
  zoom: 1, noteColor: "#ffeaaa", palette: ["#34357a"], keep: false,
  fit: (n: Idea) => n, measure: () => ({ w: 165, h: 130 }),
};

describe("handwriting review", () => {
  it("reads a capital T as one letter without swallowing an underline", () => {
    const cross = { ...pen("top", 0), points: [0, 3, .5, 32, 1, .5] };
    const stem = pen("stem", 0, 16);
    const underline = { ...cross, id: "base", points: [0, 50, .5, 120, 50, .5] };
    expect(writingRows([cross, stem, underline]).map(row => row.ids)).toEqual([["top", "stem"], ["base"]]);
  });

  it("orders small handwriting by line, even if the lower word begins further left", () => {
    const tiny = (s: StrokeItem) => ({ ...s, width: 0.3, points: s.points.map(v => v * 0.2) });
    expect(writingRows([tiny(pen("b", 100)), tiny(pen("a", 0, 120))])[0].ids).toEqual(["a"]);
  });

  it("protects locked ink, highlighters, hidden layers, skipped rows and other objects", () => {
    const extras: Item[] = [{ ...pen("lock", 0), locked: true }, { ...pen("hidden", 0), hidden: true },
      { ...pen("marker", 0), highlight: true }, newMap({ x: 0, y: 0 }, 1, "#efefef")];
    const items = [...input, ...extras];
    expect(writingRows(items).flatMap(r => r.ids)).toEqual(["a", "b", "c"]);
    const rows = read();
    rows[1].text = "  ";
    const out = convertWriting(items, rows, options)!;
    expect(out.items.slice(0, -1)).toEqual([input[1], ...extras]);
    expect(out.items.at(-1)).toMatchObject({ id: out.selected, type: "text", color: "#623bdf", text: "Trip\nFuji" });
  });

  it("leaves stale or empty selections untouched and bounds review size", () => {
    expect(convertWriting(input, writingRows(input), options)).toBeUndefined();
    expect(convertWriting(input.slice(1), read(), options)).toBeUndefined();
    expect(writingRows(Array.from({ length: 51 }, (_, i) => pen(String(i), 100 * i)))).toEqual([]);
    expect(writingRows(Array.from({ length: 301 }, (_, i) => pen(String(i), 0)))).toEqual([]);
  });

  it("makes editable, serializable topics below retained pen marks, including literal punctuation", () => {
    const rows = read();
    rows[1].text = "- 1. Train";
    const out = convertWriting(input, rows, { ...options, keep: true, map: "" })!;
    expect(out.items.slice(0, 3)).toEqual(input);
    const data = serializeDocument({ ...createDocument(), items: [...out.items] });
    const { doc } = parseDocument(data);
    const topics = doc.items.filter(isIdea);
    expect(topics.map(n => n.text)).toEqual(["Trip", "- 1. Train", "Fuji"]);
    expect(topics.map(n => n.topic.parent)).toEqual([undefined, out.selected, out.selected]);
    expect(itemsBBox(topics).minY).toBeGreaterThan(itemsBBox(input).maxY);
  });

  it("keeps a lone handwritten idea as an editable root and never discards a blank first line", () => {
    const rows = read();
    rows[0].text = rows[1].text = "";
    const out = convertWriting(input, rows, { ...options, map: "" })!;
    expect(out.items.slice(0, 2)).toEqual(input.slice(1));
    expect(out.items.at(-1)).toMatchObject({ type: "note", text: "Fuji", topic: { order: 0 } });
    expect(itemsBBox(out.items.slice(-1)).minY).toBeGreaterThan(itemsBBox(input).maxY);
  });

  it("extends a folded map after existing children and rejects a locked destination", () => {
    const root = { ...newMap({ x: 0, y: 0 }, 1, "#eee"), topic: { folded: true as const, order: 0 } };
    const child = newIdea(root, 7, [], 0);
    const config = { ...options, map: root.id };
    const items = [...input, root, child];
    const out = convertWriting(items, read(), config)!;
    const topics = out.items.filter(isIdea);
    expect(topics[0].topic.folded).toBeUndefined();
    expect(topics.slice(1).map(n => n.topic.order)).toEqual([7, 8, 9, 10]);
    expect(root.topic.folded).toBe(true);
    expect(convertWriting([...input, { ...root, locked: true }], read(), config)).toBeUndefined();
    expect(convertWriting(input, read(), config)).toBeUndefined();
  });

  it("keeps a connector on the topic that replaced its grouped pen stroke", () => {
    const arrow: Item = { id: "edge", type: "shape", kind: "arrow", width: 2, color: "#404040", fill: false,
      x1: 1, y1: 2, x2: 400, y2: 10, connector: { from: "b", route: "straight", heads: "end" } };
    const items = [...input.map(s => ({ ...s, groupId: "letters" })), arrow];
    const rows = writingRows(items).map((r, i) => ({ ...r, text: text[i] }));
    const result = convertWriting(items, rows, { ...options, map: "" })!;
    expect(result.items.find(isConnector)?.connector.from).toBe(result.items.filter(isIdea)[1].id);
  });
});
