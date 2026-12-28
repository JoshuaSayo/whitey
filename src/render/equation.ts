import type { TextItem } from "../model/types";

/** Like DOMMatrix: a, b, c, d, e, f. */
export type Matrix = [number, number, number, number, number, number];

/** One outline (or a few characters MathJax has no outline for), in thousandths of the text size. */
export interface EquationPart {
  d: string;
  m: Matrix;
  /** A letter or sign of MathJax's fonts. */
  glyph?: true;
  /** Left out: the equation's own color. */
  color?: string;
  /** Drawn as a line this thick instead of filled. */
  line?: number;
  dash?: true;
  clip?: { d: string; m: Matrix };
  text?: string;
  font?: string;
}

export interface EquationShape { w: number; h: number; parts: EquationPart[] }

const DASH = 140;
const KEEP = 300;

let engine: typeof import("./equation-engine") | null = null;
let loading: Promise<void> | null = null;
let failed = false;
let changed = () => {};
const shapes = new Map<string, EquationShape | string>();
const drawn = new WeakMap<EquationShape, { path: Path2D; clip?: Path2D; part: EquationPart }[]>();
let ruler: CanvasRenderingContext2D | null = null;

/** Called when equations can be drawn: boards that already show one need another look. */
export function onEquationsReady(fn: () => void): void {
  changed = fn;
}

/** Get the equation engine. It comes with Whitey, but it is large, so it loads with the first equation. */
export function loadEquations(): Promise<void> {
  loading ??= import("./equation-engine").then((m) => {
    engine = m;
    failed = false;
    changed();
  }, (err) => {
    loading = null;
    if (!failed) {
      failed = true;
      changed();
    }
    throw err;
  });
  return loading;
}

function widthOf(text: string, font: string): number {
  ruler ??= document.createElement("canvas").getContext("2d")!;
  ruler.font = font;
  return ruler.measureText(text).width / 1000;
}

/** The outlines of an equation, or what is wrong with it. Needs loadEquations first. */
export function readEquation(tex: string): EquationShape | string {
  let shape = shapes.get(tex);
  if (shape === undefined) {
    if (!engine) throw new Error("Equations are not loaded");
    try {
      shape = engine.layOut(tex, widthOf);
    } catch (err) {
      // Anything but a mistake in the LaTeX is MathJax's own trouble, in words that help nobody.
      shape = err instanceof Error && err.name === "Error" ? err.message : "This equation can't be shown.";
    }
    if (shapes.size >= KEEP) shapes.clear();
    shapes.set(tex, shape);
  }
  return shape;
}

/** What to draw for an equation: its outlines, "wait" while the engine loads, or null for its LaTeX as plain text. */
export function equationOf(t: TextItem): EquationShape | "wait" | null {
  if (!t.tex) return null;
  if (!engine) {
    if (failed) return null;
    void loadEquations().catch((err) => console.warn("equations can't be drawn", err));
    return "wait";
  }
  const shape = readEquation(t.text);
  return typeof shape === "string" ? null : shape;
}

export function paintEquation(ctx: CanvasRenderingContext2D, t: TextItem, shape: EquationShape): void {
  let list = drawn.get(shape);
  if (!list) {
    list = [];
    for (const part of shape.parts) {
      const last = list.at(-1), plain = (p: EquationPart) => p.glyph && !p.clip;
      // Letters in a row are one path, which is much quicker to draw than each by itself.
      const same = last && plain(part) && plain(last.part) && last.part.color === part.color;
      const path = same ? last.path : new Path2D();
      path.addPath(new Path2D(part.d), new DOMMatrix(part.m));
      if (same) continue;
      let clip: Path2D | undefined;
      if (part.clip) {
        clip = new Path2D();
        clip.addPath(new Path2D(part.clip.d), new DOMMatrix(part.clip.m));
      }
      list.push({ path, part, ...(clip ? { clip } : {}) });
    }
    drawn.set(shape, list);
  }
  const k = t.fontSize / 1000;
  ctx.save();
  ctx.translate(t.x, t.y);
  ctx.scale(k, k);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  for (const { path, clip, part } of list) {
    ctx.fillStyle = ctx.strokeStyle = t.color;
    if (part.color) ctx.fillStyle = ctx.strokeStyle = part.color;
    if (clip || part.text) ctx.save();
    if (clip) ctx.clip(clip);
    if (part.text) {
      ctx.transform(...part.m);
      ctx.font = part.font!;
      ctx.fillText(part.text, 0, 0);
    } else if (part.line) {
      ctx.lineWidth = part.line;
      ctx.setLineDash(part.dash ? [DASH, DASH] : []);
      ctx.stroke(path);
    } else ctx.fill(path);
    if (clip || part.text) ctx.restore();
  }
  ctx.restore();
}

const n = (v: number) => String(Math.round(v * 1000) / 1000);
const SVG = "http://www.w3.org/2000/svg";
let clips = 0;

function element<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
}

// SVG fill and stroke accept references to external resources as well as colors.
// Equations only use colors. Keep the same rule for the preview and the export.
function paint(value: string): string {
  return CSS.supports("color", value) && !/\b(?:var|url)\s*\(/i.test(value) ? value : "currentColor";
}

/** Build the preview and export with the same paths, without parsing text as markup. */
export function equationGroup(t: Pick<TextItem, "x" | "y" | "color" | "fontSize">, shape: EquationShape): SVGGElement {
  const group = element("g", {
    fill: paint(t.color),
    transform: `translate(${n(t.x)} ${n(t.y)}) scale(${t.fontSize / 1000})`,
  });
  for (const p of shape.parts) {
    const transform = `matrix(${p.m.map(n).join(" ")})`;
    let target = group;
    if (p.clip) {
      const id = `equation-clip-${clips++}`;
      const clip = element("clipPath", { id });
      clip.append(element("path", { d: p.clip.d, transform: `matrix(${p.clip.m.map(n).join(" ")})` }));
      target = element("g", { "clip-path": `url(#${id})` });
      group.append(clip, target);
    }
    if (p.text) {
      const font = p.font!;
      const text = element("text", { transform, "font-size": "1000", "font-family": font.replace(/^.*?1000px /, "") });
      if (p.color) text.setAttribute("fill", paint(p.color));
      if (font.startsWith("italic")) text.setAttribute("font-style", "italic");
      if (/\b700 /.test(font)) text.setAttribute("font-weight", "700");
      text.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
      text.textContent = p.text;
      target.append(text);
    } else {
      const path = element("path", { d: p.d, transform });
      if (p.line) {
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", paint(p.color ?? t.color));
        path.setAttribute("stroke-width", n(p.line));
        if (p.dash) path.setAttribute("stroke-dasharray", String(DASH));
      } else if (p.color) path.setAttribute("fill", paint(p.color));
      target.append(path);
    }
  }
  return group;
}

export function equationSvg(t: TextItem, shape: EquationShape): string {
  return new XMLSerializer().serializeToString(equationGroup(t, shape));
}
