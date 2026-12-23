// Turns the brush files she picks into brushes Whitey can paint with: decodes the
// tips, makes them see-through squares, and stores them next to her pictures.

import { BrushFileError, coverageOf, measureLine, readBrushFile, squareTip, toneGrain, type Coverage, type FoundBrush } from "../model/brush-files";
import { cleanBrush, cleanBrushName, rng, stampsAlong, type MyBrush, type TipBrush } from "../model/brushes";
import { canvasBlob } from "../render/canvas-blob";
import type { AssetStore } from "./assets";

const TIP_PX = 512;

/** A brush from a file, ready to look at but not saved yet. */
export interface ReadyBrush {
  name: string;
  tip: HTMLCanvasElement;
  grain?: HTMLCanvasElement;
  look: Omit<TipBrush, "tip" | "grain">;
  /** Painted with a tip or texture of Whitey's own. */
  standIn?: true;
}

function toCanvas(c: Coverage, max = TIP_PX): HTMLCanvasElement {
  const full = document.createElement("canvas");
  full.width = c.w;
  full.height = c.h;
  const ctx = full.getContext("2d")!;
  const image = ctx.createImageData(c.w, c.h);
  for (let i = 0; i < c.data.length; i++) image.data[i * 4 + 3] = c.data[i];
  ctx.putImageData(image, 0, 0);
  const k = max / Math.max(c.w, c.h);
  if (k >= 1) return full;
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(c.w * k));
  small.height = Math.max(1, Math.round(c.h * k));
  const s = small.getContext("2d")!;
  s.imageSmoothingQuality = "high";
  s.drawImage(full, 0, 0, small.width, small.height);
  return small;
}

/** What paints in a picture, read at no more than `max` pixels a side: going over full-size ones takes seconds. */
async function decode(bytes: Uint8Array | Blob, light: boolean, max = TIP_PX * 2): Promise<Coverage> {
  const bitmap = await createImageBitmap(bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart]));
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return coverageOf(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, light);
}

/** Several turned copies in one tip, for brushes that stamp their shape many times on one spot. */
function withCopies(tip: HTMLCanvasElement, copies: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = tip.width;
  const ctx = canvas.getContext("2d")!;
  const mid = tip.width / 2, rand = rng(copies * 131);
  for (let i = 0; i < copies; i++) {
    ctx.setTransform(1, 0, 0, 1, mid, mid);
    ctx.rotate(i ? rand() * Math.PI * 2 : 0);
    ctx.drawImage(tip, -mid, -mid);
  }
  return canvas;
}

/** Of a preview 324 pixels high, what one pen width comes to. Measured on a public-domain set. */
const PREVIEW_WIDTH = 15;

/** Width and thinning ends that make our line look like the one in the file's own preview. */
async function likePreview(tip: HTMLCanvasElement, look: Omit<TipBrush, "tip" | "grain">, preview: Uint8Array): Promise<Partial<TipBrush>> {
  const picture = await decode(preview, false, 2048);
  const wanted = measureLine(picture);
  // A preview with a filled background says nothing about the line.
  if (!wanted || wanted.widest > picture.h * 0.95) return {};
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 200;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const width = 40;
  for (const s of stampsAlong([80, 100, 0.5, 560, 100, 0.5], width, false, { ...look, ends: undefined, size: undefined })) {
    ctx.setTransform(1, 0, 0, 1, s.x, s.y);
    ctx.rotate(s.angle);
    ctx.globalAlpha = s.flow;
    ctx.drawImage(tip, -s.size / 2, -s.size / 2, s.size, s.size);
  }
  const ours = measureLine(coverageOf(ctx.getImageData(0, 0, 640, 200).data, 640, 200, false));
  const ends = wanted.ends.map((e) => Math.min(6, e / wanted.widest)) as [number, number];
  if (!ours) return { ends };
  return { ends, size: Math.min(18, Math.max(0.6, (wanted.widest * 324) / picture.h / PREVIEW_WIDTH / (ours.widest / width))) };
}

async function ready(b: FoundBrush): Promise<ReadyBrush | null> {
  const square = squareTip(b.tip instanceof Uint8Array ? await decode(b.tip, true) : b.tip);
  if (!square) return null;
  const { tip: _t, grain, name, tone, copies, preview, standIn, ...raw } = b;
  let tip = toCanvas(square);
  if (copies && copies > 1) tip = withCopies(tip, copies);
  let texture: HTMLCanvasElement | undefined;
  // A brush without its texture still paints.
  if (grain) try { {
    const paper = grain instanceof Uint8Array ? await decode(grain, true, TIP_PX) : grain;
    texture = toCanvas(tone ? toneGrain(paper, tone) : paper);
  } } catch { /* unreadable texture */ }
  const clean = (settings: object) => {
    const { tip: _x, grain: _g, ...look } = cleanBrush({ ...settings, tip: `${"0".repeat(64)}.png` }) as TipBrush;
    return look;
  };
  let look = clean(raw);
  // Brushes whose preview can't be read keep the settings in the file.
  if (preview) try { look = clean({ ...look, ...(await likePreview(tip, look, preview)) }); } catch { /* unreadable preview */ }
  return { name, tip, ...(standIn ? { standIn } : {}), ...(texture ? { grain: texture } : {}), look };
}

/** Everything usable in the picked files, with a line for each file that had a problem. */
export async function openBrushFiles(files: readonly File[]): Promise<{ brushes: ReadyBrush[]; skipped: number; problems: string[] }> {
  const brushes: ReadyBrush[] = [];
  const problems: string[] = [];
  let skipped = 0;
  for (const f of files) {
    try {
      if (f.size > 300 * 1024 * 1024) throw new BrushFileError("The file is too large.");
      const bytes = new Uint8Array(await f.arrayBuffer());
      const picture = /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif)$/i.test(f.name);
      if (picture) {
        const tip = squareTip(await decode(f, false));
        if (!tip) throw new BrushFileError("The picture is empty.");
        brushes.push({ name: cleanBrushName(f.name.replace(/\.\w+$/, "")) || "My brush", tip: toCanvas(tip), look: { spacing: 0.15 } });
        continue;
      }
      const found = await readBrushFile(bytes, f.name);
      skipped += found.skipped;
      for (const b of found.brushes) {
        const r = await ready(b).catch(() => null);
        if (r) brushes.push(r);
        else skipped++;
      }
    } catch (err) {
      console.warn("brush file not read", f.name, err);
      problems.push(`${f.name}: ${err instanceof BrushFileError ? err.message : "Whitey couldn't read this file."}`);
    }
  }
  return { brushes, skipped, problems };
}

async function store(canvas: HTMLCanvasElement, assets: AssetStore): Promise<string> {
  const blob = await canvasBlob(canvas, "image/png");
  if (!blob) throw new Error("The brush tip could not be saved.");
  return (await assets.add(blob)).name;
}

/** Save the ones she ticked. */
export async function saveBrushes(picked: readonly ReadyBrush[], assets: AssetStore): Promise<MyBrush[]> {
  const out: MyBrush[] = [];
  for (const b of picked)
    out.push({ name: b.name, brush: { tip: await store(b.tip, assets), ...(b.grain ? { grain: await store(b.grain, assets) } : {}), ...b.look } });
  return out;
}
