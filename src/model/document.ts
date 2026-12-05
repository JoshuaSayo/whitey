import { isAssetName, sanitizeAssets } from "./assets";
import { DOC_FORMAT, DOC_VERSION, type Item, type View, type WhiteyDocument } from "./types";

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
};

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

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Validate one item; invalid items are dropped rather than failing the whole board. */
export function sanitizeItem(raw: any): Item | null {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string") return null;
  const groupId = typeof raw.groupId === "string" ? raw.groupId : undefined;
  const base = groupId ? { id: raw.id, groupId } : { id: raw.id };
  switch (raw.type) {
    case "stroke": {
      if (!Array.isArray(raw.points) || raw.points.length < 3 || raw.points.length % 3 !== 0) return null;
      if (!raw.points.every(isNum) || !isNum(raw.width) || typeof raw.color !== "string") return null;
      return { ...base, type: "stroke", color: raw.color, width: raw.width, pressure: !!raw.pressure, points: raw.points };
    }
    case "shape": {
      if (!["rect", "ellipse", "line", "arrow"].includes(raw.kind)) return null;
      if (![raw.x1, raw.y1, raw.x2, raw.y2, raw.width].every(isNum) || typeof raw.color !== "string") return null;
      return {
        ...base,
        type: "shape",
        kind: raw.kind,
        x1: raw.x1,
        y1: raw.y1,
        x2: raw.x2,
        y2: raw.y2,
        color: raw.color,
        width: raw.width,
        fill: !!raw.fill,
      };
    }
    case "note": {
      if (![raw.x, raw.y, raw.w, raw.h].every(isNum)) return null;
      const color = ["lemon", "peach", "mint", "sky", "lilac"].includes(raw.color) ? raw.color : "lemon";
      return {
        ...base,
        type: "note",
        x: raw.x,
        y: raw.y,
        w: raw.w,
        h: raw.h,
        text: typeof raw.text === "string" ? raw.text : "",
        color,
        fontSize: isNum(raw.fontSize) ? raw.fontSize : 20,
      };
    }
    case "image": {
      if (![raw.x, raw.y, raw.w, raw.h].every(isNum) || raw.w <= 0 || raw.h <= 0 || !isAssetName(raw.src)) return null;
      return { ...base, type: "image", x: raw.x, y: raw.y, w: raw.w, h: raw.h, src: raw.src };
    }
    case "text": {
      if (![raw.x, raw.y, raw.w, raw.h].every(isNum) || typeof raw.text !== "string") return null;
      return {
        ...base,
        type: "text",
        x: raw.x,
        y: raw.y,
        w: Math.max(1, raw.w),
        h: Math.max(1, raw.h),
        text: raw.text,
        color: typeof raw.color === "string" ? raw.color : "#26262e",
        fontSize: isNum(raw.fontSize) && raw.fontSize > 0 ? raw.fontSize : 24,
        ...(raw.bold === true ? { bold: true as const } : {}),
        ...(raw.italic === true ? { italic: true as const } : {}),
        ...(raw.align === "center" || raw.align === "right" ? { align: raw.align as "center" | "right" } : {}),
      };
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
  return {
    doc: {
      format: DOC_FORMAT,
      version: DOC_VERSION,
      items,
      view,
      meta: {
        created: typeof meta.created === "string" ? meta.created : now,
        modified: typeof meta.modified === "string" ? meta.modified : now,
        app: typeof meta.app === "string" ? meta.app : "unknown",
      },
    },
    droppedItems: dropped,
    migratedFrom: from !== DOC_VERSION ? from : null,
    assets: sanitizeAssets(migrated.assets),
  };
}

const round = (n: number, places: number) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

/**
 * Serialize compactly: coordinates rounded to 0.01 world units, pressure to 0.001.
 * `assets` (name → base64) embeds pictures, for board files meant to travel.
 */
export function serializeDocument(doc: WhiteyDocument, now = new Date(), assets?: Record<string, string>): string {
  const items = doc.items.map((it) => {
    if (it.type === "stroke") {
      const pts = it.points.map((v, i) => (i % 3 === 2 ? round(v, 3) : round(v, 2)));
      return { ...it, points: pts };
    }
    return it;
  });
  const { assets: _ignored, ...rest } = doc;
  const out: WhiteyDocument = {
    ...rest,
    items,
    view: { x: round(doc.view.x, 2), y: round(doc.view.y, 2), zoom: round(doc.view.zoom, 4) },
    meta: { ...doc.meta, modified: now.toISOString(), app: APP_VERSION },
  };
  if (assets && Object.keys(assets).length > 0) out.assets = assets;
  return JSON.stringify(out);
}
