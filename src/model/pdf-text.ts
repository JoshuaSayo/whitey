// The invisible text over each picture in a PDF, so a reader can find, select and
// copy typed words. The picture stays the only thing drawn. The text uses Helvetica,
// which every PDF reader has, so no font file is needed: its letters are never seen,
// and /Widths carries the real spacing measured from the fonts on the board.

import type { BBox } from "./types";

/** One stretch of typed text on a line. */
export interface TextRun {
  text: string;
  /** The font it was measured in, without its size. Widths are kept per font. */
  face: string;
  size: number;
  /** Width of each code point, for a font of size 1. */
  advances: number[];
  /** Drawn width, in the same units as `size`. */
  width: number;
  /** Where the run starts on the baseline, and its turn, in board units (canvas order: a b c d e f). */
  at: [number, number, number, number, number, number];
}

interface Subset {
  face: string;
  codes: Map<string, number>;
  widths: Map<number, number>;
}

/** Codes for letters outside Latin-1. */
const SPARE = [...Array(31).keys()].map((i) => i + 1).concat([...Array(33).keys()].map((i) => i + 127));
const num = (n: number) => String(Math.round(n * 1e4) / 1e4);
const hex = (n: number, digits: number) => n.toString(16).toUpperCase().padStart(digits, "0");

/** Give every letter of every font a one-byte code, starting another PDF font when one is full. */
class Codes {
  readonly subsets: Subset[] = [];

  find(face: string, char: string, advance: number): { font: number; code: number } {
    for (const [font, s] of this.subsets.entries()) {
      const code = s.face === face ? s.codes.get(char) : undefined;
      if (code !== undefined) return { font, code };
    }
    const point = char.codePointAt(0)!;
    // Plain letters keep their own code, so even a reader that ignores the map gets them right.
    const own = (point >= 0x20 && point < 0x7f) || (point >= 0xa0 && point <= 0xff) ? point : undefined;
    let font = this.subsets.findIndex((s) => s.face === face && (own !== undefined || s.codes.size - this.latin(s) < SPARE.length));
    if (font < 0) font = this.subsets.push({ face, codes: new Map(), widths: new Map() }) - 1;
    const s = this.subsets[font];
    const code = own ?? SPARE[s.codes.size - this.latin(s)];
    s.codes.set(char, code);
    s.widths.set(code, Math.round(advance * 1000));
    return { font, code };
  }

  private latin(s: Subset): number {
    let n = 0;
    for (const code of s.codes.values()) if (!SPARE.includes(code)) n++;
    return n;
  }
}

function fontObject(s: Subset, toUnicode: number): string {
  const codes = [...s.widths.keys()];
  const first = Math.min(...codes);
  const last = Math.max(...codes);
  const widths = Array.from({ length: last - first + 1 }, (_, i) => s.widths.get(first + i) ?? 0);
  return `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding /FirstChar ${first} /LastChar ${last} /Widths [${widths.join(" ")}] /ToUnicode ${toUnicode} 0 R >>`;
}

function unicodeMap(s: Subset): string {
  const rows = [...s.codes].map(([char, code]) => {
    let utf16 = "";
    for (let i = 0; i < char.length; i++) utf16 += hex(char.charCodeAt(i), 4);
    return `<${hex(code, 2)}> <${utf16}>`;
  });
  let map =
    "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n" +
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n" +
    "/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n";
  // A block holds at most 100 rows.
  for (let i = 0; i < rows.length; i += 100) {
    const block = rows.slice(i, i + 100);
    map += `${block.length} beginbfchar\n${block.join("\n")}\nendbfchar\n`;
  }
  return map + "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
}

export interface TextLayers {
  /** Drawing commands for each page ("" without text). */
  contents: string[];
  /** Names of the fonts each page uses. */
  fonts: number[][];
  /** Font objects, then their character maps. `first` is the number of the first one. */
  objects(first: number): { font: string; unicode: string }[];
}

/** Text of each page, with the board area and page size (in points) that place it. */
export function textLayers(pages: readonly { runs: readonly TextRun[]; bbox: BBox; w: number; h: number }[]): TextLayers {
  const codes = new Codes();
  const contents: string[] = [];
  const fonts: number[][] = [];
  for (const { runs, bbox, w, h } of pages) {
    const kx = w / Math.max(1, bbox.maxX - bbox.minX);
    const ky = h / Math.max(1, bbox.maxY - bbox.minY);
    const used = new Set<number>();
    let out = "";
    for (const run of runs) {
      const chars = Array.from(run.text);
      const natural = run.advances.reduce((a, b) => a + b, 0) * run.size;
      if (!(natural > 0 && run.width > 0)) continue;
      const [a, b, c, d, e, f] = run.at;
      // PDF counts up from the bottom of the page, the board down from the top.
      const matrix = [a * kx, -b * ky, -c * kx, d * ky, (e - bbox.minX) * kx, h - (f - bbox.minY) * ky];
      out += `BT 3 Tr ${num((100 * run.width) / natural)} Tz ${matrix.map(num).join(" ")} Tm`;
      let current = -1;
      let shown = "";
      const flush = () => {
        if (shown) out += ` /F${current} ${num(run.size)} Tf <${shown}> Tj`;
        shown = "";
      };
      chars.forEach((char, i) => {
        const { font, code } = codes.find(run.face, char, run.advances[i]);
        if (font !== current) flush();
        current = font;
        used.add(font);
        shown += hex(code, 2);
      });
      flush();
      out += " ET\n";
    }
    contents.push(out);
    fonts.push([...used].sort((x, y) => x - y));
  }
  return {
    contents,
    fonts,
    objects: (first) => codes.subsets.map((s, i) => ({ font: fontObject(s, first + i * 2 + 1), unicode: unicodeMap(s) })),
  };
}
