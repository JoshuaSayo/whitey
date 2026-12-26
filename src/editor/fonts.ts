import { loadEquations } from "../render/equation";
import { HAND_FONT, handLabel } from "../model/sketch";
import {
  BUILTIN_FONTS,
  CLASSIC,
  MAX_FONT_BYTES,
  builtinFont,
  cleanFontName,
  fontDisplayName,
  fontExtOf,
  fontFamily,
  fontFilesIn,
  fontFormat,
  fontMime,
  fontStack,
  isFontFile,
  readFontNames,
  sanitizeDefaultFont,
  sanitizeFontLibrary,
  sniffFont,
  replacing,
  uniqueFontName,
  type BuiltinFontId,
  type FontEntry,
} from "../model/fonts";
import { handwritingFont, readHandwriting } from "../model/handwriting-file";
import { newLook } from "../model/hand-look";
import { type Handwriting } from "../model/handwriting";
import type { HandLook, Item } from "../model/types";
import type { Platform } from "../platform/platform";
import { canHash, digestHex, digestName, fromBase64, toBase64 } from "./assets";

// Whitey's four fonts ship inside the app as variable WOFF2 files (one per style and
// subset), so they look the same on her PC and her phone, offline.
const FILES = import.meta.glob("../assets/fonts/*.woff2", { query: "?url", import: "default", eager: true }) as Record<string, string>;

const SUBSETS = {
  latin:
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  "latin-ext":
    "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
} as const;

/** Weight range and styles of each bundled font. Caveat has no italic: the browser slants it. */
const BUILTIN_FILES: Record<BuiltinFontId, { weight: string; styles: ("normal" | "italic")[] }> = {
  lora: { weight: "400 700", styles: ["normal", "italic"] },
  inter: { weight: "100 900", styles: ["normal", "italic"] },
  "jetbrains-mono": { weight: "100 800", styles: ["normal", "italic"] },
  caveat: { weight: "400 700", styles: ["normal"] },
};

interface FaceSpec {
  url: string;
  style: "normal" | "italic";
  weight: string;
  unicodeRange: string;
}

function builtinFaces(id: BuiltinFontId): FaceSpec[] {
  const spec = BUILTIN_FILES[id];
  const out: FaceSpec[] = [];
  for (const style of spec.styles) {
    for (const [subset, unicodeRange] of Object.entries(SUBSETS)) {
      const url = FILES[`../assets/fonts/${id}-${subset}-wght-${style}.woff2`];
      if (url) out.push({ url, style, weight: spec.weight, unicodeRange });
    }
  }
  return out;
}

export class FontError extends Error {}

type State = "loading" | "ready" | "missing";

/** What adding a font file ended with. */
export interface AddedFont {
  entry: FontEntry;
  /** False when she already had this exact font. */
  added: boolean;
}

/**
 * Her font list and the fonts' loading. Whitey's fonts load from the app the first
 * time a text box (or the Font list) uses them; her own files load from
 * Documents\Whitey\fonts (the app's own storage on Android). Listeners hear when a
 * font finishes loading, so the board can lay its text out again.
 */
export class FontStore {
  private states = new Map<string, State>();
  private pending = new Map<string, Promise<void>>();
  private listeners = new Set<() => void>();
  /** Handwriting made in Whitey, by its font file. */
  private hands = new Map<string, Handwriting>();
  private lib: FontEntry[] = [];
  private def = CLASSIC;
  /** Called when her list or the default font changes, so the app saves them. */
  persist: () => void = () => {};

  constructor(private readonly platform: Platform) {}

  /** Read her list and default font from settings.json. */
  restore(library: unknown, textFont: unknown): void {
    this.lib = sanitizeFontLibrary(library);
    this.def = sanitizeDefaultFont(textFont, this.lib);
  }

  get library(): readonly FontEntry[] {
    return this.lib;
  }

  /** The font new text boxes start with ("classic" for none). */
  get defaultFont(): string {
    return this.def;
  }

  setDefault(ref: string): void {
    const next = sanitizeDefaultFont(ref, this.lib);
    if (next === this.def) return;
    this.def = next;
    if (next !== CLASSIC) void this.load(next);
    this.persist();
    this.emit();
  }

  /** Font fields for a new text box: the default font, with her font's name. */
  newTextFont(): { font?: string; fontName?: string; hand?: HandLook } {
    return this.textFont(this.def);
  }

  /** Font fields for text in `ref`. Handwriting gets a random look of its own. */
  textFont(ref: string): { font?: string; fontName?: string; hand?: HandLook } {
    if (ref === CLASSIC) return {};
    const mine = this.lib.find((f) => f.file === ref);
    return { font: ref, ...(mine ? { fontName: mine.name } : {}), ...(mine?.hand || this.hands.has(ref) ? { hand: newLook() } : {}) };
  }

  onChange(fn: () => void): void {
    this.listeners.add(fn);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  /** A font's name: Whitey's, hers from her list, the name a text box remembers, or "Missing font". */
  nameOf(ref: string, remembered?: string): string {
    return builtinFont(ref)?.name ?? this.lib.find((f) => f.file === ref)?.name ?? (remembered || "Missing font");
  }

  /** Has this font loaded, is it on its way, or could it not be found? Starts loading it. */
  state(ref: string): State {
    if (ref === CLASSIC) return "ready";
    const s = this.states.get(ref);
    if (s) return s;
    void this.load(ref);
    return "loading";
  }

  /**
   * The font a text box shows: its own, or (when her file is missing on this device) a
   * font of hers with the same name, or null for Classic.
   */
  resolve(t: { font?: string; fontName?: string }): string | null {
    const ref = t.font;
    if (!ref) return null;
    if (this.state(ref) !== "missing") return ref;
    if (isFontFile(ref) && t.fontName) {
      const name = t.fontName.toLowerCase();
      const same = this.lib.find((f) => f.file !== ref && f.name.toLowerCase() === name);
      if (same && this.state(same.file) !== "missing") return same.file;
    }
    return null;
  }

  /** CSS font-family list for a text box (Classic while its font loads or when it is missing). */
  stackFor(t: { font?: string; fontName?: string }): string {
    const ref = this.resolve(t);
    // Characters she hasn't written show in Whitey's own handwritten font.
    return ref && this.hands.has(ref) ? `"${fontFamily(ref)}", ${fontStack(HAND_FONT)}` : fontStack(ref);
  }

  /** The strokes a text box draws with, when its font is handwriting made in Whitey. */
  handOf(t: { font?: string; fontName?: string }): Handwriting | null {
    return this.hands.get(this.resolve(t) ?? "") ?? null;
  }

  /** Load a font (once); resolves when it is ready or known to be missing. */
  load(ref: string): Promise<void> {
    if (ref === CLASSIC) return Promise.resolve();
    const known = this.pending.get(ref);
    if (known) return known;
    this.states.set(ref, "loading");
    const done = (async () => {
      try {
        const family = fontFamily(ref);
        if (!family) throw new Error("unknown font");
        const b = builtinFont(ref);
        const faces = b
          ? builtinFaces(b.id as BuiltinFontId).map(
              (f) => new FontFace(family, `url("${f.url}") format("woff2")`, { style: f.style, weight: f.weight, unicodeRange: f.unicodeRange }),
            )
          : [new FontFace(family, (await this.readFile(ref)) as BufferSource)];
        if (!faces.length) throw new Error("font files are missing from the app");
        await Promise.all(faces.map((f) => f.load()));
        if (this.hands.has(ref)) await this.load(HAND_FONT);
        for (const f of faces) document.fonts.add(f);
        this.states.set(ref, "ready");
      } catch (err) {
        console.warn("font could not be loaded", ref, err);
        this.states.set(ref, "missing");
      }
      this.emit();
    })();
    this.pending.set(ref, done);
    return done;
  }

  private async readFile(ref: string): Promise<Uint8Array> {
    const bytes = await this.platform.readFont(ref);
    this.noteHand(ref, bytes);
    return bytes;
  }

  /** Remember the strokes in a font Whitey made. True when it is one. */
  private noteHand(file: string, bytes: Uint8Array): boolean {
    const hand = readHandwriting(bytes);
    if (hand) this.hands.set(file, hand);
    return !!hand;
  }

  /** Wait for the fonts these items show, and what draws their equations (before an export draws them). */
  async whenReady(items: readonly Item[]): Promise<void> {
    if (items.some((it) => it.type === "text" && it.tex)) await loadEquations();
    const refs = new Set<string>();
    for (const it of items) {
      if (it.type === "text" && it.font) refs.add(it.font);
      else if (handLabel(it)) refs.add(HAND_FONT);
    }
    await Promise.all([...refs].map((r) => this.load(r)));
    // A missing file may have a stand-in of the same name: load those too.
    const more = new Set<string>();
    for (const it of items) if (it.type === "text" && it.font) more.add(this.resolve(it) ?? CLASSIC);
    await Promise.all([...more].map((r) => this.load(r)));
  }

  /** Names of her fonts that text among `items` uses but this device doesn't have. */
  async missingIn(items: readonly Item[]): Promise<string[]> {
    const used = fontFilesIn(items);
    await this.whenReady(items);
    const out: string[] = [];
    for (const [file, name] of used) {
      if (this.resolve({ font: file, fontName: name }) === null) out.push(name || "a font without a name");
    }
    return out;
  }

  /** Read and check a font file she picked, keep a copy, and add it to her list. */
  async add(file: Blob, fileName: string): Promise<AddedFont> {
    if (file.size > MAX_FONT_BYTES) throw new FontError("That font file is too big (over 40 MB).");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ext = sniffFont(bytes);
    if (ext === "collection") throw new FontError("That's a font collection (.ttc). Pick one .ttf or .otf file instead.");
    if (!ext) throw new FontError(`${fileName} isn't a font file Whitey can use. Pick a .ttf or .otf file.`);
    const name = `${await digestName(bytes)}.${ext}`;
    const had = this.lib.find((f) => f.file === name);
    if (had) return { entry: had, added: false };
    // It must open as a real font before Whitey keeps it.
    const face = new FontFace(fontFamily(name)!, bytes as BufferSource);
    try {
      await face.load();
    } catch {
      throw new FontError(`${fileName} looks damaged, so Whitey can't use it.`);
    }
    const hand = this.noteHand(name, bytes);
    if (hand) await this.load(HAND_FONT);
    await this.platform.saveFont(name, bytes);
    document.fonts.add(face);
    this.states.set(name, "ready");
    this.pending.set(name, Promise.resolve());
    const entry: FontEntry = { file: name, name: uniqueFontName(fontDisplayName(readFontNames(bytes), fileName), this.lib), ...(hand ? { hand: true as const } : {}) };
    this.lib = [...this.lib, entry];
    this.persist();
    this.emit();
    return { entry, added: true };
  }

  /**
   * Keep handwriting as a font in her list, in place of the version it was edited from.
   * Text elsewhere keeps the old file, so its letters don't change by themselves.
   */
  async saveHand(hand: Handwriting, replaces?: string): Promise<FontEntry> {
    const others = this.lib.filter((f) => f.file !== replaces);
    const name = uniqueFontName(cleanFontName(hand.name) || "My handwriting", others);
    const bytes = handwritingFont({ ...hand, name });
    const { entry } = await this.add(new Blob([bytes as BlobPart]), `${name}.ttf`);
    if (!replaces || replaces === entry.file) return entry;
    const kept = replacing({ ...entry, name }, this.lib.find((f) => f.file === replaces));
    const at = this.lib.findIndex((f) => f.file === replaces);
    const lib = this.lib.filter((f) => f.file !== replaces && f.file !== entry.file);
    lib.splice(at < 0 ? lib.length : at, 0, kept);
    this.lib = lib;
    if (this.def === replaces) this.def = kept.file;
    this.persist();
    this.emit();
    return kept;
  }

  /** Her handwriting as a file for other apps, or null when `file` isn't handwriting. */
  async exportHand(file: string): Promise<{ name: string; bytes: Uint8Array } | null> {
    await this.load(file);
    const hand = this.hands.get(file);
    if (!hand) return null;
    const name = this.nameOf(file, hand.name);
    return { name: `${name.replace(/[\\/:*?"<>|]/g, "").trim() || "My handwriting"}.ttf`, bytes: handwritingFont({ ...hand, name }) };
  }

  /** Take a font off her list. Its file stays, so text that already uses it keeps it. */
  remove(file: string): void {
    if (!this.lib.some((f) => f.file === file)) return;
    this.lib = this.lib.filter((f) => f.file !== file);
    if (this.def === file) this.def = CLASSIC;
    this.persist();
    this.emit();
  }

  /** Base64 copies of her font files the text uses, for a board copy that carries its fonts. */
  async exportFiles(items: readonly Item[]): Promise<{ fonts: Record<string, string>; missing: number }> {
    const fonts: Record<string, string> = {};
    let missing = 0;
    for (const file of fontFilesIn(items).keys()) {
      try {
        fonts[file] = toBase64(await this.platform.readFont(file));
      } catch {
        missing++;
      }
    }
    return { fonts, missing };
  }

  /** Put a stored font file in her list, under its own name. True when the list changed. */
  private keep(file: string, bytes: Uint8Array, remembered?: string): boolean {
    if (this.states.get(file) === "missing") {
      this.states.delete(file);
      this.pending.delete(file);
    }
    let added = false;
    if (!this.lib.some((f) => f.file === file || f.was?.includes(file))) {
      const own = readFontNames(bytes);
      const name = own ? fontDisplayName(own, file) : cleanFontName(remembered) || fontDisplayName(null, file);
      this.lib = [...this.lib, { file, name: uniqueFontName(name, this.lib), ...(readHandwriting(bytes) ? { hand: true as const } : {}) }];
      added = true;
    }
    void this.load(file);
    return added;
  }

  /** Add fonts that storage just unpacked from a backup of all boards. Returns how many are not usable fonts. */
  async restored(files: readonly string[], items: readonly Item[]): Promise<number> {
    const remembered = fontFilesIn(items);
    let failed = 0;
    let changed = false;
    for (const file of files) {
      try {
        const bytes = await this.platform.readFont(file);
        if (sniffFont(bytes) !== fontExtOf(file)) throw new Error("not that kind of font");
        changed = this.keep(file, bytes, remembered.get(file)) || changed;
      } catch (err) {
        console.warn("restored font skipped", file, err);
        failed++;
      }
    }
    if (changed) this.persist();
    return failed;
  }

  /**
   * Keep the fonts inside an opened board copy and add them to her list (named by
   * the font itself, or by the name its text boxes remember). Each file must match
   * its content-hash name. Returns how many could not be kept.
   */
  async importFiles(files: Record<string, string>, items: readonly Item[]): Promise<number> {
    const remembered = fontFilesIn(items);
    let failed = 0;
    let changed = false;
    for (const [file, b64] of Object.entries(files)) {
      try {
        if (!isFontFile(file)) throw new Error("bad name");
        const bytes = fromBase64(b64);
        const expected = file.slice(0, file.indexOf("."));
        if (canHash() && (await digestHex(bytes)).slice(0, expected.length) !== expected) throw new Error("content does not match");
        if (sniffFont(bytes) !== fontExtOf(file)) throw new Error("not that kind of font");
        await this.platform.saveFont(file, bytes);
        changed = this.keep(file, bytes, remembered.get(file)) || changed;
      } catch (err) {
        console.warn("embedded font skipped", file, err);
        failed++;
      }
    }
    if (changed) this.persist();
    return failed;
  }

  /** @font-face rules (fonts as data) for the fonts these items show, so an SVG looks the same anywhere. */
  async embedCss(items: readonly Item[]): Promise<string> {
    await this.whenReady(items);
    const refs = new Set<string>();
    for (const it of items) {
      if (it.hidden) continue;
      if (handLabel(it) && this.state(HAND_FONT) === "ready") refs.add(HAND_FONT);
      if (it.type !== "text") continue;
      const r = this.resolve(it);
      // Handwriting is drawn as outlines there; only the characters she hasn't written need a font.
      if (r) refs.add(this.hands.has(r) ? HAND_FONT : r);
    }
    const rules: string[] = [];
    for (const ref of refs) {
      const family = fontFamily(ref)!;
      try {
        const b = builtinFont(ref);
        if (b) {
          for (const f of builtinFaces(b.id as BuiltinFontId)) {
            const bytes = new Uint8Array(await (await fetch(f.url)).arrayBuffer());
            rules.push(
              `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${toBase64(bytes)}) format("woff2");font-style:${f.style};font-weight:${f.weight};unicode-range:${f.unicodeRange}}`,
            );
          }
        } else {
          const ext = fontExtOf(ref);
          const bytes = await this.platform.readFont(ref);
          rules.push(`@font-face{font-family:"${family}";src:url(data:${fontMime(ext)};base64,${toBase64(bytes)}) format("${fontFormat(ext)}")}`);
        }
      } catch (err) {
        console.warn("font left out of the SVG", ref, err);
      }
    }
    return rules.join("\n");
  }

  /** Start loading Whitey's fonts and hers in the background, so the Font list shows each in its own font. */
  preloadAll(): void {
    for (const b of BUILTIN_FONTS) if (b.id !== CLASSIC) this.state(b.id);
    for (const f of this.lib) this.state(f.file);
  }
}
