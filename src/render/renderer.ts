import { getStroke } from "perfect-freehand";
import type { Editor } from "../editor/editor";
import { NOTE_COLORS } from "../editor/editor";
import { visibleWorldRect, worldToScreen } from "../editor/camera";
import { bboxIntersects, inflate, itemBBox, itemsBBox, isEmptyBBox } from "../model/geometry";
import type { BBox, Item, NoteItem, ShapeItem, StrokeItem, View } from "../model/types";

export const PAPER = "#f8f5ef";
const GRID_DOT = "rgba(120, 104, 84, 0.22)";
export const ACCENT = "#7466e8";
export const NOTE_FONT = `"Ink Free", "Segoe Print", "Bradley Hand", "Comic Neue", "Comic Sans MS", cursive, sans-serif`;
export const NOTE_PAD = 14;

// ----- stroke geometry ------------------------------------------------------

function strokeOptions(s: StrokeItem, last: boolean) {
  return s.pressure
    ? { size: s.width, thinning: 0.55, smoothing: 0.5, streamline: 0.3, simulatePressure: false, last }
    : { size: s.width, thinning: 0, smoothing: 0.5, streamline: 0.35, simulatePressure: false, last };
}

function outlineToPath(outline: number[][]): Path2D {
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

function toInput(s: StrokeItem): number[][] {
  const p = s.points;
  const out: number[][] = new Array(p.length / 3);
  for (let i = 0, j = 0; i < p.length; i += 3, j++) out[j] = [p[i], p[i + 1], p[i + 2]];
  return out;
}

const pathCache = new WeakMap<StrokeItem, Path2D>();

export function strokePath(s: StrokeItem, last = true): Path2D {
  if (last) {
    const c = pathCache.get(s);
    if (c) return c;
  }
  const pts = toInput(s);
  let path: Path2D;
  if (pts.length === 1) {
    path = new Path2D();
    const r = (s.pressure ? Math.max(0.35, pts[0][2]) : 1) * (s.width / 2);
    path.arc(pts[0][0], pts[0][1], r, 0, Math.PI * 2);
  } else path = outlineToPath(getStroke(pts, strokeOptions(s, last)));
  if (last) pathCache.set(s, path);
  return path;
}

// ----- notes ------------------------------------------------------------

const layoutCache = new WeakMap<NoteItem, string[]>();

export function noteLines(ctx: CanvasRenderingContext2D, n: NoteItem): string[] {
  const cached = layoutCache.get(n);
  if (cached) return cached;
  ctx.font = `${n.fontSize}px ${NOTE_FONT}`;
  const maxW = Math.max(10, n.w - NOTE_PAD * 2);
  const lines: string[] = [];
  for (const para of n.text.split("\n")) {
    const words = para.split(/(\s+)/);
    let line = "";
    for (const w of words) {
      const test = line + w;
      if (ctx.measureText(test).width <= maxW || line === "") {
        // break very long words by characters
        if (line === "" && ctx.measureText(w).width > maxW) {
          let chunk = "";
          for (const ch of w) {
            if (ctx.measureText(chunk + ch).width > maxW && chunk) {
              lines.push(chunk);
              chunk = "";
            }
            chunk += ch;
          }
          line = chunk;
        } else line = test;
      } else {
        lines.push(line.trimEnd());
        line = w.trimStart();
      }
    }
    lines.push(line.trimEnd());
  }
  layoutCache.set(n, lines);
  return lines;
}

export function noteFill(n: NoteItem): string {
  return NOTE_COLORS.find((c) => c.id === n.color)?.value ?? NOTE_COLORS[0].value;
}

// ----- renderer -----------------------------------------------------------

export class Renderer {
  private mainCtx: CanvasRenderingContext2D;
  private overlayCtx: CanvasRenderingContext2D;
  private dpr = 1;
  private mainDirty = true;
  private overlayDirty = true;
  private raf = 0;
  /** Frame timing for the debug readout (ms of the last main render). */
  lastRenderMs = 0;

  constructor(
    private readonly editor: Editor,
    private readonly main: HTMLCanvasElement,
    private readonly overlay: HTMLCanvasElement,
  ) {
    this.mainCtx = main.getContext("2d", { alpha: false })!;
    this.overlayCtx = overlay.getContext("2d")!;
    editor.onChange((kinds) => {
      if (kinds.has("items") || kinds.has("view") || kinds.has("editing")) this.mainDirty = true;
      if (kinds.has("overlay") || kinds.has("selection") || kinds.has("view") || kinds.has("items") || kinds.has("tool"))
        this.overlayDirty = true;
      this.schedule();
    });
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
    }
    if (this.overlayDirty) {
      this.renderOverlay();
      this.overlayDirty = false;
    }
  }

  private applyView(ctx: CanvasRenderingContext2D, v: View): void {
    const k = v.zoom * this.dpr;
    ctx.setTransform(k, 0, 0, k, -v.x * k, -v.y * k);
  }

  private renderMain(): void {
    const ctx = this.mainCtx;
    const e = this.editor;
    const v = e.view;
    const w = e.viewportW;
    const h = e.viewportH;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, w, h);
    this.drawGrid(ctx, v, w, h);

    this.applyView(ctx, v);
    const visible = inflate(visibleWorldRect(v, w, h), 4 / v.zoom);
    for (const it of e.items) {
      if (!bboxIntersects(itemBBox(it), visible)) continue;
      this.drawItem(ctx, it, it.id === e.editingNoteId);
    }
  }

  private drawGrid(ctx: CanvasRenderingContext2D, v: View, w: number, h: number): void {
    let spacing = 32;
    while (spacing * v.zoom < 14) spacing *= 2;
    while (spacing * v.zoom > 64) spacing /= 2;
    const step = spacing * v.zoom;
    const offX = -((v.x * v.zoom) % step);
    const offY = -((v.y * v.zoom) % step);
    const r = Math.min(1.4, Math.max(0.8, step / 28));
    ctx.fillStyle = GRID_DOT;
    ctx.beginPath();
    for (let x = offX; x < w + step; x += step) {
      for (let y = offY; y < h + step; y += step) {
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  }

  drawItem(ctx: CanvasRenderingContext2D, it: Item, hideText = false): void {
    switch (it.type) {
      case "stroke":
        ctx.fillStyle = it.color;
        ctx.fill(strokePath(it));
        break;
      case "shape":
        drawShape(ctx, it);
        break;
      case "note":
        this.drawNote(ctx, it, hideText);
        break;
    }
  }

  private drawNote(ctx: CanvasRenderingContext2D, n: NoteItem, hideText: boolean): void {
    const zoom = this.editor.view.zoom;
    ctx.save();
    ctx.shadowColor = "rgba(70, 50, 20, 0.16)";
    ctx.shadowBlur = 10 * zoom * this.dpr;
    ctx.shadowOffsetY = 3 * zoom * this.dpr;
    ctx.fillStyle = noteFill(n);
    roundRect(ctx, n.x, n.y, n.w, n.h, 6);
    ctx.fill();
    ctx.restore();
    // a slightly darker strip, like the glued edge of a paper note
    ctx.save();
    roundRect(ctx, n.x, n.y, n.w, n.h, 6);
    ctx.clip();
    ctx.fillStyle = "rgba(0,0,0,0.045)";
    ctx.fillRect(n.x, n.y, n.w, Math.min(10, n.h * 0.12));
    if (!hideText && n.text) {
      ctx.fillStyle = "#3a342e";
      ctx.font = `${n.fontSize}px ${NOTE_FONT}`;
      ctx.textBaseline = "top";
      const lh = n.fontSize * 1.3;
      const lines = noteLines(ctx, n);
      let y = n.y + NOTE_PAD;
      for (const line of lines) {
        if (y > n.y + n.h) break;
        ctx.fillText(line, n.x + NOTE_PAD, y);
        y += lh;
      }
    }
    ctx.restore();
  }

  private renderOverlay(): void {
    const ctx = this.overlayCtx;
    const e = this.editor;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    this.applyView(ctx, e.view);
    const live = e.live;
    if (live.shape) drawShape(ctx, live.shape);
    if (live.stroke) {
      ctx.fillStyle = live.stroke.color;
      ctx.fill(strokePath(live.stroke, false));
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
    if (live.eraser) {
      const s = worldToScreen(e.view, live.eraser.at.x, live.eraser.at.y);
      ctx.beginPath();
      ctx.arc(s.x, s.y, live.eraser.radius * e.view.zoom, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fill();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = "rgba(60, 50, 40, 0.55)";
      ctx.stroke();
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
    const sb = this.selectionScreenBox();
    if (sb) {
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
    }
  }

  /** Draw items scaled to fit a small canvas (Layers panel previews). */
  drawThumbnail(canvas: HTMLCanvasElement, items: readonly Item[], cssW: number, cssH: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(cssW * dpr)) canvas.width = Math.round(cssW * dpr);
    if (canvas.height !== Math.round(cssH * dpr)) canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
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
    for (const it of items) {
      if (it.type === "stroke" && it.width < minW) this.drawItem(ctx, { ...it, width: minW });
      else if (it.type === "shape" && it.width < minW) this.drawItem(ctx, { ...it, width: minW });
      else this.drawItem(ctx, it);
    }
  }

  /** Selection bounds in screen pixels, padded, or null when nothing is selected. */
  selectionScreenBox(): BBox | null {
    const e = this.editor;
    if (e.selection.size === 0) return null;
    const b = itemsBBox(e.selectedItems());
    if (isEmptyBBox(b)) return null;
    const a = worldToScreen(e.view, b.minX, b.minY);
    const c = worldToScreen(e.view, b.maxX, b.maxY);
    return { minX: a.x - 6, minY: a.y - 6, maxX: c.x + 6, maxY: c.y + 6 };
  }
}

export type HandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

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

export function drawShape(ctx: CanvasRenderingContext2D, s: ShapeItem): void {
  ctx.lineWidth = s.width;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = s.color;
  const minX = Math.min(s.x1, s.x2);
  const minY = Math.min(s.y1, s.y2);
  const w = Math.abs(s.x2 - s.x1);
  const h = Math.abs(s.y2 - s.y1);
  ctx.beginPath();
  if (s.kind === "rect") roundRect(ctx, minX, minY, w, h, Math.min(10, w / 6, h / 6));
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
  if (s.fill && (s.kind === "rect" || s.kind === "ellipse")) {
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = s.color;
    ctx.fill();
    ctx.restore();
  }
  ctx.stroke();
}
