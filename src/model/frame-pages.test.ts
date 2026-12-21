import { it, expect } from "vitest";
import { framePages } from "./frame-pages";
import { resolvePanels } from "./masks";
import { buildPagePdf } from "./pdf";
import { captureNew, makeFrame, resolveFrameIds } from "./board-frames";
import { placePages } from "./pdf-pages";
import type { Item, StrokeItem } from "./types";

const mark: StrokeItem = {
  id: "s",
  type: "stroke",
  width: 4,
  highlight: true,
  points: [5, 12, 0.5, 60, 20, 0.5],
  pressure: false,
  color: "#ffd500",
};
const first = { ...makeFrame({ minX: 0, minY: 0, maxX: 125, maxY: 300 }, "One", 0), frameOrder: 1 };
const second = { ...first, id: "other", frame: "Two", frameOrder: 0 };
it("defaults to board order and excludes hidden, unrelated and off-page work", () => {
  const items: Item[] = [
    first,
    second,
    { ...mark, frameId: first.id },
    { ...mark, id: "other-ink", frameId: second.id },
    { ...mark, id: "secret" },
    { ...mark, frameId: first.id, hidden: true, id: "hidden" },
    { ...mark, id: "away", points: [410, 880, 1], frameId: first.id },
  ];
  expect(framePages(items).map((p) => [p.name, p.items.map((i) => i.id)])).toEqual([
    ["Two", ["other-ink"]],
    ["One", ["s"]],
  ]);
  expect(framePages([{ ...first, hidden: true }, ...items.slice(1)]).map((p) => p.name)).toEqual(["Two"]);
});
it("uses the same masked and reflowed bounds in the frame check and the exported page", () => {
  const panel = { ...first, id: "panel", frame: undefined, panel: { radius: 0 }, frameId: first.id, x2: 75 };
  const items = resolvePanels([
    first, second, panel,
    { ...mark, id: "foreign", frameId: second.id, panelId: panel.id },
    { ...mark, id: "outside", frameId: first.id, panelId: panel.id, points: [95, 30, .5, 111, 32, .5] },
    { ...mark, id: "ink", frameId: first.id, panelId: panel.id },
    { id: "reflowed", type: "text", x: 5, y: -90, w: 85, h: 20, fontSize: 20, color: "#333333",
      text: "Restored type", frameId: first.id },
  ]);
  const pages = framePages(items, i => i.id === "reflowed"
    ? { minX: 5, minY: -90, maxX: 90, maxY: 45 } : { minX: 0, minY: 0, maxX: 120, maxY: 300 });
  expect(pages.map(p => [p.id, p.items.map(i => i.id)])).toEqual([[first.id, ["panel", "ink", "reflowed"]]]);
});

it("keeps a renamed PDF sheet at its original paper size", () => {
  const placed = placePages([], [{ number: 3, width: 360, height: 480, src: "sheet.jpg" }], "grid", {
    x: 240,
    y: 320,
  });
  const items = resolveFrameIds(placed.items).map((i) => (i.type === "shape" ? { ...i, frame: "Notes" } : i));
  const [page] = framePages(captureNew(items, [...items, mark]));
  expect(page.box).toEqual({ minX: 0, minY: 0, maxX: 480, maxY: 640 });
  expect(page.items.map((i) => i.type)).toEqual(["image", "stroke"]);
  expect(page.name).toBe("Notes");
  expect(page.paper).toBe(true);
});
it("prefers the active annotation frame for overlapping pages without changing locked content", () => {
  const before = [first, second];
  expect(captureNew(before, [...before, mark], second.id)[2].frameId).toBe(second.id);
  const locked = [first, { ...second, locked: true as const }];
  expect(captureNew(locked, [...locked, mark], second.id)[2].frameId).toBe(first.id);
});
it("writes the correct ordered page tree, media boxes and byte offsets", () => {
  const img = { width: 1, height: 1, jpeg: new Uint8Array([255, 216, 0, 255, 217]) };
  const doc = buildPagePdf([
    { img, page: { w: 101, h: 202 } },
    { img, page: { w: 410, h: 330 } },
  ]);
  const s = Buffer.from(doc).toString("latin1");
  expect(s).toContain("/Kids [3 0 R 6 0 R] /Count 2");
  expect(s).toContain("/MediaBox [0 0 101 202]");
  expect(s).toContain("/MediaBox [0 0 410 330]");
  const ptr = Number(s.match(/startxref\n(\d+)/)![1]);
  const entries = s.slice(ptr).split("\n");
  expect(entries.slice(0, 2)).toEqual(["xref", "0 10"]);
  for (let i = 1; i <= 9; i++)
    expect(s.slice(Number(entries[i + 2].slice(0, 10)))).toMatch(new RegExp("^" + i + " 0 obj"));
  expect(() => buildPagePdf([])).toThrow();
});
