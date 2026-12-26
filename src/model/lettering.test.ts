import { describe, expect, it } from "vitest";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { areaFactor, balloonEdge, HALVES, hasTail, letterHeight, margin, lettering, wordLift, parseScript, pointAt, tailTip, linkBalloons, readLetter, styles, type Balloon } from "./lettering";
import { bboxIntersects, itemBBox } from "./geometry";
import { layerEntries, layerLabel } from "./layers";
import { asPanel, slicePlan } from "./panels";
import { matchesFilter } from "./pen-controls";
import { readerIndex } from "./reader-index";
import { withNewIds } from "./paste";
import type { Item, LetterKind } from "./types";

function bubble(id = "a", y = 0): Balloon {
  return {
    id,
    x: 0,
    y,
    w: 120,
    h: 60,
    fontSize: 22,
    type: "text",
    color: "#443322",
    text: "Almost there",
    letter: lettering(),
  };
}
const panel = {
  ...asPanel({
    id: "panel",
    type: "shape",
    kind: "rect",
    x1: 0,
    y1: 0,
    x2: 600,
    y2: 900,
    width: 3,
    color: "#222222",
    fill: false,
  }),
  panel: { radius: 3, name: "Station" },
};
const bounds = { minX: 0, minY: 0, maxX: 600, maxY: 3200 };
describe("editable lettering", () => {
  it("does not turn legacy drawings or text into balloons", () => {
    const { letter, ...plain } = bubble();
    const { doc } = parseDocument(JSON.stringify({ ...createDocument(), version: 10, items: [panel, plain] }));
    expect(doc.version).toBe(26);
    expect(doc.items[1]).not.toHaveProperty("letter");
    expect(doc.items[0]).toMatchObject({ panel: { radius: 3 } });
    expect(readLetter({ ...letter, kind: "constructor" })).toBeUndefined();
  });
  it("persists each style, panel name and manual tail", () => {
    const all = Object.keys(styles).map((k) => ({ ...bubble(k), letter: { ...lettering(k as LetterKind), ty: -2, ...(k === "own" ? { own: { points: [0, 0, 1, 0, 1, 1, 0, 1], tall: 0.5 } } : {}) } }));
    const { doc } = parseDocument(serializeDocument({ ...createDocument(), items: [panel, ...all] }));
    expect(doc.items[0]).toMatchObject({ panel: { name: "Station" } });
    all.forEach((t, i) => expect(doc.items[i + 1]).toMatchObject(t));
  });
  it("keeps the words of the newer balloons inside their outline", () => {
    for (const kind of ["rounded", "fluffy", "scream", "shaky", "sad", "phone", "dark", "heart", "flash"] as const) {
      const f = areaFactor(kind), y = wordLift(kind);
      for (const [cx, cy] of [[-f, -f - y], [f, -f - y], [f, f - y], [-f, f - y], [0, -f - y], [f, -y]])
        // Words rarely reach the very corner of their room.
        expect(Math.hypot(cx, cy) * 0.93, kind).toBeLessThan(balloonEdge(kind, Math.atan2(cy, cx)));
    }
  });
  it("keeps both halves of a double balloon's words inside", () => {
    const words = { w: 200, h: 2 * 24 * 1.3 };
    const t = { ...bubble(), fontSize: 24, letter: lettering("double") };
    t.w = (words.w + 2 * margin(t)) / areaFactor("double");
    t.h = letterHeight(t, words.h);
    for (const side of [-1, 1])
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = side * HALVES.x + (sx * words.w * 0.93) / t.w, y = side * HALVES.y + (sy * words.h * 0.47) / t.h;
        expect(Math.hypot(x, y)).toBeLessThan(balloonEdge("double", Math.atan2(y, x)));
      }
  });
  it("draws balloons that fill their box", () => {
    for (const kind of ["rounded", "double", "phone", "heart"] as const) {
      const at = Array.from({ length: 720 }, (_, i) => (i * Math.PI) / 360).map((a) => ({ x: Math.cos(a) * balloonEdge(kind, a), y: Math.sin(a) * balloonEdge(kind, a) }));
      for (const reach of [Math.max(...at.map((p) => p.x)), -Math.min(...at.map((p) => p.x)), Math.max(...at.map((p) => p.y)), -Math.min(...at.map((p) => p.y))])
        expect(reach, kind).toBeCloseTo(1, 1);
    }
  });
  it("reads the newer balloons from brackets only, so a character can be called Flash", () => {
    expect(parseScript("Yuna (phone): Hello?\nHaru (love): You.\nFlash: Wait up\n(system): Level up!\nKing (dark): Kneel\nYuna (text): ok").map((c) => [c.speaker, c.kind])).toEqual([
      ["Yuna", "phone"], ["Haru", "heart"], ["Flash", "speech"], ["", "system"], ["King", "dark"], ["Yuna", "message"],
    ]);
    expect(hasTail(lettering("ribbon"))).toBe(false);
  });
  it("keeps gradients renderable even with invalid file data", () => {
    const raw = {
      ...bubble(),
      color: "broken",
      letter: { kind: "effect", paper: "url(abc)", ty: 90, opacity: -33, stretch: 0, curve: "x" },
    };
    const t = parseDocument(JSON.stringify({ ...createDocument(), items: [raw] })).doc.items[0] as Balloon;
    expect(t.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(t.letter).toMatchObject({ paper: "#759fbc", ty: 13, opacity: 0, stretch: 50, curve: 12 });
  });
  it("keeps cue identities stable across reordering and repeated lines", () => {
    const lines = parseScript("Yuna (thought): Hi\r\nHaru： Hi\n\nSFX: POOF\nYuna (thought): Hi\nEvening");
    expect(lines.map((l) => l.kind)).toEqual(["thought", "speech", "effect", "thought", "narration"]);
    expect(lines.map((l) => l.speaker)).toEqual(["Yuna", "Haru", "", "Yuna", ""]);
    expect(new Set(lines.map((l) => l.id)).size).toBe(5);
    expect(parseScript("Evening\nYuna (thought): Hi")[1]).toEqual(lines[0]);
  });
  it("aims rotated tails in world space without changing earlier states", () => {
    const t = { ...bubble(), rot: 1.25 },
      p = { x: 180, y: -80 },
      out = pointAt(t, p);
    expect(t.letter.tx).toBe(0.22);
    expect(tailTip(out).x).toBeCloseTo(p.x);
    expect(tailTip(out).y).toBeCloseTo(p.y);
  });
  it("moves a linked tip, detaches across masks and remaps copies without copying the cue", () => {
    const a = bubble(),
      b = bubble("b", 270);
    a.letter.join = b.id;
    a.letter.cue = "unique";
    const joined = linkBalloons([a, b]) as Balloon[];
    expect(tailTip(joined[0]).y).toBeGreaterThan(260);
    expect(linkBalloons(joined)).toBe(joined);
    const next = linkBalloons([joined[0], { ...b, x: 260 }]) as Balloon[];
    expect(tailTip(next[0]).x).toBeGreaterThan(240);
    const copies = withNewIds(joined) as Balloon[];
    expect(copies[0].letter.join).toBe(copies[1].id);
    expect(copies[0].letter.cue).toBeUndefined();
    expect((linkBalloons([a, { ...b, panelId: "other" }])[0] as Balloon).letter.join).toBeUndefined();
  });
  it("shows a panel and its children together without changing stack order or lasso kinds", () => {
    const a = { ...bubble(), panelId: panel.id },
      b = { ...bubble("b"), letter: lettering("effect"), panelId: panel.id };
    const items: Item[] = [panel, a, b],
      entries = layerEntries(items);
    expect(entries).toHaveLength(1);
    expect(entries[0].ids).toEqual(["b", "a", "panel"]);
    expect(layerLabel(entries[0], new Map(items.map((i) => [i.id, i])))).toContain("Station");
    expect(matchesFilter(panel, "panels")).toBe(true);
    expect(matchesFilter(a, "words")).toBe(false);
    expect(matchesFilter(a, "balloons")).toBe(true);
    expect(matchesFilter(b, "effects")).toBe(true);
  });
});
describe("episode cuts", () => {
  it("prefers gutters, respects manual cuts and retains every row", () => {
    const art = [panel, { ...panel, id: "p2", y1: 970, y2: 1600 }];
    const auto = slicePlan(bounds, 600, 1150, art);
    expect(auto[0].height).toBeGreaterThan(900);
    expect(auto[0].height).toBeLessThan(970);
    const manual = slicePlan(bounds, 600, 1150, art, [805, 3000]);
    expect(manual[0].height).toBe(805);
    for (const plan of [manual, auto]) {
      expect(plan.every((p) => p.height > 0 && p.height <= 1150)).toBe(true);
      expect(plan.reduce((n, p) => n + p.height, 0)).toBe(3200);
      plan.slice(1).forEach((p, i) => expect(p.bbox.minY).toBe(plan[i].bbox.maxY));
    }
  });
  it("avoids text inside a continuous panel when possible, bounds unavoidable cuts", () => {
    const art = [{ ...panel, y2: 3200 }, bubble("one", 950), bubble("two", 980)];
    const plan = slicePlan(bounds, 600, 1000, art);
    expect(plan[0].height).toBeLessThan(950);
    expect(plan[0].height).toBeGreaterThan(800);
    expect(slicePlan(bounds, 600, 1000, [{ ...bubble(), h: 3000 }])[0].height).toBe(1000);
  });
  it("culls a long strip like a full scan, including art spanning many screens", () => {
    const large = { ...bounds, maxY: 200000 };
    const all: Item[] = Array.from({ length: 5000 }, (_, n) => bubble("b" + n, n * 40));
    all.splice(800, 0, { ...panel, y2: 140000 });
    const visible = readerIndex(all, large);
    for (const y of [0, 15, 50130, 122000, 199010, 120]) {
      const v = { ...large, minY: y, maxY: y + 990 };
      expect(visible(v)).toEqual(all.filter((i) => bboxIntersects(itemBBox(i), v)));
    }
  });
});
