import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { coverageOf, lineMarks, lineRim, lineTones, matchTones, measureLine, readAbr, readBrushFile, readPlist, readProcreate, squareTip, taperOff, toneGrain, tonesOff, type Coverage } from "./brush-files";

// ----- small writers for the two formats ---------------------------------------------

const cat = (...parts: (number[] | Uint8Array)[]) => Uint8Array.from(parts.flatMap((p) => [...p]));
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [...u16(n >>> 16), ...u16(n & 65535)];
const f64 = (n: number) => [...new Uint8Array(new Float64Array([n]).buffer)].reverse();
const utf16 = (s: string) => [...u32(s.length + 1), ...[...s].flatMap((c) => u16(c.charCodeAt(0))), 0, 0];
const key = (s: string) => (s.length === 4 ? [...u32(0), ...ascii(s)] : [...u32(s.length), ...ascii(s)]);
type V = [string, number[]];
const obj = (id: string, fields: Record<string, V>): number[] => [
  ...utf16(""), ...key(id), ...u32(Object.keys(fields).length),
  ...Object.entries(fields).flatMap(([k, [type, data]]) => [...key(k), ...ascii(type), ...data]),
];
const text = (s: string): V => ["TEXT", utf16(s)];
const pct = (n: number): V => ["UntF", [...ascii("#Prc"), ...f64(n)]];
const flag = (b: boolean): V => ["bool", [b ? 1 : 0]];
const nested = (id: string, f: Record<string, V>): V => ["Objc", obj(id, f)];

const TIP = [0, 0, 255, 255, 255, 128, 0, 7]; // 4 x 2
/** The same tip packed: a run, a literal. */
const PACKED = [...u16(4), ...u16(5), 255, 0, 255, 255, 3, 255, 128, 0, 7];

function sample(id: string, packed: boolean, minor: number) {
  const body = cat([id.length], ascii(id), new Array(minor === 1 ? 10 : 264).fill(0), u32(5), u32(9), u32(7), u32(13), u16(8), [packed ? 1 : 0], packed ? PACKED : TIP);
  return cat(u32(body.length), body, new Array((4 - (body.length % 4)) % 4).fill(0));
}
const section = (type: string, body: Uint8Array | number[]) => cat(ascii("8BIM" + type), u32(body.length), body, new Array((4 - (body.length % 4)) % 4).fill(0));

export function sampleAbr(minor = 2) {
  const brush = (name: string, shape: Record<string, V>, more: Record<string, V> = {}) => {
    const d = obj("brushPreset", { "Nm  ": text(name), Brsh: nested("sampledBrush", shape), ...more });
    return [...ascii("Objc"), ...d];
  };
  const list = [
    brush("Dry Bristle", { Dmtr: ["UntF", [...ascii("#Pxl"), ...f64(4)]], Spcn: pct(30), sampledData: text("tip-a") }, {
      useTipDynamics: flag(true),
      angleDynamics: nested("brVr", { bVTy: ["long", u32(6)], jitter: pct(0) }),
      useScatter: flag(true),
      scatterDynamics: nested("brVr", { bVTy: ["long", u32(0)], jitter: pct(50) }),
    }),
    brush("Round 30", { Dmtr: ["UntF", [...ascii("#Pxl"), ...f64(30)]] }),
    brush("Splash", { Spcn: pct(12), sampledData: text("tip-b") }),
  ];
  const desc = cat(u32(16), obj("null", { Brsh: ["VlLs", [...u32(list.length), ...list.flat()]] }));
  return cat(u16(10), u16(minor), section("samp", cat(sample("tip-a", false, minor), sample("tip-b", true, minor))), section("desc", desc));
}

function zip(files: Record<string, Uint8Array | number[]>, deflate = true) {
  const le16 = (n: number) => [n & 255, (n >> 8) & 255], le32 = (n: number) => [...le16(n & 65535), ...le16(n >>> 16)];
  const parts: number[] = [], dir: number[] = [];
  for (const [name, raw] of Object.entries(files)) {
    const data = deflate ? [...deflateRawSync(Uint8Array.from(raw))] : [...raw];
    const head = [...le16(20), 0, 0, ...le16(deflate ? 8 : 0), 0, 0, 0, 0, 0, 0, 0, 0, ...le32(data.length), ...le32(raw.length), ...le16(name.length), 0, 0];
    dir.push(...le32(0x02014b50), 20, 0, ...head, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...le32(parts.length), ...ascii(name));
    parts.push(...le32(0x04034b50), ...head, ...ascii(name), ...data);
  }
  const n = Object.keys(files).length;
  return Uint8Array.from([...parts, ...dir, ...le32(0x06054b50), 0, 0, 0, 0, ...le16(n), ...le16(n), ...le32(dir.length), ...le32(parts.length), 0, 0]);
}

/** A binary property list of flat objects, the way NSKeyedArchiver lays one out. */
function archive(fields: Record<string, number | string>) {
  const objects: number[][] = [];
  const put = (bytes: number[]) => objects.push(bytes) - 1;
  const str = (s: string) => put(/^[\x20-\x7e]*$/.test(s) ? [0x5f, 0x10, s.length, ...ascii(s)] : [0x6f, 0x10, s.length, ...[...s].flatMap((c) => u16(c.charCodeAt(0)))]);
  const real = (n: number) => put([0x23, ...f64(n)]);
  const dict = (d: Record<string, number>) => put([0xdf, 0x10, Object.keys(d).length, ...Object.keys(d).map(str), ...Object.values(d)]);
  const words: number[] = [str("$null")];
  const root: Record<string, number> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v === "number") root[k] = real(v);
    else {
      words.push(str(v));
      root[k] = put([0x80, words.length - 1]);
    }
  }
  words.push(dict(root));
  const list = put([0xaf, 0x10, words.length, ...words]);
  const top = dict({ root: put([0x80, words.length - 1]) });
  const main = dict({ $objects: list, $top: top });
  let at = 8;
  const offsets = objects.map((o) => { const here = at; at += o.length; return here; });
  return cat(ascii("bplist00"), objects.flat(), offsets.flatMap(u16), [0, 0, 0, 0, 0, 0, 2, 1], u32(0), u32(objects.length), u32(0), u32(main), u32(0), u32(at));
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 1, 2, 3];

describe("Photoshop brushes", () => {
  for (const minor of [1, 2])
    it(`reads names, tips and settings (minor version ${minor})`, () => {
      const { brushes, skipped } = readAbr(sampleAbr(minor));
      expect(brushes.map((b) => b.name)).toEqual(["Dry Bristle", "Splash"]);
      expect(brushes[0]).toMatchObject({ spacing: 0.3, follow: true, scatter: 0.25 });
      expect(brushes[1]).toMatchObject({ spacing: 0.12 });
      expect(brushes[1].follow).toBeUndefined();
      for (const b of brushes) expect(b.tip).toMatchObject({ w: 4, h: 2, data: Uint8Array.from(TIP) });
      // The plain round one has no picture.
      expect(skipped).toBe(1);
    });

  it("keeps the tips when the settings can't be read", () => {
    const file = cat(u16(6), u16(2), section("samp", sample("x", true, 2)), section("desc", [0, 0, 0, 16, 9, 9, 9, 9]));
    expect(readAbr(file).brushes).toEqual([{ name: "Brush 1", tip: { w: 4, h: 2, data: Uint8Array.from(TIP) } }]);
  });

  it("reads the old format and skips its round brushes", () => {
    const body = cat(u32(0), u16(25), utf16("Leaf"), [1], new Array(8).fill(0), u32(0), u32(0), u32(2), u32(4), u16(8), [0], TIP);
    const file = cat(u16(2), u16(2), u16(1), u32(14), new Array(14).fill(0), u16(2), u32(body.length), body);
    const got = readAbr(file);
    expect(got.brushes).toMatchObject([{ name: "Leaf", spacing: 0.25, tip: { w: 4, h: 2 } }]);
    expect(got.skipped).toBe(1);
  });

  it("never throws anything but a plain message on a damaged file", () => {
    const whole = sampleAbr();
    for (let n = 4; n < whole.length; n += 7) expect(() => readAbr(whole.slice(0, n))).not.toThrow();
    expect(() => readAbr(cat(u16(99), u16(1)))).toThrow(/version/);
  });
});

describe("Procreate brushes", () => {
  const settings = archive({ name: "Søft Ink", plotSpacing: 0.08, plotJitter: 0.2, maxSize: 0.4, shapeRotation: 1, shapeScatter: 0 });

  it("reads one brush with its settings and texture", async () => {
    // A fine liner stays finer than most brushes.
    expect((await readProcreate(zip({ "Shape.png": PNG, "Brush.archive": archive({ name: "Fine", maxSize: 0.03 }) }))).brushes[0].size).toBeCloseTo(0.66);
    for (const packed of [true, false]) {
      const { brushes, skipped } = await readProcreate(zip({ "Shape.png": PNG, "Grain.png": PNG, "Brush.archive": settings, "QuickLook/Thumbnail.png": PNG }, packed));
      expect(brushes).toEqual([{ name: "Søft Ink", tip: Uint8Array.from(PNG), grain: Uint8Array.from(PNG), spacing: 0.08, scatter: 0.12, size: 8.8, follow: true, ends: [0, 0], tone: { brightness: 0, contrast: 0, depth: 1, shuffle: false }, preview: Uint8Array.from(PNG) }]);
      expect(skipped).toBe(0);
    }
  });

  it("reads a set, leaving out brushes without a shape of their own", async () => {
    const file = zip({ "A1/Shape.png": PNG, "A1/Brush.archive": settings, "A1/Sub01/Shape.png": PNG, "B2/Brush.archive": settings, "C3/Shape.png": PNG, "C3/Brush.archive": [1, 2, 3], "brushset.plist": [1] });
    const got = await readBrushFile(file, "My set.brushset");
    expect(got.brushes.map((b) => b.name)).toEqual(["Søft Ink", "Brush 2"]);
    expect(got.skipped).toBe(1);
  });

  it("says so when there is nothing to use", async () => {
    await expect(readProcreate(zip({ "hello.txt": [1] }))).rejects.toThrow(/no Procreate brushes/);
    await expect(readBrushFile(Uint8Array.from(ascii("SQLite format 3")), "a.sut")).rejects.toThrow(/Clip Studio/);
    await expect(readBrushFile(Uint8Array.from([1, 2, 3, 4, 5]), "a.bin")).rejects.toThrow(/isn't a brush file/);
  });

  it("refuses a property list that points in circles", () => {
    const loop = cat(ascii("bplist00"), [0xa1, 0], [8], [0, 0, 0, 0, 0, 0, 1, 1], u32(0), u32(1), u32(0), u32(0), u32(0), u32(10));
    expect(() => readPlist(loop)).toThrow();
  });
});

describe("tips", () => {
  it("cuts empty edges away and centers the tip in a square", () => {
    const c: Coverage = { w: 4, h: 3, data: Uint8Array.from([0, 0, 0, 0, 0, 9, 200, 0, 0, 0, 0, 0]) };
    expect(squareTip(c)).toEqual({ w: 2, h: 2, data: Uint8Array.from([9, 200, 0, 0]) });
    expect(squareTip({ w: 1, h: 1, data: new Uint8Array(1) })).toBeNull();
  });

  it("drops a faint even background, which would paint gray squares", () => {
    const n = 20;
    const data = new Uint8Array(n * n).fill(20);
    data[n * 10 + 10] = 255;
    data[n * 10 + 11] = 60;
    expect(squareTip({ w: n, h: n, data })).toEqual({ w: 2, h: 2, data: Uint8Array.from([255, 41, 0, 0]) });
    // A tip that fills its picture keeps its edges.
    const full = Uint8Array.from({ length: n * n }, (_, i) => 30 + (i % 50));
    expect(squareTip({ w: n, h: n, data: full })!.data).toEqual(full);
  });

  it("reads see-through, dark-on-light and light-on-dark pictures", () => {
    const px = (...p: number[][]) => Uint8ClampedArray.from(p.flat());
    expect([...coverageOf(px([255, 0, 0, 0], [255, 0, 0, 200]), 2, 1, false).data]).toEqual([0, 200]);
    expect([...coverageOf(px([255, 255, 255, 255], [0, 0, 0, 255]), 2, 1, false).data]).toEqual([0, 255]);
    expect([...coverageOf(px([255, 255, 255, 255], [0, 0, 0, 255]), 2, 1, true).data]).toEqual([255, 0]);
  });
});

describe("matching a brush to its own preview", () => {
  it("measures how wide a line is and how its ends thin", () => {
    const w = 400, h = 100, data = new Uint8Array(w * h);
    for (let x = 50; x < 350; x++) {
      const tall = Math.min(40, (x - 49) * 0.4, (350 - x) * 2);
      for (let y = 0; y < h; y++) if (Math.abs(y - 50) <= tall / 2) data[y * w + x] = 255;
    }
    const line = measureLine({ w, h, data })!;
    expect(line.widest).toBeGreaterThanOrEqual(39);
    expect(line.widest).toBeLessThanOrEqual(41);
    expect(line.ends[0]).toBeGreaterThan(75);
    expect(line.ends[0]).toBeLessThan(100);
    expect(line.ends[1]).toBeLessThan(25);
    expect(line.long).toBe(300);
    expect(line.dark).toBeGreaterThan(0.95);
    expect(measureLine({ w, h, data: new Uint8Array(w * h) })).toBeNull();
  });

  it("sees scratches and bare paper in the middle of a line, not only its average", () => {
    const w = 300, h = 60;
    const line = (paint: (x: number) => number) => {
      const c = { w, h, data: new Uint8Array(w * h) };
      for (let x = 20; x < 280; x++) for (let y = 15; y < 45; y++) c.data[y * w + x] = paint(x);
      return lineTones(c, measureLine(c)!);
    };
    const gray = line(() => 100), scratchy = line((x) => (x % 2 ? 200 : 0));
    expect([gray[0], gray.at(-1)]).toEqual([100, 100]);
    expect([scratchy[0], scratchy.at(-1)]).toEqual([0, 200]);
    expect(scratchy.filter((v) => v === 0).length / scratchy.length).toBeCloseTo(0.5, 1);
  });

  it("tells a soft edge from a hard one, and pale thin ends from solid ones", () => {
    const w = 300, h = 80;
    const line = (paint: (x: number, far: number) => number) => {
      const c = { w, h, data: new Uint8Array(w * h) };
      for (let x = 20; x < 280; x++) for (let y = 10; y < 70; y++) c.data[y * w + x] = paint(x, Math.abs(y - 39.5) / 30);
      return { c, shape: measureLine(c)! };
    };
    const hard = line(() => 255), soft = line((_, far) => 255 * Math.min(1, (1 - far) * 2 + 0.3)), pale = line((x) => (x < 80 ? 100 : 255));
    const [a, b] = [lineRim(hard.c, hard.shape), lineRim(soft.c, soft.shape)];
    expect(a[0]).toBe(255);
    expect(b[0]).toBe(255);
    expect(a[9]).toBe(255);
    expect(b[9]).toBeLessThan(160);
    expect(a[13]).toBe(0);
    expect(tonesOff(lineTones(hard.c, hard.shape), lineTones(hard.c, hard.shape))).toBe(0);
    expect(hard.shape.filled.every((v) => v > 0.99)).toBe(true);
    expect(pale.shape.filled[3]).toBeCloseTo(100 / 255, 2);
    expect(pale.shape.filled[30]).toBeCloseTo(1, 2);
  });

  it("tells how big the marks in a line are", () => {
    const marks = (side: number) => {
      const w = 400, h = 100, data = new Uint8Array(w * h);
      for (let y = 20; y < 80; y++) for (let x = 0; x < w; x++) data[y * w + x] = (Math.floor(x / side) * 7 + Math.floor(y / side) * 13) % 5 < 3 ? 255 : 0;
      const c = { w, h, data };
      return lineMarks(c, measureLine(c)!);
    };
    expect(marks(6)).toBeGreaterThan(marks(3) * 1.6);
    const even = { w: 200, h: 60, data: new Uint8Array(200 * 60).fill(255) };
    expect(lineMarks(even, measureLine(even)!)).toBe(0);
  });

  it("keeps patches in paper that stays still, and evens out paper that moves with the line", () => {
    const side = 120, data = new Uint8Array(side * side).map((_, i) => (i % side < 24 ? 220 : 60));
    const tone = { brightness: 0, contrast: 0, depth: 1 };
    const gap = (c: Coverage) => c.data[60 * side + 12] - c.data[60 * side + 80];
    const whole = gap(toneGrain({ w: side, h: side, data }, { ...tone, shuffle: true, whole: true }));
    expect(whole).toBeGreaterThan(80);
    expect(gap(toneGrain({ w: side, h: side, data }, tone))).toBeLessThan(whole / 2);
  });

  it("compares how lines thin whatever their size", () => {
    const line = (k: number, taper: number) => {
      const w = 400 * k, h = 60 * k, c = { w, h, data: new Uint8Array(w * h) };
      for (let x = 0; x < w; x++) {
        const half = 20 * k * Math.min(1, (x + 1) / (taper * k));
        for (let y = 0; y < h; y++) if (Math.abs(y + 0.5 - h / 2) <= half) c.data[y * w + x] = 255;
      }
      return measureLine(c)!;
    };
    expect(taperOff(line(1, 200), line(1, 200))).toBe(0);
    expect(taperOff(line(1, 200), line(2, 200))).toBeLessThan(0.05);
    expect(taperOff(line(1, 200), line(1, 100))).toBeGreaterThan(0.2);
  });

  it("gives a texture the light and dark of the line it should look like, also when drawn small", () => {
    const texture = Uint8Array.from({ length: 4096 }, (_, i) => 90 + ((i * 37) % 64));
    // A third bare paper, the rest from faint to dark.
    const wanted = Uint8Array.from({ length: 900 }, (_, i) => Math.max(0, (i - 300) / 3)).sort();
    const half = (v: Uint8Array) => Uint8Array.from({ length: v.length / 2 }, (_, i) => (v[i * 2] + v[i * 2 + 1]) / 2);
    const mix = (v: Uint8Array) => {
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      return [mean, Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length)];
    };
    const [mean, spread] = mix(wanted);
    for (const shrink of [(v: Uint8Array) => v, half]) {
      const curve = matchTones(texture, wanted, (c) => shrink(texture.map((v) => c[v])));
      for (let i = 1; i < 256; i++) expect(curve[i]).toBeGreaterThanOrEqual(curve[i - 1]);
      const [m, s] = mix(shrink(texture.map((v) => curve[v])));
      expect(Math.abs(m - mean)).toBeLessThan(12);
      expect(Math.abs(s - spread)).toBeLessThan(12);
    }
  });

  it("uses a tip of Whitey's own when the shape stayed inside Procreate", async () => {
    const own = archive({ name: "6B Pencil", bundledShapePath: "Pencil.png", maxSize: 0.05 });
    const { brushes, skipped } = await readProcreate(zip({ "A/Brush.archive": own, "B/Brush.archive": archive({ name: "Nothing" }) }));
    expect(skipped).toBe(1);
    expect(brushes).toHaveLength(1);
    expect(brushes[0]).toMatchObject({ name: "6B Pencil", standIn: true });
    expect((brushes[0].tip as Coverage).data.some((v) => v === 255)).toBe(true);
  });
});
