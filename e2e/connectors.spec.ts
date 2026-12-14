import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const note = (id: string, x: number, y: number) => ({
  id, type: "note", x, y, w: 120, h: 100, text: id, fontSize: 18, color: "lemon",
});
async function open(page: Page, mobile = false) {
  const items = mobile
    ? [note("A", 20, 125), note("B", 185, 330)]
    : [note("A", 150, 300), note("B", 810, 300), note("C", 810, 540)];
  await page.addInitScript(({ items, mobile }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 7, items, view: { x: 0, y: 0, zoom: 1 },
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.22" },
    }));
  }, { items, mobile });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
}
const line = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items.at(-1));
const edit = (page: Page) => page.locator("#contextbar").getByRole("button", { name: "Connector", exact: true });

async function drag(page: Page, x: number, y: number, toX: number, toY: number, hold = false) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(toX, toY, { steps: 28 });
  if (hold) await page.waitForTimeout(850);
  await page.mouse.up();
}

test("a connector follows a note, keeps its style through undo, save, reload and SVG export", async ({ page }) => {
  await open(page);
  await page.keyboard.press("c");
  await drag(page, 210, 350, 870, 350);
  expect(await line(page)).toMatchObject({ x1: 270, x2: 810, connector: { from: "A", to: "B" } });
  await edit(page).click();
  const menu = page.locator(".connector-menu");
  await expect(menu).toContainText("Both ends attached");
  await menu.getByText("Curved").click();
  await menu.getByText("Both", { exact: true }).click();
  await menu.getByLabel("Connector label").fill("Rain & shine");
  await menu.getByText("Apply").click();
  const styled = await line(page);
  expect(styled.connector).toMatchObject({ route: "curved", heads: "both", label: "Rain & shine" });
  await page.keyboard.press("Control+z");
  expect((await line(page)).connector.route).toBe("straight");
  await page.keyboard.press("Control+y");
  expect(await line(page)).toEqual(styled);
  await drag(page, 210, 350, 310, 350);
  expect(await line(page)).toMatchObject({ x1: 370, x2: 810, connector: styled.connector });
  await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  expect(await line(page)).toMatchObject({ x1: 370, x2: 810, connector: styled.connector });
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.locator("dialog");
  await dialog.getByRole("radio", { name: "SVG" }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export SVG" }).click();
  await expect(dialog).toBeHidden();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.svg$/);
  const svg = await readFile(await file.path(), "utf8");
  expect(svg).toContain("Rain &amp; shine");
  expect(svg).toContain(" Q");
  expect(svg.match(/<polyline /g)).toHaveLength(2);
});

test("drag a ring to reattach, free one end, undo and detach both", async ({ page }) => {
  await open(page);
  await page.keyboard.press("c");
  await drag(page, 210, 350, 870, 350);
  await drag(page, 810, 350, 870, 590);
  const moved = await line(page);
  expect(moved.connector).toMatchObject({ from: "A", to: "C" });
  await drag(page, moved.x2, moved.y2, 620, 630);
  expect((await line(page)).connector.to).toBeUndefined();
  await page.keyboard.press("Control+z");
  expect(await line(page)).toEqual(moved);
  await edit(page).click();
  await page.locator(".connector-menu").getByText("Detach").click();
  expect((await line(page)).connector).toEqual({ route: "straight", heads: "end" });
});

test("pen hold between two notes sticks the straightened line to both", async ({ page }) => {
  await open(page);
  await page.keyboard.press("p");
  await drag(page, 210, 350, 870, 350, true);
  expect(await line(page)).toMatchObject({ kind: "line", connector: { from: "A", to: "B", heads: "none" } });
});

test("a pen-drawn barb and hold creates an attached arrow", async ({ page }) => {
  await open(page);
  await page.keyboard.press("p");
  const cdp = await page.context().newCDPSession(page);
  const pen = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, y: number) =>
    cdp.send("Input.dispatchMouseEvent", {
      type, x, y, pointerType: "pen", button: "left", buttons: type === "mouseReleased" ? 0 : 1, force: 0.6,
    });
  await pen("mousePressed", 210, 350);
  for (let i = 1; i <= 33; i++) await pen("mouseMoved", 210 + 20 * i, 350);
  for (let i = 1; i <= 7; i++) await pen("mouseMoved", 870 - 13 * i, 350 - 8 * i);
  await page.waitForTimeout(850);
  await pen("mouseReleased", 779, 294);
  expect(await line(page)).toMatchObject({ kind: "arrow", connector: { from: "A", to: "B", heads: "end" } });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 320, height: 600 }, hasTouch: true, isMobile: true });
  test("Add offers Connector and the whole editing panel fits", async ({ page }) => {
    await open(page, true);
    await page.locator(".add-btn").tap();
    await page.locator(".sheet-tile").getByText("Connector").tap();
    const cdp = await page.context().newCDPSession(page);
    for (let i = 0; i <= 10; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: i === 0 ? "touchStart" : "touchMove",
        touchPoints: [{ x: 80 + 16.5 * i, y: 175 + 20.5 * i, id: 1 }],
      });
    }
    // Settle on B before lifting. A fling suppresses the next tap in Chromium.
    await page.waitForTimeout(180);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await edit(page).tap();
    const menu = page.locator(".connector-menu");
    await expect(menu).toBeVisible();
    expect(await menu.evaluate(el => {
      const b = el.getBoundingClientRect();
      return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && el.scrollWidth <= el.clientWidth;
    })).toBe(true);
    await expect(page.locator(".connector-hint")).toHaveCount(0);
    await menu.getByText("Elbow").tap();
    await menu.getByText("Apply").tap();
    expect((await line(page)).connector).toMatchObject({ from: "A", to: "B", route: "elbow" });
  });
});
