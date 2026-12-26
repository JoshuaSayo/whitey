import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";
import { DOC_VERSION } from "../src/model/types";

declare const window: Window & { whitey: { editor: Editor } };

const RED = "#e0524d", BLUE = "#2e7bd6", WHITE = "#ffffff";
type P = [number, number];
const box = (id: string, x: number, y: number, w: number, h: number, paint: string, more: object = {}) => ({
  id, type: "shape", kind: "rect", x1: x, y1: y, x2: x + w, y2: y + h, color: paint, paint, width: 0, fill: false, ...more,
});
const stroke = (id: string, pts: P[], more: object = {}) => ({
  id, type: "stroke", color: "#26262e", width: 6, pressure: false, points: pts.flatMap(([x, y]) => [x, y, 0.5]), ...more,
});
/** Red on the left, blue on the right, meeting at x = 600. */
const halves = [box("red", 400, 250, 200, 300, RED), box("blue", 600, 250, 200, 300, BLUE)];

async function open(page: Page, items: object[] = [], { mobile = false, zoom = 1 } = {}) {
  await page.addInitScript(({ items, mobile, zoom, version }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version, items, look: { pattern: "plain", paper: "white" }, view: { x: 0, y: 0, zoom } }));
  }, { items, mobile, zoom, version: DOC_VERSION });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.evaluate(() => {
    window.whitey.editor.setTool("smudge");
    window.whitey.editor.setWidthIndex(2);
  });
}
const items = (page: Page) => page.evaluate(() => window.whitey.editor.items as any[]);
const smudges = async (page: Page) => (await items(page)).filter((i) => i.smudge);
const settled = (page: Page) => expect.poll(() => page.evaluate(() => window.whitey.editor.inTransient)).toBe(false);
async function drag(page: Page, pts: P[]) {
  await page.mouse.move(...pts[0]);
  await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(...p, { steps: 8 });
  await page.mouse.up();
}
/** What she sees at some points, both canvases together, as [r, g, b]. */
const pixels = (page: Page, pts: P[]) => page.evaluate(async (pts) => {
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const [board, top] = document.querySelectorAll<HTMLCanvasElement>("#stage canvas"), k = devicePixelRatio;
  const c = document.createElement("canvas").getContext("2d")!;
  return pts.map(([x, y]) => {
    for (const from of [board, top]) c.drawImage(from, x * k, y * k, 1, 1, 0, 0, 1, 1);
    return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  });
}, pts);
const hex = ([r, g, b]: number[]) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
const seen = async (page: Page, x: number, y: number) => hex((await pixels(page, [[x, y]]))[0]);

test("color a drawing with the bucket, blend the two colors, undo, redo and reload", async ({ page }) => {
  await open(page);
  await page.keyboard.press("r");
  await drag(page, [[400, 250], [800, 550]]);
  await page.keyboard.press("p");
  await drag(page, [[600, 246], [600, 554]]);
  await page.keyboard.press("g");
  for (const [x, c] of [[500, RED], [700, BLUE]] as const) {
    await page.evaluate((c) => window.whitey.editor.setColor(c), c);
    await page.mouse.click(x, 400);
  }
  expect([await seen(page, 500, 400), await seen(page, 700, 400)]).toEqual([RED, BLUE]);
  const before = await items(page);

  await page.keyboard.press("j");
  await page.mouse.move(540, 400);
  await page.mouse.down();
  await page.mouse.move(650, 400, { steps: 10 });
  // It shows while she is still dragging.
  const live = (await pixels(page, [[615, 400]]))[0];
  expect(live[0]).toBeGreaterThan(90);
  await page.mouse.up();
  await settled(page);
  await page.mouse.move(100, 700);
  expect(await smudges(page)).toHaveLength(1);
  const [mixed, left, right] = await pixels(page, [[615, 400], [450, 400], [760, 400]]);
  for (const i of [0, 1, 2]) expect(Math.abs(mixed[i] - live[i])).toBeLessThan(12);
  expect([hex(left), hex(right)]).toEqual([RED, BLUE]);

  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual(before);
  await page.keyboard.press("Control+Shift+z");
  expect(await smudges(page)).toHaveLength(1);
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.reload();
  await expect.poll(async () => Math.abs((await pixels(page, [[615, 400]]))[0][0] - mixed[0])).toBeLessThan(6);
});

test("quick drags one after the other all count and become one picture", async ({ page }) => {
  await open(page, halves);
  for (const y of [300, 340, 380, 420, 460]) await drag(page, [[560, y], [640, y]]);
  await settled(page);
  await expect.poll(async () => (await smudges(page)).length).toBe(1);
  for (const [r] of await pixels(page, [[620, 300], [620, 380], [620, 460]])) expect(r).toBeGreaterThan(80);
  expect((await items(page)).find((i) => i.id === "red").cut).toHaveLength(1);
  // Five steps to undo.
  for (let i = 0; i < 5; i++) await page.keyboard.press("Control+z");
  expect((await items(page)).map((i) => i.id)).toEqual(["red", "blue"]);
  expect((await items(page))[0]).not.toHaveProperty("cut");
});

test("no gap shows around the smudge at other zoom levels", async ({ page }) => {
  await open(page, [box("one", 300, 200, 500, 400, RED), stroke("dot", [[500, 400], [520, 400]], { width: 20, color: "#a03030" })]);
  await drag(page, [[480, 400], [600, 420]]);
  await settled(page);
  expect(await smudges(page)).toHaveLength(1);
  for (const zoom of [0.25, 0.37, 0.8, 1.37, 2.9]) {
    await page.evaluate((zoom) => window.whitey.editor.setView({ x: 550 - 300 / zoom, y: 410 - 350 / zoom, zoom }), zoom);
    await page.waitForTimeout(60);
    // Nothing on the red is lighter than the red, so paper would show at once.
    const lightest = await page.evaluate(({ zoom }) => {
      const c = document.querySelector<HTMLCanvasElement>("#stage canvas")!, v = window.whitey.editor.view;
      const at = (x: number, y: number) => [(x - v.x) * zoom, (y - v.y) * zoom];
      const [x0, y0] = at(440, 350), [x1, y1] = at(660, 470);
      const d = c.getContext("2d")!.getImageData(Math.max(0, x0), Math.max(0, y0), x1 - x0, y1 - y0).data;
      let most = 0;
      for (let i = 0; i < d.length; i += 4) most = Math.max(most, d[i + 1]);
      return most;
    }, { zoom });
    expect(lightest, `at ${zoom}`).toBeLessThanOrEqual(0x52 + 6);
  }
});

test("locked lines stay sharp on top, notes and empty paper stay as they are", async ({ page }) => {
  const note = { id: "note", type: "note", x: 850, y: 300, w: 150, h: 150, text: "Hi", color: "#ffe58a", fontSize: 20 };
  await open(page, [...halves, stroke("ink", [[600, 250], [600, 550]], { locked: true }), note]);
  await drag(page, [[550, 400], [660, 400]]);
  await settled(page);
  expect(await seen(page, 600, 400)).toBe("#26262e");
  expect((await items(page)).map((i) => (i.smudge ? "smudge" : i.id))).toEqual(["red", "blue", "smudge", "ink", "note"]);
  const now = await items(page);
  await drag(page, [[900, 330], [960, 420]]);
  await drag(page, [[200, 600], [300, 650]]);
  await settled(page);
  expect(await items(page)).toEqual(now);
});

test("the eraser rubs a smudge out in one step, and Whole strokes removes it", async ({ page }) => {
  await open(page, [stroke("s", [[400, 400], [600, 400]], { width: 40, color: BLUE })]);
  await drag(page, [[580, 400], [660, 400]]);
  await settled(page);
  const before = await items(page);
  expect(hex((await pixels(page, [[600, 400]]))[0])).not.toBe(WHITE);
  await page.keyboard.press("e");
  await drag(page, [[610, 360], [610, 440]]);
  await settled(page);
  await page.mouse.move(100, 700);
  expect(await seen(page, 610, 400)).toBe(WHITE);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual(before);

  await page.evaluate(() => { window.whitey.editor.eraserMode = "whole"; });
  // Beside the color, but inside the smudge's box.
  await drag(page, [[640, 340], [642, 340]]);
  expect(await smudges(page)).toHaveLength(1);
  await drag(page, [[610, 380], [610, 400]]);
  await settled(page);
  expect(await smudges(page)).toHaveLength(0);
});

test("the bucket explains itself on a smudge, and fills the hole after it is rubbed out", async ({ page }) => {
  await open(page, [box("one", 400, 250, 300, 300, WHITE, { paint: undefined, color: "#26262e", width: 6 }), box("fill", 403, 253, 294, 294, RED), stroke("mark", [[520, 400], [560, 400]], { width: 30, color: BLUE })]);
  await drag(page, [[540, 370], [540, 460]]);
  await settled(page);
  await page.keyboard.press("g");
  await page.evaluate(() => window.whitey.editor.setColor("#2f9e63"));
  const before = await items(page);
  await page.mouse.click(540, 420);
  await expect(page.locator("#toast")).toContainText("This part is smudged");
  expect(await items(page)).toEqual(before);
  await page.keyboard.press("e");
  await drag(page, [[540, 420], [540, 421]]);
  await settled(page);
  await page.mouse.move(100, 700);
  expect(await seen(page, 540, 420)).toBe(WHITE);
  await page.keyboard.press("g");
  await page.evaluate(() => window.whitey.editor.setColor("#2f9e63"));
  await page.mouse.click(540, 420);
  expect(await seen(page, 540, 420)).toBe("#2f9e63");
});

test("a smudged drawing moves in one piece", async ({ page }) => {
  await open(page, halves);
  await drag(page, [[550, 400], [660, 400]]);
  await settled(page);
  await page.mouse.move(100, 700);
  const pts: P[] = [[560, 400], [600, 400], [630, 400], [630, 380], [690, 400]];
  const before = await pixels(page, pts);
  await page.evaluate(() => { const ed = window.whitey.editor; ed.setTool("lasso"); ed.selectAll(); });
  await drag(page, [[450, 300], [450, 400]]);
  await page.evaluate(() => window.whitey.editor.clearSelection());
  await page.mouse.move(100, 700);
  const after = await pixels(page, pts.map(([x, y]) => [x, y + 100]));
  after.forEach((c, i) => c.forEach((v, j) => expect(Math.abs(v - before[i][j])).toBeLessThan(8)));
  // And can be smudged further there.
  await page.evaluate(() => window.whitey.editor.setTool("smudge"));
  await drag(page, [[560, 520], [650, 520]]);
  await settled(page);
  expect(await smudges(page)).toHaveLength(1);
});

test("in a comic panel, the smudge stays inside it", async ({ page }) => {
  const panel = { ...box("panel", 400, 250, 200, 300, WHITE, { paint: undefined, fill: true, color: "#26262e", width: 4 }), panel: { radius: 0 } };
  await open(page, [panel, box("in", 380, 300, 210, 100, RED, { panelId: "panel" }), box("out", 620, 300, 100, 100, BLUE)]);
  await drag(page, [[560, 350], [680, 350]]);
  await settled(page);
  const [smudge] = await smudges(page);
  expect(smudge.panelId).toBe("panel");
  expect(await seen(page, 610, 350)).toBe(WHITE);
  expect((await items(page)).find((i) => i.id === "out")).not.toHaveProperty("cut");
});

test("a smudge survives switching boards right away", async ({ page }) => {
  await open(page, halves);
  await drag(page, [[550, 400], [660, 400]]);
  await page.evaluate(() => (window as any).whitey.newTab?.() ?? document.querySelector<HTMLElement>("[aria-label='New board']")?.click());
  await page.keyboard.press("Escape");
  await settled(page);
  expect(await smudges(page)).toHaveLength(1);
});

test("leaving the app while a smudge is being stored still saves it", async ({ page }) => {
  await open(page, halves);
  await page.evaluate(() => {
    // As in a hidden Android web view: no frames, and the usual encoding takes seconds.
    const later = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...args) { setTimeout(() => later.apply(this, args), 4000); };
    window.addEventListener("pointerup", () => setTimeout(() => {
      Object.defineProperty(document, "visibilityState", { get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    }, 50));
  });
  await drag(page, [[550, 400], [660, 400]]);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("whitey.workspace")!.includes('"smudge"')), { timeout: 900, intervals: [50] }).toBe(true);
});

test("export as SVG keeps the smudge and the cut", async ({ page }) => {
  await open(page, halves);
  await drag(page, [[550, 400], [660, 400]]);
  await settled(page);
  await page.keyboard.press("Control+Shift+e");
  await page.locator(".export-dlg, .dialog").getByText("SVG", { exact: true }).first().click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.locator(".export-dlg button, .dialog button").filter({ hasText: /^(Save|Export)/ }).first().click()]);
  const svg = await (await import("node:fs/promises")).readFile(await file.path(), "utf8");
  expect(svg.match(/<image/g)).toHaveLength(3);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("one finger smudges, and a second finger calls it off", async ({ page }) => {
    await open(page, [box("red", 60, 250, 130, 200, RED), box("blue", 190, 250, 130, 200, BLUE)], { mobile: true });
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, pts: P[]) => cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    await touch("touchStart", [[150, 350]]);
    for (let x = 160; x <= 230; x += 10) await touch("touchMove", [[x, 350]]);
    await touch("touchStart", [[230, 350], [300, 600]]);
    await touch("touchEnd", []);
    await settled(page);
    expect(await smudges(page)).toHaveLength(0);
    await touch("touchStart", [[150, 350]]);
    for (let x = 160; x <= 230; x += 10) await touch("touchMove", [[x, 350]]);
    await touch("touchEnd", []);
    await settled(page);
    expect(await smudges(page)).toHaveLength(1);
    expect((await pixels(page, [[210, 350]]))[0][0]).toBeGreaterThan(80);
  });
});
