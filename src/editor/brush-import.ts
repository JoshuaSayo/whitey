// Turns the brush files she picks into brushes Whitey can paint with: decodes the
// tips, makes them see-through squares, and stores them next to her pictures.

import { BrushFileError, coverageOf, measureLine, readBrushFile, squareTip, toneGrain, type Coverage, type FoundBrush } from "../model/brush-files";
import { cleanBrush, cleanBrushName, MAX_ENDS, rng, stampsAlong, type MyBrush, type TipBrush } from "../model/brushes";
import { canvasBlob } from "../render/canvas-blob";
import type { AssetStore } from "./assets";

const TIP_PX = 512;

/** A brush from a file, ready to look at but not saved yet. */
export interface ReadyBrush {
  name: string;
  tip: HTMLCanvasElement;
  grain?: HTMLCanvasElement;
  /** The tip as the file has it, when `tip` holds several copies. */
  plain?: HTMLCanvasElement;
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

/** Width, thinning ends and darkness that make our line look like the one in the file's own preview. */
async function likePreview(
  tip: HTMLCanvasElement, texture: HTMLCanvasElement | undefined, look: Omit<TipBrush, "tip" | "grain">, preview: Uint8Array,
): Promise<{ look: Partial<TipBrush>; dark: number; crisp?: number }> {
  const picture = await decode(preview, false, 2048);
  const wanted = measureLine(picture);
  // A preview with a filled background says nothing about the line.
  if (!wanted || wanted.widest > picture.h * 0.95) return { look: {}, dark: 1 };
  // The same line in our stamps: as long for its width, on a small canvas.
  const width = 24;
  const long = Math.min(60, Math.max(8, wanted.long / wanted.widest)) * width;
  const small = document.createElement("canvas");
  small.width = small.height = 64;
  const s = small.getContext("2d")!;
  s.imageSmoothingQuality = "high";
  s.drawImage(tip, 0, 0, 64, 64);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(long) + width * 6;
  canvas.height = width * 6;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const painted = (ends: [number, number]) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const y = canvas.height / 2;
    for (const st of stampsAlong([width * 3, y, 0.5, width * 3 + long, y, 0.5], width, false, { ...look, ends, size: undefined })) {
      ctx.setTransform(1, 0, 0, 1, st.x, st.y);
      ctx.rotate(st.angle);
      ctx.globalAlpha = st.flow;
      ctx.drawImage(small, -st.size / 2, -st.size / 2, st.size, st.size);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    if (texture) {
      const k = (width * (look.grainSize ?? 2.5)) / texture.width;
      const paper = ctx.createPattern(texture, "repeat")!;
      paper.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "source-over";
    }
    return measureLine(coverageOf(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, false));
  };
  const aim = wanted.ends.map((e) => e / wanted.widest);
  let ends = aim.map((e) => Math.min(MAX_ENDS, e / 0.86)) as [number, number];
  let ours = painted(ends);
  // Scatter and a soft tip change where a line looks full, so correct once by what came out.
  if (ours) {
    const got = ours.ends.map((e) => e / ours!.widest);
    ends = ends.map((e, i) => Math.min(MAX_ENDS, Math.max(0, e + aim[i] - got[i]))) as [number, number];
    ours = painted(ends) ?? ours;
  }
  if (!ours) return { look: { ends }, dark: 1 };
  return {
    look: { ends, size: Math.min(18, Math.max(0.6, (wanted.widest * 324) / picture.h / PREVIEW_WIDTH / (ours.widest / width))) },
    dark: wanted.dark / Math.max(0.05, ours.dark),
    crisp: wanted.crisp,
  };
}

/** The paper texture made fainter or stronger, which does the same to the line. Without one, a plain sheet.
 * A line of separate marks gets wider gaps instead of a paler gray. */
function shaded(texture: HTMLCanvasElement | undefined, dark: number, crisp = 0, grainSize = 2.5): HTMLCanvasElement | undefined {
  // Small differences in a brush without texture are gaps between its marks, not see-through paint.
  if (texture ? Math.abs(dark - 1) < 0.05 : dark > 0.8) return texture;
  const k = Math.min(1.6, Math.max(0.2, dark));
  if (!texture) return toCanvas({ w: 8, h: 8, data: new Uint8Array(64).fill(255 * k) });
  const image = texture.getContext("2d")!.getImageData(0, 0, texture.width, texture.height);
  const data = new Uint8Array(texture.width * texture.height);
  // Only when a lot has to go: a line that is about right, or too pale, has its gaps from the tip already.
  if (crisp > 0.4 && k < 0.7) {
    // Marks a tenth of the line wide, or they blur into gray at the size a line is drawn.
    const { width: w, height: h } = texture, reach = Math.max(1, Math.round(w / (grainSize * 12)));
    let marks = Float32Array.from(data, (_, i) => image.data[i * 4 + 3]);
    const ink = marks.reduce((sum, v) => sum + v, 0) / 255;
    for (const step of [1, w]) {
      const from = marks;
      marks = from.map((_, i) => {
        const x = i % w, y = (i - x) / w;
        let sum = 0;
        for (let j = -reach; j <= reach; j++) sum += step === 1 ? from[y * w + ((x + j + w) % w)] : from[((y + j + h) % h) * w + x];
        return sum / (reach * 2 + 1);
      });
    }
    // The strongest marks that add up to the wanted ink stay, the rest is gap.
    const order = marks.slice().sort(), cut = order[Math.max(0, Math.floor(order.length - ink * k))];
    const spread = order[Math.floor(order.length * 0.84)] - order[Math.floor(order.length * 0.16)] || 1;
    for (let i = 0; i < data.length; i++) data[i] = Math.min(255, Math.max(0, ((marks[i] - cut) / spread) * 1000 + 128));
  } else for (let i = 0; i < data.length; i++) data[i] = Math.min(255, image.data[i * 4 + 3] * k);
  return toCanvas({ w: texture.width, h: texture.height, data });
}

/** Whether two pictures of a tip show the same shape. */
export function sameTip(a: CanvasImageSource, b: CanvasImageSource): boolean {
  const [p, q] = [a, b].map((pic) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(pic, 0, 0, 32, 32);
    return ctx.getImageData(0, 0, 32, 32).data;
  });
  let off = 0;
  for (let i = 3; i < p.length; i += 4) off += Math.abs(p[i] - q[i]);
  return off / 1024 < 10;
}

async function ready(b: FoundBrush): Promise<ReadyBrush | null> {
  const square = squareTip(b.tip instanceof Uint8Array ? await decode(b.tip, true) : b.tip);
  if (!square) return null;
  const { tip: _t, grain, name, tone, copies, preview, standIn, ...raw } = b;
  let tip = toCanvas(square);
  const plain = tip;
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
  if (preview) try {
    const like = await likePreview(tip, texture, look, preview);
    look = clean({ ...look, ...like.look });
    texture = shaded(texture, like.dark, like.crisp, look.grainSize);
  } catch { /* unreadable preview */ }
  return { name, tip, ...(plain !== tip ? { plain } : {}), ...(standIn ? { standIn } : {}), ...(texture ? { grain: texture } : {}), look };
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
