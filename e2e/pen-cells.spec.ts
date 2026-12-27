import { expect, test, type Page } from "@playwright/test";
import { writtenSum } from "./fixtures/sums";

// Numbers written with the pen on a table. The device's reader is a stand-in: `texts` says what each stroke
// reads as. Whitey's own reader, which compares shapes, is the real one.

const table = (cells = [["Day", "Cost"], ["Mon", ""], ["Tue", ""], ["Total", "=SUM(B2:B3)"]], more: object = {}) => ({
  id: "t", type: "table", x: 200, y: 260, w: 240, h: 200, cols: [120, 120], rows: [50, 50, 50, 50], fontSize: 16, width: 1.28, color: "#2e7bd6", header: true,
  cells: cells.map((r) => r.map((text) => ({ text }))), ...more,
});
const ink = (id: string, x: number, y: number) => ({
  id, type: "stroke", color: "#755aeb", width: 3, pressure: false, points: [x, y, .5, x + 14, y + 12, .5, x, y + 28, .5],
});
const two = (id: string, x: number, y: number) => ({ ...ink(id, x, y), points: writtenSum("2", x, y, 1.75)[0].flatMap((v, i) => (i % 2 ? [v, .5] : [v])) });
async function open(page: Page, items: object[], fake: object = {}, mobile = false) {
  await page.addInitScript(({ items, fake, mobile }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.e2e.ink", JSON.stringify({ texts: {}, ...fake }));
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version: 28, items, view: { x: 0, y: 0, zoom: 1 } }));
  }, { items, fake, mobile });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.evaluate(() => (window as any).whitey.editor.setTool("pen"));
}
const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const costs = async (page: Page) => (await items(page)).find((i) => i.id === "t").cells.map((r: any[]) => r[1].text);
const strokes = async (page: Page) => (await items(page)).filter((i) => i.type === "stroke").length;
const card = (page: Page) => page.getByRole("group", { name: "Pen numbers" });
const onBar = (page: Page, name: string) => page.locator("#contextbar").getByRole("button", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("dialog").getByRole("button", { name, exact: true });
/** Draw a number that the device's reader will read as `text`, or a mark for a word. */
async function write(page: Page, x: number, y: number, text: string, paths = /^\d+$/.test(text) ? writtenSum(text, x, y, 1.75) : [[x, y, x + 14, y + 12, x, y + 28]]) {
  for (const path of paths) {
    await page.mouse.move(path[0], path[1]);
    await page.mouse.down();
    for (let i = 2; i < path.length; i += 2) await page.mouse.move(path[i], path[i + 1], { steps: 4 });
    await page.mouse.up();
  }
  await page.evaluate((text) => {
    const fake = JSON.parse(localStorage.getItem("whitey.e2e.ink")!);
    fake.texts[(window as any).whitey.editor.items.at(-1).id] = text;
    localStorage.setItem("whitey.e2e.ink", JSON.stringify(fake));
  }, text);
}
const select = (page: Page) => page.evaluate(() => {
  const ed = (window as any).whitey.editor;
  ed.setTool("lasso");
  ed.select(["t"]);
});

test("numbers written in cells are offered after a pause, fill in with one tap and undo in one step", async ({ page }) => {
  await open(page, [table()]);
  await write(page, 350, 320, "12");
  await expect(card(page).getByRole("button").first()).toHaveText("Put 12 in table");
  // Nothing goes in before the tap, and the card stays off the table.
  expect(await costs(page)).toEqual(["Cost", "", "", "=SUM(B2:B3)"]);
  expect((await card(page).boundingBox())!.y).toBeGreaterThan(460);
  await write(page, 350, 370, "3OO", writtenSum("300", 350, 370, 1.75));
  await expect(card(page)).toHaveCount(0);
  await card(page).getByRole("button", { name: "Put 12 · 300 in table" }).click();
  expect(await costs(page)).toEqual(["Cost", "12", "300", "=SUM(B2:B3)"]);
  expect(await strokes(page)).toBe(0);
  await expect(card(page)).toHaveCount(0);
  await page.keyboard.press("Control+z");
  expect(await costs(page)).toEqual(["Cost", "", "", "=SUM(B2:B3)"]);
  expect(await strokes(page)).toBe(5);
});

test("when the two readers disagree, the one that learns comes first and the other is a choice", async ({ page }) => {
  await open(page, [table()]);
  await write(page, 350, 320, "17", writtenSum("12", 350, 320, 1.75));
  await expect(card(page).getByRole("button").first()).toHaveText("Put 12 in table");
  await card(page).getByRole("button", { name: "Change" }).click();
  await button(page, "17").click();
  await expect(page.getByLabel("Cell B2")).toHaveValue("17");
});

test("a corrected number is read right the next time, until Whitey forgets it", async ({ page }) => {
  await open(page, [table([["Day", "Cost"], ["", ""], ["", ""], ["", ""]])]);
  // A 4 without its stem, which the device's reader takes for a 0.
  const odd = (y: number) => [[366, y, 350, y + 26, 378, y + 26, 366, y]];
  const first = card(page).getByRole("button").first();
  await write(page, 0, 0, "0", odd(320));
  await expect(first).toHaveText(/^Put [^4] in table$/);
  await card(page).getByRole("button", { name: "Change" }).click();
  await page.getByLabel("Cell B2").fill("4");
  await button(page, "Put in table").click();
  await write(page, 0, 0, "0", odd(370));
  await expect(first).toHaveText("Put 4 in table");
  await page.keyboard.press("Control+,");
  await button(page, "Forget what it learned").click();
  await button(page, "Sure? Tap again to forget").click();
  await expect(page.locator("[data-pref-card=learned]")).toContainText("Forgotten.");
  await page.keyboard.press("Escape");
  await write(page, 0, 0, "0", odd(420));
  await expect(first).toHaveText(/^Put 4 · [^4] in table$/);
});

test("numbers drawn with a paint brush are read too", async ({ page }) => {
  await open(page, [table()]);
  await write(page, 350, 320, "12");
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.commit(ed.items.map((i: any) => (i.type === "stroke" ? { ...i, brush: "watercolor", width: 20 } : i)), "Paint");
  });
  await card(page).getByRole("button", { name: "Put 12 in table" }).click();
  expect(await costs(page)).toEqual(["Cost", "12", "", "=SUM(B2:B3)"]);
});

test("a wrong number is changed beside its ink, and an empty line stays in ink", async ({ page }) => {
  await open(page, [table()]);
  await write(page, 350, 320, "17");
  await write(page, 350, 370, "8");
  await card(page).getByRole("button", { name: "Change" }).click();
  await expect(page.getByLabel("Cell B2")).toHaveValue("17");
  await page.getByLabel("Cell B2").fill("11");
  await page.getByLabel("Cell B3").clear();
  await button(page, "Put in table").click();
  expect(await costs(page)).toEqual(["Cost", "11", "", "=SUM(B2:B3)"]);
  expect(await strokes(page)).toBe(1);
});

test("words, drawings beside the table and filled cells are left alone", async ({ page }) => {
  await open(page, [table([["Day", "Cost"], ["Mon", "20"], ["Tue", ""], ["Wed", ""]])]);
  await write(page, 350, 320, "25");
  await write(page, 350, 370, "Mon");
  await write(page, 700, 370, "42");
  await expect.poll(() => page.evaluate(() => (window as any).whiteyInkCalls ?? 0)).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  await expect(card(page)).toHaveCount(0);
});

test("Keep ink stops the offers for that table, and Read numbers on its bar still reads all of it", async ({ page }) => {
  await open(page, [table([["Day", "Cost"], ["Mon", "20"], ["Tue", ""], ["Wed", ""]]), two("old", 350, 320)], { texts: { old: "2" } });
  await write(page, 350, 370, "7");
  // The older ink isn't part of the offer.
  await expect(card(page).getByRole("button").first()).toHaveText("Put 7 in table");
  await card(page).getByRole("button", { name: "Keep ink" }).click();
  await write(page, 350, 420, "9");
  await page.waitForTimeout(1600);
  await expect(card(page)).toHaveCount(0);
  await select(page);
  await onBar(page, "Read numbers").click();
  await expect(page.getByLabel("Cell B2")).toHaveValue("2");
  await expect(page.getByRole("dialog")).toContainText("B2, replaces 20");
  await expect(page.getByLabel("Cell B4")).toHaveValue("9");
  await button(page, "Put in table").click();
  expect(await costs(page)).toEqual(["Cost", "2", "7", "9"]);
  await expect(onBar(page, "Read numbers")).toHaveCount(0);
  // Filling in starts the offers again.
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.select([]);
    ed.setTool("pen");
    ed.commit(ed.items.map((i: any) => (i.id === "t" ? { ...i, cells: i.cells.map((r: any, n: number) => (n === 3 ? [r[0], { text: "" }] : r)) } : i)), "Clear");
  });
  await write(page, 350, 420, "5");
  await expect(card(page).getByRole("button").first()).toHaveText("Put 5 in table");
});

test("many numbers are checked in the list, not on the card", async ({ page }) => {
  await open(page, [table([["Day", "Cost"], ["", ""], ["", ""], ["", ""]])]);
  for (const [x, y, n] of [[350, 320, 1], [350, 370, 2], [350, 420, 3], [230, 320, 4]] as const) await write(page, x, y, String(n));
  await card(page).getByRole("button", { name: "Check 4 numbers" }).click();
  await expect(page.getByLabel("Cell A2")).toHaveValue("4");
  await button(page, "Put in table").click();
  expect(await costs(page)).toEqual(["Cost", "1", "2", "3"]);
});

test("without the device's reader nothing is offered, but Read numbers still reads", async ({ page }) => {
  await open(page, [table(), two("a", 350, 320)], { missing: true });
  await write(page, 350, 370, "7");
  await page.waitForTimeout(1600);
  await expect(card(page)).toHaveCount(0);
  await select(page);
  await onBar(page, "Read numbers").click();
  await expect(page.getByLabel("Cell B2")).toHaveValue("2");
  await page.getByLabel("Cell B2").fill("12");
  await page.getByLabel("Cell B3").clear();
  await button(page, "Put in table").click();
  expect(await costs(page)).toEqual(["Cost", "12", "", "=SUM(B2:B3)"]);
});

test("a phone asks before the download, then offers what is written, inside the screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, [table(undefined, { x: 60 }), two("a", 210, 320)], { download: true, texts: { a: "2" } }, true);
  await write(page, 210, 370, "8");
  await page.waitForTimeout(1600);
  await expect(card(page)).toHaveCount(0);
  await select(page);
  // In sight without swiping the bar.
  await expect(onBar(page, "Read numbers")).toBeInViewport({ ratio: 1 });
  await onBar(page, "Read numbers").click();
  await button(page, "Download reader").click();
  await expect(page.getByLabel("Cell B2")).toHaveValue("2");
  await expect(button(page, "Put in table")).toBeInViewport();
  await button(page, "Cancel").click();
  await page.evaluate(() => { const ed = (window as any).whitey.editor; ed.select([]); ed.setTool("pen"); });
  // With the pen back in hand, the new number is offered. The older one isn't.
  await expect(card(page).getByRole("button").first()).toHaveText("Put 8 in table");
  const box = (await card(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(box.y + box.height).toBeLessThan(740);
});

test("ink stays with its row when rows are added, deleted and dragged taller", async ({ page }) => {
  await open(page, [table(), ink("a", 350, 320), ink("b", 350, 370)], { texts: { a: "12", b: "30" } });
  const tops = async () => (await items(page)).filter((i) => i.type === "stroke").map((i) => [i.id, Math.round(i.points[1])]);
  await select(page);
  await page.evaluate(() => (window as any).whitey.editor.setTableCell({ id: "t", row: 1, col: 1 }));
  await onBar(page, "Add row").click();
  const [, b] = await tops();
  expect((await tops())[0]).toEqual(["a", 320]);
  expect(b[1]).toBeGreaterThan(390);
  await page.keyboard.press("Control+z");
  expect(await tops()).toEqual([["a", 320], ["b", 370]]);
  // Drag the line under Mon.
  await page.mouse.move(230, 360);
  await page.mouse.down();
  await page.mouse.move(230, 375, { steps: 3 });
  await page.mouse.move(230, 390, { steps: 3 });
  await page.mouse.up();
  expect(await tops()).toEqual([["a", 320], ["b", 400]]);
  await page.keyboard.press("Control+z");
  expect(await tops()).toEqual([["a", 320], ["b", 370]]);
  // Deleting a row takes its ink, and one undo brings both back.
  await page.evaluate(() => (window as any).whitey.editor.setTableCell({ id: "t", row: 1, col: 1 }));
  await onBar(page, "Table").click();
  await page.getByRole("button", { name: "Delete row" }).or(page.getByRole("menuitem", { name: "Delete row" })).click();
  expect(await tops()).toEqual([["b", 320]]);
  await page.keyboard.press("Control+z");
  expect(await tops()).toEqual([["a", 320], ["b", 370]]);
});

test("ink goes along when its table is moved, resized, turned, copied or deleted", async ({ page }) => {
  await open(page, [table(), ink("a", 350, 320), ink("b", 350, 370), ink("off", 700, 370)], { texts: { a: "12", b: "30" } });
  const at = async () => Object.fromEntries((await items(page)).map((i) => [i.id, i.type === "table" ? [i.x, i.y] : [i.points[0], i.points[1]].map(Math.round)]));
  const start = { t: [200, 260], a: [350, 320], b: [350, 370], off: [700, 370] };
  const undo = async () => { await page.keyboard.press("Control+z"); expect(await at()).toEqual(start); };
  const drag = async (x: number, y: number, dx: number, dy: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.keyboard.down("Alt");
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.keyboard.up("Alt");
    await page.mouse.up();
  };
  await select(page);
  await drag(240, 285, 60, 40);
  expect(await at()).toEqual({ t: [260, 300], a: [410, 360], b: [410, 410], off: [700, 370] });
  await undo();
  const run = (code: string) => page.evaluate((code) => new Function("ed", code)((window as any).whitey.editor), code);
  // The handle on the right side: the second column gets wider, and the ink keeps its size.
  const box = await page.evaluate(() => { const v = (window as any).whitey.editor.view; return { x: (440 - v.x) * v.zoom, y: (360 - v.y) * v.zoom }; });
  let wide = false;
  for (const off of [0, 6, 10, 14]) {
    await drag(box.x + off, box.y, 100, 0);
    const t = (await items(page)).find((i) => i.id === "t");
    if (t.w > 250 && t.cols[0] > 121) { wide = true; break; }
    if (t.w !== 240 || t.x !== 200) await page.keyboard.press("Control+z");
    await select(page);
  }
  expect(wide).toBe(true);
  const wider = (await items(page)).find((i) => i.id === "t");
  expect((await at()).a).toEqual([Math.round(230 + wider.cols[0]), 320]);
  await undo();
  await run("ed.rotateSelection(Math.PI)");
  expect(await at()).toEqual({ t: [200, 260], a: [290, 400], b: [290, 350], off: [700, 370] });
  await undo();
  // With the ink beside it, since a table alone doesn't flip.
  await run("ed.select(['t', 'off']); ed.flipSelection('x')");
  const flipped = await at(), by = flipped.t[0] - 200;
  expect(by).toBeGreaterThan(200);
  expect(flipped.a).toEqual([Math.round(350 + by), 320]);
  await undo();
  await select(page);
  await run("ed.bringSelectionToFront()");
  expect((await items(page)).map((i) => i.id)).toEqual(["off", "t", "a", "b"]);
  await undo();
  await run("ed.duplicateSelection()");
  expect((await items(page)).map((i) => i.type)).toEqual(["table", "stroke", "stroke", "stroke", "table", "stroke", "stroke"]);
  await undo();
  await select(page);
  await page.keyboard.press("Delete");
  expect((await items(page)).map((i) => i.id)).toEqual(["off"]);
  await undo();
});
