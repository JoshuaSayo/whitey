import { referencedAssets } from "./assets";
import { fontFilesIn } from "./fonts";
import { portableItem } from "./portable";
import { isHidden, type WhiteyDocument } from "./types";

// A handoff is a regular board, with a short comparison code in its file name.
// Bound the full JSON including base64, not just the original attachments.
export const HANDOFF_LIMIT = 32 * 1024 * 1024;
export function handoffCopy(doc: WhiteyDocument, all: boolean): WhiteyDocument {
  const kept = all ? doc.items : doc.items.filter((it) => !isHidden(it));
  const frames = new Set(kept.filter((it) => it.type === "shape" && it.frame).map((it) => it.id));
  const spots = new Set(doc.spots?.map((s) => s.id));
  const items = kept.map(portableItem).map((it) => {
    if (!it.jump || (it.jump.kind === "spot" ? spots : frames).has(it.jump.id)) return it;
    const { jump: _jump, ...rest } = it;
    return rest;
  });
  const { assets: _a, fonts: _f, ...rest } = doc;
  return { ...rest, items };
}
export function manifest(doc: WhiteyDocument) {
  const images = referencedAssets(doc.items);
  const fonts = [...fontFilesIn(doc.items).keys()];
  return {
    count: doc.items.length,
    hidden: doc.items.filter(isHidden).length,
    images,
    fonts,
    localLinks: doc.items.filter((it) => it.jump?.board).length,
    frames: doc.items.filter((it) => it.type === "shape" && it.frame).length,
  };
}
export function transferCode(hash: string) {
  return hash.slice(0, 12).toUpperCase().match(/.{4}/g)!.join("-");
}
export function transferName(title: string, code: string) {
  const label = Array.from(
    title
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  )
    .slice(0, 54)
    .join("")
    .replace(/[. ]+$/g, "");
  return (label || "Board") + " - Whitey " + code + ".whitey";
}
const tagged = / - Whitey ([0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4})(?: ?\(\d+\))?\.whitey$/i;
export function expectedCode(name: string) {
  return tagged.exec(name)?.[1]?.toUpperCase();
}
export function boardTitle(name: string) {
  return (
    name
      .replace(tagged, "")
      .replace(/\.whitey$/i, "")
      .trim() || "Board"
  );
}
export function transferSize(bytes: number) {
  return bytes < 1024
    ? bytes + " B"
    : bytes < 1048576
      ? Math.ceil(bytes / 1024) + " KB"
      : (bytes / 1048576).toFixed(1) + " MB";
}
