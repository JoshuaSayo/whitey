// GIF89a, looping, full frames. A shared palette prevents colour shimmer.
// Reserve the first entries for the board's paper and actual ink colours.
export class GifWriter {
  private parts: Uint8Array[] = [];
  private lookup = new Int16Array(32768).fill(-1);
  private palette: number[];
  private size = 0;

  constructor(private w: number, private h: number, colors: string[]) {
    const extra = [...new Set(colors.filter(c => /^#[0-9a-f]{6}$/i.test(c)))].slice(0, 24);
    const palette = extra.flatMap(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
    for (let v = 0; v <= 255; v += 17) palette.push(v, v, v);
    for (let i = 0; i < 216; i++) palette.push(Math.floor(i / 36) * 51, Math.floor(i / 6) % 6 * 51, i % 6 * 51);
    this.palette = palette;
    const table = new Uint8Array(768);
    table.set(palette);
    this.parts.push(new Uint8Array([71,73,70,56,57,97,w,w>>8,h,h>>8,247,0,0]), table,
      new Uint8Array([33,255,11,78,69,84,83,67,65,80,69,50,46,48,3,1,0,0,0]));
  }

  private color(r: number, g: number, b: number) {
    const key = (r >> 3) << 10 | (g >> 3) << 5 | (b >> 3);
    if (this.lookup[key] >= 0) return this.lookup[key];
    let best = Infinity, index = 0;
    const p = this.palette;
    for (let i = 0; i < p.length; i += 3) {
      const d = (r-p[i]) ** 2 + (g-p[i+1]) ** 2 + (b-p[i+2]) ** 2;
      if (d < best) { best = d; index = i / 3; }
    }
    return this.lookup[key] = index;
  }

  add(rgba: Uint8ClampedArray, delay: number) {
    if (rgba.length !== this.w * this.h * 4) throw Error("Unexpected GIF frame size");
    const { w, h } = this;
    const out = [33,249,4,4,delay,delay>>8,0,0,44,0,0,0,0,w,w>>8,h,h>>8,0,8];
    const dict = new Map<number, number>();
    let bits = 9, next = 258, buffer = 0, count = 0, block = out.length;
    out.push(0);
    const byte = (n: number) => {
      if (out[block] === 255) { block = out.length; out.push(0); }
      out[block]++;
      out.push(n & 255);
    };
    const emit = (code: number) => {
      buffer |= code << count;
      count += bits;
      while (count >= 8) { byte(buffer); buffer >>>= 8; count -= 8; }
      if (next === 1 << bits && bits < 12) bits++;
    };
    emit(256);
    let prefix = this.color(rgba[0], rgba[1], rgba[2]);
    for (let i = 4; i < rgba.length; i += 4) {
      const c = this.color(rgba[i], rgba[i+1], rgba[i+2]);
      const key = prefix * 256 + c;
      const found = dict.get(key);
      if (found !== undefined) { prefix = found; continue; }
      emit(prefix);
      if (next < 4096) dict.set(key, next++);
      else { emit(256); dict.clear(); bits = 9; next = 258; }
      prefix = c;
    }
    emit(prefix);
    emit(257);
    if (count) byte(buffer);
    out.push(0);
    this.size += out.length;
    if (this.size > 64 * 1024 * 1024) throw Error("GIF is too large. Try a shorter clip or video.");
    this.parts.push(new Uint8Array(out));
  }

  finish() {
    const result = new Uint8Array(this.parts.reduce((sum, p) => sum + p.length, 1));
    let pos = 0;
    for (const part of this.parts) { result.set(part, pos); pos += part.length; }
    result[pos] = 59;
    return result;
  }
}
