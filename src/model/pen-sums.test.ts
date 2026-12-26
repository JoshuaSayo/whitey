import { describe, expect, it } from "vitest";
import { writtenSum } from "../../e2e/fixtures/sums";
import file from "../assets/sums/samples.json";
import { corrected, pathOf, showSum, sumInk, textOf, workOut } from "./pen-sums";
import { madeSigns, packShape, readLine, shapeOf, unpackSamples, unpackShape } from "./sum-match";
import type { Item, StrokeItem } from "./types";

const samples = [...unpackSamples(file), ...madeSigns()];
const ink = (paths: number[][], at = 0): StrokeItem[] => paths.map((p, i) => ({
  id: `s${at + i}`, type: "stroke", color: "#26262e", width: 3, pressure: false,
  points: p.flatMap((v, k) => (k % 2 ? [v, 0.5] : [v])),
}));
const read = (paths: number[][]) => {
  const signs = readLine(paths, samples);
  return signs && textOf(signs);
};

describe("reading a written sum", () => {
  it.each(["12+5=", "48-9=", "7×36=", "84÷2=", "3.5+1.2=", "(4+6)×3=", "907-125+8="])("reads %s", (sum) => {
    expect(read(writtenSum(sum, 100, 100))).toBe(sum.slice(0, -1).replace("-", "−"));
  });

  it("reads the same whatever its size and place", () => {
    for (const k of [0.4, 12]) expect(read(writtenSum("25+17=", -900, 4000, k))).toBe("25+17");
  });

  it("leaves other ink alone", () => {
    for (const other of ["12+5", "125=", "+5=", "3++4=", "="]) expect(read(writtenSum(other, 0, 0))).toBeNull();
    const scribble = Array.from({ length: 60 }, (_v, i) => (i % 2 ? 40 * Math.sin(i * 2.3) : i * 2));
    expect(read([scribble, scribble.map((v) => v * 0.7 + 30), ...writtenSum("=", 160, 0)])).toBeNull();
  });

  it("learns from corrections", () => {
    const paths = writtenSum("4+5=", 0, 0);
    // A 4 drawn as a lightning bolt.
    paths.splice(0, 2, [8, 0, 0, 22, 16, 18, 4, 40]);
    const signs = readLine(paths, samples)!;
    const learned = corrected(signs, "4 + 5").map((c) => ({ sign: c.sign, own: true as const, shape: shapeOf(c.strokes.map((i) => paths[i])) }));
    expect(learned.map((l) => l.sign)).toEqual(["4", "+", "5", "="]);
    expect(textOf(readLine(paths, [...samples, ...learned])!)).toBe("4+5");
    expect(corrected(signs, "14 + 5")).toEqual([]);
  });

  it("saves shapes in whole numbers", () => {
    const shape = shapeOf(writtenSum("8", 0, 0));
    const back = unpackShape(packShape(shape));
    expect(Math.max(...shape.map((v, i) => Math.abs(v - back[i])))).toBeLessThan(0.02);
  });
});

describe("the ink of a sum", () => {
  it("takes the line that = closes, and nothing around it", () => {
    const above = ink(writtenSum("88+1=", 100, 20), 100), far = ink(writtenSum("77", -200, 100), 200);
    const sum = ink(writtenSum("12+5=", 100, 100));
    const box: Item = { id: "b", type: "shape", kind: "rect", x1: 80, y1: 80, x2: 400, y2: 160, color: "#000000", width: 2, fill: false };
    expect(sumInk([...above, ...far, box, ...sum])?.map((s) => s.id)).toEqual(sum.map((s) => s.id));
    expect(pathOf(sum[0])).toEqual(writtenSum("1", 100, 100)[0]);
  });

  it("waits for the =, and leaves tables to their own formulas", () => {
    const sum = ink(writtenSum("12+5=", 100, 100));
    expect(sumInk(sum.slice(0, -1))).toBeNull();
    const table = { id: "t", type: "table", x: 0, y: 0, w: 900, h: 900 } as Item;
    expect(sumInk([table, ...sum])).toBeNull();
  });
});

describe("the answer", () => {
  it.each([["12+5", "17"], ["48 − 9", "39"], ["6*7", "42"], ["84/4", "21"], ["2+3×4", "14"], ["2(3+4)", "14"], ["(1+2)(3+4)", "21"], ["10/4", "2.5"], ["5-8", "−3"], ["1,200+1", "1201"], ["0.1+0.2", "0.3"], ["-5+2", "−3"]])("%s", (sum, answer) => {
    expect(workOut(sum)).toEqual({ text: answer });
  });

  it("says what is wrong, or that it isn't a sum", () => {
    expect(workOut("6÷0")).toEqual({ text: "Can’t divide by 0".replace("’", "'"), error: true });
    for (const no of ["", "12", "12+", "a+b", "1.2.3+4", "=", "A1+2", "-5"]) expect(workOut(no)).toBeNull();
  });

  it("is easy to read", () => {
    expect(showSum("−5+(12−3)×4")).toBe("−5 + (12 − 3) × 4");
  });
});
