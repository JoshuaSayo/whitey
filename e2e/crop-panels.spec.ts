import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { buildTemplate } from "../src/model/templates";

const rect = {
  id: "box",
  type: "shape",
  kind: "rect",
  x1: -200,
  y1: -160,
  x2: 80,
  y2: 110,
  color: "#392855",
  width: 4,
  fill: false,
};
const ink = {
  id: "ink",
  type: "stroke",
  points: [-160, -65, 0.5, 210, -65, 0.5],
  color: "#ed3257",
  pressure: false,
  width: 14,
};
const items = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as any[]);
const btn = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
async function start(p: Page, data: object[] = [], version = 9, phone = false) {
  await p.addInitScript(
    ({ data, version, phone }) => {
      if (sessionStorage.getItem("seed29")) return;
      sessionStorage.setItem("seed29", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
      localStorage.setItem(
        "whitey.workspace",
        JSON.stringify({ format: "whitey", version, items: data, view: { x: -640, y: -400, zoom: 1 }, meta: {} }),
      );
    },
    { data, version, phone },
  );
  await p.goto("/");
  await expect(p.locator(".save-state")).toHaveText(/Saved|New board/);
}
async function select(p: Page, ids: string[]) {
  await p.evaluate((ids) => {
    const e = (window as any).whitey.editor;
    e.setTool("lasso");
    e.select(ids);
  }, ids);
}
async function reader(p: Page) {
  await btn(p, "Menu").click();
  await p.locator(".main-menu").getByText("Comics & replay", { exact: true }).click();
  await p.locator(".menu-item").filter({ hasText: "Panels & reader" }).click();
  await expect(p.locator("dialog .reader")).toBeVisible();
}
async function draw(p: Page, x: number, y: number, xx: number, yy: number) {
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(xx, yy, { steps: 16 });
  await p.mouse.up();
}
async function picture(p: Page) {
  const png = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 400;
    c.height = 200;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(0, 0, 400, 200);
    ctx.fillStyle = "#009944";
    ctx.fillRect(80, 0, 240, 200);
    return c.toDataURL().split(",")[1];
  });
  const wait = p.waitForEvent("filechooser");
  await p.keyboard.press("u");
  await expect(p.locator("#stage")).toHaveAttribute("data-tool", "picture");
  await p.mouse.click(640, 390);
  await (await wait).setFiles({ name: "private.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(p.locator("#contextbar")).toContainText("Crop");
  return png;
}
async function save(p: Page, selector: string) {
  const wait = p.waitForEvent("download");
  await p.locator(selector).click();
  const file = await wait;
  return readFile(await file.path());
}
test("crop stays editable after reopening, and shared SVG contains only visible pixels", async ({ page }) => {
  await start(page);
  const original = await picture(page);
  const before = (await items(page))[0];
  await btn(page, "Crop").click();
  await btn(page, "Circle").click();
  await btn(page, "Apply crop").click();
  await expect.poll(async () => (await items(page))[0].crop?.kind).toBe("circle");
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items[0]?.crop?.kind))
    .toBe("circle");
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await select(page, [before.id]);
  await btn(page, "Menu").click();
  await page.locator(".menu-item").filter({ hasText: "Export" }).click();
  await page.locator('[data-value="svg"]').click();
  const svg = (await save(page, '[data-action="export"]')).toString("utf8");
  expect(svg).not.toContain(original);
  const encoded = svg.match(/href="(data:image\/png;base64,[^"]+)"/)?.[1];
  expect(encoded).toBeTruthy();
  const colors = await page.evaluate(async (url) => {
    const img = new Image();
    img.src = url!;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let red = 0,
      green = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 210 && data[i + 1] < 20) red++;
      if (data[i + 1] > 120) green++;
    }
    return [red, green, data[3]];
  }, encoded);
  expect(colors[0]).toBe(0);
  expect(colors[1]).toBeGreaterThan(2500);
  expect(colors[2]).toBe(0);
  await page.keyboard.press("Escape");
  await select(page, [before.id]);
  await btn(page, "Crop").click();
  await btn(page, "Restore original").click();
  expect((await items(page))[0]).toMatchObject({ w: before.w, h: before.h, src: before.src });
  await page.keyboard.press("Control+z");
  expect((await items(page))[0].crop.kind).toBe("circle");
});
test("crop ratios, zoom, freehand mask and cancel", async ({ page }) => {
  await start(page);
  await picture(page);
  const before = await items(page);
  await btn(page, "Crop").click();
  await page.getByLabel("Aspect ratio").selectOption("0.8");
  await page.getByLabel("Crop zoom").fill("250");
  await btn(page, "Cancel crop").click();
  expect(await items(page)).toEqual(before);
  await btn(page, "Crop").click();
  await btn(page, "Freehand").click();
  await expect(btn(page, "Apply crop")).toBeDisabled();
  const b = (await page.locator(".crop-editor canvas").boundingBox())!;
  const move = (x: number, y: number) => page.mouse.move(b.x + b.width * x, b.y + b.height * y, { steps: 8 });
  await move(0.2, 0.2);
  await page.mouse.down();
  await move(0.8, 0.2);
  await move(0.5, 0.8);
  await move(0.2, 0.2);
  await page.mouse.up();
  await btn(page, "Apply crop").click();
  const cropped = (await items(page))[0];
  expect(cropped.crop.kind).toBe("free");
  expect(cropped.crop.path.length).toBeGreaterThan(8);
});
test("clip, allow overflow, drag a panel and release it without losing artwork", async ({ page }) => {
  await start(page, [rect, ink]);
  await select(page, ["box", "ink"]);
  await btn(page, "Clip").click();
  await btn(page, "Clip artwork").click();
  expect((await items(page))[1].panelId).toBe("box");
  await select(page, ["ink"]);
  await btn(page, "Panel").click();
  await btn(page, "Allow overflow").click();
  expect((await items(page))[1].bleed).toBe(true);
  await select(page, ["box"]);
  await draw(page, 500, 390, 560, 440);
  const moved = await items(page);
  expect(moved[0].x1).toBeCloseTo(-140);
  expect(moved[1].points[0]).toBeCloseTo(-100);
  await btn(page, "Panel").click();
  await btn(page, "Release mask").click();
  const released = await items(page);
  expect(released[0].panel).toBeUndefined();
  expect(released[1].panelId).toBeUndefined();
  expect(released[1].points).toEqual(moved[1].points);
});
test("new ink stays in its smart panel and a diagonal split creates independent sides", async ({ page }) => {
  await start(page, [{ ...rect, panel: { radius: 0 } }], 10);
  await page.evaluate(() => {
    (window as any).whitey.editor.setTool("pen");
  });
  await draw(page, 500, 350, 880, 370);
  expect((await items(page))[1].panelId).toBe("box");
  await select(page, ["box"]);
  await btn(page, "Panel").click();
  await page.getByLabel("Split panel", { exact: true }).selectOption("diagonal");
  await page.getByLabel("Panel gap").fill("18");
  await btn(page, "Split panel").click();
  const result = await items(page);
  expect(result.filter((i) => i.panel).map((i) => i.panel.outline.length)).toEqual([3, 3]);
  expect(new Set(result.filter((i) => i.panelId).map((i) => i.panelId)).size).toBe(2);
  await page.keyboard.press("Control+z");
  expect((await items(page)).length).toBe(2);
});
test("reader scroll, one panel, whole episode and sequential numbered slices", async ({ page }) => {
  await start(page, buildTemplate("webtoon").items, 10);
  await reader(page);
  const saveBtn = ".reader .primary";
  const scroll = page.locator(".reader-paper");
  await btn(page, "▶ Scroll").click();
  await expect.poll(() => scroll.evaluate((a) => a.scrollTop)).toBeGreaterThan(2);
  await btn(page, "Ⅱ Pause").click();
  const full = await save(page, saveBtn);
  expect(full.readUInt32BE(16)).toBe(800);
  await page.getByLabel("Phone screen ratio").selectOption("20");
  expect(await scroll.evaluate((s) => s.clientHeight / s.clientWidth)).toBeCloseTo(20 / 9, 1);
  await page.getByLabel("Slice height", { exact: true }).selectOption("custom");
  await page.getByLabel("Custom slice height").fill("0");
  await expect(page.locator(saveBtn)).toBeDisabled();
  await page.getByLabel("Custom slice height").fill("930");
  await expect(page.locator(".reader [role=status]")).toContainText("numbered PNGs");
  await page.getByLabel("Slice height", { exact: true }).selectOption("1280");
  const zip = await save(page, saveBtn);
  let i = 0,
    count = 0,
    height = 0;
  while (zip.readUInt32LE(i) === 0x04034b50) {
    const n = zip.readUInt16LE(i + 26),
      bytes = zip.readUInt32LE(i + 18);
    expect(zip.toString("utf8", i + 30, i + 30 + n)).toBe("Whitey-" + String(++count).padStart(3, "0") + ".png");
    i += 30 + n;
    expect(zip.readUInt32BE(i + 16)).toBe(800);
    height += zip.readUInt32BE(i + 20);
    i += bytes;
  }
  expect(count).toBeGreaterThan(1);
  expect(height).toBe(full.readUInt32BE(20));
  await page.getByLabel("Export artwork").selectOption({ index: 1 });
  const single = await save(page, saveBtn);
  expect(single.readUInt32BE(20)).toBeLessThan(500);
  await page.locator(".reader canvas").click();
  await expect(page.locator(".reader")).toBeHidden();
});
test("reader and panel editor work on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await start(page, [], 9, true);
  await reader(page);
  await btn(page, "Create panel").click();
  await btn(page, "Create panel").click();
  expect((await items(page))[0].panel).toBeDefined();
  await reader(page);
  expect(await page.locator("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(true);
  await page.getByLabel("Phone width").fill("220");
  await expect(page.locator(".reader canvas")).toBeVisible();
  expect(await page.locator("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(true);
});

test("draw an angled divider, recut its lower panel and undo the second cut", async ({ page }) => {
  await start(page, [{ ...rect, panel: { radius: 0 } }], 10);
  await select(page, ["box"]);
  await btn(page, "Panel").click();
  const area = (await page.locator(".panel-editor canvas").boundingBox())!;
  await draw(page, area.x + 3, area.y + area.height * 0.25, area.x + area.width - 3, area.y + area.height * 0.67);
  await expect(page.getByLabel("Split panel", { exact: true })).toHaveValue("custom");
  await btn(page, "Split panel").click();
  const parts = await items(page);
  expect(parts.map((p) => p.panel.outline.length)).toEqual([4, 4]);
  await select(page, [parts[1].id]);
  await btn(page, "Panel").click();
  await page.getByLabel("Split panel", { exact: true }).selectOption("vertical");
  await btn(page, "Split panel").click();
  expect(await items(page)).toHaveLength(3);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toHaveLength(2);
});
test("spacing moves the next row and following artwork as a unit", async ({ page }) => {
  const first = { ...rect, panel: { radius: 0 } };
  const second = { ...first, id: "two", y1: 210, y2: 470 };
  await start(
    page,
    [
      first,
      second,
      { ...second, id: "three", y1: 560, y2: 680 },
      { ...ink, panelId: "three", points: [0, 575, 1, 25, 620, 1] },
    ],
    10,
  );
  await select(page, ["two"]);
  await btn(page, "Panel").click();
  await page.getByLabel("Space above row").fill("300");
  await btn(page, "Apply changes").click();
  const board = await items(page);
  expect(board.slice(0, 3).map((i) => i.y1)).toEqual([-160, 410, 760]);
  expect(board[3].points).toEqual([0, 775, 1, 25, 820, 1]);
  await page.keyboard.press("Control+z");
  expect((await items(page))[3].points[1]).toBe(575);
});
