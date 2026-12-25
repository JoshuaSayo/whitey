import lz from "lz-string";
import { sanitizeItem } from "./document";
import { LABEL_LIMIT } from "./connectors";
import { newId } from "./ids";
import { cleanUrl, placeholderTitle } from "./links";
import { curveThrough, MAX_CORNERS } from "./outline-shape";
import { hexToRgb, normalizeHex, rgbToHex } from "./palettes";
import { cleanSketch, HAND_FONT } from "./sketch";
import type { BBox, BoardLook, Connector, Item, PaperColor, ShapeItem, Vec } from "./types";

// Reads Excalidraw's files (docs.excalidraw.com, "JSON Schema"): drawings, libraries, and
// drawings kept in a note by the Obsidian plugin. They come from anywhere, so every value
// is checked here and each item goes through sanitizeItem. No DOM: the caller measures
// text, stores pictures and reads color names. Kept out of document.ts, which must load
// without npm packages.

type Raw = Record<string, any>;
export interface Drawing {
  kind: "drawing";
  elements: Raw[];
  /** fileId → data URL. */
  files: Map<string, string>;
  look: BoardLook;
}
export interface LibraryPart {
  name: string;
  elements: Raw[];
}
export interface Library {
  kind: "library";
  parts: LibraryPart[];
}

/** What Whitey has no match for, and how often it came up. */
export type Lost = Partial<Record<"pictures" | "embeds" | "links" | "heads" | "loose" | "unknown", number>>;

export interface Help {
  /** fileId → name in the asset store. */
  pictures: ReadonlyMap<string, string>;
  measure(text: string, fontSize: number, maxW: number, look: { font?: string; bold?: true }): { w: number; h: number };
  /** Any CSS color as "#rrggbb", for names such as "tomato". */
  color(css: string): string | null;
}

const MAX_ELEMENTS = 50_000;
const MAX_POINTS = 20_000;
/** Farther out than any real drawing. */
const FAR = 1e7;

const num = (v: unknown, or = 0) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < FAR ? v : or);
const text = (v: unknown) => (typeof v === "string" ? v : "");
const record = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
const elementsOf = (v: unknown): Raw[] =>
  (Array.isArray(v) ? v : []).filter((e) => record(e) && !e.isDeleted && e.type !== "selection").slice(0, MAX_ELEMENTS);

/** The drawing or library in a file, or null when it holds neither. */
export function readExcalidraw(source: string): Drawing | Library | null {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    raw = fromNote(source);
  }
  if (!record(raw)) return null;
  if (raw.type === "excalidrawlib") {
    // Version 1 has plain lists of elements, version 2 named items.
    const list = Array.isArray(raw.libraryItems) ? raw.libraryItems : Array.isArray(raw.library) ? raw.library : [];
    const parts = list.slice(0, 2000).map((it: unknown): LibraryPart =>
      Array.isArray(it) ? { name: "", elements: elementsOf(it) }
        : record(it) ? { name: text(it.name).replace(/\s+/g, " ").trim().slice(0, 64), elements: elementsOf(it.elements) }
        : { name: "", elements: [] });
    return { kind: "library", parts: parts.filter((p: LibraryPart) => p.elements.length) };
  }
  if (raw.type !== "excalidraw") return null;
  const files = new Map<string, string>();
  for (const [id, f] of Object.entries(record(raw.files) ? raw.files : {}))
    if (record(f) && /^data:image\//i.test(text(f.dataURL))) files.set(id, f.dataURL);
  return { kind: "drawing", elements: elementsOf(raw.elements), files, look: lookOf(record(raw.appState) ? raw.appState : {}) };
}

/** The Obsidian plugin keeps the drawing in a code block of a Markdown note, usually compressed. */
function fromNote(source: string): unknown {
  const block = /```(compressed-json|json)\s*\n([\s\S]*?)```/g;
  for (const [, kind, body] of source.matchAll(block)) {
    try {
      const raw = JSON.parse(kind === "json" ? body : (lz.decompressFromBase64(body.replace(/\s+/g, "")) ?? ""));
      if (record(raw) && raw.type === "excalidraw") return raw;
    } catch {
      /* another code block in the note */
    }
  }
  return null;
}

const PAPERS: [PaperColor, string][] = [["white", "#ffffff"], ["cream", "#f8f5ef"], ["blush", "#fbefee"], ["mint", "#edf6ef"], ["sky", "#edf3fb"]];
function lookOf(state: Raw): BoardLook {
  const c = hexToRgb(normalizeHex(state.viewBackgroundColor) ?? "#ffffff");
  const off = (hex: string) => { const p = hexToRgb(hex); return Math.hypot(p.r - c.r, p.g - c.g, p.b - c.b); };
  const [paper] = PAPERS.reduce((a, b) => (off(b[1]) < off(a[1]) ? b : a));
  return { pattern: state.gridModeEnabled === true ? "grid" : "plain", paper };
}

/** Pictures the elements show, so only those are stored. */
export const usedPictures = (elements: readonly Raw[]): Set<string> =>
  new Set(elements.filter((e) => e.type === "image").map((e) => text(e.fileId)).filter(Boolean));

// ----- one element at a time --------------------------------------------------------

const FONTS: Record<number, { font?: string; bold?: true }> = {
  1: { font: HAND_FONT }, 3: { font: "jetbrains-mono" }, 5: { font: HAND_FONT }, 6: { font: "inter" },
  7: { font: "inter", bold: true }, 8: { font: "jetbrains-mono" }, 10: { font: "inter" },
};
const BINDS = new Set(["rectangle", "diamond", "ellipse", "stickynote", "text", "image", "embeddable", "iframe"]);

const turn = (p: Vec, c: Vec, a: number): Vec => {
  const cos = Math.cos(a), sin = Math.sin(a), dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
};
function boundsOf(points: readonly Vec[]): BBox {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const { x, y } of points) {
    if (x < b.minX) b.minX = x;
    if (x > b.maxX) b.maxX = x;
    if (y < b.minY) b.minY = y;
    if (y > b.maxY) b.maxY = y;
  }
  return b;
}

/** Whitey items for Excalidraw elements, in the same paint order. */
export function fromExcalidraw(elements: readonly Raw[], help: Help): { items: Item[]; lost: Lost } {
  const lost: Lost = {};
  const lose = (what: keyof Lost) => (lost[what] = (lost[what] ?? 0) + 1);
  const byId = new Map(elements.map((e) => [text(e.id), e]));
  const ids = new Map<Raw, string>(elements.map((e) => [e, newId("x")]));
  const idOf = (id: unknown) => { const e = byId.get(text(id)); return e && ids.get(e); };

  // Words that belong to a shape, a note or an arrow.
  const words = new Map<Raw, Raw>();
  for (const e of elements) {
    const box = e.type === "text" ? byId.get(text(e.containerId)) : undefined;
    if (box && text(e.text).trim()) words.set(box, e);
  }
  const inBox = new Set<Raw>();

  // Whitey has one level of groups. The outermost one keeps everything together.
  const groups = new Map<string, string>();
  const extra = new Map<Raw, string>();
  const groupOf = (e: Raw): string | undefined => {
    const outer = Array.isArray(e.groupIds) ? text(e.groupIds.at(-1)) : "";
    if (!outer) return extra.get(e);
    if (!groups.has(outer)) groups.set(outer, newId("g"));
    return groups.get(outer);
  };
  /** Keep these together even when the drawing had no group. */
  const together = (a: Raw, b = a) => {
    const g = groupOf(a) ?? groupOf(b) ?? newId("g");
    for (const e of [a, b]) if (!groupOf(e)) extra.set(e, g);
  };

  const ink = (raw: unknown): string | null => {
    const css = text(raw).trim().toLowerCase();
    if (!css || css === "transparent" || css === "none") return null;
    const alpha = /^#(?:[0-9a-f]{6}([0-9a-f]{2})|[0-9a-f]{3}([0-9a-f]))$/.exec(css);
    if (alpha) {
      const a = parseInt(alpha[1] ?? alpha[2] + alpha[2], 16) / 255;
      return a < 0.02 ? null : onWhite(normalizeHex(css.slice(0, alpha[1] ? 7 : 4))!, a);
    }
    return normalizeHex(css) ?? help.color(css);
  };
  const base = (e: Raw) => {
    const link = cleanUrl(e.link);
    if (text(e.link) && !link) lose("links");
    const frame = byId.get(text(e.frameId));
    return {
      id: ids.get(e)!,
      groupId: groupOf(e),
      ...(frame && isFrame(frame) ? { frameId: ids.get(frame) } : {}),
      ...(link ? { link } : {}),
      ...(e.locked === true ? { locked: true } : {}),
      ...(e.opacity === 0 ? { hidden: true } : {}),
    };
  };
  const look = (e: Raw) => ({
    color: ink(e.strokeColor) ?? "#1e1e1e",
    width: ink(e.strokeColor) ? Math.max(0.1, num(e.strokeWidth, 2)) : 0,
    dash: e.strokeStyle === "dashed" || e.strokeStyle === "dotted",
    opacity: num(e.opacity, 100) / 100,
    ...(num(e.roughness, 1) > 0 ? { sketch: cleanSketch(e.seed) ?? 1 } : {}),
  });
  const filled = (e: Raw) => {
    const paint = ink(e.backgroundColor);
    return paint ? { paint, fill: !!e.fillStyle && e.fillStyle !== "solid" } : { fill: false };
  };
  const box = (e: Raw) => {
    const w = num(e.width), h = num(e.height), x = num(e.x) + Math.min(0, w), y = num(e.y) + Math.min(0, h);
    return { x, y, w: Math.abs(w), h: Math.abs(h) };
  };
  const label = (e: Raw): Raw | undefined => words.get(e);

  /** A closed outline through these board points. `spin` has already been applied to them. */
  const outline = (e: Raw, points: Vec[], smooth: boolean, more: object = {}): Raw | null => {
    const step = Math.ceil(points.length / MAX_CORNERS);
    const corners = points.filter((_p, i) => i % step === 0);
    if (corners.length < 3) return null;
    const b = boundsOf(smooth ? curveThrough([...corners, corners[0]], 12) : corners);
    const w = b.maxX - b.minX, h = b.maxY - b.minY;
    if (!(w > 0.01 && h > 0.01)) return null;
    const unit = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1e5) / 1e5));
    return {
      ...base(e), ...look(e), ...filled(e), type: "shape", kind: "free", x1: b.minX, y1: b.minY, x2: b.maxX, y2: b.maxY,
      outline: { points: corners.flatMap((p) => [unit((p.x - b.minX) / w), unit((p.y - b.minY) / h)]), smooth }, ...more,
    };
  };

  /** Pen ink along straight or curved pieces. Points sit close together so corners stay sharp. */
  const inked = (e: Raw, points: readonly Vec[], more: object = {}): Raw => {
    const { sketch: _clean, ...l } = look(e);
    let length = 0;
    for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    const gap = Math.max(l.width, 1, length / 2000);
    const flat = [points[0].x, points[0].y, 0.5];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / gap));
      for (let k = 1; k <= n; k++) flat.push(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n, 0.5);
    }
    return { ...base(e), ...l, type: "stroke", pressure: false, points: flat, ...more };
  };

  const pointsOf = (e: Raw): Vec[] => {
    const list = (Array.isArray(e.points) ? e.points : []).slice(0, MAX_POINTS);
    return list.filter((p: unknown) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
      .map((p: number[]) => ({ x: num(e.x) + num(p[0]), y: num(e.y) + num(p[1]) }));
  };
  const loops = (p: readonly Vec[]) => p.length > 3 && Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y) <= 8;

  function line(e: Raw): Raw[] {
    let points = pointsOf(e);
    if (points.length < 2) return [];
    const round = !!(e.roundness || e.strokeSharpness === "round") && points.length > 2 && !e.elbowed;
    const angle = num(e.angle);
    if (angle) {
      const b = boundsOf(round ? curveThrough(points, 12) : points);
      const c = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
      points = points.map((p) => turn(p, c, angle));
    }
    const arrow = e.type === "arrow";
    if (!arrow && loops(points)) {
      const shape = outline(e, points.slice(0, -1), round);
      if (shape) return shape.width || shape.paint ? [shape] : [];
    }
    if (!look(e).width) return [];

    const head = (v: unknown) => { if (typeof v === "string" && v !== "arrow") lose("heads"); return typeof v === "string"; };
    const starts = head(e.startArrowhead), ends = head(e.endArrowhead === undefined && arrow ? "arrow" : e.endArrowhead);
    const target = (b: unknown) => (arrow && record(b) && BINDS.has(byId.get(text(b.elementId))?.type) ? idOf(b.elementId) : undefined);
    let from = target(e.startBinding), to = target(e.endBinding);
    const said = label(e);
    const short = said && text(said.text).trim().length <= LABEL_LIMIT && !!text(said.text).trim();
    let a = points[0], b = points[points.length - 1];
    let heads: Connector["heads"] = starts ? (ends ? "both" : "start") : ends ? "end" : "none";
    let route: Connector["route"] | null = points.length === 2 ? "straight" : e.elbowed === true ? "elbow" : null;
    if (!route && points.length === 3 && round && (from || to || short)) {
      // Whitey bends to one side, so a curve to the other side runs backwards.
      const m = points[1], side = (b.x - a.x) * (m.y - a.y) - (b.y - a.y) * (m.x - a.x);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (Math.abs(side) < 0.4 * length * length) {
        route = "curved";
        if (side > 0) {
          [a, b, from, to] = [b, a, to, from];
          heads = heads === "start" ? "end" : heads === "end" ? "start" : heads;
        }
      }
    }
    if (route) {
      const plain = route === "straight" && !from && !to && !short && (heads === "none" || heads === "end");
      if (short) inBox.add(said!);
      return [{
        ...base(e), ...look(e), type: "shape", kind: heads === "none" ? "line" : "arrow", x1: a.x, y1: a.y, x2: b.x, y2: b.y, fill: false,
        ...(plain ? {} : { connector: { route, heads, from, to: to === from ? undefined : to, ...(short ? { label: said!.text } : {}) } }),
      }];
    }
    // Longer paths keep their exact form as ink, which can't follow what they pointed at.
    if (from || to) lose("loose");
    const path = round ? curveThrough(points, 12) : points;
    if (starts || ends || said) together(e, said);
    const barbs = (tip: Vec, near: Vec): Raw => {
      const along = Math.atan2(tip.y - near.y, tip.x - near.x);
      const size = Math.max(12, num(e.strokeWidth, 2) * 4);
      const barb = (d: number) => ({ x: tip.x - size * Math.cos(along + d), y: tip.y - size * Math.sin(along + d) });
      return inked(e, [barb(-0.45), tip, barb(0.45)], { id: newId("x"), dash: false });
    };
    return [
      inked(e, path),
      ...(starts ? [barbs(path[0], path[1])] : []),
      ...(ends ? [barbs(path[path.length - 1], path[path.length - 2])] : []),
    ];
  }

  function shape(e: Raw, kind: ShapeItem["kind"]): Raw[] {
    const { x, y, w, h } = box(e);
    const said = label(e);
    const l = look(e);
    if (!l.width && !ink(e.backgroundColor) && !said) return [];
    if (said) {
      const size = num(said.fontSize, 20);
      // Whitey's own labels are centered, up to 20 units tall and in the line's color.
      const fits = size >= 15 && size <= 24 && l.width > 0 && text(said.text).length <= 240 &&
        (said.textAlign ?? "center") === "center" && (said.verticalAlign ?? "middle") === "middle" && ink(said.strokeColor) === l.color;
      if (fits) inBox.add(said);
      else together(e, said);
    }
    const spin = num(e.angle);
    const item = { ...base(e), ...l, ...filled(e), type: "shape", kind, x1: x, y1: y, x2: x + w, y2: y + h, rot: spin,
      ...(said && inBox.has(said) ? { label: said.originalText || said.text } : {}) };
    // Newer Excalidraw has slices of an ellipse.
    const sweep = num(e.arc?.sweep);
    if (kind === "ellipse" && record(e.arc) && sweep > 0 && sweep < Math.PI * 2 - 1e-6) {
      const c = { x: x + w / 2, y: y + h / 2 }, start = num(e.arc.start), n = Math.max(4, Math.ceil(sweep * 12));
      const rim = Array.from({ length: n + 1 }, (_v, i) => {
        const a = start + (sweep * i) / n;
        return { x: c.x + (w / 2) * Math.cos(a), y: c.y + (h / 2) * Math.sin(a) };
      });
      const slice = outline(e, [c, ...rim].map((p) => turn(p, c, spin)), false, item.label ? { label: item.label } : {});
      return slice ? [slice] : [];
    }
    return [item];
  }

  /** Pen lines: Excalidraw's own thinning, kept as pressure. */
  function pen(e: Raw): Raw[] {
    let points = pointsOf(e);
    if (!points.length) return [];
    const angle = num(e.angle);
    if (angle) {
      const b = boundsOf(points), c = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
      points = points.map((p) => turn(p, c, angle));
    }
    const l = look(e);
    const out: Raw[] = [];
    if (loops(points) && ink(e.backgroundColor)) {
      const inside = outline(e, points, true, { width: 0, id: newId("x") });
      if (inside) {
        together(e);
        out.push({ ...inside, groupId: groupOf(e) });
      }
    }
    if (!l.width) return out;
    const { sketch: _clean, ...line } = l;
    const own = { ...base(e), ...line, dash: false, type: "stroke" };
    if (e.strokeOptions?.variability === "constant") {
      out.push({ ...own, pressure: false, width: l.width * 2.8, points: points.flatMap((p) => [p.x, p.y, 0.5]) });
      return out;
    }
    // perfect-freehand as Excalidraw sets it up: size, thinning 0.6 and an ease-out.
    const size = l.width * 4.25;
    const real = e.simulatePressure === false && Array.isArray(e.pressures) ? e.pressures : null;
    let guess = 0.25;
    const wide = points.map((p, i) => {
      if (!real && i) {
        const speed = Math.min(1, Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) / size);
        guess = Math.min(1, guess + (1 - speed - guess) * speed * 0.275);
      }
      const pressure = real ? Math.min(1, Math.max(0, num(real[i], 0.5))) : guess;
      return 2 * size * Math.sin((0.5 - 0.6 * (0.5 - pressure)) * (Math.PI / 2));
    });
    // Whitey's width for a pressure q is width × (0.45 + 1.1q).
    const width = wide.reduce((a, b) => Math.max(a, b), 0) / 1.2;
    out.push({ ...own, pressure: true, width, points: points.flatMap((p, i) => [p.x, p.y, Math.min(1, Math.max(0, (wide[i] / width - 0.45) / 1.1))]) });
    return out;
  }

  function writing(e: Raw): Raw[] {
    const said = text(e.text).replace(/\r\n?/g, "\n");
    if (!said.trim()) return [];
    const { x, y, w, h } = box(e);
    const old = /^([\d.]+)px (.+)$/.exec(text(e.font));
    const family = typeof e.fontFamily === "number" ? e.fontFamily : old && /virgil/i.test(old[2]) ? 1 : old && /cascadia/i.test(old[2]) ? 3 : 2;
    const style = FONTS[family] ?? {};
    const wanted = Math.max(1, num(e.fontSize) || Number(old?.[1]) || 20);
    // Whitey's fonts run narrower or wider. Match the width the words had, within reason.
    const natural = help.measure(said, wanted, Infinity, style).w;
    const fontSize = wanted * (w > 1 ? Math.min(1.35, Math.max(0.75, w / natural)) : 1);
    const fixed = e.autoResize === false && !e.containerId && text(e.originalText);
    const words = fixed || said;
    const fit = help.measure(words, fontSize, fixed ? Math.max(w, fontSize) : Infinity, style);
    const width = fixed ? Math.max(w, fit.w) : fit.w;
    const align = e.textAlign === "center" || e.textAlign === "right" ? e.textAlign : "left";
    const see = num(e.opacity, 100) / 100;
    return [{
      ...base(e), type: "text", text: words, fontSize, w: width, h: fit.h, align, ...style,
      x: align === "left" ? x : align === "right" ? x + w - width : x + (w - width) / 2, y: y + (h - fit.h) / 2,
      // Text has no see-through setting, so a fainter color stands in for it.
      color: onWhite(ink(e.strokeColor) ?? "#1e1e1e", see || 1), rot: num(e.angle),
    }];
  }

  function picture(e: Raw): Raw[] {
    const src = help.pictures.get(text(e.fileId));
    if (!src) return lose("pictures"), [];
    const [sx, sy] = Array.isArray(e.scale) ? e.scale : [1, 1];
    const c = record(e.crop) ? e.crop : null;
    const crop = c && c.naturalWidth > 0 && c.naturalHeight > 0
      ? { kind: "box", x: c.x / c.naturalWidth, y: c.y / c.naturalHeight, w: c.width / c.naturalWidth, h: c.height / c.naturalHeight } : undefined;
    const item = { ...base(e), type: "image", src, ...box(e), rot: num(e.angle), flipX: sx < 0, flipY: sy < 0, opacity: num(e.opacity, 100) / 100 };
    // A damaged crop shows the whole picture.
    return [crop && sanitizeItem({ ...item, crop }) ? { ...item, crop } : item];
  }

  function convert(e: Raw): Raw[] {
    switch (e.type) {
      case "rectangle": return shape(e, "rect");
      case "ellipse": return shape(e, "ellipse");
      case "diamond": return shape(e, "diamond");
      case "line": case "draw": case "arrow": return line(e);
      case "freedraw": return pen(e);
      case "text": return inBox.has(e) ? [] : writing(e);
      case "image": return picture(e);
      case "stickynote": {
        const said = label(e);
        if (said) inBox.add(said);
        return [{ ...base(e), type: "note", ...box(e), rot: num(e.angle), color: ink(e.backgroundColor) ?? undefined,
          text: said ? text(said.originalText) || text(said.text) : "", fontSize: said ? num(said.fontSize, 20) : 20 }];
      }
      case "embeddable": case "iframe": {
        const url = cleanUrl(e.link);
        if (!url) return lose("embeds"), [];
        return [{ ...base(e), type: "link", url, title: placeholderTitle(url), ...box(e), rot: num(e.angle) }];
      }
      case "frame": case "magicframe": {
        const { x, y, w, h } = box(e);
        // Whitey writes the name inside the frame, Excalidraw above it.
        return [{ ...base(e), type: "shape", kind: "rect", frame: text(e.name).trim() || "Frame", color: "#7153be", width: 2, fill: false,
          x1: x, y1: y - 32, x2: x + w, y2: y + h, frameOrder: frameOrder++ }];
      }
      default:
        return lose("unknown"), [];
    }
  }
  let frameOrder = 0;
  const frames: Item[] = [], items: Item[] = [];
  // Words come after their shape, but a file can have them in any order.
  const order = [...elements].map((e) => ({ e, late: words.get(byId.get(text(e.containerId)) ?? {}) === e }));
  const made = new Map<Raw, Raw[]>();
  for (const { e, late } of order) if (!late) made.set(e, convert(e));
  for (const { e, late } of order) if (late) made.set(e, convert(e));
  for (const e of elements) for (const raw of made.get(e)!) {
    // A shape can join its words in a group after it was made.
    const it = sanitizeItem({ ...raw, groupId: groupOf(e) });
    if (it) (isFrame(e) ? frames : items).push(it);
  }
  return { items: [...frames, ...items], lost };
}

const isFrame = (e: Raw) => e.type === "frame" || e.type === "magicframe";

function onWhite(hex: string, a: number): string {
  if (a >= 1) return hex;
  const { r, g, b } = hexToRgb(hex);
  const mix = (v: number) => Math.round(255 + (v - 255) * a);
  return rgbToHex({ r: mix(r), g: mix(g), b: mix(b) });
}

/** What didn't come along, one sentence for each kind. */
export function describeLost(lost: Lost): string[] {
  const say = (n: number | undefined, one: string, many: string) => (n ? [n === 1 ? one : many.replace("#", String(n))] : []);
  return [
    ...say(lost.pictures, "One picture is missing, because its file isn’t in the drawing.", "# pictures are missing, because their files aren’t in the drawing."),
    ...say(lost.embeds, "One embedded page was left out.", "# embedded pages were left out."),
    ...say(lost.links, "One link was left out. Whitey only opens web addresses.", "# links were left out. Whitey only opens web addresses."),
    ...say(lost.loose, "One arrow with several bends is now pen ink, so it won’t follow the things it pointed at.", "# arrows with several bends are now pen ink, so they won’t follow the things they pointed at."),
    ...say(lost.heads, "One special arrow end became an ordinary arrowhead.", "# special arrow ends became ordinary arrowheads."),
    ...say(lost.unknown, "One thing that Whitey doesn’t know was left out.", "# things that Whitey doesn’t know were left out."),
  ];
}
