import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const shape = (id: string, kind: string, x1: number, y1: number, x2: number, y2: number, more = {}) => ({
  id, type: "shape", kind, x1, y1, x2, y2, color: "#26262e", width: 3, fill: false, ...more,
});
const plate = shape("plate", "rect", 200, 250, 400, 400, { paint: "#a5d8ff" });
const hole = shape("hole", "ellipse", 260, 285, 340, 365);
const board = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as any[]);
const bar = (p: Page, name: string) => p.locator("#contextbar").getByRole("button", { name, exact: true });

async function start(page: Page, items: object[]) {
  await page.addInitScript((items) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version: 31, items, view: { x: 0, y: 0, zoom: 1 } }));
  }, items);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}
const select = (p: Page, ids: string[]) => p.evaluate((ids) => {
  const e = (window as any).whitey.editor;
  e.setTool("lasso");
  e.select(ids);
}, ids);
async function drag(p: Page, x: number, y: number, xx: number, yy: number) {
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(xx, yy, { steps: 6 });
  await p.mouse.up();
}
const pixel = (p: Page, x: number, y: number) => p.evaluate(([x, y]) => (window as any).whitey.renderer.pixelAt(x, y) as string, [x, y]);

test("cut a hole, see through it, and undo", async ({ page }) => {
  await start(page, [plate, hole]);
  const paper = await pixel(page, 600, 500);
  await select(page, ["plate", "hole"]);
  await bar(page, "Combine").click();
  await page.getByRole("button", { name: "Cut out the top shape" }).click();
  expect(await board(page)).toMatchObject([{ id: "plate", kind: "free" }]);
  await expect.poll(() => pixel(page, 300, 325)).toBe(paper);
  await expect.poll(() => pixel(page, 220, 325)).toBe("#a5d8ff");
  // The new shape is still selected, and it is one shape now.
  await expect(bar(page, "Combine")).toBeHidden();
  await page.keyboard.press("Control+z");
  expect(await board(page)).toHaveLength(2);
});

test("join shapes that overlap, and hear why others can't be", async ({ page }) => {
  await start(page, [plate, shape("side", "rect", 380, 300, 500, 350), shape("far", "ellipse", 700, 300, 800, 400)]);
  await select(page, ["plate", "far"]);
  await bar(page, "Combine").click();
  await page.getByRole("button", { name: "Join into one shape" }).click();
  await expect(page.locator("#toast")).toContainText("Move the shapes together");
  expect(await board(page)).toHaveLength(3);
  await select(page, ["plate", "side"]);
  await bar(page, "Combine").click();
  await page.getByRole("button", { name: "Join into one shape" }).click();
  expect((await board(page)).map((i) => i.id)).toEqual(["side", "far"]);
});

test("corners slide in one undo step, and the shadow turns on and off", async ({ page }) => {
  await start(page, [plate, hole]);
  await select(page, ["plate"]);
  await bar(page, "Corners").click();
  const range = page.getByLabel("How round the corners are");
  await expect(range).toHaveValue("13");
  const box = (await range.boundingBox())!;
  await drag(page, box.x + box.width * 0.2, box.y + box.height / 2, box.x + box.width - 2, box.y + box.height / 2);
  expect((await board(page))[0].round).toBeGreaterThan(0.9);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  expect((await board(page))[0].round).toBeUndefined();

  const before = await pixel(page, 300, 408);
  await bar(page, "Corners").click();
  await page.getByRole("button", { name: "Shadow: off" }).click();
  expect((await board(page))[0].shadow).toBe(true);
  await expect.poll(() => pixel(page, 300, 408)).not.toBe(before);
  await bar(page, "Corners").click();
  await page.getByRole("button", { name: "Shadow: on" }).click();
  expect((await board(page))[0]).not.toHaveProperty("shadow");

  // An ellipse has no corners, but it can have a shadow.
  await select(page, ["hole"]);
  await bar(page, "Corners").click();
  await expect(page.getByRole("button", { name: "Shadow: off" })).toBeVisible();
  await expect(range).toBeHidden();
});

test("slide a label along its arrow, also when both ends are attached", async ({ page }) => {
  const at = async () => (await board(page)).find((i) => i.id === "arrow").connector.at;
  await start(page, [
    shape("a", "rect", 150, 300, 250, 400), shape("b", "rect", 850, 300, 950, 400),
    shape("arrow", "arrow", 250, 350, 850, 350, { connector: { route: "straight", heads: "end", from: "a", to: "b", label: "Then" } }),
  ]);
  await page.evaluate(() => (window as any).whitey.editor.setTool("lasso"));
  await drag(page, 550, 350, 370, 380);
  expect(await at()).toBeCloseTo(0.2, 2);
  // Where it was put, it stays when the shapes move.
  await select(page, ["b"]);
  await page.evaluate(() => (window as any).whitey.editor.rotateSelection(0.3));
  expect(await at()).toBeCloseTo(0.2, 2);
  await page.keyboard.press("Control+z");
  // Near the middle it goes back to its usual place.
  await drag(page, 370, 350, 553, 350);
  expect(await at()).toBeUndefined();
  await page.keyboard.press("Control+z");
  expect(await at()).toBeCloseTo(0.2, 2);
  // A tap moves nothing, and the menu has the same as a slider.
  await page.mouse.click(370, 350);
  expect(await at()).toBeCloseTo(0.2, 2);
  await bar(page, "Connector").click();
  await page.getByLabel("Label position along the line").fill("70");
  await page.getByRole("button", { name: "Apply" }).click();
  expect(await at()).toBe(0.7);
});

test("an SVG shows holes, corners and shadows like the board", async ({ page }) => {
  await start(page, [
    shape("ring", "free", 200, 200, 400, 350, { paint: "#a5d8ff", shadow: true, outline: { points: [0, 0, 1, 0, 1, 1, 0, 1], holes: [[0.3, 0.3, 0.3, 0.7, 0.7, 0.7, 0.7, 0.3]] } }),
    shape("pill", "rect", 480, 220, 680, 320, { round: 1, shadow: true, rot: 0.4 }),
    shape("drawn", "ellipse", 750, 200, 900, 330, { sketch: 77, shadow: true, paint: "#ffec99" }),
  ]);
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.locator("dialog[open]");
  await dialog.getByRole("radio", { name: "SVG" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Export SVG" }).click()]);
  const svg = await readFile((await download.path())!, "utf8");
  const off = await page.evaluate(async (svg) => {
    const { renderer, editor } = (window as any).whitey;
    const [x, y, w, h] = /viewBox="([^"]+)"/.exec(svg)![1].split(" ").map(Number);
    const img = new Image();
    img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    await img.decode();
    const draw = (paint: (c: CanvasRenderingContext2D) => void) => {
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const c = canvas.getContext("2d")!;
      c.fillStyle = editor.paper; c.fillRect(0, 0, w, h);
      paint(c);
      return c.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const a = draw((c) => c.drawImage(img, 0, 0, w, h));
    const b = draw((c) => { c.translate(-x, -y); renderer.drawItemsAt(c, editor.items, 1); });
    let bad = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 40) bad++;
    return bad / (a.length / 4);
  }, svg);
  expect(off).toBeLessThan(0.004);
});

test("a shape's buttons keep to one row, wherever they were before", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await start(page, [shape("left", "rect", 200, 300, 400, 450), shape("right", "rect", 1100, 300, 1300, 450)]);
  const rows = () => page.locator("#contextbar > *").evaluateAll((all) =>
    new Set(all.filter((x) => x.checkVisibility()).map((x) => { const b = x.getBoundingClientRect(); return Math.round((b.top + b.bottom) / 20); })).size);
  for (const id of ["left", "right", "left"]) {
    await select(page, [id]);
    await expect.poll(rows).toBe(1);
  }
});

test("on a phone, Combine and Corners fit and work", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  await start(page, [shape("a", "rect", 60, 250, 200, 380), shape("b", "ellipse", 150, 320, 280, 440)]);
  await select(page, ["a", "b"]);
  await bar(page, "Corners").tap();
  await expect(page.getByLabel("How round the corners are")).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Shadow: off" }).tap();
  await bar(page, "Combine").tap();
  await page.getByRole("button", { name: "Join into one shape" }).tap();
  expect(await board(page)).toMatchObject([{ id: "b", shadow: true }]);
  await page.close();
});
