import type { Platform } from "../platform/platform";

export type SaveStatus = "saved" | "pending" | "saving" | "error" | "readonly";

/**
 * Debounced autosave. By default it saves ~1s after the last change, and at least
 * every 5s during continuous work; Preferences > Saving can make it wait longer, or
 * save only when asked (`setTiming(null)`). Also takes periodic backup snapshots
 * (every 10 minutes by default while the board keeps changing).
 */
export class Autosaver {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private firstDirtyAt = 0;
  private saving: Promise<void> | null = null;
  private dirty = false;
  private lastSnapshotAt = Date.now();
  private changedSinceSnapshot = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  status: SaveStatus = "saved";
  enabled = true;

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
    if (contentChanged) this.changedSinceSnapshot = true;
    const now = Date.now();
    if (!this.dirty) this.firstDirtyAt = now;
    this.dirty = true;
    this.setStatus("pending");
    if (this.manualOnly) return;
    this.schedule();
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    const wait = Math.max(0, Math.min(this.debounceMs, this.firstDirtyAt + this.maxWaitMs - Date.now()));
    this.timer = setTimeout(() => void this.flush(), wait);
  }

  /** Save now if anything is pending. Resolves when the data is on disk. */
  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.saving) await this.saving;
    if (!this.dirty || !this.enabled) return;
    this.dirty = false;
    this.setStatus("saving");
    const json = this.serialize();
    this.saving = (async () => {
      try {
        await this.platform.saveWorkspace(json);
        this.setStatus(this.dirty ? "pending" : "saved");
        if (this.changedSinceSnapshot && Date.now() - this.lastSnapshotAt >= this.snapshotEveryMs) {
          await this.snapshot("periodic", json);
        }
      } catch (err) {
        this.dirty = true;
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
  async snapshot(reason: string, json = this.serialize()): Promise<void> {
    try {
      await this.platform.snapshotBackup(json, reason);
      this.lastSnapshotAt = Date.now();
      this.changedSinceSnapshot = false;
    } catch (err) {
      console.warn("backup snapshot failed", err);
    }
  }

  private setStatus(s: SaveStatus, err?: unknown) {
    this.status = s;
    this.onStatus(s, err);
  }
}
