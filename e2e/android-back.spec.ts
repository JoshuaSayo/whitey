import { expect, test, type Page } from "@playwright/test";

test.use({ hasTouch: true, viewport: { width: 360, height: 716 }, reducedMotion: "reduce" });

async function open(page: Page, items: object[] = []) {
  await page.addInitScript(items => {
    if (localStorage.getItem("whitey.workspace")) return;
    localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, fingerDraws: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 21, view: { x: 0, y: 0, zoom: 1 }, items,
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.2.3" },
    }));
  }, items);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
}
const back = (page: Page) => page.evaluate(() => (window as any).whiteyBack());
const left = (page: Page) => page.evaluate(() => (window as any).whiteyLeft ?? 0);
const call = (page: Page, fn: string) => page.evaluate(f => { void new Function("app", "app." + f)((window as any).whitey); }, fn);
const note = { type: "note", id: "n", text: "Milk", x: 60, y: 250, w: 200, h: 120, color: "#ffeaa8", fontSize: 18 };

const surfaces: [name: string, open: string, visible: string][] = [
  ["Preferences", "openPreferences()", "#dialog[open]"],
  ["Export", "exportBoard()", "#dialog[open]"],
  ["Help", "openManual()", "#manual"],
  ["Layers", "layers.show()", "#layers"],
  ["Find", "openFind()", "#find-bar"],
  ["Comics", "comics('draw')", ".comic-shelf"],
  ["Drawing aids", "guides()", ".aid-panel"],
  ["Presenting", "presenter.start()", "[data-presenting=true]"],
  ["the note editor", "ui.editNote('n')", "#note-editor"],
  ["the hidden toolbar", "ui.setFocusMode(true)", "[data-focus=true]"],
];
for (const [name, run, selector] of surfaces) {
  test(`Android Back closes ${name} and only then leaves Whitey`, async ({ page }) => {
    await open(page, [note]);
    await call(page, run);
    await expect(page.locator(selector)).toBeVisible();
    await back(page);
    await expect(page.locator(selector)).toBeHidden();
    expect(await left(page)).toBe(0);
    // Closing the note editor leaves the note selected.
    if (await page.evaluate(() => (window as any).whitey.editor.selection.size)) await back(page);
    expect(await left(page)).toBe(0);
    await back(page);
    expect(await left(page)).toBe(1);
  });
}

test("Android Back closes a sheet, clears a selection, then leaves the board as it was", async ({ page }) => {
  await open(page, [note]);
  await page.locator(".add-btn").tap();
  await expect(page.locator(".popover.sheet")).toBeVisible();
  await back(page);
  await expect(page.locator(".popover.sheet")).toBeHidden();
  await page.evaluate(() => { const ed = (window as any).whitey.editor; ed.setTool("lasso"); ed.select(["n"]); });
  await back(page);
  expect(await page.evaluate(() => (window as any).whitey.editor.selection.size)).toBe(0);
  expect(await left(page)).toBe(0);
  await back(page);
  expect(await left(page)).toBe(1);
  expect(await page.evaluate(() => (window as any).whitey.editor.items.length)).toBe(1);
});

test("a message on an empty board stays clear of the sketch shortcut and uses the phone's width", async ({ page }) => {
  await open(page);
  const card = page.locator(".start-sketch");
  await expect(card).toBeVisible();
  await page.evaluate(() => (window as any).whitey.ui.toast("New board. Your other boards are in their tabs.", 20000));
  const toast = (await page.locator(".toast-msg").boundingBox())!;
  const box = (await card.boundingBox())!;
  expect(toast.y + toast.height).toBeLessThanOrEqual(box.y);
  expect(toast.width).toBeGreaterThan(250);
  expect(toast.x).toBeGreaterThanOrEqual(12);
  expect(toast.x + toast.width).toBeLessThanOrEqual(348);
});

test("a wide export preview fits inside its frame on a phone", async ({ page }) => {
  await open(page, [{ type: "text", id: "t", text: "hello world", x: 40, y: 200, w: 260, h: 34, color: "#26262e", fontSize: 24 }]);
  await call(page, "exportBoard()");
  const frame = (await page.locator(".export-preview").boundingBox())!;
  const pic = (await page.locator(".export-preview canvas").boundingBox())!;
  expect(pic.x).toBeGreaterThanOrEqual(frame.x);
  expect(pic.x + pic.width).toBeLessThanOrEqual(frame.x + frame.width);
});

test("closing a board on a phone points to the menu, not a keyboard shortcut", async ({ page }) => {
  await open(page, [note]);
  await call(page, "newBlankBoard()");
  await expect(page.locator("[aria-label*='(2 open)']")).toBeVisible();
  await call(page, "closeTab()");
  await expect(page.locator(".toast-msg").last()).toContainText("Recently closed tabs opens it again");
  await expect(page.locator(".toast-msg").last()).not.toContainText("Ctrl");
});
