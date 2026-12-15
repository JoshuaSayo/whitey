import { assetMime } from "../model/assets";
import { parseDocument, serializeDocument } from "../model/document";
import { sniffFont, fontExtOf } from "../model/fonts";
import { HANDOFF_LIMIT, expectedCode, manifest, transferCode } from "../model/handoff";
import type { WhiteyDocument } from "../model/types";
import type { Platform } from "../platform/platform";
import { canHash, digestHex, fromBase64, toBase64 } from "./assets";

function limit(n: number) {
  if (n > HANDOFF_LIMIT)
    throw Error("This copy is over 32 MB. Try fewer pictures or use Save a copy for a larger file.");
}
function check(current: () => boolean) {
  if (!current()) throw Error("The board changed. Start the handoff again.");
  if (!canHash()) throw Error("File checks are unavailable here. Use Save a copy and Open instead.");
}
async function identity(json: string) {
  limit(json.length);
  const bytes = new TextEncoder().encode(json);
  limit(bytes.length);
  return { size: bytes.length, code: transferCode(await digestHex(bytes)) };
}

// Validate one attachment at a time before a picker opens or any local assets
// are written. Older boards may use a shortened digest as the file name.
async function verify(name: string, bytes: Uint8Array, font: boolean) {
  const what = font ? "font" : "picture";
  if (!bytes.length || !(await digestHex(bytes)).startsWith(name.split(".")[0]))
    throw Error("A " + what + " failed its file check. Restore it from the original board.");
  if (font) {
    if (sniffFont(bytes) !== fontExtOf(name))
      throw Error("A font could not be read. Restore it before transferring.");
  } else {
    try {
      const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: assetMime(name) }));
      bitmap.close();
    } catch {
      throw Error("A picture could not be read. Replace it before transferring.");
    }
  }
}
export async function prepareHandoff(doc: WhiteyDocument, platform: Platform, current: () => boolean) {
  check(current);
  const data = manifest(doc);
  const assets: Record<string, string> = {},
    fonts: Record<string, string> = {};
  let total = 0;
  for (const font of [false, true]) {
    for (const name of font ? data.fonts : data.images) {
      check(current);
      let bytes: Uint8Array;
      try {
        bytes = await (font ? platform.readFont(name) : platform.readAsset(name));
      } catch {
        throw Error(
          font
            ? "A font file is missing. Add it again or change the typeface."
            : "A picture is missing. Restore it or remove it from the board before transferring.",
        );
      }
      total += 4 * Math.ceil(bytes.length / 3);
      limit(total);
      await verify(name, bytes, font);
      check(current);
      (font ? fonts : assets)[name] = toBase64(bytes);
    }
  }
  const json = serializeDocument(doc, new Date(), assets, fonts);
  const id = await identity(json);
  check(current);
  const result = parseDocument(json);
  if (result.droppedItems || result.doc.items.length !== doc.items.length)
    throw Error("Some items could not be read back. Keep the original and try a backup.");
  return { ...id, json };
}

export async function inspectHandoff(name: string, json: string, current: () => boolean) {
  check(current);
  const id = await identity(json);
  const expected = expectedCode(name);
  if (expected && id.code !== expected)
    throw Error("The code does not match this file. Transfer it again from the original device.");
  check(current);
  const parsed = parseDocument(json);
  if (parsed.droppedItems) throw Error("Some items are damaged. Transfer a fresh copy from the original board.");
  const data = manifest(parsed.doc);
  const assets: Record<string, string> = {},
    fonts: Record<string, string> = {};
  for (const font of [false, true]) {
    for (const key of font ? data.fonts : data.images) {
      check(current);
      const value = (font ? parsed.fonts : parsed.assets)[key];
      if (!value)
        throw Error(
          "The copy is missing a " + (font ? "font" : "picture") + ". Make a fresh handoff from the original device.",
        );
      await verify(key, fromBase64(value), font);
      (font ? fonts : assets)[key] = value;
    }
  }
  check(current);
  return { ...id, doc: parsed.doc, assets, fonts };
}
export type CheckedBoard = Awaited<ReturnType<typeof inspectHandoff>>;

// A content-addressed store may already contain a file with this name.
// Verify the bytes actually available on this device before creating a tab.
export async function confirmStored(board: CheckedBoard, platform: Platform, current: () => boolean) {
  for (const font of [false, true]) {
    for (const [name, encoded] of Object.entries(font ? board.fonts : board.assets)) {
      check(current);
      try {
        const bytes = await (font ? platform.readFont(name) : platform.readAsset(name));
        const original = fromBase64(encoded);
        if (bytes.length !== original.length || !bytes.every((b, i) => b === original[i])) throw Error();
      } catch {
        throw Error(
          "A " +
            (font ? "font" : "picture") +
            " could not be verified on this device. Keep the original and check your storage.",
        );
      }
    }
  }
  check(current);
}
