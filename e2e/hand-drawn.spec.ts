import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const shape = (id: string, x: number, more: object = {}) => ({
  id, type: "shape", kind: "rect", x1: x, y1: 260, x2: x + 200, y2: 370, color: "#2e7bd6", width: 3.5, fill: true, label: "Night market", ...more,
});
async function open(page: Page, items: object[] = [], mobile = false) {
  await page.addInitScript(({ items, mobile }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version: 21, items, view: { x: 0, y: 0, zoom: 1 } }));
  }, { items, mobile });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
}
const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const select = (page: Page, ids: string[]) => page.evaluate((ids) => {
  const ed = (window as any).whitey.editor;
  ed.setTool("lasso");
  ed.select(ids);
}, ids);
const button = (page: Page) => page.locator("#contextbar").getByRole("button", { name: "Hand-drawn", exact: true });
async function drag(page: Page, x: number, y: number, dx: number, dy: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

test("new shapes are hand-drawn, each with its own wobble, and the choice is remembered", async ({ page }) => {
  await open(page);
  await page.keyboard.press("r");
  await drag(page, 200, 250, 180, 100);
  await page.locator('[data-tour="shapes"], [aria-label="Rectangle"]').first().click();
  await page.getByRole("button", { name: "Hand-drawn: off" }).click();
  await drag(page, 420, 250, 180, 100);
  await drag(page, 640, 250, 180, 100);
  const made = await items(page);
  expect(made).toHaveLength(3);
  expect(made[0].sketch).toBeUndefined();
  expect(made[1].sketch).toBeGreaterThan(0);
  expect(made[2].sketch).not.toBe(made[1].sketch);
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.waitForTimeout(900);
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  expect((await items(page)).map((i) => i.sketch)).toEqual(made.map((i) => i.sketch));
  expect(await page.evaluate(() => (window as any).whitey.editor.sketchy)).toBe(true);
});

test("a selected shape goes hand-drawn, is drawn again and goes back, with Undo", async ({ page }) => {
  await open(page, [shape("a", 200), shape("b", 500)]);
  await select(page, ["a", "b"]);
  await button(page).click();
  const first = (await items(page)).map((i) => i.sketch);
  expect(first[0]).toBeGreaterThan(0);
  expect(first[0]).not.toBe(first[1]);
  await button(page).click();
  await page.getByRole("button", { name: "Draw it again" }).click();
  const second = (await items(page)).map((i) => i.sketch);
  expect(second[0]).not.toBe(first[0]);
  await page.keyboard.press("Control+z");
  expect((await items(page)).map((i) => i.sketch)).toEqual(first);
  await button(page).click();
  await page.getByRole("button", { name: "Clean lines" }).click();
  expect((await items(page)).map((i) => i.sketch)).toEqual([undefined, undefined]);
});

test("a frame has no hand-drawn choice", async ({ page }) => {
  await open(page, [shape("f", 200, { frame: "Act I", label: undefined, fill: false })]);
  await select(page, ["f"]);
  await expect(page.locator("#contextbar")).toBeVisible();
  await expect(button(page)).toHaveCount(0);
});

test("SVG has the same lines and the handwritten font", async ({ page }) => {
  await open(page, [shape("a", 200, { sketch: 77 }), shape("c", 500, { kind: "arrow", fill: false, label: undefined, sketch: 78 })]);
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.locator("dialog[open]");
  await dialog.getByRole("radio", { name: "SVG" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Export SVG" }).click()]);
  const svg = await readFile((await download.path())!, "utf8");
  expect(svg).toContain("Whitey Caveat");
  expect(svg).toContain("@font-face");
  expect(svg.match(/stroke-opacity/g)).toHaveLength(1);
  expect(svg).not.toMatch(/NaN|<rect[^>]*fill="#2e7bd6"/);
});

test("phones have the choice in Add and on a selected shape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, [shape("a", 90)], true);
  await page.getByRole("button", { name: /^Add/ }).first().click();
  await page.getByRole("button", { name: "Hand-drawn: off" }).click();
  expect(await page.evaluate(() => (window as any).whitey.editor.sketchy)).toBe(true);
  await select(page, ["a"]);
  await button(page).evaluate((b: HTMLElement) => b.click());
  expect((await items(page))[0].sketch).toBeGreaterThan(0);
});
