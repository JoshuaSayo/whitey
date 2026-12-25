// Fonts for text boxes: Whitey's own (bundled, the same on every device) and font
// files she adds (OTF/TTF, kept by a hash of their bytes like pictures). Text boxes
// only hold a font reference; these helpers name, check and describe fonts. No DOM.

/** The font text boxes always had: the system's clean sans-serif (Segoe UI on Windows). */
export const CLASSIC_STACK = `"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`;

/** A text box without a font uses Classic; "classic" is never written into a board. */
export const CLASSIC = "classic";

export type BuiltinFontId = "lora" | "inter" | "jetbrains-mono" | "caveat";

export interface BuiltinFont {
  id: typeof CLASSIC | BuiltinFontId;
  name: string;
  /** What kind of font it is, in her words. */
  kind: string;
  /** The CSS family Whitey registers it under (null: Classic uses the system's fonts). */
  family: string | null;
}

/** Whitey's fonts, in the order the Font list shows them. All four bundled ones are SIL Open Font License. */
export const BUILTIN_FONTS: readonly BuiltinFont[] = [
  { id: CLASSIC, name: "Classic", kind: "Whitey's usual font", family: null },
  { id: "lora", name: "Lora", kind: "Serif", family: "Whitey Lora" },
  { id: "inter", name: "Inter", kind: "Sans serif", family: "Whitey Inter" },
  { id: "jetbrains-mono", name: "JetBrains Mono", kind: "Mono", family: "Whitey Mono" },
  { id: "caveat", name: "Caveat", kind: "Handwritten", family: "Whitey Caveat" },
];

export function builtinFont(id: unknown): BuiltinFont | undefined {
  return BUILTIN_FONTS.find((f) => f.id === id);
}

export type FontExt = "ttf" | "otf" | "woff" | "woff2";

/** Same rule as the Rust side (`valid_font_name` in storage.rs). */
export const FONT_FILE_RE = /^[0-9a-f]{16,64}\.(ttf|otf|woff|woff2)$/;

/** Same limit as MAX_FONT_BYTES in storage.rs. */
export const MAX_FONT_BYTES = 40 * 1024 * 1024;

/** Most of her fonts Whitey keeps in the list. */
export const MAX_LIBRARY = 200;

export function isFontFile(v: unknown): v is string {
  return typeof v === "string" && FONT_FILE_RE.test(v);
}

/** A font a text box can point at: one of Whitey's (not Classic, which is "no font") or one of her files. */
export function isFontRef(v: unknown): v is string {
  return (typeof v === "string" && v !== CLASSIC && !!builtinFont(v)) || isFontFile(v);
}

/** One font she added: its stored file and the name to show. */
export interface FontEntry {
  file: string;
  name: string;
  /** Made in Whitey from her handwriting, so it can be edited. */
  hand?: true;
  /** Files of its earlier versions, newest first, so a copy that brings one back doesn't list it again. */
  was?: readonly string[];
}

const MAX_WAS = 100;
/** `entry` after an edit, remembering the version it takes the place of. */
export function replacing(entry: FontEntry, old: FontEntry | undefined): FontEntry {
  if (!old) return entry;
  const was = [old.file, ...(old.was ?? [])].filter((f, i, all) => f !== entry.file && all.indexOf(f) === i).slice(0, MAX_WAS);
  return { ...entry, was };
}

/** A font name safe to show and save: no control characters, single spaces, at most 80 characters. */
export function cleanFontName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .trim();
}

/** Her font list from settings.json: well-formed entries only, each file once. */
export function sanitizeFontLibrary(raw: unknown): FontEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: FontEntry[] = [];
  const seen = new Set<string>();
  for (const e of raw) {
    if (!e || typeof e !== "object" || !isFontFile(e.file) || seen.has(e.file)) continue;
    const name = cleanFontName(e.name) || nameFromFileName(e.file);
    seen.add(e.file);
    const was = Array.isArray(e.was) ? e.was.filter(isFontFile).slice(0, MAX_WAS) : [];
    out.push({ file: e.file, name, ...(e.hand === true ? { hand: true as const } : {}), ...(was.length ? { was } : {}) });
    if (out.length >= MAX_LIBRARY) break;
  }
  return out;
}

/** The font new text boxes start with: one of Whitey's or a file in her list, else Classic. */
export function sanitizeDefaultFont(raw: unknown, library: readonly FontEntry[]): string {
  if (typeof raw !== "string") return CLASSIC;
  if (builtinFont(raw)) return raw;
  return library.some((f) => f.file === raw) ? raw : CLASSIC;
}

/** What kind of font file these bytes are, by their first four bytes. Font collections (.ttc) are not supported. */
export function sniffFont(bytes: Uint8Array): FontExt | "collection" | null {
  if (bytes.length < 12) return null;
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (tag === "\u0000\u0001\u0000\u0000" || tag === "true") return "ttf";
  if (tag === "OTTO") return "otf";
  if (tag === "wOFF") return "woff";
  if (tag === "wOF2") return "woff2";
  if (tag === "ttcf") return "collection";
  return null;
}

/** The format word an @font-face rule uses for a file of this kind. */
export function fontFormat(ext: FontExt): string {
  return ext === "ttf" ? "truetype" : ext === "otf" ? "opentype" : ext;
}

export function fontExtOf(file: string): FontExt {
  return file.slice(file.lastIndexOf(".") + 1) as FontExt;
}

const MIME: Record<FontExt, string> = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };
export function fontMime(ext: FontExt): string {
  return MIME[ext];
}

interface NameRecord {
  platform: number;
  encoding: number;
  language: number;
  id: number;
  text: string;
}

function utf16be(b: Uint8Array, start: number, len: number): string {
  let s = "";
  for (let i = start; i + 1 < start + len; i += 2) s += String.fromCharCode((b[i] << 8) | b[i + 1]);
  return s;
}

function latin1(b: Uint8Array, start: number, len: number): string {
  let s = "";
  for (let i = start; i < start + len; i++) s += String.fromCharCode(b[i]);
  return s;
}

/**
 * The family and style names inside a TrueType or OpenType file (its "name" table),
 * preferring English names. WOFF files are compressed, so they give null here.
 */
export function readFontNames(bytes: Uint8Array): { family: string; subfamily: string } | null {
  const ext = sniffFont(bytes);
  if (ext !== "ttf" && ext !== "otf") return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (o: number) => dv.getUint16(o);
  const u32 = (o: number) => dv.getUint32(o);
  try {
    const numTables = u16(4);
    let nameAt = -1;
    let nameLen = 0;
    for (let i = 0; i < numTables; i++) {
      const rec = 12 + i * 16;
      if (rec + 16 > bytes.length) return null;
      if (latin1(bytes, rec, 4) === "name") {
        nameAt = u32(rec + 8);
        nameLen = u32(rec + 12);
        break;
      }
    }
    if (nameAt < 0 || nameAt + 6 > bytes.length) return null;
    const end = Math.min(bytes.length, nameAt + nameLen);
    const count = u16(nameAt + 2);
    const strings = nameAt + u16(nameAt + 4);
    const records: NameRecord[] = [];
    for (let i = 0; i < count; i++) {
      const r = nameAt + 6 + i * 12;
      if (r + 12 > end) break;
      const [platform, encoding, language, id, len, off] = [u16(r), u16(r + 2), u16(r + 4), u16(r + 6), u16(r + 8), u16(r + 10)];
      if (![1, 2, 4, 16, 17].includes(id)) continue;
      const start = strings + off;
      if (start + len > bytes.length) continue;
      let text: string | null = null;
      if (platform === 3 || platform === 0) text = utf16be(bytes, start, len);
      else if (platform === 1 && encoding === 0) text = latin1(bytes, start, len);
      if (text !== null) records.push({ platform, encoding, language, id, text });
    }
    // English (US) Windows names first, then any Windows name, then Mac or Unicode names.
    const rank = (r: NameRecord) => (r.platform === 3 && r.language === 0x409 ? 0 : r.platform === 3 ? 1 : r.platform === 1 && r.language === 0 ? 2 : 3);
    const pick = (...ids: number[]) => {
      for (const id of ids) {
        const hit = records.filter((r) => r.id === id && cleanFontName(r.text)).sort((a, b) => rank(a) - rank(b))[0];
        if (hit) return cleanFontName(hit.text);
      }
      return "";
    };
    const family = pick(16, 1, 4);
    if (!family) return null;
    return { family, subfamily: pick(17, 2) };
  } catch {
    return null;
  }
}

/** A name from a file name she picked, when the font itself has none: "My-Font_Bold.ttf" → "My Font Bold". */
export function nameFromFileName(fileName: string): string {
  const stem = fileName.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "");
  return cleanFontName(stem.replace(/[-_]+/g, " ")) || "My font";
}

/** The name the Font list shows: "Roboto", "Roboto Bold", "Roboto Light Italic" ("Regular" is left out). */
export function fontDisplayName(names: { family: string; subfamily: string } | null, fileName: string): string {
  if (!names) return nameFromFileName(fileName);
  const sub = names.subfamily;
  const plain = !sub || /^(regular|normal|book|roman|plain|standard)$/i.test(sub) || names.family.toLowerCase().endsWith(sub.toLowerCase());
  return cleanFontName(plain ? names.family : `${names.family} ${sub}`);
}

/** Two of her fonts can share a name (two versions of one font): the newer gets "(2)", "(3)", … */
export function uniqueFontName(name: string, library: readonly FontEntry[]): string {
  const taken = new Set(library.map((f) => f.name.toLowerCase()));
  for (const b of BUILTIN_FONTS) taken.add(b.name.toLowerCase());
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const next = `${name} (${n})`;
    if (!taken.has(next.toLowerCase())) return next;
  }
}

/** The CSS family a font is registered under. Her fonts get a private name, so they never clash with installed fonts. */
export function fontFamily(ref: string): string | null {
  const b = builtinFont(ref);
  if (b) return b.family;
  return isFontFile(ref) ? `Whitey font ${ref.slice(0, 16)}` : null;
}

/** A CSS font-family list for a font, falling back to Classic for letters the font lacks. */
export function fontStack(ref: string | undefined | null): string {
  const family = ref ? fontFamily(ref) : null;
  return family ? `"${family}", ${CLASSIC_STACK}` : CLASSIC_STACK;
}

/** Her font files that text boxes among `items` use, with the name each text box remembers. */
export function fontFilesIn(items: readonly { type: string; font?: string; fontName?: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const it of items) {
    if (it.type !== "text" || !isFontFile(it.font)) continue;
    if (!out.has(it.font) || (!out.get(it.font) && it.fontName)) out.set(it.font, it.fontName ?? "");
  }
  return out;
}

/** The text a font is shown with in lists: the name in the font itself. */
export const FONT_SAMPLE = "Once upon a time, on a big white board.";
