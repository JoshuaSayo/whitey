import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const story = (o: object = {}) => ({ id: "t1", type: "text", x: 300, y: 260, w: 420, h: 31.2, text: "The last train home", color: "#26262e", fontSize: 24, ...o });

async function open(page: Page, items: object[] = [story()]) {
  await page.addInitScript((items) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version: 26, items, view: { x: 0, y: 0, zoom: 1 } }));
  }, items);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.evaluate(() => (window as any).whitey.editor.setTool("lasso"));
}
const item = (page: Page, i = 0) => page.evaluate((i) => (window as any).whitey.editor.items[i] as any, i);
const box = (page: Page) => page.locator("#text-editor");
const bar = (page: Page) => page.locator("#contextbar");
async function edit(page: Page, id = "t1") {
  await page.evaluate((id) => {
    const { editor, ui } = (window as any).whitey;
    editor.select([id]);
    ui.editNote(id);
  }, id);
  await expect(box(page)).toBeFocused();
}
/** Select characters with the keyboard, as she would with Shift and the arrows. */
async function pick(page: Page, from: number, to: number) {
  await page.keyboard.press("Control+Home");
  for (let i = 0; i < from; i++) await page.keyboard.press("ArrowRight");
  for (let i = from; i < to; i++) await page.keyboard.press("Shift+ArrowRight");
}
async function highlight(page: Page, color = "#ffe45c") {
  await bar(page).getByRole("button", { name: "Highlight" }).click();
  await page.locator(`[data-text-highlight="${color}"]`).click();
}

test("bold, italic, color and highlight change only the selected words, and stay after a reload", async ({ page }) => {
  await open(page);
  await edit(page);
  await pick(page, 4, 8);
  await bar(page).getByRole("button", { name: "Bold" }).click();
  await expect(bar(page).getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
  await expect(box(page)).toBeFocused();
  await bar(page).locator(".text-color").click();
  await page.locator('[data-text-color="#d9435a"]').click();
  await pick(page, 9, 14);
  await expect(bar(page).getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Control+i");
  await highlight(page);
  await page.keyboard.press("Escape");
  const styled = await item(page);
  expect(styled).toMatchObject({
    text: "The last train home", color: "#26262e",
    marks: [{ from: 4, to: 8, bold: true, color: "#d9435a" }, { from: 9, to: 14, italic: true, back: "#ffe45c" }],
  });
  expect(styled.bold).toBeUndefined();

  // One undo step for everything done while the box was open.
  await page.keyboard.press("Control+z");
  expect((await item(page)).marks).toBeUndefined();
  await page.keyboard.press("Control+y");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect.poll(async () => (await item(page))?.marks).toEqual(styled.marks);
  // Opening and closing it changes nothing.
  await edit(page);
  await page.keyboard.press("Escape");
  expect((await item(page)).marks).toEqual(styled.marks);
});

test("typing, new lines, pasting and Undo keep the styles on their words", async ({ page }) => {
  await open(page, [story({ marks: [{ from: 4, to: 8, bold: true }] })]);
  await edit(page);
  await page.keyboard.press("Control+Home");
  await page.keyboard.type("Catch ");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Run");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  expect(await item(page)).toMatchObject({ text: "Catch The last train home\n\nRun\n", marks: [{ from: 10, to: 14, bold: true }] });
  expect((await item(page)).h).toBeCloseTo(4 * 24 * 1.3, 1);

  // A box that ends in an empty line opens with the caret on it.
  await edit(page);
  await page.keyboard.type("now");
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "!\nOr  wait");
    data.setData("text/html", "<b style='color:red'>!</b>");
    document.querySelector("#text-editor")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await page.keyboard.press("Escape");
  expect(await item(page)).toMatchObject({ text: "Catch The last train home\n\nRun\nnow!\nOr  wait", marks: [{ from: 10, to: 14, bold: true }] });

  // Undo inside the box takes a style off again, and Ctrl+U does nothing.
  await edit(page);
  await pick(page, 0, 5);
  await page.keyboard.press("Control+b");
  await page.keyboard.press("Control+u");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Escape");
  expect((await item(page)).marks).toEqual([{ from: 10, to: 14, bold: true }]);
});

test("Undo in one box never brings back words from another, or from before the whole box was styled", async ({ page }) => {
  await open(page, [story({ text: "Alpha box" }), story({ id: "t2", y: 400, text: "Beta box" })]);
  await edit(page);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("new");
  await page.keyboard.press("Escape");
  await edit(page, "t2");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  expect(await box(page).innerText()).toBe("Beta box");

  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("more");
  await highlight(page);
  await expect(box(page)).toBeFocused();
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await page.keyboard.type("!");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Escape");
  expect(await item(page, 1)).toMatchObject({ text: "more", marks: [{ from: 0, to: 4, back: "#ffe45c" }] });
  expect((await item(page)).text).toBe("new");
});

for (const [how, tool] of [["double-clicking it", "lasso"], ["the Text tool", "text"]] as const) test(`words can be styled after opening a box with ${how}`, async ({ page }) => {
  await open(page);
  await page.evaluate((tool) => (window as any).whitey.editor.setTool(tool), tool);
  if (tool === "lasso") await page.mouse.dblclick(400, 275);
  else await page.mouse.click(400, 275);
  await expect(box(page)).toBeFocused();
  await expect(bar(page).getByRole("button", { name: "Highlight" })).toBeVisible();
  await pick(page, 4, 8);
  await page.keyboard.press("Control+b");
  await page.keyboard.press("Control+i");
  await highlight(page);
  await page.keyboard.press("Escape");
  expect((await item(page)).marks).toEqual([{ from: 4, to: 8, bold: true, italic: true, back: "#ffe45c" }]);
});

test("without selected words the buttons change the whole box", async ({ page }) => {
  await open(page, [story({ marks: [{ from: 4, to: 8, bold: true, color: "#d9435a" }] })]);
  await edit(page);
  await page.keyboard.type("!");
  await bar(page).getByRole("button", { name: "Bold" }).click();
  await page.keyboard.type("!");
  await page.keyboard.press("Escape");
  expect(await item(page)).toMatchObject({ text: "The last train home!!", bold: true, marks: [{ from: 4, to: 8, color: "#d9435a" }] });

  // Not typing: the box is selected.
  await highlight(page, "#aee0ff");
  expect((await item(page)).marks).toEqual([
    { from: 0, to: 4, back: "#aee0ff" }, { from: 4, to: 8, color: "#d9435a", back: "#aee0ff" }, { from: 8, to: 21, back: "#aee0ff" },
  ]);
  await bar(page).locator(".text-color").click();
  await page.locator('[data-text-color="#2e7bd6"]').click();
  await bar(page).getByRole("button", { name: "Highlight" }).click();
  await page.getByRole("button", { name: "No highlight" }).click();
  const plain = await item(page);
  expect(plain.color).toBe("#2e7bd6");
  expect(plain.marks).toBeUndefined();
});

test("styling every word makes it the box's own style", async ({ page }) => {
  await open(page);
  await edit(page);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+b");
  await page.keyboard.press("Escape");
  const t = await item(page);
  expect(t.bold).toBe(true);
  expect(t.marks).toBeUndefined();
});

test("words wrap at the same place while typing and after, also with bold words", async ({ page }) => {
  const text = "The last train home leaves at midnight and nobody on the platform is waiting for it, except one girl with a lantern";
  await open(page, ["left", "center", "right"].map((align, i) => story({
    id: `t${i + 1}`, y: 120 + i * 190, w: 330, text, align, marks: [{ from: 4, to: 40, bold: true }, { from: 50, to: 75, italic: true, back: "#ffe45c" }],
  })));
  for (const id of ["t1", "t2", "t3"]) {
    await edit(page, id);
    const typing = await box(page).evaluate((el) => {
      const starts: number[] = [];
      let seen = 0, last = -1;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
        for (let i = 0; i < n.data.length; i++, seen++) {
          if (n.data[i] === " ") continue;
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + 1);
          const y = r.getBoundingClientRect().bottom;
          if (y > last + 10) starts.push(seen);
          last = Math.max(last, y);
        }
      }
      return starts;
    });
    await page.keyboard.press("Escape");
    const drawn = await page.evaluate((id) => {
      const { editor, renderer } = (window as any).whitey;
      const t = editor.items.find((i: any) => i.id === id);
      const seen: { text: string; y: number }[] = [];
      const ctx = document.createElement("canvas").getContext("2d")!;
      ctx.fillText = (text, _x, y) => void seen.push({ text, y });
      renderer.drawItemsAt(ctx, [t], 1);
      const lines = new Map<number, string>();
      for (const s of seen) lines.set(s.y, (lines.get(s.y) ?? "") + s.text);
      let at = 0;
      return [...lines.values()].map((line) => {
        const start = t.text.indexOf(line, at);
        at = start + line.length;
        return start;
      });
    }, id);
    expect(drawn).toEqual(typing);
    expect(drawn.length).toBeGreaterThan(3);
  }
});

test("an SVG export keeps the styles", async ({ page }) => {
  await open(page, [story({ text: "Red & gold", marks: [{ from: 0, to: 3, bold: true, color: "#d9435a" }, { from: 6, to: 10, back: "#ffe45c" }] })]);
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.locator("dialog[open]");
  await dialog.getByRole("radio", { name: "SVG" }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export SVG" }).click();
  const svg = readFileSync(await (await download).path(), "utf8");
  expect(svg).toMatch(/fill="#d9435a" font-weight="700">Red</);
  expect(svg).toMatch(/<rect [^>]*fill="#ffe45c"\/>/);
  expect(svg).toContain("> &amp; <");
});

test("on a phone, words are styled above the keyboard", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await open(page, [story({ x: 20, y: 500, w: 330 })]);
  await edit(page);
  await page.setViewportSize({ width: 390, height: 400 });
  await expect(box(page)).toHaveAttribute("data-lifted", "");
  await expect(bar(page).locator("button").first()).toHaveAccessibleName("Bold");
  await pick(page, 4, 8);
  const back = bar(page).getByRole("button", { name: "Highlight" });
  await back.scrollIntoViewIfNeeded();
  await back.tap();
  await page.locator('[data-text-highlight="#b8f0a0"]').tap();
  await expect(box(page)).toBeFocused();
  await page.evaluate(() => (window as any).whitey.ui.commitNoteEdit());
  expect((await item(page)).marks).toEqual([{ from: 4, to: 8, back: "#b8f0a0" }]);
  expect((await item(page)).color).toBe("#26262e");
  await context.close();
});
