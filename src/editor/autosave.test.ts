import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Autosaver } from "./autosave";

function fakePlatform() {
  const saves: string[] = [];
  const snaps: string[] = [];
  let fail = false;
  return {
    saves,
    snaps,
    setFail(v: boolean) {
      fail = v;
    },
    platform: {
      saveWorkspace: vi.fn(async (json: string) => {
        if (fail) throw new Error("disk full");
        saves.push(json);
      }),
      snapshotBackup: vi.fn(async (json: string, reason: string) => {
        snaps.push(reason + ":" + json);
      }),
    } as any,
  };
}

describe("Autosaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps the edit pending when preparing the file fails and retries from the latest state", async () => {
    const f = fakePlatform();
    const serialize = vi.fn().mockImplementationOnce(() => { throw Error("Cannot prepare board"); }).mockReturnValue("latest");
    const a = new Autosaver(f.platform, serialize, () => {});
    a.markDirty();
    await a.flush();
    expect(a.status).toBe("error");
    expect(a.isDirty).toBe(true);
    expect(f.saves).toHaveLength(0);
    await a.flush();
    expect(a.status).toBe("saved");
    expect(f.saves).toEqual(["latest"]);
  });

  it("debounces saves and coalesces bursts", async () => {
    const f = fakePlatform();
    let n = 0;
    const a = new Autosaver(f.platform, () => `doc${++n}`, () => {});
    a.markDirty();
    a.markDirty();
    await vi.advanceTimersByTimeAsync(500);
    a.markDirty();
    expect(f.saves).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1100);
    expect(f.saves).toEqual(["doc1"]);
    expect(a.status).toBe("saved");
  });

  it("saves at least every maxWait during continuous changes", async () => {
    const f = fakePlatform();
    const a = new Autosaver(f.platform, () => "d", () => {}, 1000, 3000);
    for (let i = 0; i < 8; i++) {
      a.markDirty();
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(f.saves.length).toBeGreaterThanOrEqual(1);
  });

  it("waits for a long pan to end, but never delays an edit made before or during it", async () => {
    const p = fakePlatform();
    const a = new Autosaver(p.platform, () => "{}", () => {}, 1000, 5000);
    for (let i = 0; i < 20; i++) {
      a.markDirty(false);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(p.saves.length).toBe(0);
    a.markDirty(true);
    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(500);
      a.markDirty(false);
    }
    expect(p.saves.length).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(p.saves.length).toBe(2);
  });

  it("flush saves immediately and is a no-op when clean", async () => {
    const f = fakePlatform();
    const a = new Autosaver(f.platform, () => "d", () => {});
    await a.flush();
    expect(f.saves).toHaveLength(0);
    a.markDirty();
    await a.flush();
    expect(f.saves).toEqual(["d"]);
  });

  it("retries after a failed save and reports the error", async () => {
    const f = fakePlatform();
    const statuses: string[] = [];
    const a = new Autosaver(f.platform, () => "d", (s) => statuses.push(s));
    f.setFail(true);
    a.markDirty();
    await vi.advanceTimersByTimeAsync(1100);
    expect(a.status).toBe("error");
    f.setFail(false);
    await vi.advanceTimersByTimeAsync(5100);
    expect(f.saves).toEqual(["d"]);
    expect(statuses).toContain("error");
    expect(a.status).toBe("saved");
  });

  it("takes periodic snapshots only when content changed", async () => {
    const f = fakePlatform();
    const a = new Autosaver(f.platform, () => "d", () => {}, 10, 50, 1000);
    a.markDirty();
    await vi.advanceTimersByTimeAsync(20);
    expect(f.snaps).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1000);
    a.markDirty();
    await vi.advanceTimersByTimeAsync(20);
    expect(f.snaps).toEqual(["periodic:d"]);
  });

  it("does nothing when disabled (read-only board)", async () => {
    const f = fakePlatform();
    const a = new Autosaver(f.platform, () => "d", () => {});
    a.enabled = false;
    a.markDirty();
    await vi.advanceTimersByTimeAsync(2000);
    await a.flush();
    expect(f.saves).toHaveLength(0);
  });

  it("waits longer when Preferences says so", async () => {
    const f = fakePlatform();
    const a = new Autosaver(f.platform, () => "d", () => {});
    a.setTiming({ debounceMs: 30_000, maxWaitMs: 30_000 });
    a.markDirty();
    await vi.advanceTimersByTimeAsync(5_000);
    a.markDirty();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(f.saves).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(f.saves).toEqual(["d"]);
  });

  it("saves only when asked in manual mode, and catches up when switched back", async () => {
    const f = fakePlatform();
    const a = new Autosaver(f.platform, () => "d", () => {});
    a.setTiming(null);
    expect(a.manual).toBe(true);
    a.markDirty();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.saves).toHaveLength(0);
    expect(a.status).toBe("pending");
    a.setTiming({ debounceMs: 1000, maxWaitMs: 5000 });
    await vi.advanceTimersByTimeAsync(1100);
    expect(f.saves).toEqual(["d"]);
    a.setTiming(null);
    a.markDirty();
    await a.flush();
    expect(f.saves).toEqual(["d", "d"]);
  });
});
