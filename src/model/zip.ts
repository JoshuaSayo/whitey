// PNGs are already compressed. Store them directly with a standard ZIP32 directory.
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  let crc = n;
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc;
});
function crc32(bytes: Uint8Array) {
  let crc = -1;
  for (const b of bytes) crc = (crc >>> 8) ^ table[(crc ^ b) & 255];
  return (crc ^ -1) >>> 0;
}
export function packSlices(images: readonly Uint8Array[]) {
  if (!images.length || images.length > 300) throw Error("Invalid number of slices.");
  const names = images.map((_, i) => new TextEncoder().encode("Whitey-" + String(i + 1).padStart(3, "0") + ".png"));
  const size = images.reduce((n, img, i) => n + 76 + 2 * names[i].length + img.length, 22);
  if (size > 96 * 1024 * 1024) throw Error("Choose a smaller export width.");
  const out = new Uint8Array(size),
    view = new DataView(out.buffer);
  let pos = 0;
  const u16 = (n: number) => {
    view.setUint16(pos, n, true);
    pos += 2;
  };
  const u32 = (n: number) => {
    view.setUint32(pos, n, true);
    pos += 4;
  };
  const write = (data: Uint8Array) => {
    out.set(data, pos);
    pos += data.length;
  };
  const records = images.map((img, i) => {
    const offset = pos;
    u32(0x04034b50);
    u16(20);
    u16(0);
    u16(0);
    u16(0);
    u16(33);
    u32(crc32(img));
    u32(img.length);
    u32(img.length);
    u16(names[i].length);
    u16(0);
    write(names[i]);
    write(img);
    return offset;
  });
  const dir = pos;
  records.forEach((offset, i) => {
    u32(0x02014b50);
    u16(20);
    write(out.subarray(offset + 4, offset + 30));
    u16(0);
    u16(0);
    u16(0);
    u32(0);
    u32(offset);
    write(names[i]);
  });
  const length = pos - dir;
  u32(0x06054b50);
  u16(0);
  u16(0);
  u16(images.length);
  u16(images.length);
  u32(length);
  u32(dir);
  u16(0);
  return out;
}
