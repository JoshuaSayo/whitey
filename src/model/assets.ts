// Picture files ("assets") are stored next to the board, named by a hash of their
// bytes plus an extension. Items only hold that name. Pure helpers, no DOM.

export type AssetMime = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

const EXT: Record<AssetMime, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

/** Same rule as the Rust side (`valid_asset_name` in storage.rs). */
export const ASSET_NAME_RE = /^[0-9a-f]{16,64}\.(png|jpg|gif|webp)$/;

export const MAX_ASSET_BYTES = 40 * 1024 * 1024;

export function isAssetName(name: unknown): name is string {
  return typeof name === "string" && ASSET_NAME_RE.test(name);
}

export function isSupportedImageType(mime: string): mime is AssetMime {
  return mime in EXT;
}

export function assetExt(mime: AssetMime): string {
  return EXT[mime];
}

export function assetMime(name: string): AssetMime {
  const ext = name.slice(name.lastIndexOf(".") + 1);
  const hit = (Object.keys(EXT) as AssetMime[]).find((m) => EXT[m] === ext);
  return hit ?? "image/png";
}

/** Hex string of a digest, used as the asset's file name. */
export function hexOf(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, "0");
  return s;
}

/** Collect the asset names that a list of items refers to. */
export function referencedAssets(items: readonly { type: string; src?: string; preview?: string; photo?: string; brush?: unknown }[]): string[] {
  const out = new Set<string>();
  for (const it of items) {
    if (it.type === "image" && it.src && isAssetName(it.src)) out.add(it.src);
    if (it.type === "note" && isAssetName(it.photo)) out.add(it.photo);
    if (it.type === "stroke" && it.brush && typeof it.brush === "object") {
      const { tip, grain } = it.brush as { tip?: string; grain?: string };
      for (const name of [tip, grain]) if (isAssetName(name)) out.add(name);
    }
    // A link card's preview picture is stored the same way.
    if (it.type === "link" && it.preview && isAssetName(it.preview)) out.add(it.preview);
  }
  return [...out];
}

const B64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** Keep only well-formed entries of an embedded asset map from a board file. */
export function sanitizeAssets(raw: unknown): Record<string, string> {
  return sanitizeEmbeds(raw, isAssetName);
}

/** Keep only entries of an embedded file map (name → base64) whose names pass `isName`. */
export function sanitizeEmbeds(raw: unknown, isName: (name: string) => boolean): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (isName(k) && typeof v === "string" && v.length > 0 && v.length % 4 === 0 && B64.test(v)) out[k] = v;
  }
  return out;
}
