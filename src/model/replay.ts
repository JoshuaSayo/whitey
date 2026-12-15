import { portableItem } from "./portable";
import { recrop, resolvePanels } from "./masks";
import { sanitizeItem } from "./document";
import { emptyBBox, itemBBox, unionBBox } from "./geometry";
import { forOutput,isHidden, type ImageItem, type Item } from "./types";

// A recording is a local companion file. Store changed immutable items once per
// commit. Most frames contain only one new stroke, even on a very large board.
export interface Frame {
  at: number;
  put: Item[];
  remove: string[];
  order?: string[];
  draw?: string;
}
export interface Tape { version: 1; frames: Frame[] }
export const MAX_BYTES = 16 * 1024 * 1024;
export const emptyTape = (): Tape => ({ version: 1, frames: [] });

export function changeFrame(before: readonly Item[], after: readonly Item[], at: number): Frame | null {
  const old = new Map(before.map(i => [i.id, i]));
  const next = new Set(after.map(i => i.id));
  const remove = before.filter(i => !next.has(i.id)).map(i => i.id);
  const put = after.filter(i => old.get(i.id) !== i);
  const order = before.filter(i => next.has(i.id)).map(i => i.id);
  for (const item of put) if (!old.has(item.id)) order.push(item.id);
  const reordered = after.some((item, i) => order[i] !== item.id);
  if (!put.length && !remove.length && !reordered) return null;
  const f: Frame = { at, put, remove };
  if (reordered) f.order = after.map(i => i.id);
  if (!remove.length && put.length === 1 && put[0].type === "stroke" && !old.has(put[0].id)) f.draw = put[0].id;
  return f;
}

function apply(items: Map<string, Item>, frame: Frame) {
  for (const id of frame.remove) items.delete(id);
  for (const it of frame.put) items.set(it.id, it);
  if (frame.order) {
    if (frame.order.length !== items.size || new Set(frame.order).size !== items.size) throw Error("Invalid layer order");
    const ordered = frame.order.map(id => items.get(id));
    items.clear();
    for (const it of ordered) {
      if (!it) throw Error("Missing layer");
      items.set(it.id, it);
    }
  }
}

export function parseTape(json: string): Tape {
  const data = JSON.parse(json);
  const tape = emptyTape();
  if (data?.version !== 1 || !Array.isArray(data.frames)) throw Error("Unsupported recording");
  const items = new Map<string, Item>();
  const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(id => typeof id === "string");
  for (const raw of data.frames) {
    if (!Number.isSafeInteger(raw?.at) || raw.at < 0 || raw.at <= (tape.frames.at(-1)?.at ?? -1) ||
        !Array.isArray(raw.put) || !strings(raw.remove) || (raw.order !== undefined && !strings(raw.order))) {
      throw Error("Invalid frame");
    }
    const put = raw.put.map((value: unknown) => {
      const item = sanitizeItem(value);
      if (!item || item.hidden) throw Error("Invalid layer");
      return portableItem(item);
    });
    const frame: Frame = { at: raw.at, put, remove: raw.remove, order: raw.order, draw: raw.draw };
    apply(items, frame);
    tape.frames.push(frame);
  }
  return tape;
}

// For older boards the only truthful reconstruction is the surviving layers,
// in stacking order. There is no way to infer deleted strokes or edit timings.
export function sketchTape(items: readonly Item[]): Tape {
  const frames = items.filter(forOutput).map((it, i) => ({
    at: (i + 1) * 520, put: [portableItem(it)], remove: [], draw: it.type === "stroke" ? it.id : undefined,
  }));
  return { version: 1, frames };
}

export function visibleItems(items: readonly Item[]): Item[] {
  return items.filter(i => !isHidden(i)).map(portableItem);
}

export class Timeline {
  private state = new Map<string, Item>();
  private guides = new Set<string>();
  private protectedPictures = new Map<string, ImageItem>();
  private index = 0;
  readonly length: number;
  readonly art: Item[];
  readonly bounds;
  constructor(readonly tape: Tape, private exclude = new Set<string>(), private omitPictures = false, current: readonly Item[] = []) {
    // A new crop must also protect earlier, untrimmed frames on export.
    for (const frame of tape.frames) for (const it of frame.put) {
      if (it.type === "image" && (it.crop || it.panelId)) this.protectedPictures.set(it.id, it);
    }
    for (const it of current) {
      if(it.type==="pose"&&!forOutput(it))this.guides.add(it.id);
      if (it.type === "image" && (it.crop || it.panelId || this.protectedPictures.has(it.id))) this.protectedPictures.set(it.id, it);
    }
    this.length = Math.max(1800, (tape.frames.at(-1)?.at ?? 0) + 900);
    this.art = tape.frames.flatMap(f => f.put).map(i => this.protect(i)).filter(i => this.include(i));
    this.bounds = this.art.reduce((b, i) => unionBBox(b, itemBBox(i)), emptyBBox());
  }
  private protect(i: Item): Item {
    if (i.type !== "image") return i;
    const latest = this.protectedPictures.get(i.id);
    // Preserve motion when the only restriction is a source-space crop.
    if (!latest || latest === i) return i;
    if (i.panelId || latest.panelId || i.src !== latest.src) return latest;
    return recrop(i, latest.crop);
  }
  private include(i: Item) {
    return forOutput(i) && !this.guides.has(i.id) && !this.exclude.has(i.id) && (!this.omitPictures || (i.type !== "image" && i.type !== "link"));
  }
  at(ms: number): Item[] {
    const frames = this.tape.frames;
    if (this.index && frames[this.index - 1].at > ms) {
      this.state.clear();
      this.index = 0;
    }
    while (this.index < frames.length && frames[this.index].at <= ms) apply(this.state, frames[this.index++]);
    const list = [...this.state.values()].filter(i => this.include(i));
    const next = frames[this.index];
    const stroke = next?.put[0];
    // Reveal a new stroke progressively. Transforms and erasures remain atomic.
    if (stroke?.type === "stroke" && next.draw === stroke.id && this.include(stroke)) {
      const start = Math.max(frames[this.index - 1]?.at ?? 0, next.at - 1100);
      if (ms > start) {
        const n = Math.max(1, Math.ceil(stroke.points.length / 3 * (ms - start) / (next.at - start)));
        list.push({ ...stroke, points: stroke.points.slice(0, n * 3) });
      }
    }
    return [...resolvePanels(list.map(i => this.protect(i)))];
  }
}
