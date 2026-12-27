import { describe, expect, it } from "vitest";
import { writtenSum } from "../../e2e/fixtures/sums";
import file from "../assets/sums/samples.json";
import { numberSigns } from "./pen-cells";
import { corrected, pathOf, showSum, sumInk, textOf, workOut } from "./pen-sums";
import { madeSigns, packShape, readLine, readNumber, shapeOf, unpackSamples, unpackShape } from "./sum-match";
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

  // Ways to write numbers that a test with mouse-like writing on a PC got wrong.
  const OTHER: Record<string, [string, number[][]]> = {
    "4 in one go": ["4", [[11, 9, 5, 9.5, -1, 9.5, 3, 5, 6, -1, 6.5, 8, 6, 16]]],
    "7 with a hook": ["7", [[0, 2.5, 0.5, 0.5, 4, 0, 10, 0, 7, 6, 4, 11, 3, 16]]],
    "7 with a bar": ["7", [[0, 0, 9, 0, 6, 7, 3, 16], [1, 7, 8, 7.5]]],
    "1 with a line under it, in three strokes": ["1", [[5, 0, 5, 16], [5, 0, 0, 7], [2, 16, 9, 16]]],
    "4 that starts with its long line": ["4", [[6, 0, 4, 16], [6, 9, 0, 6, 5, 0]]],
    "wide 2 with a small loop": ["2", [[3.5, 4.5, 3.8, 2, 5.5, 0, 7.6, 1.6, 8.8, 5, 7.4, 11, 3.6, 15.6, 1.4, 16, 0.4, 13.4, 2.6, 11.3, 5, 11.4, 8.4, 13.6, 11, 14.2]]],
    "5 with a wide top": ["5", [[0, 2.2, 15, 0], [5, 2.8, 4, 9.4, 10, 8.6, 13.5, 11, 12, 15, 6, 16]]],
    "2 with a loop": ["2", [[0, 4.3, 0, 2.5, 1.7, 0.8, 4.2, 0, 6.6, 0, 7.6, 2.3, 7.9, 6.2, 7.6, 10.5, 6.4, 14.2, 4.8, 16, 3.3, 14.9, 2.6, 12.4, 3, 10.7, 4.8, 10.2, 7, 10.5, 8.9, 12.1, 10.9, 13, 12, 12.3]]],
    "8 as two circles": ["8", [[5, 0, 2, 1, 1, 4, 4, 7, 8, 6, 9, 2, 5, 0], [5, 7, 1, 9, 0, 13, 4, 16, 9, 14, 9, 9, 5, 7]]],
    "5 with its own top": ["5", [[2, 1, 1, 7, 5, 6, 9, 8, 9, 13, 6, 16, 1, 15], [2, 1, 9, 0]]],
  };
  it.each(Object.keys(OTHER))("reads a %s", (name) => {
    const [digit, paths] = OTHER[name], at = (x: number) => paths.map((p) => p.map((v, i) => (i % 2 ? v * 2.5 : v * 2.5 + x)));
    for (const op of "÷-") {
      const rest = writtenSum(`${op}`, 45, 0), equals = writtenSum("=", 115, 0);
      expect(read([...at(0), ...rest, ...at(78), ...equals])).toBe(`${digit}${op === "-" ? "−" : op}${digit}`);
    }
  });

  it("doesn't take a line under a number for a sign", () => {
    for (const [sum, from, to] of [["125=", 0, 20], ["512=", 34, 56], ["347=", 30, 60]] as const) {
      const paths = writtenSum(sum, 0, 0);
      expect(read([...paths.slice(0, -2), [from, 44, to, 44], ...paths.slice(-2)])).toBeNull();
    }
  });

  it("ignores what a bouncing mouse button leaves on the ink", () => {
    const paths = writtenSum("0.9+2=", 0, 0), [, , nine, across, down] = paths;
    const end = nine.slice(-2), again = down.slice(0, 2).concat(down[0] - 1, down[1] + 7);
    expect(read([...paths.slice(0, 3), end, across, again, ...paths.slice(4)])).toBe("0.9+2");
  });

  it("reads brackets around small numbers, after a number", () => {
    // The 1 stands inside the curve of the bracket, as mouse writing does.
    const [open, close] = [[14, -8, 4, 8, 4, 28, 16, 46], [96, -10, 118, 12, 116, 30, 100, 44]];
    const small = writtenSum("10×", 18, 8, 1.4);
    // Curving over the 5, whose top line is short beside the brackets.
    const over = [...writtenSum("8×", -70, 0), open, ...writtenSum("10+5", 18, 14, 1.2), [84, -6, 108, 4, 112, 22, 96, 42], ...writtenSum("=", 128, 4)];
    expect(read(over)).toBe("8×(10+5)");
    const line = [...writtenSum("9", -36, 0), open, ...small, [100, 8, 100, 30], close, ...writtenSum("-13=", 134, 0)];
    expect(read(line)).toBe("9(10×1)−13");
  });

  it("reads tiny, shaky writing", () => {
    // 24 pixels tall, on whole pixels and up to one off.
    const shaky = writtenSum("12+5=", 0, 0, 1.5).map((p) => p.map((v, i) => Math.round(v + Math.sin(i * 7.3) * 0.9)));
    expect(textOf(readLine(shaky, samples, 1)!)).toBe("12+5");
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

describe("reading a number in a table", () => {
  const number = (paths: number[][], more: typeof samples = []) => readNumber(paths, [...more, ...samples]);
  const text = (signs: ReturnType<typeof number>) => signs && signs.map((s) => s.sign).join("");

  it.each(["7", "1", "12", "305", "3.5", "-48", "9.99"])("reads %s", (n) => expect(text(number(writtenSum(n, 300, 200)))).toBe(n));

  it("leaves other ink alone", () => {
    for (const other of ["-", "1-2", "."]) expect(text(number(writtenSum(other, 0, 0)))).not.toBe(other);
    expect(number(writtenSum("-", 0, 0))).toBeNull();
  });

  // A 4 without its stem.
  const odd = [15, 0, 0, 28, 25, 28, 15, 0];
  const learn = (paths: number[][], typed: string) => numberSigns(number(paths), typed, paths.length)
    .map((c) => ({ sign: c.sign, own: true as const, shape: shapeOf(c.strokes.map((i) => paths[i])) }));

  it("learns a corrected number, for tables and for sums", () => {
    const paths = [...writtenSum("2", -40, 0), odd];
    expect(text(number(paths))).not.toBe("24");
    const learned = learn(paths, "24");
    expect(learned.map((l) => l.sign)).toEqual(["2", "4"]);
    expect(text(number([odd, ...writtenSum("7", 30, 0)], learned))).toBe("47");
    expect(textOf(readLine([odd, ...writtenSum("+5=", 30, 0)], [...learned, ...samples])!)).toBe("4+5");
  });

  it("learns one digit from all of its ink, and nothing from what doesn't fit", () => {
    const eleven = writtenSum("11", 0, 0);
    expect(numberSigns(number(eleven), "4", 2)).toEqual([{ sign: "4", strokes: [0, 1] }]);
    expect(numberSigns(null, "4", 1)).toEqual([{ sign: "4", strokes: [0] }]);
    for (const typed of ["111", "Mon", "$4", ""]) expect(numberSigns(number(eleven), typed, 2)).toEqual([]);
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

  it("takes a / much taller than the numbers", () => {
    const sum = [...writtenSum("15", 0, 40), [105, 0, 70, 115], ...writtenSum("5=", 110, 40)];
    expect(sumInk(ink(sum))).toHaveLength(sum.length);
    expect(read(sum)).toBe("15÷5");
  });

  it("leaves the = of the line above alone", () => {
    const above = ink(writtenSum("219×10=", 0, 0), 100), sum = ink(writtenSum("30×0=", 0, 60));
    expect(sumInk([...above, ...sum])?.map((s) => s.id)).toEqual(sum.map((s) => s.id));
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
