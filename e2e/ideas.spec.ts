import { expect, test, type Page } from "@playwright/test";
import type { Item } from "../src/model/types";

const items = (page: Page): Promise<Item[]> => page.evaluate(() => (window as any).whitey.editor.items);
const button = (page: Page, name: string) => page.getByRole("dialog").getByRole("button", { name, exact: true });
const line = (page: Page, n: number) => page.getByLabel("Idea line " + n, { exact: true });
const preview = (page: Page) => page.getByRole("list", { name: "Sticky note preview" }).getByRole("listitem");

async function open(page: Page, mobile = false, readerFails = false) {
  await page.addInitScript(mobile => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    else localStorage.setItem("whitey.e2e.ink", JSON.stringify({
      texts: { a: "Find", b: "the letter", c: "Tell Bea", near: "unselected" },
    }));
  }, mobile);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
  if (mobile) {
    await page.locator(".add-btn").click();
  } else {
    await page.evaluate(() => {
      const ed = (window as any).whitey.editor;
      const pen = (id: string, y: number, x = 200) => ({
        id, type: "stroke", color: "#755aeb", width: 3, pressure: false,
        points: [x, y, .5, x + 12, y + 35, .5, x + 24, y, .5],
      });
      ed.setTool("lasso");
      ed.commit([pen("a", 180), pen("b", 260), pen("c", 340), pen("near", 180, 235)], "Ink", ["a", "b", "c"]);
    });
    if (readerFails) await page.evaluate(() => {
      (window as any).whitey.platform.recognizeInk = async () => { throw Error("offline"); };
    });
    await page.locator("#contextbar").getByRole("button", { name: "Board tools" }).click();
  }
  await page.locator(".popover").getByText("Ideas to sticky notes", { exact: true }).click();
}

test("a phone turns pasted lines into separate notes without a reader and previews reversible joins", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, true);
  const input = page.getByLabel("Idea list", { exact: true });
  const review = button(page, "Review ideas");
  await expect(review).toBeDisabled();
  await input.fill("A\n".repeat(51));
  await expect(review).toBeDisabled();
  await input.fill("Find\n   the letter\n\nTell Bea");
  await review.click();
  await line(page, 3).fill("Call Bea");
  await button(page, "Join line 2 with previous").click();
  await expect(preview(page)).toHaveText(["Find the letter", "Call Bea"]);
  await button(page, "Separate line 2").click();
  await expect(preview(page)).toHaveText(["Find", "the letter", "Call Bea"]);
  const create = button(page, "Create 3 notes");
  await expect(create).toBeInViewport();
  expect(await page.locator("dialog").evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
  expect(await items(page)).toEqual([]);
  await create.click();
  const notes = await items(page);
  expect(notes).toMatchObject(["Find", "the letter", "Call Bea"].map(text => ({ type: "note", text })));
  const view = await page.evaluate(() => (window as any).whitey.editor.view);
  for (const n of notes) {
    if (n.type !== "note") throw Error("Expected a sticky note");
    expect((n.x - view.x) * view.zoom).toBeGreaterThanOrEqual(0);
    expect((n.x + n.w - view.x) * view.zoom).toBeLessThanOrEqual(360);
  }
  await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
  await page.reload();
  await expect.poll(async () => (await items(page)).length).toBe(3);
  expect(await items(page)).toMatchObject(notes.map(({ id }) => ({ id, type: "note" })));
});

test("review uses only selected ink, keeps it by default and commits the entire batch in one undo step", async ({ page }) => {
  await open(page);
  const before = await items(page);
  await expect(line(page, 1)).toHaveValue("Find");
  await expect(page.getByLabel("Keep original ink")).toBeChecked();
  await button(page, "Join line 2 with previous").click();
  await line(page, 3).fill("Call Bea");
  await expect(preview(page)).toHaveText(["Find the letter", "Call Bea"]);
  expect(await items(page)).toEqual(before);
  await button(page, "Create 2 notes").click();
  const after = await items(page);
  expect(after.slice(0, -2)).toEqual(before);
  expect(after.slice(-2)).toMatchObject([{ type: "note", text: "Find the letter" }, { type: "note", text: "Call Bea" }]);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual(before);
  await page.keyboard.press("Control+y");
  expect(await items(page)).toEqual(after);
});

test("opting into replacement keeps skipped lines and unselected ink", async ({ page }) => {
  await open(page);
  const before = await items(page);
  await expect(line(page, 2)).toHaveValue("the letter");
  await line(page, 2).clear();
  await page.getByLabel("Keep original ink").uncheck();
  await button(page, "Create 2 notes").click();
  expect((await items(page)).slice(0, -2)).toEqual([before[1], before[3]]);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual(before);
});

test("a changed selection prevents a stale review from removing ink", async ({ page }) => {
  await open(page);
  const before = await items(page);
  await expect(line(page, 3)).toHaveValue("Tell Bea");
  await page.getByLabel("Keep original ink").uncheck();
  await page.evaluate(() => (window as any).whitey.editor.select(["a"]));
  await button(page, "Create 3 notes").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await items(page)).toEqual(before);
});

test("a failed reading allows manual review, switching inputs keeps edits and cancellation leaves no changes", async ({ page }) => {
  await open(page, false, true);
  const before = await items(page);
  await expect(page.locator(".ideas .writing-status")).toContainText("couldn’t read");
  await expect(button(page, "Create notes")).toBeDisabled();
  await line(page, 2).fill("Manual");
  await button(page, "Type or paste").click();
  await page.getByLabel("Idea list", { exact: true }).fill("Typed\nlist");
  await button(page, "Review ideas").click();
  await expect(preview(page)).toHaveText(["Typed", "list"]);
  await button(page, "Selected ink").click();
  await expect(line(page, 2)).toHaveValue("Manual");
  await expect(preview(page)).toHaveText(["Manual"]);
  await button(page, "Cancel").click();
  expect(await items(page)).toEqual(before);
});
