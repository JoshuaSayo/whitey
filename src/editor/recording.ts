import type { Editor } from "./editor";
import type { Platform } from "../platform/platform";
import { changeFrame, emptyTape, MAX_BYTES, parseTape, Timeline, visibleItems } from "../model/replay";
import type { Item } from "../model/types";

const bytes = (json: string) => new TextEncoder().encode(json).length;

// One active recorder per window. Switching tabs or restarting always pauses it.
// Writes are serialized and always carry the id captured before the async call.
export class Recording {
  tape = emptyTape();
  size = 0;
  running = false;
  private id = "";
  private last: Item[] = [];
  private since = 0;
  private dirty = false;
  private timer?: ReturnType<typeof setTimeout>;
  private writing: Promise<void> = Promise.resolve();

  constructor(private ed: Editor, private platform: Platform, private status: (text?: string) => void) {
    ed.onHistoryStep = loading => {
      if (!this.running) return;
      if (loading) this.pause();
      else if (!ed.inTransient) this.capture();
    };
  }

  async open(board: string): Promise<void> {
    if (board === this.id) return;
    this.pause();
    await this.flush();
    if (this.dirty) throw Error("Could not save your last recording. Try again before switching recordings.");
    const json = await this.platform.loadReplay(board);
    const next = json ? parseTape(json) : emptyTape();
    this.id = board;
    this.tape = next;
    this.size = json ? bytes(json) : 0;
    this.last = new Timeline(next).at(Infinity);
  }

  start() {
    if (!this.id || this.running || this.ed.readOnly) return;
    this.since = performance.now() - (this.tape.frames.at(-1)?.at ?? 0);
    this.running = true;
    this.capture(true);
    this.status();
  }

  private capture(first = false) {
    const after = visibleItems(this.ed.items);
    const frames = this.tape.frames;
    const at = frames.length ? Math.max(frames.at(-1)!.at + 80, Math.round(performance.now() - this.since)) : 0;
    const change = changeFrame(this.last, after, at);
    if (!change && frames.length) return;
    const f = change ?? { at, put: [], remove: [] };
    if (first) delete f.draw;
    const cost = bytes(JSON.stringify(f)) + 1;
    if (this.size + cost + 64 > MAX_BYTES) {
      this.pause();
      this.status("Recording full. Export it, then clear the recording to start a new one.");
      return;
    }
    this.size += cost;
    this.last = after;
    frames.push(f);
    this.dirty = true;
    if (!this.timer) this.timer = setTimeout(() => void this.flush(), 1000);
  }

  pause() {
    if (!this.running) return;
    this.running = false;
    this.status();
    void this.flush();
  }

  get pending(): boolean {
    return this.dirty;
  }

  flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.dirty) {
      this.dirty = false;
      const board = this.id;
      const json = JSON.stringify(this.tape);
      this.size = bytes(json);
      this.writing = this.writing.then(() => this.platform.saveReplay(board, json)).catch(() => {
        this.dirty = true;
        this.running = false;
        this.status("Recording paused. Could not save the replay. Check storage and export before closing.");
      });
    }
    return this.writing;
  }

  async clear() {
    this.pause();
    await this.writing;
    await this.platform.saveReplay(this.id, null);
    this.tape = emptyTape();
    this.last = [];
    this.dirty = false;
    this.size = 0;
    this.status();
  }
}
