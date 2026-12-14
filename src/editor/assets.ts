import {
  assetExt,
  assetMime,
  hexOf,
  isAssetName,
  isSupportedImageType,
  MAX_ASSET_BYTES,
  type AssetMime,
} from "../model/assets";
import type { Platform } from "../platform/platform";

/** Pictures larger than this on either side are scaled down when added. */
export const MAX_IMAGE_SIDE = 4096;

export interface AddedAsset {
  name: string;
  /** Pixel size of the stored picture. */
  width: number;
  height: number;
}

export class AssetError extends Error {}

type Entry = { state: "loading"; done: Promise<void> } | { state: "ready"; bitmap: ImageBitmap } | { state: "missing" };

/**
 * Stores pasted pictures through the platform (Documents\Whitey\assets in the app)
 * and keeps decoded bitmaps for drawing. Pictures load lazily the first time they
 * are drawn; listeners hear when one is ready so the board can redraw.
 */
export class AssetStore {
  private entries = new Map<string, Entry>();
  private active = 0;
  private waiting: (() => void)[] = [];

  /** Release discarded boards' decoded RGBA buffers. Undo can reload the asset. */
  retain(names: readonly string[]) {
    const keep = new Set(names);
    for (const [name, entry] of this.entries) if (!keep.has(name)) {
      if (entry.state === "ready") entry.bitmap.close();
      this.entries.delete(name);
    }
  }
  private listeners = new Set<(name: string) => void>();

  constructor(private readonly platform: Platform) {}

  onLoaded(fn: (name: string) => void): void {
    this.listeners.add(fn);
  }

  /** The decoded picture, or null while it loads or when it is missing. Starts loading on first use. */
  bitmap(name: string): ImageBitmap | null {
    const e = this.entries.get(name);
    if (e?.state === "ready") return e.bitmap;
    if (!e) void this.load(name);
    return null;
  }

  isMissing(name: string): boolean {
    return this.entries.get(name)?.state === "missing";
  }

  /** Wait until these pictures are decoded (or known to be missing), e.g. before an export. */
  async whenLoaded(names: readonly string[]): Promise<void> {
    await Promise.all(
      names.map((n) => {
        const e = this.entries.get(n);
        if (!e) return this.load(n);
        return e.state === "loading" ? e.done : undefined;
      }),
    );
  }

  private load(name: string): Promise<void> {
    // decode() starts with an await, so this entry is in place before it finishes.
    const entry: Entry = { state: "loading", done: Promise.resolve() };
    this.entries.set(name, entry);
    entry.done = this.decode(name, entry);
    return entry.done;
  }

  private async decode(name: string, entry: Entry): Promise<void> {
    // Keep only two mobile or four desktop decodes in flight, including thumbnails.
    if (this.active >= (this.platform.mobile ? 2 : 4)) await new Promise<void>(resume => this.waiting.push(resume));
    else this.active++;
    try {
      if (this.entries.get(name) !== entry) return;
      const bytes = await this.platform.readAsset(name);
      const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: assetMime(name) }));
      if (this.entries.get(name) !== entry) { bitmap.close(); return; }
      this.entries.set(name, { state: "ready", bitmap });
    } catch (err) {
      if (this.entries.get(name) !== entry) return;
      console.warn("picture could not be loaded", name, err);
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
    await this.platform.saveAsset(name, bytes);
    const prev = this.entries.get(name);
    if (prev?.state === "ready") bitmap.close();
    else this.entries.set(name, { state: "ready", bitmap });
    const ready = this.entries.get(name) as { state: "ready"; bitmap: ImageBitmap };
    return { name, width: ready.bitmap.width, height: ready.bitmap.height };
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
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92));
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
