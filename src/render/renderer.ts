import { drawBrush, drawKept, forgetBrushPictures, paintBlend, paintOrder, setBrushTips } from "./brush";
import { cutBox } from "../model/cut";
import { cornerRadius, shadowDepth, shapeLoops } from "../model/outline-shape";
import { inkedBBox, handDrawn, outlineKey, shadowEdge, type HandDrawn } from "../model/hand-drawn";
import { labelColor, labelFont, measuredLabel, resetShapeLabels } from "./shape-label";
import { columnName } from "../model/formula";
import { cellBox, type CellAt } from "../model/table";
import { drawTable, fitTable, refitTable, resetTableLayout } from "./table";
import { photoHeight } from "../model/edge";
import { checklistLineAt, hasList, layoutNote } from "../model/checklist";
import { isBoardFrame } from "../model/board-frames";
import { fadeStrength } from "../model/aids";
import { drawPose, forgetPosePictures } from "./pose";
import { lettered, insideWidth, letterHeight } from "../model/lettering";
import { paintLetter } from "./lettering";
import { frameState } from "../model/types";
import { partsOf, type TextPart } from "../model/marks";
import { isPanel } from "../model/masks";
import { clipPanel, cropPath, panelPath } from "./masks";
import { branchInk, mapLinks } from "../model/mindmap";
import { branchState } from "../model/types";
import { isHidden } from "../model/types";
import { getStroke } from "perfect-freehand";
import { ASCENT, EM, type Handwriting } from "../model/handwriting";
import { handKey, keptHandLines, paintHandLine, resetHandLines, type HandLine } from "./handwriting";
import { isTextProbe } from "./text-probe";
import { equationOf, paintEquation } from "./equation";
import type { AssetStore } from "../editor/assets";
import { GifPlayer, isGif, PAINT_APART } from "../editor/gifs";
import { coverKey } from "../model/covers";
import type { Editor } from "../editor/editor";
import { drawOn, labelInk, labelPaper, onNight } from "./on-paper";
import { PAPER_VALUES } from "../model/night";
import { rgbToHex } from "../model/palettes";
import { dashPattern, dashRuns } from "../model/dash";
import { noteColorValue } from "../model/document";
import { CLASSIC_STACK, fontStack, isFontFile } from "../model/fonts";
import { connectorPath } from "../model/connector-path";
import { isLine, pinned } from "../model/connectors";
import { referencedAssets } from "../model/assets";
import { ViewportIndex } from "../model/viewport";
import { visibleWorldRect, worldToScreen } from "../editor/camera";
import { bboxIntersects, inflate, itemBBox, itemRotation, itemsBBox, isEmptyBBox, linkBadgeCenter, localBox, rotatePoint, unionBBox } from "../model/geometry";
import { CARD_TEXT_H, CARD_W, linkKind, siteName } from "../model/links";
import type { BBox, BoardLook, ImageItem, Item, LinkItem, NoteItem, PaperColor, Pattern, ShapeItem, StrokeItem, TableItem, TextItem, Vec, View } from "../model/types";

export const PAPER = PAPER_VALUES.cream;
/** Paper names for Menu > Board background. Cream is the paper Whitey always had. */
export const PAPER_NAMES: Record<PaperColor, string> = { cream: "Cream", white: "White", blush: "Blush", mint: "Mint", sky: "Sky", night: "Night" };
export const PATTERN_NAMES: Record<Pattern, string> = { dots: "Dots", grid: "Grid", lines: "Lines", plain: "Plain" };
export function paperColor(look: BoardLook): string {
  return PAPER_VALUES[look.paper];
}
/** The pattern on the paper: light papers, then Night. */
const GRID_DOT = ["rgba(120, 104, 84, 0.22)", "rgba(214, 204, 232, 0.17)"];
const PAPER_SHADOW = "rgba(70, 50, 20, 0.16)";
/** How far a note's shadow reaches past the note, in board units. */
const SHADOW_PAD = 16;
const GRID_LINE = ["rgba(120, 104, 84, 0.13)", "rgba(214, 204, 232, 0.09)"];
const RULED_LINE = ["rgba(80, 120, 180, 0.2)", "rgba(138, 170, 224, 0.2)"];
/** Highlighter ink: see-through, and multiplied so dark ink under it stays dark. */
export const HIGHLIGHT_ALPHA = 0.4;
/** Pink, like the alignment guides in design tools. */
const GUIDE = "#e5448b";
export const ACCENT = "#7466e8";
export const NOTE_FONT = `"Ink Free", "Segoe Print", "Bradley Hand", "Comic Neue", "Comic Sans MS", cursive, sans-serif`;
export const NOTE_PAD = 14;
/** Text layers without a font (Classic) use a clean sans-serif, like a design tool's default text. */
export const TEXT_FONT = CLASSIC_STACK;
export const TEXT_LINE = 1.3;

/** Bold, italic and font of a text layer's look, and the parts that differ. */
export interface TextLook {
  bold?: boolean;
  italic?: boolean;
  font?: string;
  fontName?: string;
  marks?: TextItem["marks"];
}

/** Which CSS font-family list a text layer draws with. The app points this at its FontStore. */
let familyOf: (look: TextLook) => string = (look) => fontStack(look.font);

export function setTextFamilies(fn: (look: TextLook) => string): void {
  familyOf = fn;
  resetTextLayout();
}

/** The handwriting a text layer draws with, or null for an ordinary font. The app points this at its FontStore. */
let handOf: (look: TextLook) => Handwriting | null = () => null;
export function setHandwriting(fn: typeof handOf): void {
  handOf = fn;
}

/** The lines of a text layer in her handwriting, or null for an ordinary font. Leaves its font on `ctx`. */
export function handText(ctx: CanvasRenderingContext2D, t: TextItem): HandLine[] | null {
  const hand = handOf(t);
  if (!hand) return null;
  const lines = textLines(ctx, t);
  const starts = t.marks && textRanges(ctx, t).map(([from]) => from);
  ctx.font = textFont(t.fontSize, t);
  return keptHandLines(ctx, hand, t, lines, starts);
}

/** The CSS font-family list a text layer draws with (its font, or Classic while that loads or is missing). */
export function textFamily(look: TextLook): string {
  return familyOf(look);
}

/** Canvas/CSS font for a text layer, with its bold, italic and font. */
export function textFont(fontSize: number, look: TextLook = {}): string {
  return `${look.italic ? "italic " : ""}${look.bold ? "700 " : ""}${fontSize}px ${familyOf(look)}`;
}

// ----- stroke geometry ------------------------------------------------------

export function strokeOptions(s: StrokeItem, last: boolean) {
  if (s.highlight) return { size: s.width, thinning: 0, smoothing: 0.6, streamline: 0.45, simulatePressure: false, last };
  return s.pressure
    ? { size: s.width, thinning: 0.55, smoothing: 0.5, streamline: 0.3, simulatePressure: false, last }
    : { size: s.width, thinning: 0, smoothing: 0.5, streamline: 0.35, simulatePressure: false, last };
}

export function outlineToPath(outline: number[][]): Path2D {
  const path = new Path2D();
  const n = outline.length;
  if (n < 2) return path;
  // Quadratic curves through midpoints give a smooth closed outline.
  path.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < n; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % n];
    path.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  path.closePath();
  return path;
}

export function toInput(p: readonly number[]): number[][] {
  const out: number[][] = new Array(Math.floor(p.length / 3));
  for (let i = 0, j = 0; i + 2 < p.length; i += 3, j++) out[j] = [p[i], p[i + 1], p[i + 2]];
  return out;
}

/**
 * The outlines to fill for a stroke: one for solid ink, one per dash for dashed
 * ink (each dash keeps its pressure and gets round ends from the pen shape).
 */
export function strokeOutlines(s: StrokeItem, last = true): number[][][] {
  const runs = s.dash && !s.highlight ? dashRuns(s.points, s.width) : [s.points];
  const out: number[][][] = [];
  for (const run of runs) {
    const pts = toInput(run);
    if (pts.length === 1) {
      // A dot: a circle as a polygon, so screen and SVG draw it the same way.
      const r = (s.pressure ? Math.max(0.35, pts[0][2]) : 1) * (s.width / 2);
      const circle: number[][] = [];
      for (let k = 0; k < 16; k++) circle.push([pts[0][0] + r * Math.cos((k / 16) * Math.PI * 2), pts[0][1] + r * Math.sin((k / 16) * Math.PI * 2)]);
      out.push(circle);
    } else if (pts.length > 1) out.push(getStroke(pts, strokeOptions(s, last)));
  }
  return out;
}

const pathCache = new WeakMap<StrokeItem, Path2D>();

export function strokePath(s: StrokeItem, last = true): Path2D {
  if (last) {
    const c = pathCache.get(s);
    if (c) return c;
  }
  const pts = toInput(s.points);
  let path: Path2D;
  if (pts.length === 1) {
    path = new Path2D();
    const r = (s.pressure ? Math.max(0.35, pts[0][2]) : 1) * (s.width / 2);
    path.arc(pts[0][0], pts[0][1], r, 0, Math.PI * 2);
  } else if (s.dash && !s.highlight) {
    path = new Path2D();
    for (const o of strokeOutlines(s, last)) path.addPath(outlineToPath(o));
  } else path = outlineToPath(getStroke(pts, strokeOptions(s, last)));
  if (last) pathCache.set(s, path);
  return path;
}

// ----- notes and text ----------------------------------------------------

/** Where a line starts and ends in its text. */
type Range = readonly [from: number, to: number];
let layoutCache = new WeakMap<TextItem, { ranges: Range[]; lines: string[] }>();
let pieceCache = new WeakMap<TextItem, StyledLine[]>();
let noteCache = new WeakMap<NoteItem, ReturnType<typeof layoutNote>>();

/** Forget wrapped lines, e.g. once a font has loaded and the same text measures differently. */
export function resetTextLayout(): void {
  layoutCache = new WeakMap();
  pieceCache = new WeakMap();
  noteCache = new WeakMap();
  resetHandLines();
  resetShapeLabels();
  resetTableLayout();
}

/** A note created at high zoom may be narrower than two fixed paper margins. */
export function notePadding(n: NoteItem): number {
  return hasList(n) || n.photo ? Math.min(NOTE_PAD, n.fontSize * .7) : NOTE_PAD;
}

export function noteLayout(ctx: CanvasRenderingContext2D, n: NoteItem) {
  const cached = noteCache.get(n);
  if (cached) return cached;
  ctx.font = `${n.fontSize}px ${NOTE_FONT}`;
  const layout = layoutNote(n, notePadding(n), (text, width) => wrapLines(ctx, text, width));
  noteCache.set(n, layout);
  return layout;
}

export function noteLines(ctx: CanvasRenderingContext2D, n: NoteItem): string[] {
  return noteLayout(ctx, n).rows.map(r => r.text);
}

export function textLines(ctx: CanvasRenderingContext2D, t: TextItem): string[] {
  return textLayout(ctx, t).lines;
}

function textRanges(ctx: CanvasRenderingContext2D, t: TextItem): Range[] {
  return textLayout(ctx, t).ranges;
}

function textLayout(ctx: CanvasRenderingContext2D, t: TextItem) {
  const cached = layoutCache.get(t);
  if (cached) return cached;
  const ranges = wrapRanges(t.text, lettered(t) ? insideWidth(t) : Math.max(1, t.w), measureParts(ctx, t));
  const layout = { ranges, lines: ranges.map(([from, to]) => t.text.slice(from, to)) };
  layoutCache.set(t, layout);
  return layout;
}

/** Measures characters `from` to `to` of a text box, with each part in its own bold and italic. */
function measureParts(ctx: CanvasRenderingContext2D, t: Pick<TextItem, "text" | "fontSize"> & TextLook): (from: number, to: number) => number {
  const { text, fontSize, marks } = t;
  if (!marks) {
    ctx.font = textFont(fontSize, t);
    return (from, to) => ctx.measureText(text.slice(from, to)).width;
  }
  return (from, to) => faceRuns(t, from, to).reduce((sum, run) => {
    ctx.font = textFont(fontSize, { ...t, ...run[0] });
    return sum + ctx.measureText(text.slice(run[0].from, run[run.length - 1].to)).width;
  }, 0);
}

/** Parts of a line, with neighbours that only differ in color together: they are measured as one piece. */
function faceRuns(t: Pick<TextItem, "text"> & TextLook, from: number, to: number): TextPart[][] {
  const runs: TextPart[][] = [];
  for (const part of partsOf({ color: "", ...t } as TextItem, from, to)) {
    const last = runs[runs.length - 1];
    if (last && last[0].bold === part.bold && last[0].italic === part.italic) last.push(part);
    else runs.push([part]);
  }
  return runs;
}

/** A piece of a line in one style, `x` from the line's left end. */
export interface LinePiece extends TextPart {
  readonly text: string;
  readonly font: string;
  readonly x: number;
  readonly width: number;
}

export interface StyledLine { readonly pieces: readonly LinePiece[]; readonly width: number }

/** The lines of a text box with styled parts, as pieces to draw one by one. */
export function textPieces(ctx: CanvasRenderingContext2D, t: TextItem): StyledLine[] {
  const cached = pieceCache.get(t);
  if (cached) return cached;
  const lines = textRanges(ctx, t).map(([from, to]) => {
    const pieces: LinePiece[] = [];
    let width = 0;
    for (const run of faceRuns(t, from, to)) {
      const font = ctx.font = textFont(t.fontSize, { ...t, ...run[0] });
      const edge = (at: number) => width + ctx.measureText(t.text.slice(run[0].from, at)).width;
      const next = run.map((p) => ({ ...p, text: t.text.slice(p.from, p.to), font, x: edge(p.from), width: edge(p.to) - edge(p.from) }));
      pieces.push(...next);
      width = edge(run[run.length - 1].to);
    }
    return { pieces, width };
  });
  pieceCache.set(t, lines);
  return lines;
}

/** A highlight behind words: as tall as the browser makes it while she types, so it doesn't jump. */
export interface Highlight { x: number; y: number; w: number; h: number; color: string }
export function highlights(ctx: CanvasRenderingContext2D, t: TextItem, lines: readonly { pieces: readonly { x: number; width: number; back?: string }[]; width: number }[]): Highlight[] {
  ctx.font = textFont(t.fontSize, t);
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = ctx.measureText("x");
  const h = up + down;
  const lh = t.fontSize * TEXT_LINE;
  return lines.flatMap(({ pieces, width }, i) =>
    pieces.flatMap((p) => (p.back ? [{ x: lineLeft(t, width) + p.x, y: t.y + i * lh + (lh - h) / 2, w: p.width, h, color: p.back }] : [])));
}

/** The left end of a line this wide in a text box. */
export function lineLeft(t: TextItem, width: number): number {
  return t.x + (t.align === "center" ? (t.w - width) / 2 : t.align === "right" ? t.w - width : 0);
}

/** Word-wrap `text` to `maxW` using the context's current font. Long words break by character. */
export function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  return wrapRanges(text, maxW, (from, to) => ctx.measureText(text.slice(from, to)).width).map(([from, to]) => text.slice(from, to));
}

function wrapRanges(text: string, maxW: number, width: (from: number, to: number) => number): Range[] {
  const lines: Range[] = [];
  const push = (from: number, to: number) => lines.push([from, from + text.slice(from, to).trimEnd().length]);
  let start = 0;
  for (const para of text.split("\n")) {
    // The line so far is `from` to `at`.
    let from = start, at = start;
    for (const w of para.split(/(\s+)/)) {
      const end = at + w.length;
      if (width(from, end) <= maxW) {
        at = end;
        continue;
      }
      // The next word may itself be wider than a whole line.
      const wrapped = at > from;
      if (wrapped) push(from, at);
      from = wrapped ? end - w.trimStart().length : at;
      if (wrapped && width(from, end) <= maxW) {
        at = end;
        continue;
      }
      at = from;
      for (const ch of text.slice(from, end)) {
        if (at > from && width(from, at + ch.length) > maxW) {
          lines.push([from, at]);
          from = at;
        }
        at += ch.length;
      }
    }
    push(from, at);
    start += para.length + 1;
  }
  return lines;
}

export function noteFill(n: NoteItem): string {
  return noteColorValue(n.color);
}

// ----- renderer -----------------------------------------------------------

const COVER = "#f4c95d", COVER_EDGE = "#b98320";

type Part = [x: number, y: number, w: number, h: number];

export class Renderer {
  private mainCtx: CanvasRenderingContext2D;
  private overlayCtx: CanvasRenderingContext2D;
  private dpr = 1;
  private readonly viewport = new ViewportIndex();
  private dots?: { key: string; path: Path2D };
  private shadows = new Map<string, HTMLCanvasElement>();
  private badge?: { key: number; image: HTMLCanvasElement };
  private branches?: { scene: readonly Item[]; night: boolean; lines: ReturnType<typeof mapLinks> };
  private mainDirty = true;
  private overlayDirty = true;
  private raf = 0;
  /** Frame timing for the debug readout (ms of the last main render). */
  lastRenderMs = 0;
  private textGeometry = new WeakMap<TextItem, TextItem>();
  private tableGeometry = new WeakMap<TableItem, TableItem>();
  /** The table she is typing in, with the words so far: drawn in place of the saved one. */
  private draft: TableItem | null = null;
  /** The free part of the screen, while the draft shows its column letters and row numbers. */
  private names: { top: number; left: number } | null = null;
  private screenScenes = new WeakMap<readonly Item[], readonly Item[]>();
  private measureCtx = document.createElement("canvas").getContext("2d")!;
  /** Device pixels per board unit while drawing an export (null: the screen's zoom × dpr). */
  private exportScale: number | null = null;
  /** The graphics process restarted: small previews elsewhere must be drawn again too. */
  onPicturesLost = () => {};

  /** Study covers she has tapped away for now (see coverKey). */
  private openCovers = new Set<string>();
  readonly gifs: GifPlayer;
  /** GIFs at their next picture since the last paint. */
  private turned = new Set<string>();

  constructor(
    private readonly editor: Editor,
    private readonly main: HTMLCanvasElement,
    private readonly overlay: HTMLCanvasElement,
    private readonly assets: AssetStore,
  ) {
    this.pictures = assets;
    this.gifs = new GifPlayer((name) => assets.read(name), (name) => {
      this.turned.add(name);
      this.schedule();
    }, () => editor.emit("selection"));
    const again = () => {
      this.mainDirty = this.overlayDirty = true;
      this.schedule();
    };
    // The graphics process can restart at any time, as after a driver update. Every canvas is blank then,
    // also the small ones that brushes and shadows are drawn from.
    let telling = false;
    const lost = () => {
      forgetBrushPictures();
      forgetPosePictures();
      this.shadows.clear();
      this.badge = undefined;
      again();
      if (telling) return;
      telling = true;
      setTimeout(() => {
        telling = false;
        this.onPicturesLost();
      });
    };
    for (const c of [main, overlay]) c.addEventListener("contextrestored", lost);
    setBrushTips((name) => assets.bitmap(name), again, lost);
    assets.onLoaded(again);
    editor.refitTable = (next, before) => refitTable(this.measureCtx, next, before);
    this.mainCtx = main.getContext("2d", { alpha: false })!;
    this.overlayCtx = overlay.getContext("2d")!;
    editor.onChange((kinds) => {
      if (kinds.has("load")) this.openCovers.clear();
      if (kinds.has("items") || kinds.has("view") || kinds.has("editing") || kinds.has("board")) this.mainDirty = true;
      if (kinds.has("overlay") || kinds.has("selection") || kinds.has("view") || kinds.has("items") || kinds.has("tool"))
        this.overlayDirty = true;
      this.schedule();
    });
  }

  /** A font finished loading (or went missing): lay text out again and redraw. */
  fontsChanged(): void {
    resetTextLayout();
    this.textGeometry = new WeakMap();
    this.tableGeometry = new WeakMap();
    this.screenScenes = new WeakMap();
    this.mainDirty = this.overlayDirty = true;
    this.schedule();
  }

  resize(w: number, h: number): void {
    this.dpr = window.devicePixelRatio || 1;
    for (const c of [this.main, this.overlay]) {
      c.width = Math.round(w * this.dpr);
      c.height = Math.round(h * this.dpr);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
    }
    this.editor.viewportW = w;
    this.editor.viewportH = h;
    this.mainDirty = this.overlayDirty = true;
    this.renderNow();
  }

  schedule(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.renderNow();
    });
  }

  renderNow(): void {
    if (this.mainDirty) {
      const t0 = performance.now();
      this.renderMain();
      this.lastRenderMs = performance.now() - t0;
      this.mainDirty = false;
    } else if (this.turned.size) this.renderGifs();
    this.turned.clear();
    if (this.overlayDirty) {
      this.renderOverlay();
      this.overlayDirty = false;
    }
  }

  /** Paint only where a GIF moved on: a full board would be slow to draw again for every picture. */
  private renderGifs(): void {
    const e = this.editor, v = e.view, k = v.zoom * this.dpr;
    const all = paintOrder(this.screenItems(e.items));
    const touched = new Set<Item>();
    const parts: Part[] = [];
    let apart = PAINT_APART;
    for (const im of this.viewport.visible(all, visibleWorldRect(v, e.viewportW, e.viewportH))) {
      if (im.type !== "image" || im.still || !isGif(im.src)) continue;
      const b = inkedBBox(im);
      // Whole pixels, so the edges of the part don't show.
      const x = Math.floor((b.minX - v.x) * k) - 1, y = Math.floor((b.minY - v.y) * k) - 1;
      const x2 = Math.ceil((b.maxX - v.x) * k) + 1, y2 = Math.ceil((b.maxY - v.y) * k) + 1;
      // Link buttons stick out of their items a little.
      const near = inflate({ minX: v.x + x / k, minY: v.y + y / k, maxX: v.x + x2 / k, maxY: v.y + y2 / k }, (2 * LINK_BADGE_PX) / v.zoom);
      const around = this.viewport.visible(all, near);
      // Brushes and shadows are drawn from pictures on the graphics chip, slow to read back for every turn.
      if (around.some((it) => (it.type === "stroke" && it.brush) || (it.type === "shape" && it.shadow))) apart = false;
      if (!this.turned.has(im.src)) continue;
      parts.push([x, y, x2 - x, y2 - y]);
      for (const it of around) touched.add(it);
    }
    if (!touched.size) return;
    const ctx = apart ? this.gifSurface() : this.mainCtx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    for (const part of parts) ctx.rect(...part);
    ctx.clip();
    this.renderMain(ctx, (it) => touched.has(it));
    ctx.restore();
    if (!apart) return;
    for (const part of parts) this.gifParts.set(part.join(), part);
    const cut = [...this.gifParts.values()].map(([x, y, w, h]) => `M${x / this.dpr} ${y / this.dpr}h${w / this.dpr}v${h / this.dpr}h${-w / this.dpr}Z`).join("");
    if (ctx.canvas.style.clipPath !== `path("${cut}")`) ctx.canvas.style.clipPath = `path("${cut}")`;
    ctx.canvas.hidden = false;
  }

  /** Lies over the main canvas and shows only the parts in `gifParts`, until the whole board is painted again. */
  private gifCtx?: CanvasRenderingContext2D;
  /** Where GIFs moved on since then, in device pixels. */
  private readonly gifParts = new Map<string, Part>();

  /** A canvas like the main one, in ordinary memory. */
  private gifSurface(): CanvasRenderingContext2D {
    const { width, height, style } = this.main;
    if (!this.gifCtx) {
      const canvas = document.createElement("canvas");
      canvas.id = "gif-parts";
      canvas.setAttribute("aria-hidden", "true");
      canvas.hidden = true;
      this.main.after(canvas);
      this.gifCtx = canvas.getContext("2d", { alpha: false, willReadFrequently: true })!;
    }
    const canvas = this.gifCtx.canvas;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    canvas.style.width = style.width;
    canvas.style.height = style.height;
    return this.gifCtx;
  }

  /** False for exports and previews. */
  private onScreen(ctx: CanvasRenderingContext2D): boolean {
    return ctx === this.mainCtx || ctx === this.gifCtx;
  }

  /** Open a study cover, or close it again. */
  toggleCover(key: string): void {
    if (!this.openCovers.delete(key)) this.openCovers.add(key);
    this.mainDirty = true;
    this.schedule();
  }

  /** Open or close all covers of a picture. */
  setCovers(im: ImageItem, open: boolean): void {
    im.covers?.forEach((_, i) => {
      const key = coverKey(im.id, i);
      if (open) this.openCovers.add(key);
      else this.openCovers.delete(key);
    });
    this.mainDirty = true;
    this.schedule();
  }

  anyCovered(im: ImageItem): boolean {
    return !!im.covers?.some((_, i) => !this.openCovers.has(coverKey(im.id, i)));
  }

  private applyView(ctx: CanvasRenderingContext2D, v: View): void {
    const k = v.zoom * this.dpr;
    ctx.setTransform(k, 0, 0, k, -v.x * k, -v.y * k);
  }

  /** Device pixels per screen pixel. */
  get pixelRatio(): number {
    return this.dpr;
  }

  readonly pictures: AssetStore;
  /** Smudges being rubbed out right now, drawn in place of their stored pictures. */
  readonly wet = new Map<string, HTMLCanvasElement>();
  setWet(id: string, picture: HTMLCanvasElement | null): void {
    if (picture) this.wet.set(id, picture);
    else this.wet.delete(id);
    this.mainDirty = true;
    this.schedule();
  }

  /** The screen as a picture of its own with only some of the items, on the board's paper or on nothing. */
  boardPicture(show: (it: Item) => boolean, paper: boolean): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = this.main.width;
    canvas.height = this.main.height;
    this.renderMain(canvas.getContext("2d")!, show, paper);
    return canvas;
  }

  private renderMain(ctx = this.mainCtx, show?: (it: Item) => boolean, paper = true): void {
    drawOn(paperColor(this.editor.look));
    sharp = 0;
    const e = this.editor;
    const v = e.view;
    const w = e.viewportW;
    const h = e.viewportH;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (paper) {
      ctx.fillStyle = paperColor(e.look);
      ctx.fillRect(0, 0, w, h);
      if (e.look.pattern === "dots") this.drawGrid(ctx, v, w, h);
      else if (e.look.pattern === "grid") this.drawLines(ctx, v, w, h, true);
      else if (e.look.pattern === "lines") this.drawLines(ctx, v, w, h, false);
    }

    this.applyView(ctx, v);
    const visible = inflate(visibleWorldRect(v, w, h), 4 / v.zoom);
    const badges: Vec[] = [];
    const all = this.viewport.visible(paintOrder(this.screenItems(e.items)), visible);
    const onscreen = show ? all.filter(show) : all;
    const used = new Set(referencedAssets(onscreen));
    if (typeof e.brush === "object") for (const name of [e.brush.tip, e.brush.grain]) if (name) used.add(name);
    if (!show) {
      if (this.gifCtx) this.gifCtx.canvas.hidden = true;
      this.gifParts.clear();
      this.assets.trim(used);
      this.gifs.watch(new Set(onscreen.flatMap((it) => (it.type === "image" && !it.still && isGif(it.src) ? [it.src] : []))));
    }
    // A single paper wash keeps stacked highlighters and opaque pictures
    // equally quiet. Never alter the export renderer or the saved layer order.
    const focus = e.focusFrameId;
    const dim = (it: Item) => focus && it.id !== focus && e.focusProtection?.has(it.id);
    if (focus && paper) {
      for (const it of onscreen) if (dim(it)) this.drawItem(ctx, it);
      ctx.save();
      ctx.globalAlpha = .79;
      ctx.fillStyle = paperColor(e.look);
      ctx.fillRect(visible.minX, visible.minY, visible.maxX - visible.minX, visible.maxY - visible.minY);
      ctx.restore();
    }
    if (paper) this.drawBranches(ctx, e.interactionItems);
    for (const it of onscreen) {
      if (focus && dim(it)) continue;
      const fade = e.fade;
      if (fade && fade.id === it.id) {
        const marks = e.items.reduce((n, item) => n + Number(item.type === "stroke" && !fade.initial.has(item.id)), 0);
        ctx.save();
        ctx.globalAlpha *= fadeStrength(marks);
        this.drawItem(ctx, it);
        ctx.restore();
      } else this.drawItem(ctx, it.id === this.draft?.id ? this.draft : it, it.id === e.editingNoteId);
      const c = linkBadgeCenter(it, LINK_BADGE_INSET / v.zoom);
      if (c) badges.push(c);
    }
    // At overview scale three full-size markers can cover an entire row of
    // stickies. Scale the icons together while retaining the same touch area.
    const radius = Math.min(LINK_BADGE_PX, Math.max(5, 80 * v.zoom));
    if (badges.length) {
      // One picture for all of them: its shadow is slow to blur again for each frame.
      const key = radius * this.dpr;
      const half = Math.ceil(key * 1.6);
      if (this.badge?.key !== key) {
        const image = document.createElement("canvas");
        image.width = image.height = 2 * half;
        drawLinkBadge(image.getContext("2d")!, half, half, key);
        this.badge = { key, image };
      }
      const reach = half / (this.dpr * v.zoom);
      for (const c of badges) ctx.drawImage(this.badge.image, c.x - reach, c.y - reach, 2 * reach, 2 * reach);
    }
  }

  /** Grid squares (both directions) or ruled lines (across only), fixed to the board as it moves. */
  private drawLines(ctx: CanvasRenderingContext2D, v: View, w: number, h: number, both: boolean): void {
    let spacing = both ? 32 : 40;
    while (spacing * v.zoom < 14) spacing *= 2;
    while (spacing * v.zoom > 64) spacing /= 2;
    const step = spacing * v.zoom;
    const offX = -((v.x * v.zoom) % step);
    const offY = -((v.y * v.zoom) % step);
    ctx.strokeStyle = (both ? GRID_LINE : RULED_LINE)[+onNight()];
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = offY; y < h + step; y += step) {
      const yy = Math.round(y) + 0.5;
      ctx.moveTo(0, yy);
      ctx.lineTo(w, yy);
    }
    if (both) {
      for (let x = offX; x < w + step; x += step) {
        const xx = Math.round(x) + 0.5;
        ctx.moveTo(xx, 0);
        ctx.lineTo(xx, h);
      }
    }
    ctx.stroke();
  }

  private drawGrid(ctx: CanvasRenderingContext2D, v: View, w: number, h: number): void {
    let spacing = 32;
    while (spacing * v.zoom < 14) spacing *= 2;
    while (spacing * v.zoom > 64) spacing /= 2;
    const step = spacing * v.zoom;
    const offX = -((v.x * v.zoom) % step);
    const offY = -((v.y * v.zoom) % step);
    const r = Math.min(1.4, Math.max(0.8, step / 28));
    // A pan only slides the dots: build them once per zoom and window size.
    // (Filling with a repeated picture of one dot took 50 ms a frame in Android's WebView.)
    const key = `${step} ${r} ${w} ${h}`;
    if (this.dots?.key !== key) {
      const path = new Path2D();
      for (let x = -step; x < w + step; x += step) {
        for (let y = -step; y < h + step; y += step) {
          path.moveTo(x + r, y);
          path.arc(x, y, r, 0, Math.PI * 2);
        }
      }
      this.dots = { key, path };
    }
    ctx.save();
    ctx.fillStyle = GRID_DOT[+onNight()];
    ctx.translate(offX, offY);
    ctx.fill(this.dots.path);
    ctx.restore();
  }

  /** `last` is false for a line that is still being drawn. */
  drawItem(ctx: CanvasRenderingContext2D, it: Item, hideText = false, last = true): void {
    if (it.type === "table") it = this.measuredTable(it);
    if (!it.panelId && !it.cut) return this.drawUnmasked(ctx, it, hideText, last);
    const panel = it.panelId ? it[frameState] : undefined;
    if (it.panelId && (!panel || isHidden(panel))) return;
    ctx.save();
    try {
      if (it.cut) for (const path of cutPaths(it)) ctx.clip(path, "evenodd");
      if (panel && !it.bleed) clipPanel(ctx, panel);
      this.drawUnmasked(ctx, it, hideText, last);
    } finally { ctx.restore(); }
  }

  private drawUnmasked(ctx: CanvasRenderingContext2D, it: Item, hideText: boolean, last = true) {
    const rot = itemRotation(it);
    if (rot && it.type !== "stroke") {
      // Turned boxes: draw them upright in a turned frame around their middle.
      const { cx, cy } = localBox(it as NoteItem | ImageItem | TextItem | LinkItem | ShapeItem);
      const { rot: _r, ...upright } = it as NoteItem | ImageItem | TextItem | LinkItem | ShapeItem;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.translate(-cx, -cy);
      this.drawUnmasked(ctx, upright as Item, hideText);
      ctx.restore();
      return;
    }
    switch (it.type) {
      case "stroke":
        paintStroke(ctx, it, last);
        break;
      case "shape":
        drawShape(ctx, it);
        break;
      case "note":
        this.drawNote(ctx, it, hideText);
        break;
      case "table":
        drawTable(ctx, it, hideText ? this.editor.tableCell : null);
        break;
      case "pose":
        drawPose(ctx,it);
        break;
      case "image":
        this.drawImage(ctx, it);
        break;
      case "link":
        this.drawLink(ctx, it);
        break;
      case "text":
        if (!hideText) drawText(ctx, it);
        break;
    }
  }

  private readonly tones = new Map<string, string | undefined>();
  /** A picture's color overall, or undefined when it is mostly see-through or not loaded. */
  toneOf(im: ImageItem): string | undefined {
    if (this.tones.has(im.src)) return this.tones.get(im.src);
    const bmp = this.assets.bitmap(im.src);
    if (!bmp) return undefined;
    const side = 8;
    const c = document.createElement("canvas");
    c.width = c.height = side;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, side, side);
    const { data } = ctx.getImageData(0, 0, side, side);
    const sum = [0, 0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      for (let k = 0; k < 3; k++) sum[k] += data[i + k] * data[i + 3];
      sum[3] += data[i + 3];
    }
    const tone = sum[3] / (side * side) < 128 ? undefined : rgbToHex({ r: sum[0] / sum[3], g: sum[1] / sum[3], b: sum[2] / sum[3] });
    this.tones.set(im.src, tone);
    return tone;
  }

  private drawImage(ctx: CanvasRenderingContext2D, im: ImageItem): void {
    const side = Math.max(im.w / (im.crop?.w ?? 1), im.h / (im.crop?.h ?? 1));
    const bmp = this.wet.get(im.id) ?? (this.onScreen(ctx) && !im.still ? this.gifs.picture(im.src) : null) ?? this.assets.bitmap(im.src, this.onScreen(ctx) ? side * this.editor.view.zoom * this.dpr : 0);
    if (bmp) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      const solid = ctx.globalAlpha;
      if (im.opacity !== undefined) ctx.globalAlpha *= im.opacity;
      if (im.flipX || im.flipY) {
        // Mirror around the picture's middle (inside its turn, which drawItem already applied).
        const cx = im.x + im.w / 2;
        const cy = im.y + im.h / 2;
        ctx.translate(cx, cy);
        ctx.scale(im.flipX ? -1 : 1, im.flipY ? -1 : 1);
        ctx.translate(-cx, -cy);
      }
      if (im.crop) {
        const crop = im.crop;
        ctx.clip(cropPath(crop, im.x, im.y, im.w, im.h), "evenodd");
        ctx.drawImage(bmp, crop.x * bmp.width, crop.y * bmp.height, crop.w * bmp.width, crop.h * bmp.height, im.x, im.y, im.w, im.h);
      } else ctx.drawImage(bmp, im.x, im.y, im.w, im.h);
      if (im.covers) {
        // A see-through picture still hides what is under its covers.
        ctx.globalAlpha = solid;
        this.drawCovers(ctx, im);
      }
      ctx.restore();
      return;
    }
    // Placeholder while the picture loads (or if its file is gone).
    const missing = this.assets.isMissing(im.src);
    ctx.save();
    ctx.fillStyle = missing ? "rgba(217, 67, 90, 0.06)" : "rgba(120, 104, 84, 0.08)";
    ctx.fillRect(im.x, im.y, im.w, im.h);
    ctx.lineWidth = Math.min(im.w, im.h) * 0.01 + this.dpr / Math.max(this.pixelScale(), 0.01);
    ctx.strokeStyle = missing ? "rgba(217, 67, 90, 0.5)" : "rgba(120, 104, 84, 0.3)";
    ctx.strokeRect(im.x, im.y, im.w, im.h);
    if (missing) {
      const fs = Math.max(4, Math.min(im.h * 0.12, im.w / 10));
      ctx.fillStyle = onNight() ? "#f2a3ae" : "rgba(160, 50, 70, 0.8)";
      ctx.font = `${fs}px ${TEXT_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Picture not found", im.x + im.w / 2, im.y + im.h / 2, im.w * 0.9);
    }
    ctx.restore();
  }

  private drawCovers(ctx: CanvasRenderingContext2D, im: ImageItem): void {
    const crop = im.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const w = im.w / crop.w, h = im.h / crop.h;
    ctx.lineWidth = Math.max(Math.min(im.w, im.h) * 0.004, 1.5 / Math.max(this.pixelScale(), 0.01));
    ctx.strokeStyle = COVER_EDGE;
    ctx.fillStyle = COVER;
    im.covers!.forEach((c, i) => {
      const box = [im.x + (c.x - crop.x) * w, im.y + (c.y - crop.y) * h, c.w * w, c.h * h] as const;
      const open = this.openCovers.has(coverKey(im.id, i));
      if (!open) ctx.fillRect(...box);
      // An open one keeps an outline on the board, to tap it again. Exports leave it out.
      else if (!this.onScreen(ctx)) return;
      ctx.setLineDash(open ? [ctx.lineWidth * 3, ctx.lineWidth * 3] : []);
      ctx.strokeRect(...box);
    });
  }

  /**
   * A link card: the preview picture on top (cropped to fill), then the title in up
   * to two lines and the site's name. Everything scales with the card's width.
   */
  private drawLink(ctx: CanvasRenderingContext2D, c: LinkItem): void {
    const k = this.pixelScale();
    const s = c.w / CARD_W;
    const r = Math.min(12 * s, c.w / 4, c.h / 4);
    this.fillPaper(ctx, c, r, s, "#ffffff");
    ctx.save();
    roundRect(ctx, c.x, c.y, c.w, c.h, r);
    ctx.clip();
    const textH = Math.min(c.h, CARD_TEXT_H * s);
    const ph = c.preview ? c.h - textH : 0;
    const kind = linkKind(c.url);
    if (ph > 0) {
      const bmp = c.preview ? this.assets.bitmap(c.preview) : null;
      if (bmp) {
        // Fill the strip, cropping the picture's edges rather than squashing it.
        const scale = Math.max(c.w / bmp.width, ph / bmp.height);
        const sw = c.w / scale;
        const sh = ph / scale;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, c.x, c.y, c.w, ph);
      } else {
        ctx.fillStyle = "#ece6dc";
        ctx.fillRect(c.x, c.y, c.w, ph);
      }
      if (kind === "video" || kind === "music") {
        // A play button says "this opens a video or a song" (it plays in the browser, not here).
        const rr = Math.min(28 * s, ph / 3);
        const cx = c.x + c.w / 2;
        const cy = c.y + ph / 2;
        ctx.fillStyle = "rgba(20, 16, 12, 0.62)";
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(cx - rr * 0.32, cy - rr * 0.45);
        ctx.lineTo(cx + rr * 0.5, cy);
        ctx.lineTo(cx - rr * 0.32, cy + rr * 0.45);
        ctx.closePath();
        ctx.fill();
      }
    }
    const pad = 14 * s;
    const top = c.y + ph;
    // A thin colored edge on the left tells the kinds apart at a glance.
    ctx.fillStyle = LINK_KIND_COLOR[kind];
    ctx.fillRect(c.x, top, 4 * s, c.h - ph);
    const titleSize = 15 * s;
    ctx.fillStyle = "#26262e";
    ctx.font = `600 ${titleSize}px ${TEXT_FONT}`;
    ctx.textBaseline = "top";
    const lines = clampLines(ctx, c.title, c.w - pad * 2, 2);
    let y = top + pad * 0.85;
    for (const line of lines) {
      if (y + titleSize > c.y + c.h) break;
      ctx.fillText(line, c.x + pad, y);
      y += titleSize * 1.25;
    }
    const metaSize = 12 * s;
    const metaY = c.y + c.h - pad * 0.8 - metaSize;
    if (metaY > top + pad * 0.5) {
      ctx.font = `${metaSize}px ${TEXT_FONT}`;
      ctx.fillStyle = "#8a7f74";
      const meta = c.by ? `${siteName(c.url)} · ${c.by}` : siteName(c.url);
      ctx.fillText(clampLines(ctx, meta, c.w - pad * 2, 1)[0] ?? "", c.x + pad, metaY);
    }
    ctx.restore();
    ctx.save();
    ctx.lineWidth = Math.max(0.5 * s, 1 / Math.max(k, 0.01));
    ctx.strokeStyle = "rgba(60, 45, 30, 0.14)";
    roundRect(ctx, c.x, c.y, c.w, c.h, r);
    ctx.stroke();
    ctx.restore();
  }

  /** Expand only list notes, keeping the top edge fixed even when turned. */
  fitList(n: NoteItem): NoteItem {
    const { marked, height } = noteLayout(this.measureCtx, n);
    if ((!marked && !n.photo) || n.h >= height) return n;
    const half = (height - n.h) / 2;
    const a = n.rot ?? 0;
    return { ...n, h: height, x: n.x - Math.sin(a) * half, y: n.y + (Math.cos(a) - 1) * half };
  }

  checklistLineAt(n: NoteItem, p: Vec): number | undefined {
    return checklistLineAt(n, noteLayout(this.measureCtx, n), p);
  }

  /** Width and height a text layer needs: its longest line (up to `maxW`) and its wrapped lines. */
  measureText(text: string, fontSize: number, maxW: number, look: TextLook = {}): { w: number; h: number } {
    const w = this.measureWidth(text, fontSize, maxW, look);
    const lines = wrapRanges(text, w, measureParts(this.measureCtx, { ...look, text, fontSize }));
    return { w, h: Math.max(1, lines.length) * fontSize * TEXT_LINE };
  }

  /** Only the width: finding the line breaks is slow in long texts, and typing asks for this on every key. */
  measureWidth(text: string, fontSize: number, maxW: number, look: TextLook = {}): number {
    const width = measureParts(this.measureCtx, { ...look, text, fontSize });
    let widest = 0, start = 0;
    for (const para of text.split("\n")) {
      widest = Math.max(widest, width(start, start + para.length));
      start += para.length + 1;
    }
    return Math.max(fontSize, Math.min(maxW, Math.ceil(widest + fontSize * 0.1)));
  }

  /** Where the numbers in `text` stand in a line of size 100: their top and bottom from the top of the box. */
  digitBox(text: string, look: TextLook): { top: number; bottom: number } {
    const ctx = this.measureCtx, over = (100 * TEXT_LINE - 100) / 2;
    const digits = text.replace(/\D/g, "") || "0";
    const hand = handText(ctx, { text: digits, w: 1e6, fontSize: 100, ...look } as TextItem);
    ctx.font = textFont(100, look);
    const was = ctx.textBaseline;
    ctx.textBaseline = hand ? "alphabetic" : "top";
    const m = ctx.measureText(digits), line = over + (hand ? (ASCENT / EM) * 100 : 0);
    ctx.textBaseline = was;
    return { top: line - m.actualBoundingBoxAscent, bottom: line + m.actualBoundingBoxDescent };
  }

  /** A loaded font can change line breaks without an edit. Keep plain text's
   * rotated top edge in place. Balloon text grows around its centre. */
  measuredText(t: TextItem): TextItem {
    const cached = this.textGeometry.get(t);
    if (cached) return cached;
    let result = this.fitText(t);
    if (result !== t) {
      const extra = (result.h - t.h) / 2;
      const shift = t.letter ? { x: 0, y: 0 } : rotatePoint(0, extra, 0, 0, itemRotation(t));
      result = { ...result, x: t.x + shift.x, y: t.y + shift.y - extra };
    }
    this.textGeometry.set(t, result);
    return result;
  }

  screenItem(item: Item): Item {
    if (item.type === "table") return this.measuredTable(item);
    return item.type === "text" && (item.tex || isFontFile(item.font)) ? this.measuredText(item) : item;
  }

  /** Another device's fonts can need taller rows than the saved ones. */
  measuredTable(t: TableItem): TableItem {
    let result = this.tableGeometry.get(t);
    if (!result) this.tableGeometry.set(t, (result = fitTable(this.measureCtx, t)));
    return result;
  }

  /** Show a table with the words being typed, or the saved one again. */
  setDraft(t: TableItem | null): void {
    if (!t) this.setCellNames(null);
    if (t === this.draft) return;
    this.draft = t;
    this.mainDirty = true;
    this.schedule();
  }

  /** Show A, B, C and 1, 2, 3 around the draft for a formula, right and below of `free` at least. */
  setCellNames(free: { top: number; left: number } | null): void {
    if (!free && !this.names) return;
    this.names = free;
    this.overlayDirty = true;
    this.schedule();
  }

  /** Picking, culling and handles share a display-only projection. Keep
   * the original array until an imported font actually changes a box. */
  screenItems(items: readonly Item[]): readonly Item[] {
    const cached = this.screenScenes.get(items);
    if (cached) return cached;
    let adjusted: Item[] | undefined;
    for (let i = 0; i < items.length; i++) {
      const item = this.screenItem(items[i]);
      if (item === items[i]) continue;
      adjusted ??= items.slice();
      adjusted[i] = item;
    }
    this.screenScenes.set(items, adjusted ?? items);
    return adjusted ?? items;
  }

  /** The same text layer with its height fitted to its wrapped text (the same object when it already fits). */
  fitText(t: TextItem): TextItem {
    const equation = equationOf(t);
    if (equation === "wait") return t;
    if (equation) {
      const w = (equation.w / 1000) * t.fontSize, h = (equation.h / 1000) * t.fontSize;
      return Math.abs(w - t.w) < 0.01 && Math.abs(h - t.h) < 0.01 ? t : { ...t, w, h };
    }
    const lines = textLines(this.measureCtx, t);
    const lineHeight = Math.max(1, lines.length) * t.fontSize * TEXT_LINE;
    const h = lettered(t) ? letterHeight(t,lineHeight) : lineHeight;
    return Math.abs(h - t.h) < 0.01 ? t : { ...t, h };
  }

  /** Device pixels per board unit on the canvas being drawn. */
  private pixelScale(): number {
    return this.exportScale ?? this.editor.view.zoom * this.dpr;
  }

  /** The color of the board's pixel at a screen point (the eyedropper on pictures), or null. */
  pixelAt(sx: number, sy: number): string | null {
    try {
      const px = Math.round(sx * this.dpr), py = Math.round(sy * this.dpr);
      const inGif = [...this.gifParts.values()].some(([x, y, w, h]) => px >= x && px < x + w && py >= y && py < y + h);
      const d = (inGif ? this.gifCtx! : this.mainCtx).getImageData(px, py, 1, 1).data;
      if (d[3] === 0) return null;
      const h = (v: number) => v.toString(16).padStart(2, "0");
      return `#${h(d[0])}${h(d[1])}${h(d[2])}`;
    } catch {
      return null;
    }
  }

  /**
   * Draw items onto any canvas whose transform is already set, at `pixelScale`
   * device pixels per board unit (exports and previews). `paper` is what they are drawn on, when it isn't this board's.
   */
  drawItemsAt(ctx: CanvasRenderingContext2D, items: readonly Item[], pixelScale: number, translationSource?: readonly Item[], paper = paperColor(this.editor.look)): void {
    drawOn(paper);
    this.exportScale = pixelScale;
    try {
      this.drawBranches(ctx, items);
      const before = translationSource && new Map(items.map((it, i) => [it, translationSource[i]]));
      for (const it of paintOrder(items)) {
        if (isHidden(it)) continue;
        const original = before?.get(it);
        // Make Room preserves stroke and clip shapes in paint order. Reuse the
        // cached original outline while the preview translates them together.
        if (it.type === "stroke" && it !== original && original?.type === "stroke" &&
            original.id === it.id && it.points.length === original.points.length && it.points.length >= 2) {
          ctx.save();
          ctx.translate(it.points[0] - original.points[0], it.points[1] - original.points[1]);
          this.drawItem(ctx, original);
          ctx.restore();
        } else this.drawItem(ctx, it);
      }
    } finally {
      this.exportScale = null;
    }
  }

  /**
   * drawItemsAt in short steps, with `pause` between them, so a small picture of a crowded board never
   * holds up the app. Use a canvas made for reading, so each step's time is real.
   * False when `pause` says to stop.
   */
  async drawItemsInSteps(ctx: CanvasRenderingContext2D, items: readonly Item[], pixelScale: number, pause: () => Promise<boolean>, paper: string): Promise<boolean> {
    const step = (draw: () => void) => {
      drawOn(paper);
      this.exportScale = pixelScale;
      try {
        draw();
      } finally {
        this.exportScale = null;
      }
    };
    step(() => this.drawBranches(ctx, items));
    let order: Item[] = [];
    step(() => (order = paintOrder(items).filter((it) => !isHidden(it))));
    let many = 4;
    for (let at = 0; at < order.length; ) {
      if (!(await pause())) return false;
      const start = performance.now();
      const part = order.slice(at, at + many);
      step(() => part.forEach((it) => this.drawItem(ctx, it)));
      // Drawing is only noted down until something reads the canvas.
      ctx.getImageData(0, 0, 1, 1);
      at += part.length;
      const took = performance.now() - start;
      if (took > STEP_MS) many = Math.max(1, Math.floor((many * STEP_MS) / took));
      else if (took < STEP_MS / 2) many *= 2;
    }
    return pause();
  }

  private drawBranches(ctx: CanvasRenderingContext2D, items: readonly Item[]): void {
    ctx.save();
    const night = onNight();
    if (this.branches?.scene !== items || this.branches.night !== night) this.branches = { scene: items, night, lines: mapLinks(items, night) };
    for (const { d, color, width } of this.branches.lines) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke(new Path2D(d));
    }
    ctx.restore();
  }

  /** A note or link card's paper with its soft shadow, `s` times the size of a note's. */
  private fillPaper(ctx: CanvasRenderingContext2D, box: Pick<NoteItem, "x" | "y" | "w" | "h">, r: number, s: number, fill: string): void {
    const { x, y, w, h } = box;
    ctx.save();
    if (this.exportScale === null) {
      // Blurring each shadow again in every frame made panning stutter on phones, so
      // the screen reuses a small picture of it. Saved pictures keep the real shadow.
      const image = this.paperShadow(w / s, h / s, r / s);
      const pad = SHADOW_PAD * s;
      // Straight down on the screen, also under a rotated item.
      const m = ctx.getTransform();
      const down = (3 * s * this.pixelScale()) / (m.a * m.a + m.b * m.b);
      ctx.drawImage(image, x - pad + m.b * down, y - pad + m.a * down, w + 2 * pad, h + 2 * pad);
    } else {
      const k = this.pixelScale();
      ctx.shadowColor = PAPER_SHADOW;
      ctx.shadowBlur = 10 * k * s;
      ctx.shadowOffsetY = 3 * k * s;
    }
    ctx.fillStyle = fill;
    roundRect(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.restore();
  }

  /** Only the shadow of a rounded rectangle. It is soft, so half size is enough. */
  private paperShadow(w: number, h: number, r: number): HTMLCanvasElement {
    const q = Math.min(0.5, 1024 / Math.max(w, h));
    const key = `${Math.round(w * q)} ${Math.round(h * q)} ${Math.round(r)}`;
    let image = this.shadows.get(key);
    if (image) this.shadows.delete(key); // Added again below, so the oldest is first.
    else {
      image = document.createElement("canvas");
      image.width = Math.ceil((w + 2 * SHADOW_PAD) * q);
      image.height = Math.ceil((h + 2 * SHADOW_PAD) * q);
      const c = image.getContext("2d")!;
      const kx = image.width / (w + 2 * SHADOW_PAD);
      const ky = image.height / (h + 2 * SHADOW_PAD);
      // The shape itself stays outside the picture; only its shadow lands inside.
      const away = image.width * 2;
      c.shadowColor = PAPER_SHADOW;
      c.shadowBlur = 10 * q;
      c.shadowOffsetX = away;
      c.setTransform(kx, 0, 0, ky, -away, 0);
      roundRect(c, SHADOW_PAD, SHADOW_PAD, w, h, r);
      c.fill();
      if (this.shadows.size >= 60) this.shadows.delete(this.shadows.keys().next().value!);
    }
    this.shadows.set(key, image);
    return image;
  }

  private drawNote(ctx: CanvasRenderingContext2D, n: NoteItem, hideText: boolean): void {
    this.fillPaper(ctx, n, 6, 1, noteFill(n));
    // a slightly darker strip, like the glued edge of a paper note
    ctx.save();
    roundRect(ctx, n.x, n.y, n.w, n.h, 6);
    ctx.clip();
    ctx.fillStyle = n.topic ? branchInk(n.color) : "rgba(0,0,0,0.045)";
    ctx.fillRect(n.x, n.y, n.w, Math.min(n.topic ? 5 : 10, n.h * 0.12));
    if (n.photo) {
      const pad = notePadding(n), h = photoHeight(n,pad), w = n.w - 2*pad;
      const bmp = this.assets.bitmap(n.photo, this.onScreen(ctx) ? n.w * this.editor.view.zoom * this.dpr : 0);
      if (bmp && w > 0 && h > 0) {
        const k = Math.min(w / bmp.width, h / bmp.height);
        ctx.drawImage(bmp, n.x + (n.w - k*bmp.width)/2, n.y + pad + (h-k*bmp.height)/2, k*bmp.width, k*bmp.height);
      } else if (w > 0) {
        ctx.fillStyle = "#392c4117";
        ctx.fillRect(n.x+pad,n.y+pad,w,h);
        if (this.assets.isMissing(n.photo)) {
          ctx.fillStyle = "#8a3441";
          ctx.font = n.fontSize+"px sans-serif";
          ctx.fillText("Picture not found", n.x+pad, n.y+pad+h/2,w);
        }
      }
    }
    if (!hideText && n.text) {
      ctx.fillStyle = "#3a342e";
      ctx.font = `${n.fontSize}px ${NOTE_FONT}`;
      ctx.textBaseline = "top";
      const { rows, progress, left, box } = noteLayout(ctx, n);
      for (const row of rows) {
        if (row.y > n.y + n.h) break;
        const mid = row.y + .55 * n.fontSize;
        if (row.mark === "•") {
          ctx.beginPath();
          ctx.arc(left + box / 2, mid, box * .18, 0, Math.PI * 2);
          ctx.fill();
        } else if (row.mark) {
          ctx.save();
          ctx.strokeStyle = "#514379";
          ctx.lineWidth = box * .1;
          roundRect(ctx, left, mid - box / 2, box, box, box * .19);
          if (row.done) {
            ctx.fillStyle = "#514379";
            ctx.fill();
            ctx.strokeStyle = "#fff";
            ctx.lineCap = ctx.lineJoin = "round";
            ctx.lineWidth = box * .13;
            ctx.beginPath();
            ctx.moveTo(left + box * .22, mid);
            ctx.lineTo(left + box * .43, mid + box * .2);
            ctx.lineTo(left + box * .79, mid - box * .21);
          }
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillText(row.text, row.x, row.y);
        if (row.done) ctx.fillRect(row.x, mid, ctx.measureText(row.text).width, box * .07);
      }
      if (progress) {
        ctx.font = `bold ${progress.size}px sans-serif`;
        ctx.fillStyle = "#514379";
        ctx.fillText(progress.text, progress.x, progress.y);
      }
    }
    const count = n[branchState];
    if (count && count > 0) {
      const r = n.fontSize * 0.55;
      ctx.fillStyle = "#423562";
      roundRect(ctx, n.x + n.w - 4 * r, n.y + n.h - 2 * r, 4 * r, 2 * r, r);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "bold " + 1.25 * r + "px sans-serif";
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText("+" + count, n.x + n.w - 2 * r, n.y + n.h - r, 3.5 * r);
    }
    ctx.restore();
  }

  private renderOverlay(): void {
    const ctx = this.overlayCtx;
    const e = this.editor;
    drawOn(paperColor(e.look));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    const live = e.live;
    if (live.picture?.view === e.view) ctx.drawImage(live.picture.image, 0, 0);
    this.applyView(ctx, e.view);
    if (live.shape) this.drawItem(ctx, live.shape);
    for (const ink of [live.stroke, live.twin]) {
      if (ink) this.drawItem(ctx, ink, false, false);
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (live.lasso && live.lasso.length >= 4) {
      ctx.beginPath();
      for (let i = 0; i < live.lasso.length; i += 2) {
        const s = worldToScreen(e.view, live.lasso[i], live.lasso[i + 1]);
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      }
      ctx.closePath();
      ctx.fillStyle = "rgba(116, 102, 232, 0.08)";
      ctx.fill();
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = ACCENT;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (live.guides && live.guides.length) {
      ctx.strokeStyle = GUIDE;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const g of live.guides) {
        const a = g.axis === "x" ? worldToScreen(e.view, g.at, g.from) : worldToScreen(e.view, g.from, g.at);
        const b = g.axis === "x" ? worldToScreen(e.view, g.at, g.to) : worldToScreen(e.view, g.to, g.at);
        if (g.gap) {
          // Short end caps distinguish equal distances from edge alignment.
          const dx = g.axis === "x" ? 4 : 0, dy = dx ? 0 : 4;
          ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y);
          for (const p of [a,b]) {
            ctx.moveTo(p.x-dx,p.y-dy);
            ctx.lineTo(p.x+dx,p.y+dy);
          }
          continue;
        }
        // Guides run a little past both things, like a ruler laid across them.
        if (g.axis === "x") {
          const x = Math.round(a.x) + 0.5;
          ctx.moveTo(x, a.y - 12);
          ctx.lineTo(x, b.y + 12);
        } else {
          const y = Math.round(a.y) + 0.5;
          ctx.moveTo(a.x - 12, y);
          ctx.lineTo(b.x + 12, y);
        }
      }
      ctx.stroke();
    }
    if (live.tip && !e.presenting) {
      const { x, y, width, color } = live.tip;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, width / 2, 0, 2 * Math.PI);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.25;
      ctx.fill();
      ctx.restore();
    }
    if (live.eraser && !e.presenting) {
      const s = worldToScreen(e.view, live.eraser.at.x, live.eraser.at.y);
      ctx.beginPath();
      ctx.arc(s.x, s.y, live.eraser.radius * e.view.zoom, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fill();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = "rgba(60, 50, 40, 0.55)";
      ctx.stroke();
    }
    if (live.pull) {
      // Steady lines: a dotted line from the ink's end to a small ring at the pointer.
      const a = worldToScreen(e.view, live.pull.from.x, live.pull.from.y);
      const b = worldToScreen(e.view, live.pull.to.x, live.pull.to.y);
      ctx.save();
      ctx.lineCap = "round";
      for (const [width, color] of [
        [3, "rgba(255,255,255,0.7)"],
        [1.25, "rgba(60, 50, 40, 0.6)"],
      ] as const) {
        ctx.beginPath();
        ctx.setLineDash([2, 4]);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(b.x, b.y, 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (live.highlight && live.highlight.length) {
      const ids = new Set(live.highlight);
      const b = itemsBBox(e.items.filter((i) => ids.has(i.id)));
      if (!isEmptyBBox(b)) {
        const a = worldToScreen(e.view, b.minX, b.minY);
        const c = worldToScreen(e.view, b.maxX, b.maxY);
        ctx.fillStyle = "rgba(116, 102, 232, 0.07)";
        ctx.fillRect(a.x - 6, a.y - 6, c.x - a.x + 12, c.y - a.y + 12);
        ctx.lineWidth = 2;
        ctx.strokeStyle = "rgba(116, 102, 232, 0.75)";
        ctx.strokeRect(a.x - 6, a.y - 6, c.x - a.x + 12, c.y - a.y + 12);
      }
    }
    if (e.found && e.found.groups.length) {
      // Find: a soft highlighter mark behind every match, a stronger outline on the current one.
      const byId = new Map(e.items.map((i) => [i.id, i]));
      e.found.groups.forEach((ids, n) => {
        const b = e.found!.boxes?.[n] ?? itemsBBox(ids.map((id) => byId.get(id)).filter((i): i is Item => !!i));
        if (isEmptyBBox(b)) return;
        const a = worldToScreen(e.view, b.minX, b.minY);
        const c = worldToScreen(e.view, b.maxX, b.maxY);
        const current = n === e.found!.current;
        ctx.fillStyle = current ? "rgba(255, 196, 0, 0.06)" : "rgba(255, 196, 0, 0.14)";
        roundRect(ctx, a.x - 5, a.y - 5, c.x - a.x + 10, c.y - a.y + 10, 8);
        ctx.fill();
        ctx.lineWidth = current ? 2.5 : 1.5;
        ctx.strokeStyle = current ? "rgba(232, 150, 0, 0.95)" : "rgba(232, 160, 0, 0.55)";
        ctx.stroke();
      });
    }
    // While she types in a text layer, its edit box is the outline; the selection
    // box (sized to the text before she started typing) would only get in the way.
    const typing = e.editingNoteId !== null && e.selection.size === 1 && e.selection.has(e.editingNoteId);
    const typedIn = e.activeCell();
    if (this.names && this.draft && typedIn) this.drawCellNames(ctx, this.draft, typedIn, this.names);
    const sb = typing ? null : this.selectionScreenBox();
    const wire = live.shape ?? (sb && e.selection.size === 1 ? e.selectedItems()[0] : undefined);
    if (isLine(wire) && (!live.shape || wire.connector)) {
      const { from, to, center, turn } = lineHandles(wire, e.view);
      if (turn && !live.shape && !e.readOnly) drawRotateHandle(ctx, turn, center);
      const rings = [
        { at: from, attached: !!wire.connector?.from },
        { at: to, attached: !!wire.connector?.to },
      ];
      for (const { at, attached } of rings) {
        ctx.beginPath();
        ctx.arc(at.x, at.y, 6.5, 0, 2 * Math.PI);
        ctx.fillStyle = "#fff";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = ACCENT;
        ctx.stroke();
        if (attached) {
          ctx.beginPath();
          ctx.arc(at.x, at.y, 3.6, 0, 2 * Math.PI);
          ctx.fillStyle = ACCENT;
          ctx.fill();
        }
      }
    } else if (sb) {
      const table = e.selectedTable(), cell = e.activeCell();
      if (table && cell && !e.readOnly) this.drawActiveCell(ctx, this.measuredTable(table), cell);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = ACCENT;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(sb.minX, sb.minY, sb.maxX - sb.minX, sb.maxY - sb.minY);
      ctx.setLineDash([]);
      for (const hnd of selectionHandles(sb)) {
        ctx.beginPath();
        ctx.arc(hnd.x, hnd.y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
        ctx.lineWidth = 1.75;
        ctx.strokeStyle = ACCENT;
        ctx.stroke();
      }
      if (!e.readOnly && !e.selectedItems().some(isBoardFrame)) drawRotateHandle(ctx, rotateHandle(sb), { x: (sb.minX + sb.maxX) / 2, y: sb.maxY });
    }
    if (live.angle) {
      // The angle while turning, in a small pill next to the pointer.
      const text = `${live.angle.deg}°`;
      ctx.font = `600 12px ${TEXT_FONT}`;
      const tw = ctx.measureText(text).width;
      const x = live.angle.sx + 18;
      const y = live.angle.sy + 18;
      ctx.fillStyle = "rgba(38, 38, 46, 0.86)";
      roundRect(ctx, x, y, tw + 14, 22, 11);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textBaseline = "middle";
      ctx.fillText(text, x + 7, y + 11.5);
    }
  }

  /** Column letters above a table and row numbers beside it. They stay on screen when its edges don't. */
  private drawCellNames(ctx: CanvasRenderingContext2D, t: TableItem, cell: CellAt, free: { top: number; left: number }): void {
    const { zoom } = this.editor.view;
    const mid = worldToScreen(this.editor.view, t.x + t.w / 2, t.y + t.h / 2);
    const left = (-t.w / 2) * zoom, top = (-t.h / 2) * zoom;
    const high = 15, wide = t.rows.length > 99 ? 26 : 20;
    // On a turned table they keep to its sides.
    const x0 = t.rot ? left - wide : Math.min(Math.max(left - wide, free.left - mid.x), -left - wide);
    const y0 = t.rot ? top - high : Math.min(Math.max(top - high, free.top - mid.y), -top - high);
    ctx.save();
    ctx.translate(mid.x, mid.y);
    ctx.rotate(t.rot ?? 0);
    ctx.font = `600 11px ${TEXT_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const name = (text: string, x: number, y: number, w: number, h: number, on: boolean) => {
      ctx.fillStyle = on ? ACCENT : "#ece9fb";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, h);
      if (w < 9 || h < 11) return;
      ctx.fillStyle = on ? "#fff" : "#4a4266";
      ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
    };
    let at = top;
    t.rows.forEach((h, row) => {
      if (at + h * zoom > y0) name(String(row + 1), x0, at, wide, h * zoom, row === cell.row);
      at += h * zoom;
    });
    at = left;
    t.cols.forEach((w, col) => {
      if (at + w * zoom > x0) name(columnName(col), at, y0, w * zoom, high, col === cell.col);
      at += w * zoom;
    });
    ctx.restore();
  }

  /** A soft frame on the cell that the table's buttons act on. */
  private drawActiveCell(ctx: CanvasRenderingContext2D, t: TableItem, cell: CellAt): void {
    const b = cellBox(t, cell);
    const { view } = this.editor;
    const mid = worldToScreen(view, t.x + t.w / 2, t.y + t.h / 2);
    ctx.save();
    ctx.translate(mid.x, mid.y);
    ctx.rotate(t.rot ?? 0);
    const x = (b.x - t.x - t.w / 2) * view.zoom, y = (b.y - t.y - t.h / 2) * view.zoom;
    ctx.fillStyle = "rgba(116, 102, 232, 0.08)";
    ctx.fillRect(x, y, b.w * view.zoom, b.h * view.zoom);
    ctx.lineWidth = 2;
    ctx.strokeStyle = ACCENT;
    ctx.strokeRect(x, y, b.w * view.zoom, b.h * view.zoom);
    ctx.restore();
  }

  /** Draw items scaled to fit a small canvas (Layers panel previews). */
  drawThumbnail(canvas: HTMLCanvasElement, items: readonly Item[], cssW: number, cssH: number): void {
    drawOn(paperColor(this.editor.look));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(cssW * dpr)) canvas.width = Math.round(cssW * dpr);
    if (canvas.height !== Math.round(cssH * dpr)) canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (items.length === 1 && items[0].type === "text" && !items[0].tex) {
      // Text shrunk to fit a preview is unreadable, so show its look instead: "Aa" in its color and style.
      const t = items[0];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (t.letter) {
        ctx.fillStyle = t.letter.paper;
        ctx.fillRect(0, 0, cssW, cssH);
      }
      ctx.fillStyle = t.color;
      ctx.font = textFont(18, t);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Aa", cssW / 2, cssH / 2 + 1);
      ctx.textAlign = "left";
      return;
    }
    const b = itemsBBox(items);
    if (isEmptyBBox(b)) return;
    const pad = 4;
    const bw = Math.max(b.maxX - b.minX, 1);
    const bh = Math.max(b.maxY - b.minY, 1);
    const k = Math.min((cssW - pad * 2) / bw, (cssH - pad * 2) / bh, 4);
    const ox = (cssW - bw * k) / 2 - b.minX * k;
    const oy = (cssH - bh * k) / 2 - b.minY * k;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oy);
    // Lines shrink with the preview; keep them at least ~1.4px wide so they stay visible.
    const minW = 1.4 / k;
    for (const it of paintOrder(items)) {
      if (it.type === "stroke" && it.width < minW) this.drawItem(ctx, { ...it, width: minW, brush: undefined });
      else if ((it.type === "shape" || it.type === "table") && it.width < minW) this.drawItem(ctx, { ...it, width: minW });
      else this.drawItem(ctx, it);
    }
  }

  /** Draw what a part of the board looks like (`area` in board units) into a small canvas: the Spots list. */
  drawRegion(canvas: HTMLCanvasElement, area: BBox, cssW: number, cssH: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = paperColor(this.editor.look);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const aw = Math.max(area.maxX - area.minX, 1);
    const ah = Math.max(area.maxY - area.minY, 1);
    const k = Math.max(cssW / aw, cssH / ah);
    const ox = (cssW - aw * k) / 2 - area.minX * k;
    const oy = (cssH - ah * k) / 2 - area.minY * k;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oy);
    const items = this.editor.items.filter((it) => !isHidden(it) && bboxIntersects(inkedBBox(it), area));
    this.drawItemsAt(ctx, items, dpr * k);
  }

  /** Selection bounds in screen pixels, padded, or null when nothing is selected. */
  selectionScreenBox(): BBox | null {
    const e = this.editor;
    if (e.selection.size === 0) return null;
    const b = itemsBBox(e.selectedItems(), it => itemBBox(this.screenItem(it)));
    if (isEmptyBBox(b)) return null;
    const a = worldToScreen(e.view, b.minX, b.minY);
    const c = worldToScreen(e.view, b.maxX, b.maxY);
    return { minX: a.x - 6, minY: a.y - 6, maxX: c.x + 6, maxY: c.y + 6 };
  }
}

export type HandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

/** Where the round "turn" handle sits: under the middle of the selection box, like in Canva. */
export function rotateHandle(b: BBox): { x: number; y: number } {
  return { x: (b.minX + b.maxX) / 2, y: b.maxY + 26 };
}

/** The drawing and the pointer hit test use the same screen-space grips. */
export function lineHandles(s: ShapeItem, view: View) {
  const from = worldToScreen(view, s.x1, s.y1);
  const to = worldToScreen(view, s.x2, s.y2);
  const center = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const turn = pinned(s) ? null : { x: center.x - 36 * Math.sin(angle), y: center.y + 36 * Math.cos(angle) };
  return { from, to, center, turn };
}

function drawRotateHandle(ctx: CanvasRenderingContext2D, h: Vec, start: Vec): void {
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(h.x, h.y);
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = ACCENT;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(h.x, h.y, 9, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.lineWidth = 1.75;
  ctx.stroke();
  // A small circular arrow inside.
  ctx.beginPath();
  ctx.arc(h.x, h.y, 4.2, -Math.PI * 0.15, Math.PI * 1.35);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const ax = h.x + 4.2 * Math.cos(-Math.PI * 0.15);
  const ay = h.y + 4.2 * Math.sin(-Math.PI * 0.15);
  ctx.beginPath();
  ctx.moveTo(ax + 2.4, ay - 0.6);
  ctx.lineTo(ax, ay);
  ctx.lineTo(ax - 0.4, ay - 2.6);
  ctx.stroke();
}

const cutCache = new WeakMap<Item, Path2D[]>();
/** One path per cut: everything around the item, with the cut as a hole in it. */
function cutPaths(it: Item): Path2D[] {
  let paths = cutCache.get(it);
  if (!paths) {
    paths = it.cut!.map((cut) => {
      const path = new Path2D(), b = inflate(unionBBox(inkedBBox(it), cutBox(cut)), 100);
      path.rect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      for (const loop of cut) {
        path.moveTo(loop[0], loop[1]);
        for (let i = 2; i < loop.length; i += 2) path.lineTo(loop[i], loop[i + 1]);
        path.closePath();
      }
      return path;
    });
    cutCache.set(it, paths);
  }
  return paths;
}

/** How long one step of drawItemsInSteps may take: about half a frame. */
const STEP_MS = 8;

/** Any stroke: with its brush, or as plain ink. `last` is false while it is still being drawn. */
export function paintStroke(ctx: CanvasRenderingContext2D, s: StrokeItem, last = true): void {
  if (s.brush) drawBrush(ctx, s, last);
  else drawStroke(ctx, s, strokePath(s, last));
}

/** Ink, or highlighter ink (see-through and multiplied, so the writing under it stays readable). */
export function drawStroke(ctx: CanvasRenderingContext2D, s: StrokeItem, path: Path2D): void {
  ctx.fillStyle = s.color;
  if (!s.highlight) {
    if (s.opacity !== undefined && s.opacity < 1) {
      // One fill for the whole stroke, so where it crosses itself it isn't darker.
      ctx.save();
      ctx.globalAlpha = s.opacity;
      ctx.fill(path);
      ctx.restore();
    } else ctx.fill(path);
    return;
  }
  ctx.save();
  ctx.globalAlpha = HIGHLIGHT_ALPHA;
  ctx.globalCompositeOperation = paintBlend();
  ctx.fill(path);
  ctx.restore();
}

export function selectionHandles(b: BBox): { id: HandleId; x: number; y: number }[] {
  const mx = (b.minX + b.maxX) / 2;
  const my = (b.minY + b.maxY) / 2;
  const all: { id: HandleId; x: number; y: number }[] = [
    { id: "nw", x: b.minX, y: b.minY },
    { id: "ne", x: b.maxX, y: b.minY },
    { id: "se", x: b.maxX, y: b.maxY },
    { id: "sw", x: b.minX, y: b.maxY },
  ];
  // Edge handles only when the box is big enough to tell them apart.
  if (b.maxX - b.minX > 48) all.push({ id: "n", x: mx, y: b.minY }, { id: "s", x: mx, y: b.maxY });
  if (b.maxY - b.minY > 48) all.push({ id: "e", x: b.maxX, y: my }, { id: "w", x: b.minX, y: my });
  return all;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * On an ordinary screen a picture of small letters is a little soft. This many letters a frame
 * are filled directly, which stays quick, so only a board full of handwriting uses pictures.
 */
const SHARP_LETTERS = 800;
let sharp = 0;

export function drawText(ctx: CanvasRenderingContext2D, t: TextItem): void {
  if (!t.text) return;
  if (t.tex) {
    if (isTextProbe(ctx)) return;
    const equation = equationOf(t);
    if (equation === "wait") return;
    if (equation) return paintEquation(ctx, t, equation);
  }
  const lines = textLines(ctx, t);
  ctx.fillStyle = t.color;
  ctx.font = textFont(t.fontSize, t);
  // A PDF's hidden text is read from ordinary text drawing.
  const hand = isTextProbe(ctx) ? null : handText(ctx, t);
  if (lettered(t)) return paintLetter(ctx,t,lines,t.fontSize*TEXT_LINE,hand);
  ctx.textBaseline = "top";
  const align = t.align ?? "left";
  ctx.textAlign = align;
  const x = align === "center" ? t.x + t.w / 2 : align === "right" ? t.x + t.w : t.x;
  const lh = t.fontSize * TEXT_LINE;
  // Half the extra line height above the first line, like CSS line-height.
  let y = t.y + (lh - t.fontSize) / 2;
  if (hand) {
    const left = (l: HandLine) => lineLeft(t, l.width);
    const behind = t.marks ? highlights(ctx, t, hand.map((l) => ({ pieces: l.backs ?? [], width: l.width }))) : [];
    // Letters lean and drift a little outside the box.
    const room = t.fontSize / 2;
    const area = { minX: Math.min(t.x, ...hand.map(left)) - room, minY: t.y - room, maxX: Math.max(t.x, ...hand.map((l) => left(l) + l.width)) + room, maxY: t.y + hand.length * lh + room };
    const fill = (to: CanvasRenderingContext2D) => {
      paintHighlights(to, behind);
      to.fillStyle = t.color;
      to.font = textFont(t.fontSize, t);
      hand.forEach((line, i) => paintHandLine(to, line, left(line), y + i * lh + (ASCENT / EM) * t.fontSize, t));
    };
    if (devicePixelRatio < 1.5) sharp += t.text.length;
    if (devicePixelRatio < 1.5 && sharp <= SHARP_LETTERS) fill(ctx);
    // Filling thousands of letters is slow, so a box that stays the same is drawn from a picture.
    else drawKept(ctx, `hand|${handKey(hand)}|${t.color}|${align}|${align === "left" ? 0 : t.w}`, area, fill);
    ctx.textAlign = "left";
    return;
  }
  if (t.marks) {
    const styled = textPieces(ctx, t);
    paintHighlights(ctx, highlights(ctx, t, styled));
    ctx.textAlign = "left";
    styled.forEach(({ pieces, width }, i) => {
      for (const p of pieces) {
        ctx.font = p.font;
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, lineLeft(t, width) + p.x, y + i * lh);
      }
    });
    return;
  }
  for (const line of lines) {
    ctx.fillText(line, x, y);
    y += lh;
  }
  ctx.textAlign = "left";
}

function paintHighlights(ctx: CanvasRenderingContext2D, all: readonly Highlight[]): void {
  for (const { x, y, w, h, color } of all) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
}

/** Canvas dash list for a dashed shape (round ends make each dash look a width longer). */
export function shapeDash(s: ShapeItem): number[] {
  if (!s.dash) return [];
  const { on, off } = dashPattern(s.width);
  return [on, off];
}

const sketchPaths = new Map<string, Path2D>();
function sketchPath(d: string): Path2D {
  let path = sketchPaths.get(d);
  if (!path) {
    if (sketchPaths.size >= 900) sketchPaths.clear();
    sketchPaths.set(d, path = new Path2D(d));
  }
  return path;
}
/** Each shape keeps its own paths, so a board with more shapes than the shared list holds doesn't rebuild them every frame. */
const sketchParts = new WeakMap<HandDrawn, { line: Path2D; heads: Path2D | null }>();
function partsOfSketch(h: HandDrawn) {
  let parts = sketchParts.get(h);
  if (!parts) sketchParts.set(h, parts = { line: sketchPath(h.line), heads: h.heads ? sketchPath(h.heads) : null });
  return parts;
}

/** A hand-drawn shape's shading, outline and arrowheads, with the color, width and dashes already set. */
function drawSketch(ctx: CanvasRenderingContext2D, s: ShapeItem): void {
  const h = handDrawn(s);
  const { line, heads } = partsOfSketch(h);
  const shade = (to: CanvasRenderingContext2D) => {
    to.lineJoin = to.lineCap = "round";
    to.strokeStyle = s.paint ?? s.color;
    to.lineWidth = h.shadeWidth;
    to.setLineDash([]);
    to.stroke(sketchPath(h.shade));
  };
  const paint = (to: CanvasRenderingContext2D) => {
    if (!h.body) return;
    to.fillStyle = s.paint!;
    to.fill(sketchPath(h.body));
  };
  ctx.save();
  ctx.translate(h.x, h.y);
  // Wobbly outlines and up to a hundred or more pencil lines are far too slow to draw again in
  // every frame while she moves around or drags something on a full board. Labels stay sharp text.
  // Lines and connectors stay paths: they are quick, and their box is mostly empty.
  const straight = s.kind === "line" || s.kind === "arrow";
  // `reach` counts from the clean shape's box, which already has room for half its line.
  const area = inflate({ minX: 0, minY: 0, maxX: Math.abs(s.x2 - s.x1), maxY: Math.abs(s.y2 - s.y1) }, h.reach + s.width / 2 + 1);
  if (!straight && ctx.globalAlpha === 1) {
    drawKept(ctx, `${h.look}|${s.color}|${s.paint}`, area, (to) => {
      paint(to);
      if (h.shade) {
        to.save();
        to.globalAlpha = h.shadeAlpha;
        shade(to);
        to.restore();
      }
      to.lineJoin = to.lineCap = "round";
      to.strokeStyle = s.color;
      to.lineWidth = s.width;
      to.setLineDash(shapeDash(s));
      to.stroke(line);
    });
    ctx.restore();
    return;
  }
  paint(ctx);
  if (h.shade) {
    // See-through: the shading shows through the outline, so it needs a picture of its own.
    ctx.save();
    ctx.globalAlpha *= h.shadeAlpha;
    drawKept(ctx, `${h.look}|${s.paint ?? s.color}|shade`, area, shade);
    ctx.restore();
  }
  ctx.stroke(line);
  if (heads) {
    ctx.setLineDash([]);
    ctx.stroke(heads);
  }
  ctx.restore();
}

function drawLabel(ctx: CanvasRenderingContext2D, s: ShapeItem): void {
  if (!s.label) return;
  const l = measuredLabel(ctx, s);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = labelColor(s);
  ctx.font = labelFont(s, l.size);
  l.lines.forEach((line, i) => ctx.fillText(line, l.x, l.top + i * l.step, l.width));
  ctx.restore();
}

/** Dark enough to see on this paper. */
export const shadowColor = (): string => (onNight() ? "rgba(0, 0, 0, 0.6)" : "rgba(50, 38, 25, 0.34)");

/** The way down on the board, for something drawn inside the shape's own turn. */
export const shadowOffset = (s: ShapeItem, depth: number): Vec => ({ x: depth * Math.sin(s.rot ?? 0), y: depth * Math.cos(s.rot ?? 0) });

const shadowLooks = new WeakMap<ShapeItem, string>();

/** A soft shadow around a closed shape. The inside stays clear, so an empty shape shows what is behind it. */
function drawShadow(ctx: CanvasRenderingContext2D, s: ShapeItem): void {
  const depth = shadowDepth(s);
  if (!depth) return;
  const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2), w = Math.abs(s.x2 - s.x1), h = Math.abs(s.y2 - s.y1);
  const area = inflate({ minX: 0, minY: 0, maxX: w, maxY: h }, depth * 3.5);
  const color = shadowColor();
  let look = shadowLooks.get(s);
  if (!look) {
    look = `shadow|${s.kind}|${[s.x2 - s.x1, s.y2 - s.y1, cornerRadius(s), depth, s.rot ?? 0].map((v) => v.toPrecision(7)).join()}|${s.kind === "ellipse" && s.sketch ? handDrawn(s).look : outlineKey(s.outline)}|`;
    shadowLooks.set(s, look);
  }
  const key = look + color;
  ctx.save();
  ctx.translate(x, y);
  // Blurring is slow, so the screen keeps a picture of it.
  drawKept(ctx, key, area, (to) => {
    const edge = shadowEdge(s);
    const size = { w: area.maxX - area.minX, h: area.maxY - area.minY };
    to.save();
    to.clip(new Path2D(`M${area.minX} ${area.minY}h${size.w}v${size.h}h${-size.w}Z${edge}`), "evenodd");
    // The shape itself is drawn far away and only its shadow lands here. Shadows ignore the canvas's own scale and turn.
    const m = to.getTransform(), away = size.w * 4;
    const by = shadowOffset(s, depth);
    const dx = by.x + away;
    to.shadowOffsetX = m.a * dx + m.c * by.y;
    to.shadowOffsetY = m.b * dx + m.d * by.y;
    to.shadowBlur = 2 * depth * Math.hypot(m.a, m.b);
    to.shadowColor = color;
    to.fillStyle = "#000";
    to.translate(-away, 0);
    to.fill(new Path2D(edge));
    to.restore();
    // Sharp enough for the inner edge to stay under the shape's line.
  }, Math.max(1.8 / s.width, 3 / depth));
  ctx.restore();
}

export function drawShape(ctx: CanvasRenderingContext2D, s: ShapeItem): void {
  if (s.frame) {
    const x = Math.min(s.x1,s.x2), y = Math.min(s.y1,s.y2);
    const w = Math.abs(s.x2-s.x1), h = Math.abs(s.y2-s.y1);
    const bar = Math.min(h,32);
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2;
    roundRect(ctx,x,y,w,h,Math.min(12,w/2,h/2));
    ctx.stroke();
    ctx.clip();
    ctx.fillStyle = labelPaper();
    ctx.fillRect(x,y,w,bar);
    ctx.fillStyle = s.color;
    ctx.globalAlpha *= 0.17;
    ctx.fillRect(x,y,w,bar);
    ctx.globalAlpha = 1;
    ctx.fillRect(x+10,y+9,4,14);
    ctx.font = "bold 16px sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillStyle = labelInk();
    if (w>34) ctx.fillText(s.frame,x+22,y+bar/2, w-34);
    ctx.restore();
    return;
  }
  if (isPanel(s)) {
    if (s.width <= 0) return;
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.globalAlpha *= s.opacity ?? 1;
    ctx.lineJoin = "round";
    ctx.setLineDash(shapeDash(s));
    ctx.stroke(panelPath(s));
    ctx.restore();
    return;
  }
  if (s.connector) {
    const path = connectorPath(s);
    ctx.save();
    ctx.globalAlpha *= s.opacity ?? 1;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.setLineDash(shapeDash(s));
    if (s.sketch) drawSketch(ctx, s);
    else ctx.stroke(new Path2D(path.d));
    ctx.setLineDash([]);
    if (!s.sketch) for (const [a, b, c] of path.heads) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }
    const box = path.label;
    if (box && s.connector.label) {
      const w = box.maxX - box.minX, h = box.maxY - box.minY;
      ctx.beginPath();
      roundRect(ctx, box.minX, box.minY, w, h, h / 2);
      ctx.fillStyle = labelPaper();
      ctx.fill();
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = labelInk();
      ctx.font = labelFont(s, path.fontSize);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(s.connector.label, box.minX + w / 2, box.minY + h / 2, w - path.fontSize);
    }
    ctx.restore();
    return;
  }
  const see = s.opacity !== undefined && s.opacity < 1;
  if (see || s.dash) ctx.save();
  if (see) ctx.globalAlpha = s.opacity!;
  if (s.dash) ctx.setLineDash(shapeDash(s));
  ctx.lineWidth = s.width;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = s.color;
  if (s.shadow) drawShadow(ctx, s);
  if (s.sketch) {
    drawSketch(ctx, s);
    drawLabel(ctx, s);
    if (see || s.dash) ctx.restore();
    return;
  }
  const minX = Math.min(s.x1, s.x2);
  const minY = Math.min(s.y1, s.y2);
  const w = Math.abs(s.x2 - s.x1);
  const h = Math.abs(s.y2 - s.y1);
  ctx.beginPath();
  const loops = s.kind === "rect" ? undefined : shapeLoops(s);
  if (loops) for (const loop of loops) {
    ctx.moveTo(loop[0].x, loop[0].y);
    for (const v of loop.slice(1)) ctx.lineTo(v.x, v.y);
    ctx.closePath();
  } else if (s.kind === "rect") roundRect(ctx, minX, minY, w, h, cornerRadius(s));
  else if (s.kind === "ellipse") ctx.ellipse(minX + w / 2, minY + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else {
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    if (s.kind === "arrow") {
      const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
      const len = Math.min(Math.max(10, s.width * 4), Math.hypot(s.x2 - s.x1, s.y2 - s.y1) * 0.6);
      for (const d of [-0.45, 0.45]) {
        ctx.moveTo(s.x2, s.y2);
        ctx.lineTo(s.x2 - len * Math.cos(ang + d), s.y2 - len * Math.sin(ang + d));
      }
    }
  }
  if (s.fill && (loops || s.kind === "rect" || s.kind === "ellipse")) {
    ctx.save();
    ctx.globalAlpha *= 0.16;
    ctx.fillStyle = s.paint ?? s.color;
    ctx.fill();
    ctx.restore();
  } else if (s.paint) {
    ctx.fillStyle = s.paint;
    ctx.fill();
  }
  if (s.width) ctx.stroke();
  drawLabel(ctx, s);
  if (see || s.dash) ctx.restore();
}

/** On-screen radius of the round "open link" button, in CSS pixels. */
export const LINK_BADGE_PX = 11;
/** How far inside an item's corner the button sits, in CSS pixels (clear of the resize handles). */
export const LINK_BADGE_INSET = 20;

/** The edge color of each kind of link card. */
const LINK_KIND_COLOR: Record<ReturnType<typeof linkKind>, string> = {
  video: "#d9435a",
  music: "#3b9a5e",
  pin: "#c8325b",
  story: "#7b5bd5",
  page: "#2e7bd6",
};

/** The round "open link" button: an arrow out of a box, on the accent color. */
export function drawLinkBadge(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = ACCENT;
  ctx.shadowColor = "rgba(40, 30, 80, 0.25)";
  ctx.shadowBlur = r * 0.5;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = r * 0.16;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const a = r * 0.42;
  ctx.beginPath();
  // the arrow, pointing up and right
  ctx.moveTo(x - a * 0.55, y + a * 0.55);
  ctx.lineTo(x + a * 0.8, y - a * 0.8);
  ctx.moveTo(x + a * 0.05, y - a * 0.8);
  ctx.lineTo(x + a * 0.8, y - a * 0.8);
  ctx.lineTo(x + a * 0.8, y - a * 0.05);
  // the box it leaves
  ctx.moveTo(x - a * 0.05, y - a * 0.75);
  ctx.lineTo(x - a * 0.8, y - a * 0.75);
  ctx.lineTo(x - a * 0.8, y + a * 0.8);
  ctx.lineTo(x + a * 0.75, y + a * 0.8);
  ctx.lineTo(x + a * 0.75, y + a * 0.05);
  ctx.stroke();
  ctx.restore();
}

/** Wrap `text` to `maxW` and keep at most `max` lines, ending the last with … when cut. */
export function clampLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, max: number): string[] {
  const lines = wrapLines(ctx, text.replace(/\s+/g, " ").trim(), maxW);
  if (lines.length <= max) return lines;
  const out = lines.slice(0, max);
  let last = out[max - 1];
  while (last && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
  out[max - 1] = `${last.trimEnd()}…`;
  return out;
}
