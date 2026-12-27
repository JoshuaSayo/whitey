import { expect, test, type Page } from "@playwright/test";
import type { Item } from "../src/model/types";

const action = (page: Page, name: string) => page.locator("#contextbar").getByRole("button", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("dialog").getByRole("button", { name, exact: true });
const items = (page: Page): Promise<Item[]> => page.evaluate(() => (window as any).whitey.editor.items);
const line = (page: Page, n: number) => page.getByLabel("Line " + n, { exact: true });

async function open(page: Page, config: { mobile?: boolean; download?: boolean; missing?: boolean; topic?: boolean } = {}) {
  await page.addInitScript(config => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (config.mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.e2e.ink", JSON.stringify({ ...config, texts: { a: "Trip", b: "Train", c: "Fuji", near: "outside" } }));
    const pen = (id: string, y: number, x = 160) => ({
      id, type: "stroke", color: "#755aeb", width: 3, pressure: false,
      points: [x, y, .5, x + 12, y + 35, .5, x + 24, y, .5],
    });
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 9, view: { x: 0, y: 0, zoom: 1 },
      items: [
        pen("a", 175), pen("near", 175, 211), pen("b", 258), pen("c", 340),
        { ...pen("highlight", 180), highlight: true }, { ...pen("locked", 365), locked: true },
        { id: "note", type: "note", x: 310, y: 210, w: 196, h: 100, text: "Kyoto", fontSize: 20, color: "#ffe785",
          ...(config.topic ? { topic: { order: 0 } } : {}) },
      ],
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.24" },
    }));
  }, config);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.keyboard.press("l");
  await select(page, ["a", "b", "c", "highlight", "note"]);
}

async function select(page: Page, ids: string[]) {
  await page.evaluate(ids => (window as any).whitey.editor.select(ids), ids);
}

test("only lassoed ink is read, suggestions and corrections become editable text with atomic undo and redo", async ({ page }) => {
  await open(page);
  const before = await items(page);
  await action(page, "Make it text").click();
  await expect(line(page, 1)).toHaveValue("Trip");
  await expect(line(page, 3)).toHaveValue("Fuji");
  await button(page, "TRIP").click();
  await line(page, 2).fill("Last train");
  await line(page, 3).clear();
  await button(page, "Create text box").click();
  const saved = await items(page);
  expect(saved.slice(0, -1)).toEqual(before.filter(i => !["a", "b"].includes(i.id)));
  expect(saved.at(-1)).toMatchObject({ type: "text", text: "TRIP\nLast train", color: "#755aeb" });
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual(before);
  await page.keyboard.press("Control+y");
  expect(await items(page)).toEqual(saved);
  await action(page, "Edit text").click();
  await page.getByLabel("Text", { exact: true }).fill("Changed");
  await page.keyboard.press("Escape");
  expect((await items(page)).at(-1)).toMatchObject({ text: "Changed" });
});

test("review cancellation and missing readers preserve ink, and typed fallback can keep the original", async ({ page }) => {
  await open(page, { missing: true });
  const before = await items(page);
  await action(page, "Make it text").click();
  await expect(page.locator(".writing-status")).toContainText("Windows");
  await expect(button(page, "Create text box")).toBeDisabled();
  await line(page, 1).fill("    ");
  await expect(button(page, "Create text box")).toBeDisabled();
  await line(page, 1).fill("Test");
  await button(page, "Cancel").click();
  expect(await items(page)).toEqual(before);
  await action(page, "Make it text").click();
  await line(page, 2).fill("Train");
  await page.getByLabel("Keep original ink").check();
  await button(page, "Create text box").click();
  expect((await items(page)).slice(0, -1)).toEqual(before);
  expect((await items(page)).at(-1)).toMatchObject({ text: "Train", type: "text" });
  await select(page, ["highlight", "note", "locked"]);
  await expect(action(page, "Make it text")).toHaveCount(0);
});

test("a phone asks before downloading, fits the new branches, and persists edits after reopening", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, { mobile: true, download: true });
  const downloaded = () => page.evaluate(() => !!JSON.parse(localStorage.getItem("whitey.e2e.ink")!).downloaded);
  await action(page, "Make it text").click();
  await expect(button(page, "Download reader")).toBeVisible();
  await button(page, "Type it myself").click();
  await expect(line(page, 1)).toHaveValue("");
  await page.keyboard.press("Escape");
  expect(await downloaded()).toBe(false);
  await action(page, "Make it text").click();
  await button(page, "Download reader").click();
  await expect(line(page, 2)).toHaveValue("Train");
  expect(await downloaded()).toBe(true);
  await button(page, "Mind map").click();
  await expect(button(page, "Create map")).toBeInViewport();
  expect(await page.locator("dialog").evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
  await button(page, "Create map").click();
  const [root, a, b] = (await items(page)).slice(-3);
  expect(root).toMatchObject({ text: "Trip", type: "note" });
  expect(a).toMatchObject({ text: "Train", topic: { parent: root.id } });
  expect(b).toMatchObject({ text: "Fuji", topic: { parent: root.id } });
  const view = await page.evaluate(() => (window as any).whitey.editor.view);
  for (const n of [root, a, b]) {
    if (n.type !== "note") throw Error("Missing topic");
    expect((n.x - view.x) * view.zoom).toBeGreaterThanOrEqual(0);
    expect((n.x + n.w - view.x) * view.zoom).toBeLessThanOrEqual(360);
  }
  await action(page, "Edit text").click();
  await page.getByLabel("Topic text").fill("My journey");
  await page.keyboard.press("Escape");
  await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  expect((await items(page)).slice(-3)).toMatchObject([{ text: "My journey" }, a, b]);
});

test("a selected topic receives every filled line and the picker can switch back to a new map", async ({ page }) => {
  await open(page, { topic: true });
  await action(page, "Make it text").click();
  const picker = page.getByLabel("Add ideas to");
  await expect(picker).toHaveValue("note");
  await picker.selectOption("");
  await expect(button(page, "Create map")).toBeEnabled();
  await picker.selectOption("note");
  await button(page, "Add to map").click();
  const after = await items(page);
  expect(after.find(i => i.id === "note")).toMatchObject({ text: "Kyoto" });
  expect(after.slice(-3)).toMatchObject(["Trip", "Train", "Fuji"].map(text => ({ text, topic: { parent: "note" } })));
});

test("failed downloads, a failed reading and a changed selection never replace pen marks", async ({ page }) => {
  await open(page, { download: true });
  const before = await items(page);
  await page.evaluate(() => {
    const platform = (window as any).whitey.platform;
    const download = platform.downloadInkModel.bind(platform);
    platform.downloadInkModel = async () => {
      platform.downloadInkModel = download;
      throw Error("offline");
    };
    platform.recognizeInk = async () => { throw Error("reader error"); };
  });
  await action(page, "Make it text").click();
  await button(page, "Download reader").click();
  await button(page, "Retry download").click();
  await expect(page.locator(".writing-status")).toContainText("couldn’t read");
  await line(page, 1).fill("Typed");
  await select(page, ["c"]);
  await button(page, "Create text box").click();
  expect(await items(page)).toEqual(before);
});

test("late recognizer replies cannot write into a closed or reopened review", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const app = (window as any).whitey;
    app.platform.recognizeInk = () => new Promise(resolve => { app.finishReading = resolve; });
  });
  await action(page, "Make it text").click();
  await page.waitForFunction(() => (window as any).whitey.finishReading !== undefined);
  await button(page, "Cancel").click();
  await select(page, ["c"]);
  await page.evaluate(() => {
    const app = (window as any).whitey;
    app.platform.recognizeInk = async () => [["Fuji"]];
    app.finishReading([["Trip"]]);
  });
  await action(page, "Make it text").click();
  await expect(line(page, 1)).toHaveValue("Fuji");
  await expect(page.locator(".writing-line")).toHaveCount(1);
});

test("a long selection keeps line order across batches and leaves an unread row on the board", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const app = (window as any).whitey;
    const lines = Array.from({ length: 25 }, (_, i) => ({
      ...app.editor.items[0], id: "line" + i, points: [180, i * 90, .5, 192, i * 90 + 36, .5],
    }));
    app.editor.commit(lines, "Sample ink", lines.map(i => i.id));
    app.platform.recognizeInk = async (groups: { ids: string[] }[]) => {
      if (groups.length > 12) throw Error("Too many lines");
      return groups.map(g => g.ids[0] === "line12" ? [] : [g.ids[0]]);
    };
  });
  await action(page, "Make it text").click();
  await expect(line(page, 13)).toHaveValue("");
  await expect(line(page, 25)).toHaveValue("line24");
  await button(page, "Create text box").click();
  const out = await items(page);
  expect(out).toHaveLength(2);
  expect(out[0]).toMatchObject({ type: "stroke", id: "line12" });
  expect(out[1]).toMatchObject({ type: "text", text: Array.from({ length: 25 }, (_, i) => "line" + i)
    .filter(s => s !== "line12").join("\n") });
});

test("a corrected word is filled in the next time, for sticky notes too, and can be forgotten", async ({ page }) => {
  await open(page);
  await action(page, "Make it text").click();
  await line(page, 1).fill("Trina");
  await line(page, 3).fill("Fuji!");
  await button(page, "Create text box").click();
  expect(await page.evaluate(() => localStorage.getItem("whitey.words"))).toBe('[{"read":"trip","right":"Trina"}]');
  await page.keyboard.press("Control+z");

  await select(page, ["a", "b", "c"]);
  await action(page, "Make it text").click();
  await expect(line(page, 1)).toHaveValue("Trina");
  await expect(line(page, 3)).toHaveValue("Fuji");
  // What was read is still a choice, and taking it makes Whitey forget the word.
  await button(page, "Trip").click();
  await expect(line(page, 1)).toHaveValue("Trip");
  await button(page, "Cancel").click();

  await page.locator("#contextbar").getByRole("button", { name: "Board tools" }).click();
  await page.locator(".popover").getByText("Ideas to sticky notes", { exact: true }).click();
  const idea = page.getByLabel("Idea line 1", { exact: true });
  await expect(idea).toHaveValue("Trina");
  await idea.fill("Trip");
  await button(page, "Create 3 notes").click();
  expect(await page.evaluate(() => localStorage.getItem("whitey.words"))).toBe("[]");
});

test("Preferences says when nothing is learned, and forgets words after two taps", async ({ page }) => {
  await open(page);
  const mine = page.locator("[data-pref-card=learned]");
  await page.keyboard.press("Control+,");
  await expect(mine).toContainText("Nothing learned yet.");
  await expect(mine.getByRole("button")).toBeHidden();
  await page.keyboard.press("Escape");
  await page.evaluate(() => localStorage.setItem("whitey.words", '[{"read":"trip","right":"Trina"},{"read":5}]'));
  await page.keyboard.press("Control+,");
  await mine.getByRole("button").click();
  await mine.getByRole("button").click();
  await expect(mine).toContainText("Forgotten.");
  expect(await page.evaluate(() => localStorage.getItem("whitey.words"))).toBeNull();
});
