import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";

async function open(page: Page, zoom: number) {
  await page.addInitScript(scale => {
    const note = (id: string, x: number, y: number, groupId?: string) => ({
      type: "note", id, text: id, x, y, w: 100, h: 70, groupId, color: "#ffeaa8", fontSize: 18,
    });
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 15, view: { x: 0, y: 0, zoom: scale },
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.36" },
      items: scale === 1
        ? [note("A", 200, 220), note("B", 600, 220), note("C", 900, 430, "G"), note("D", 900, 520, "G")]
        : [note("A", 250, 75), note("B", 250, 180), note("C", 420, 130)],
    }));
  }, zoom);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.keyboard.press("l");
}

const snapshot = (page: Page) => page.evaluate(() => {
  const ed: Editor = (window as any).whitey.editor;
  return { items: ed.items, gaps: ed.live.guides?.filter(g => g.gap) ?? [], steps: ed.history.save().undo.length };
});

test("a group snaps as one unit, Alt temporarily bypasses the gaps and Undo restores the whole drag", async ({ page }) => {
  await open(page, 1);
  const original = await snapshot(page);
  await page.mouse.move(950, 465);
  await page.mouse.down();
  await page.mouse.move(455, 255, { steps: 6 });
  const live = await snapshot(page);
  expect(live.items.slice(2)).toMatchObject([{ x: 400, y: 220 }, { x: 400, y: 310 }]);
  expect(live.gaps).toMatchObject([
    { axis: "y", from: 300, to: 400 }, { axis: "y", from: 500, to: 600 },
  ]);

  await page.keyboard.down("Alt");
  await page.mouse.move(456, 255);
  const free = await snapshot(page);
  expect(free.items.slice(2)).toMatchObject([{ x: 406 }, { x: 406 }]);
  expect(free.gaps).toEqual([]);
  await page.keyboard.up("Alt");
  await page.mouse.move(455, 255);
  expect((await snapshot(page)).gaps).toEqual(live.gaps);
  await page.mouse.up();
  expect(await snapshot(page)).toEqual({ items: live.items, gaps: [], steps: original.steps + 1 });
  await page.keyboard.press("Control+z");
  expect(await snapshot(page)).toEqual(original);
});

test("at 200% zoom a column repeats a gap six screen pixels away, but not eight", async ({ page }) => {
  await open(page, 2);
  await page.mouse.move(940, 330);
  await page.mouse.down();
  await page.mouse.move(600, 648, { steps: 6 });
  const outside = await snapshot(page);
  expect(outside.items[2]).toMatchObject({ x: 250, y: 289 });
  expect(outside.gaps).toEqual([]);
  await page.mouse.move(600, 646);
  expect((await snapshot(page)).gaps).toMatchObject([
    { axis: "x", from: 145, to: 180 }, { axis: "x", from: 250, to: 285 },
  ]);
  await page.mouse.up();
  const placed = await snapshot(page);
  expect(placed.items[2]).toMatchObject({ x: 250, y: 285 });
  expect(placed.gaps).toEqual([]);
});

test("turning off alignment guides leaves a drag at the exact drop point", async ({ page }) => {
  await open(page, 1);
  await page.keyboard.press("Control+,");
  const toggle = page.getByRole("switch", {name:/Alignment guides/});
  await toggle.click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings")!).alignmentGuides)).toBe(false);
  await page.keyboard.press("Escape");
  await page.mouse.move(950, 465);
  await page.mouse.down();
  await page.mouse.move(455, 255, { steps: 6 });
  const live = await snapshot(page);
  expect(live.items[2]).toMatchObject({ x: 405 });
  expect(live.gaps).toEqual([]);
  await page.mouse.up();
});
