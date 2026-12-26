import { normalizeHex, rgbToHex } from "../model/palettes";
import { fromExcalidraw, usedPictures, type Help, type Library, type Lost } from "../model/excalidraw";
import { serializeClip } from "../model/paste";
import { newId } from "../model/ids";
import type { Item } from "../model/types";
import type { Renderer } from "../render/renderer";
import { canvasBlob } from "../render/canvas-blob";
import { digestName, fromBase64, type AssetStore } from "./assets";
import type { FontStore } from "./fonts";

// The parts of an Excalidraw import that need the app: measuring text, storing pictures
// and reading color names. src/model/excalidraw.ts does the rest.

export interface ImportTools {
  renderer: Renderer;
  assets: AssetStore;
  fonts?: FontStore;
}

/** Drawings, libraries, and the notes of the Obsidian plugin. */
export const EXCALIDRAW_RE = /\.excalidraw(lib|\.md|\.json)?$/i;

/** "stick-figures.excalidrawlib" → "Stick figures" */
export function nameOf(file: string): string {
  const name = file.replace(/(\.excalidraw(lib)?)?(\.md|\.json)?$/i, "").replace(/[-_\s]+/g, " ").trim();
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const SVG = /^data:image\/svg\+xml/i;
/** SVG pictures are drawn at this size, so they stay sharp when she zooms in a little. */
const SVG_SIDE = 1600;

async function pictureBlob(dataUrl: string): Promise<Blob> {
  const comma = dataUrl.indexOf(",");
  const head = dataUrl.slice(5, comma), body = dataUrl.slice(comma + 1);
  const bytes = /;base64/i.test(head) ? fromBase64(body.replace(/\s+/g, "")) : new TextEncoder().encode(decodeURIComponent(body));
  const blob = new Blob([bytes as BlobPart], { type: head.split(";")[0].toLowerCase() });
  return SVG.test(dataUrl) ? svgToPng(blob) : blob;
}

export async function svgToPng(blob: Blob): Promise<Blob> {
  // As an <img>, an SVG can't run scripts or fetch anything.
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 512, h = img.naturalHeight || 512, k = SVG_SIDE / Math.max(w, h);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = await canvasBlob(canvas, "image/png", 1);
    if (!png) throw Error("This SVG could not be drawn.");
    return png;
  } finally {
    URL.revokeObjectURL(url);
  }
}

let probe: CanvasRenderingContext2D | null = null;
function cssColor(css: string): string | null {
  probe ??= document.createElement("canvas").getContext("2d")!;
  probe.fillStyle = "#010203";
  probe.fillStyle = css;
  const read = String(probe.fillStyle);
  if (read === "#010203") return null;
  const [r, g, b, a = 1] = read.match(/[\d.]+/g)?.map(Number) ?? [];
  if (read.startsWith("#")) return normalizeHex(read);
  return a < 0.02 ? null : rgbToHex({ r: 255 + (r - 255) * a, g: 255 + (g - 255) * a, b: 255 + (b - 255) * a });
}

async function helper(t: ImportTools, pictures: ReadonlyMap<string, string>): Promise<Help> {
  // Words are measured in Whitey's fonts, so those have to be there first.
  await Promise.all(["caveat", "inter", "jetbrains-mono"].map((f) => t.fonts?.load(f)));
  return { pictures, measure: (text, size, max, look) => t.renderer.measureText(text, size, max, look), color: cssColor };
}

/** A drawing's items, with its pictures stored. */
export async function importDrawing(t: ImportTools, elements: Record<string, any>[], files: ReadonlyMap<string, string>): Promise<{ items: Item[]; lost: Lost }> {
  const pictures = new Map<string, string>();
  for (const id of usedPictures(elements)) {
    const data = files.get(id);
    if (!data) continue;
    try {
      pictures.set(id, (await t.assets.add(await pictureBlob(data))).name);
    } catch (err) {
      console.warn("Excalidraw picture skipped", id, err);
    }
  }
  return fromExcalidraw(elements, await helper(t, pictures));
}

export interface ReadyPart {
  /** The same drawing always gets the same id, so adding a library twice doesn't double it. */
  id: string;
  name: string;
  items: Item[];
  clip: string;
}

/** Everything in a library as My Stuff entries. Each one is a group, so it moves as one thing. */
export async function readyParts(t: ImportTools, library: Library, title: string): Promise<{ parts: ReadyPart[]; lost: Lost }> {
  const help = await helper(t, new Map());
  const parts: ReadyPart[] = [];
  const total: Lost = {};
  for (const [i, part] of library.parts.entries()) {
    const { items, lost } = fromExcalidraw(part.elements, help);
    for (const k of Object.keys(lost) as (keyof Lost)[]) total[k] = (total[k] ?? 0) + lost[k]!;
    if (!items.some((it) => !it.hidden)) continue;
    const groupId = newId("g");
    const one = items.length > 1 ? items.map((it): Item => (it.type === "shape" && it.frame ? it : { ...it, groupId })) : items;
    parts.push({
      id: "xl_" + (await digestName(new TextEncoder().encode(JSON.stringify(part.elements)))).slice(0, 32),
      name: part.name || (library.parts.length > 1 ? `${title} ${i + 1}` : title),
      items: one, clip: serializeClip(one),
    });
  }
  return { parts: parts.filter((p, i) => parts.findIndex((o) => o.id === p.id) === i), lost: total };
}
