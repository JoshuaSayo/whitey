import { expect, test } from "vitest";
import { cleanTex, markdownTex } from "../model/equation";
import { parseDocument } from "../model/document";
import { plainTextOf } from "../model/paste";
import { styleTextItem } from "../model/text";
import type { TextItem } from "../model/types";
import { layOut } from "./equation-engine";

test("equations become outlines of the right size", () => {
  const x = layOut("x"), fraction = layOut("\\frac{x}{2}");
  expect(x.parts).toHaveLength(1);
  expect(x.w).toBeCloseTo(572);
  expect(fraction.h).toBeGreaterThan(x.h * 2);
  expect(fraction.parts).toHaveLength(3);
  // The numerator is above the line, and the line above the denominator. Down is larger, as on the board.
  const [top, bottom, line] = fraction.parts.map((p) => p.m[5]);
  expect(top).toBeLessThan(line);
  expect(line).toBeLessThan(bottom);
});

test("colors, frames, crossed out terms, tall brackets and other characters", () => {
  expect(layOut("\\color{red}x").parts[0].color).toBe("red");
  expect(layOut("\\cancel{x}").parts.filter((p) => p.line)).toHaveLength(1);
  expect(layOut("\\boxed{x}").parts.filter((p) => p.line)).toHaveLength(1);
  const table = layOut("\\begin{array}{c:c}1&2\\\\\\hline 3&4\\end{array}");
  expect(table.parts.filter((p) => p.line).map((p) => !!p.dash)).toEqual([true, false]);
  expect(layOut(`\\left(\\begin{matrix}${"1\\\\".repeat(9)}\\end{matrix}\\right)`).parts.filter((p) => p.clip)).toHaveLength(2);
  expect(layOut("\\text{año}=5₱", () => 0.5).parts.filter((p) => p.text).map((p) => p.text).join("")).toBe("ñ₱");
});

test("mistakes are explained", () => {
  expect(() => layOut("\\frac{1")).toThrow(/close brace/);
  expect(() => layOut("\\nope")).toThrow(/Undefined control sequence/);
  expect(() => layOut("x\\tag{1}")).toThrow(/Numbered/);
  expect(() => layOut("x".repeat(5000))).toThrow(/too long/);
  expect(() => layOut(" ")).toThrow(/nothing/);
});

test("LaTeX goes to and from notes in Markdown", () => {
  for (const t of ["$$x^2$$", " $x^2$ ", "\\[x^2\\]", "\\(x^2\\)", "$$\nx^2\n$$"]) expect(cleanTex(t)).toBe("x^2");
  for (const t of ["$a$ and $b$", "$", "$$", "5\\$"]) expect(cleanTex(t)).toBe(t);
  expect(markdownTex("x^2")).toBe("$$x^2$$");
  expect(markdownTex("a\\\\\nb")).toBe("$$\na\\\\\nb\n$$");
});

test("a saved equation keeps its LaTeX, size and color, and no text styles", () => {
  const raw = { id: "e", type: "text", tex: true, text: "x^2", x: 0, y: 0, w: 40, h: 20, fontSize: 24, color: "#d9435a", bold: true, font: "lora", marks: [{ from: 0, to: 1, bold: true }] };
  const { doc } = parseDocument(JSON.stringify({ format: "whitey", version: 27, items: [raw], view: { x: 0, y: 0, zoom: 1 } }));
  const [e] = doc.items as TextItem[];
  expect(e).toEqual({ id: "e", type: "text", tex: true, text: "x^2", x: 0, y: 0, w: 40, h: 20, fontSize: 24, color: "#d9435a" });
  expect(styleTextItem(e, { bold: true, font: "lora", back: "#ffe45c" })).toBe(e);
  expect(styleTextItem(e, { bold: true, fontSize: 48, color: "#000000" })).toEqual({ ...e, w: 80, h: 40, fontSize: 48, color: "#000000" });
  expect(plainTextOf([e])).toBe("$$x^2$$");
});
