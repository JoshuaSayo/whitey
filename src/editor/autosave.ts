import type { Platform } from "../platform/platform";

export type SaveStatus = "saved" | "pending" | "saving" | "error" | "readonly";

/**
 * Debounced autosave. By default it saves ~1s after the last change, and at least
 * every 5s during continuous work (moving around the board waits until it stops); Preferences > Saving can make it wait longer, or
 * save only when asked (`setTiming(null)`). Also takes periodic backup snapshots
 * (every 10 minutes by default while the board keeps changing).
 */
export class Autosaver {
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When unsaved content began to wait. Null while only the view has moved. */
  private contentSince: number | null = null;
  private saving: Promise<void> | null = null;
  private dirty = false;
  private lastSnapshotAt = Date.now();
  private changedSinceSnapshot = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  status: SaveStatus = "saved";
  enabled = true;
  /** The board on screen (a tab's board id); saves and backups go to its file. */
  board = "main";

  constructor(
    private readonly platform: Platform,
    private readonly serialize: () => string,
    private readonly onStatus: (s: SaveStatus, err?: unknown) => void,
    private debounceMs = 1000,
    private maxWaitMs = 5000,
    private snapshotEveryMs = 10 * 60 * 1000,
  ) {}

  /** True when it only saves when asked (Save now, closing, the window being hidden). */
  get manual(): boolean {
    return this.manualOnly;
  }
  private manualOnly = false;

  /** Change how long it waits after a change; null = only when asked. */
  setTiming(t: { debounceMs: number; maxWaitMs: number } | null): void {
    this.manualOnly = t === null;
    if (t) {
      this.debounceMs = t.debounceMs;
      this.maxWaitMs = t.maxWaitMs;
    }
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.dirty && !this.manualOnly) this.schedule();
  }

  setSnapshotEvery(ms: number): void {
    this.snapshotEveryMs = ms;
  }

  markDirty(contentChanged = true): void {
    if (!this.enabled) return;
    if (contentChanged) {
      this.changedSinceSnapshot = true;
      this.contentSince ??= Date.now();
    }
    this.dirty = true;
    this.setStatus("pending");
    if (this.manualOnly) return;
    this.schedule();
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    // Saving writes the whole board. A long pan would stutter for a save that only
    // stores where she is looking, so that part waits until the board is still.
    const limit = this.contentSince === null ? Infinity : this.contentSince + this.maxWaitMs - Date.now();
    const wait = Math.max(0, Math.min(this.debounceMs, limit));
    this.timer = setTimeout(() => void this.flush(), wait);
  }

  /** A manual tab can leave without starting a write, but never mid-write. */
  async settle(): Promise<void> {
    while (this.saving) await this.saving;
  }

  /** Attempt a pending save. On failure the edit stays dirty for a retry. */
  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.saving) await this.settle();
    if (!this.dirty || !this.enabled) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const since = this.contentSince;
    this.dirty = false;
    this.contentSince = null;
    this.setStatus("saving");
    const board = this.board;
    this.saving = (async () => {
      try {
        const json = this.serialize();
        await this.platform.saveWorkspace(json, board);
        this.setStatus(this.dirty ? "pending" : "saved");
        if (this.changedSinceSnapshot && Date.now() - this.lastSnapshotAt >= this.snapshotEveryMs) {
          await this.snapshot("periodic", json);
        }
      } catch (err) {
        this.dirty = true;
        this.contentSince ??= since;
        this.setStatus("error", err);
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(() => void this.flush(), 5000);
      }
    })();
    try {
      await this.saving;
    } finally {
      this.saving = null;
    }
  }

  /** Write a timestamped backup of the current (or given) board. */
  async snapshot(reason: string, json = this.serialize(), board = this.board): Promise<boolean> {
    try {
      await this.platform.snapshotBackup(json, reason, board);
      if (board === this.board) {
        this.lastSnapshotAt = Date.now();
        this.changedSinceSnapshot = false;
      }
      return true;
    } catch (err) {
      console.warn("backup snapshot failed", err);
      return false;
    }
  }

  /** Changes waiting for a write. */
  get isDirty(): boolean {
    return this.dirty;
  }

  /** A close or update must also wait for a write already in progress. */
  get pending(): boolean {
    return this.dirty || this.saving !== null;
  }

  /**
   * She leaves this board for another tab (call `flush()` first unless she saves
   * only when asked): stop waiting to save it, and hand back whether it still has
   * changes that are not on disk and changes since its last backup copy.
   */
  detach(): { dirty: boolean; changed: boolean } {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    const left = { dirty: this.dirty, changed: this.changedSinceSnapshot };
    this.dirty = false;
    this.changedSinceSnapshot = false;
    return left;
  }

  /** Another board is on screen now; `state` says what of it was not saved yet. */
  attach(board: string, state: { dirty: boolean; changed: boolean } = { dirty: false, changed: false }): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.board = board;
    this.dirty = state.dirty;
    this.changedSinceSnapshot = state.changed;
    if (state.dirty) {
      this.contentSince = Date.now();
      if (!this.manualOnly) this.schedule();
    }
    this.setStatus(state.dirty ? "pending" : "saved");
  }

  private setStatus(s: SaveStatus, err?: unknown) {
    this.status = s;
    this.onStatus(s, err);
  }
}
