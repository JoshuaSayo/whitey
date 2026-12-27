import { describe, expect, it } from "vitest";
import { darkColor, darkIcons, darkValue } from "../../scripts/dark-css";
import { contrast, luminance } from "../model/color";

/** The lightest dark surface text has to be read on. */
const SURFACE = "#322e3b";

describe("dark styles made from the light ones", () => {
  it("dark words turn light enough to read, and white words stay white", () => {
    for (const c of ["#665e53", "#483887", "#26262e", "#bf530c", "#1f6f43"]) expect(contrast(darkColor(c, "text"), SURFACE), c).toBeGreaterThanOrEqual(4.5);
    expect(darkColor("white", "text")).toBe("white");
  });

  it("light surfaces turn dark, and strong colors stay", () => {
    for (const c of ["white", "#fffdf8", "#ebe5ff", "#fff1a6", "#e7f6ec"]) expect(luminance(darkColor(c, "back")), c).toBeLessThan(0.08);
    expect(darkColor("#604bc6", "back")).toBe("#604bc6");
  });

  it("changes each part of a value by what it is for", () => {
    expect(darkValue("background", "url(cat.png) white")).toBe("url(cat.png) white");
    expect(darkValue("width", "10px")).toBe("10px");
    expect(darkValue("color", "var(--accent)")).toBe("var(--accent-text)");
    expect(darkValue("background", "var(--accent)")).toBe("var(--accent)");
    const border = darkValue("border", "1px solid #dcd2c4");
    expect(border).toMatch(/^1px solid #/);
    expect(luminance(border.slice(-7))).toBeLessThan(0.2);
  });

  it("an icon's dark outline turns light", () => {
    const rules = darkIcons();
    expect(rules).toContain('[data-theme="dark"]');
    const lines = [...rules.matchAll(/\[stroke="(#[0-9a-f]{6})"\] \{ stroke: (#[0-9a-f]{6})/g)];
    expect(lines.length).toBeGreaterThan(0);
    for (const [, from, to] of lines) expect(luminance(to), from).toBeGreaterThan(luminance(from));
  });
});
