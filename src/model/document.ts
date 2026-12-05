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
  // Example for the future:
  // 1: (doc) => ({ ...doc, version: 2, items: doc.items.map(...) }),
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
    default:
      return null;
  }
}

export interface ParseResult {
  doc: WhiteyDocument;
  droppedItems: number;
  migratedFrom: number | null;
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
  };
}

const round = (n: number, places: number) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

/** Serialize compactly: coordinates rounded to 0.01 world units, pressure to 0.001. */
export function serializeDocument(doc: WhiteyDocument, now = new Date()): string {
  const items = doc.items.map((it) => {
    if (it.type === "stroke") {
      const pts = it.points.map((v, i) => (i % 3 === 2 ? round(v, 3) : round(v, 2)));
      return { ...it, points: pts };
    }
    return it;
  });
  const out: WhiteyDocument = {
    ...doc,
    items,
    view: { x: round(doc.view.x, 2), y: round(doc.view.y, 2), zoom: round(doc.view.zoom, 4) },
    meta: { ...doc.meta, modified: now.toISOString(), app: APP_VERSION },
  };
  return JSON.stringify(out);
}
