import { canvasBlob } from "./canvas-blob";
import { builtinBrush } from "../model/brushes";
import { writingOnTop } from "../model/paint-order";
import { drawOn, labelInk, labelPaper, onNight } from "./on-paper";
import { labelColor, labelFont, measuredLabel } from "./shape-label";
import { handDrawn, inkedBBox, shadowEdge } from "../model/hand-drawn";
import { visibleText } from "./text-layer";
import {forOutput} from "../model/types";
import { checkedSurface } from "./capacity";
import { branchInk, mapLinks } from "../model/mindmap";
import { branchState, isHidden } from "../model/types";
// Turns part of the board into a PNG, JPG, SVG or PDF file. Raster formats use
// the same drawing code as the screen (Renderer.drawItemsAt), so an export
// looks exactly like the board; SVG writes real vector shapes and text.

import { toBase64, type AssetStore } from "../editor/assets";
import type { FontStore } from "../editor/fonts";
import { assetMime, referencedAssets } from "../model/assets";
import { FORMAT_INFO, supportsTransparency, type ExportBackground, type ExportFormat } from "../model/export";
import { connectorPath } from "../model/connector-path";
import { buildPdf, pdfPageSize } from "../model/pdf";
import type { BBox, ImageItem, Item, LinkItem, NoteItem, ShapeItem, StrokeItem, TableItem, TextItem } from "../model/types";
import { ASCENT, EM } from "../model/handwriting";
import { BOLD, type HandLine } from "./handwriting";
import { equationOf, equationSvg } from "./equation";
import { fitTable, tableSvg } from "./table";
import { photoHeight } from "../model/edge";
import { notePadding } from "./renderer";
import { HIGHLIGHT_ALPHA, NOTE_FONT, PAPER, TEXT_FONT, TEXT_LINE, clampLines, handText, highlights, lineLeft, textPieces, noteFill, noteLayout, shadowColor, shadowOffset, shapeDash, strokeOutlines, textFamily, textLines, type Renderer } from "./renderer";
import { itemBBox, itemRotation, localBox, unionBBox } from "../model/geometry";
import { cornerRadius, shadowDepth, shapeLoops } from "../model/outline-shape";
import { CARD_TEXT_H, CARD_W, siteName } from "../model/links";

/** Fonts can change the line count after a board opens. Grow the export bounds
 * without shifting the drawing, its rotation centre or the saved text box. */
export function outputBounds(renderer: Renderer, item: Item): BBox {
  if (item.type === "table") return inkedBBox(renderer.measuredTable(item));
  const box = inkedBBox(item);
  if (item.type !== "text") return box;
  const fitted = renderer.measuredText(item);
  return fitted.h > item.h ? unionBBox(box, itemBBox(fitted)) : box;
}

/** The export's background: none, white, or the board's own paper color. */
export function backgroundColor(bg: ExportBackground, format: ExportFormat, paper: string = PAPER): string | null {
  if (bg === "transparent" && supportsTransparency(format)) return null;
  return bg === "paper" ? paper : "#ffffff";
}

/** Draw `items` covering `bbox` onto a new canvas of `w` × `h` pixels. `inMemory` keeps it off the graphics chip. */
export function rasterize(renderer: Renderer, items: readonly Item[], bbox: BBox, w: number, h: number, background: string | null, inMemory = false): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = checkedSurface(canvas, background === null, inMemory);
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
  }
  const k = w / Math.max(1, bbox.maxX - bbox.minX);
  ctx.setTransform(k, 0, 0, k, -bbox.minX * k, -bbox.minY * k);
  renderer.drawItemsAt(ctx, items, k, undefined, background ?? undefined);
  return canvas;
}

export async function canvasBytes(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Uint8Array> {
  try {
    const blob = await canvasBlob(canvas, mime, quality);
    if (!blob) throw new Error("The picture is too big to make. Try a smaller size.");
    return new Uint8Array(await blob.arrayBuffer());
  } finally { canvas.width = canvas.height = 0; }
}

// A cold Android WebView can leave a small selection waiting for the
// asynchronous PNG callback. Bound the synchronous work and base64 overhead
// to a 1 MiB RGBA surface. Larger exports keep the asynchronous, binary path.
function sharePng(canvas: HTMLCanvasElement): Uint8Array | Promise<Uint8Array> {
  if (canvas.width * canvas.height > 512 * 512) return canvasBytes(canvas, "image/png");
  try {
    const data = canvas.toDataURL("image/png");
    const prefix = "data:image/png;base64,";
    if (!data.startsWith(prefix)) throw Error("The picture could not be encoded.");
    const binary = atob(data.slice(prefix.length));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

function needsBaking(i: Item) {
  return i.type==="pose" || !!i.panelId || !!i.cut || (i.type === "stroke" && !!i.brush) || (i.type === "text" && !!i.letter) || (i.type === "image" && (!!i.crop || !!i.covers)) || (i.type === "shape" && !!i.panel);
}

// An SVG clipPath would ship the complete source photo and hidden ink.
// Embed only visible pixels for protected items, keeping other items vector.
async function bakeMasks(job: ExportJob, paper: string) {
  const images = new Map<Item, string>();
  let total = 0;
  for (const it of job.items) {
    if (!needsBaking(it) || isHidden(it)) continue;
    const b = outputBounds(job.renderer, it);
    const box = { minX: Math.max(b.minX-2, job.bbox.minX), minY: Math.max(b.minY-2, job.bbox.minY),
      maxX: Math.min(b.maxX+2, job.bbox.maxX), maxY: Math.min(b.maxY+2, job.bbox.maxY) };
    const w = box.maxX-box.minX, h = box.maxY-box.minY;
    if (w <= 0 || h <= 0) continue;
    const k = Math.min(2, 4096/Math.max(w,h), Math.sqrt(8_000_000/(w*h)));
    // Use independent rounded dimensions here. Scaling from an integer width
    // alone can allocate an unbounded height for a very thin vertical mark.
    const width = Math.max(1, Math.ceil(w * k)), height = Math.max(1, Math.ceil(h * k));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = checkedSurface(canvas);
    const sx = width / w, sy = height / h;
    ctx.setTransform(sx, 0, 0, sy, -box.minX * sx, -box.minY * sy);
    job.renderer.drawItemsAt(ctx, [it], k, undefined, paper);
    const bytes = await canvasBytes(canvas, "image/png");
    total += bytes.length;
    if (total > 48*1024*1024) throw Error("Try a smaller selection or PNG instead.");
    const blend = it.type === "stroke" && builtinBrush(it.brush)?.multiply ? BLEND() : "";
    images.set(it, `<image${blend} x="${num(box.minX)}" y="${num(box.minY)}" width="${num(w)}" height="${num(h)}" preserveAspectRatio="none" href="data:image/png;base64,${toBase64(bytes)}"/>`);
  }
  return images;
}

export interface ExportJob {
  renderer: Renderer;
  assets: AssetStore;
  items: readonly Item[];
  bbox: BBox;
  format: ExportFormat;
  /** Pixel size of raster output (and of the picture inside a PDF). */
  w: number;
  h: number;
  background: ExportBackground;
  /** The board's paper color, for the "Paper" background. */
  paper?: string;
  /** Fonts the text uses: waited for before drawing, and put inside an SVG. */
  fonts?: FontStore;
  androidShare?: boolean;
}

/** The finished file's bytes. Waits for pictures on the board to load first. */
export async function exportBytes(job: ExportJob): Promise<Uint8Array> {
  job={...job,items:job.items.filter(forOutput)};
  const pictures = referencedAssets(job.items);
  await job.assets.whenLoaded(pictures);
  await job.fonts?.whenReady(job.items);
  const bg = backgroundColor(job.background, job.format, job.paper);
  switch (job.format) {
    case "png": {
      const canvas = rasterize(job.renderer, job.items, job.bbox, job.w, job.h, bg);
      return job.androidShare ? sharePng(canvas) : canvasBytes(canvas, FORMAT_INFO.png.mime);
    }
    case "jpg":
      return canvasBytes(rasterize(job.renderer, job.items, job.bbox, job.w, job.h, bg), FORMAT_INFO.jpg.mime, 0.92);
    case "pdf": {
      const jpeg = await canvasBytes(rasterize(job.renderer, job.items, job.bbox, job.w, job.h, bg), "image/jpeg", 0.92);
      const page = pdfPageSize(job.bbox.maxX - job.bbox.minX, job.bbox.maxY - job.bbox.minY);
      const runs = await visibleText(job.renderer, job.items, job.bbox, job.w / Math.max(1, job.bbox.maxX - job.bbox.minX));
      return buildPdf({ jpeg, width: job.w, height: job.h }, page, undefined, { runs, bbox: job.bbox });
    }
    case "svg": {
      const paper = bg ?? job.paper ?? PAPER;
      const baked = await bakeMasks(job, paper);
      const { assets } = await job.assets.exportAssets(referencedAssets(job.items.filter(i => !needsBaking(i))));
      const fontCss = (await job.fonts?.embedCss(job.items)) ?? "";
      return new TextEncoder().encode(buildSvg(job.items, job.bbox, bg, assets, fontCss, baked, paper));
    }
  }
}

/** Paint that lets what is under it show through. */
const BLEND = () => (onNight() ? "" : ' style="mix-blend-mode:multiply"');

// ----- SVG --------------------------------------------------------------------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (n: number) => String(Math.round(n * 100) / 100);

/** outlineToPath, as SVG. */
function outlineSvg(o: number[][]): string {
  if (o.length < 2) return "";
  let d = `M${num(o[0][0])} ${num(o[0][1])}`;
  for (let i = 1; i < o.length; i++) {
    const [x0, y0] = o[i];
    const [x1, y1] = o[(i + 1) % o.length];
    d += `Q${num(x0)} ${num(y0)} ${num((x0 + x1) / 2)} ${num((y0 + y1) / 2)}`;
  }
  return `${d}Z`;
}

function strokeSvg(s: StrokeItem): string {
  const p = s.points;
  const see = s.opacity !== undefined && s.opacity < 1 ? ` fill-opacity="${num(s.opacity)}"` : "";
  if (p.length === 3) {
    const r = (s.pressure ? Math.max(0.35, p[2]) : 1) * (s.width / 2);
    return `<circle cx="${num(p[0])}" cy="${num(p[1])}" r="${num(r)}" fill="${esc(s.color)}"${see}/>`;
  }
  // The same smooth outlines as on screen (one per dash for dashed ink): quadratic curves through the midpoints.
  const d = strokeOutlines(s, true).map(outlineSvg).join("");
  if (!d) return "";
  return s.highlight
    ? `<path d="${d}" fill="${esc(s.color)}" fill-opacity="${HIGHLIGHT_ALPHA}"${BLEND()}/>`
    : `<path d="${d}" fill="${esc(s.color)}"${see}/>`;
}

/** Wrap a turned item's SVG in a rotation around its middle. */
function turned(it: Item, svg: string): string {
  const rot = itemRotation(it);
  if (!rot || !svg || it.type === "stroke") return svg;
  const { cx, cy } = localBox(it as NoteItem | ImageItem | TextItem | LinkItem | ShapeItem | TableItem);
  return `<g transform="rotate(${num((rot * 180) / Math.PI)} ${num(cx)} ${num(cy)})">${svg}</g>`;
}

function shapeSvg(s: ShapeItem): string {
  const minX = Math.min(s.x1, s.x2);
  const minY = Math.min(s.y1, s.y2);
  const w = Math.abs(s.x2 - s.x1);
  const h = Math.abs(s.y2 - s.y1);
  const fill = s.fill && s.kind !== "line" && s.kind !== "arrow" ? `fill="${esc(s.paint ?? s.color)}" fill-opacity="0.16"` : `fill="${s.paint ?? "none"}"`;
  if (s.frame) {
    const color=esc(s.color), bar=Math.min(32,h);
    const ctx=document.createElement("canvas").getContext("2d")!;
    ctx.font="bold 16px sans-serif";
    const len=Math.min(w-34,ctx.measureText(s.frame).width);
    return `<g transform="translate(${minX} ${minY})"><rect width="${w}" height="${h}" rx="12" fill="none" stroke="${color}" stroke-width="2"/>` +
      `<rect width="${w}" height="${bar}" rx="10" fill="${color}" opacity=".17"/><rect x="10" y="9" width="4" height="14" fill="${color}"/>` +
      (len>0 ? `<text x="22" y="${bar/2}" font-size="16" font-weight="bold" font-family="sans-serif" fill="${labelInk()}" dominant-baseline="central" textLength="${len}" lengthAdjust="spacingAndGlyphs">${esc(s.frame)}</text>` : "") + "</g>";
  }
  const dash = shapeDash(s);
  const see = s.opacity !== undefined && s.opacity < 1 ? ` opacity="${num(s.opacity)}"` : "";
  const line =
    `stroke="${esc(s.color)}" stroke-width="${num(s.width)}" stroke-linecap="round" stroke-linejoin="round"` +
    (dash.length ? ` stroke-dasharray="${dash.map(num).join(" ")}"` : "") +
    see;
  if (s.connector) {
    const path = connectorPath(s);
    const parts = [s.sketch ? sketchSvg(s, dash, see) : `<path d="${path.d}" fill="none" ${line}/>`];
    if (!s.sketch) for (const head of path.heads) {
      const points = head.map(p => num(p.x) + "," + num(p.y)).join(" ");
      parts.push(`<polyline points="${points}" fill="none" stroke="${esc(s.color)}" stroke-width="${num(s.width)}" stroke-linecap="round" stroke-linejoin="round"${see}/>`);
    }
    const b = path.label;
    if (b && s.connector.label) {
      const w = b.maxX - b.minX, h = b.maxY - b.minY;
      const ctx = measureCtx();
      ctx.font = labelFont(s, path.fontSize);
      const len = Math.min(w - path.fontSize, ctx.measureText(s.connector.label).width);
      parts.push(`<g${see}><rect x="${num(b.minX)}" y="${num(b.minY)}" width="${num(w)}" height="${num(h)}" rx="${num(h/2)}" fill="${labelPaper()}" stroke="${esc(s.color)}" stroke-width="1.3"/>` +
        `<text x="${num(b.minX + w/2)}" y="${num(b.minY + h/2)}" text-anchor="middle" dominant-baseline="central" ${labelAttrs(s, path.fontSize)} fill="${labelInk()}" textLength="${num(len)}" lengthAdjust="spacingAndGlyphs">${esc(s.connector.label)}</text></g>`);
    }
    return parts.join("");
  }
  let label = "";
  if (s.label) {
    const ctx = measureCtx();
    const layout = measuredLabel(ctx,s);
    ctx.font = labelFont(s, layout.size);
    label = layout.lines.map((text,i)=>{
      const length = Math.min(layout.width,ctx.measureText(text).width);
      return text ? `<text x="${num(layout.x)}" y="${num(layout.top+i*layout.step)}" text-anchor="middle" dominant-baseline="central" ${labelAttrs(s, layout.size)} fill="${esc(labelColor(s))}" textLength="${num(length)}" lengthAdjust="spacingAndGlyphs"${see}>${esc(text)}</text>` : "";
    }).join("");
  }
  const shadow = shadowSvg(s, see);
  if (s.sketch) return shadow + sketchSvg(s, dash, see) + label;
  const loops = s.kind === "rect" ? undefined : shapeLoops(s);
  if (loops) return shadow + `<path d="${loops.map(l => "M" + l.map(p => num(p.x) + " " + num(p.y)).join("L") + "Z").join("")}" ${fill} ${line}/>` + label;
  if (s.kind === "rect") {
    const r = cornerRadius(s);
    return shadow + `<rect x="${num(minX)}" y="${num(minY)}" width="${num(w)}" height="${num(h)}" rx="${num(r)}" ${fill} ${line}/>` + label;
  }
  if (s.kind === "ellipse") return shadow + `<ellipse cx="${num(minX + w / 2)}" cy="${num(minY + h / 2)}" rx="${num(w / 2)}" ry="${num(h / 2)}" ${fill} ${line}/>` + label;
  let d = `M${num(s.x1)} ${num(s.y1)}L${num(s.x2)} ${num(s.y2)}`;
  if (s.kind === "arrow") {
    const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
    const len = Math.min(Math.max(10, s.width * 4), Math.hypot(s.x2 - s.x1, s.y2 - s.y1) * 0.6);
    for (const a of [-0.45, 0.45]) d += `M${num(s.x2)} ${num(s.y2)}L${num(s.x2 - len * Math.cos(ang + a))} ${num(s.y2 - len * Math.sin(ang + a))}`;
  }
  return `<path d="${d}" fill="none" ${line}/>`;
}

/** drawShadow, as SVG: the blurred shape, clipped to what is around it. */
function shadowSvg(s: ShapeItem, see: string): string {
  const depth = shadowDepth(s);
  if (!depth) return "";
  const { cx, cy, w, h } = localBox(s), pad = depth * 3.5;
  const x = num(-pad), y = x, wide = num(w + pad * 2), tall = num(h + pad * 2);
  const edge = shadowEdge(s), by = shadowOffset(s, depth), id = esc(s.id);
  const [, rgb, alpha] = /^rgba\((.*), ([\d.]+)\)$/.exec(shadowColor())!;
  return `<g transform="translate(${num(cx - w / 2)} ${num(cy - h / 2)})"><clipPath id="shadow-clip-${id}"><path clip-rule="evenodd" d="M${x} ${y}h${wide}v${tall}h-${wide}Z${edge}"/></clipPath>` +
    `<filter id="shadow-blur-${id}" filterUnits="userSpaceOnUse" x="${x}" y="${y}" width="${wide}" height="${tall}"><feGaussianBlur stdDeviation="${num(depth)}"/></filter>` +
    `<g clip-path="url(#shadow-clip-${id})"${see}><g filter="url(#shadow-blur-${id})"><path transform="translate(${num(by.x)} ${num(by.y)})" d="${edge}" fill="rgb(${rgb})" fill-opacity="${alpha}"/></g></g></g>`;
}

/** The same paths the canvas draws, so an SVG wobbles exactly like the board. */
function sketchSvg(s: ShapeItem, dash: number[], see: string): string {
  const h = handDrawn(s);
  const dashes = dash.length ? ` stroke-dasharray="${dash.map(num).join(" ")}"` : "";
  return `<g transform="translate(${num(h.x)} ${num(h.y)})" fill="none" stroke="${esc(s.color)}" stroke-width="${num(s.width)}" stroke-linecap="round" stroke-linejoin="round"${see}>` +
    (h.body ? `<path d="${h.body}" fill="${s.paint}" stroke="none"/>` : "") +
    (h.shade ? `<path d="${h.shade}" stroke="${esc(s.paint ?? s.color)}" stroke-width="${num(h.shadeWidth)}" stroke-opacity="${h.shadeAlpha}"/>` : "") +
    `<path d="${h.line}"${dashes}/>` + (h.heads ? `<path d="${h.heads}"/>` : "") + "</g>";
}

function labelAttrs(s: ShapeItem, size: number): string {
  const [, weight, px, family] = /^(\d+) ([\d.e-]+)px (.*)$/.exec(labelFont(s, size))!;
  return `font-family="${esc(family)}" font-weight="${weight}" font-size="${num(Number(px))}"`;
}

let measure: CanvasRenderingContext2D | null = null;
const measureCtx = () => (measure ??= document.createElement("canvas").getContext("2d")!);

function noteSvg(n: NoteItem, clipId: string, assets: Record<string,string>): string {
  const pad = notePadding(n);
  const photo = n.photo && assets[n.photo] && photoHeight(n,pad) > 0
    ? `<image x="${num(n.x+pad)}" y="${num(n.y+pad)}" width="${num(n.w-2*pad)}" height="${num(photoHeight(n,pad))}" preserveAspectRatio="xMidYMid meet" href="data:${assetMime(n.photo)};base64,${assets[n.photo]}"/>` : "";
  const r = Math.min(6, n.w / 2, n.h / 2);
  const count = n[branchState] ?? 0;
  const radius = n.fontSize * 0.55;
  const badge = count > 0
    ? `<rect x="${num(n.x + n.w - 4 * radius)}" y="${num(n.y + n.h - 2 * radius)}" width="${num(4 * radius)}" height="${num(2 * radius)}" rx="${num(radius)}" fill="#423562"/>` +
      `<text x="${num(n.x + n.w - 2 * radius)}" y="${num(n.y + n.h - radius)}" text-anchor="middle" dominant-baseline="central" fill="#fff" font-family="sans-serif" font-weight="bold" font-size="${num(1.25 * radius)}">+${count}</text>`
    : "";
  let text = "";
  if (n.text) {
    const { rows, progress, left, box } = noteLayout(measureCtx(), n);
    for (const row of rows) {
      if (row.y > n.y + n.h) break;
      const mid = row.y + .55 * n.fontSize;
      if (row.mark === "•") {
        text += `<circle cx="${num(left + box / 2)}" cy="${num(mid)}" r="${num(box * .18)}"/>`;
      } else if (row.mark) {
        const paint = row.done ? 'fill="#514379"' : `fill="none" stroke="#514379" stroke-width="${num(box * .1)}"`;
        text += `<rect x="${num(left)}" y="${num(mid - box / 2)}" width="${num(box)}" height="${num(box)}" rx="${num(box * .19)}" ${paint}/>`;
        if (row.done) {
          const tick = `M${num(left + box * .22)} ${num(mid)} L${num(left + box * .43)} ${num(mid + box * .2)} L${num(left + box * .79)} ${num(mid - box * .21)}`;
          text += `<path d="${tick}" fill="none" stroke="#fff" stroke-width="${num(box * .13)}" stroke-linecap="round" stroke-linejoin="round"/>`;
        }
      }
      const strike = row.done ? ' text-decoration="line-through"' : "";
      text += `<text x="${num(row.x)}" y="${num(row.y)}" dominant-baseline="text-before-edge" xml:space="preserve"${strike}>${esc(row.text)}</text>`;
    }
    if (progress) {
      text += `<text x="${num(progress.x)}" y="${num(progress.y)}" dominant-baseline="text-before-edge" fill="#514379" font-family="sans-serif" font-weight="bold" font-size="${num(progress.size)}">${progress.text}</text>`;
    }
  }
  return (
    `<g><clipPath id="${clipId}"><rect x="${num(n.x)}" y="${num(n.y)}" width="${num(n.w)}" height="${num(n.h)}" rx="${num(r)}"/></clipPath>` +
    `<rect x="${num(n.x)}" y="${num(n.y)}" width="${num(n.w)}" height="${num(n.h)}" rx="${num(r)}" fill="${noteFill(n)}" filter="url(#note-shadow)"/>` +
    `<g clip-path="url(#${clipId})"><rect x="${num(n.x)}" y="${num(n.y)}" width="${num(n.w)}" height="${num(Math.min(n.topic ? 5 : 10, n.h * 0.12))}" fill="${n.topic ? branchInk(n.color) : "#000"}" fill-opacity="${n.topic ? 1 : 0.045}"/>` +
    photo + `<g fill="#3a342e" font-family="${esc(NOTE_FONT)}" font-size="${num(n.fontSize)}">${text}</g>${badge}</g></g>`
  );
}

function textSvg(t: TextItem): string {
  if (!t.text) return "";
  const equation = equationOf(t);
  if (equation && equation !== "wait") return equationSvg(t, equation);
  const lines = textLines(measureCtx(), t);
  const align = t.align ?? "left";
  const anchor = align === "center" ? "middle" : align === "right" ? "end" : "start";
  const x = align === "center" ? t.x + t.w / 2 : align === "right" ? t.x + t.w : t.x;
  const lh = t.fontSize * TEXT_LINE;
  const written = handText(measureCtx(), t);
  if (written) return handSvg(t, written);
  if (t.marks) return piecesSvg(t);
  let body = "";
  lines.forEach((line, i) => {
    const y = t.y + (lh - t.fontSize) / 2 + i * lh;
    body += `<text x="${num(x)}" y="${num(y)}" dominant-baseline="text-before-edge" xml:space="preserve">${esc(line)}</text>`;
  });
  const style = `${t.bold ? ` font-weight="700"` : ""}${t.italic ? ` font-style="italic"` : ""}`;
  return `<g fill="${esc(t.color)}" font-family="${esc(textFamily(t))}" font-size="${num(t.fontSize)}" text-anchor="${anchor}"${style}>${body}</g>`;
}

/** Text with styled parts: one element per piece, over its highlights. */
function piecesSvg(t: TextItem): string {
  const lines = textPieces(measureCtx(), t);
  const lh = t.fontSize * TEXT_LINE;
  let body = highlightSvg(t, lines);
  lines.forEach(({ pieces, width }, i) => {
    const y = t.y + (lh - t.fontSize) / 2 + i * lh;
    for (const p of pieces) {
      const look = `${p.bold ? ` font-weight="700"` : ""}${p.italic ? ` font-style="italic"` : ""}`;
      body += `<text x="${num(lineLeft(t, width) + p.x)}" y="${num(y)}" dominant-baseline="text-before-edge" xml:space="preserve" fill="${esc(p.color)}"${look}>${esc(p.text)}</text>`;
    }
  });
  return `<g font-family="${esc(textFamily(t))}" font-size="${num(t.fontSize)}">${body}</g>`;
}

function highlightSvg(t: TextItem, lines: Parameters<typeof highlights>[2]): string {
  return highlights(measureCtx(), t, lines)
    .map(({ x, y, w, h, color }) => `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" fill="${esc(color)}"/>`).join("");
}

/** Text in a handwriting font: outlines, so it looks the same without the font. */
function handSvg(t: TextItem, lines: HandLine[]): string {
  const lh = t.fontSize * TEXT_LINE;
  let words = "";
  // One path for each style, or a single one for the whole box.
  const inks = new Map<string, { d: string; color: string; bold: boolean }>();
  lines.forEach((line, i) => {
    const left = lineLeft(t, line.width);
    const base = t.y + (lh - t.fontSize) / 2 + i * lh + (ASCENT / EM) * t.fontSize;
    for (const p of line.pieces) {
      const [a, b, c, e, x, y] = p.matrix;
      const { bold, italic, color } = p.style ?? { bold: !!t.bold, italic: !!t.italic, color: t.color };
      const look = `${bold ? ` font-weight="700"` : ""}${italic ? ` font-style="italic"` : ""}`;
      const ink = inks.get(color + bold) ?? { d: "", color, bold };
      inks.set(color + bold, ink);
      if (p.text) words += `<text fill="${esc(color)}"${look} transform="matrix(${[a, b, c, e].map((n) => +n.toFixed(4)).join(" ")} ${num(left + x)} ${num(base + y)})" xml:space="preserve">${esc(p.text)}</text>`;
      else for (const o of p.outlines!) ink.d += outlineSvg(o.map(([px, py]) => [a * px + c * py + left + x, b * px + e * py + base + y]));
    }
  });
  const paths = [...inks.values()].map(({ d, color, bold }) =>
    `<path d="${d}" fill="${esc(color)}"${bold ? ` stroke="${esc(color)}" stroke-width="${num(BOLD * t.fontSize)}" stroke-linejoin="round"` : ""}/>`).join("");
  const behind = highlightSvg(t, lines.map((l) => ({ pieces: l.backs ?? [], width: l.width })));
  return `<g role="img" aria-label="${esc(t.text)}">${behind}${paths}` +
    `${words && `<g font-family="${esc(textFamily(t))}" font-size="${num(t.fontSize)}">${words}</g>`}</g>`;
}

function imageSvg(im: ImageItem, assets: Record<string, string>): string {
  const b64 = assets[im.src];
  if (!b64) {
    return `<rect x="${num(im.x)}" y="${num(im.y)}" width="${num(im.w)}" height="${num(im.h)}" fill="#d9435a" fill-opacity="0.06" stroke="#d9435a" stroke-opacity="0.5"/>`;
  }
  const see = im.opacity !== undefined && im.opacity < 1 ? ` opacity="${num(im.opacity)}"` : "";
  const cx = im.x + im.w / 2;
  const cy = im.y + im.h / 2;
  const flip = im.flipX || im.flipY ? ` transform="translate(${num(cx)} ${num(cy)}) scale(${im.flipX ? -1 : 1} ${im.flipY ? -1 : 1}) translate(${num(-cx)} ${num(-cy)})"` : "";
  return `<image x="${num(im.x)}" y="${num(im.y)}" width="${num(im.w)}" height="${num(im.h)}" preserveAspectRatio="none"${flip}${see} href="data:${assetMime(im.src)};base64,${b64}"/>`;
}

/** A link card as SVG: the preview picture cropped to fill its strip, the title and the site, and a real link. */
function linkSvg(c: LinkItem, assets: Record<string, string>, clipId: string): string {
  const s = c.w / CARD_W;
  const r = Math.min(12 * s, c.w / 4, c.h / 4);
  const textH = Math.min(c.h, CARD_TEXT_H * s);
  const ph = c.preview ? c.h - textH : 0;
  const b64 = c.preview ? assets[c.preview] : undefined;
  const pad = 14 * s;
  const titleSize = 15 * s;
  const metaSize = 12 * s;
  const ctx = measureCtx();
  ctx.font = `600 ${titleSize}px ${TEXT_FONT}`;
  const title = clampLines(ctx, c.title, c.w - pad * 2, 2)
    .map((line, i) => `<text x="${num(c.x + pad)}" y="${num(c.y + ph + pad * 0.85 + i * titleSize * 1.25)}" dominant-baseline="text-before-edge" xml:space="preserve">${esc(line)}</text>`)
    .join("");
  ctx.font = `${metaSize}px ${TEXT_FONT}`;
  const meta = clampLines(ctx, c.by ? `${siteName(c.url)} · ${c.by}` : siteName(c.url), c.w - pad * 2, 1)[0] ?? "";
  const picture =
    ph > 0
      ? b64
        ? `<image x="${num(c.x)}" y="${num(c.y)}" width="${num(c.w)}" height="${num(ph)}" preserveAspectRatio="xMidYMid slice" href="data:${assetMime(c.preview!)};base64,${b64}"/>`
        : `<rect x="${num(c.x)}" y="${num(c.y)}" width="${num(c.w)}" height="${num(ph)}" fill="#ece6dc"/>`
      : "";
  return (
    `<a href="${esc(c.url)}"><g><clipPath id="${clipId}"><rect x="${num(c.x)}" y="${num(c.y)}" width="${num(c.w)}" height="${num(c.h)}" rx="${num(r)}"/></clipPath>` +
    `<rect x="${num(c.x)}" y="${num(c.y)}" width="${num(c.w)}" height="${num(c.h)}" rx="${num(r)}" fill="#ffffff" filter="url(#note-shadow)"/>` +
    `<g clip-path="url(#${clipId})">${picture}` +
    `<g fill="#26262e" font-family="${esc(TEXT_FONT)}" font-size="${num(titleSize)}" font-weight="600">${title}</g>` +
    `<text x="${num(c.x + pad)}" y="${num(c.y + c.h - pad * 0.8 - metaSize)}" dominant-baseline="text-before-edge" fill="#8a7f74" font-family="${esc(TEXT_FONT)}" font-size="${num(metaSize)}" xml:space="preserve">${esc(meta)}</text></g>` +
    `<rect x="${num(c.x)}" y="${num(c.y)}" width="${num(c.w)}" height="${num(c.h)}" rx="${num(r)}" fill="none" stroke="#3c2d1e" stroke-opacity="0.14" stroke-width="${num(Math.max(0.5 * s, 0.5))}"/></g></a>`
  );
}

/**
 * A standalone SVG of `items` covering `bbox`, one SVG unit per board unit. Pictures are
 * embedded, and so are the text's fonts when `fontCss` holds their @font-face rules.
 */
export function buildSvg(items: readonly Item[], bbox: BBox, background: string | null, assets: Record<string, string>, fontCss = "", baked = new Map<Item, string>(), paper = background ?? PAPER): string {
  drawOn(paper);
  const w = Math.max(1, bbox.maxX - bbox.minX);
  const h = Math.max(1, bbox.maxY - bbox.minY);
  const parts: string[] = [];
  for (const { d, color, width } of mapLinks(items, onNight())) {
    parts.push(`<path d="${d}" stroke="${color}" stroke-width="${num(width)}" fill="none"/>`);
  }
  let clip = 0;
  for (const it of onNight() ? writingOnTop(items) : items) {
    if (!forOutput(it)) continue;
    const before = parts.length;
    if (needsBaking(it)) {
      const image = baked.get(it);
      if (image) parts.push(image);
    } else if (it.type === "stroke") parts.push(strokeSvg(it));
    else if (it.type === "shape") parts.push(turned(it, shapeSvg(it)));
    else if (it.type === "note") parts.push(turned(it, noteSvg(it, `note-clip-${clip++}`, assets)));
    else if (it.type === "text") parts.push(turned(it, textSvg(it)));
    else if (it.type === "table") {
      // The rows as this device draws them, like the board and the other formats.
      const fitted = fitTable(measureCtx(), it);
      parts.push(turned(fitted, tableSvg(measureCtx(), fitted, `table-clip-${clip++}`, shapeSvg)));
    }
    else if (it.type === "link") parts.push(turned(it, linkSvg(it, assets, `link-clip-${clip++}`)));
    else if(it.type==="image")parts.push(turned(it, imageSvg(it, assets)));
    // A note, text box, picture or shape with a link stays clickable in the SVG.
    if (it.type !== "stroke" && it.type !== "link" && it.link && parts.length > before && parts[before]) parts[before] = `<a href="${esc(it.link)}">${parts[before]}</a>`;
  }
  const bg = background ? `<rect x="${num(bbox.minX)}" y="${num(bbox.minY)}" width="${num(w)}" height="${num(h)}" fill="${background}"/>` : "";
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(w)}" height="${num(h)}" viewBox="${num(bbox.minX)} ${num(bbox.minY)} ${num(w)} ${num(h)}">\n` +
    `<title>Whitey board</title>\n` +
    `<defs>${fontCss ? `<style>\n${fontCss}\n</style>` : ""}<filter id="note-shadow" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="rgb(70,50,20)" flood-opacity="0.16"/></filter></defs>\n` +
    `${bg}\n${parts.join("\n")}\n</svg>\n`
  );
}
