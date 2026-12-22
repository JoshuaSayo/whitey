import { expect, it } from "vitest";
import { buildPagePdf } from "./pdf";
import { textLayers, type TextRun } from "./pdf-text";

const run = (text: string, more: Partial<TextRun> = {}): TextRun => {
  const advances = Array.from(text, () => 0.5);
  return { text, face: "100px Lora", size: 20, advances, width: advances.length * 10, at: [1, 0, 0, 1, 0, 0], ...more };
};
const bbox = { minX: 100, minY: 200, maxX: 500, maxY: 400 };
const page = { w: 300, h: 150 };

/** Read a layer back the way a PDF reader does: codes, through each font's map. */
function decode(layer: ReturnType<typeof textLayers>, i = 0) {
  const maps = layer.objects(1).map(({ unicode }) => {
    const rows = [...unicode.matchAll(/^<(..)> <([0-9A-F]{4,})>$/gm)].map((m) => [m[1], m[2]] as const);
    return new Map(rows.map(([code, utf]) => [code, String.fromCharCode(...utf.match(/.{4}/g)!.map((h) => parseInt(h, 16)))]));
  });
  return layer.contents[i]
    .trim()
    .split("\n")
    .map((line) => [...line.matchAll(/\/F(\d+) \S+ Tf <([0-9A-F]+)> Tj/g)].map((m) => m[2].match(/../g)!.map((c) => maps[+m[1]].get(c)).join("")).join(""));
}

it("places invisible text from board units onto the page", () => {
  const layer = textLayers([{ ...page, bbox, runs: [run("Hana", { at: [1, 0, 0, 1, 140, 300] })] }]);
  // 40 units in and 100 up from the bottom, at 0.75 points per unit.
  expect(layer.contents[0]).toBe("BT 3 Tr 100 Tz 0.75 0 0 0.75 30 75 Tm /F0 20 Tf <48616E61> Tj ET\n");
  const turned = textLayers([{ ...page, bbox, runs: [run("Hana", { at: [0, 1, -1, 0, 140, 300], width: 30 })] }]);
  expect(turned.contents[0]).toContain("75 Tz 0 -0.75 0.75 0 30 75 Tm");
});

it("keeps every letter in every script, starting another font when one is full", () => {
  const letters = Array.from({ length: 150 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join("");
  const texts = ["Tahanan (ñ) \\ — “é”", "Привет 東京 🍜", letters, "Привет"];
  const layer = textLayers([{ ...page, bbox, runs: texts.map((t) => run(t)) }]);
  expect(decode(layer)).toEqual(texts);
  expect(layer.fonts[0].length).toBeGreaterThan(2);
  for (const { font } of layer.objects(1)) expect(Number(font.match(/LastChar (\d+)/)![1])).toBeLessThan(256);
});

it("keeps the widths of each board font apart", () => {
  const layer = textLayers([{ ...page, bbox, runs: [run("ii"), run("ii", { face: "100px Inter", advances: [0.25, 0.25] })] }]);
  expect(layer.objects(1).map((o) => o.font.match(/Widths \[(.*?)\]/)![1])).toEqual(["500", "250"]);
});

it("shares fonts between pages and leaves pages without text alone", () => {
  const img = { width: 1, height: 1, jpeg: new Uint8Array([255, 216, 0, 255, 217]) };
  const doc = Buffer.from(
    buildPagePdf([
      { img, page, text: { runs: [run("One")], bbox } },
      { img, page },
      { img, page, text: { runs: [run("Two")], bbox } },
    ]),
  ).toString("latin1");
  expect(doc.match(/\/Font << \/F0 13 0 R >>/g)).toHaveLength(2);
  expect(doc.match(/BT /g)).toHaveLength(2);
  // Every object is where the cross-reference table says.
  const entries = doc.slice(Number(doc.match(/startxref\n(\d+)/)![1])).split("\n");
  expect(entries[1]).toBe("0 15");
  for (let i = 1; i < 15; i++) expect(doc.slice(Number(entries[i + 2].slice(0, 10)))).toMatch(new RegExp(`^${i} 0 obj`));
  // Streams are as long as they say.
  for (const m of doc.matchAll(/\/Length (\d+) >>\nstream\n/g)) expect(doc.slice(m.index + m[0].length + Number(m[1]))).toMatch(/^\nendstream/);
});
