import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";

declare const window: Window & { whitey: { editor: Editor } };

const rect = (id: string, x: number, more: object = {}) => ({
  id, type: "shape", kind: "rect", x1: x, y1: 300, x2: x + 160, y2: 400, color: "#2e7bd6", width: 3, fill: false, ...more,
});
const words = (id: string, x: number, more: object = {}) => ({
  id, type: "text", x, y: 300, w: 160, h: 30, text: "Chapter one", color: "#333333", fontSize: 24, ...more,
});
async function open(page: Page, items: object[] = [], mobile = false) {
  await page.addInitScript(({ items, mobile }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version: 31, items, view: { x: 0, y: 0, zoom: 1 } }));
  }, { items, mobile });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.evaluate(() => window.whitey.editor.setTool("lasso"));
}
const items = (page: Page) => page.evaluate(() => window.whitey.editor.items as any[]);
const select = (page: Page, ids: string[]) => page.evaluate((ids) => window.whitey.editor.select(ids), ids);
const editor = (page: Page) => page.locator("#text-editor");

test("double-tap an empty spot to type there, as one undo step", async ({ page }) => {
  await open(page);
  await page.mouse.dblclick(500, 420);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("Opening scene");
  await page.keyboard.press("Escape");
  const [t] = await items(page);
  expect(t).toMatchObject({ type: "text", text: "Opening scene" });
  expect(Math.abs(t.x - 500)).toBeLessThan(1);
  expect(Math.abs(t.y + t.h / 2 - 420)).toBeLessThan(2);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual([]);

  // Closed without a word, it leaves nothing behind.
  await page.mouse.dblclick(300, 500);
  await expect(editor(page)).toBeFocused();
  await page.mouse.click(700, 600);
  expect(await items(page)).toEqual([]);
  expect(await page.evaluate(() => window.whitey.editor.canUndo)).toBe(false);
});

test("words stay where they are when you start typing, also zoomed in", async ({ page }) => {
  const more = { w: 260, h: 70, text: "Hxgp one\nsecond line", color: "#000000" };
  await open(page, [words("plain", 300, more), words("lora", 300, { ...more, font: "lora" }), words("right", 300, { ...more, align: "right" })]);
  await page.addStyleTag({ content: "#text-editor { outline: 0 !important; caret-color: transparent !important; } #contextbar, .toast { visibility: hidden !important; }" });
  /** The left, top, right and bottom of the dark pixels. */
  const inked = async () => {
    const shot = (await page.screenshot({ clip: { x: 200, y: 150, width: 1000, height: 500 } })).toString("base64");
    return page.evaluate(async (shot) => {
      const picture = await createImageBitmap(await (await fetch("data:image/png;base64," + shot)).blob());
      const c = document.createElement("canvas");
      [c.width, c.height] = [picture.width, picture.height];
      const g = c.getContext("2d")!;
      g.drawImage(picture, 0, 0);
      const { data } = g.getImageData(0, 0, c.width, c.height), xs: number[] = [], ys: number[] = [];
      for (let i = 0; i < data.length; i += 4) if (data[i] < 110 && data[i + 2] < 110) xs.push((i / 4) % c.width), ys.push(Math.floor(i / 4 / c.width));
      const ends = (all: number[]) => [all.reduce((a, b) => Math.min(a, b)), all.reduce((a, b) => Math.max(a, b))];
      const [left, right] = ends(xs), [top, bottom] = ends(ys);
      return [left, top, right, bottom];
    }, shot);
  };
  for (const id of ["plain", "lora", "right"]) {
    await page.evaluate((id) => {
      const e = window.whitey.editor as any;
      e.commit(e.items.map((t: any) => ({ ...t, hidden: t.id !== id })), "show one", []);
      e.setView({ x: 200, y: 230, zoom: 3 });
    }, id);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    const before = await inked();
    await page.evaluate((id) => (window as any).whitey.ui.editNote(id), id);
    await expect(editor(page)).toBeFocused();
    const typing = await inked();
    // Where a system rounds letters to whole pixels (font hinting), the page and the board space them a little differently.
    // The side the words line up on still has to stay; the far end may differ by 1%.
    const far = id === "right" ? 0 : 2;
    before.forEach((v, i) => expect(Math.abs(typing[i] - v), `${id}: ${before} became ${typing}`).toBeLessThanOrEqual(i === far ? 4 : 1));
    await page.keyboard.press("Escape");
  }
});

test("Undo in a sticky note never brings back words from another one", async ({ page }) => {
  const note = (id: string, x: number, text: string) => ({ id, type: "note", x, y: 300, w: 220, h: 160, text, color: "#ffe45c", fontSize: 20 });
  await open(page, [note("a", 100, "Alpha"), note("b", 500, "Beta")]);
  await page.mouse.dblclick(200, 380);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("new");
  await page.keyboard.press("Escape");
  await page.mouse.dblclick(600, 380);
  await expect(page.locator("#note-editor")).toBeFocused();
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Escape");
  expect((await items(page)).map((i) => i.text)).toEqual(["new", "Beta"]);
});

test("Undo in a table cell never brings back words from the cell before it", async ({ page }) => {
  const table = { id: "tb", type: "table", x: 200, y: 300, w: 300, h: 80, cols: [150, 150], rows: [40, 40], cells: [[{ text: "Alpha" }, { text: "Beta" }], [{ text: "" }, { text: "Gamma" }]], fontSize: 16, width: 1.28, color: "#333333" };
  await open(page, [table]);
  const cell = page.locator("#note-editor");
  await page.mouse.dblclick(230, 320);
  await expect(cell).toHaveValue("Alpha");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("new");
  await page.keyboard.press("Tab");
  await expect(cell).toBeFocused();
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(cell).toHaveValue("Beta");
  // Undo still works for what is typed in this cell.
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  await page.keyboard.press("Control+z");
  await expect(cell).toHaveValue("Beta");
  await page.mouse.click(430, 360);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Escape");
  expect((await items(page))[0].cells.flat().map((c: any) => c.text)).toEqual(["new", "Beta", "", "Gamma"]);
});

test("only a real double-tap on empty board starts typing", async ({ page }) => {
  await open(page, [rect("box", 200), words("locked", 500, { locked: true })]);
  // One tap, two slow taps, a second tap that turns into a loop, a quick loop then a tap.
  await page.mouse.click(700, 550);
  await page.waitForTimeout(450);
  await page.mouse.click(700, 550);
  await page.waitForTimeout(450);
  await page.mouse.click(700, 550);
  await page.mouse.down();
  await page.mouse.move(780, 600, { steps: 4 });
  await page.mouse.up();
  await page.mouse.click(780, 600);
  await expect(editor(page)).toBeHidden();
  // Locked words stay as they are, and a box still opens its own label.
  await page.waitForTimeout(450);
  await page.mouse.dblclick(540, 315);
  await expect(editor(page)).toBeHidden();
  await page.mouse.dblclick(280, 350);
  await expect(page.getByRole("heading", { name: "Edit label" })).toBeVisible();
  expect(await items(page)).toHaveLength(2);
});

test("other tools don't type on a double-tap", async ({ page }) => {
  await open(page);
  for (const tool of ["pen", "hand", "eraser"] as const) {
    await page.evaluate((t) => window.whitey.editor.setTool(t), tool);
    await page.mouse.dblclick(500, 420);
    await expect(editor(page)).toBeHidden();
  }
  expect((await items(page)).filter((i) => i.type === "text")).toEqual([]);
});

test("copy and paste style with keys, across boards' kinds, as one undo step", async ({ page }) => {
  await open(page, [
    rect("from", 100, { color: "#d9435a", width: 7, fill: true, dash: true }), rect("a", 320), rect("b", 540),
    words("title", 100, { y: 450, bold: true, fontSize: 48, w: 320, h: 60 }), words("plain", 540, { y: 450 }),
  ]);
  await select(page, ["from", "title"]);
  await page.keyboard.press("Control+Alt+c");
  await expect(page.locator(".toast-msg").last()).toContainText("Style copied");
  await select(page, ["a", "b", "plain"]);
  await page.keyboard.press("Control+Alt+v");
  const after = await items(page);
  for (const id of ["a", "b"]) expect(after.find((i) => i.id === id)).toMatchObject({ color: "#d9435a", width: 7, fill: true, dash: true });
  expect(after.find((i) => i.id === "plain")).toMatchObject({ text: "Chapter one", bold: true, fontSize: 48 });
  expect(after).toHaveLength(5);
  await page.keyboard.press("Control+z");
  const back = await items(page);
  expect(back.find((i) => i.id === "a").width).toBe(3);
  expect(back.find((i) => i.id === "plain").fontSize).toBe(24);
  await page.keyboard.press("Control+y");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.reload();
  await expect.poll(async () => (await items(page)).find((i) => i.id === "a")?.width).toBe(7);
});

test("the Style button offers Paste only once a style was copied", async ({ page }) => {
  await open(page, [rect("from", 100, { color: "#d9435a" }), rect("to", 400)]);
  await page.keyboard.press("Control+Alt+v");
  await expect(page.locator(".toast-msg").last()).toContainText("Copy a style first");
  const style = page.locator("#contextbar").getByRole("button", { name: "Style", exact: true });
  await select(page, ["from"]);
  await style.click();
  await expect(page.locator(".popover").getByRole("button", { name: /Paste style/ })).toHaveCount(0);
  await page.locator(".popover").getByRole("button", { name: /Copy style/ }).click();
  await select(page, ["to"]);
  await style.click();
  await page.locator(".popover").getByRole("button", { name: /Paste style/ }).click();
  expect((await items(page))[1].color).toBe("#d9435a");
});

test.describe("phone", () => {
  test.use({ viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true });

  test("finger double-tap types, and Style works from the dock", async ({ page }) => {
    await open(page, [rect("from", 20, { color: "#d9435a" }), rect("to", 210)], true);
    await page.touchscreen.tap(200, 560);
    await page.touchscreen.tap(200, 560);
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type("Hi");
    await page.touchscreen.tap(330, 180);
    expect((await items(page)).at(-1)).toMatchObject({ type: "text", text: "Hi" });

    const dock = page.locator("#contextbar");
    for (const [id, action] of [["from", /Copy style/], ["to", /Paste style/]] as const) {
      await select(page, [id]);
      const style = dock.getByRole("button", { name: "Style", exact: true });
      await style.scrollIntoViewIfNeeded();
      await style.tap();
      // On a phone the message sits where the menu opens, so it must not cover Paste style.
      await expect(page.locator(".popover")).toBeVisible();
      expect(await page.locator(".toast-msg", { hasText: "Style copied" }).count()).toBe(0);
      await page.locator(".popover").getByRole("button", { name: action }).tap();
    }
    expect((await items(page)).find((i) => i.id === "to").color).toBe("#d9435a");
  });
});
