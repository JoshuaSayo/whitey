import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// v0.1.17 (her second sketch): the Background and Picture buttons, rectangle
// select, the Menu in five groups, and Release notes. Real editor in Chromium
// with the browser stand-in.

const VERSION: string = JSON.parse(readFileSync("package.json", "utf8")).version;

const note = (id: string, x: number, y: number) => ({ id, type: "note", x, y, w: 200, h: 120, text: "Chapter", color: "#fff3a6", fontSize: 18 });
const doc = (items: object[]) => ({
  format: "whitey",
  version: 5,
  items,
  view: { x: -640, y: -400, zoom: 1 },
  meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.16" },
});

async function open(page: Page, items: object[] = [], settings: object = {}) {
  await page.addInitScript(
    ([d, s]) => {
      if (sessionStorage.getItem("e2e-seeded")) return;
      sessionStorage.setItem("e2e-seeded", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, ...(s as object) }));
      localStorage.setItem("whitey.workspace", JSON.stringify(d));
    },
    [doc(items), settings] as const,
  );
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}

const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const selection = (page: Page) => page.evaluate(() => [...(window as any).whitey.editor.selection] as string[]);
const tool = (page: Page) => page.evaluate(() => (window as any).whitey.editor.tool as string);
const settings = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings") ?? "{}"));
/** Board point → screen point (the board starts with (-640, -400) at the top left, zoom 1). */
const S = (x: number, y: number) => ({ x: x + 640, y: y + 400 });

async function dragBoard(page: Page, from: [number, number], to: [number, number]) {
  const a = S(...from);
  const b = S(...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12);
  await page.mouse.up();
}

test("the Picture tool (U) puts the picked picture where she clicked, selected", async ({ page }) => {
  await open(page);
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 120;
    c.height = 80;
    const g = c.getContext("2d")!;
    g.fillStyle = "#e86a8a";
    g.fillRect(0, 0, 120, 80);
    return c.toDataURL("image/png").split(",")[1];
  });
  // Listen early: Playwright turns on its file-picker interception asynchronously.
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("u");
  await expect(page.locator('[data-tour="picture"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#stage")).toHaveAttribute("data-tool", "picture");

  const at = S(150, 60);
  await page.mouse.click(at.x, at.y);
  await (await chooser).setFiles({ name: "sketch.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect.poll(async () => (await items(page)).length).toBe(1);
  const [pic] = await items(page);
  expect(pic.type).toBe("image");
  expect(pic.w).toBeCloseTo(120, 0);
  expect(pic.x + pic.w / 2).toBeCloseTo(150, 0);
  expect(pic.y + pic.h / 2).toBeCloseTo(60, 0);
  // Ready to move or resize, like a paste.
  expect(await selection(page)).toEqual([pic.id]);
  expect(await tool(page)).toBe("lasso");
});

test("S drags a rectangle to select, L goes back to the freeform lasso, and the choice is remembered", async ({ page }) => {
  await open(page, [note("a", 0, 0), note("b", 400, 0)]);
  const lasso = page.locator('[data-tour="lasso"]');
  await page.keyboard.press("s");
  await expect(lasso).toHaveAttribute("aria-label", "Rectangle select");
  await expect(page.locator("#stage")).toHaveAttribute("data-select", "rect");
  await dragBoard(page, [-20, -20], [230, 150]);
  expect(await selection(page)).toEqual(["a"]);
  await expect.poll(async () => (await settings(page)).lassoRect).toBe(true);

  // A second click on the select button offers both.
  await page.keyboard.press("Escape");
  await lasso.click();
  const menu = page.locator(".popover");
  await expect(menu.locator("[data-select]")).toHaveText(["Freeform lasso: draw around", "Rectangle: drag a box"].map((t) => new RegExp(t)));
  await expect(menu.locator('[data-select="rect"]')).toHaveAttribute("aria-checked", "true");
  await menu.locator('[data-select="free"]').click();
  await expect(lasso).toHaveAttribute("aria-label", "Lasso select");
  await expect(page.locator("#stage")).toHaveAttribute("data-select", "free");
  await expect.poll(async () => (await settings(page)).lassoRect).toBeUndefined();

  await page.keyboard.press("s");
  await page.keyboard.press("p");
  await page.waitForTimeout(1000); // settings are saved after a short delay
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
  if ((await tool(page)) !== "lasso") await lasso.click();
  await expect(lasso).toHaveAttribute("aria-label", "Rectangle select");
  // A rectangle that only touches the second note's middle doesn't pick it.
  await dragBoard(page, [380, -20], [500, 60]);
  expect(await selection(page)).toEqual([]);
  await dragBoard(page, [380, -20], [620, 140]);
  expect(await selection(page)).toEqual(["b"]);
});

test("the Background button opens the paper and pattern right under it", async ({ page }) => {
  await open(page);
  const btn = page.locator('#toolbar [data-tb-item="background"]');
  const order = await page.locator("#toolbar [data-tb-item]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.tbItem));
  expect(order[0]).toBe("background");
  await btn.click();
  const panel = page.locator(".popover.bg-menu");
  await expect(panel).toBeVisible();
  const b = (await btn.boundingBox())!;
  const p = (await panel.boundingBox())!;
  expect(p.x).toBeLessThan(b.x + b.width);
  expect(p.y).toBeGreaterThan(b.y + b.height - 1);
  await panel.locator('[data-pattern="grid"]').click();
  expect(await page.evaluate(() => (window as any).whitey.editor.look.pattern)).toBe("grid");
});

test("the Menu has her five groups, and Release notes shows this version first", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.locator(".popover.main-menu");
  const labels = menu.locator("button > span:first-of-type");
  await expect(labels).toHaveText([
    "New", "Open", "Save", "Export", "Draw with Whitey", "Drawing Academy", "Drawing aids",
    "Boards & backups", "View & layers", "Comics & replay", "Workspace", "Help & updates",
  ]);
  const m = (await menu.boundingBox())!;
  expect(m.y + m.height).toBeLessThanOrEqual(800);
  expect(await menu.locator(".command-list").evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
  for (const [name, ...actions] of [
    ["Boards & backups", "All boards", "Backlinks", "Recent boards", "Save a copy", "Device handoff", "Restore a backup", "Back up all boards", "Restore all boards", "Add PDF pages", "Frames to PDF"],
    ["View & layers", "Find on board", "Mini-map", "Saved places", "View layers", "Present"],
    ["Comics & replay", "Lettering, script & My Stuff", "Panel layouts", "Panels & reader", "Time-lapse"],
    ["Workspace", "QuickMenu", "Customize toolbar", "Hide the toolbar", "Board background", "Preferences"],
    ["Help & updates", "How to use Whitey", "Replay the welcome tour", "Check for updates", "Release notes", "About Whitey"],
  ]) {
    await menu.getByText(name, { exact: true }).click();
    await expect(labels).toHaveText([name, ...actions]);
    if (name !== "Help & updates") await menu.getByRole("button", { name: /Back to menu/ }).click();
  }
  await page.locator(".popover").getByText("Release notes").click();
  const dlg = page.locator(".notes-dlg");
  await expect(dlg).toContainText("What's new in Whitey");
  await expect(dlg).toContainText(`You have version ${VERSION}`);
  const first = dlg.locator("section[data-version]").first();
  await expect(first).toHaveAttribute("data-version", VERSION);
  await expect(first.locator(".notes-you")).toHaveText("You have this one");
  expect(await first.locator("li").count()).toBeGreaterThan(0);
  expect(await dlg.locator("section[data-version]").count()).toBeGreaterThan(5);
  await dlg.getByRole("button", { name: "Close" }).click();
  await expect(dlg).toBeHidden();
});
