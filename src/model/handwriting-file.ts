// Writes handwriting as an ordinary TrueType font, so it is stored, embedded in board
// copies and backed up like any font file. A table of its own ("WHTY") keeps the strokes:
// Whitey draws from those and can edit them later. Other programs skip that table.

import { cleanFontName, sniffFont } from "./fonts";
import { ASCENT, DESCENT, EM, SPACE, cleanHandwriting, coveredChars, glyphOf, packHandwriting, type Glyph, type Handwriting } from "./handwriting";

const TABLE = "WHTY";
/** Versions of an empty space. Three make a second "the" in a row differ from the first. */
const SPACES = 3;

class Out {
  readonly bytes: number[] = [];
  u8(...v: number[]) { for (const n of v) this.bytes.push(n & 255); return this; }
  u16(...v: number[]) { for (const n of v) this.u8(n >> 8, n); return this; }
  u32(...v: number[]) { for (const n of v) this.u8(n >>> 24, n >>> 16, n >>> 8, n); return this; }
  raw(b: ArrayLike<number>) { for (let i = 0; i < b.length; i++) this.bytes.push(b[i]); return this; }
  pad() { while (this.bytes.length % 4) this.bytes.push(0); return this; }
}

interface Shape { bytes: number[]; box: [number, number, number, number]; points: number; contours: number }
const EMPTY: Shape = { bytes: [], box: [0, 0, 0, 0], points: 0, contours: 0 };

/** One glyph. TrueType curves pass through the middle between two control points, just as Whitey draws ink. */
function shapeOf(g: Glyph): Shape {
  const contours = g.outlines.map((o) => {
    const last = o[o.length - 1];
    const ring = [
      { x: o[0][0], y: o[0][1], on: true },
      ...o.slice(1).map(([x, y]) => ({ x, y, on: false })),
      { x: (last[0] + o[0][0]) / 2, y: (last[1] + o[0][1]) / 2, on: true },
    ].map((p) => ({ x: Math.round(p.x), y: Math.round(-p.y), on: p.on }));
    // Outer edges run clockwise in TrueType. Made-up bold swells the wrong way otherwise.
    let area = 0;
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; area += p.x * q.y - q.x * p.y; });
    return area > 0 ? ring.reverse() : ring;
  });
  const all = contours.flat();
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const box: Shape["box"] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const out = new Out().u16(contours.length, ...box);
  let end = -1;
  for (const c of contours) out.u16((end += c.length));
  out.u16(0);
  // Strokes may cross: the first point's OVERLAP_SIMPLE bit asks for both to be filled.
  out.u8(...all.map((p, i) => (p.on ? 1 : 0) | (i ? 0 : 0x40)));
  for (const axis of ["x", "y"] as const) all.forEach((p, i) => out.u16(p[axis] - (i ? all[i - 1][axis] : 0)));
  return { bytes: out.pad().bytes, box, points: all.length, contours: contours.length };
}

/** Runs of neighbouring characters for the cmap: [first code, last code, first glyph]. */
function runs(codes: readonly number[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  codes.forEach((code, i) => {
    const run = out[out.length - 1];
    if (run && code === run[1] + 1) run[1] = code;
    else out.push([code, code, i + 1]);
  });
  return out;
}

function cmap(codes: readonly number[]): Out {
  const small = [...runs(codes.filter((c) => c < 0xffff)), [0xffff, 0xffff, 0] as [number, number, number]];
  const n = small.length, log = Math.floor(Math.log2(n)), search = 2 * 2 ** log;
  const four = new Out().u16(4, 16 + 8 * n, 0, 2 * n, search, log, 2 * n - search)
    .u16(...small.map((r) => r[1])).u16(0).u16(...small.map((r) => r[0])).u16(...small.map((r) => r[2] - r[0])).u16(...small.map(() => 0)).pad();
  const every = runs(codes);
  const twelve = new Out().u16(12, 0).u32(16 + 12 * every.length, 0, every.length);
  for (const r of every) twelve.u32(...r);
  return new Out().u16(0, 2).u16(3, 1).u32(20).u16(3, 10).u32(20 + four.bytes.length).raw(four.bytes).raw(twelve.bytes);
}

function names(family: string): Out {
  const texts: [number, string][] = [[1, family], [2, "Regular"], [3, `Whitey ${family}`], [4, family], [5, "Version 1.0"], [6, `${family.replace(/[^A-Za-z0-9]/g, "").slice(0, 50) || "Handwriting"}-Regular`]];
  const recs = new Out(), strings = new Out();
  for (const [id, text] of texts) {
    recs.u16(3, 1, 0x409, id, text.length * 2, strings.bytes.length);
    for (let i = 0; i < text.length; i++) strings.u16(text.charCodeAt(i));
  }
  return new Out().u16(0, texts.length, 6 + 12 * texts.length).raw(recs.bytes).raw(strings.bytes);
}

/**
 * The rule other programs vary her letters by (OpenType "calt"): after a character's first
 * version comes the next one's second, and so on. `versions` lists each character's glyphs.
 */
function gsub(versions: readonly (readonly number[])[]): Out {
  const most = Math.max(...versions.map((v) => v.length));
  const coverage = (glyphs: readonly number[]) => new Out().u16(1, glyphs.length, ...[...glyphs].sort((a, b) => a - b));
  const lookup = (type: number, tables: readonly Out[]) => {
    const out = new Out().u16(type, 0, tables.length);
    let at = 6 + 2 * tables.length;
    for (const t of tables) { out.u16(at); at += t.bytes.length; }
    for (const t of tables) out.raw(t.bytes);
    return out;
  };
  const when: Out[] = [], swaps: Out[] = [];
  for (let n = 1; n < most; n++) {
    const next = versions.filter((v) => v.length > n), first = coverage(next.map((v) => v[0]));
    const before = coverage(versions.flatMap((v) => v[n - 1] ?? []));
    // One character before, one to change, none after; it is changed by lookup n.
    when.push(new Out().u16(3, 1, 18, 1, 18 + before.bytes.length, 0, 1, 0, n).raw(before.bytes).raw(first.bytes));
    swaps.push(lookup(1, [new Out().u16(2, 6 + 2 * next.length, next.length, ...next.map((v) => v[n])).raw(first.bytes)]));
  }
  const lookups = [lookup(6, when), ...swaps], list = new Out().u16(lookups.length);
  let at = 2 + 2 * lookups.length;
  for (const l of lookups) { list.u16(at); at += l.bytes.length; }
  for (const l of lookups) list.raw(l.bytes);
  const tag = (t: string) => [...t].map((c) => c.charCodeAt(0));
  const scripts = new Out().u16(2).raw(tag("DFLT")).u16(14).raw(tag("latn")).u16(14).u16(4, 0).u16(0, 0xffff, 1, 0);
  const features = new Out().u16(1).raw(tag("calt")).u16(8).u16(0, 1, 0);
  return new Out().u16(1, 0, 10, 10 + scripts.bytes.length, 10 + scripts.bytes.length + features.bytes.length)
    .raw(scripts.bytes).raw(features.bytes).raw(list.bytes);
}

const sum32 = (b: readonly number[]) => {
  let sum = 0;
  for (let i = 0; i < b.length; i += 4) sum = (sum + (((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0)) >>> 0;
  return sum;
};

/** The font file. Whitey draws from the strokes in it. Other programs use its letters, with every version she wrote. */
export function handwritingFont(raw: Handwriting): Uint8Array {
  const strokes = new TextEncoder().encode(JSON.stringify(packHandwriting(raw)));
  // Drawn from the strokes as they are stored, so a reopened font keeps the same widths.
  const h = cleanHandwriting(JSON.parse(new TextDecoder().decode(strokes)))!;
  const chars = [...new Map([" ", "\u00a0", ...coveredChars(h)].map((c) => [c.codePointAt(0)!, c]))].sort((a, b) => a[0] - b[0]);
  const shapes = [EMPTY], widths = [SPACE];
  for (const [, c] of chars) {
    const g = glyphOf(h, c);
    shapes.push(g ? shapeOf(g.versions[0]) : EMPTY);
    widths.push(g?.advance ?? SPACE);
  }
  // The other versions come after all the characters. A space has them too, so words don't all start alike.
  const versions = chars.map(([, c], i) => {
    const g = glyphOf(h, c), at = [i + 1];
    for (let n = 1; n < (g?.versions.length ?? SPACES); n++) {
      at.push(shapes.length);
      shapes.push(g ? shapeOf(g.versions[n]) : EMPTY);
      widths.push(g?.advance ?? SPACE);
    }
    return at;
  });
  const inked = shapes.filter((s) => s.contours);
  const low = (i: number) => Math.min(0, ...inked.map((s) => s.box[i])), high = (i: number) => Math.max(0, ...inked.map((s) => s.box[i]));
  const count = shapes.length;

  const glyf = new Out(), loca = new Out().u32(0);
  for (const s of shapes) loca.u32(glyf.raw(s.bytes).bytes.length);
  const hmtx = new Out();
  shapes.forEach((s, i) => hmtx.u16(widths[i], s.box[0]));
  const head = new Out().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(3, EM).u32(0, 0, 0, 0).u16(low(0), low(1), high(2), high(3), 0, 8, 2, 1, 0);
  const hhea = new Out().u32(0x10000).u16(ASCENT, -DESCENT, 0, Math.max(...widths), low(0), 0, high(2), 1, 0, 0, 0, 0, 0, 0, 0, count);
  const maxp = new Out().u32(0x10000).u16(count, Math.max(...shapes.map((s) => s.points)), Math.max(...shapes.map((s) => s.contours)), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0);
  const codes = chars.map(([c]) => c), bmp = codes.filter((c) => c < 0x10000);
  const os2 = new Out()
    .u16(4, Math.round(widths.reduce((a, b) => a + b, 0) / count), 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0)
    .u8(2, 0, 5, 0, 0, 0, 0, 0, 0, 0).u32(1, 0, 0, 0).raw([...TABLE].map((c) => c.charCodeAt(0)))
    .u16(0x00c0, bmp[0], bmp[bmp.length - 1], ASCENT, -DESCENT, 0, ASCENT, DESCENT).u32(1, 0).u16(420, 660, 0, 32, 2);
  const post = new Out().u32(0x30000, 0).u16(-100, 50).u32(0, 0, 0, 0, 0);

  const tables: [string, ArrayLike<number>][] = [
    ["GSUB", gsub(versions).bytes], ["OS/2", os2.bytes], [TABLE, strokes], ["cmap", cmap(codes).bytes], ["glyf", glyf.bytes.length ? glyf.bytes : [0, 0, 0, 0]], ["head", head.bytes], ["hhea", hhea.bytes],
    ["hmtx", hmtx.bytes], ["loca", loca.bytes], ["maxp", maxp.bytes], ["name", names(cleanFontName(h.name) || "My handwriting").bytes], ["post", post.bytes],
  ];
  const log = Math.floor(Math.log2(tables.length)), search = 16 * 2 ** log;
  const top = new Out().u32(0x10000).u16(tables.length, search, log, 16 * tables.length - search);
  const body = new Out();
  let headAt = 0;
  for (const [tag, bytes] of tables) {
    const at = 12 + 16 * tables.length + body.bytes.length;
    if (tag === "head") headAt = at;
    top.raw([...tag].map((c) => c.charCodeAt(0))).u32(sum32(Array.from(bytes)), at, bytes.length);
    body.raw(bytes).pad();
  }
  const file = new Uint8Array(top.raw(body.bytes).bytes);
  new DataView(file.buffer).setUint32(headAt + 8, 0xb1b0afba - sum32(Array.from(file)));
  return file;
}

/** The handwriting inside a font Whitey made, or null for any other font. */
export function readHandwriting(bytes: Uint8Array): Handwriting | null {
  if (sniffFont(bytes) !== "ttf") return null;
  try {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < dv.getUint16(4); i++) {
      const rec = 12 + i * 16;
      if (String.fromCharCode(...bytes.subarray(rec, rec + 4)) !== TABLE) continue;
      const at = dv.getUint32(rec + 8);
      const h = cleanHandwriting(JSON.parse(new TextDecoder().decode(bytes.subarray(at, at + dv.getUint32(rec + 12)))));
      return h?.chars.size ? h : null;
    }
  } catch {
    // Damaged strokes: it stays usable as a plain font.
  }
  return null;
}
