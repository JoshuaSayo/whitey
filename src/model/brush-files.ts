// Reads brush files she brings: Photoshop .abr, Procreate .brush and .brushset.
// Only the tip picture and a few settings (spacing, scatter, turning) carry over; the
// rest belongs to the other app's engine. Neither format is documented by its maker,
// so anything unreadable is skipped, never guessed at. Pure: pictures inside a
// Procreate file are handed over still packed as PNG.

import { cleanBrushName, MAX_BRUSHES, rng } from "./brushes";

/** A tip as plain numbers: 255 paints, 0 doesn't. */
export interface Coverage {
  w: number;
  h: number;
  data: Uint8Array;
}

export interface FoundBrush {
  name: string;
  /** Numbers, or a PNG/JPEG whose light parts paint. */
  tip: Coverage | Uint8Array;
  grain?: Coverage | Uint8Array;
  spacing?: number;
  follow?: true;
  scatter?: number;
  spin?: true;
  size?: number;
  ends?: [number, number];
  thin?: number;
  grainSize?: number;
  /** How the texture is lightened, sharpened and faded before use. */
  tone?: { brightness: number; contrast: number; depth: number; shuffle?: boolean; whole?: boolean };
  /** Turned copies of the tip in every stamp. */
  copies?: number;
  /** The file's own picture of a line, to match width and ends to. */
  preview?: Uint8Array;
  /** Its shape or texture stayed inside the other app, so this one is Whitey's. */
  standIn?: true;
}

export interface BrushFile {
  brushes: FoundBrush[];
  /** Brushes in the file that couldn't be used (no tip picture inside, or damaged). */
  skipped: number;
}

export class BrushFileError extends Error {}

const MAX_TIP = 8192;
const MAX_FILE_BRUSHES = 500;

class Reader {
  at: number;
  readonly view: DataView;
  constructor(readonly bytes: Uint8Array, start = 0, readonly end = bytes.length) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    this.at = start;
  }
  private move(n: number) {
    if (n < 0 || this.at + n > this.end) throw new BrushFileError("The file ends too early.");
    const at = this.at;
    this.at += n;
    return at;
  }
  u8 = () => this.view.getUint8(this.move(1));
  u16 = () => this.view.getUint16(this.move(2));
  i16 = () => this.view.getInt16(this.move(2));
  u32 = () => this.view.getUint32(this.move(4));
  i32 = () => this.view.getInt32(this.move(4));
  f64 = () => this.view.getFloat64(this.move(8));
  take(n: number) { const at = this.move(n); return this.bytes.subarray(at, at + n); }
  text(n: number) { return String.fromCharCode(...this.take(n)); }
  utf16() {
    const n = this.u32();
    const raw = this.take(n * 2);
    return new TextDecoder("utf-16be").decode(raw).replace(/\0+$/, "");
  }
}

// ----- Photoshop ----------------------------------------------------------------

function abrPixels(r: Reader, w: number, h: number, depth: number, packed: boolean): Coverage {
  if (w <= 0 || h <= 0 || w > MAX_TIP || h > MAX_TIP || (depth !== 8 && depth !== 16)) throw new BrushFileError("Unreadable tip.");
  const row = w * (depth / 8);
  const data = new Uint8Array(w * h);
  const put = (y: number, line: Uint8Array) => { for (let x = 0; x < w; x++) data[y * w + x] = line[x * (depth / 8)]; };
  if (!packed) for (let y = 0; y < h; y++) put(y, r.take(row));
  else {
    const sizes = Array.from({ length: h }, r.u16);
    const line = new Uint8Array(row);
    for (let y = 0; y < h; y++) {
      const src = r.take(sizes[y]);
      for (let i = 0, x = 0; i < src.length && x < row;) {
        const n = src[i++];
        if (n < 128) {
          line.set(src.subarray(i, i + Math.min(n + 1, row - x)), x);
          i += n + 1;
          x += n + 1;
        } else if (n > 128) {
          line.fill(src[i++], x, Math.min(row, x + 257 - n));
          x += 257 - n;
        }
      }
      put(y, line);
    }
  }
  return { w, h, data };
}

type Desc = { [key: string]: any };

/** Photoshop's "descriptor": nested keys and values. Only what brushes use. */
function descriptor(r: Reader, depth = 0): Desc {
  if (depth > 30) throw new BrushFileError("Too deep.");
  const key = () => r.text(r.u32() || 4);
  r.utf16();
  key();
  const out: Desc = Object.create(null);
  const value = (type: string): any => {
    switch (type) {
      case "Objc": case "GlbO": return descriptor(r, depth + 1);
      case "VlLs": return Array.from({ length: Math.min(r.u32(), 100_000) }, () => value(r.text(4)));
      case "doub": return r.f64();
      case "UntF": r.take(4); return r.f64();
      case "TEXT": return r.utf16();
      case "enum": key(); return key();
      case "long": return r.i32();
      case "bool": return r.u8() !== 0;
      case "comp": return r.f64();
      case "type": case "GlbC": r.utf16(); return key();
      case "alis": case "tdta": return r.take(r.u32());
      case "UnFl": r.take(4); return Array.from({ length: Math.min(r.u32(), 100_000) }, r.f64);
      default: throw new BrushFileError(`Unknown value ${type}.`);
    }
  };
  for (let n = r.u32(); n > 0; n--) {
    const k = key();
    out[k] = value(r.text(4));
  }
  return out;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

export function readAbr(bytes: Uint8Array): BrushFile {
  const r = new Reader(bytes);
  const version = r.i16();
  if (version === 1 || version === 2) return oldAbr(r, version);
  const minor = r.i16();
  if (![6, 7, 9, 10].includes(version) || (minor !== 1 && minor !== 2)) throw new BrushFileError("This .abr version isn't one Whitey can read.");
  const tips = new Map<string, Coverage>();
  let list: Desc[] = [];
  let skipped = 0;
  while (r.at + 12 <= bytes.length) {
    if (r.text(4) !== "8BIM") break;
    const type = r.text(4);
    const size = r.u32();
    const start = r.at;
    const end = Math.min(bytes.length, start + size);
    if (type === "samp") {
      while (r.at + 4 < end && tips.size < MAX_FILE_BRUSHES) {
        const length = r.u32();
        const next = r.at + Math.ceil(length / 4) * 4;
        try {
          const s = new Reader(bytes, r.at, Math.min(end, next));
          const id = s.text(s.u8());
          s.take(minor === 1 ? 10 : 264);
          const [top, left, bottom, right] = [s.i32(), s.i32(), s.i32(), s.i32()];
          const depth = s.i16();
          tips.set(id, abrPixels(s, right - left, bottom - top, depth, s.u8() === 1));
        } catch {
          skipped++;
        }
        r.at = next;
      }
    } else if (type === "desc") {
      try {
        const d = new Reader(bytes, start + 4, end);
        const brushes = descriptor(d).Brsh;
        if (Array.isArray(brushes)) list = brushes;
      } catch (err) {
        // The tips are still good without their names.
        console.warn("brush settings not read", err);
      }
    }
    r.at = start + Math.ceil(size / 4) * 4;
  }
  const out: FoundBrush[] = [];
  for (const b of list.slice(0, MAX_FILE_BRUSHES)) {
    const shape = b?.Brsh ?? {};
    const tip = tips.get(shape.sampledData);
    // Round Photoshop brushes are settings without a picture.
    if (!tip) { skipped++; continue; }
    const spacing = num(shape.Spcn) ?? num(b.Spcn);
    const scatter = b.useScatter ? num(b.scatterDynamics?.jitter) : undefined;
    const turn = b.useTipDynamics ? b.angleDynamics : undefined;
    out.push({
      name: cleanBrushName(b["Nm  "]) || `Brush ${out.length + 1}`,
      tip,
      ...(spacing ? { spacing: spacing / 100 } : {}),
      ...(scatter ? { scatter: Math.min(1, scatter / 200) } : {}),
      // 6 is "Direction" in Photoshop's Control list.
      ...(turn?.bVTy === 6 ? { follow: true as const } : {}),
      ...((num(turn?.jitter) ?? 0) >= 30 ? { spin: true as const } : {}),
    });
  }
  if (!out.length) for (const tip of tips.values()) out.push({ name: `Brush ${out.length + 1}`, tip });
  return { brushes: out, skipped: list.length ? skipped : out.length ? 0 : skipped };
}

/** Photoshop 6 and older. */
function oldAbr(r: Reader, version: number): BrushFile {
  const out: FoundBrush[] = [];
  let skipped = 0;
  for (let n = Math.min(r.u16(), MAX_FILE_BRUSHES); n > 0; n--) {
    const type = r.i16();
    const next = r.u32() + r.at;
    try {
      if (type !== 2) throw new BrushFileError("Not a picture tip.");
      r.take(4);
      const spacing = r.i16();
      const name = version === 2 ? cleanBrushName(r.utf16()) : "";
      r.take(1 + 8);
      const [top, left, bottom, right] = [r.i32(), r.i32(), r.i32(), r.i32()];
      const depth = r.i16();
      const tip = abrPixels(r, right - left, bottom - top, depth, r.u8() === 1);
      out.push({ name: name || `Brush ${out.length + 1}`, tip, ...(spacing > 0 ? { spacing: spacing / 100 } : {}) });
    } catch {
      skipped++;
    }
    r.at = next;
  }
  return { brushes: out, skipped };
}

// ----- Procreate ----------------------------------------------------------------

const MAX_ENTRY = 64 * 1024 * 1024;

interface ZipEntry { name: string; read(): Promise<Uint8Array> }

/** The files in a ZIP (stored or deflated). */
export function readZip(bytes: Uint8Array): ZipEntry[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new BrushFileError("This isn't a brush file Whitey can open.");
  const out: ZipEntry[] = [];
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0 && at + 46 <= bytes.length && v.getUint32(at, true) === 0x02014b50; n--) {
    const method = v.getUint16(at + 10, true);
    const packed = v.getUint32(at + 20, true);
    const size = v.getUint32(at + 24, true);
    const nameLength = v.getUint16(at + 28, true);
    const local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    out.push({
      name,
      async read() {
        if (size > MAX_ENTRY || local + 30 > bytes.length) throw new BrushFileError("Unreadable entry.");
        const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
        const data = bytes.subarray(from, from + packed);
        if (method === 0) return data;
        if (method !== 8) throw new BrushFileError("Unknown compression.");
        const got = new Uint8Array(size);
        let filled = 0;
        const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (filled + value.length > size) throw new BrushFileError("Entry is larger than it says.");
          got.set(value, filled);
          filled += value.length;
        }
        return got.subarray(0, filled);
      },
    });
  }
  return out;
}

/** Apple's binary property list. References inside an archive come out as { uid }. */
export function readPlist(bytes: Uint8Array): any {
  if (new TextDecoder().decode(bytes.subarray(0, 6)) !== "bplist") throw new BrushFileError("Not a property list.");
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const int = (at: number, n: number) => {
    let x = 0;
    for (let i = 0; i < n; i++) x = x * 256 + v.getUint8(at + i);
    return x;
  };
  const tail = bytes.length - 32;
  const [offSize, refSize] = [v.getUint8(tail + 6), v.getUint8(tail + 7)];
  const [count, top, table] = [int(tail + 8, 8), int(tail + 16, 8), int(tail + 24, 8)];
  let budget = 200_000;
  const read = (ref: number, depth: number): any => {
    if (ref >= count || depth > 40 || budget-- < 0) throw new BrushFileError("Broken property list.");
    let at = int(table + ref * offSize, offSize);
    const mark = v.getUint8(at++);
    const kind = mark >> 4;
    let n = mark & 15;
    if (kind === 0) return n === 9 ? true : n === 8 ? false : null;
    if (kind === 1) return int(at, 2 ** n);
    if (kind === 2) return n === 2 ? v.getFloat32(at) : v.getFloat64(at);
    if (kind === 3) return v.getFloat64(at);
    if (kind === 8) return { uid: int(at, n + 1) };
    if (n === 15) {
      const size = 2 ** (v.getUint8(at++) & 15);
      n = int(at, size);
      at += size;
    }
    if (n > bytes.length) throw new BrushFileError("Broken property list.");
    if (kind === 4) return bytes.subarray(at, at + n);
    if (kind === 5) return new TextDecoder("latin1").decode(bytes.subarray(at, at + n));
    if (kind === 6) return new TextDecoder("utf-16be").decode(bytes.subarray(at, at + n * 2));
    if (kind === 10 || kind === 12) return Array.from({ length: n }, (_, i) => read(int(at + i * refSize, refSize), depth + 1));
    if (kind === 13) {
      const out: Desc = Object.create(null);
      for (let i = 0; i < n; i++) out[String(read(int(at + i * refSize, refSize), depth + 1))] = read(int(at + (n + i) * refSize, refSize), depth + 1);
      return out;
    }
    throw new BrushFileError("Broken property list.");
  };
  return read(top, 0);
}

/** The settings saved in Brush.archive, with names looked up. */
function procreateSettings(bytes: Uint8Array): Desc {
  const plist = readPlist(bytes);
  const objects: any[] = plist.$objects;
  const follow = (x: any) => (x && typeof x === "object" && typeof x.uid === "number" ? objects[x.uid] : x);
  const root = follow(plist.$top?.root) ?? {};
  const out: Desc = Object.create(null);
  for (const k of Object.keys(root)) {
    const value = follow(root[k]);
    out[k] = value && typeof value === "object" && "NS.string" in value ? value["NS.string"] : value;
  }
  return out;
}

export async function readProcreate(bytes: Uint8Array): Promise<BrushFile> {
  // A set holds one folder per brush; a single brush has its files at the top.
  // A dual brush keeps its second half in a folder of its own, which is left out.
  const folders = new Map<string, Map<string, ZipEntry>>();
  for (const e of readZip(bytes)) {
    const m = /^(?:([^/]+)\/)?(Shape\.png|Grain\.png|Brush\.archive|QuickLook\/Thumbnail\.png)$/i.exec(e.name);
    if (!m || /^(__MACOSX|Sub\d+)$/i.test(m[1] ?? "")) continue;
    const files = folders.get(m[1] ?? "") ?? new Map<string, ZipEntry>();
    folders.set(m[1] ?? "", files.set(m[2].toLowerCase(), e));
  }
  if (!folders.size) throw new BrushFileError("There are no Procreate brushes in this file.");
  const out: FoundBrush[] = [];
  let skipped = 0;
  for (const files of [...folders.values()].slice(0, MAX_FILE_BRUSHES)) {
    const shape = files.get("shape.png");
    try {
      let s: Desc = {};
      try {
        if (files.has("brush.archive")) s = procreateSettings(await files.get("brush.archive")!.read());
      } catch (err) {
        console.warn("Procreate brush settings not read", err);
      }
      const spacing = num(s.plotSpacing), jitter = num(s.plotJitter), size = num(s.maxSize), thin = num(s.dynamicsPressureSize);
      // Brushes built on a shape that lives inside Procreate don't bring it along. Procreate's
      // pictures are its own, so these get one of Whitey's that comes close.
      const inside = (v: unknown) => (typeof v === "string" && v && !/blank/i.test(v) ? v : "");
      const shapeName = inside(s.bundledShapePath), grainName = files.has("grain.png") ? "" : inside(s.bundledGrainPath);
      if (!shape && !shapeName) { skipped++; continue; }
      const count = num(s.shapeCount) ?? 0;
      const spin = (num(s.shapeScatter) ?? 0) > 0.25;
      const textured = files.has("grain.png") || !!grainName;
      const preview = files.get("quicklook/thumbnail.png");
      out.push({
        name: cleanBrushName(s.name) || `Brush ${out.length + 1}`,
        tip: shape ? await shape.read() : standInTip(`${shapeName} ${s.name}`),
        ...(files.has("grain.png") ? { grain: await files.get("grain.png")!.read() } : grainName ? { grain: standInGrain() } : {}),
        ...(!shape || grainName ? { standIn: true as const } : {}),
        ...(preview ? { preview: await preview.read().catch(() => undefined) } : {}),
        ...(thin !== undefined ? { thin: Math.min(1, Math.max(0, thin)) } : {}),
        ends: [endLength(s.pencilTaperStartLength), endLength(s.pencilTaperEndLength)] as [number, number],
        ...(textured ? {
          tone: { brightness: num(s.textureBrightness) ?? 0, contrast: num(s.textureContrast) ?? 0, depth: num(s.grainDepth) ?? 1, shuffle: !!s.textureOffsetJitter, ...((num(s.textureApplication) ?? 0) > 0.5 ? { whole: true } : {}) },
          // Paper that stays still under the line is as big on a thin brush as on a wide one.
          ...((num(s.textureApplication) ?? 0) > 0.5 ? { grainSize: Math.min(40, Math.max(1, ((num(s.textureScale) ?? 0.5) * 1.2) / Math.max(0.02, size ?? 0.1))) } : {}),
        } : {}),
        // Newer files give a share of 16, older ones the number itself.
        ...(spin && count > 0 ? { copies: Math.min(16, Math.max(1, Math.round(count > 1 ? count : count * 16))) } : {}),
        ...(spacing ? { spacing } : {}),
        // Compared with the lines in Procreate's own previews: jitter reaches a bit over half as far
        // as its number says, and the largest size (0 to 1) is about 22 of our pen widths. That is
        // only used when the file has no preview to measure.
        ...(jitter ? { scatter: Math.min(1, jitter * 0.6) } : {}),
        ...(size ? { size: Math.min(18, Math.max(0.6, size * 22)) } : {}),
        ...((num(s.shapeRotation) ?? 0) > 0.5 ? { follow: true as const } : {}),
        // Procreate's "Scatter" turns each stamp; it doesn't move it.
        ...(spin ? { spin: true as const } : {}),
      });
    } catch {
      skipped++;
    }
  }
  return { brushes: out, skipped };
}

const endLength = (v: unknown) => Math.min(1, Math.max(0, num(v) ?? 0)) * 6;

/** Whatever she picked: a Photoshop or Procreate brush file, or a picture to use as a tip. */
export async function readBrushFile(bytes: Uint8Array, fileName: string): Promise<BrushFile> {
  const start = Array.from(bytes.subarray(0, 4));
  if (start[0] === 0x50 && start[1] === 0x4b) return readProcreate(bytes);
  if (/\.sut$/i.test(fileName) || new TextDecoder("latin1").decode(bytes.subarray(0, 6)) === "SQLite")
    throw new BrushFileError("Whitey can't read Clip Studio brush files. In Clip Studio, save the brush tip as a PNG and add that instead.");
  if (start[0] === 0 && [1, 2, 6, 7, 9, 10].includes(start[1])) return readAbr(bytes);
  throw new BrushFileError("That isn't a brush file Whitey knows. It reads Photoshop (.abr), Procreate (.brush, .brushset) and pictures (PNG, JPG).");
}

// ----- stand-ins and matching -----------------------------------------------------

/** A tip of Whitey's own, picked by what the brush is called. */
export function standInTip(name: string): Coverage {
  const side = 256, mid = side / 2;
  const soft = /soft|air|blur|cloud|glow|light|wash/i.test(name), rough = /pencil|charcoal|chalk|pastel|crayon|dry|grain|nois|graphite|derwent|6b|hb|textur/i.test(name);
  const rand = rng(41);
  const data = new Uint8Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const r = Math.hypot(x + 0.5 - mid, y + 0.5 - mid) / (mid - 1);
      const speck = rand();
      const v = soft ? (r < 1 ? (Math.cos(r * Math.PI) + 1) / 2 : 0) : Math.min(1, Math.max(0, (1 - r) * mid));
      data[y * side + x] = 255 * (rough ? v * (speck > 0.25 + r * 0.5 ? 1 : 0.15) : v);
    }
  return { w: side, h: side, data };
}

/** A paper texture of Whitey's own. */
export function standInGrain(): Coverage {
  const side = 256, rand = rng(97);
  const spots = Float32Array.from({ length: side * side }, rand);
  const at = (x: number, y: number) => spots[((y + side) % side) * side + ((x + side) % side)];
  const data = new Uint8Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      let sum = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += at(x + i, y + j);
      data[y * side + x] = 255 * Math.min(1, Math.max(0, (sum / 9 - 0.36) * 4));
    }
  return { w: side, h: side, data };
}

/** The same texture without its slow changes from light to dark, slower than a `span`th of it either way:
 * repeated along a line, those show as bands. */
export function evened({ w, h, data }: Coverage, span = 12): Coverage {
  // Two running averages in each direction, going around the edges as the texture does when it repeats.
  const smooth = (from: Float32Array, n: number, rows: number, at: (i: number, row: number) => number) => {
    const reach = Math.max(1, Math.round(n / span)), to = new Float32Array(from.length);
    for (let row = 0; row < rows; row++) {
      let sum = 0;
      for (let i = -reach; i <= reach; i++) sum += from[at((i + n * 2) % n, row)];
      for (let i = 0; i < n; i++) {
        to[at(i, row)] = sum / (reach * 2 + 1);
        sum += from[at((i + reach + 1) % n, row)] - from[at((i - reach + n) % n, row)];
      }
    }
    return to;
  };
  let slow = Float32Array.from(data);
  for (let pass = 0; pass < 2; pass++) {
    slow = smooth(slow, w, h, (i, row) => row * w + i);
    slow = smooth(slow, h, w, (i, row) => i * w + row);
  }
  const mean = slow.reduce((a, b) => a + b, 0) / slow.length;
  return { w, h, data: data.map((v, i) => Math.min(255, Math.max(0, Math.round(v - slow[i] + mean)))) };
}

/** Small pieces of the texture in a new order. For brushes that take a random part of it for each stamp:
 * laid out whole, a mark in it would come back along the line. */
function shuffled({ w, h, data }: Coverage): Coverage {
  const rand = rng(w * 7 + h), out = data.slice();
  const size = Math.max(4, Math.round(Math.min(w, h) / 12)), rim = Math.max(1, size / 6);
  for (let n = Math.ceil((w * h * 4) / (size * size)); n > 0; n--) {
    const [fx, fy, tx, ty] = [w, h, w, h].map((side) => Math.floor(rand() * side));
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const far = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2);
        const k = Math.min(1, Math.max(0, (size / 2 - far) / rim));
        if (!k) continue;
        const to = ((ty + y) % h) * w + ((tx + x) % w);
        out[to] = Math.round(out[to] * (1 - k) + data[((fy + y) % h) * w + ((fx + x) % w)] * k);
      }
  }
  return { w, h, data: out };
}

/** The texture as the brush uses it: brighter paints more, depth 0 leaves no texture. */
export function toneGrain(raw: Coverage, { brightness, contrast, depth, shuffle, whole }: NonNullable<FoundBrush["tone"]>): Coverage {
  // Paper that stays still is much wider than the line, so its patches and scratches are what the line shows.
  const c = whole ? evened(raw, 5) : shuffle ? shuffled(evened(raw)) : evened(raw);
  const steep = 1 + Math.max(-0.9, contrast) * 1.5;
  const table = Uint8Array.from({ length: 256 }, (_, i) => {
    const v = Math.min(1, Math.max(0, (i / 255 - 0.5) * steep + 0.5 + brightness));
    return Math.round(255 * (1 - Math.min(1, Math.max(0, depth)) * (1 - v)));
  });
  return { ...c, data: c.data.map((v) => table[v]) };
}

export interface LineShape {
  /** Height of the line where it is widest, in pixels. */
  widest: number;
  /** From each end until the line is almost that wide, in pixels. */
  ends: [number, number];
  /** From one end to the other, in pixels. */
  long: number;
  /** How much of the wide part is covered, 0 to 1. */
  dark: number;
  /** Its height from one end to the other, at 41 places, as a share of the widest. */
  heights: number[];
  /** How much of its height is painted at those places, 0 to 1. */
  filled: number[];
}

/** How wide a line running from left to right is, and how it thins at its ends. Null when there is none. */
export function measureLine({ w, h, data }: Coverage): LineShape | null {
  const heights: number[] = [], inks: number[] = [];
  for (let x = 0; x < w; x++) {
    let top = -1, low = -1, ink = 0;
    for (let y = 0; y < h; y++) {
      if (data[y * w + x] > 60) { if (top < 0) top = y; low = y; }
      ink += data[y * w + x];
    }
    inks.push(ink / 255);
    heights.push(top < 0 ? 0 : low - top + 1);
  }
  const first = heights.findIndex((v) => v > 0);
  if (first < 0) return null;
  let final = w - 1;
  while (!heights[final]) final--;
  const line = heights.slice(first, final + 1);
  if (line.length < 8) return null;
  // One stray speck shouldn't count as the line's width.
  const reach = Math.max(2, Math.round(line.length / 40));
  const smooth = line.map((_, i) => {
    const near = line.slice(Math.max(0, i - reach), i + reach + 1).sort((a, b) => a - b);
    return near[near.length >> 1];
  });
  const widest = Math.max(...smooth);
  if (!(widest > 0)) return null;
  const full = widest * 0.9;
  const start = smooth.findIndex((v) => v >= full);
  let end = smooth.length - 1;
  while (smooth[end] < full) end--;
  let ink = 0, area = 0;
  for (let i = 0; i < line.length; i++) if (line[i] >= widest * 0.7) { ink += inks[first + i]; area += line[i]; }
  return { widest, ends: [start, smooth.length - 1 - end], long: line.length, dark: area ? Math.min(1, ink / area) : 1,
    heights: Array.from({ length: 41 }, (_, i) => smooth[Math.round((i / 40) * (smooth.length - 1))] / widest),
    filled: Array.from({ length: 41 }, (_, i) => {
      const at = Math.round((i / 40) * (line.length - 1));
      let paint = 0, tall = 0;
      for (let k = Math.max(0, at - reach); k <= Math.min(line.length - 1, at + reach); k++) { paint += inks[first + k]; tall += line[k]; }
      return tall ? Math.min(1, paint / tall) : 0;
    }) };
}

/** How differently two lines thin, whatever their size: 0 when they don't. */
export function taperOff(a: LineShape, b: LineShape): number {
  const heights = a.heights.reduce((sum, v, i) => sum + Math.abs(v - b.heights[i]), 0) / a.heights.length;
  const ends = Math.abs(a.ends[0] / a.long - b.ends[0] / b.long) + Math.abs(a.ends[1] / a.long - b.ends[1] / b.long);
  return heights + ends;
}

/** Where a line runs, column by column, and how tall it is there. Leaves out the thin ends. */
function middleOf({ w, h, data }: Coverage, { widest, long }: LineShape): { x: number; mid: number; tall: number }[] {
  const edges: [number, number, number][] = [];
  for (let x = 0; x < w; x++) {
    let top = -1, low = -1;
    for (let y = 0; y < h; y++) if (data[y * w + x] > 60) { if (top < 0) top = y; low = y; }
    if (top >= 0) edges.push([x, top, low]);
  }
  // Looking a little either side: a pale stretch is part of the line too.
  const reach = Math.max(2, Math.round(long / 20)), out: { x: number; mid: number; tall: number }[] = [];
  const middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
  for (let x = edges[0]?.[0] ?? w, i = 0; x <= (edges.at(-1)?.[0] ?? 0); x++) {
    while (edges[i][0] < x - reach) i++;
    const near: [number, number, number][] = [];
    for (let k = i; k < edges.length && edges[k][0] <= x + reach; k++) near.push(edges[k]);
    if (!near.length) continue;
    const tall = middle(near.map(([, top, low]) => low - top + 1)), mid = middle(near.map(([, top, low]) => (top + low) / 2));
    if (tall >= widest * 0.6) out.push({ x, mid, tall });
  }
  return out;
}

/** How much paint each spot in the middle of a line has, from least to most: scratches and bare paper
 * show here where the average only says gray. The rim and the thin ends are left out. */
export function lineTones(c: Coverage, line: LineShape): Uint8Array {
  const out: number[] = [];
  for (const { x, mid, tall } of middleOf(c, line))
    for (let y = Math.max(0, Math.round(mid - tall * 0.3)); y <= Math.min(c.h - 1, mid + tall * 0.3); y++) out.push(c.data[y * c.w + x]);
  return Uint8Array.from(out).sort();
}

/** The average paint from the middle of a line out to its rim and a little past it, 0 to 255: a soft edge fades slowly. */
export function lineRim(c: Coverage, line: LineShape): number[] {
  const sum = new Array<number>(14).fill(0);
  let n = 0;
  for (const { x, mid, tall } of middleOf(c, line))
    for (const side of [-1, 1]) {
      n++;
      for (let i = 0; i < sum.length; i++) {
        const y = Math.round(mid + (side * i * tall) / 20);
        sum[i] += y >= 0 && y < c.h ? c.data[y * c.w + x] : 0;
      }
    }
  return sum.map((v) => v / Math.max(1, n));
}

/** About half the size of the marks in the middle of a line, in pixels: how far apart two spots are
 * when they are only half alike. 0 when the line is too even to show any. */
export function lineMarks(c: Coverage, line: LineShape): number {
  const middle = middleOf(c, line), half = Math.round(line.widest * 0.2);
  const rows = middle.map(({ x, mid }) => Array.from({ length: half * 2 + 1 }, (_, i) => c.data[Math.round(mid + i - half) * c.w + x] ?? 0));
  const n = rows.length, m = half * 2 + 1;
  if (n < 20 || m < 5) return 0;
  let sum = 0, square = 0;
  for (const row of rows) for (const v of row) { sum += v; square += v * v; }
  const mean = sum / (n * m), spread = square / (n * m) - mean * mean;
  if (spread < 100) return 0;
  const alike = (dx: number, dy: number) => {
    let s = 0, k = 0;
    for (let x = 0; x + dx < n; x++) for (let y = 0; y + dy < m; y++, k++) s += (rows[x][y] - mean) * (rows[x + dx][y + dy] - mean);
    return s / k / spread;
  };
  const far = (dx: number, dy: number) => {
    let before = 1;
    for (let d = 1; d < Math.min(n, m); d++) {
      const now = alike(dx * d, dy * d);
      if (now < 0.5) return d - 1 + (before - 0.5) / (before - now);
      before = now;
    }
    return Math.min(n, m);
  };
  return (far(1, 0) + far(0, 1)) / 2;
}

/** How differently two lines mix light and dark, 0 to 255. Takes what `lineTones` gives. */
export function tonesOff(a: Uint8Array, b: Uint8Array): number {
  const at = (sorted: Uint8Array, k: number) => sorted[Math.floor(((k + 0.5) / 40) * sorted.length)] ?? 0;
  let far = 0;
  for (let k = 0; k < 40; k++) far += Math.abs(at(a, k) - at(b, k));
  return far / 40;
}

/** The curve that gives a texture the same mix of light and dark as `wanted`. `shown` says what comes out
 * once the texture is drawn small, which blurs it: the curve is made steeper until that matches too. */
export function matchTones(texture: Uint8Array, wanted: Uint8Array, shown: (curve: Uint8Array) => Uint8Array): Uint8Array {
  const at = (sorted: ArrayLike<number>, share: number) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
  const count = new Float64Array(257);
  for (const v of texture) count[v + 1]++;
  for (let i = 1; i < 257; i++) count[i] += count[i - 1];
  // Which share of the texture is lighter than each level.
  const share = Array.from({ length: 256 }, (_, i) => (count[i] + count[i + 1]) / 2 / texture.length);
  const aim = share.map((s) => at(wanted, s));
  let level = [...aim];
  const curve = () => {
    let most = 0;
    return Uint8Array.from(level, (v) => (most = Math.max(most, Math.min(255, Math.max(0, Math.round(v))))));
  };
  let best = curve(), least = Infinity;
  for (let i = 0; i < 8; i++) {
    const now = curve(), got = shown(now).slice().sort();
    const off = share.map((s, k) => aim[k] - at(got, s));
    // Every part of the texture counts the same, however few levels it uses.
    let far = 0;
    for (let k = 0; k < 40; k++) far += Math.abs(at(wanted, (k + 0.5) / 40) - at(got, (k + 0.5) / 40));
    if (far < least) { least = far; best = now; }
    level = level.map((v, k) => Math.min(400, Math.max(-150, v + off[k])));
  }
  return best;
}

// ----- tips ---------------------------------------------------------------------

/** Many tips sit on nearly black or off-white paper. Stamped over and over it would show as gray squares. */
function withoutBackground({ w, h, data }: Coverage): Coverage {
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(data[x], data[(h - 1) * w + x]);
  for (let y = 0; y < h; y++) edge.push(data[y * w], data[y * w + w - 1]);
  edge.sort((a, b) => a - b);
  // Only an even, faint edge is a background. A tip that runs off its picture is left alone.
  const level = edge[Math.floor(edge.length * 0.95)];
  if (!level || level > 80 || level - edge[Math.floor(edge.length * 0.05)] > 16) return { w, h, data };
  const zero = level + 3;
  return { w, h, data: data.map((v) => (v <= zero ? 0 : Math.round(((v - zero) * 255) / (255 - zero)))) };
}

/** Cut away the empty edges and center the tip in a square, so spacing and size mean the same for every brush. Null when nothing paints. */
export function squareTip(picture: Coverage): Coverage | null {
  const { w, h, data } = withoutBackground(picture);
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[y * w + x] > 8) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) return null;
  const [cw, ch] = [x1 - x0 + 1, y1 - y0 + 1];
  const side = Math.max(cw, ch);
  const out = new Uint8Array(side * side);
  const [dx, dy] = [(side - cw) >> 1, (side - ch) >> 1];
  for (let y = 0; y < ch; y++) out.set(data.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + cw), (dy + y) * side + dx);
  return { w: side, h: side, data: out };
}

/**
 * What paints in a decoded picture (RGBA). A see-through picture paints where it is solid.
 * A flat one paints where it is dark, like a scan, or where it is light for Procreate's tips.
 */
export function coverageOf(rgba: Uint8ClampedArray, w: number, h: number, light: boolean): Coverage {
  const n = w * h;
  const data = new Uint8Array(n);
  let clear = false;
  for (let i = 0; i < n && !clear; i++) clear = rgba[i * 4 + 3] < 250;
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3];
    const bright = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114;
    data[i] = light ? (bright * a) / 255 : clear ? a : 255 - bright;
  }
  return { w, h, data };
}

export const roomFor = (have: number) => Math.max(0, MAX_BRUSHES - have);
