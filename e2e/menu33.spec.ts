import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, mobile = false) {
  await page.addInitScript((phone) => {
    if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, keybinds: { find: ["Ctrl+J"] } }));
  }, mobile);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}

const menuButton = (page: Page) => page.getByRole("button", { name: "Menu", exact: true });
const menu = (page: Page) => page.locator(".main-menu");
const search = (page: Page) => menu(page).getByRole("searchbox", { name: "Search commands" });
const item = (page: Page, name: string) => menu(page).getByRole("button", { name, exact: true });

test("category navigation stays in the menu, restores focus and never activates a board shortcut", async ({ page }) => {
  await open(page);
  await menuButton(page).press("Enter");
  await expect(search(page)).toBeFocused();
  expect((await item(page, "Help & updates").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press("ArrowUp");
  await expect(item(page, "Help & updates")).toBeFocused();
  await page.keyboard.press("Space");
  const back = item(page, "Back to menu from Help & updates");
  await expect(back).toBeFocused();
  await expect(item(page, "New")).toHaveCount(0);
  await expect(page.locator("#stage")).not.toHaveAttribute("data-space", "true");
  await page.keyboard.press("Escape");
  await expect(item(page, "Help & updates")).toBeFocused();
  await page.keyboard.press("/");
  await expect(search(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(menuButton(page)).toBeFocused();
});

test("search finds commands by synonyms and custom keys and runs the selected action", async ({ page }) => {
  await open(page);
  await menuButton(page).click();
  const field = search(page);
  await expect(field).toBeVisible();
  await field.fill("  3D   hand  ");
  await expect(item(page, "Draw with Whitey")).toBeVisible();
  await field.fill("lessons");
  await expect(item(page, "Drawing Academy")).toBeVisible();
  for (const word of ["perspective", "ellipse", "oval", "curve", "steady", "stabilizer", "mirror"]) {
    await field.fill(word);
    await expect(item(page, "Drawing aids")).toBeVisible();
  }
  for (const [query, action] of [
    ["Export as…", "Export"],
    ["View spots (saved places)…", "Saved places"],
    ["Restore from a backup", "Restore a backup"],
    ["Open board file…", "Open"],
    ["Save a copy as", "Save a copy"],
    ["Change board background", "Board background"],
  ]) {
    await field.fill(query);
    await expect(item(page, action)).toBeVisible();
  }
  await field.fill("nonsense");
  await expect(menu(page)).toContainText("No matching command");
  await field.press("Escape");
  await expect(item(page, "Export")).toBeVisible();
  await field.fill("Ctrl+J");
  await expect(item(page, "Find on board").locator("kbd")).toHaveText("Ctrl+J");
  await field.press("Enter");
  await expect(page.locator("#find-bar input")).toBeFocused();
  await expect(menu(page)).toBeHidden();
});

test("read-only boards omit drawing commands from both home and search", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { (window as any).whitey.editor.readOnly = true; });
  await menuButton(page).click();
  await expect(search(page)).toBeVisible();
  await expect(menu(page)).not.toContainText("Draw");
  for (const query of ["poses", "academy", "drawing aids", "lettering", "quickmenu", "recently closed"]) {
    await search(page).fill(query);
    await expect(menu(page)).toContainText("No matching command");
  }
  await search(page).fill("panels");
  await expect(item(page, "Panels & reader")).toBeVisible();
});

test("an update found with the menu open is visible on the category and command", async ({ page }) => {
  await open(page);
  await menuButton(page).click();
  await expect(item(page, "Help & updates")).toBeVisible();
  await page.evaluate(async () => {
    localStorage.setItem("whitey.e2e.update", JSON.stringify({ version: "9.9.9", notes: "- Faster export" }));
    await (window as any).whitey.checkForUpdates(false);
  });
  await expect(item(page, "Help & updates").getByText("Update", { exact: true })).toBeVisible();
  await item(page, "Help & updates").click();
  await item(page, "Update available").click();
  await expect(page.locator("#dialog h2")).toContainText("9.9.9");
});

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 640, height: 360 } });

  test("landscape keeps the whole home in view without summoning the keyboard", async ({ page }) => {
    await open(page, true);
    await menuButton(page).tap();
    await expect(search(page)).toBeVisible();
    await expect(search(page)).not.toBeFocused();
    for (const row of ["Drawing Academy", "Drawing aids", "Draw with Whitey", "Help & updates"]) {
      await expect(item(page, row)).toBeInViewport({ ratio: 1 });
      expect((await item(page, row).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(item(page, "Help & updates")).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 640, height: 360 });
    await item(page, "Workspace").tap();
    await expect(item(page, "Change the dock")).toBeVisible();
    await item(page, "Back to menu from Workspace").tap();
    await item(page, "View & layers").tap();
    await item(page, "View layers").tap();
    await expect(page.locator("#layers")).toBeVisible();
  });
});
