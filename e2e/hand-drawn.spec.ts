import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const shape = (id: string, x: number, more: object = {}) => ({
  id, type: "shape", kind: "rect", x1: x, y1: 260, x2: x + 200, y2: 370, color: "#2e7bd6", width: 3.5, fill: true, label: "Night market", ...more,
});
async function open(page: Page, items: object[] = [], mobile = false) {
  await page.addInitScript(({ items, mobile }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version: 23, items, view: { x: 0, y: 0, zoom: 1 } }));
  }, { items, mobile });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
}
const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const select = (page: Page, ids: string[]) => page.evaluate((ids) => {
  const ed = (window as any).whitey.editor;
  ed.setTool("lasso");
  ed.select(ids);
}, ids);
const button = (page: Page) => page.locator("#contextbar").getByRole("button", { name: "Hand-drawn", exact: true });
async function drag(page: Page, x: number, y: number, dx: number, dy: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

test("new shapes are hand-drawn, each with its own wobble, and the choice is remembered", async ({ page }) => {
  await open(page);
  await page.keyboard.press("r");
  await drag(page, 200, 250, 180, 100);
  await page.locator('[data-tour="shapes"], [aria-label="Rectangle"]').first().click();
  await page.getByRole("button", { name: "Hand-drawn: off" }).click();
  await drag(page, 420, 250, 180, 100);
  await drag(page, 640, 250, 180, 100);
  const made = await items(page);
  expect(made).toHaveLength(3);
  expect(made[0].sketch).toBeUndefined();
  expect(made[1].sketch).toBeGreaterThan(0);
  expect(made[2].sketch).not.toBe(made[1].sketch);
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.waitForTimeout(900);
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  expect((await items(page)).map((i) => i.sketch)).toEqual(made.map((i) => i.sketch));
  expect(await page.evaluate(() => (window as any).whitey.editor.sketchy)).toBe(true);
});

test("a selected shape goes hand-drawn, is drawn again and goes back, with Undo", async ({ page }) => {
  await open(page, [shape("a", 200), shape("b", 500)]);
  await select(page, ["a", "b"]);
  await button(page).click();
  const first = (await items(page)).map((i) => i.sketch);
  expect(first[0]).toBeGreaterThan(0);
  expect(first[0]).not.toBe(first[1]);
  await button(page).click();
  await page.getByRole("button", { name: "Draw it again" }).click();
  const second = (await items(page)).map((i) => i.sketch);
  expect(second[0]).not.toBe(first[0]);
  await page.keyboard.press("Control+z");
  expect((await items(page)).map((i) => i.sketch)).toEqual(first);
  await button(page).click();
  await page.getByRole("button", { name: "Clean lines" }).click();
  expect((await items(page)).map((i) => i.sketch)).toEqual([undefined, undefined]);
});

test("a frame has no hand-drawn choice", async ({ page }) => {
  await open(page, [shape("f", 200, { frame: "Act I", label: undefined, fill: false })]);
  await select(page, ["f"]);
  await expect(page.locator("#contextbar")).toBeVisible();
  await expect(button(page)).toHaveCount(0);
});

test("SVG has the same lines and the handwritten font", async ({ page }) => {
  await open(page, [shape("a", 200, { sketch: 77 }), shape("c", 500, { kind: "arrow", fill: false, label: undefined, sketch: 78 })]);
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.locator("dialog[open]");
  await dialog.getByRole("radio", { name: "SVG" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Export SVG" }).click()]);
  const svg = await readFile((await download.path())!, "utf8");
  expect(svg).toContain("Whitey Caveat");
  expect(svg).toContain("@font-face");
  expect(svg.match(/stroke-opacity/g)).toHaveLength(1);
  expect(svg).not.toMatch(/NaN|<rect[^>]*fill="#2e7bd6"/);
});

test("phones have the choice in Add and on a selected shape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, [shape("a", 90)], true);
  await page.getByRole("button", { name: /^Add/ }).first().click();
  await page.getByRole("button", { name: "Hand-drawn: off" }).click();
  expect(await page.evaluate(() => (window as any).whitey.editor.sketchy)).toBe(true);
  await select(page, ["a"]);
  await button(page).evaluate((b: HTMLElement) => b.click());
  expect((await items(page))[0].sketch).toBeGreaterThan(0);
});

test("shapes and connectors I draw myself are hand-drawn while the switch is on", async ({ page }) => {
  await open(page, [shape("a", 100, { sketch: 5 }), shape("b", 700, { sketch: 6 })]);
  await page.evaluate(() => { (window as any).whitey.editor.sketchy = true; });
  const last = async () => (await items(page)).at(-1);

  // Connector tool: the same wobble while dragging and after letting go.
  await page.keyboard.press("c");
  await page.mouse.move(290, 315);
  await page.mouse.down();
  await page.mouse.move(720, 315, { steps: 10 });
  const live = await page.evaluate(() => (window as any).whitey.editor.live.shape);
  await page.mouse.up();
  expect(await last()).toMatchObject({ kind: "arrow", connector: { from: "a", to: "b" } });
  expect((await last()).sketch).toBe(live.sketch);

  // Pen: a rough box, held still at the end.
  const box = async () => {
    await page.keyboard.press("p");
    const corners = [[300, 480], [540, 484], [538, 640], [302, 637], [300, 482]];
    await page.mouse.move(300, 480);
    await page.mouse.down();
    for (const [x, y] of corners.slice(1)) await page.mouse.move(x, y, { steps: 12 });
  };
  await box();
  await page.waitForTimeout(850);
  await page.mouse.up();
  expect(await last()).toMatchObject({ type: "shape", kind: "rect" });
  expect((await last()).sketch).toBeGreaterThan(0);
  await page.keyboard.press("Control+z");

  // The same ink without holding, then Turn into shape.
  await box();
  await page.mouse.up();
  const ink = await last();
  expect(ink.type).toBe("stroke");
  await select(page, [ink.id]);
  await page.getByRole("button", { name: "Turn into shape" }).click();
  await page.locator("#dialog").getByRole("button", { name: "Apply" }).click();
  expect((await last()).sketch).toBeGreaterThan(0);
  await page.keyboard.press("Control+z");

  // Switched off, a held box is neat again.
  await page.evaluate(() => { (window as any).whitey.editor.sketchy = false; });
  await box();
  await page.waitForTimeout(850);
  await page.mouse.up();
  expect((await last()).type).toBe("shape");
  expect((await last()).sketch).toBeUndefined();
});

test("a kept picture never cuts an outline off at its edge", async ({ page }) => {
  // Barely see-through shapes draw their outline directly, so they show how far the ink should go.
  const round = (opacity?: number) => [11, 22, 33, 44].map((sketch, i) =>
    shape("o" + i, 150 + i * 240, { kind: i % 2 ? "diamond" : "ellipse", label: "", fill: false, width: 6, sketch, ...(opacity ? { opacity } : {}) }));
  await open(page, round());
  const ink = async (items: object[]) => {
    await page.evaluate((items) => { const ed = (window as any).whitey.editor; ed.commit(items, "Test"); }, items);
    for (const x of [30, 0]) {
      await page.evaluate((x) => (window as any).whitey.editor.setView({ x, y: 0, zoom: 1 }), x);
      await page.waitForTimeout(80);
    }
    return page.evaluate(() => {
      const c = document.querySelector("canvas") as HTMLCanvasElement;
      const k = c.width / c.clientWidth;
      return [0, 1, 2, 3].map((n) => {
        const w = Math.round(236 * k), h = Math.round(160 * k);
        const d = c.getContext("2d")!.getImageData((132 + n * 240) * k, 235 * k, w, h).data;
        const box = [w, h, 0, 0];
        for (let i = 0; i < d.length; i += 4) if (d[i + 2] - d[i] > 90) {
          const x = (i / 4) % w, y = Math.floor(i / 4 / w);
          box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
        }
        return box;
      });
    });
  };
  const direct = await ink(round(0.999));
  const kept = await ink(round());
  for (const [n, box] of direct.entries()) {
    expect(box[2] - box[0]).toBeGreaterThan(190);
    for (let i = 0; i < 4; i++) expect(Math.abs(kept[n][i] - box[i])).toBeLessThanOrEqual(1);
  }
});

test("shapes are kept as pictures while she moves around, follows a new color, and stays put", async ({ page }) => {
  const at = (id: string, x: number, sketch: number) => shape(id, x, { label: "", sketch });
  await open(page, [at("a", 200, 11), at("b", 500, 22)]);
  const area = { x: 190, y: 250, width: 520, height: 130 };
  const count = () => page.evaluate(() => {
    const w = window as any;
    w.pictures = 0;
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    if (!w.counted) {
      w.counted = true;
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: any[]) {
        if (this.canvas === (document.querySelector("canvas") as HTMLCanvasElement) && args[0] instanceof ImageBitmap) w.pictures++;
        return (draw as any).apply(this, args);
      } as typeof draw;
    }
  });
  await count();
  // Move away and back: the board looks as it did.
  const before = await page.screenshot({ clip: area });
  for (const x of [30, 60, 0]) {
    await page.evaluate((x) => { const w = (window as any).whitey; w.editor.setView({ x, y: 0, zoom: 1 }); }, x);
    await page.waitForTimeout(80);
  }
  expect(await page.evaluate(() => (window as any).pictures)).toBeGreaterThanOrEqual(2);
  const after = await page.screenshot({ clip: area });
  const apart = await page.evaluate(async ([a, b]) => {
    const read = async (s: string) => {
      const image = await createImageBitmap(await (await fetch("data:image/png;base64," + s)).blob());
      const c = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
      c.drawImage(image, 0, 0);
      return c.getImageData(0, 0, image.width, image.height).data;
    };
    const [p, q] = [await read(a), await read(b)];
    let sum = 0;
    for (let i = 0; i < p.length; i++) sum += Math.abs(p[i] - q[i]);
    return sum / p.length;
  }, [before.toString("base64"), after.toString("base64")]);
  expect(apart).toBeLessThan(1.5);
  // A new color must not show the old picture.
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.commit(ed.items.map((i: any) => ({ ...i, color: "#d92626" })), "Color");
  });
  await page.waitForTimeout(150);
  const blue = await page.evaluate(() => {
    const c = document.querySelector("canvas") as HTMLCanvasElement;
    const k = c.width / c.clientWidth;
    const d = c.getContext("2d")!.getImageData(210 * k, 270 * k, 180 * k, 90 * k).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 2] > d[i] + 25) n++;
    return n;
  });
  expect(blue).toBe(0);
});

test.describe("on Android", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 16; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36" });

  test("pictures are kept as canvases in ordinary memory, because many bitmaps are slow there", async ({ page }) => {
    await open(page, [shape("a", 200, { label: "", sketch: 11 }), shape("b", 500, { label: "", sketch: 22 })]);
    await page.evaluate(() => {
      const w = window as any;
      w.drawn = { bitmaps: 0, canvases: 0, onChip: 0 };
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: any[]) {
        if (this.canvas === document.querySelector("canvas")) w.drawn[args[0] instanceof ImageBitmap ? "bitmaps" : "canvases"]++;
        if (this.canvas === document.querySelector("canvas") && args[0] instanceof HTMLCanvasElement && !args[0].getContext("2d")!.getContextAttributes().willReadFrequently) w.drawn.onChip++;
        return (draw as any).apply(this, args);
      } as typeof draw;
    });
    for (const x of [30, 60, 0]) {
      await page.evaluate((x) => (window as any).whitey.editor.setView({ x, y: 0, zoom: 1 }), x);
      await page.waitForTimeout(80);
    }
    const drawn = await page.evaluate(() => (window as any).drawn);
    expect(drawn.bitmaps).toBe(0);
    expect(drawn.onChip).toBe(0);
    expect(drawn.canvases).toBeGreaterThanOrEqual(2);
  });

  test("pictures are not made again while she zooms out, only after it", async ({ page }) => {
    await open(page, [shape("a", 200, { label: "", sketch: 11 }), shape("b", 500, { label: "", sketch: 22 })]);
    const made = await page.evaluate(async () => {
      const frame = () => new Promise(requestAnimationFrame);
      const ed = (window as any).whitey.editor;
      ed.setView({ x: 0, y: 0, zoom: 2 });
      await new Promise((r) => setTimeout(r, 400));
      let count = 0;
      const create = document.createElement.bind(document);
      document.createElement = ((name: string, options?: ElementCreationOptions) => {
        if (name === "canvas") count++;
        return create(name, options);
      }) as typeof document.createElement;
      for (let i = 1; i <= 30; i++) {
        ed.setView({ x: 0, y: 0, zoom: 2 * 0.95 ** i });
        await frame();
      }
      const during = count;
      await new Promise((r) => setTimeout(r, 500));
      return { during, after: count - during };
    });
    expect(made.during).toBe(0);
    expect(made.after).toBeGreaterThanOrEqual(2);
  });
});
