// Turns the brush files she picks into brushes Whitey can paint with: decodes the
// tips, makes them see-through squares, and stores them next to her pictures.

import { BrushFileError, coverageOf, evened, lineMarks, lineRim, lineTones, matchTones, measureLine, readBrushFile, squareTip, taperOff, toneGrain, tonesOff, type Coverage, type FoundBrush, type LineShape } from "../model/brush-files";
import { cleanBrush, cleanBrushName, MAX_ENDS, MIN_SPACING, rng, stampsAlong, type MyBrush, type TipBrush } from "../model/brushes";
import { canvasBlob } from "../render/canvas-blob";
import type { AssetStore } from "./assets";

const TIP_PX = 512;

/** A brush from a file, ready to look at but not saved yet. */
export interface ReadyBrush {
  name: string;
  tip: HTMLCanvasElement;
  /** Every tip that importing this brush can end in, now or in an earlier version, to know it again. */
  tips(): HTMLCanvasElement[];
  /** Matches it to its preview, which takes a moment, so only for the ones she picks. */
  finish(): Promise<FinishedBrush>;
  /** Painted with a tip or texture of Whitey's own. */
  standIn?: true;
}

interface FinishedBrush {
  tip: HTMLCanvasElement;
  grain?: HTMLCanvasElement;
  look: Omit<TipBrush, "tip" | "grain">;
}

/** Lets the app draw and answer now and then during long work. */
function breather(): () => Promise<void> | void {
  let since = performance.now();
  return () => {
    if (performance.now() - since < 30) return;
    return new Promise<void>((resolve) => setTimeout(resolve)).then(() => { since = performance.now(); });
  };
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

/** Several turned copies in one tip, for brushes that stamp their shape many times on one spot. `more` times as
 * many, `apart` tips away, for brushes whose stamps are closer together than ours can be. The further apart,
 * the smaller each one is. */
function withCopies(tip: HTMLCanvasElement, copies: number, more = 1, apart = more > 1 ? 0.1 : 0): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = tip.width;
  const ctx = canvas.getContext("2d")!;
  const mid = tip.width / 2, rand = rng(copies * 131);
  const k = 1 / (1 + 2 * apart), place = rng(copies * 17);
  for (let i = 0, far = 0, turn = 0; i < Math.round(copies * more); i++) {
    if (i && i % copies === 0) [far, turn] = [Math.sqrt(place()) * apart * k * tip.width, place() * Math.PI * 2];
    ctx.setTransform(k, 0, 0, k, mid + Math.cos(turn) * far, mid + Math.sin(turn) * far);
    ctx.rotate(i ? rand() * Math.PI * 2 : 0);
    ctx.drawImage(tip, -mid, -mid);
  }
  return canvas;
}

/** Shrinking small marks makes them gray: this gives them their hard edge back. */
function crisper(tip: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = tip, image = tip.getContext("2d")!.getImageData(0, 0, w, h);
  return toCanvas({ w, h, data: Uint8Array.from({ length: w * h }, (_, i) => Math.min(255, Math.max(0, (image.data[i * 4 + 3] - 48) * 2))) });
}

/** Of a preview 324 pixels high, what one pen width comes to. Measured on a public-domain set. */
const PREVIEW_WIDTH = 15;
/** The smallest an imported brush gets, times the pen's width. */
const MIN_LOOK = 0.6;

/** The texture with the scratches and bare paper that the preview's line has. Null when the texture isn't what
 * makes that line lighter. `width` is how wide the pen was in the preview, in pixels. */
function scratched(texture: HTMLCanvasElement, bare: Uint8Array, wanted: Uint8Array, width: number, grainSize = 2.5, whole = false): HTMLCanvasElement | null {
  const mean = (v: Uint8Array) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
  if (wanted.length < 200 || mean(bare) < 230 || mean(wanted) > 230) return null;
  const { width: w, height: h } = texture;
  const image = texture.getContext("2d")!.getImageData(0, 0, w, h);
  const from = new Uint8Array(w * h);
  for (let i = 0; i < from.length; i++) from[i] = image.data[i * 4 + 3];
  // Light and dark patches as wide as the line would hide its scratches.
  if (!whole) from.set(evened({ w, h, data: from }, grainSize * 4).data);
  const toned = (curve: Uint8Array) => toCanvas({ w, h, data: from.map((v) => curve[v]) });
  // Drawn as small as it was in the preview, and like finished strokes: a little larger, then scaled down.
  const spare = 1.2, k = ((width * grainSize) / w) * spare;
  const side = Math.min(256, Math.max(32, Math.ceil(w * k)));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext("2d")!;
  const small = document.createElement("canvas");
  const less = (small.width = small.height = Math.floor(side / spare));
  const s = small.getContext("2d", { willReadFrequently: true })!;
  return toned(matchTones(from, wanted, (curve) => {
    ctx.clearRect(0, 0, side, side);
    const paper = ctx.createPattern(toned(curve), "repeat")!;
    paper.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, side, side);
    s.clearRect(0, 0, less, less);
    s.drawImage(canvas, 0, 0, side / spare, side / spare);
    return coverageOf(s.getImageData(0, 0, less, less).data, less, less, false).data;
  }));
}

type Ends = [number, number];

/** The same tip, fading from halfway out to its rim, where `rim` of the paint is left. */
function softer(tip: HTMLCanvasElement, rim: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = tip.width;
  const ctx = canvas.getContext("2d")!, mid = tip.width / 2;
  const fade = ctx.createRadialGradient(mid, mid, mid / 2, mid, mid, mid);
  for (let i = 0; i <= 8; i++) fade.addColorStop(i / 8, `rgba(0,0,0,${rim ** (i / 8)})`);
  ctx.drawImage(tip, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, tip.width, tip.height);
  return canvas;
}

/** Width, thinning ends and darkness that make our line look like the one in the file's own preview. */
async function likePreview(
  tip: HTMLCanvasElement, texture: HTMLCanvasElement | undefined, look: Omit<TipBrush, "tip" | "grain">, preview: Uint8Array,
  /** The texture before the file's contrast, which can turn fine marks solid. */
  raw = texture,
  /** Denser tips to try. */
  denser: HTMLCanvasElement[] = [],
  /** Tips made of smaller marks, for when ours come out too big. */
  finer: HTMLCanvasElement[] = [],
): Promise<{ look: Partial<TipBrush>; dark: number; texture?: HTMLCanvasElement; tip?: HTMLCanvasElement }> {
  const pause = breather();
  const picture = await decode(preview, false, 2048);
  const wanted = measureLine(picture);
  // A preview with a filled background says nothing about the line.
  if (!wanted || wanted.widest > picture.h * 0.95) return { look: {}, dark: 1 };
  // The same line in our stamps, as big as in the preview: thin parts and faint rims count the same then.
  const unit = (PREVIEW_WIDTH * picture.h) / 324;
  const small = document.createElement("canvas");
  const s = small.getContext("2d")!;
  let inUse = tip;
  const use = (tip: HTMLCanvasElement) => {
    inUse = tip;
    small.width = 0;
  };
  /** As large as drawing takes it, or its marks come out finer than they will on the board. */
  const sized = () => {
    const side = Math.min(512, 2 ** Math.ceil(Math.log2(Math.max(8, width))));
    if (small.width === side) return;
    small.width = small.height = side;
    s.imageSmoothingQuality = "high";
    s.drawImage(inUse, 0, 0, side, side);
  };
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  // As far as a stamp's corner can be from the line, in pens.
  const reach = 0.75 + (look.scatter ?? 0);
  let width = unit, long = unit * 12;
  // Paper that stays still is as big whatever the width turns out to be.
  const still = look.grainSize && look.grainSize * (look.size ?? 1);
  const paperSize = () => (still ? Math.min(40, Math.max(0.2, (still * unit) / width)) : 2.5);
  const inPens = (taper: Ends) => taper.map((e) => Math.min(MAX_ENDS, e / width)) as Ends;
  /** `taper` is how far the ends thin, in pixels. */
  const painted = (taper: Ends, texture?: HTMLCanvasElement, seed = 1) => {
    sized();
    // This also clears it.
    canvas.width = Math.ceil(long + width * reach * 2);
    canvas.height = Math.ceil(width * reach * 2);
    const x = width * reach, y = canvas.height / 2;
    for (const st of stampsAlong([x, y, 0.5, x + long * seed * 0.3, y, 0.5, x + long, y, 0.5], width, false, { ...look, ends: inPens(taper), size: undefined })) {
      ctx.setTransform(1, 0, 0, 1, st.x, st.y);
      ctx.rotate(st.angle);
      ctx.globalAlpha = st.flow;
      ctx.drawImage(small, -st.size / 2, -st.size / 2, st.size, st.size);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    if (texture) {
      const k = (width * paperSize()) / texture.width;
      const paper = ctx.createPattern(texture, "repeat")!;
      paper.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "source-over";
    }
    return coverageOf(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, false);
  };
  const resize = (got: number) => { width = Math.min(18 * unit, Math.max(MIN_LOOK * unit, (width * wanted.widest) / got)); };
  // Scatter makes a line several pens wide.
  resize(measureLine(painted([0, 0]))?.widest ?? width);
  long = wanted.long;
  let taper = wanted.ends.map((e) => e / 0.86) as Ends;
  // Marks fall differently in every line, so look at a few.
  const SEEDS = [1, 1.4, 1.9, 2.3];
  const lines = (taper: Ends, texture?: HTMLCanvasElement) => SEEDS.map((seed) => measureLine(painted(taper, texture, seed))).filter((l) => l !== null);
  const mean = (all: LineShape[], of: (l: LineShape) => number) => all.reduce((sum, l) => sum + of(l), 0) / all.length;
  // Scatter and a soft tip change where a line looks full, so correct by what comes out.
  const fit = async () => {
    for (let i = 0; i < 3; i++) {
      await pause();
      const got = lines(taper);
      if (!got.length) break;
      taper = taper.map((e, k) => Math.max(0, e + wanted.ends[k] - mean(got, (l) => l.ends[k]))) as Ends;
      resize(mean(got, (l) => l.widest));
    }
    // Then longer and shorter ends, for as long as the whole line gets clearly closer.
    const off = (taper: Ends) => lines(taper).reduce((sum, l) => sum + taperOff(l, wanted), 0) || Infinity;
    let least = off(taper);
    for (const by of [1.35, 1.15, 1.06])
      for (const k of [0, 1]) for (const f of [by, 1 / by]) for (let more = true; more;) {
        await pause();
        const next = taper.map((e, i) => (i === k ? Math.min(MAX_ENDS * width, Math.max(1, e) * f) : e)) as Ends;
        const now = off(next);
        more = now < least * 0.95;
        if (more) { least = now; taper = next; }
      }
  };
  await fit();
  let paper = texture;
  const tones = lineTones(picture, wanted), rim = lineRim(picture, wanted), marks = lineMarks(picture, wanted);
  if (texture && raw) {
    const bare = painted(taper), line = measureLine(bare);
    if (line) paper = scratched(raw, lineTones(bare, line), tones, width, paperSize(), !!still) ?? texture;
  }
  const apart = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  /** Size and darkness with the tip in use, and how far its light and dark are from the preview's. */
  const finish = () => {
    const at = width, ours = lines(taper, paper);
    if (ours.length) resize(mean(ours, (l) => l.widest));
    const dark = !ours.length || paper !== texture ? 1 : wanted.dark / Math.max(0.05, mean(ours, (l) => l.dark));
    const toned = shaded(paper, dark);
    // In the middle, at the rim, and from end to end: few stamps meet in the thin ends, so faint ones leave those pale.
    let big = 0;
    const offs = SEEDS.slice(0, 2).map((seed) => {
      const shown = painted(taper, toned, seed), line = measureLine(shown);
      const ours = line && marks ? lineMarks(shown, line) : 0;
      if (ours) big += Math.log2(ours / marks) / 2;
      return line ? tonesOff(lineTones(shown, line), tones) + apart(lineRim(shown, line), rim) + apart(line.filled, wanted.filled) * 255 : Infinity;
    });
    // Twice as big counts as much as a clearly wrong mix of light and dark.
    const done = { width, dark, big, off: offs.reduce((a, b) => a + b, 0) / offs.length + Math.abs(big) * 25 };
    width = at;
    return done;
  };
  let best = { ...finish(), tip };
  // Matching the scratches already took care of the mix.
  if (paper === texture) {
    const compare = async (other: HTMLCanvasElement, clearly = 0.75) => {
      await pause();
      use(other);
      const now = finish();
      if (now.off < best.off * clearly) best = { ...now, tip: other };
    };
    for (const more of denser) await compare(more);
    if (best.big > 0.2) for (const more of finer) await compare(more, 0.9);
    // Strong stamps fill the rim at once. Where they fade, it builds up slowly and leaves a soft edge.
    const strong = best.tip;
    for (const rim of RIMS) await compare(softer(strong, rim));
    use(best.tip);
    if (best.tip !== tip) {
      await fit();
      best = { ...finish(), tip: best.tip };
    }
  }
  width = best.width;
  return {
    look: { ends: inPens(taper), size: width / unit, ...(still ? { grainSize: paperSize() } : {}) },
    dark: best.dark,
    ...(paper !== texture ? { texture: paper } : {}),
    ...(best.tip !== tip ? { tip: best.tip } : {}),
  };
}

/** The paper texture made fainter or stronger, which does the same to the line. Without one, a plain sheet. */
function shaded(texture: HTMLCanvasElement | undefined, dark: number): HTMLCanvasElement | undefined {
  // Small differences in a brush without texture are gaps between its marks, not see-through paint.
  if (texture ? Math.abs(dark - 1) < 0.05 : dark > 0.8) return texture;
  const k = Math.min(1.6, Math.max(0.2, dark));
  if (!texture) return toCanvas({ w: 8, h: 8, data: new Uint8Array(64).fill(255 * k) });
  const image = texture.getContext("2d")!.getImageData(0, 0, texture.width, texture.height);
  const data = new Uint8Array(texture.width * texture.height);
  for (let i = 0; i < data.length; i++) data[i] = Math.min(255, image.data[i * 4 + 3] * k);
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

/** How much paint is left at the rim of the softer tips import tries. */
const RIMS = [0.5, 0.25, 0.12, 0.06];

/** How far apart the marks go in tips with smaller ones, in tips, and how many times as many there are. */
const FINER = [[0.25, 2], [0.5, 4], [0.5, 8]] as const;

async function ready(b: FoundBrush): Promise<ReadyBrush | null> {
  const square = squareTip(b.tip instanceof Uint8Array ? await decode(b.tip, true) : b.tip);
  if (!square) return null;
  const { tip: _t, grain, name, tone, copies, preview, standIn, ...raw } = b;
  const plain = toCanvas(square);
  const tip = copies && copies > 1 ? withCopies(plain, copies) : plain;
  const closer = MIN_SPACING / (raw.spacing || 1);
  const denser = () => (preview && raw.scatter && copies ? [1.5, 2, 3].filter((more) => more <= closer && copies * more <= 48).map((more) => withCopies(plain, copies, more)) : []);
  const clean = (settings: object) => {
    const { tip: _x, grain: _g, ...look } = cleanBrush({ ...settings, tip: `${"0".repeat(64)}.png` }) as TipBrush;
    return look;
  };
  const finer = () => (preview && raw.scatter && raw.spin ? FINER.map(([apart, more]) => crisper(withCopies(plain, 1, (copies ?? 1) * more, apart))) : []);
  return {
    name,
    tip,
    ...(standIn ? { standIn } : {}),
    tips: () => {
      const strong = [tip, ...denser(), ...finer()];
      return [plain, ...strong, ...(preview ? strong.flatMap((t) => RIMS.map((rim) => softer(t, rim))) : [])];
    },
    finish: async () => {
      let texture: HTMLCanvasElement | undefined, untoned: HTMLCanvasElement | undefined;
      // A brush without its texture still paints.
      if (grain) try {
        const paper = grain instanceof Uint8Array ? await decode(grain, true, TIP_PX) : grain;
        texture = toCanvas(tone ? toneGrain(paper, tone) : paper);
        if (tone && preview) untoned = toCanvas(toneGrain(paper, { ...tone, brightness: 0, contrast: 0, depth: 1 }));
      } catch { /* unreadable texture */ }
      let look = clean(raw), best = tip;
      // Brushes whose preview can't be read keep the settings in the file.
      if (preview) try {
        const like = await likePreview(tip, texture, look, preview, untoned, denser(), finer());
        best = like.tip ?? tip;
        look = clean({ ...look, ...like.look });
        texture = like.texture ?? shaded(texture, like.dark);
      } catch { /* unreadable preview */ }
      return { tip: best, ...(texture ? { grain: texture } : {}), look };
    },
  };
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
        const tip = await decode(f, false);
        if (!squareTip(tip)) throw new BrushFileError("The picture is empty.");
        const r = await ready({ name: cleanBrushName(f.name.replace(/\.\w+$/, "")) || "My brush", tip, spacing: 0.15 });
        if (r) brushes.push(r);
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

/** Save the ones she ticked. `before` hears which one is next and can call the rest off. */
export async function saveBrushes(picked: readonly ReadyBrush[], assets: AssetStore, before: (n: number) => boolean = () => true): Promise<MyBrush[] | null> {
  const out: MyBrush[] = [];
  for (const [n, b] of picked.entries()) {
    if (!before(n)) return null;
    // So the number shows before the work starts.
    await new Promise((resolve) => setTimeout(resolve));
    const { tip, grain, look } = await b.finish();
    if (!before(n)) return null;
    out.push({ name: b.name, brush: { tip: await store(tip, assets), ...(grain ? { grain: await store(grain, assets) } : {}), ...look } });
  }
  return out;
}
