import { describe, expect, it } from "vitest";
import { backupDue, filesIn, mergeSettings, packExtras, parseExtras, REMIND_AFTER } from "./archive-extras";
import { nextUpdateCheck } from "./update-schedule";

const pic = `${"a".repeat(64)}.png`, tip = `${"b".repeat(64)}.png`, font = `${"c".repeat(64)}.ttf`;
const clip = JSON.stringify({ format: "whitey-clip", version: 1, items: [{ id: "i", type: "image", x: 0, y: 0, w: 5, h: 5, src: pic }] });
const entry = { id: "one", name: "Cat", folder: "Pets", favorite: true, clip };
const settings = { color: "#112233", brushes: [{ name: "Leaf", brush: { tip, spacing: 0.2 } }], fonts: [{ file: font, name: "Blocks" }], recent: [{ path: "C:/secret" }], tourDone: true, alwaysOnTop: true };

describe("what a backup carries besides boards", () => {
  it("brings back My Stuff, scripts and preferences, and names every file", () => {
    const json = packExtras({ stuff: [entry], scripts: { b1x2: { source: "MIA: Hi", actors: [{ name: "MIA", font: "", color: "#111111" }] } }, settings });
    expect(JSON.parse(json).files.sort()).toEqual([pic, tip, font]);
    expect(json).not.toContain("secret");
    const back = parseExtras(json)!;
    expect(back.stuff).toEqual([entry]);
    expect(back.scripts.b1x2.source).toBe("MIA: Hi");
    expect(back.settings).toEqual({ color: "#112233", brushes: settings.brushes, fonts: settings.fonts });
  });

  it("finds pictures inside saved artwork, which is text inside text", () => {
    expect(filesIn(JSON.stringify([entry]))).toEqual([pic]);
    expect(filesIn('"../../aaaaaaaaaaaaaaaaaaaa.exe"')).toEqual([]);
  });

  it("leaves out damaged parts and copes with none", () => {
    expect(parseExtras(null)).toBeNull();
    expect(parseExtras("[]")).toBeNull();
    const back = parseExtras(JSON.stringify({ stuff: [entry, { id: "x", clip: "no" }, 4], scripts: { "../x": { source: "a" }, b1x2: 5 }, settings: "?" }))!;
    expect(back).toEqual({ stuff: [entry], scripts: {}, settings: {} });
  });

  it("takes her preferences but keeps this device's own, and every font and brush", () => {
    const here = { alwaysOnTop: false, autoUpdate: true, tourDone: true, color: "#000000", dash: true, lastBackup: 5, brushes: [{ name: "Here", brush: { tip: pic, spacing: 0.1 } }] };
    const next = mergeSettings(here, { ...settings, autoUpdate: false, alwaysOnTop: undefined }) as any;
    expect(next).toMatchObject({ color: "#112233", alwaysOnTop: false, lastBackup: 5, autoUpdate: false });
    expect(next.dash).toBeUndefined();
    expect(next.brushes.map((b: any) => b.name)).toEqual(["Leaf", "Here"]);
  });
});

it("doesn't list an earlier version of edited handwriting again", () => {
  const other = `${"d".repeat(64)}.ttf`;
  const old = { file: font, name: "Mine", hand: true }, edited = { file: other, name: "Mine", hand: true, was: [font] };
  expect((mergeSettings({ fonts: [edited] }, { fonts: [old] }) as any).fonts).toEqual([edited]);
  expect((mergeSettings({ fonts: [old] }, { fonts: [edited] }) as any).fonts).toEqual([edited]);
});

it("suggests a backup after two weeks, only if something changed, and waits after Not now", () => {
  const last = 1000, later = last + REMIND_AFTER;
  expect(backupDue(later, last, undefined, last + 1)).toBe(true);
  expect(backupDue(later - 1, last, undefined, last + 1)).toBe(false);
  expect(backupDue(later, last, undefined, last - 1)).toBe(false);
  expect(backupDue(later, last, later + 5, last + 1)).toBe(false);
});

it("tries a failed update check again soon, then less often, then goes back to six hours", () => {
  expect([1, 2, 3, 4, 5, 9, 0].map((n) => nextUpdateCheck(n) / 60_000)).toEqual([1, 5, 15, 30, 60, 60, 360]);
});
