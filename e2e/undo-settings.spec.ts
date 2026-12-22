import { expect, test } from "@playwright/test";

test("Undo brings a removed Spot back into the open list", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("New board");
  await page.locator('[data-tour="spots"]').click();
  await page.locator(".spot-add").click();
  await page.locator(".spot-name-input").fill("Chapter 1");
  await page.keyboard.press("Enter");
  await expect(page.locator(".spot-name")).toHaveText("Chapter 1");
  await page.getByRole("button", { name: /^Remove this spot/ }).click();
  await expect(page.locator(".spot-row")).toHaveCount(0);
  const undo = () => page.evaluate(() => (window as any).whitey.editor.undo());
  await undo();
  await expect(page.locator(".spot-name")).toHaveText("Chapter 1");
  await undo();
  await expect(page.locator(".spot-row")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).whitey.editor.canUndo)).toBe(false);
});

test("the native window title follows the board on screen", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("New board");
  await page.evaluate(() => {
    const w = window as any;
    w.titles = [];
    w.whitey.platform.setTitle = async (t: string) => { w.titles.push(t); };
  });
  await page.locator(".tab-new").click();
  await page.locator("dialog .template-card").first().click();
  await expect.poll(() => page.evaluate(() => (window as any).titles.at(-1) ?? "")).toMatch(/ · Whitey$/);
  // Restarting with several boards open names the one on screen too.
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(page).toHaveTitle(/ · Whitey$/);
});
