import { describe, expect, it } from "vitest";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { hitTest, translateItem, topItemAt, scaleItem } from "./geometry";
import { bindPanel, captureInPanel, cleanCrop, insidePanel, recrop, resolvePanels, withContents } from "./masks";
import { asPanel, divide, episode, slicePlan } from "./panels";
import { Timeline, changeFrame, parseTape } from "./replay";
import { duplicateItems } from "./operations";
import { followTargets } from "./connectors";
import { buildTemplate } from "./templates";
import { frameState, isHidden, type ImageItem, type Panel, type StrokeItem } from "./types";
import { packSlices } from "./zip";

const photo: ImageItem = { id: "p", type: "image", src: "0123456789abcdef.png", x: 15, y: 20, w: 200, h: 100 };
const pen: StrokeItem = {
  id: "s",
  type: "stroke",
  color: "#123456",
  width: 3,
  pressure: false,
  points: [5, 30, 1, 205, 30, 1],
};
const panel = asPanel({
  id: "a",
  type: "shape",
  kind: "rect",
  x1: 0,
  y1: 0,
  x2: 150,
  y2: 100,
  width: 2,
  color: "#123456",
  fill: false,
});
const crop = { kind: "circle" as const, x: 0.25, y: 0, w: 0.5, h: 1 };

describe("format 10 and cropping", () => {
  it("leaves format 9 pictures and ordinary rectangles untouched", () => {
    const items = [photo, pen, { ...panel, panel: undefined }];
    const result = parseDocument(JSON.stringify({ ...createDocument(), version: 9, items }));
    expect(result.doc.version).toBe(21);
    expect(result.doc.items).toEqual(items);
    expect(result.droppedItems).toBe(0);
  });
  it("round trips normalized freehand crops and panel links without embedding a live panel reference", () => {
    const picture = bindPanel(recrop(photo, { ...crop, kind: "free", path: [0, 0, 1, 0, 0.5, 1] }), panel);
    const text = serializeDocument({ ...createDocument(), items: [panel, picture] });
    const { doc } = parseDocument(text);
    expect(text).not.toContain("frameState");
    expect(doc.items[1][frameState]).toBe(doc.items[0]);
    expect(doc.items[1]).toEqual(picture);
  });
  it("rejects malformed crops instead of silently exposing the full asset", () => {
    for (const c of [
      { ...crop, w: 2 },
      { ...crop, x: NaN },
      { ...crop, kind: "free", path: [0, 2, 3] },
    ]) {
      expect(cleanCrop(c)).toBeUndefined();
      expect(parseDocument(JSON.stringify({ ...createDocument(), items: [{ ...photo, crop: c }] })).doc.items).toEqual([]);
    }
  });
  it("restores a rotated and flipped original at the same point", () => {
    const a = { ...photo, rot: 1.1, flipX: true as const, flipY: true as const };
    const result = recrop(recrop(a, { ...crop, x: 0.1, y: 0.2, h: 0.6 }));
    for (const key of ["x", "y", "w", "h"] as const) expect(result[key]).toBeCloseTo(a[key]);
    expect(result.src).toBe(photo.src);
  });
  it("skips cropped pixels in hit tests", () => {
    expect(hitTest(recrop(photo, crop), { x: 66, y: 21 }, 0)).toBe(false);
    expect(hitTest(recrop(photo, crop), { x: 115, y: 70 }, 0)).toBe(true);
    const triangle = recrop(photo, { ...crop, kind: "free", path: [0, 0, 1, 0, 0, 1] });
    expect(hitTest(triangle, { x: 145, y: 95 }, 0)).toBe(false);
    expect(hitTest(triangle, { x: 75, y: 30 }, 0)).toBe(true);
  });
  it("applies the latest protected image to earlier recorded frames", () => {
    const masked = recrop(photo, crop);
    const tape = parseTape(
      JSON.stringify({ version: 1, frames: [changeFrame([], [photo], 1), changeFrame([photo], [masked], 500)] }),
    );
    expect(new Timeline(tape).at(300)).toEqual([masked]);
    expect(new Timeline({ ...tape, frames: tape.frames.slice(0, 1) }, undefined, false, [masked]).at(300)).toEqual([masked]);
  });
});
describe("smart panels", () => {
  it("only captures strokes beginning inside, including rotated panels and ellipses", () => {
    const round = { ...panel, kind: "ellipse" as const, rot: Math.PI / 2 };
    expect(captureInPanel([round], pen, { x: 75, y: 110 }).panelId).toBe("a");
    expect(captureInPanel([round], pen, { x: 5, y: 3 })).toBe(pen);
    expect(captureInPanel([{ ...panel, locked: true }], pen, { x: 5, y: 3 })).toBe(pen);
  });
  it("moves the panel with its attached items and keeps duplicates independent", () => {
    const items = [panel, bindPanel(pen, panel)];
    const ids = withContents(items, new Set(["a"]));
    expect(ids.has("s")).toBe(true);
    const moved = resolvePanels(items.map((i) => translateItem(i, 100, 0)));
    expect(moved[1][frameState]).toBe(moved[0]);
    expect(hitTest(moved[1], { x: 288, y: 30 }, 1)).toBe(false);
    expect(hitTest({ ...moved[1], bleed: true }, { x: 288, y: 30 }, 1)).toBe(true);
    const copy = followTargets(duplicateItems(items, ids, 30).items);
    expect(copy[3][frameState]).toBe(copy[2]);
    expect(copy[3].panelId).not.toBe("a");
  });
  it("ignores hidden panels and excludes guides from episode previews", () => {
    const items = [{ ...panel, hidden: true as const }, bindPanel(pen, panel)];
    expect(isHidden(resolvePanels(items)[1])).toBe(true);
    const story = episode(buildTemplate("webtoon").items);
    expect(story.panels.length).toBe(8);
    expect(story.art.some((i) => i.type === "text" && i.text === "Episode 1")).toBe(false);
    expect(story.art.length).toBe(9);
    expect(story.art.some(i=>i.type==="text"&&i.letter?.kind==="speech")).toBe(true);
  });
  it.each(["horizontal", "vertical", "diagonal"] as const)(
    "splits %s into two independent panels with a clear gutter",
    (dir) => {
      const { items, panels } = divide([panel, bindPanel(photo, panel)], panel, dir, 12);
      expect(panels[1].id).not.toBe(panel.id);
      for (const p of panels) expect(insidePanel(p, { x: 75, y: 50 })).toBe(false);
      expect(items.filter((i) => i.panelId)).toHaveLength(2);
      expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
      expect(insidePanel(panels[0] as Panel, { x: 10, y: 10 })).toBe(true);
      expect(insidePanel(panels[1] as Panel, { x: 140, y: 90 })).toBe(true);
    },
  );
  it("keeps borderless panels and their diagonal hit area after reflection", () => {
    const first = divide([panel], { ...panel, width: 0 }, "diagonal", 10).panels[0];
    const mirror = scaleItem(first, 75, 50, -1, 1) as Panel;
    expect(mirror.width).toBe(0);
    expect(insidePanel(mirror, { x: 140, y: 10 })).toBe(true);
    expect(insidePanel(mirror, { x: 10, y: 90 })).toBe(false);
  });
  it("picks the frame edge over the art it contains", () => {
    const image = bindPanel(photo, panel);
    expect(topItemAt([panel, image], { x: 149, y: 50 }, 2)).toBe(panel);
    expect(topItemAt([panel, image], { x: 130, y: 50 }, 2)).toBe(image);
  });
  it("preserves motion when applying a later crop to the recording", () => {
    const moved = translateItem(recrop(photo, crop), 50, 10);
    const tape = parseTape(
      JSON.stringify({ version: 1, frames: [changeFrame([], [photo], 1), changeFrame([photo], [moved], 500)] }),
    );
    const timeline = new Timeline(tape);
    expect(timeline.at(300)).toEqual([recrop(photo, crop)]);
    expect(timeline.at(700)).toEqual([moved]);
  });
  it("uses the drawn angle, keeps a constant gutter and accepts a second cut", () => {
    const first = divide([panel], panel, "custom", 10, { from: { x: 0, y: 20 }, to: { x: 150, y: 70 } });
    const [a, b] = first.panels;
    expect(a.y2).toBeCloseTo(70 - 5 * Math.hypot(1, 1 / 3));
    expect(b.y1).toBeCloseTo(20 + 5 * Math.hypot(1, 1 / 3));
    for (const p of first.panels) expect(insidePanel(p, { x: 75, y: 45 })).toBe(false);
    const second = divide(first.items, b, "vertical", 6);
    expect(second.items).toHaveLength(3);
    expect(insidePanel(second.panels[0], { x: 22, y: 90 })).toBe(true);
    expect(insidePanel(second.panels[1], { x: 120, y: 50 })).toBe(false);
    const doc = parseDocument(serializeDocument({ ...createDocument(), items: [...second.items] })).doc;
    expect(doc.items).toHaveLength(3);
    expect((doc.items[1] as Panel).panel.outline).toEqual(second.panels[0].panel.outline);
  });
  it("fails a cut outside the frame without removing art", () => {
    const items = [panel, bindPanel(photo, panel)];
    expect(() => divide(items, panel, "custom", 10, { from: { x: 0, y: 200 }, to: { x: 200, y: 175 } })).toThrow(/gap/);
    expect(items[1].panelId).toBe(panel.id);
  });
  it("lays out adjacent slices with a short final slice", () => {
    const plan = slicePlan({ minX: -10, minY: -25, maxX: 390, maxY: 1275 }, 800, 1280);
    expect(plan.map((p) => p.height)).toEqual([1280, 1280, 40]);
    expect(plan[1].bbox.minY).toBe(plan[0].bbox.maxY);
    expect(plan[2].bbox.maxY).toBe(1275);
    expect(() => slicePlan({ minX: 0, minY: 0, maxX: 1, maxY: 999999 }, 800, 1280)).toThrow();
  });
  it("adds numbered PNG entries with CRCs and a central directory", () => {
    const bytes = packSlices([new TextEncoder().encode("123456789"), new Uint8Array([33])]);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(14, true)).toBe(0xcbf43926);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(bytes.length - 12, true)).toBe(2);
    expect(new TextDecoder().decode(bytes)).toContain("Whitey-002.png");
  });
});
