import { describe, expect, it } from "vitest";
import { autosaveTiming, sanitizeAutosave, sanitizeBackupMinutes } from "./prefs";

describe("saving preferences", () => {
  it("falls back to the defaults for unknown values", () => {
    expect(sanitizeAutosave(undefined)).toBe("instant");
    expect(sanitizeAutosave("hourly")).toBe("instant");
    expect(sanitizeAutosave("5m")).toBe("5m");
    expect(sanitizeBackupMinutes(7)).toBe(10);
    expect(sanitizeBackupMinutes(30)).toBe(30);
    expect(sanitizeBackupMinutes("30")).toBe(10);
  });

  it("turns each choice into save timing", () => {
    expect(autosaveTiming("instant")).toEqual({ debounceMs: 1000, maxWaitMs: 5000 });
    expect(autosaveTiming("1m")).toEqual({ debounceMs: 60_000, maxWaitMs: 60_000 });
    expect(autosaveTiming("manual")).toBeNull();
  });
});
