import { canvasBlob } from "../render/canvas-blob";
import {
  assetExt,
  assetMime,
  hexOf,
  isAssetName,
  isSupportedImageType,
  MAX_ASSET_BYTES,
  type AssetMime,
} from "../model/assets";
import { drawSvg, isSvg } from "./svg";
import type { Platform } from "../platform/platform";

/** Pictures larger than this on either side are scaled down when added. */
export const MAX_IMAGE_SIDE = 4096;

export interface AddedAsset {
  name: string;
  /** Pixel size of the stored picture. */
  width: number;
  height: number;
  /** How large an SVG drawing should be shown, in screen pixels. */
  shown?: { width: number; height: number };
}

export class AssetError extends Error {}

// A zoom can retain its previous preview. Null means this WebView could not resize it.
type Ready = { state: "ready"; bitmap: ImageBitmap; full: boolean; touched: number; smaller?: ImageBitmap | null };
type Pending = { state: "loading"; done: Promise<void>; original: boolean; preview?: Ready; zoom: boolean };
const SETTLE_MS = 1500;
const byteSize = (bitmap: ImageBitmap) => bitmap.width * bitmap.height * 4;
type Entry = Pending | Ready | { state: "missing" };

export class AssetStore {
  private entries = new Map<string, Entry>();
  private active = 0;
  private waiting: (() => void)[] = [];
  private listeners = new Set<(name: string) => void>();
  private readonly previewSide: number;
  private readonly budget: number;
  private preparing = 0;
  // A crop editor holds its bitmap between pointer events. Exports can also
  // need full pixels after whenLoaded resolves, while waiting for fonts.
  originalsInUse = () => false;
  private detail = new Set<string>();
  private reducing = false;
  private reduceAfter = new Map<string, number>();

  constructor(private readonly platform: Platform) {
    this.previewSide = platform.mobile ? 1024 : 1536;
    this.budget = (platform.mobile ? 64 : 192) * 1024 * 1024;
  }

  read(name: string): Promise<Uint8Array> {
    return this.platform.readAsset(name);
  }

  onLoaded(fn: (name: string) => void): void {
    this.listeners.add(fn);
  }

  retain(names: readonly string[]) {
    const keep = new Set(names);
    for (const [name, entry] of this.entries) if (!keep.has(name)) this.release(name, entry);
  }

  private release(name: string, entry: Entry) {
    this.reduceAfter.delete(name);
    this.detail.delete(name);
    if (entry.state === "ready") {
      entry.bitmap.close();
      entry.smaller?.close();
    }
    if (entry.state === "loading") entry.preview?.bitmap.close();
    this.entries.delete(name);
  }

  // Evict cold, off-screen pixels only. Keep current references and allow
  // exports and the crop editor to finish using their source images.
  trim(visible: ReadonlySet<string>) {
    // Called before each paint. The largest use of a photo wins, even if
    // another copy is drawn as a thumbnail afterwards.
    this.detail.clear();
    if (this.preparing || !this.entries.size || this.originalsInUse()) return;
    const cold: [string, Ready][] = [];
    let bytes = 0;
    const cutoff = Date.now() - SETTLE_MS;
    for (const [name, entry] of this.entries) {
      if (entry.state !== "ready") continue;
      bytes += byteSize(entry.bitmap) + (entry.smaller ? byteSize(entry.smaller) : 0);
      if (!visible.has(name) && entry.touched < cutoff) cold.push([name, entry]);
    }
    if (bytes <= this.budget) return;
    for (const [name, entry] of cold.sort((a,b) => a[1].touched - b[1].touched)) {
      bytes -= byteSize(entry.bitmap) + (entry.smaller ? byteSize(entry.smaller) : 0);
      this.release(name, entry);
      if (bytes <= this.budget) return;
    }
    // A backup preview is optional when visible originals already fill the budget.
    for (const entry of this.entries.values()) {
      if (entry.state !== "ready" || !entry.smaller) continue;
      bytes -= byteSize(entry.smaller);
      entry.smaller.close();
      entry.smaller = undefined;
      if (bytes <= this.budget) return;
    }
  }

  bitmap(name: string, pixels = 0): ImageBitmap | null {
    const original = pixels > this.previewSide;
    if (original) {
      this.detail.add(name);
      this.reduceAfter.delete(name);
    }
    const e = this.entries.get(name);
    if (!e) { void this.load(name, original); return null; }
    if (e.state === "missing") return null;
    if (e.state === "loading") {
      if (original) e.original = e.zoom = true;
      return e.preview?.bitmap ?? null;
    }
    e.touched = Date.now();
    if (original && !e.full) void this.load(name, true, e);
    // Only the on-board renderer supplies a positive display size. A thumbnail
    // or export reading bitmap(name) must not change the requested resolution.
    if (pixels > 0 && e.full && !this.detail.has(name) && !this.reduceAfter.has(name) &&
        e.smaller !== null && Math.max(e.bitmap.width, e.bitmap.height) > this.previewSide) {
      this.reduceAfter.set(name, e.touched + SETTLE_MS);
      this.scheduleReduction();
    }
    return e.bitmap;
  }

  private scheduleReduction() {
    if (this.reducing || !this.reduceAfter.size) return;
    this.reducing = true;
    setTimeout(() => void this.reduceOriginals(), SETTLE_MS);
  }

  // One timer for all visible photos. A rapid zoom reversal cancels the
  // pending reduction, and resizes without a cached preview run one at a time.
  private async reduceOriginals() {
    try {
      for (const [name, due] of this.reduceAfter) {
        if (this.preparing || this.originalsInUse()) break;
        if (due > Date.now()) continue;
        const e = this.entries.get(name);
        if (e?.state !== "ready" || !e.full) {
          this.reduceAfter.delete(name);
          continue;
        }
        const small = e.smaller ?? await this.resize(e.bitmap);
        if (this.entries.get(name) !== e || this.reduceAfter.get(name) !== due || this.preparing || this.originalsInUse()) {
          if (small !== e.smaller) small?.close();
          continue;
        }
        this.reduceAfter.delete(name);
        if (!small) {
          e.smaller = null;
          continue;
        }
        e.bitmap.close();
        this.entries.set(name, {state: "ready", bitmap: small, full: false, touched: e.touched});
      }
    } finally {
      this.reducing = false;
      this.scheduleReduction();
    }
  }

  isMissing(name: string): boolean {
    return this.entries.get(name)?.state === "missing";
  }

  /** References can reuse reduced bitmaps. Never decode a whole board in parallel. */
  async preview(names: readonly string[], current: () => boolean): Promise<boolean> {
    for (const name of names) {
      if (!current()) return false;
      const entry = this.entries.get(name);
      if (!entry) await this.load(name, false);
      else if (entry.state === "loading") await entry.done;
    }
    return current() && names.every(name => !!this.bitmap(name));
  }

  /** Exports and cropping always request the stored pixels, even after a small preview. */
  async whenLoaded(names: readonly string[]): Promise<void> {
    this.preparing++;
    try {
      await Promise.all(names.map(async name => {
        const e = this.entries.get(name);
        if (e?.state === "missing") return;
        if (e?.state === "loading") {
          e.original = true;
          await e.done;
        } else if (!e?.full) await this.load(name, true, e);
        const ready = this.entries.get(name);
        if (ready?.state === "ready") {
          ready.touched = Date.now();
          if (this.reduceAfter.has(name)) this.reduceAfter.set(name, ready.touched + SETTLE_MS);
        }
      }));
    } finally { this.preparing--; }
  }

  private load(name: string, original: boolean, preview?: Ready): Promise<void> {
    const entry: Pending = { state: "loading", done: Promise.resolve(), original, preview, zoom: this.detail.has(name) };
    this.entries.set(name, entry);
    entry.done = this.decode(name, entry);
    return entry.done;
  }

  private async resize(bitmap: ImageBitmap): Promise<ImageBitmap | null> {
    const k = this.previewSide / Math.max(bitmap.width, bitmap.height);
    try {
      const small = await createImageBitmap(bitmap, {
        resizeWidth: Math.max(1, Math.round(bitmap.width * k)),
        resizeHeight: Math.max(1, Math.round(bitmap.height * k)),
        resizeQuality: "high",
      });
      if (Math.max(small.width, small.height) <= this.previewSide) return small;
      small.close();
    } catch { /* Older WebViews can render the original. */ }
    return null;
  }

  private async prepare(bitmap: ImageBitmap, entry?: Pending): Promise<Ready> {
    if (Math.max(bitmap.width, bitmap.height) > this.previewSide && !entry?.original) {
      const small = await this.resize(bitmap);
      // A zoom or export request may arrive while resizing.
      if (!small || entry?.original) return { state: "ready", bitmap, full: true, touched: Date.now(), smaller: small };
      bitmap.close();
      return { state: "ready", bitmap: small, full: false, touched: Date.now() };
    }
    return { state: "ready", bitmap, full: true, touched: Date.now() };
  }

  private async decode(name: string, entry: Pending): Promise<void> {
    if (this.active >= (this.platform.mobile ? 2 : 4)) await new Promise<void>(resume => this.waiting.push(resume));
    else this.active++;
    try {
      if (this.entries.get(name) !== entry) return;
      const bytes = await this.platform.readAsset(name);
      if (this.entries.get(name) !== entry) return;
      const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: assetMime(name) }));
      let ready = await this.prepare(bitmap, entry);
      if (this.entries.get(name) !== entry) { ready.bitmap.close(); ready.smaller?.close(); return; }
      if (entry.original && !ready.full) {
        ready.bitmap.close();
        ready = { state: "ready", bitmap: await createImageBitmap(new Blob([bytes as BlobPart])), full: true, touched: Date.now() };
        if (this.entries.get(name) !== entry) { ready.bitmap.close(); return; }
      }
      if (entry.preview && entry.zoom) ready.smaller = entry.preview.bitmap;
      else entry.preview?.bitmap.close();
      this.entries.set(name, ready);
    } catch (err) {
      if (this.entries.get(name) !== entry) return;
      console.warn("picture could not be loaded", name, err);
      entry.preview?.bitmap.close();
      this.entries.set(name, { state: "missing" });
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
    for (const l of this.listeners) l(name);
  }

  /**
   * Store a picture from the clipboard or a dropped file. Very large pictures are
   * scaled down, and types other than PNG/JPEG/GIF/WebP are converted to PNG.
   */
  async add(blob: Blob): Promise<AddedAsset> {
    if (isSvg(blob)) {
      let drawn;
      try {
        drawn = await drawSvg(blob);
      } catch (err) {
        console.warn("SVG could not be drawn", err);
        throw new AssetError("That SVG could not be drawn. Try saving it as a PNG.");
      }
      const { png, width, height } = drawn;
      return { ...(await this.add(png)), shown: { width, height } };
    }
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(blob);
    } catch {
      throw new AssetError("That picture could not be read. Try copying it again, or save it as PNG or JPEG.");
    }
    let bytes: Uint8Array;
    let mime: AssetMime;
    const tooBig = Math.max(bitmap.width, bitmap.height) > MAX_IMAGE_SIDE;
    if (isSupportedImageType(blob.type) && !tooBig && blob.size <= MAX_ASSET_BYTES) {
      bytes = new Uint8Array(await blob.arrayBuffer());
      mime = blob.type;
    } else {
      const k = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * k));
      const h = Math.max(1, Math.round(bitmap.height * k));
      mime = blob.type === "image/jpeg" ? "image/jpeg" : "image/png";
      const out = await encode(bitmap, w, h, mime);
      bitmap.close();
      bitmap = await createImageBitmap(out);
      bytes = new Uint8Array(await out.arrayBuffer());
    }
    if (bytes.byteLength > MAX_ASSET_BYTES) {
      bitmap.close();
      throw new AssetError("That picture is too large to add.");
    }
    const name = `${await digestName(bytes)}.${assetExt(mime)}`;
    const result = { name, width: bitmap.width, height: bitmap.height };
    try { await this.platform.saveAsset(name, bytes); }
    catch (err) { bitmap.close(); throw err; }
    const ready = await this.prepare(bitmap);
    const prev = this.entries.get(name);
    if (prev?.state === "ready" || prev?.state === "loading") ready.bitmap.close();
    else this.entries.set(name, ready);
    return result;
  }

  /** These pictures were just stored from a backup: look for them again if they were missing. */
  restored(names: readonly string[]): void {
    for (const name of names) if (this.entries.get(name)?.state === "missing") this.entries.delete(name);
  }

  /** Base64 copies of the given pictures, for a board file that carries its pictures. */
  async exportAssets(names: readonly string[]): Promise<{ assets: Record<string, string>; missing: number }> {
    const assets: Record<string, string> = {};
    let missing = 0;
    for (const name of names) {
      try {
        assets[name] = toBase64(await this.platform.readAsset(name));
      } catch {
        missing++;
      }
    }
    return { assets, missing };
  }

  /**
   * Store pictures embedded in an opened board file. Each one must match its
   * content-hash name, so a file can never replace a different stored picture.
   * Returns how many could not be stored.
   */
  async importAssets(assets: Record<string, string>): Promise<number> {
    let failed = 0;
    for (const [name, b64] of Object.entries(assets)) {
      try {
        if (!isAssetName(name)) throw new Error("bad name");
        const bytes = fromBase64(b64);
        const expected = name.slice(0, name.indexOf("."));
        if (canHash() && (await digestHex(bytes)).slice(0, expected.length) !== expected) throw new Error("content does not match");
        await this.platform.saveAsset(name, bytes);
        if (this.entries.get(name)?.state === "missing") this.entries.delete(name);
      } catch (err) {
        console.warn("embedded picture skipped", name, err);
        failed++;
      }
    }
    return failed;
  }
}

async function encode(bitmap: ImageBitmap, w: number, h: number, mime: AssetMime): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, w, h);
  const blob = await canvasBlob(canvas, mime, 0.92);
  if (!blob) throw new AssetError("That picture could not be converted.");
  return blob;
}

export const canHash = () => typeof crypto !== "undefined" && !!crypto.subtle;

export async function digestHex(bytes: Uint8Array): Promise<string> {
  return hexOf(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}

/** SHA-256 of the bytes (so the same picture is stored once), or a random name without WebCrypto. */
export async function digestName(bytes: Uint8Array): Promise<string> {
  if (canHash()) return digestHex(bytes);
  const rand = new Uint8Array(16);
  crypto.getRandomValues(rand);
  return hexOf(rand);
}

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
