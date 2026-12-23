// Reads brush files she brings: Photoshop .abr, Procreate .brush and .brushset.
// Only the tip picture and a few settings (spacing, scatter, turning) carry over; the
// rest belongs to the other app's engine. Neither format is documented by its maker,
// so anything unreadable is skipped, never guessed at. Pure: pictures inside a
// Procreate file are handed over still packed as PNG.

import { cleanBrushName, MAX_BRUSHES } from "./brushes";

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
  grain?: Uint8Array;
  spacing?: number;
  follow?: true;
  scatter?: number;
  spin?: true;
  size?: number;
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
    const m = /^(?:([^/]+)\/)?(Shape\.png|Grain\.png|Brush\.archive)$/i.exec(e.name);
    if (!m || /^(__MACOSX|Sub\d+)$/i.test(m[1] ?? "")) continue;
    const files = folders.get(m[1] ?? "") ?? new Map<string, ZipEntry>();
    folders.set(m[1] ?? "", files.set(m[2].toLowerCase(), e));
  }
  if (!folders.size) throw new BrushFileError("There are no Procreate brushes in this file.");
  const out: FoundBrush[] = [];
  let skipped = 0;
  for (const files of [...folders.values()].slice(0, MAX_FILE_BRUSHES)) {
    const shape = files.get("shape.png");
    // Brushes built on a shape that lives inside Procreate don't bring it along.
    if (!shape) { skipped++; continue; }
    try {
      let s: Desc = {};
      try {
        if (files.has("brush.archive")) s = procreateSettings(await files.get("brush.archive")!.read());
      } catch (err) {
        console.warn("Procreate brush settings not read", err);
      }
      const spacing = num(s.plotSpacing), jitter = num(s.plotJitter), size = num(s.maxSize);
      out.push({
        name: cleanBrushName(s.name) || `Brush ${out.length + 1}`,
        tip: await shape.read(),
        ...(files.has("grain.png") ? { grain: await files.get("grain.png")!.read() } : {}),
        ...(spacing ? { spacing } : {}),
        // Compared with the lines in Procreate's own previews: jitter reaches a bit over half as far
        // as its number says, and the largest size (0 to 1) is about 22 of our pen widths.
        ...(jitter ? { scatter: Math.min(1, jitter * 0.6) } : {}),
        ...(size ? { size: Math.min(18, Math.max(1.5, size * 22)) } : {}),
        ...((num(s.shapeRotation) ?? 0) > 0.5 ? { follow: true as const } : {}),
        // Procreate's "Scatter" turns each stamp; it doesn't move it.
        ...((num(s.shapeScatter) ?? 0) > 0.25 ? { spin: true as const } : {}),
      });
    } catch {
      skipped++;
    }
  }
  return { brushes: out, skipped };
}

/** Whatever she picked: a Photoshop or Procreate brush file, or a picture to use as a tip. */
export async function readBrushFile(bytes: Uint8Array, fileName: string): Promise<BrushFile> {
  const start = Array.from(bytes.subarray(0, 4));
  if (start[0] === 0x50 && start[1] === 0x4b) return readProcreate(bytes);
  if (/\.sut$/i.test(fileName) || new TextDecoder("latin1").decode(bytes.subarray(0, 6)) === "SQLite")
    throw new BrushFileError("Whitey can't read Clip Studio brush files. In Clip Studio, save the brush tip as a PNG and add that instead.");
  if (start[0] === 0 && [1, 2, 6, 7, 9, 10].includes(start[1])) return readAbr(bytes);
  throw new BrushFileError("That isn't a brush file Whitey knows. It reads Photoshop (.abr), Procreate (.brush, .brushset) and pictures (PNG, JPG).");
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
