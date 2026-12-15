import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";

async function open(page: Page, phone = false) {
  await page.addInitScript(mobile => {
    const note = (id: string, x: number, y: number) => ({
      type: "note", id, text: id, x, y, w: 100, h: 70, color: "#ffeaa8", fontSize: 18,
    });
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 13, view: { x: 0, y: 0, zoom: 1 },
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.34" },
      items: [note("A", 25, 220), note("B", 187, 115), note("C", 40, 400),
        { ...note("Fixed", 200, 295), locked: true }],
    }));
  }, phone);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.keyboard.press("Control+a");
}

const snapshot = (page: Page) => page.evaluate(() => {
  const ed: Editor = (window as any).whitey.editor;
  return { items: ed.items, steps: ed.history.save().undo.length, selection: [...ed.selection] };
});

async function tidy(page: Page) {
  await page.locator("#contextbar").getByRole("button", { name: "Board tools" }).click();
  await page.getByRole("button", { name: "Tidy Up", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Tidy Up" })).toBeVisible();
  await expect(dialog.getByLabel("Layout preview")).toBeVisible();
  return dialog;
}

test("Tidy Up previews before applying and restores all positions and the selection in one undo", async ({ page }) => {
  await open(page);
  const start = await snapshot(page);
  const dialog = await tidy(page);
  const preview = dialog.locator("canvas");
  const grid = await preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await dialog.getByRole("button", { name: "Align right" }).click();
  expect(await preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).not.toBe(grid);
  expect(await snapshot(page)).toEqual(start);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(await snapshot(page)).toEqual(start);

  await tidy(page);
  await dialog.getByRole("button", { name: "Row", exact: true }).click();
  await dialog.getByLabel("Even gap").fill("-5");
  const apply = dialog.getByRole("button", { name: "Apply" });
  await expect(apply).toBeDisabled();
  await dialog.getByLabel("Even gap").fill("12");
  await apply.click();
  await expect(dialog).toBeHidden();
  const arranged = await snapshot(page);
  expect(arranged.steps).toBe(start.steps + 1);
  expect(arranged.items).toMatchObject([
    { id: "A", x: 25, y: 115 }, { id: "B", x: 249, y: 115 }, { id: "C", x: 137, y: 115 }, start.items[3],
  ]);
  await page.keyboard.press("Control+z");
  expect(await snapshot(page)).toEqual(start);
  await page.keyboard.press("Control+y");
  expect(await snapshot(page)).toEqual(arranged);
});

test("phone grid controls stay within the dialog and a changed board invalidates the preview", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await open(page, true);
  const dialog = await tidy(page);
  await dialog.getByLabel("Columns").fill("2");
  await expect(dialog.getByRole("button", { name: "Apply" })).toBeInViewport();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.evaluate(() => (window as any).whitey.editor.clearSelection());
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();
  expect((await snapshot(page)).steps).toBe(0);
});
