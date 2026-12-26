import { expect, test, type Page } from "@playwright/test";

declare const window: Window & { whitey: any };

const board = (text: string) => JSON.stringify({ format: "whitey", version: 1, items: [{ id: "t1", type: "text", x: 0, y: 0, w: 200, h: 40, text, fontSize: 20, color: "#000000" }], view: { x: -300, y: -300, zoom: 1 } });

async function start(page: Page) {
  await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => !!window.whitey?.editor && !window.whitey.editor.readOnly)).toBe(true);
}
/** What Windows hands over when she double-clicks `name`. `live` names one of Whitey's own boards. */
const doubleClick = (page: Page, name: string, json: string, live: string | null = null) =>
  page.evaluate(async ([name, json, live]) => {
    const app = window.whitey;
    app.platform.readBoardFile = async () => json;
    await app.openFromSystem({ name, path: name, board: live });
  }, [name, json, live] as const);
const tabs = (page: Page) => page.getByRole("tab");
const words = (page: Page) => page.evaluate(() => window.whitey.editor.items.map((i: any) => i.text));

test("a double-clicked file opens in a new tab, and again goes back to that tab with its changes", async ({ page }) => {
  await start(page);
  await doubleClick(page, "Trip.whitey", board("first"));
  await expect(page.getByRole("tab", { name: "Trip" })).toHaveAttribute("aria-selected", "true");
  expect(await words(page)).toEqual(["first"]);
  await page.evaluate(() => {
    const ed = window.whitey.editor;
    ed.select(ed.items.map((i: any) => i.id));
    ed.deleteSelection();
  });
  await page.evaluate(() => window.whitey.closeTab());
  await expect(tabs(page)).toHaveCount(1);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!window.whitey?.editor && !window.whitey.editor.readOnly)).toBe(true);

  await doubleClick(page, "Trip.whitey", board("first"));
  await expect(page.getByRole("tab", { name: "Trip" })).toHaveAttribute("aria-selected", "true");
  await expect(tabs(page)).toHaveCount(2);
  expect(await words(page)).toEqual([]);

  // A newer file with the same name is a different board.
  await doubleClick(page, "Trip.whitey", board("second"));
  await expect(tabs(page)).toHaveCount(3);
  expect(await words(page)).toEqual(["second"]);

  // Whitey's own file shows that board instead of a copy.
  await doubleClick(page, "workspace.whitey", board("own"), "main");
  await expect(page.getByRole("tab", { name: "My board" })).toHaveAttribute("aria-selected", "true");
  await expect(tabs(page)).toHaveCount(3);
});

test("a double-clicked file waits for an open window to close", async ({ page }) => {
  await start(page);
  await page.evaluate(() => window.whitey.showRecent());
  const opened = doubleClick(page, "Later.whitey", board("later"));
  await expect(page.getByText("Later.whitey opens when you close")).toBeAttached();
  await expect(tabs(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await opened;
  await expect(page.getByRole("tab", { name: "Later" })).toHaveAttribute("aria-selected", "true");
});
