// Dark mode for Whitey's styles (D137). For every rule in src/ui/*.css with a fixed color,
// this adds a dark copy right after it, so new screens are dark without extra work and the
// light look stays exactly as written. The shared colors (--surface, --text…) have their
// dark values in styles.css. `/* paper */` inside a rule keeps it as it is: use it for things
// that lie on the board's paper or show a color she picked.

import { readFileSync, readdirSync } from "node:fs";
import { contrast, hexToHsl, hexToRgb, hslToHex, luminance, normalizeHex, rgbToHex } from "../src/model/color.ts";

/** The lightest dark surface: text that reads well here does so everywhere. */
const SURFACE = "#322e3b";
const COLOR = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\bwhite\b(?!-)|var\(--(?:accent|danger)\)/gi;

type Role = "text" | "back" | "line" | "shadow";

/** `raw` as a solid color and how solid it is, or null when it isn't a fixed color. */
function parse(raw: string): { hex: string; alpha: number } | null {
  if (raw.toLowerCase() === "white") return { hex: "#ffffff", alpha: 1 };
  if (raw.startsWith("#")) {
    let d = raw.slice(1);
    if (d.length < 6) d = [...d].map((c) => c + c).join("");
    const hex = normalizeHex(d.slice(0, 6));
    return hex === null ? null : { hex, alpha: d.length === 8 ? parseInt(d.slice(6), 16) / 255 : 1 };
  }
  const n = raw.match(/[\d.]+%?/g)?.map((v) => (v.endsWith("%") ? parseFloat(v) / 100 : Number(v)));
  return n && n.length >= 3 ? { hex: rgbToHex({ r: n[0], g: n[1], b: n[2] }), alpha: n[3] ?? 1 } : null;
}

const withAlpha = (hex: string, alpha: number) =>
  alpha >= 1 ? hex : hex + Math.round(alpha * 255).toString(16).padStart(2, "0");

/** How much color a color has: 0 is gray. */
const spread = (hex: string) => {
  const { r, g, b } = hexToRgb(hex);
  return Math.max(r, g, b) - Math.min(r, g, b);
};

/** Lighter in the same shade until it reads on every dark surface. */
function lighter(hex: string, least: number): string {
  const { h, s, l } = hexToHsl(hex);
  let at = l;
  let out = hex;
  while (contrast(out, SURFACE) < least && at < 1) out = hslToHex({ h, s, l: (at += 0.02) });
  return out;
}

/** A dark surface with a hint of a color. Yellow and green look brighter than blue, so they go darker. */
function dim(h: number, s: number): string {
  let l = 0.25;
  while (luminance(hslToHex({ h, s, l })) > 0.045) l -= 0.01;
  return hslToHex({ h, s, l });
}

/** `raw` in dark mode, when it is used for `role`. The same text when it already works there. */
export function darkColor(raw: string, role: Role): string {
  if (raw.startsWith("var(")) return role === "text" ? raw.replace(")", "-text)") : raw;
  const color = parse(raw);
  if (!color) return raw;
  const { hex, alpha } = color;
  const light = luminance(hex);
  const { h, s } = hexToHsl(hex);
  switch (role) {
    case "text":
      return light > 0.6 ? raw : withAlpha(lighter(hex, 6), alpha);
    case "line":
      if (light > 0.8) return withAlpha("#26232d", alpha);
      return light > 0.4 ? withAlpha(hslToHex({ h, s: Math.min(s, 0.3), l: 0.38 }), alpha) : withAlpha(lighter(hex, 3), alpha);
    case "shadow":
      if (light > 0.5) return withAlpha("#26232d", alpha);
      return light < 0.12 ? withAlpha("#000000", Math.min(1, alpha * 2.5)) : raw;
    case "back":
      // A faint dark tint over a surface becomes a faint light one.
      if (alpha < 0.5 && light < 0.2) return withAlpha("#ffffff", alpha);
      if (light < 0.45) return raw;
      if (light <= 0.92 && spread(hex) < 40) return withAlpha("#3d3848", alpha);
      return withAlpha(light > 0.92 ? "#2c2834" : dim(h, Math.min(s, 0.32)), alpha);
  }
}

function roleOf(prop: string, value: string): Role | null {
  // A dialog's own variables: dark ones are for text, light ones for surfaces.
  if (prop.startsWith("--")) return luminance(parse(value)?.hex ?? "#000000") > 0.45 ? "back" : "text";
  if (/^(color|stroke|fill|accent-color|text-decoration.*|caret-color)$/.test(prop)) return "text";
  if (/^background/.test(prop)) return "back";
  if (/^(border|outline)/.test(prop)) return "line";
  if (/^(box-shadow|filter|text-shadow)$/.test(prop)) return "shadow";
  return null;
}

/** The dark version of one declaration's value; the same text when nothing changes. */
export function darkValue(prop: string, value: string): string {
  const role = roleOf(prop, value);
  // Pictures keep their colors, and a filled icon is a surface with text around it.
  if (!role || value.includes("url(")) return value;
  // A faint dark ring inside something is its edge, so it turns light.
  if (role === "shadow" && value.includes("inset")) {
    return value.replace(/[^,(]*(?:\([^)]*\)[^,(]*)*/g, (part) => part.replace(COLOR, (raw) => {
      const c = parse(raw);
      return part.includes("inset") && c && luminance(c.hex) < 0.12 ? withAlpha("#ffffff", Math.min(0.4, c.alpha * 2.2)) : darkColor(raw, "shadow");
    }));
  }
  return value.replace(COLOR, (raw) => darkColor(raw, prop === "fill" && luminance(parse(raw)?.hex ?? "#000000") > 0.5 ? "back" : role));
}

/**
 * Icons are drawn with colors in their SVG text (src/ui/*.ts). Dark outlines turn light and
 * white parts turn dark; the colored parts stay.
 */
export function darkIcons(): string {
  const ui = new URL("../src/ui/", import.meta.url);
  const drawn = new Set<string>();
  for (const file of readdirSync(ui)) {
    if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
    const source = readFileSync(new URL(file, ui), "utf8");
    // Icons written as `stroke="${O}"` get the color from a constant.
    const outline = /const O = "(#[0-9a-f]{6})"/.exec(source)?.[1];
    const text = outline ? source.replaceAll('"${O}"', `"${outline}"`) : source;
    for (const [all] of text.matchAll(/(?:stroke|fill)="(?:#[0-9a-f]{3,6}|white)"/g)) drawn.add(all);
  }
  return [...drawn].flatMap((attribute) => {
    const [prop, quoted] = attribute.split("=");
    const { hex } = parse(quoted.slice(1, -1))!;
    const whitish = luminance(hex) > 0.75 && spread(hex) < 30;
    const outline = luminance(hex) < 0.08;
    const value = prop === "stroke" || outline ? lighter(hex, outline ? 7.5 : 4) : whitish ? "#4b4557" : hex;
    return value === hex ? [] : [`:where([data-theme="dark"]) svg [${attribute}] { ${prop}: ${value}; }`];
  }).join("\n");
}

interface Node { type: string; text?: string; prop?: string; value?: string; important?: boolean }
interface Rule { type: string; selector: string; nodes: Node[]; parent?: { type: string; name?: string }; cloneAfter(o: object): Rule; removeAll(): void; append(d: object): void }

const done = new WeakSet<object>();

/** The PostCSS plugin (vite.config.ts). `:where` adds no weight, so the order of the rules still decides. */
export const darkCss = {
  postcssPlugin: "whitey-dark",
  Once(root: { walkRules(fn: (r: Rule) => void): void; append(css: string): void; source?: { input: { file?: string } } }) {
    root.walkRules((rule) => {
      if (done.has(rule) || /keyframes$/.test(rule.parent?.name ?? "") || rule.selector.startsWith(":root")) return;
      if (rule.nodes.some((n) => n.type === "comment" && n.text === "paper")) return;
      const decls = rule.nodes.flatMap((n) => {
        if (n.type !== "decl") return [];
        // The layer behind a dialog dims the board, so it stays dark.
        const behind = rule.selector.includes("::backdrop") && n.prop!.startsWith("background");
        const value = behind ? n.value!.replace(COLOR, (raw) => darkColor(raw, "shadow")) : darkValue(n.prop!, n.value!);
        return value === n.value ? [] : [{ prop: n.prop, value, important: n.important }];
      });
      if (!decls.length) return;
      const selectors = splitSelectors(rule.selector).map((s) => `:where([data-theme="dark"]) ${s}`);
      const copy = rule.cloneAfter({ selector: selectors.join(", ") });
      copy.removeAll();
      for (const d of decls) copy.append(d);
      done.add(copy);
    });
    if (/ui[\\/]styles\.css$/.test(root.source?.input.file ?? "")) root.append(darkIcons());
  },
};

/** Split at commas outside brackets. */
function splitSelectors(selector: string): string[] {
  const out = [""];
  let deep = 0;
  for (const c of selector) {
    if (c === "(" || c === "[") deep++;
    if (c === ")" || c === "]") deep--;
    if (c === "," && !deep) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim());
}
