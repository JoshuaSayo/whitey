// Turns the brush files she picks into brushes Whitey can paint with: decodes the
// tips, makes them see-through squares, and stores them next to her pictures.

import { BrushFileError, coverageOf, readBrushFile, squareTip, type Coverage, type FoundBrush } from "../model/brush-files";
import { cleanBrush, cleanBrushName, type MyBrush, type TipBrush } from "../model/brushes";
import { canvasBlob } from "../render/canvas-blob";
import type { AssetStore } from "./assets";

const TIP_PX = 512;

/** A brush from a file, ready to look at but not saved yet. */
export interface ReadyBrush {
  name: string;
  tip: HTMLCanvasElement;
  grain?: HTMLCanvasElement;
  look: Omit<TipBrush, "tip" | "grain">;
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

async function ready(b: FoundBrush): Promise<ReadyBrush | null> {
  const tip = squareTip(b.tip instanceof Uint8Array ? await decode(b.tip, true) : b.tip);
  if (!tip) return null;
  const { tip: _t, grain, name, ...raw } = b;
  let texture: HTMLCanvasElement | undefined;
  // A brush without its texture still paints.
  if (grain) try { texture = toCanvas(await decode(grain, true, TIP_PX)); } catch { /* unreadable texture */ }
  const { tip: _x, grain: _g, ...look } = cleanBrush({ ...raw, tip: `${"0".repeat(64)}.png` }) as TipBrush;
  return { name, tip: toCanvas(tip), ...(texture ? { grain: texture } : {}), look };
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
