import { describe, expect, it } from "vitest";
import { withoutCaches, type HistoryEntry } from "./history";
import type { Item } from "./types";

describe("Undo steps of a sleeping tab", () => {
  it("are equal, share what they shared, and hold none of the old item objects", () => {
    const item = (id: string) => ({ id, type: "stroke", color: "#26262e", width: 3, pressure: false, points: [0, 0, 0.5] }) as unknown as Item;
    const [a, b] = [item("a"), item("b")];
    const one = [a];
    const two = [a, b];
    const step = (before: Item[], after: Item[]): HistoryEntry => ({ label: "Draw", before, after, selectionBefore: [], selectionAfter: ["a"] });
    const state = { undo: [step([], one), step(one, two)], redo: [step(two, one)] };
    const kept = withoutCaches(state);
    expect(kept).toEqual(state);
    expect(kept.undo[1].before).toBe(kept.undo[0].after);
    expect(kept.redo[0].after).toBe(kept.undo[0].after);
    expect(kept.undo[1].after[0]).toBe(kept.undo[0].after[0]);
    expect(kept.undo[0].after[0]).not.toBe(a);
  });
});
