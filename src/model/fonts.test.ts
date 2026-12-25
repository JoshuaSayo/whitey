import { describe, expect, it } from "vitest";
import { createDocument, migrate, parseDocument, sanitizeItem, serializeDocument } from "./document";
import {
  CLASSIC,
  CLASSIC_STACK,
  fontDisplayName,
  fontFamily,
  fontFilesIn,
  fontFormat,
  fontStack,
  isFontFile,
  isFontRef,
  nameFromFileName,
  readFontNames,
  sanitizeDefaultFont,
  replacing,
  sanitizeFontLibrary,
  sniffFont,
  uniqueFontName,
} from "./fonts";
import { styleTextItem, textStyleOf } from "./text";
import { DOC_VERSION, type TextItem } from "./types";

const FILE = "0123456789abcdef0123456789abcdef.ttf";
const OTHER = "fedcba9876543210fedcba9876543210.otf";

/** A tiny sfnt with only a "name" table: [nameID, platform, text] records. */
function fakeFont(names: [number, number, string][], tag = "\u0000\u0001\u0000\u0000"): Uint8Array {
  const strings: number[] = [];
  const recs: number[][] = [];
  for (const [id, platform, text] of names) {
    const off = strings.length;
    if (platform === 1) for (const ch of text) strings.push(ch.charCodeAt(0));
    else for (const ch of text) strings.push(ch.charCodeAt(0) >> 8, ch.charCodeAt(0) & 255);
    recs.push([platform, platform === 3 ? 1 : 0, platform === 3 ? 0x409 : 0, id, strings.length - off, off]);
  }
  const nameTable = [0, 0, ...u16(recs.length), ...u16(6 + recs.length * 12), ...recs.flatMap((r) => r.flatMap(u16)), ...strings];
  const header = [...[...tag].map((c) => c.charCodeAt(0)), ...u16(1), 0, 16, 0, 0, 0, 0];
  const tableRec = [..."name"].map((c) => c.charCodeAt(0)).concat(0, 0, 0, 0, ...u32(12 + 16), ...u32(nameTable.length));
  return new Uint8Array([...header, ...tableRec, ...nameTable]);
}
function u16(n: number): number[] {
  return [(n >> 8) & 255, n & 255];
}
function u32(n: number): number[] {
  return [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const text = (extra: Partial<TextItem> = {}): TextItem => ({
  id: "t",
  type: "text",
  x: 0,
  y: 0,
  w: 100,
  h: 30,
  text: "Hello",
  color: "#26262e",
  fontSize: 24,
  ...extra,
});

describe("fonts", () => {
  it("knows font references: Whitey's four and her content-hash files, never Classic", () => {
    for (const id of ["lora", "inter", "jetbrains-mono", "caveat", FILE, OTHER]) expect(isFontRef(id)).toBe(true);
    for (const bad of [CLASSIC, "Arial", "", null, 3, "0123456789abcdef.png", "../0123456789abcdef.ttf", "0123456789ABCDEF.ttf"]) {
      expect(isFontRef(bad)).toBe(false);
    }
    expect(isFontFile("0123456789abcdef.woff2")).toBe(true);
    expect(isFontFile("lora")).toBe(false);
  });

  it("tells font files apart by their first bytes", () => {
    const head = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)).concat(new Array(12).fill(0)));
    expect(sniffFont(head("\u0000\u0001\u0000\u0000"))).toBe("ttf");
    expect(sniffFont(head("true"))).toBe("ttf");
    expect(sniffFont(head("OTTO"))).toBe("otf");
    expect(sniffFont(head("wOFF"))).toBe("woff");
    expect(sniffFont(head("wOF2"))).toBe("woff2");
    expect(sniffFont(head("ttcf"))).toBe("collection");
    expect(sniffFont(head("\u0089PNG"))).toBeNull();
    expect(sniffFont(new Uint8Array(3))).toBeNull();
    expect(fontFormat("ttf")).toBe("truetype");
    expect(fontFormat("otf")).toBe("opentype");
  });

  it("reads a font's own name, preferring the typographic family and English Windows names", () => {
    const f = fakeFont([
      [1, 3, "Story Sans Light"],
      [2, 3, "Regular"],
      [16, 3, "Story Sans"],
      [17, 3, "Light"],
      [1, 1, "Mac Name"],
    ]);
    expect(readFontNames(f)).toEqual({ family: "Story Sans", subfamily: "Light" });
    expect(fontDisplayName(readFontNames(f), "x.ttf")).toBe("Story Sans Light");
    // Mac-only names work too, and "Regular" is left out of the name
    const mac = fakeFont([
      [1, 1, "Old Hand"],
      [2, 1, "Regular"],
    ], "OTTO");
    expect(fontDisplayName(readFontNames(mac), "x.otf")).toBe("Old Hand");
    // no name table, or not a TrueType/OpenType file: the file name is used
    expect(readFontNames(new Uint8Array(40))).toBeNull();
    expect(fontDisplayName(null, "C:\\Fonts\\My-Comic_Font.ttf")).toBe("My Comic Font");
    expect(nameFromFileName(".ttf")).toBe("My font");
  });

  it("survives broken name tables", () => {
    const f = fakeFont([[1, 3, "Broken"]]);
    const cut = f.slice(0, f.length - 4);
    expect(() => readFontNames(cut)).not.toThrow();
    const garbage = new Uint8Array(64).fill(255);
    garbage.set([0, 1, 0, 0]);
    expect(readFontNames(garbage)).toBeNull();
  });

  it("gives every font a private CSS family and falls back to Classic", () => {
    expect(fontFamily("lora")).toBe("Whitey Lora");
    expect(fontFamily(FILE)).toBe("Whitey font 0123456789abcdef");
    expect(fontStack(undefined)).toBe(CLASSIC_STACK);
    expect(fontStack(CLASSIC)).toBe(CLASSIC_STACK);
    expect(fontStack("caveat")).toBe(`"Whitey Caveat", ${CLASSIC_STACK}`);
  });

  it("remembers the earlier versions of edited handwriting, each once", () => {
    const first = { file: FILE, name: "Mine", hand: true as const };
    const second = replacing({ ...first, file: OTHER }, first);
    expect(second).toEqual({ file: OTHER, name: "Mine", hand: true, was: [FILE] });
    expect(replacing(first, second).was).toEqual([OTHER]); // edited back to how it began
    expect(replacing(first, undefined)).toBe(first);
    expect(sanitizeFontLibrary([{ ...second, was: ["../x", FILE] }])).toEqual([second]);
  });

  it("keeps her font list tidy and the default font real", () => {
    const lib = sanitizeFontLibrary([
      { file: FILE, name: "  Story\u0000  Sans " },
      { file: FILE, name: "again" },
      { file: "nope.ttf", name: "x" },
      { file: OTHER },
      null,
    ]);
    expect(lib).toEqual([
      { file: FILE, name: "Story Sans" },
      { file: OTHER, name: "fedcba9876543210fedcba9876543210" },
    ]);
    expect(sanitizeFontLibrary("x")).toEqual([]);
    expect(sanitizeDefaultFont("lora", lib)).toBe("lora");
    expect(sanitizeDefaultFont(FILE, lib)).toBe(FILE);
    expect(sanitizeDefaultFont("0123456789abcdef.ttf", lib)).toBe(CLASSIC);
    expect(sanitizeDefaultFont(undefined, lib)).toBe(CLASSIC);
    expect(uniqueFontName("Story Sans", lib)).toBe("Story Sans (2)");
    expect(uniqueFontName("lora", lib)).toBe("lora (2)");
    expect(uniqueFontName("Fresh", lib)).toBe("Fresh");
  });

  it("lists the font files a board's text uses", () => {
    const used = fontFilesIn([
      text({ font: FILE }),
      text({ id: "b", font: FILE, fontName: "Story Sans" }),
      text({ id: "c", font: "lora" }),
      { type: "note", font: OTHER },
    ]);
    expect([...used]).toEqual([[FILE, "Story Sans"]]);
  });

  it("sets and clears a text box's font", () => {
    const t = styleTextItem(text(), { font: "lora" });
    expect(t.font).toBe("lora");
    expect(t.fontName).toBeUndefined();
    const mine = styleTextItem(t, { font: FILE, fontName: "Story Sans" });
    expect(mine).toMatchObject({ font: FILE, fontName: "Story Sans" });
    // the size and box stay; only the font changes
    expect(mine.w).toBe(100);
    const back = styleTextItem(mine, { font: CLASSIC });
    expect("font" in back).toBe(false);
    expect("fontName" in back).toBe(false);
    // the same font again changes nothing; an unknown font is ignored
    expect(styleTextItem(t, { font: "lora" })).toBe(t);
    expect(styleTextItem(t, { font: "Comic Sans" })).toBe(t);
    expect(textStyleOf([text(), text({ font: "lora" })]).font).toBeNull();
    expect(textStyleOf([text(), text()]).font).toBe(CLASSIC);
    expect(textStyleOf([t]).font).toBe("lora");
  });
});

describe("format 6", () => {
  it("upgrades a format 5 board without touching its text", () => {
    const v5 = { format: "whitey", version: 5, items: [text()], view: { x: 0, y: 0, zoom: 1 }, meta: {} };
    const up = migrate(structuredClone(v5), undefined, 6);
    expect(up.version).toBe(6);
    expect(up.items).toEqual(v5.items);
    expect(DOC_VERSION).toBeGreaterThanOrEqual(6);
    const res = parseDocument(JSON.stringify(v5));
    expect(res.migratedFrom).toBe(5);
    expect("font" in res.doc.items[0]).toBe(false);
  });

  it("keeps known fonts on text boxes and drops anything else", () => {
    expect(sanitizeItem(text({ font: "caveat" }))).toMatchObject({ font: "caveat" });
    expect(sanitizeItem(text({ font: FILE, fontName: " Story  Sans " }))).toMatchObject({ font: FILE, fontName: "Story Sans" });
    const odd = sanitizeItem({ ...text(), font: "Papyrus", fontName: "Papyrus" }) as TextItem;
    expect("font" in odd || "fontName" in odd).toBe(false);
    // a name only goes with her own font files
    expect("fontName" in (sanitizeItem({ ...text(), font: "lora", fontName: "x" }) as TextItem)).toBe(false);
  });

  it("carries font files inside a board copy and reads them back", () => {
    const doc = { ...createDocument(), items: [text({ font: FILE, fontName: "Story Sans" })] };
    const json = serializeDocument(doc, new Date(), undefined, { [FILE]: "AAAA", "bad.ttf": "AAAA" });
    const res = parseDocument(json);
    expect(res.fonts).toEqual({ [FILE]: "AAAA" });
    expect(res.doc.items[0]).toMatchObject({ font: FILE, fontName: "Story Sans" });
    // the workspace itself never carries them
    expect(JSON.parse(serializeDocument(res.doc)).fonts).toBeUndefined();
  });
});

describe("a real font file", () => {
  it("reads the name of the test font made by e2e/fixtures/make-test-font.py", async () => {
    const { readFileSync } = await import("node:fs");
    const bytes = new Uint8Array(readFileSync(new URL("../../e2e/fixtures/test-font.ttf", import.meta.url)));
    expect(sniffFont(bytes)).toBe("ttf");
    expect(readFontNames(bytes)).toEqual({ family: "Whitey Test Blocks", subfamily: "Regular" });
    expect(fontDisplayName(readFontNames(bytes), "test-font.ttf")).toBe("Whitey Test Blocks");
  });
});
