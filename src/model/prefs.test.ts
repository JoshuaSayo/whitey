import { describe, expect, it } from "vitest";
import { autosaveTiming, sanitizeAutosave, sanitizeBackupMinutes, sanitizeTheme, sanitizeWheel, wheelAction, wheelLabels } from "./prefs";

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

describe("mouse wheel", () => {
  const turn = (ctrl = false, shift = false) => ({ ctrlKey: ctrl, metaKey: false, shiftKey: shift });

  it("scrolls by default and zooms with Ctrl", () => {
    expect(wheelAction("scroll", turn())).toBe("pan");
    expect(wheelAction("scroll", turn(true))).toBe("zoom");
    expect(wheelAction("scroll", { ctrlKey: false, metaKey: true, shiftKey: false })).toBe("zoom");
  });

  it("zooms in zoom mode and scrolls with Ctrl", () => {
    expect(wheelAction("zoom", turn())).toBe("zoom");
    expect(wheelAction("zoom", turn(true))).toBe("pan");
  });

  it("Shift+wheel always scrolls sideways", () => {
    expect(wheelAction("scroll", turn(false, true))).toBe("pan");
    expect(wheelAction("zoom", turn(false, true))).toBe("pan");
  });

  it("falls back to scroll for missing or broken values", () => {
    expect(sanitizeWheel("zoom")).toBe("zoom");
    expect(sanitizeWheel(undefined)).toBe("scroll");
    expect(sanitizeWheel("spin")).toBe("scroll");
  });

  it("labels the wheel for Help", () => {
    expect(wheelLabels("scroll")).toEqual({ zoom: "Ctrl+wheel", scroll: "Wheel" });
    expect(wheelLabels("zoom")).toEqual({ zoom: "Wheel", scroll: "Ctrl+wheel" });
  });
});

describe("light or dark", () => {
  it("stays light until she picks something else", () => {
    expect(sanitizeTheme(undefined)).toBe("light");
    expect(sanitizeTheme("midnight")).toBe("light");
    expect(sanitizeTheme("dark")).toBe("dark");
    expect(sanitizeTheme("device")).toBe("device");
  });
});
