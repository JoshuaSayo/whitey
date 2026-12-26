// MathJax turns LaTeX into outlines here. It is large, so only equation.ts loads this file, when a board has an equation.
import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import type { LiteElement } from "mathjax-full/js/adaptors/lite/Element.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import "mathjax-full/js/input/tex/ams/AmsConfiguration.js";
import "mathjax-full/js/input/tex/cancel/CancelConfiguration.js";
import "mathjax-full/js/input/tex/color/ColorConfiguration.js";
import { RANGES } from "mathjax-full/js/core/MmlTree/OperatorDictionary.js";
import { TEXCLASS } from "mathjax-full/js/core/MmlTree/MmlNode.js";
import type { EquationPart, EquationShape, Matrix } from "./equation";

/** Far longer than any equation on a board, and still quick. */
const LONGEST = 4000;
/** MathJax's own thickness for table lines and frames, which it leaves to its style sheet. */
const RULE = 70;

// MathJax stops at a character it has no class for, such as ₱. Those are ordinary letters.
for (let i = 0, next = 0; i <= RANGES.length; i++) {
  const from = next, to = RANGES[i]?.[0] ?? 0x110000;
  next = (RANGES[i]?.[1] ?? to) + 1;
  if (to > from) RANGES.splice(i++, 0, [from, to - 1, TEXCLASS.ORD, "mi"]);
}

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
let measure: (text: string, font: string) => number = (text) => text.length / 2;

/** MathJax measures characters outside its own fonts (ñ, ₱) on the page. There is no page here, so a canvas does it. */
class Outlines extends SVG<any, any, any> {
  measureTextNode(node: LiteElement) {
    return { w: measure(adaptor.textContent(node), fontOf(node)), h: 0.75, d: 0.2 };
  }
}

const page = mathjax.document("", {
  InputJax: new TeX({ packages: ["base", "ams", "cancel", "color"], formatError: (_jax: unknown, err: { message: string }) => { throw new Error(err.message); } }),
  OutputJax: new Outlines({ fontCache: "none" }),
});

const attr = (n: LiteElement, name: string) => adaptor.getAttribute(n, name) as string | undefined;
const num = (n: LiteElement, name: string) => Number(attr(n, name)) || 0;
const fontOf = (n: LiteElement) =>
  `${attr(n, "font-style") === "italic" ? "italic " : ""}${attr(n, "font-weight") === "bold" ? "700 " : ""}1000px ${attr(n, "font-family") || "serif"}`;

const times = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix =>
  [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];

function matrixOf(transform: string | undefined): Matrix {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  for (const [, kind, list] of (transform ?? "").matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = list.split(/[\s,]+/).filter(Boolean).map(Number);
    if (kind === "translate") m = times(m, [1, 0, 0, 1, v[0], v[1] ?? 0]);
    else if (kind === "scale") m = times(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
    else if (kind === "matrix") m = times(m, v as Matrix);
    else throw new Error(`Unknown transform ${kind}`);
  }
  return m;
}

const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;

interface Around { m: Matrix; color?: string; clip?: EquationPart["clip"] }

function collect(node: LiteElement, around: Around, out: EquationPart[]): void {
  const kind = adaptor.kind(node);
  if (kind === "#text" || kind === "#comment") return;
  const own = attr(node, "fill"), line = attr(node, "stroke");
  const named = [own, line].find((c) => c && c !== "none" && c !== "currentColor");
  const color = named ?? around.color;
  let m = times(around.m, matrixOf(attr(node, "transform")));
  let clip = around.clip;
  const add = (part: Pick<EquationPart, "d" | "glyph" | "line" | "dash" | "text" | "font">) =>
    out.push({ ...part, m, ...(color ? { color } : {}), ...(clip ? { clip } : {}) });
  const rule = { line: num(node, "stroke-width") || RULE, ...(/dashed|dotted/.test(attr(node, "class") ?? "") ? { dash: true as const } : {}) };
  switch (kind) {
    case "path":
      add({ d: attr(node, "d") ?? "", glyph: true });
      return;
    case "rect": {
      const d = box(num(node, "x"), num(node, "y"), num(node, "width"), num(node, "height"));
      add(own === "none" || attr(node, "data-frame") ? { d, ...rule } : { d });
      return;
    }
    case "line":
      add({ d: `M${num(node, "x1")} ${num(node, "y1")}L${num(node, "x2")} ${num(node, "y2")}`, ...rule });
      return;
    case "polygon":
      add({ d: `M${(attr(node, "points") ?? "").trim().replace(/\s+/g, "L")}z` });
      return;
    case "text": {
      const text = adaptor.textContent(node);
      if (text) {
        m = times(m, [num(node, "font-size") / 1000 || 1, 0, 0, num(node, "font-size") / 1000 || 1, 0, 0]);
        add({ d: "", text, font: fontOf(node) });
      }
      return;
    }
    case "svg": {
      // A piece of a tall bracket or wide brace: only what is inside its window shows.
      const view = (attr(node, "viewBox") ?? "").split(" ").map(Number);
      if (view.length !== 4) throw new Error("This equation can't be shown.");
      const [x, y, w, h] = view;
      m = times(m, [1, 0, 0, 1, num(node, "x") - x, num(node, "y") - y]);
      clip = { d: box(x, y, w, h), m };
    }
  }
  for (const child of adaptor.childNodes(node) as LiteElement[]) collect(child, { m, color, clip }, out);
}

/** Lay out LaTeX, in thousandths of the text size. Throws MathJax's own message when it can't be read. */
export function layOut(tex: string, widthOf?: (text: string, font: string) => number): EquationShape {
  if (tex.length > LONGEST) throw new Error("This equation is too long.");
  if (/\\(tag|label|eqref|ref)\b/.test(tex)) throw new Error("Numbered equations (\\tag, \\label) don't work here.");
  if (widthOf) measure = widthOf;
  const holder = page.convert(tex, { display: true, em: 16, ex: 16 * 0.442, containerWidth: 1e6 }) as LiteElement;
  const svg = adaptor.firstChild(holder) as LiteElement;
  const view = (attr(svg, "viewBox") ?? "").split(" ").map(Number);
  if (view.length !== 4 || !view.every(Number.isFinite)) throw new Error("This equation can't be shown.");
  const parts: EquationPart[] = [];
  for (const child of adaptor.childNodes(svg) as LiteElement[]) collect(child, { m: [1, 0, 0, 1, -view[0], -view[1]] }, parts);
  if (!parts.length) throw new Error("There is nothing to show yet.");
  return { w: view[2], h: view[3], parts };
}
