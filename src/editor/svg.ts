import { canvasBlob } from "../render/canvas-blob";

// SVG drawings are turned into pictures when they are added, so none of their code ends up on a board (D141).

const MAX_BYTES = 10 * 1024 * 1024;
/** More drawn parts than this can freeze the app. */
const MAX_PARTS = 500_000;
/** Drawn larger than it is shown, so it stays sharp when she zooms in. */
const SHARPER = 4, MIN_SIDE = 1024, MAX_SIDE = 4096;
/** Icons are often 24 pixels: show them large enough to pick up. */
const MIN_SHOWN = 160;

/** Some computers don't know the type of .svg files. */
export function isSvg(file: Blob & { name?: string }): boolean {
  return file.type === "image/svg+xml" || (!file.type && /\.svg$/i.test(file.name ?? ""));
}

export interface SvgPicture {
  png: Blob;
  /** How large to show it, in screen pixels. */
  width: number;
  height: number;
}

/**
 * How much is drawn once everything that points to another part is followed: a small
 * file can repeat itself millions of times. Stops counting at MAX_PARTS.
 * shortcut: parts that only a stylesheet or a picture inside points to aren't counted, follow those if such files turn up.
 */
function parts(root: Element): number {
  const named = new Map([...root.querySelectorAll("[id]")].reverse().map((el) => [el.id, el]));
  const known = new Map<Element, number>();
  const count = (el: Element): number => {
    const had = known.get(el);
    if (had !== undefined) return had;
    known.set(el, 0); // Browsers don't draw a part that contains itself.
    let n = 1;
    for (const a of el.attributes) for (const [, id] of a.value.matchAll(/#([^\s"')]+)/g)) {
      const to = named.get(id);
      if (to) n += count(to);
    }
    for (const child of el.children) n += count(child);
    n = Math.min(n, MAX_PARTS + 1);
    known.set(el, n);
    return n;
  };
  return count(root);
}

/** The size it asks for in screen pixels. Without one, that of its view box. */
function sizeOf(svg: SVGSVGElement): { w: number; h: number } {
  const length = ({ baseVal: v }: SVGAnimatedLength) =>
    v.unitType === SVGLength.SVG_LENGTHTYPE_NUMBER || v.unitType >= SVGLength.SVG_LENGTHTYPE_PX ? v.value : 0;
  const w = length(svg.width), h = length(svg.height);
  const box = svg.hasAttribute("viewBox") ? svg.viewBox.baseVal : null;
  const ratio = box && box.width > 0 && box.height > 0 ? box.width / box.height : 0;
  if (w > 0 && h > 0) return { w, h };
  if (!ratio) return { w: w || 300, h: h || 150 };
  if (w > 0) return { w, h: w / ratio };
  if (h > 0) return { w: h * ratio, h };
  return { w: box!.width, h: box!.height };
}

/** Draw an SVG file as a picture. Throws when it can't be read or is too much to draw. */
export async function drawSvg(file: Blob): Promise<SvgPicture> {
  if (file.size > MAX_BYTES) throw Error("too big");
  // Reading it this way runs and loads nothing.
  const svg = new DOMParser().parseFromString(await file.text(), "image/svg+xml").documentElement;
  if (!(svg instanceof SVGSVGElement) || svg.querySelector("parsererror")) throw Error("not an SVG");
  if (parts(svg) > MAX_PARTS) throw Error("too many parts");
  const { w, h } = sizeOf(svg);
  const long = Math.max(w, h);
  if (!Number.isFinite(long) || long <= 0) throw Error("no size");
  const k = Math.min(MAX_SIDE, Math.max(MIN_SIDE, long * SHARPER)) / long;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  if (!svg.hasAttribute("viewBox")) svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("width", String(canvas.width));
  svg.setAttribute("height", String(canvas.height));
  // As an <img>, an SVG can't run scripts or fetch anything. From a blob: address,
  // one with web page parts inside would keep the canvas from being read.
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await img.decode();
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const png = await canvasBlob(canvas, "image/png", 1);
  canvas.width = canvas.height = 0;
  if (!png) throw Error("could not be drawn");
  const show = Math.max(1, MIN_SHOWN / long);
  return { png, width: w * show, height: h * show };
}
