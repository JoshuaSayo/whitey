import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";

async function open(page: Page, phone = false) {
  await page.addInitScript(mobile => {
    const note = (id: string, x: number, y: number) => ({
      id, x, y, type: "note", w: 100, h: 70, text: id, color: "#ffeaa8", fontSize: 18,
    });
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 14, view: { x: -100, y: -70, zoom: 0.65 },
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.35" },
      items: [note("A", 20, 25), note("B", 20, 220), { ...note("Fixed", 20, 460), locked: true },
        { ...note("C", 370, 220), frameId: "f" },
        { type: "shape", id: "f", kind: "rect", x1: 340, x2: 500, y1: 145, y2: 320,
          color: "#7153be", width: 2, fill: false, frame: "Plan" }],
    }));
  }, phone);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
}

const snapshot = (page: Page) => page.evaluate(() => {
  const ed: Editor = (window as any).whitey.editor;
  return { items: ed.items, steps: ed.history.save().undo.length, selection: [...ed.selection] };
});

async function fromShapes(page: Page) {
  await page.locator('[data-tour="shape"]').click({ button: "right" });
  await page.getByRole("button", { name: "Make Room", exact: true }).click();
  return page.getByRole("dialog");
}

test("a divider drag previews the gap, Cancel leaves no history and Apply makes a single undoable change", async ({ page }) => {
  await open(page);
  const original = await snapshot(page);
  const dialog = await fromShapes(page);
  const gap = dialog.getByLabel("Gap size");
  const grip = dialog.locator(".room-grip");
  await dialog.getByLabel("Divider position").fill("120");
  await gap.fill("50");
  const preview = dialog.getByLabel("Make Room preview");
  const image = () => preview.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const before = await image();
  const b = (await grip.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 22, { steps: 5 });
  await page.mouse.up();
  expect(Number(await gap.inputValue())).toBeGreaterThan(50);
  await expect.poll(image).not.toEqual(before);
  expect(await snapshot(page)).toEqual(original);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(await snapshot(page)).toEqual(original);

  await fromShapes(page);
  await dialog.getByLabel("Divider position").fill("120");
  await gap.fill("200");
  const apply = dialog.getByRole("button", { name: "Apply" });
  await expect(apply).toBeDisabled();
  await expect(dialog.getByRole("status")).toContainText(/overlap/i);
  await gap.fill("80");
  await apply.click();
  const result = await snapshot(page);
  expect(result.steps).toBe(original.steps + 1);
  expect(result.items).toMatchObject([original.items[0], { y: 300 }, original.items[2], { y: 300 }, { y1: 225, y2: 400 }]);
  await page.keyboard.press("Control+z");
  expect(await snapshot(page)).toEqual(original);
  await page.keyboard.press("Control+y");
  expect(await snapshot(page)).toEqual(result);
});

test("Board tools scopes a selected frame and invalidates the preview if selection changes", async ({ page }) => {
  await open(page);
  const openFrame = async () => {
    await page.evaluate(() => {
      const ed: Editor = (window as any).whitey.editor;
      ed.setTool("lasso");
      ed.selectExact(["f"]);
    });
    await page.locator("#contextbar .board-actions").click();
    await page.getByRole("button", { name: "Make Room", exact: true }).click();
  };
  await openFrame();
  const before = await snapshot(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Scope")).toHaveValue("f");
  await page.evaluate(() => (window as any).whitey.editor.clearSelection());
  await dialog.getByRole("button", { name: "Apply" }).click();
  expect((await snapshot(page)).items).toEqual(before.items);
  await openFrame();
  await dialog.getByRole("button", { name: "Right" }).click();
  await dialog.getByLabel("Divider position").fill("360");
  await dialog.getByLabel("Gap size").fill("110");
  await dialog.getByRole("button", { name: "Apply" }).click();
  expect((await snapshot(page)).items).toMatchObject([...before.items.slice(0, 3), { x: 480, frameId: "f" }, { x1: 340, x2: 610 }]);
  await page.keyboard.press("Control+z");
  expect(await snapshot(page)).toEqual(before);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  test("Add opens Make Room with tap controls in both orientations", async ({ page }) => {
    await open(page, true);
    await page.locator(".add-btn").tap();
    await page.locator(".sheet-tile").getByText("Make Room").tap();
    const dialog = page.getByRole("dialog");
    const gap = dialog.getByLabel("Gap size");
    const initial = Number(await gap.inputValue());
    await dialog.getByRole("button", { name: "Increase gap" }).tap();
    expect(Number(await gap.inputValue())).toBeGreaterThan(initial);
    for (const [width, height] of [[320, 640], [640, 320]]) {
      await page.setViewportSize({ width, height });
      await expect(dialog.getByRole("button", { name: "Apply" })).toBeInViewport();
      await expect(dialog.getByLabel("Make Room preview")).toBeInViewport();
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await dialog.getByRole("button", { name: "Right" }).tap();
    await dialog.getByLabel("Divider position").fill("250");
    await dialog.getByLabel("Gap size").fill("75");
    await dialog.getByRole("button", { name: "Apply" }).tap();
    expect((await snapshot(page)).items).toMatchObject([{ x: 20 }, { x: 20 }, { x: 20 }, { x: 445 }, { x1: 415 }]);
  });
});
