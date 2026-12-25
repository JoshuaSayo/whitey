// Reads the handwriting on the board in the background so Find can search it.
// Lines are re-read only when their strokes change (moving or resizing keeps the
// reading). Nothing is read until the device says it can (Windows and the
// Linux app have one built in; on Android she downloads the model first, after being asked).

import { inkLines, inkStrokesForRecognizer, type InkEntry, type InkLine } from "../model/ink";
import type { Item, StrokeItem } from "../model/types";
import type { InkStatus, Platform } from "../platform/platform";
import type { Editor } from "./editor";

export type InkState = "checking" | "unavailable" | "needs-download" | "downloading" | "reading" | "ready" | "error";

/** Strokes to read together: the ones given, else those with these ids on the board. */
export interface ReadableLine { ids: string[]; strokes?: StrokeItem[] }

/** Lines sent to the recognizer per call. */
const BATCH = 12;
/** Wait this long after the last change before reading new handwriting. */
const SETTLE_MS = 2000;

export class InkIndex {
  state: InkState = "checking";
  status: InkStatus | null = null;
  /** Lines read so far and lines on the board (for "Reading your handwriting… 12 of 40"). */
  done = 0;
  total = 0;
  error = "";
  private entries = new Map<string, InkEntry>();
  private lines: InkLine[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private started: Promise<void> | null = null;
  private again = false;
  private listeners = new Set<() => void>();

  constructor(
    private readonly platform: Platform,
    private readonly editor: Editor,
  ) {
    editor.onChange((kinds) => {
      if (kinds.has("load")) {
        this.entries.clear();
        this.lines = [];
      }
      if (kinds.has("items")) this.schedule(SETTLE_MS);
    });
  }

  onChange(fn: () => void): void {
    this.listeners.add(fn);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  /**
   * Ask the device whether it can read handwriting, then read the board if it can.
   * Runs once (a little after start, or when Find first opens); later calls wait for it.
   */
  start(): Promise<void> {
    this.started ??= this.check();
    return this.started;
  }

  private async check(): Promise<void> {
    this.status = await this.platform.inkStatus();
    this.error = "";
    this.state = this.status.available ? "ready" : this.status.needsDownload ? "needs-download" : "unavailable";
    this.emit();
    if (this.status.available) this.schedule(0);
  }

  /** Android: she agreed to download the handwriting model. */
  async download(): Promise<void> {
    this.state = "downloading";
    this.error = "";
    this.emit();
    try {
      await this.platform.downloadInkModel();
      await this.check();
    } catch (err) {
      this.state = "needs-download";
      this.error = err instanceof Error ? err.message : String(err);
      this.emit();
      throw err;
    }
  }

  /** Is there handwriting on the board at all? */
  hasInk(): boolean {
    return this.editor.items.some((i) => i.type === "stroke");
  }

  /** What has been read so far, for the lines on the board now. */
  readings(): InkEntry[] {
    const out: InkEntry[] = [];
    for (const l of this.lines) {
      const e = this.entries.get(l.key);
      if (e) out.push(e);
    }
    return out;
  }

  schedule(ms: number): void {
    if (!this.status?.available) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, ms);
  }

  private async run(): Promise<void> {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    try {
      do {
        this.again = false;
        await this.readOnce();
      } while (this.again);
    } finally {
      this.running = false;
    }
  }

  /** A lasso may contain only part of a Find result. Always read its exact strokes.
   * Let Find and the dialog share one native recognizer without overlapping calls. */
  private queue: Promise<void> = Promise.resolve();
  private batch(lines: ReadableLine[], byId: Map<string, Item>): Promise<string[][]> {
    const read = this.queue.then(() => this.platform.recognizeInk(lines.map(l => {
      const strokes = l.strokes ?? l.ids.map(id => byId.get(id)).filter((s): s is StrokeItem => s?.type === "stroke");
      return { ids: l.ids, strokes: inkStrokesForRecognizer(strokes) };
    })));
    this.queue = read.then(() => {}, () => {});
    return read;
  }

  async readSelection(lines: readonly ReadableLine[], live: () => boolean): Promise<string[][]> {
    const byId = new Map(this.editor.items.map(i => [i.id, i]));
    const result: string[][] = [];
    for (let i = 0; i < lines.length && live(); i += BATCH) {
      const batch = lines.slice(i, i + BATCH);
      const readings = await this.batch(batch, byId);
      batch.forEach((_, n) => result.push([...new Set((readings[n] ?? []).map(t => t.trim()).filter(Boolean))]));
    }
    return result;
  }

  private async readOnce(): Promise<void> {
    const items = this.editor.items;
    this.lines = inkLines(items).filter((l) => !l.drawing);
    const keep = new Set(this.lines.map((l) => l.key));
    for (const k of this.entries.keys()) if (!keep.has(k)) this.entries.delete(k);
    const pending = this.lines.filter((l) => !this.entries.has(l.key));
    this.total = this.lines.length;
    this.done = this.total - pending.length;
    this.state = pending.length ? "reading" : "ready";
    this.emit();
    if (pending.length === 0) return;
    const byId = new Map(items.map((i) => [i.id, i]));
    for (let i = 0; i < pending.length; i += BATCH) {
      if (this.again) return; // the board changed: start over with fresh lines
      const batch = pending.slice(i, i + BATCH);
      let results: string[][];
      try {
        results = await this.batch(batch, byId);
      } catch (err) {
        console.warn("handwriting could not be read", err);
        this.state = "error";
        this.error = err instanceof Error ? err.message : String(err);
        this.emit();
        return;
      }
      if (items !== this.editor.items) return;
      batch.forEach((l, n) => {
        const texts = (results[n] ?? []).map((t) => t.trim()).filter(Boolean);
        this.entries.set(l.key, { ids: l.ids, texts });
      });
      this.done += batch.length;
      this.emit();
    }
    this.state = "ready";
    this.emit();
  }
}
