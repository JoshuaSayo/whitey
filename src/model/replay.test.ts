import { describe, expect, it } from "vitest";
import { frameView } from "./framing";
import { changeFrame, emptyTape, parseTape, sketchTape, Timeline } from "./replay";
import { GifWriter } from "./gif";
import type { Item, StrokeItem } from "./types";
import { worldToScreen } from "../editor/camera";

const a: StrokeItem = { type: "stroke", id: "a", width: 4, color: "#cc4455", pressure: false,
  points: [1, 2, .5, 10, 2, .5, 16, 3, .5, 19, 3, .5] };
const b = { ...a, id: "b", color: "#4466ee" };
const c: Item = { type: "image", src: "0123456789abcdef.png", x: 400, y: 800, w: 100, h: 100, id: "c" };
const ids = (items: Item[]) => items.map(i => i.id);

describe("replay model", () => {
  it("fits a giant board without using the editor's minimum zoom", () => {
    const view = frameView({minX:-1e8, minY:-3, maxX:1e8, maxY:7}, 220, 140, 10);
    expect(worldToScreen(view, 0, 2)).toEqual({ x: 110, y: 70 });
    expect(worldToScreen(view, 1e8, 2).x).toBeCloseTo(210);
  });

  it("records deltas only and reveals the stroke without changing original points", () => {
    expect(changeFrame([a], [a], 100)).toBeNull();
    const frame = changeFrame([a], [a, b], 1000)!;
    expect(frame.put).toEqual([b]);
    expect(frame.order).toBeUndefined();
    const tape = emptyTape();
    tape.frames.push(changeFrame([], [a], 0)!, frame);
    const t = new Timeline(tape);
    expect(t.at(0)).toEqual([a]);
    expect((t.at(500)[1] as StrokeItem).points).toHaveLength(6);
    expect(t.at(1000)).toEqual([a,b]);
    expect(b.points).toHaveLength(12);
  });

  it("seeks forward and backward across reorder, recolor, move, erase and undo after reopening", () => {
    const tape = emptyTape();
    const layers = [a,b,c];
    const moved = [{ ...c, x: -66 }, { ...b, color: "#123123" }, a];
    tape.frames.push(changeFrame([], layers, 0)!, changeFrame(layers, moved, 300)!,
      changeFrame(moved, [a], 600)!, changeFrame([a], moved, 920)!);
    const t = new Timeline(parseTape(JSON.stringify(tape)));
    expect(t.at(1000)).toEqual(moved);
    expect(t.at(601)).toEqual([a]);
    expect(t.at(320)).toEqual(moved);
    expect(t.at(0)).toEqual(layers);
    expect(t.at(990)).toEqual(moved);
  });

  it("removes hidden and reference layers from every frame, including framing bounds", () => {
    const tape = sketchTape([a, { ...b, hidden: true }, c]);
    expect(tape.frames).toHaveLength(2);
    const t = new Timeline(tape, new Set(["a"]), true);
    expect(t.art).toEqual([]);
    expect(t.at(5000)).toEqual([]);
    const drawings = new Timeline(tape, new Set(), true);
    expect(drawings.bounds.maxX).toBeLessThan(100);
    expect(ids(drawings.at(5000))).toEqual(["a"]);
  });

  it("rejects invalid frames, invalid order and future versions without partial playback", () => {
    for (const raw of [{version:2,frames:[]}, {version:1,frames:[{at:0,put:[{}],remove:[]}]},
      {version:1,frames:[{at:0,put:[a],remove:[],order:["missing"]}]},
      {version:1,frames:[{at:-2,put:[],remove:[]}]}]) {
      expect(() => parseTape(JSON.stringify(raw))).toThrow();
    }
  });

  it("retains changes beyond the undo limit without storing full board copies", () => {
    const tape = emptyTape();
    let prev: Item[] = [];
    for (let i = 0; i < 240; i++) {
      const next = [...prev, { ...a, id: String(i) }];
      tape.frames.push(changeFrame(prev, next, i*100)!);
      prev = next;
    }
    expect(tape.frames.flatMap(f => f.put)).toHaveLength(240);
    expect(new Timeline(parseTape(JSON.stringify(tape))).at(Infinity)).toEqual(prev);
  });

  it("produces a looping GIF and refuses mismatched pixels", () => {
    const gif = new GifWriter(2, 2, ["#7654fe"]);
    expect(() => gif.add(new Uint8ClampedArray(1), 10)).toThrow();
    gif.add(new Uint8ClampedArray(16), 10);
    gif.add(new Uint8ClampedArray(16).fill(255), 10);
    const bytes = gif.finish();
    expect(String.fromCharCode(...bytes.slice(0,6))).toBe("GIF89a");
    expect(bytes.at(-1)).toBe(59);
  });
});
