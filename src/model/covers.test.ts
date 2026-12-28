import { describe, expect, it } from "vitest";
import { cleanCovers, coverAt, coverBetween, coverIndex, inPicture, MAX_COVERS } from "./covers";
import { recrop } from "./masks";
import type { ImageItem, Item } from "./types";

const im: ImageItem = { id: "p", type: "image", x: 100, y: 100, w: 200, h: 100, src: "0123456789abcdef.png", covers: [{ x: 0, y: 0, w: 0.25, h: 0.5 }] };
const corner = { x: 110, y: 110 };

describe("study covers", () => {
  it("keeps only covers that can be read, inside the picture", () => {
    expect(cleanCovers([{ x: -1, y: 0.5, w: 1.5, h: 9 }, { x: 0, y: 0, w: 0, h: 1 }, { x: "0", y: 0, w: 1, h: 1 }, null, { x: 0, y: 0, w: Infinity, h: 1 }]))
      .toEqual([{ x: 0, y: 0.5, w: 0.5, h: 0.5 }]);
    expect(cleanCovers([])).toBeUndefined();
    expect(cleanCovers("x")).toBeUndefined();
    expect(cleanCovers(Array(MAX_COVERS + 5).fill({ x: 0, y: 0, w: 1, h: 1 }))).toHaveLength(MAX_COVERS);
    expect(coverBetween({ x: 0.9, y: 0.8 }, { x: 0.4, y: 0.1 })).toEqual({ x: 0.4, y: 0.1, w: 0.5, h: 0.7 });
  });

  it("follows flips, turns and crops", () => {
    expect(coverIndex(im, corner)).toBe(0);
    expect(coverIndex(im, { x: 290, y: 110 })).toBe(-1);
    expect(coverIndex({ ...im, flipX: true }, { x: 290, y: 110 })).toBe(0);
    expect(coverIndex({ ...im, flipY: true }, { x: 110, y: 190 })).toBe(0);
    expect(coverIndex({ ...im, rot: Math.PI }, { x: 290, y: 190 })).toBe(0);
    // Cropping leaves the picture where it is, so its covers stay in place too.
    const cut = recrop(im, { kind: "box", x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
    expect(coverIndex(cut, { x: 125, y: 115 })).toBe(0);
    expect(coverIndex(cut, corner)).toBe(-1);
    expect(inPicture(cut, { x: 200, y: 150 }).x).toBeCloseTo(0.5);
  });

  it("is reached through ink, but not through other things or when hidden", () => {
    const ink: Item = { id: "s", type: "stroke", color: "#26262e", width: 9, pressure: false, points: [100, 100, 0.5, 130, 130, 0.5] };
    const box = { id: "b", type: "note", x: 90, y: 90, w: 50, h: 50, text: "", color: "#ffffff", fontSize: 16 } as Item;
    expect(coverAt([im, ink], corner)).toEqual({ id: "p", index: 0 });
    expect(coverAt([im, box], corner)).toBeUndefined();
    expect(coverAt([box, { ...im, locked: true }], corner)).toEqual({ id: "p", index: 0 });
    expect(coverAt([{ ...im, hidden: true }], corner)).toBeUndefined();
  });
});
