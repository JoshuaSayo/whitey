import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const table = (more: object = {}) => ({
  id: "t", type: "table", x: 200, y: 260, w: 360, h: 36.8 + 36.8 + 36.8, cols: [120, 120, 120], rows: [36.8, 36.8, 36.8], fontSize: 16, width: 1.28, color: "#2e7bd6", header: true,
  cells: [["Day", "Plan", "Cost"], ["Mon", "Pack", "20"], ["Tue", "Fly", "300"]].map((r) => r.map((text) => ({ text }))), ...more,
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
}
const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const words = async (page: Page) => (await items(page))[0].cells.map((r: any[]) => r.map((c) => c.text));
const select = (page: Page) => page.evaluate(() => {
  const ed = (window as any).whitey.editor;
  ed.setTool("lasso");
  ed.select(["t"]);
});
const bar = (page: Page, name: string) => page.locator("#contextbar").getByRole("button", { name, exact: true });
const typing = (page: Page) => page.locator("#note-editor");
const undo = (page: Page) => page.keyboard.press("Control+z");
const paste = (page: Page, text: string, target = "body") => page.evaluate(({ text, target }) => {
  const data = new DataTransfer();
  data.setData("text/plain", text);
  document.querySelector(target)!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
}, { text, target });
async function drag(page: Page, x: number, y: number, dx: number, dy: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

test("a table from the Shapes menu: type, Tab along, and it is saved", async ({ page }) => {
  await open(page);
  await page.keyboard.press("r");
  await page.locator('[data-tour="shapes"], [aria-label="Rectangle"]').first().click();
  await page.locator(".popover").getByRole("button", { name: "Table", exact: true }).click();
  await expect(typing(page)).toBeFocused();
  await page.keyboard.type("Day");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Plan");
  for (let i = 0; i < 7; i++) await page.keyboard.press("Tab");
  await page.keyboard.type(" =1+1 ");
  await page.keyboard.press("Tab");
  await page.keyboard.type("new row");
  await page.keyboard.press("Shift+Tab");
  await expect(typing(page)).toHaveValue(" =1+1 ");
  await page.keyboard.press("Escape");
  const [t] = await items(page);
  expect(t).toMatchObject({ type: "table", header: true });
  expect(await words(page)).toEqual([["Day", "Plan", ""], ["", "", ""], ["", "", " =1+1 "], ["new row", "", ""]]);
  await page.waitForTimeout(900);
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  expect((await items(page))[0]).toEqual(t);
});

test("the mouse places the cursor and selects words while typing", async ({ page }) => {
  const note = { id: "n", type: "note", x: 650, y: 260, w: 220, h: 140, text: "", color: "#fff1a6", fontSize: 20 };
  await open(page, [table(), { ...note, text: "Pack the bags" }]);
  await page.evaluate(() => (window as any).whitey.editor.setTool("lasso"));
  const caret = () => typing(page).evaluate((t: HTMLTextAreaElement) => [t.selectionStart, t.selectionEnd]);
  for (const [x, y, words] of [[380, 315, "Pack"], [700, 285, "Pack the bags"]] as const) {
    await page.mouse.dblclick(x, y);
    await expect(typing(page)).toHaveValue(words);
    expect(await caret()).toEqual([words.length, words.length]);
    await page.waitForTimeout(500);
    const box = (await typing(page).boundingBox())!;
    const line = y === 315 ? box.y + box.height / 2 : 285;
    await page.mouse.click(box.x + 12, line);
    expect((await caret())[0]).toBeLessThan(2);
    await page.waitForTimeout(500);
    await page.mouse.dblclick(box.x + 25, line);
    // Chromium on Windows selects the following space in a native textarea.
    const selected = process.platform === "win32" && words.startsWith("Pack ") ? "Pack " : "Pack";
    expect(await caret()).toEqual([0, selected.length]);
    await page.keyboard.press("Escape");
  }
});

test("dragging a selected word or dropping something on the board keeps what was typed", async ({ page }) => {
  const note = { id: "n", type: "note", x: 650, y: 260, w: 220, h: 140, text: "", color: "#fff1a6", fontSize: 20 };
  await open(page, [table(), note]);
  await page.evaluate(() => (window as any).whitey.editor.setTool("lasso"));
  for (const [x, y] of [[380, 315], [700, 300]] as const) {
    await page.mouse.dblclick(x, y);
    await page.keyboard.press("Control+a");
    await page.keyboard.type("Socks and hats");
    const box = (await typing(page).boundingBox())!;
    const line = y === 315 ? box.y + box.height / 2 : 285;
    await page.waitForTimeout(500);
    await page.mouse.dblclick(box.x + 25, line);
    await drag(page, box.x + 25, line, 12, 0);
    await drag(page, box.x + 25, line, 0, 250);
    await expect(typing(page)).toBeVisible();
    await expect(typing(page)).toHaveValue("Socks and hats");
    expect(await items(page)).toHaveLength(2);
    await page.keyboard.press("Escape");
  }
  expect(JSON.stringify(await words(page))).toContain("Socks and hats");
  expect((await items(page))[1].text).toBe("Socks and hats");

  // Words from another app, dropped while a cell is open.
  await page.mouse.dblclick(380, 315);
  await page.keyboard.type(" too");
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "Dropped");
    document.querySelector("canvas")!.dispatchEvent(new DragEvent("drop", { dataTransfer: data, clientX: 700, clientY: 600, bubbles: true, cancelable: true }));
  });
  await expect.poll(async () => (await items(page)).length).toBe(3);
  expect(JSON.stringify(await words(page))).toContain("Socks and hats too");
  await page.mouse.dblclick(380, 315);
  await expect(typing(page)).toHaveValue("Socks and hats too");
});

test("words stay where they are when typing starts", async ({ page }) => {
  await open(page, [table({ header: undefined }), { id: "n", type: "note", x: 650, y: 260, w: 220, h: 140, text: "Pack", color: "#fff1a6", fontSize: 40 }]);
  await page.addStyleTag({ content: "#note-editor { caret-color: transparent !important; outline: none !important }" });
  // The word "Pack", without the frame around it.
  const look = async (x: number, y: number, height: number) => {
    const png = await page.screenshot({ clip: { x, y, width: 60, height } });
    return page.evaluate(async ({ src, height }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement("canvas").getContext("2d")!;
      c.drawImage(img, 0, 0);
      const { data } = c.getImageData(0, 0, 60, height);
      const rows = [...Array(height).keys()].filter((y) => [...Array(60).keys()].some((x) => data[(y * 60 + x) * 4] < 140));
      return [rows[0], rows[rows.length - 1]];
    }, { src: `data:image/png;base64,${png.toString("base64")}`, height });
  };
  await page.evaluate(() => (window as any).whitey.editor.setTool("lasso"));
  for (const [x, y, height, at] of [[328, 303, 24, 420], [668, 266, 66, 800]] as const) {
    const before = await look(x, y, height);
    expect(before[1] - before[0]).toBeGreaterThan(5);
    await page.mouse.dblclick(at, 315);
    await expect(typing(page)).toHaveValue("Pack");
    await page.waitForTimeout(150);
    const after = await look(x, y, height);
    expect(Math.abs(after[0] - before[0])).toBeLessThanOrEqual(1);
    expect(Math.abs(after[1] - before[1])).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
  }
});

test("tapping another cell while typing goes there, and rows grow with the words", async ({ page }) => {
  await open(page, [table()]);
  await page.evaluate(() => (window as any).whitey.editor.setTool("lasso"));
  await page.mouse.dblclick(380, 315);
  await expect(typing(page)).toHaveValue("Pack");
  await expect(bar(page, "Add row")).toBeVisible();
  await page.keyboard.type(" warm clothes and the camera");
  const box = (await typing(page).boundingBox())!;
  expect(box.height).toBeGreaterThan(70);
  await page.mouse.click(260, box.y + box.height + 15);
  await expect(typing(page)).toBeFocused();
  await expect(typing(page)).toHaveValue("Tue");
  let [t] = await items(page);
  expect(t.rows[1]).toBeGreaterThan(70);
  expect(t.h).toBeCloseTo(t.rows.reduce((a: number, b: number) => a + b, 0));
  await page.mouse.click(260, box.y - 18);
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Date");
  await page.mouse.click(900, 600);
  await expect(typing(page)).toBeHidden();
  expect((await words(page))[0][0]).toBe("Date");
  await undo(page);
  await undo(page);
  [t] = await items(page);
  expect(t).toEqual(table());
});

test("rows and columns are added, moved and deleted, each with Undo", async ({ page }) => {
  await open(page, [table()]);
  await select(page);
  await page.mouse.click(260, 315);
  await bar(page, "Add row").click();
  await bar(page, "Add column").click();
  expect(await words(page)).toEqual([["Day", "", "Plan", "Cost"], ["Mon", "", "Pack", "20"], ["", "", "", ""], ["Tue", "", "Fly", "300"]]);
  await undo(page);
  await undo(page);
  expect((await items(page))[0]).toEqual(table());
  const menu = async (name: string) => {
    await bar(page, "Table").click();
    await page.locator(".popover").getByRole("button", { name, exact: true }).click();
  };
  await page.mouse.click(260, 350);
  await menu("Move row up");
  expect((await words(page))[1][0]).toBe("Tue");
  await menu("Delete row");
  expect(await words(page)).toEqual([["Day", "Plan", "Cost"], ["Mon", "Pack", "20"]]);
  await menu("Move column right");
  await menu("Delete column");
  expect(await words(page)).toEqual([["Plan", "Cost"], ["Pack", "20"]]);
  for (let i = 0; i < 4; i++) await undo(page);
  expect((await items(page))[0]).toEqual(table());
});

test("cells, lines and the header can be changed", async ({ page }) => {
  await open(page, [table()]);
  await select(page);
  await page.mouse.click(380, 315);
  await bar(page, "Cell style").click();
  const pop = page.locator(".popover");
  await pop.getByRole("radio", { name: "Column", exact: true }).click();
  await pop.getByRole("button", { name: "Mint cell" }).click();
  await pop.getByRole("radio", { name: "Center" }).click();
  await pop.getByRole("radio", { name: "Row", exact: true }).click();
  await pop.getByRole("radio", { name: "Bold" }).click();
  let [t] = await items(page);
  expect(t.cells.map((r: any[]) => r[1].fill)).toEqual(["#cdeedb", "#cdeedb", "#cdeedb"]);
  expect(t.cells[0][1].align).toBe("center");
  expect(t.cells[1].map((c: any) => !!c.bold)).toEqual([true, true, true]);
  await bar(page, "Table").click();
  await page.getByRole("radio", { name: "Thick" }).click();
  await bar(page, "Table").click();
  await page.getByRole("menuitemcheckbox", { name: "Header row" }).click();
  [t] = await items(page);
  expect(t.width).toBeGreaterThan(4);
  expect(t.header).toBeUndefined();
  await bar(page, "Hand-drawn").click();
  expect((await items(page))[0].sketch).toBeGreaterThan(0);
});

test("lines drag to resize, and the sides resize the whole table", async ({ page }) => {
  await open(page, [table()]);
  await select(page);
  await drag(page, 320, 320, 60, 0);
  let [t] = await items(page);
  expect(t.cols[0]).toBeCloseTo(180, 0);
  expect(t).toMatchObject({ x: 200, y: 260 });
  await undo(page);
  await drag(page, 260, 260 + 36.8, 0, 40);
  [t] = await items(page);
  expect(t.rows[0]).toBeCloseTo(76.8, 0);
  expect(t.rows[1]).toBeCloseTo(36.8);
  await undo(page);
  await drag(page, 560, 260 + 55.2, 180, 0);
  [t] = await items(page);
  expect(t.w).toBeCloseTo(540, -1);
  expect(t.fontSize).toBe(16);
  expect(t.h).toBeCloseTo(110.4);
  await undo(page);
  // Along a line, a drag moves the table too.
  await drag(page, 260, 260 + 36.8, 90, 4);
  expect((await items(page))[0]).toMatchObject({ rows: table().rows, cols: [120, 120, 120] });
  expect((await items(page))[0].x).toBeGreaterThan(270);
  await undo(page);
  // Inside a cell, a drag moves the table.
  await drag(page, 260, 315, 50, 60);
  [t] = await items(page);
  expect(t.x).toBeGreaterThan(230);
  expect(t.cols).toEqual([120, 120, 120]);
});

test("pasting from a spreadsheet makes a table, or fills cells while typing", async ({ page }) => {
  await open(page);
  await paste(page, "Name\tPages\nOne\t12\nTwo\t24\n");
  let [t] = await items(page);
  expect(t.type).toBe("table");
  expect(t.header).toBeUndefined();
  expect(await words(page)).toEqual([["Name", "Pages"], ["One", "12"], ["Two", "24"]]);
  await page.keyboard.press("Enter");
  await expect(typing(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await paste(page, "a\tb\nc\td", "#note-editor");
  await page.keyboard.press("Escape");
  expect(await words(page)).toEqual([["Name", "a", "b"], ["One", "c", "d"], ["Two", "24", ""]]);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await paste(page, "| Day | Plan |\n| --- | --- |\n| Mon | Pack |");
  [t] = await items(page);
  expect(t.header).toBe(true);
  await undo(page);
  await paste(page, "just\nsome words");
  expect((await items(page))[0].type).toBe("text");
});

test("a table is copied, found cell by cell and listed in Layers", async ({ page }) => {
  await open(page, [table({ sketch: 7 })]);
  await select(page);
  await page.keyboard.press("Control+d");
  const all = await items(page);
  expect(all).toHaveLength(2);
  expect(all[1].cells).toEqual(all[0].cells);
  await page.evaluate(() => (window as any).whitey.editor.deleteSelection());
  await page.keyboard.press("Control+f");
  await page.keyboard.type("fly");
  await expect(page.locator("#find-bar .find-count")).toHaveText(/1 of 1|1 match/);
  await page.keyboard.press("Escape");
  await select(page);
  await page.locator("#toolbar").getByRole("button", { name: /^Layers/ }).click();
  await expect(page.locator("#layers")).toContainText("Day");
});

test("exports have the words: real text in SVG, searchable in PDF", async ({ page }) => {
  await open(page, [table({ rot: 0.2, link: "https://example.com/" })]);
  const save = async (kind: string) => {
    await page.keyboard.press("Control+Shift+E");
    const dialog = page.locator("dialog[open]");
    await dialog.getByRole("radio", { name: kind }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: `Export ${kind}` }).click()]);
    return readFile((await download.path())!);
  };
  const svg = String(await save("SVG"));
  for (const word of ["Day", "Pack", "300"]) expect(svg).toContain(`>${word}<`);
  expect(svg).not.toContain("NaN");
  const pdf = await getDocument({ data: new Uint8Array(await save("PDF")), verbosity: 0 }).promise;
  const { items: found } = await (await pdf.getPage(1)).getTextContent();
  const text = found.map((t) => ("str" in t ? t.str : "")).join(" ");
  for (const word of ["Day", "Pack", "300"]) expect(text).toContain(word);
});

test("on a phone, a table comes from Add and the keyboard never covers the words", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await open(page, [], true);
  await page.getByRole("button", { name: /^Add/ }).first().tap();
  await page.getByRole("button", { name: "Table", exact: true }).tap();
  await expect(typing(page)).toBeFocused();
  await page.keyboard.type("Rice");
  const [t] = await items(page);
  expect(t.w).toBeLessThanOrEqual(390 * 0.81);
  await page.touchscreen.tap(t.x + t.w / 2, t.y + t.rows[0] / 2);
  await expect(typing(page)).toBeFocused();
  await expect(typing(page)).toHaveValue("");
  await page.keyboard.type("2 cups");
  await bar(page, "Add row").tap();
  await page.setViewportSize({ width: 390, height: 420 });
  await expect(typing(page)).toBeInViewport();
  await page.keyboard.press("Escape");
  expect((await words(page)).slice(0, 2)).toEqual([["Rice", "2 cups", ""], ["", "", ""]]);
  expect(await words(page)).toHaveLength(4);
  await context.close();
});

test("on a phone on its side, the cell stays in view above the keyboard", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await open(page, [table({ x: 100, y: 120 })], true);
  await select(page);
  await page.touchscreen.tap(280, 175);
  await page.touchscreen.tap(280, 175);
  await expect(typing(page)).toHaveValue("Pack");
  await expect(bar(page, "Add row")).toBeVisible();
  await page.setViewportSize({ width: 780, height: 123 });
  await expect(bar(page, "Add row")).toBeHidden();
  const box = (await typing(page).boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(123);
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, { x: box.x + box.width / 2, y: box.y + box.height / 2 })).toBe("note-editor");
  await page.setViewportSize({ width: 780, height: 360 });
  await expect(bar(page, "Add row")).toBeVisible();
  await context.close();
});

const sums = (more: object = {}) => table({
  h: 36.8 * 4, rows: [36.8, 36.8, 36.8, 36.8],
  cells: [["Chapter", "Words", "Pages"], ["One", "1,200", "4"], ["Two", "950", "3"], ["Total", "", "=C2/0"]].map((r) => r.map((text) => ({ text }))), ...more,
});
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

test("a formula shows its result, keeps up with the cells and comes back when typing", async ({ page }) => {
  await open(page, [sums()]);
  await page.evaluate(() => (window as any).whitey.editor.setTool("lasso"));
  const at = (x: number, y: number) => page.evaluate(([x, y]) => [...(document.querySelector("#overlay, canvas:last-of-type") as HTMLCanvasElement).getContext("2d")!.getImageData(x * devicePixelRatio, y * devicePixelRatio, 1, 1).data], [x, y]);
  await page.mouse.dblclick(380, 388);
  const before = await at(203, 252);
  await page.keyboard.type("=SUM(B2:B3)");
  // Column letters above the table.
  await expect.poll(() => at(203, 252)).not.toEqual(before);
  await shot(page, "typing");
  await page.keyboard.press("Tab");
  await expect(typing(page)).toHaveValue("=C2/0");
  await page.keyboard.press("Escape");
  await shot(page, "result");
  const copied = () => page.evaluate(() => {
    const data = new DataTransfer();
    document.body.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
    return data.getData("text/plain");
  });
  await select(page);
  expect(await copied()).toContain("Total\t2,150\tCan't divide by 0");
  // Add row under the last chapter: its words count.
  await page.mouse.click(380, 352);
  await bar(page, "Add row").click();
  await page.mouse.dblclick(380, 388);
  await page.keyboard.type("50");
  await page.keyboard.press("Escape");
  expect((await words(page))[4][1]).toBe("=SUM(B2:B4)");
  await select(page);
  expect(await copied()).toContain("Total\t2,200");
  await page.keyboard.press("Control+f");
  await page.keyboard.type("2,200");
  await expect(page.locator("#find-bar .find-count")).toHaveText(/1 of 1|1 match/);
});

test("exports have results instead of formulas", async ({ page }) => {
  await open(page, [sums({ cells: [["=1+1", "=1/0", ""], ["", "", ""], ["", "", ""], ["", "", ""]].map((r) => r.map((text) => ({ text }))) })]);
  for (const kind of ["SVG", "PDF"]) {
    await page.keyboard.press("Control+Shift+E");
    const dialog = page.locator("dialog[open]");
    await dialog.getByRole("radio", { name: kind }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: `Export ${kind}` }).click()]);
    const file = await readFile((await download.path())!);
    let text = String(file);
    if (kind === "PDF") {
      const pdf = await getDocument({ data: new Uint8Array(file), verbosity: 0 }).promise;
      text = (await (await pdf.getPage(1)).getTextContent()).items.map((t) => ("str" in t ? `>${t.str}<` : "")).join(" ");
    }
    expect(text).toMatch(/>2\s*</);
    expect(text).toContain("divide");
    expect(text).not.toContain("=1");
  }
});

test("on a phone, letters and numbers show which cell is which", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await open(page, [sums({ x: 14, y: 200 })], true);
  await select(page);
  await page.touchscreen.tap(190, 328);
  await page.touchscreen.tap(190, 328);
  await page.keyboard.type("=AVERAGE(B2:B3)");
  await page.setViewportSize({ width: 390, height: 480 });
  await expect(typing(page)).toBeInViewport();
  await shot(page, "phone");
  await page.keyboard.press("Escape");
  expect((await words(page))[3][1]).toBe("=AVERAGE(B2:B3)");
  await shot(page, "phone-result");
  await context.close();
});

test("Total and Average from the Table menu, on the desktop and on a phone", async ({ browser }) => {
  const cells = [["Chapter", "Words", "Pages"], ["One", "1,200", "4"], ["Two", "950", "3"], ["Three", "", ""]].map((r) => r.map((text) => ({ text })));
  for (const mobile of [false, true]) {
    const context = await browser.newContext(mobile ? { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await open(page, [sums({ x: 14, y: 230, cells })], mobile);
    await select(page);
    const tap = (x: number, y: number) => (mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
    // While a cell is typed in: its words are saved first.
    await tap(190, 358);
    await page.waitForTimeout(600);
    await page.keyboard.press("Enter");
    await page.keyboard.type("850");
    const math = async (group: string, name: string) => {
      await bar(page, "Table").click();
      await shot(page, `menu-${mobile ? "phone" : "desktop"}`);
      await page.getByRole("group", { name: group }).getByRole("button", { name, exact: true }).click();
      await expect(page.locator(".popover")).toHaveCount(0);
    };
    await math("Math for this column", "Total");
    await expect(typing(page)).toBeHidden();
    expect((await words(page)).slice(3)).toEqual([["Three", "850", ""], ["Total", "=SUM(B2:B4)", ""]]);
    await math("Math for this column", "Average");
    expect((await words(page))[5]).toEqual(["Average", "=AVERAGE(B2:B4)", ""]);
    await shot(page, `math-${mobile ? "phone" : "desktop"}`);
    // One undo step each.
    await page.evaluate(() => (window as any).whitey.editor.undo());
    expect(await words(page)).toHaveLength(5);
    await tap(60, 285);
    await math("Math for this column", "Total");
    await expect(page.getByText("This column has no numbers yet")).toBeVisible();
    expect(await words(page)).toHaveLength(5);
    await context.close();
  }
});

test("on a phone, the keyboard doesn't hide the table a formula is about", async ({ browser }) => {
  // Upright with a low table, and on its side: the size with the keyboard open and how many rows fit then.
  for (const [name, width, height, open_, x, y, least] of [["upright", 390, 780, 480, 14, 520, 5], ["lower", 390, 780, 480, 14, 600, 5], ["sideways", 780, 360, 190, 100, 160, 2], ["tall-keyboard", 780, 360, 123, 100, 160, 2]] as const) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const cells = [["Chapter", "Words", "Pages"], ["One", "1,200", "4"], ["Two", "950", "3"], ["Three", "850", "2"], ["Total", "", ""]].map((r) => r.map((text) => ({ text })));
    await open(page, [sums({ x, y, h: 184, rows: Array(5).fill(36.8), cells })], true);
    const view = () => page.evaluate(() => ({ ...(window as any).whitey.editor.view }));
    const before = await view();
    await page.evaluate(() => {
      const w = (window as any).whitey;
      w.editor.setTool("lasso");
      w.editor.select(["t"]);
      w.editor.setTableCell({ id: "t", row: 4, col: 1 });
      w.ui.editNote("t");
    });
    await page.setViewportSize({ width, height: open_ });
    await page.keyboard.type("Hi");
    expect(await view()).toEqual(before);
    await page.keyboard.press("Control+a");
    await page.keyboard.type("=SUM(B2:B4)");
    await page.waitForTimeout(150);
    await shot(page, `keyboard-${name}`);
    await expect(typing(page)).toBeInViewport({ ratio: 1 });
    const { rows, names } = await page.evaluate(() => {
      const w = (window as any).whitey, { view } = w.editor, t = w.renderer.draft, free = w.renderer.names;
      const { limit } = w.ui.typingRoom();
      let end = t.y;
      const rows = t.rows.filter((h: number) => {
        const a = (end - view.y) * view.zoom, b = ((end += h) - view.y) * view.zoom;
        return a >= free.top && b <= limit;
      }).length;
      return { rows, names: free.top };
    });
    expect([name, rows >= least, names < open_]).toEqual([name, true, true]);
    await page.keyboard.press("Escape");
    await expect.poll(view).toEqual(before);
    expect((await words(page))[4][1]).toBe("=SUM(B2:B4)");

    // The buttons at the top make way too. A tap where one was ends the typing without pressing it.
    if (name === "tall-keyboard") {
      await page.evaluate(() => (window as any).whitey.ui.editNote("t"));
      const menu = page.locator('.appbar [data-tour="menu"]');
      await expect(menu).toBeHidden();
      const box = (await menu.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await expect(typing(page)).toBeHidden();
      await expect(menu).toBeVisible();
      await expect(page.locator(".popover")).toHaveCount(0);
      expect((await words(page))[4][1]).toBe("=SUM(B2:B4)");
      await expect.poll(view).toEqual(before);
    }

    // A board she moves herself stays where she puts it.
    if (name === "upright") {
      await page.evaluate(() => (window as any).whitey.ui.editNote("t"));
      expect(await view()).not.toEqual(before);
      await page.evaluate(() => { const ed = (window as any).whitey.editor; ed.setView({ ...ed.view, y: ed.view.y - 40 }); });
      const mine = await view();
      await page.keyboard.type("+1");
      expect(await view()).toEqual(mine);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(600);
      expect(await view()).toEqual(mine);
    }
    await context.close();
  }
});
