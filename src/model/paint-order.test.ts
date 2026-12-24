import { describe, expect, it } from "vitest";
import { writingOnTop } from "./paint-order";
import type { Item } from "./types";

const line = (id: string, o: object = {}, x = 0) => ({ id, type: "stroke", color: "#26262e", width: 4, pressure: false, points: [x, 0, 0.5, x + 50, 0, 0.5], ...o }) as Item;
const mark = (id: string, x = 0) => line(id, { width: 28, highlight: true }, x);
const note = (id: string, x: number, o: object = {}) => ({ id, type: "note", x, y: -20, w: 60, h: 40, text: "", color: "#fff", ...o }) as Item;
const order = (...items: Item[]) => writingOnTop(items).map((i) => i.id).join(" ");

describe("see-through paint without multiply", () => {
  it("goes under the thin lines and text it covers", () => {
    const text = { id: "t", type: "text", x: 0, y: -10, w: 50, h: 20, text: "a", color: "#000", fontSize: 16 } as Item;
    expect(order(line("a"), text, mark("h"), line("b"), line("w", { width: 30, brush: "watercolor" }))).toBe("h w a t b");
  });
  it("stays above thick or see-through lines and notes it touches", () => {
    expect(order(line("thick", { width: 20 }), mark("h"))).toBe("thick h");
    expect(order(line("pale", { opacity: 0.5 }), mark("h"))).toBe("pale h");
    expect(order(line("a"), note("n", 0), line("b"), mark("h"))).toBe("a n h b");
  });
  it("passes things somewhere else and hidden ones, so panning or hiding them changes nothing", () => {
    expect(order(line("a"), note("n", 500), mark("h"))).toBe("h a n");
    expect(order(line("a"), note("n", 0, { hidden: true }), mark("h"))).toBe("h a n");
  });
  it("keeps marks that cross in their order, and one that covers no writing in its place", () => {
    expect(order(mark("h1"), mark("h2"))).toBe("h1 h2");
    expect(order(line("a", {}, 500), mark("h"))).toBe("a h");
  });
  it("leaves a board without it alone, and sorts a board once", () => {
    const plain = [line("a"), line("b")], marked = [line("a"), mark("h")];
    expect(writingOnTop(plain)).toBe(plain);
    expect(writingOnTop(marked)).toBe(writingOnTop(marked));
  });
});
