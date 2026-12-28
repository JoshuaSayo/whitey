import { cleanMarks } from "./marks";
import { cleanSketch } from "./sketch";
import { canRound, canShade, cleanOutline } from "./outline-shape";
import { cleanTable } from "./table";
import { cleanBrush } from "./brushes";
import { cleanCovers } from "./covers";
import { cleanCut, cleanCuts } from "./cut";
import { isBoardId } from "./tabs";
import { readPose } from "./pose";
import { readLetter } from "./lettering";
import { cleanCrop, cleanPanel } from "./masks";
import { cleanTopic } from "./mindmap";
import { cleanConnector, followTargets } from "./connectors";
import { isAssetName, sanitizeAssets, sanitizeEmbeds } from "./assets";
import { cardFields } from "./edge";
import { cleanFontName, isFontFile, isFontRef } from "./fonts";
import { cleanLook } from "./hand-look";
import { cleanUrl, placeholderTitle } from "./links";
import { DEFAULT_NOTE_COLOR, NOTE_PAPERS, normalizeHex } from "./palettes";
import {
  DOC_FORMAT,
  DOC_VERSION,
  type BoardLook,
  type Cut,
  type HandLook,
  type Item,
  type PaperColor,
  type Pattern,
  type Spot,
  type View,
  type WhiteyDocument,
} from "./types";

export const APP_VERSION: string = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";

export function createDocument(now = new Date()): WhiteyDocument {
  return {
    format: DOC_FORMAT,
    version: DOC_VERSION,
    items: [],
    view: { x: -80, y: -80, zoom: 1 },
    meta: { created: now.toISOString(), modified: now.toISOString(), app: APP_VERSION },
  };
}

export class DocumentError extends Error {
  constructor(
    message: string,
    readonly code: "not-json" | "not-whitey" | "too-new" | "invalid",
  ) {
    super(message);
  }
}

/**
 * Migrations upgrade a raw document from version N to N+1. Each entry must be a pure
 * function. Older files are upgraded on load; the original file is kept in backups
 * because the app snapshots the workspace before rewriting it.
 */
export type Migration = (raw: any) => any;
export const MIGRATIONS: Record<number, Migration> = {
  // 1 → 2 only added the image and text item types; existing items are unchanged.
  1: (doc) => ({ ...doc, version: 2 }),
  // 2 → 3 only added optional text styles (bold, italic, align); existing items are unchanged.
  2: (doc) => ({ ...doc, version: 3 }),
  // 3 → 4 only added optional fields (highlight, hidden, locked, rot, look, spots); existing items are unchanged.
  3: (doc) => ({ ...doc, version: 4 }),
  // 4 → 5: sticky notes keep a real color instead of one of five names (dash and opacity are new optional fields).
  4: (doc) => ({
    ...doc,
    version: 5,
    items: Array.isArray(doc.items) ? doc.items.map((it: any) => (it && it.type === "note" ? { ...it, color: noteColorValue(it.color) } : it)) : doc.items,
  }),
  // 5 → 6 only added fonts for text boxes (font, fontName) and embedded font files; existing text keeps Classic.
  5: (doc) => ({ ...doc, version: 6 }),
  // 6 → 7 only added link cards and optional fields (link, flipX, flipY, a picture's opacity); existing items are unchanged.
  6: (doc) => ({ ...doc, version: 7 }),
  // Existing arrows stay free. Only explicitly marked shapes follow other items.
  7: (doc) => ({ ...doc, version: 8 }),
  // Existing notes remain ordinary stickies until explicitly grown into a map.
  8: (doc) => ({ ...doc, version: 9 }),
  // No automatic conversion of existing rectangles or pictures.
  9: (doc) => ({ ...doc, version: 10 }),
  // Never infer lettering from a legacy combination of shapes and text.
  10: (doc) => ({ ...doc, version: 11 }),
  11: (doc) => ({ ...doc, version: 12 }),
  // Unmarked poses retain the original contours under existing strokes.
  12: (doc) => ({ ...doc, version: 13 }),
  // Existing items remain loose. Only new frames claim members.
  13: (doc) => ({ ...doc, version: 14 }),
  // Preserve the previous reverse paint order, even if a layer is moved later.
  14: (doc) => ({
    ...doc, version: 15,
    items: Array.isArray(doc.items) ? doc.items.map((it: any, i: number) =>
      it?.type === "shape" && it.frame ? { ...it, frameOrder: doc.items.length - 1 - i } : it) : doc.items,
  }),
  // Shape labels and polygon kinds are opt-in. Preserve existing text and frame membership.
  15: (doc) => ({ ...doc, version: 16 }),
  // Existing notes and pictures stay on their original layers.
  16: (doc) => ({ ...doc, version: 17 }),
  // Old files cannot claim a device-local destination through an unknown field.
  17: (doc) => ({ ...doc, version: 18, items: Array.isArray(doc.items) ? doc.items.map((it:any) =>
    it?.jump?.board !== undefined ? {...it, jump: undefined} : it) : doc.items }),
  // 18 → 19 only added brushes. Existing ink keeps the plain pen.
  18: (doc) => ({ ...doc, version: 19 }),
  // 19 → 20 only added more settings to brushes from files. Lines without them look as before.
  19: (doc) => ({ ...doc, version: 20 }),
  // 20 → 21 only added hand-drawn shapes. Existing shapes stay clean.
  20: (doc) => ({ ...doc, version: 21 }),
  // 21 → 22 only added tables. Existing items are unchanged.
  21: (doc) => ({ ...doc, version: 22 }),
  // 22 → 23 only added fill colors and free-form shapes. Existing shapes are unchanged.
  22: (doc) => ({ ...doc, version: 23 }),
  // 23 → 24 only added the look of handwriting fonts. Existing text is unchanged.
  23: (doc) => ({ ...doc, version: 24 }),
  // 24 → 25 only added more kinds of speech bubbles. Existing balloons are unchanged.
  24: (doc) => ({ ...doc, version: 25 }),
  // 25 → 26 only added styles on part of a text box. Existing text is unchanged.
  25: (doc) => ({ ...doc, version: 26 }),
  // 26 → 27 only added equations. Existing text is unchanged.
  26: (doc) => ({ ...doc, version: 27 }),
  // 27 → 28 only added smudges. Existing drawings and pictures are unchanged.
  27: (doc) => ({ ...doc, version: 28 }),
  // 28 → 29 only added Night paper. Existing boards keep their paper.
  28: (doc) => ({ ...doc, version: 29 }),
  // 29 → 30 only added corners, shadows, holes in free forms and placed labels. Existing shapes are unchanged.
  29: (doc) => ({ ...doc, version: 30 }),
  // 30 → 31 only added covers on pictures and GIFs that hold still. Existing pictures are unchanged.
  30: (doc) => ({ ...doc, version: 31 }),
};

/** A note's paper as "#rrggbb": a color, or one of the five names older boards used. Unknown values become Lemon. */
export function noteColorValue(raw: unknown): string {
  const named = NOTE_PAPERS.find((p) => p.id === raw);
  return named ? named.value : (normalizeHex(raw) ?? DEFAULT_NOTE_COLOR);
}

/** Opacity is kept only when it makes ink see-through (0.1 to 0.99), to two places. */
export function sanitizeOpacity(raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw >= 0.995) return undefined;
  return Math.round(Math.max(0.1, raw) * 100) / 100;
}

export const PATTERNS: readonly Pattern[] = ["dots", "grid", "lines", "plain"];
export const PAPER_COLORS: readonly PaperColor[] = ["cream", "white", "blush", "mint", "sky", "night"];

/** A valid board look, or undefined for the default (dotted cream paper) or anything unreadable. */
export function sanitizeLook(raw: any): BoardLook | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const pattern: Pattern = PATTERNS.includes(raw.pattern) ? raw.pattern : "dots";
  const paper: PaperColor = PAPER_COLORS.includes(raw.paper) ? raw.paper : "cream";
  return pattern === "dots" && paper === "cream" ? undefined : { pattern, paper };
}

/** Valid spots only (named, finite, positive zoom), names trimmed to 60 characters, ids unique. */
export function sanitizeSpots(raw: any): Spot[] {
  if (!Array.isArray(raw)) return [];
  const out: Spot[] = [];
  const seen = new Set<string>();
  for (const s of raw) {
    if (!s || typeof s !== "object" || typeof s.id !== "string" || seen.has(s.id)) continue;
    if (!isNum(s.x) || !isNum(s.y) || !isNum(s.zoom) || s.zoom <= 0) continue;
    const name = typeof s.name === "string" && s.name.trim() ? s.name.trim().slice(0, 60) : `Spot ${out.length + 1}`;
    seen.add(s.id);
    out.push({ id: s.id, name, x: s.x, y: s.y, zoom: s.zoom });
  }
  return out;
}

export function migrate(raw: any, migrations: Record<number, Migration> = MIGRATIONS, target = DOC_VERSION): any {
  let doc = raw;
  let v = Number(doc.version);
  if (!Number.isInteger(v) || v < 0) throw new DocumentError("Missing document version", "invalid");
  if (v > target)
    throw new DocumentError(`This board was saved by a newer Whitey (format ${v}). Please update Whitey.`, "too-new");
  while (v < target) {
    const step = migrations[v];
    if (!step) throw new DocumentError(`No migration from format ${v}`, "invalid");
    doc = step(doc);
    const next = Number(doc.version);
    if (next !== v + 1) throw new DocumentError(`Migration ${v} produced version ${next}`, "invalid");
    v = next;
  }
  return doc;
}

/** Ink for a line, shape or text whose own color can't be read. */
const DEFAULT_INK = "#26262e";
/** Only a real color is kept, written as it was. */
const inkColor = (raw: unknown): string => (normalizeHex(raw) ? (raw as string) : DEFAULT_INK);

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Dashes and opacity of pen ink and shapes, left out when they are off. */
function ink(raw: any): { dash?: true; opacity?: number } {
  const opacity = sanitizeOpacity(raw.opacity);
  return { ...(raw.dash === true ? { dash: true as const } : {}), ...(opacity !== undefined ? { opacity } : {}) };
}

/** A link on a note, text box, picture or shape: kept only when it is a clean web address. */
function link(raw: any): { link?: string } {
  const url = cleanUrl(raw.link);
  return url ? { link: url } : {};
}

/** A text box's font, left out for Classic or anything unknown; her fonts keep their name. */
function textFont(raw: any): { font?: string; fontName?: string; hand?: HandLook } {
  if (!isFontRef(raw.font)) return {};
  const name = isFontFile(raw.font) ? cleanFontName(raw.fontName) : "";
  const hand = isFontFile(raw.font) ? cleanLook(raw.hand) : undefined;
  return { font: raw.font, ...(name ? { fontName: name } : {}), ...(hand ? { hand } : {}) };
}

/** Validate one item; invalid items are dropped rather than failing the whole board. */
export function sanitizeItem(raw: any): Item | null {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string") return null;
  const groupId = typeof raw.groupId === "string" ? raw.groupId : undefined;
  const frame = raw.type === "shape" && raw.kind === "rect" && !raw.panel && typeof raw.frame === "string"
    ? raw.frame.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  const target = raw.jump;
  const jump = !raw.link && ["shape", "image", "note", "text", "table"].includes(raw.type) &&
    (target?.kind === "frame" || target?.kind === "spot") && typeof target.id === "string" && target.id && target.id.length <= 256
      && (target.board === undefined || isBoardId(target.board))
    ? { kind: target.kind, id: target.id, ...(target.board ? { board: target.board } : {}) } : undefined;
  const cut = ["stroke", "shape", "image"].includes(raw.type) && !frame ? cleanCuts(raw.cut) : undefined;
  const base = {
    id: raw.id as string,
    ...(cut ? { cut } : {}),
    ...(groupId && !frame ? { groupId } : {}),
    ...(jump ? { jump } : {}),
    ...(!frame && typeof raw.frameId === "string" && raw.frameId ? {frameId: raw.frameId as string} : {}),
    ...(!frame && typeof raw.panelId === "string" && raw.panelId && !raw.panel && raw.panelId !== raw.id
      ? { panelId: raw.panelId as string, ...(raw.bleed === true ? { bleed: true as const } : {}) } : {}),
    ...(raw.hidden === true ? { hidden: true as const } : {}),
    ...(raw.locked === true ? { locked: true as const } : {}),
  };
  // A turn is kept only when it is a real number that actually turns something.
  const rot = isNum(raw.rot) && Math.abs(raw.rot) > 1e-6 ? { rot: raw.rot as number } : {};
  switch (raw.type) {
    case "stroke": {
      if (!Array.isArray(raw.points) || raw.points.length < 3 || raw.points.length % 3 !== 0) return null;
      if (!raw.points.every(isNum) || !isNum(raw.width) || typeof raw.color !== "string") return null;
      const brush = cleanBrush(raw.brush);
      return {
        ...base,
        type: "stroke",
        color: inkColor(raw.color),
        width: raw.width,
        pressure: !!raw.pressure,
        points: raw.points,
        ...(raw.highlight === true ? { highlight: true as const } : brush ? { ...ink({ opacity: raw.opacity }), brush } : ink(raw)),
      };
    }
    case "shape": {
      const panel = cleanPanel(raw.panel);
      if (raw.panel && (!panel || !["rect", "ellipse"].includes(raw.kind))) return null;
      if (!["rect", "ellipse", "diamond", "triangle", "line", "arrow", "free"].includes(raw.kind)) return null;
      const outline = raw.kind === "free" ? cleanOutline(raw.outline) : undefined;
      if (raw.kind === "free" && !outline) return null;
      const paint = !frame && !panel && raw.kind !== "line" && raw.kind !== "arrow" ? normalizeHex(raw.paint) : null;
      if (![raw.x1, raw.y1, raw.x2, raw.y2, raw.width].every(isNum) || typeof raw.color !== "string") return null;
      return {
        ...base,
        type: "shape",
        kind: raw.kind,
        ...(panel ? { panel } : {}),
        x1: raw.x1,
        y1: raw.y1,
        x2: raw.x2,
        y2: raw.y2,
        color: inkColor(raw.color),
        width: raw.width,
        fill: !frame && !!raw.fill,
        ...(outline ? { outline } : {}),
        ...(paint ? { paint } : {}),
        ...(frame ? { frame } : {}),
        ...(frame && Number.isSafeInteger(raw.frameOrder) && raw.frameOrder >= 0 && raw.frameOrder < 2 ** 40
          ? { frameOrder: raw.frameOrder as number } : {}),
        ...((raw.kind === "line" || raw.kind === "arrow") && raw.connector ? { connector: cleanConnector(raw.connector) } : {}),
        ...(!frame && raw.kind !== "line" && raw.kind !== "arrow" ? rot : {}),
        ...(!frame && !panel && raw.kind !== "line" && raw.kind !== "arrow" &&
          typeof raw.label === "string" && raw.label.trim()
          ? { label: Array.from(raw.label.trim()).slice(0, 240).join("") } : {}),
        ...(!frame && !panel && cleanSketch(raw.sketch) ? { sketch: raw.sketch as number } : {}),
        ...(isNum(raw.round) && raw.round >= 0 && raw.round <= 1 && canRound(raw) ? { round: raw.round as number } : {}),
        ...(raw.shadow === true && canShade(raw) ? { shadow: true as const } : {}),
        ...ink(raw),
        ...link(raw),
      };
    }
    case "note": {
      if (![raw.x, raw.y, raw.w, raw.h].every(isNum)) return null;
      const color = noteColorValue(raw.color);
      const topic = cleanTopic(raw.topic);
      return {
        ...base,
        type: "note",
        ...(topic ? { topic, ...(isAssetName(raw.photo) ? {photo:raw.photo} : {}) } : cardFields(raw)),
        x: raw.x,
        y: raw.y,
        w: raw.w,
        h: raw.h,
        text: typeof raw.text === "string" ? raw.text : "",
        color,
        fontSize: isNum(raw.fontSize) ? raw.fontSize : 20,
        ...rot,
        ...link(raw),
      };
    }
    case "pose": {
      const pose=readPose(raw.pose);
      if(!pose||![raw.x,raw.y,raw.w,raw.h].every(isNum)||raw.w<=0||raw.h<=0)return null;
      return {...base,type:"pose",pose,x:raw.x,y:raw.y,w:raw.w,h:raw.h,...rot,
        ...(raw.flipX===true?{flipX:true as const}:{}),...(raw.flipY===true?{flipY:true as const}:{})};
    }
    case "image": {
      if (![raw.x, raw.y, raw.w, raw.h].every(isNum) || raw.w <= 0 || raw.h <= 0 || !isAssetName(raw.src)) return null;
      const opacity = sanitizeOpacity(raw.opacity);
      const crop = cleanCrop(raw.crop);
      if (raw.crop && !crop) return null;
      const smudge = cleanCut(raw.smudge);
      const covers = cleanCovers(raw.covers);
      return {
        ...base,
        type: "image",
        ...cardFields(raw),
        ...(crop ? { crop } : {}),
        ...(smudge ? { smudge } : {}),
        ...(covers ? { covers } : {}),
        ...(raw.still === true ? { still: true as const } : {}),
        x: raw.x,
        y: raw.y,
        w: raw.w,
        h: raw.h,
        src: raw.src,
        ...rot,
        ...(raw.flipX === true ? { flipX: true as const } : {}),
        ...(raw.flipY === true ? { flipY: true as const } : {}),
        ...(opacity !== undefined ? { opacity } : {}),
        ...link(raw),
      };
    }
    case "link": {
      const url = cleanUrl(raw.url);
      if (!url || ![raw.x, raw.y, raw.w, raw.h].every(isNum) || raw.w <= 0 || raw.h <= 0) return null;
      const title = typeof raw.title === "string" && raw.title.trim() ? raw.title.trim().slice(0, 300) : placeholderTitle(url);
      const by = typeof raw.by === "string" && raw.by.trim() ? raw.by.trim().slice(0, 120) : "";
      return {
        ...base,
        type: "link",
        x: raw.x,
        y: raw.y,
        w: raw.w,
        h: raw.h,
        url,
        title,
        ...(by ? { by } : {}),
        ...(isAssetName(raw.preview) ? { preview: raw.preview as string } : {}),
        ...rot,
      };
    }
    case "text": {
      if (![raw.x, raw.y, raw.w, raw.h].every(isNum) || typeof raw.text !== "string") return null;
      const letter = readLetter(raw.letter);
      const tex = !letter && raw.tex === true;
      const marks = letter || tex ? undefined : cleanMarks(raw.marks, raw.text.length);
      return {
        ...base,
        type: "text",
        x: raw.x,
        y: raw.y,
        w: Math.max(1, raw.w),
        h: Math.max(1, raw.h),
        text: raw.text,
        color: inkColor(raw.color),
        fontSize: isNum(raw.fontSize) && raw.fontSize > 0 ? raw.fontSize : 24,
        ...(tex ? { tex: true as const } : {
          ...(raw.bold === true ? { bold: true as const } : {}),
          ...(raw.italic === true ? { italic: true as const } : {}),
          ...(raw.align === "center" || raw.align === "right" ? { align: raw.align as "center" | "right" } : {}),
          ...textFont(raw),
        }),
        ...(letter ? {letter} : {}),
        ...(marks ? { marks } : {}),
        ...rot,
        ...link(raw),
      };
    }
    case "table": {
      const table = cleanTable(raw);
      if (!table) return null;
      return { ...base, type: "table", ...table, ...(cleanSketch(raw.sketch) ? { sketch: raw.sketch as number } : {}), ...rot, ...link(raw) };
    }
    default:
      return null;
  }
}

export interface ParseResult {
  doc: WhiteyDocument;
  droppedItems: number;
  migratedFrom: number | null;
  /** Pictures embedded in the file (only boards saved with "Save a copy as…" have them). */
  assets: Record<string, string>;
  /** Her font files embedded in the file, the same way. */
  fonts: Record<string, string>;
}

export function parseDocument(json: string): ParseResult {
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new DocumentError("File is not valid JSON", "not-json");
  }
  if (!raw || raw.format !== DOC_FORMAT) throw new DocumentError("Not a Whitey board", "not-whitey");
  const from = Number(raw.version);
  const migrated = migrate(raw);
  if (!Array.isArray(migrated.items)) throw new DocumentError("Board has no items list", "invalid");
  const items: Item[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const r of migrated.items) {
    const it = sanitizeItem(r);
    if (!it || seen.has(it.id)) {
      dropped++;
      continue;
    }
    seen.add(it.id);
    items.push(it);
  }
  const v = migrated.view ?? {};
  const view: View = {
    x: isNum(v.x) ? v.x : 0,
    y: isNum(v.y) ? v.y : 0,
    zoom: isNum(v.zoom) && v.zoom > 0 ? v.zoom : 1,
  };
  const now = new Date().toISOString();
  const meta = migrated.meta ?? {};
  const look = sanitizeLook(migrated.look);
  const spots = sanitizeSpots(migrated.spots);
  return {
    doc: {
      format: DOC_FORMAT,
      version: DOC_VERSION,
      items: [...followTargets(items)],
      view,
      ...(look ? { look } : {}),
      ...(spots.length ? { spots } : {}),
      meta: {
        created: typeof meta.created === "string" ? meta.created : now,
        modified: typeof meta.modified === "string" ? meta.modified : now,
        app: typeof meta.app === "string" ? meta.app : "unknown",
      },
    },
    droppedItems: dropped,
    migratedFrom: from !== DOC_VERSION ? from : null,
    assets: sanitizeAssets(migrated.assets),
    fonts: sanitizeEmbeds(migrated.fonts, isFontFile),
  };
}

const round = (n: number, places: number) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

/**
 * Serialize compactly: coordinates rounded to 0.01 world units, pressure to 0.001.
 * `assets` (name → base64) embeds pictures and `fonts` her font files, for board files meant to travel.
 */
export function serializeDocument(doc: WhiteyDocument, now = new Date(), assets?: Record<string, string>, fonts?: Record<string, string>): string {
  const short = (cut: Cut): Cut => cut.map((l) => l.map((v) => round(v, 3)));
  const items = doc.items.map((it) => {
    if (it.cut) it = { ...it, cut: it.cut.map(short) };
    if (it.type === "image" && it.smudge) it = { ...it, smudge: short(it.smudge) };
    if (it.type === "stroke") {
      const pts = it.points.map((v, i) => (i % 3 === 2 ? round(v, 3) : round(v, 2)));
      return { ...it, points: pts };
    }
    if (it.type === "table") {
      const size = (v: number) => round(v, 3);
      return { ...it, cols: it.cols.map(size), rows: it.rows.map(size), ...(it.rot ? { rot: round(it.rot, 5) } : {}) };
    }
    if ("rot" in it && it.rot !== undefined) return { ...it, rot: round(it.rot, 5) };
    return it;
  });
  const { assets: _ignored, fonts: _ignoredFonts, look: rawLook, spots: rawSpots, ...rest } = doc;
  const look = sanitizeLook(rawLook);
  const spots = (rawSpots ?? []).map((s) => ({ ...s, x: round(s.x, 2), y: round(s.y, 2), zoom: round(s.zoom, 4) }));
  const out: WhiteyDocument = {
    ...rest,
    ...(look ? { look } : {}),
    ...(spots.length ? { spots } : {}),
    items,
    view: { x: round(doc.view.x, 2), y: round(doc.view.y, 2), zoom: round(doc.view.zoom, 4) },
    meta: { ...doc.meta, modified: now.toISOString(), app: APP_VERSION },
  };
  if (assets && Object.keys(assets).length > 0) out.assets = assets;
  if (fonts && Object.keys(fonts).length > 0) out.fonts = fonts;
  return JSON.stringify(out);
}
