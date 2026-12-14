import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import type { Idea } from "../src/model/mindmap";

async function open(page: Page, mobile = false) {
  await page.addInitScript(mobile => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 8, view: { x: 0, y: 0, zoom: 1 },
      items: [{ id: "seed", type: "note", x: 490, y: 290, w: 196, h: 100, text: "Kyoto", fontSize: 20, color: "#ffe785" }],
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.23" },
    }));
  }, mobile);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
}

const items = (page: Page): Promise<Idea[]> => page.evaluate(() => (window as any).whitey.editor.items.filter((i: Idea) => i.topic));
const topic = (page: Page) => page.getByLabel("Topic text", { exact: true });
const action = (page: Page, label: string) => page.locator("#contextbar").getByRole("button", { name: label, exact: true });
async function start(page: Page) {
  await page.locator('[data-tour="shape"]').click({ button: "right" });
  await page.locator(".popover").getByText("Mind map", { exact: true }).click();
  await expect(topic(page)).toBeFocused();
}
const outline = "- A trip\n  - Station\n    - Letter\n  - Home";
async function paste(page: Page, text: string) {
  await page.evaluate(value => {
    const data = new DataTransfer();
    data.setData("text/plain", value);
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
  }, text);
}

test("a sticky grows in place, keyboard branches move together and undo restores a deleted branch", async ({ page }) => {
  await open(page);
  await page.keyboard.press("l");
  await page.mouse.click(590, 340);
  await action(page, "Mind map").click();
  expect((await items(page))[0]).toMatchObject({ id: "seed", text: "Kyoto", color: "#ffe785", x: 490 });
  await action(page, "Idea").click();
  await topic(page).fill("Station");
  await page.keyboard.press("Tab");
  await topic(page).fill("Train");
  await page.keyboard.press("Enter");
  await topic(page).fill("Ticket");
  await page.keyboard.press("Escape");
  const [root, parent, train, ticket] = await items(page);
  expect(parent.topic.parent).toBe(root.id);
  expect(ticket.topic.parent).toBe(parent.id);
  expect(train.topic.parent).toBe(parent.id);
  expect(ticket.color).toBe(parent.color);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toHaveLength(3);
  await page.keyboard.press("Control+y");
  await page.keyboard.press("ArrowLeft");
  await expect(action(page, "Fold")).toBeVisible();
  await page.mouse.move(parent.x + 50, parent.y + 30);
  await page.mouse.down();
  await page.mouse.move(parent.x + 90, parent.y + 100, { steps: 12 });
  await page.mouse.up();
  const moved = await items(page);
  expect(moved[1].y).toBeGreaterThan(parent.y + 50);
  expect(moved[2].y - train.y).toBeCloseTo(moved[1].y - parent.y);
  await action(page, "Fold").click();
  await expect(action(page, "Expand")).toBeVisible();
  await page.keyboard.press("Delete");
  expect(await items(page)).toHaveLength(1);
  await page.keyboard.press("Control+z");
  expect((await items(page))[1].topic.folded).toBe(true);
  await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  expect((await items(page)).map(i => i.text)).toEqual(["Kyoto", "Station", "Train", "Ticket"]);
  expect((await items(page))[1].topic.folded).toBe(true);
  const backups = await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.backups")!));
  expect(backups.some((s: { json: string }) => JSON.parse(s.json).version === 8)).toBe(true);
});

test("paste, arrange, copy a folded outline and export only visible branches to SVG", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await start(page);
  await paste(page, outline);
  expect((await items(page)).map(i => i.text)).toEqual(["A trip", "Station", "Letter", "Home"]);
  await action(page, "Map").click();
  await page.locator(".map-layouts").getByText("Down").click();
  const data = await items(page);
  expect(data[1].y).toBeGreaterThan(data[0].y);
  await action(page, "Fold").click();
  await action(page, "Map").click();
  await page.getByText("Copy as list", { exact: true }).click();
  await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, "\n"))).toBe(outline);
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.locator("dialog");
  await dialog.getByRole("radio", { name: "SVG" }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export SVG" }).click();
  const svg = await readFile(await (await download).path(), "utf8");
  expect(svg).toContain("A trip");
  expect(svg).not.toContain("Letter");
  await action(page, "Expand").click();
  await page.keyboard.press("Control+Shift+E");
  await dialog.getByRole("radio", { name: "SVG" }).click();
  const all = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export SVG" }).click();
  const full = await readFile(await (await all).path(), "utf8");
  expect(full).toContain("Letter");
  expect(full.match(/<path d="M[^"]+ C/g)).toHaveLength(3);
});

test("map controls stay below a wrapped toolbar, and returning to a small topic zooms in", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await open(page);
  await start(page);
  await paste(page, outline);
  const bar = (await page.locator("#toolbar").boundingBox())!;
  const map = (await action(page, "Map").boundingBox())!;
  expect(map.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  await action(page, "Map").click();
  await page.locator(".map-layouts").getByText("Right").click();
  await action(page, "Idea").click();
  await expect(topic(page)).toBeFocused();
  expect(await topic(page).evaluate(n => parseFloat(getComputedStyle(n).fontSize))).toBeGreaterThanOrEqual(16);
});

test.describe("phone mind maps", () => {
  test.use({ viewport: { width: 320, height: 600 }, isMobile: true, hasTouch: true });
  test("touch controls add ideas, arrange and import without a keyboard shortcut", async ({ page }) => {
    await open(page, true);
    await page.locator(".add-btn").tap();
    await page.locator(".sheet-tile").getByText("Mind map").tap();
    await topic(page).fill("Cast");
    await action(page, "Idea").tap();
    await topic(page).fill("Sora");
    await action(page, "Next").tap();
    await topic(page).fill("Aya");
    await action(page, "Map").tap();
    const menu = page.locator(".map-menu");
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    await menu.getByText("Paste outline…").tap();
    await page.getByLabel("Outline", { exact: true }).fill("- Hopes\n- Fears");
    await page.getByRole("button", { name: "Add ideas" }).tap();
    const all = await items(page);
    expect(all.map(i => i.text)).toEqual(["Cast", "Sora", "Aya", "Hopes", "Fears"]);
    expect(all[4].topic.parent).toBe(all[2].id);
    for (const label of ["Idea", "Next", "Fold", "Map", "Done"]) {
      const b = (await action(page, label).boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.x + b.width).toBeLessThanOrEqual(320);
    }
    await action(page, "Fold").tap();
    await action(page, "Expand").tap();
    await action(page, "Done").tap();
    await expect(page.locator(".add-btn")).toBeVisible();
  });
});
