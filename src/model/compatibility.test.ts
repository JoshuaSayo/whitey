import { expect, it } from "vitest";
import { noteColorValue, parseDocument, serializeDocument } from "./document";
import { handoffCopy } from "./handoff";
import { DOC_VERSION } from "./types";

const when = new Date("2026-12-20T00:00:00Z");
const photo = "a".repeat(32) + ".png";
const font = "b".repeat(32) + ".woff2";
const box = { x: 12, y: 40, w: 180, h: 120 };
const ink = { type: "stroke", points: [0, 0, 0.22, 18, 22, 0.95], pressure: true, color: "#334455", width: 3 };
const card = { ...box, type: "note", text: "午前 9時", fontSize: 16, color: "#fff1a6" };
const text = { ...box, type: "text", text: "Huling tren", fontSize: 25, color: "#443322" };
const shape = { type: "shape", kind: "rect", x1: 0, y1: 0, x2: 340, y2: 220, width: 3, fill: false, color: "#334455" };
const hand = { type: "pose", ...box, pose: { kind: "hand", finish: "ink", yaw: 21, joints: { indexBend: 18 } } };

// Each fixture contains every earlier example. This catches fields lost when
// a later migration processes a mixture of old ink, labels and attachments.
const examples: [number, { id: string; [key: string]: unknown }][] = [
  [1, { ...ink, id: "ink", groupId: "pair" }],
  [1, { ...shape, id: "box", groupId: "pair" }],
  [2, { ...box, id: "photo", type: "image", src: photo }],
  [2, { ...text, id: "name" }],
  [3, { ...text, id: "style", bold: true, italic: true, align: "right" }],
  [4, { ...ink, id: "marker", highlight: true, hidden: true }],
  [4, { ...text, id: "angle", locked: true, rot: 0.25 }],
  [5, { ...ink, id: "dashes", dash: true, opacity: 0.6 }],
  [6, { ...text, id: "custom", font, fontName: "Brush" }],
  [7, { ...box, id: "reference", type: "link", url: "https://example.org/plan", title: "Plan", preview: photo }],
  [7, { ...box, id: "flip", type: "image", src: photo, flipX: true, flipY: true, opacity: 0.45 }],
  [8, { ...shape, id: "line", kind: "arrow", connector: { from: "box", to: "note", route: "elbow", heads: "end", label: "Next" } }],
  [9, { ...card, id: "tree", topic: { order: 0, folded: true } }],
  [9, { ...card, id: "leaf", topic: { order: 1, parent: "tree" } }],
  [10, { ...shape, id: "panel", panel: { radius: 8 } }],
  [10, { ...box, id: "cut", type: "image", src: photo, panelId: "panel", crop: { kind: "box", x: 0, y: 0, w: 0.5, h: 1 } }],
  [11, { ...text, id: "speech", letter: { kind: "speech", tx: 0.3, ty: 1.1 }, panelId: "panel" }],
  [12, { ...hand, id: "legacy" }],
  [13, { ...hand, id: "model", pose: { ...hand.pose, anatomical: true } }],
  [14, { ...shape, id: "frame", frame: "Act I" }],
  [14, { ...text, id: "member", frameId: "frame", jump: { kind: "spot", id: "station" } }],
  [15, { ...shape, id: "opening", frame: "Arrival", frameOrder: 7 }],
  [16, { ...shape, kind: "diamond", id: "choice", label: "Stay?", jump: { kind: "frame", id: "frame" } }],
  [17, { ...card, id: "pin", hidden: true, edge: "right", sticker: "fuji", photo }],
  [18, { ...card, id: "local", jump: { kind: "frame", id: "next", board: "other" } }],
  [19, { ...ink, id: "paint", brush: { tip: photo, spacing: 0.1, size: 8.8 } }],
  [21, { ...shape, id: "drawn", sketch: 90210, label: "Lantern" }],
  [23, { ...shape, id: "painted", width: 0, paint: "#ffec99" }],
  [23, { ...shape, id: "leaf shape", kind: "free", paint: "#2f9e44", outline: { points: [0, 0.5, 0.5, 0, 1, 0.5, 0.5, 1], smooth: true } }],
  [26, { ...text, id: "partly", marks: [{ from: 0, to: 6, bold: true, color: "#d9435a" }, { from: 7, to: 11, italic: false, back: "#ffe45c" }] }],
  [30, { ...shape, id: "ring", kind: "free", shadow: true, outline: { points: [0, 0, 1, 0, 1, 1, 0, 1], holes: [[0.2, 0.2, 0.2, 0.8, 0.8, 0.8]] } }],
  [30, { ...shape, id: "pill", round: 1 }],
  [30, { ...shape, id: "placed", kind: "arrow", connector: { route: "straight", heads: "end", label: "Next", at: 0.25 } }],
  [31, { ...box, id: "quiz", type: "image", src: photo, covers: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.25 }], still: true }],
];

it.each(Array.from({ length: DOC_VERSION }, (_, n) => n + 1))("keeps the work in a format %i board across migration, save and handoff", version => {
  const items: { id: string; [key: string]: unknown }[] = [
    { ...card, id: "note", x: 480, color: version < 5 ? "lemon" : "#acfeca" },
    ...examples.filter(([since]) => version >= since).map(([, item]) => item),
  ];
  const view = { x: -32.5, y: 2.25, zoom: 0.625 };
  const places = version >= 4 ? {
    spots: [{ id: "station", name: "Station", ...view }],
    look: { pattern: "grid", paper: "mint" },
  } : {};
  const assets = version >= 2 ? { [photo]: "AQID" } : {};
  const fonts = version >= 6 ? { [font]: "BAUG" } : {};
  const input = JSON.stringify({ format: "whitey", version, items, view, ...places, assets, fonts });
  const result = parseDocument(input);
  expect(result.droppedItems).toBe(0);
  expect(result.migratedFrom).toBe(version === DOC_VERSION ? null : version);
  expect(result.doc).toMatchObject({ version: DOC_VERSION, view, ...places });
  expect(result.doc.items).toHaveLength(items.length);
  items.forEach((item, index) => {
    const saved = result.doc.items[index];
    if (item.id === "note") expect(saved).toMatchObject({ ...item, color: version < 5 ? noteColorValue("lemon") : "#acfeca" });
    else if (item.id === "line") {
      // Connector endpoints follow their targets on load.
      expect(saved).toMatchObject({ id: "line", kind: "arrow", connector: item.connector });
    } else expect(saved).toMatchObject(item);
    if (item.id === "legacy") expect(saved).not.toHaveProperty("pose.anatomical");
    if (item.id === "frame" && version === 14) expect(saved).toHaveProperty("frameOrder", items.length - index - 1);
  });

  const file = serializeDocument(result.doc, when, result.assets, result.fonts);
  const reopened = parseDocument(file);
  expect(reopened.droppedItems).toBe(0);
  expect(reopened.doc.items).toEqual(result.doc.items);
  expect(reopened.assets).toEqual(assets);
  expect(reopened.fonts).toEqual(fonts);
  expect(serializeDocument(reopened.doc, when, reopened.assets, reopened.fonts)).toBe(file);
  const transfer = parseDocument(serializeDocument(handoffCopy(reopened.doc, true), when, assets, fonts));
  expect(transfer.droppedItems).toBe(0);
  expect(transfer.doc.items).toHaveLength(items.length);
  for (const item of transfer.doc.items) {
    const original = reopened.doc.items.find(i => i.id === item.id);
    if (item.id === "local") expect(item.jump).toBeUndefined();
    else expect(item).toEqual(original);
  }
});
