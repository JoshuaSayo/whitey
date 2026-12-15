import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import type { Item, NoteItem } from "../src/model/types";

async function open(page: Page, phone = false) {
  await page.addInitScript(mobile => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    else localStorage.setItem("whitey.e2e.ink", JSON.stringify({ texts: { a: "Write", b: "a letter", c: "Post it" } }));
  }, phone);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}

const items = (page: Page): Promise<Item[]> => page.evaluate(() => (window as any).whitey.editor.items);
const button = (page: Page, name: string) => page.getByRole("dialog").getByRole("button", { name, exact: true });

async function boardTool(page: Page, name: string) {
  await page.locator("#contextbar").getByRole("button", { name: "Board tools" }).click();
  await page.locator(".popover").getByText(name, { exact: true }).click();
}

// Tap an actual drawn box in the current camera, independent of the hit tester.
const box = (page: Page, row: number) => page.evaluate(row => {
  const { items, view } = (window as any).whitey.editor;
  const note: NoteItem = items.find((item: Item) => item.type === "note");
  return {
    x: (note.x + 14 + .4 * note.fontSize - view.x) * view.zoom,
    y: (note.y + 14 + (.55 + row * 1.3) * note.fontSize - view.y) * view.zoom,
  };
}, row);

test("format highlighted lines, cancel a change, check with mouse and pen, and export the result", async ({ page }) => {
  await open(page);
  await page.keyboard.press("n");
  await page.mouse.click(490, 320);
  await page.locator("#note-editor").fill("Trip\nBook\nPack\nNotes");
  await page.keyboard.press("Escape");
  await page.keyboard.press("l");
  await page.mouse.click(550, 365);
  await boardTool(page, "List style");
  const edit = page.getByLabel("List text");
  await edit.selectText();
  await button(page, "Bullets").click();
  await expect(edit).toHaveValue("• Trip\n• Book\n• Pack\n• Notes");
  await button(page, "Cancel").click();
  expect(await items(page)).toMatchObject([{ text: "Trip\nBook\nPack\nNotes" }]);

  await boardTool(page, "List style");
  await edit.focus();
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await button(page, "Checklist").click();
  await expect(edit).toHaveValue("Trip\n☐ Book\n☐ Pack\nNotes");
  await button(page, "Save").click();
  const first = await box(page, 1);
  await page.mouse.click(first.x, first.y);
  expect(await items(page)).toMatchObject([{ text: "Trip\n☑ Book\n☐ Pack\nNotes" }]);

  const second = await box(page, 2);
  const pen = { pointerId: 51, pointerType: "pen", isPrimary: true, button: 0, clientX: second.x, clientY: second.y };
  await page.locator("#stage").dispatchEvent("pointerdown", { ...pen, buttons: 1, pressure: .5 });
  await page.locator("#stage").dispatchEvent("pointerup", { ...pen, buttons: 0 });
  expect(await items(page)).toMatchObject([{ text: "Trip\n☑ Book\n☑ Pack\nNotes" }]);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toMatchObject([{ text: "Trip\n☑ Book\n☐ Pack\nNotes" }]);
  await page.keyboard.press("Control+y");
  await page.keyboard.press("Control+Shift+E");
  await page.getByRole("radio", { name: "SVG" }).click();
  const download = page.waitForEvent("download");
  await button(page, "Export SVG").click();
  const svg = await readFile(await (await download).path(), "utf8");
  expect(svg).toContain(">2/2 done</text>");
  expect(svg.match(/text-decoration="line-through"/g)).toHaveLength(2);
  expect(svg).toContain(">Book</text>");
});

test("reviewed ink makes one undoable checklist while preserving skipped strokes", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    const marks = ["a", "b", "c"].map((id, i) => ({
      id, type: "stroke", color: "#755aeb", width: 3, pressure: false,
      points: [200, 180 + i * 80, .5, 220, 215 + i * 80, .5],
    }));
    ed.setTool("lasso");
    ed.commit(marks, "Handwriting", ["a", "b", "c"]);
  });
  const before = await items(page);
  await boardTool(page, "Ideas to sticky notes");
  await expect(page.getByLabel("Idea line 2")).toHaveValue("a letter");
  await button(page, "Join line 2 with previous").click();
  await page.getByLabel("Idea line 3").clear();
  await button(page, "One checklist").click();
  await page.getByLabel("Keep original ink").uncheck();
  await button(page, "Create checklist").click();
  expect(await items(page)).toMatchObject([{ id: "c" }, { type: "note", text: "☐ Write a letter" }]);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual(before);
});

test.describe("checklist on a narrow phone", () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });

  test("paste a list, check by touch and reopen with the same state", async ({ page }) => {
    await open(page, true);
    await page.locator(".add-btn").tap();
    await page.locator(".popover").getByText("Ideas to sticky notes", { exact: true }).tap();
    await page.getByLabel("Idea list", { exact: true }).fill("Read\n- [x] Write\nPaint");
    await button(page, "Review ideas").tap();
    await button(page, "One checklist").tap();
    const preview = page.getByRole("list", { name: "Sticky note preview" }).getByRole("listitem");
    await expect(preview).toHaveCount(1);
    await expect(preview).toHaveText("☐ Read\n☑ Write\n☐ Paint");
    expect(await page.locator("dialog").evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
    await button(page, "Create checklist").tap();
    expect(await items(page)).toMatchObject([{ type: "note", text: "☐ Read\n☑ Write\n☐ Paint" }]);
    const first = await box(page, 0);
    await page.touchscreen.tap(first.x, first.y);
    expect(await items(page)).toMatchObject([{ text: "☑ Read\n☑ Write\n☐ Paint" }]);
    await boardTool(page, "List style");
    await page.setViewportSize({ width: 640, height: 320 });
    await expect(page.getByLabel("List text")).toHaveValue("☑ Read\n☑ Write\n☐ Paint");
    expect(await page.locator("dialog").evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
    await button(page, "Cancel").tap();
    await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
    await page.reload();
    await expect.poll(() => items(page)).toMatchObject([{ text: "☑ Read\n☑ Write\n☐ Paint" }]);
  });
});
