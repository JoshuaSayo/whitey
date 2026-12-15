import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";

async function open(page: Page, tight = false, mobile = false) {
  await page.addInitScript(({ tight, mobile }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    const note = (id: string, x: number) => ({
      id, x, y: 250, type: "note", w: 100, h: 80, text: id, color: "#ffeaa8", fontSize: 18,
    });
    const x = tight ? 160 : 565;
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 15, view: { x: 0, y: 0, zoom: 1 },
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.36" },
      items: [note("A", 25), note("B", x), {
        type: "shape", id: "edge", kind: "arrow", x1: 125, y1: 290, x2: x, y2: 290, width: 3,
        color: "#7153be", fill: false, connector: { from: "A", to: "B", heads: "end", route: "straight", label: "Next" },
      }],
    }));
  }, { tight, mobile });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.evaluate(() => {
    const ed: Editor = (window as any).whitey.editor;
    ed.setTool("lasso");
    ed.selectExact(["edge"]);
  });
}

const snapshot = (page: Page) => page.evaluate(() => {
  const ed: Editor = (window as any).whitey.editor;
  return { items: ed.items, selection: [...ed.selection], steps: ed.history.save().undo.length };
});
const insert = (page: Page) => page.locator("#contextbar").getByRole("button", { name: "Insert step", exact: true });

test("previews both kinds, cancels without edits and saves an attached labeled box", async ({ page }) => {
  await open(page);
  const original = await snapshot(page);
  await insert(page).click();
  const dialog = page.getByRole("dialog");
  const canvas = dialog.getByLabel("Step preview");
  const image = () => canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const field = dialog.getByLabel("Step text");
  await field.fill("Check budget");
  const before = await image();
  await dialog.getByRole("button", { name: "Sticky note" }).click();
  await expect.poll(image).not.toEqual(before);
  expect(await snapshot(page)).toEqual(original);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(await snapshot(page)).toEqual(original);

  await insert(page).click();
  await field.fill("Check budget");
  await dialog.getByRole("button", { name: "Insert", exact: true }).click();
  const result = await snapshot(page);
  expect(result.steps).toBe(original.steps + 1);
  const [id] = result.selection;
  expect(result.items).toMatchObject([
    original.items[0], original.items[1],
    { connector: { from: "A", to: id, label: "Next" } },
    { connector: { from: id, to: "B" } },
    { id, type: "shape", kind: "rect", label: "Check budget" },
  ]);
  await page.keyboard.press("Control+z");
  expect(await snapshot(page)).toEqual(original);
  await page.keyboard.press("Control+y");
  expect(await snapshot(page)).toEqual(result);
  await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  expect((await snapshot(page)).items).toMatchObject([
    original.items[0], original.items[1], { connector: { from: "A", to: id } },
    { connector: { from: id, to: "B" } }, { id, label: "Check budget" },
  ]);
});

test("changing the selection invalidates a pending insert", async ({ page }) => {
  await open(page);
  const original = await snapshot(page);
  await insert(page).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Step text").fill("Check budget");
  await page.evaluate(() => (window as any).whitey.editor.clearSelection());
  await dialog.getByRole("button", { name: "Insert", exact: true }).click();
  expect(await snapshot(page)).toEqual({ ...original, selection: [] });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  test("Make Room is opt-in and undo restores the original sticky positions and arrow", async ({ page }) => {
    await open(page, true, true);
    const original = await snapshot(page);
    await insert(page).tap();
    const dialog = page.getByRole("dialog");
    const apply = dialog.getByRole("button", { name: "Insert", exact: true });
    await dialog.getByRole("button", { name: "Sticky note" }).tap();
    await dialog.getByLabel("Step text").fill("Get approval");
    await expect(apply).toBeDisabled();
    await dialog.getByRole("checkbox", { name: "Make Room" }).check();
    await expect(apply).toBeEnabled();
    expect(await snapshot(page)).toEqual(original);
    for (const [width, height] of [[320, 640], [640, 320], [320, 360], [320, 320]]) {
      await page.setViewportSize({ width, height });
      await expect(apply).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByLabel("Step preview")).toBeInViewport({ ratio: 1 });
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await apply.tap();
    const result = await snapshot(page);
    expect(result.steps).toBe(original.steps + 1);
    expect(result.items[1]).toMatchObject({ id: "B", x: expect.any(Number) });
    expect((result.items[1] as { x: number }).x).toBeGreaterThan(160);
    expect(result.items.at(-1)).toMatchObject({ type: "note", text: "Get approval" });
    await page.keyboard.press("Control+z");
    expect(await snapshot(page)).toEqual(original);
  });
});
