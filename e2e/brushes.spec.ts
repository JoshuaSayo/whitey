import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { deflateRawSync, deflateSync } from "node:zlib";

// v0.2.7: brushes for the pen, a small picker in My pens, and brushes from files.

async function open(page: Page, settings: object = {}) {
  await page.addInitScript((s) => {
    if (sessionStorage.seeded) return;
    sessionStorage.seeded = "1";
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, ...s }));
  }, settings);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}
const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const settings = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings") ?? "{}"));
async function draw(page: Page, y = 500) {
  await page.mouse.move(500, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(500 + i * 25, y + Math.sin(i) * 20);
  await page.mouse.up();
}
/** Opens the picker. The Pen is the tool at the start, so one tap opens My pens. */
async function picker(page: Page) {
  await page.locator('[data-tour="pen"]').click();
  if (!(await page.locator(".pens-menu").isVisible())) await page.locator('[data-tour="pen"]').click();
  await page.locator('[data-menu="brush"]').click();
  await expect(page.locator(".brush-menu")).toBeVisible();
}
/** How many pixels in a screen area are not paper. */
const inked = (page: Page) => page.evaluate(() => {
  const c = document.querySelector("canvas")!, k = c.width / innerWidth;
  const d = c.getContext("2d")!.getImageData(480 * k, 440 * k, 360 * k, 120 * k).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] && Math.abs(d[i] - d[i + 2]) + Math.abs(d[i] - 247) > 40) n++;
  return n;
});

test("she picks watercolor, paints, and it's still there after a restart", async ({ page }) => {
  await open(page, { color: "#2e7bd6" });
  await expect(page.locator("#toolbar, .toolbar").first()).toBeVisible();
  await picker(page);
  await page.getByRole("tab", { name: "Paint" }).click();
  await page.locator('[data-brush="watercolor"]').click();
  await expect(page.locator('[data-brush="watercolor"]')).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Brush size").fill("2");
  await page.keyboard.press("Escape");
  await draw(page);
  const [s] = await items(page);
  expect(s).toMatchObject({ type: "stroke", brush: "watercolor", color: "#2e7bd6", width: 80 });
  await expect.poll(() => inked(page)).toBeGreaterThan(3000);
  await expect.poll(async () => (await settings(page)).brush).toBe("watercolor");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect.poll(async () => (await items(page))[0]?.brush).toBe("watercolor");
  await expect.poll(() => inked(page)).toBeGreaterThan(3000);
  // The plain pen is one tap away and draws as before.
  await picker(page);
  await page.getByRole("tab", { name: "Ink" }).click();
  await page.locator('[data-brush="pen"]').click();
  await page.keyboard.press("Escape");
  await draw(page, 600);
  expect((await items(page))[1].brush).toBeUndefined();
});

test("a saved pen keeps its brush, and a brush can be held to straighten", async ({ page }) => {
  await open(page, { brush: "pencil", color: "#3a9a5b" });
  await page.locator('[data-tour="pen"]').click();
  await page.locator(".pen-save").first().click();
  await expect(page.locator('[data-pen="1"]')).toContainText("pencil");
  await page.keyboard.press("Escape");
  await page.keyboard.press("2");
  await draw(page);
  await page.keyboard.press("1");
  await page.mouse.move(400, 300);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(400 + i * 30, 300 + (i % 3));
  await page.waitForTimeout(900);
  await page.mouse.up();
  const [plain, neat] = await items(page);
  expect(plain.brush).toBeUndefined();
  expect(neat).toMatchObject({ type: "stroke", brush: "graphite" });
  expect(neat.points).toHaveLength(6);
});

test("every brush paints, looks the same after a move, and exports to PNG and SVG", async ({ page }) => {
  await open(page);
  await page.evaluate(() => (window as any).whitey.editor.setLook({ pattern: "none" }));
  const ids = await page.evaluate(async () => {
    const { editor } = (window as any).whitey;
    const ids = "pencil soft-pencil charcoal pastel crayon brush-pen calligraphy dry-ink comic-ink marker watercolor wash gouache oil airbrush spray splatter halftone glow stars graphite soft-graphite rough-ink monoline gritty square clouds leaves grass hatching lace dust".split(" ");
    editor.commit(ids.map((brush, i) => ({
      id: "s" + i, type: "stroke", color: "#26262e", width: 14, pressure: false, brush,
      points: [-300 + (i % 5) * 120, -150 + Math.floor(i / 5) * 80, 0.5, -230 + (i % 5) * 120, -120 + Math.floor(i / 5) * 80, 0.5],
    })), "Test");
    return ids;
  });
  await page.waitForTimeout(200);
  const blank = await page.evaluate((ids) => {
    const { editor } = (window as any).whitey, c = document.querySelector("canvas")!, ctx = c.getContext("2d")!, k = c.width / innerWidth;
    return ids.filter((_, i) => {
      const x = (-265 + (i % 5) * 120 - editor.view.x) * editor.view.zoom, y = (-135 + Math.floor(i / 5) * 80 - editor.view.y) * editor.view.zoom;
      const d = ctx.getImageData((x - 25) * k, (y - 15) * k, 50 * k, 30 * k).data;
      let dark = 0;
      for (let p = 0; p < d.length; p += 4) if (d[p] < 225) dark++;
      return dark < 20;
    });
  }, ids);
  expect(blank).toEqual([]);
  // Moved with the view following, the board looks exactly as it did.
  // Pictures of a stroke are scaled a little, so a color may round one step differently.
  const shot = (ms = 150) => page.evaluate(async (ms) => {
    await new Promise((r) => setTimeout(r, ms));
    const c = document.querySelector("canvas")!, now = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    const w = window as any, last = w.lastShot;
    w.lastShot = now;
    return last?.length === now.length ? now.reduce((most: number, v: number, i: number) => Math.max(most, Math.abs(v - last[i])), 0) : -1;
  }, ms);
  // On a slow computer some lines are still simple ones, waiting for their turn to be painted.
  await shot();
  await expect.poll(() => shot()).toBe(0);
  await page.evaluate(() => {
    const { editor: ed } = (window as any).whitey;
    ed.commit(ed.items.map((it: any) => ({ ...it, points: it.points.map((v: number, i: number) => (i % 3 === 2 ? v : v + 128)) })), "Move");
    ed.setView({ ...ed.view, x: ed.view.x + 128, y: ed.view.y + 128 });
  });
  const moved = await shot();
  expect(moved).toBeGreaterThanOrEqual(0);
  expect(moved).toBeLessThanOrEqual(2);
  // Softer while zooming, then as sharp as if she had never moved.
  const zoom = (z: number) => page.evaluate((z) => { const { editor: ed } = (window as any).whitey; ed.setView({ ...ed.view, zoom: z }); }, z);
  await zoom(1.6);
  await shot(900);
  await zoom(0.4);
  await page.waitForTimeout(900);
  await zoom(1.6);
  const back = await shot(900);
  expect(back).toBeGreaterThanOrEqual(0);
  expect(back).toBeLessThanOrEqual(2);
  await zoom(1);

  await page.evaluate(() => (window as any).whitey.exportBoard());
  for (const format of ["PNG", "SVG"]) {
    const saved = page.waitForEvent("download");
    await page.locator("dialog").getByText(format, { exact: false }).first().click();
    await page.locator("dialog .actions .primary").click();
    const bytes = readFileSync(await (await saved).path());
    expect(bytes.length).toBeGreaterThan(20_000);
    if (format === "SVG") {
      expect(bytes.toString().match(/<image/g)).toHaveLength(ids.length);
      expect(bytes.toString()).toContain("mix-blend-mode:multiply");
    } else await page.evaluate(() => (window as any).whitey.exportBoard());
  }
});

// ----- brushes from files ------------------------------------------------------------

const u32 = (n: number) => Buffer.from([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
const crc = (b: Buffer) => {
  let c = -1;
  for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); }
  return (c ^ -1) >>> 0;
};
/** A gray PNG: `at` gives each pixel's lightness. */
function png(side: number, at: (x: number, y: number) => number) {
  const raw = Buffer.concat(Array.from({ length: side }, (_, y) => Buffer.from([0, ...Array.from({ length: side }, (_, x) => at(x, y))])));
  const chunk = (type: string, data: Buffer) => { const body = Buffer.concat([Buffer.from(type), data]); return Buffer.concat([u32(data.length), body, u32(crc(body))]); };
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", Buffer.concat([u32(side), u32(side), Buffer.from([8, 0, 0, 0, 0])])), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
function zip(files: Record<string, Buffer>) {
  const parts: Buffer[] = [], dir: Buffer[] = [];
  let at = 0;
  for (const [name, raw] of Object.entries(files)) {
    const data = deflateRawSync(raw), h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(8, 4); h.writeUInt32LE(crc(raw), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(name.length, 22);
    const off = Buffer.alloc(14); off.writeUInt32LE(at, 10);
    const local = Buffer.concat([Buffer.from("PK\x03\x04"), h, Buffer.from(name), data]);
    parts.push(local);
    dir.push(Buffer.concat([Buffer.from("PK\x01\x02"), Buffer.from([20, 0]), h, off, Buffer.from(name)]));
    at += local.length;
  }
  const d = Buffer.concat(dir), end = Buffer.alloc(18), n = dir.length;
  end.writeUInt16LE(n, 4); end.writeUInt16LE(n, 6); end.writeUInt32LE(d.length, 8); end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, d, Buffer.from("PK\x05\x06"), end]);
}
const ring = (light: boolean) => png(48, (x, y) => { const r = Math.hypot(x - 24, y - 24); return (r < 20 && r > (light ? 11 : 6)) === light ? 255 : 0; });
async function add(page: Page, files: { name: string; buffer: Buffer }[]) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import brushes…" }).click();
  await (await chooser).setFiles(files.map((f) => ({ ...f, mimeType: f.name.endsWith(".png") ? "image/png" : "application/octet-stream" })));
}

test("brushes from a Procreate set and a picture: only ticked ones are added, painted with, renamed and removed", async ({ page }) => {
  await open(page);
  await picker(page);
  await page.getByRole("tab", { name: "Mine" }).click();
  await expect(page.locator(".brush-menu")).toContainText("Bring brushes from Photoshop");
  await add(page, [
    { name: "My set.brushset", buffer: zip({ "A/Shape.png": ring(true), "B/Shape.png": png(32, (x) => (x > 8 ? 255 : 0)), "C/Brush.archive": Buffer.from("x") }) },
    { name: "Dotty.png", buffer: ring(false) },
  ]);
  const dialog = page.locator(".brush-import-dialog");
  await expect(dialog.locator(".brush-choice")).toHaveCount(3);
  await expect(dialog).toContainText("1 brush was left out");
  await dialog.locator("input").nth(1).uncheck();
  await dialog.getByRole("button", { name: "Add 2" }).click();
  await expect(page.locator(".brush-tile")).toHaveText(["Brush 1", "Dotty"]);
  await page.locator(".brush-tile").nth(1).click();
  await page.keyboard.press("Escape");
  await draw(page);
  const [s] = await items(page);
  expect(s.brush.tip).toMatch(/^[0-9a-f]{64}\.png$/);
  await expect.poll(() => inked(page)).toBeGreaterThan(1000);

  await picker(page);
  await page.getByRole("button", { name: "Rename" }).click();
  await page.locator(".ask-input").fill("Rings <b>");
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(page.locator(".brush-tile").nth(1)).toHaveText("Rings <b>");
  await expect.poll(async () => (await settings(page)).brushes?.map((b: any) => b.name)).toEqual(["Brush 1", "Rings <b>"]);
  // The drawing keeps its look without the brush in her list, also after a restart.
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.locator(".brush-tile")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.waitForTimeout(900);
  await page.reload();
  await expect.poll(() => inked(page)).toBeGreaterThan(1000);
});

test("files that aren't brushes explain themselves", async ({ page }) => {
  await open(page);
  await picker(page);
  await page.getByRole("tab", { name: "Mine" }).click();
  for (const [name, text, says] of [["a.sut", "SQLite format 3", "Clip Studio"], ["a.abr", "hello there", "isn't a brush file"]] as const) {
    await add(page, [{ name, buffer: Buffer.from(text) }]);
    await expect(page.locator(".toast-msg").last()).toContainText(says);
    await picker(page);
    await page.getByRole("tab", { name: "Mine" }).click();
  }
});

test("the picker fits a small phone", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true })).newPage();
  await page.addInitScript(() => localStorage.setItem("whitey.e2e.mobile", "1"));
  await open(page);
  await page.evaluate(() => (window as any).whitey.ui.showBrushMenu());
  const box = await page.locator(".brush-menu").boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(box!.y + box!.height).toBeLessThanOrEqual(568);
});

test("a white pen's samples can be seen in the menu", async ({ page }) => {
  await open(page, { color: "#ffffff" });
  await picker(page);
  const dark = await page.locator(".brush-tile canvas").first().evaluate((c: HTMLCanvasElement) => {
    const at = c.getContext("2d")!.getImageData(c.width / 2, 3, 1, 1).data;
    return at[3] === 255 && at[0] < 140;
  });
  expect(dark).toBe(true);
});

test("two brushes of a set that share a tip are both added", async ({ page }) => {
  await open(page);
  await picker(page);
  await page.getByRole("tab", { name: "Mine" }).click();
  // Like a real set: the same tip and paper twice, one of them with its own texture.
  await add(page, [{ name: "Set.brushset", buffer: zip({ "A/Shape.png": ring(true), "B/Shape.png": ring(true), "B/Grain.png": png(32, (x) => (x * 8) % 256) }) }]);
  const dialog = page.locator(".brush-import-dialog");
  await dialog.getByRole("button", { name: "Untick all" }).click();
  await dialog.getByRole("button", { name: "Tick all" }).click();
  await dialog.getByRole("button", { name: "Add 2" }).click();
  await expect(page.locator(".brush-tile")).toHaveCount(2);
  await expect(page.locator('.brush-tile[aria-pressed="true"]')).toHaveCount(1);
  // A brush's own size is in the stroke's width already, so it must not widen the tip again.
  const [plain, sized] = await page.evaluate(async () => {
    const { editor: ed } = (window as any).whitey;
    ed.setLook({ pattern: "none" });
    ed.setView({ x: -300, y: -200, zoom: 1 });
    const { size: _, ...brush } = ed.brushes[0].brush;
    const shots: string[] = [];
    for (const size of [undefined, 8]) {
      ed.commit([{ id: "s" + size, type: "stroke", color: "#26262e", width: 40, pressure: false, brush: { ...brush, ...(size ? { size } : {}) }, points: [0, 0, 0.5, 120, 0, 0.5] }], "Test");
      await new Promise((r) => setTimeout(r, 400));
      shots.push(document.querySelector("canvas")!.toDataURL());
    }
    return shots;
  });
  expect(sized === plain).toBe(true);
});

test("importing a brush again updates hers instead of adding a double", async ({ page }) => {
  await open(page);
  await picker(page);
  await page.getByRole("tab", { name: "Mine" }).click();
  const file = { name: "Ring.brushset", buffer: zip({ "A/Shape.png": ring(true) }) };
  await add(page, [file]);
  const dialog = page.locator(".brush-import-dialog");
  await dialog.getByRole("button", { name: "Add 1" }).click();
  await expect(page.locator(".brush-tile")).toHaveCount(1);
  // As an earlier version read it.
  const now = await page.evaluate(() => {
    const { editor: ed } = (window as any).whitey, [b] = ed.brushes;
    ed.brushes = [{ ...b, brush: { ...b.brush, spacing: 0.9 } }];
    return b.brush.spacing;
  });
  await add(page, [file]);
  await expect(dialog).toContainText("Updates yours");
  await dialog.getByRole("button", { name: "Update 1" }).click();
  await expect(page.locator(".brush-tile")).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).whitey.editor.brushes.map((b: any) => b.brush.spacing))).toEqual([now]);
});

test("closing the import window while it works adds nothing", async ({ page }) => {
  await open(page);
  await picker(page);
  await page.getByRole("tab", { name: "Mine" }).click();
  await add(page, [{ name: "Set.brushset", buffer: zip({ "A/Shape.png": ring(true), "B/Shape.png": png(32, (x) => (x > 8 ? 255 : 0)) }) }]);
  const dialog = page.locator(".brush-import-dialog");
  await expect(dialog.getByRole("button", { name: "Add 2" })).toBeEnabled();
  const label = await dialog.evaluate((d) => {
    const [, cancel, go] = d.querySelectorAll<HTMLButtonElement>(".actions button");
    go.click();
    const label = go.textContent;
    cancel.click();
    return label;
  });
  expect(label).toBe("Adding 1 of 2…");
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).whitey.editor.brushes.length)).toBe(0);
});

test("lines stay smooth and whole when zoomed far out", async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const { editor: ed } = (window as any).whitey, c = document.querySelector("canvas")!, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    ed.setLook({ pattern: "none" });
    ed.setView({ x: -100, y: -100, zoom: 1 });
    ed.commit(["hatching"].map((brush) => ({ id: brush, type: "stroke", color: "#26262e", width: 38, pressure: false, brush, points: Array.from({ length: 21 }, (_, k) => [k * 40, 900 + 50 * Math.sin(k / 3), 0.5]).flat() })), "Test");
    await wait(500);
    const at = (zoom: number) => ed.setView({ x: -400, y: -100, zoom });
    // Brightness of a line, spot by spot along its middle.
    const along = (y0: number) => {
      const k = c.width / innerWidth, { x, y, zoom } = ed.view;
      return Array.from({ length: 60 }, (_, i) => {
        const wx = 100 + i * 10, wy = y0 + 50 * Math.sin(wx / 120);
        return c.getContext("2d")!.getImageData(Math.round((wx - x) * zoom * k), Math.round((wy - y) * zoom * k), 1, 1).data[0];
      });
    };
    for (let i = 1; i <= 10; i++) { at(1 - 0.074 * i); await wait(16); }
    await wait(600);
    const hatch = along(900);
    return { spread: Math.max(...hatch) - Math.min(...hatch), dark: Math.max(...hatch) };
  });
  // Without care the hatching turns solid here and vanishes there.
  expect(seen.spread).toBeLessThan(40);
  expect(seen.dark).toBeLessThan(200);
});

test("on a phone, a tap on the toolbar right after a line reaches the button", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true });
  await page.addInitScript(() => localStorage.setItem("whitey.e2e.mobile", "1"));
  await open(page);
  const hit = await page.evaluate(async () => {
    const pen = document.querySelector('[data-tour="pen"]')!, stage = document.querySelector("canvas")!, box = pen.getBoundingClientRect();
    const under = () => pen.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    const fire = (type: string, x: number) => stage.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 5, pointerType: "pen", isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: 400, pressure: 0.5 }));
    fire("pointerdown", 100);
    fire("pointermove", 160);
    const during = under();
    fire("pointerup", 160);
    return { during, after: under() };
  });
  expect(hit).toEqual({ during: false, after: true });
  await page.close();
});

test("a long line with a big soft brush keeps up, and looks the same once finished", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { editor: ed } = (window as any).whitey;
    ed.setLook({ pattern: "none" });
    ed.setTool("pen");
    ed.setBrush("airbrush");
    ed.setBrushSize(4);
    // Every small picture stamped on any surface.
    const w = window as any, draw = CanvasRenderingContext2D.prototype.drawImage;
    w.stamps = 0;
    CanvasRenderingContext2D.prototype.drawImage = function (this: any, ...a: any[]) { w.stamps++; return (draw as any).apply(this, a); };
  });
  const dark = () => page.evaluate(() => {
    const all = [...document.querySelectorAll("canvas")].filter((c) => c.clientWidth === document.querySelector("canvas")!.clientWidth);
    const flat = document.createElement("canvas");
    flat.width = all[0].width;
    flat.height = all[0].height;
    const ctx = flat.getContext("2d")!;
    for (const c of all) ctx.drawImage(c, 0, 0);
    const k = flat.width / innerWidth;
    return Array.from({ length: 40 }, (_, i) => ctx.getImageData((310 + i * 15) * k, (300 + (i % 5) * 25) * k, 1, 1).data[0]);
  });
  await page.mouse.move(300, 300);
  await page.mouse.down();
  for (let i = 0; i < 150; i++) await page.mouse.move(300 + (Math.floor(i / 25) % 2 ? 24 - (i % 25) : i % 25) * 25, 300 + Math.floor(i / 25) * 20);
  await page.waitForTimeout(50);
  const before = await page.evaluate(() => ((window as any).stamps = 0));
  expect(before).toBe(0);
  await page.mouse.move(320, 420);
  await page.waitForTimeout(100);
  // One more move adds a few stamps instead of painting the thousands before it again.
  expect(await page.evaluate(() => (window as any).stamps)).toBeLessThan(300);
  const live = await dark();
  await page.mouse.up();
  await page.waitForTimeout(400);
  const done = await dark();
  expect(Math.max(...live)).toBeLessThan(200);
  expect(Math.max(...live.map((v, i) => Math.abs(v - done[i])))).toBeLessThanOrEqual(12);
});

test("on a phone, a tap Android swallows after a quick line still works, once", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true });
  await page.addInitScript(() => localStorage.setItem("whitey.e2e.mobile", "1"));
  await open(page);
  const clicks = await page.evaluate(async () => {
    const button = document.querySelector<HTMLElement>('[data-tour="eraser"], .btn[aria-label^="Eraser"]')!;
    let n = 0;
    button.addEventListener("click", () => n++);
    const at = button.getBoundingClientRect();
    const send = (el: Element, type: string, x: number, y: number, pointerId: number) =>
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "touch", pointerId, clientX: x, clientY: y, isPrimary: true }));
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const tap = async (move = 0) => {
      send(button, "pointerdown", at.x + 10, at.y + 10, 8);
      send(button, "pointerup", at.x + 10 + move, at.y + 10, 8);
      await wait(150);
      return n;
    };
    const out = [await tap()]; // No line before it: left alone.
    const board = document.elementFromPoint(200, 400)!;
    send(board, "pointerdown", 200, 400, 7);
    send(board, "pointerup", 200, 400, 7);
    out.push(await tap(30)); // A drag, not a tap.
    out.push(await tap());
    return out;
  });
  expect(clicks).toEqual([0, 0, 1]);
  expect(await page.evaluate(() => (window as any).whitey.editor.tool)).toBe("eraser");
  // A real tap right after a line is still one click.
  await page.evaluate(() => { const b = document.querySelector('[data-tour="pen"]')!; (window as any).pens = 0; b.addEventListener("click", () => (window as any).pens++); });
  await page.touchscreen.tap(200, 400);
  await page.locator('[data-tour="pen"]').tap();
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => [(window as any).pens, (window as any).whitey.editor.tool])).toEqual([1, "pen"]);
  await page.close();
});

test("brush lines come back after the graphics process restarts, on the board and in exports", async ({ page }) => {
  await open(page);
  const dark = () => page.evaluate(async () => {
    const { editor: ed, renderer } = (window as any).whitey;
    const count = (c: HTMLCanvasElement, w: number, h: number) => ["graphite", "charcoal", "lace", "leaves", "hatching", "halftone"].map((_, i) => {
      const d = c.getContext("2d")!.getImageData(((60 + (i % 3) * 280) / 900) * w, ((100 + Math.floor(i / 3) * 110) / 600) * h, (200 / 900) * w, (80 / 600) * h).data;
      let n = 0;
      for (let k = 0; k < d.length; k += 4) if (d[k] < 200) n++;
      return n;
    });
    // As in an export: painted on a canvas of its own.
    const own = document.createElement("canvas");
    own.width = 900;
    own.height = 600;
    const ctx = own.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 900, 600);
    renderer.drawItemsAt(ctx, ed.items, 1);
    const board = document.querySelector("canvas")!, k = board.width / innerWidth;
    return [...count(board, 900 * k, 600 * k), ...count(own, 900, 600)];
  });
  await page.evaluate(() => {
    const { editor: ed } = (window as any).whitey;
    ed.setLook({ pattern: "none" });
    ed.setView({ x: 0, y: 0, zoom: 1 });
    ed.commit(["graphite", "charcoal", "lace", "leaves", "hatching", "halftone"].map((brush, i) => ({
      id: "s" + i, type: "stroke", color: "#26262e", width: 30, pressure: false, brush,
      points: [60 + (i % 3) * 280, 120 + Math.floor(i / 3) * 110, 0.5, 260 + (i % 3) * 280, 150 + Math.floor(i / 3) * 110, 0.5],
    })), "Test");
    ed.selection = new Set();
  });
  await page.waitForTimeout(500);
  const before = await dark();
  expect(Math.min(...before)).toBeGreaterThan(300);
  // The browser here has no graphics chip to restart. This is what a restart does: every canvas goes blank, then says so.
  await page.evaluate(() => {
    const make = CanvasRenderingContext2D.prototype.drawImage, fill = CanvasRenderingContext2D.prototype.createPattern;
    const old = new Set<any>(), seen = (c: any) => { if (c instanceof HTMLCanvasElement && !c.isConnected) old.add(c); };
    CanvasRenderingContext2D.prototype.drawImage = function (this: any, ...a: any[]) { seen(a[0]); return (make as any).apply(this, a); };
    CanvasRenderingContext2D.prototype.createPattern = function (this: any, ...a: any[]) { seen(a[0]); return (fill as any).apply(this, a); };
    const { editor: ed } = (window as any).whitey;
    ed.commit(ed.items.map((i: any) => ({ ...i, color: "#26262f" })), "Color");
    (window as any).blank = () => {
      for (const c of [...old, ...document.querySelectorAll("canvas")]) c.width = c.width;
      document.querySelector("canvas")!.dispatchEvent(new Event("contextrestored"));
      return old.size;
    };
  });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).blank())).toBeGreaterThan(3);
  await page.waitForTimeout(500);
  const after = await dark();
  after.forEach((n, i) => expect(n).toBeGreaterThan(before[i] * 0.8));
});

test("a small preview of a full board makes no picture for each brush line", async ({ page }) => {
  await open(page);
  const [preview, large, painted] = await page.evaluate(() => {
    const { renderer } = (window as any).whitey, make = OffscreenCanvas.prototype.transferToImageBitmap;
    let made = 0;
    OffscreenCanvas.prototype.transferToImageBitmap = function () { made++; return make.call(this); };
    // Lines that look the same share a picture, so each has its own width.
    const items = Array.from({ length: 60 }, (_, i) => ({
      id: "p" + i, type: "stroke", color: "#26262e", width: 14 + i / 50, pressure: false, brush: ["watercolor", "graphite", "lace", "charcoal"][i % 4],
      points: [20 + (i % 6) * 190, 30 + Math.floor(i / 6) * 75, 0.5, 170 + (i % 6) * 190, 50 + Math.floor(i / 6) * 75, 0.5],
    }));
    const draw = (k: number) => {
      const c = document.createElement("canvas");
      c.width = 1200 * k;
      c.height = 800 * k;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.scale(k, k);
      made = 0;
      renderer.drawItemsAt(ctx, items, k);
      return [made, ctx.getImageData(0, 0, c.width, c.height).data.filter((v: number, i: number) => i % 4 === 0 && v < 225).length];
    };
    const small = draw(0.2), big = draw(1);
    return [small[0], big[0], small[1]];
  });
  expect(preview).toBe(0);
  expect(painted).toBeGreaterThan(1000);
  expect(large).toBe(60);
});

test("brush lines get sharper during a long zoom in, not only after it", async ({ page }) => {
  await open(page);
  const widest = await page.evaluate(async () => {
    const { editor: ed } = (window as any).whitey;
    ed.setView({ x: 0, y: 0, zoom: 1 });
    ed.commit([{ id: "z", type: "stroke", color: "#26262e", width: 20, pressure: false, brush: "lace", points: [60, 100, 0.5, 260, 130, 0.5] }], "Test");
    ed.selection = new Set();
    await new Promise((r) => setTimeout(r, 400));
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    let widest = 0;
    CanvasRenderingContext2D.prototype.drawImage = function (this: any, ...a: any[]) {
      if (this.canvas.isConnected) widest = Math.max(widest, a[0].width);
      return (draw as any).apply(this, a);
    };
    for (let i = 1; i <= 30; i++) {
      ed.setView({ x: 0, y: 0, zoom: 1.04 ** i });
      await new Promise((r) => requestAnimationFrame(r));
    }
    CanvasRenderingContext2D.prototype.drawImage = draw;
    return widest / (200 * 1.04 ** 30 * devicePixelRatio);
  });
  // About as many pixels as the line covers on the screen. Stretched from the start it would be 0.4.
  expect(widest).toBeGreaterThan(0.7);
});

test("on Android the board is never multiplied, and writing under a highlighter stays dark", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: "Mozilla/5.0 (Linux; Android 17) AppleWebKit/537.36 Chrome/159.0 Mobile Safari/537.36" });
  const page = await context.newPage();
  await open(page);
  const [multiplied, ink, marked] = await page.evaluate(async () => {
    const { editor: ed } = (window as any).whitey;
    let multiplied = 0;
    const own = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "globalCompositeOperation")!;
    Object.defineProperty(CanvasRenderingContext2D.prototype, "globalCompositeOperation", { ...own, set(v) { if (v === "multiply") multiplied++; own.set!.call(this, v); } });
    ed.setLook({ pattern: "none" });
    ed.setView({ x: 0, y: 0, zoom: 1 });
    const line = (id: string, y: number, o: object) => ({ id, type: "stroke", color: "#ffe066", width: 30, pressure: false, points: [100, y, 0.5, 400, y, 0.5], ...o });
    ed.commit([100, 200, 300, 400].flatMap((y, i) => [
      line("ink" + i, y, { color: "#26262e", width: 8 }),
      line("over" + i, y, i ? { brush: ["marker", "watercolor", "wash"][i - 1] } : { highlight: true }),
    ]), "Test");
    ed.selection = new Set();
    await new Promise((r) => setTimeout(r, 500));
    const c = document.querySelector("canvas")!, k = c.width / innerWidth, ctx = c.getContext("2d")!;
    const at = (y: number) => [...ctx.getImageData(250 * k, y * k, 1, 1).data];
    return [multiplied, Math.max(...[100, 200, 300, 400].map((y) => at(y)[0])), at(110)[2]];
  });
  expect(multiplied).toBe(0);
  expect(ink).toBeLessThan(50);
  expect(marked).toBeLessThan(215);
  // Something in between keeps its place, also once it is out of view.
  const under = await page.evaluate(async () => {
    const { editor: ed } = (window as any).whitey, c = document.querySelector("canvas")!, k = c.width / innerWidth;
    const line = (id: string, o: object) => ({ id, type: "stroke", color: "#ffe066", width: 30, pressure: false, points: [100, 200, 0.5, 700, 200, 0.5], ...o });
    ed.commit([line("ink", { color: "#26262e", width: 8 }), { id: "n", type: "note", x: 100, y: 150, w: 100, h: 100, text: "", color: "#ffffff" }, line("over", { highlight: true })], "Test");
    const look = async (x: number) => {
      ed.setView({ x, y: 0, zoom: 1 });
      await new Promise((r) => setTimeout(r, 300));
      return c.getContext("2d")!.getImageData((500 - x) * k, 200 * k, 1, 1).data[0];
    };
    return [await look(0), await look(300)];
  });
  expect(under[1]).toBe(under[0]);
  await context.close();
});

test("on Android brush lines are never shrunk smoothly while zooming out", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: "Mozilla/5.0 (Linux; Android 17) AppleWebKit/537.36 Chrome/159.0 Mobile Safari/537.36" });
  const page = await context.newPage();
  await open(page);
  const [smooth, drawn] = await page.evaluate(async () => {
    const { editor: ed } = (window as any).whitey;
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    let smooth = 0, drawn = 0;
    CanvasRenderingContext2D.prototype.drawImage = function (this: any, ...a: any[]) {
      if (this.canvas.isConnected) {
        drawn++;
        if (this.imageSmoothingQuality !== "low") smooth++;
      }
      return (draw as any).apply(this, a);
    };
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    try {
      ed.setView({ x: 0, y: 0, zoom: 2 });
      ed.commit([{ id: "z", type: "stroke", color: "#26262e", width: 20, pressure: false, brush: "lace", points: [60, 100, 0.5, 260, 130, 0.5] }], "Test");
      ed.selection = new Set();
      // Start measuring after the brush picture has actually reached the board.
      while (!drawn) await frame();
      smooth = drawn = 0;
      for (let i = 1; i <= 40; i++) {
        const before = drawn;
        ed.setView({ x: 0, y: 0, zoom: 2 * 0.96 ** i });
        await frame();
        // The view change can schedule a draw for the next frame.
        if (drawn === before) await frame();
      }
      return [smooth, drawn];
    } finally {
      CanvasRenderingContext2D.prototype.drawImage = draw;
    }
  });
  expect(smooth).toBe(0);
  expect(drawn).toBeGreaterThan(20);
  await context.close();
});

test("after a heavy line is lifted it stays as dark as it was while its picture is made over several frames", async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 400, height: 800 }, hasTouch: true, isMobile: true,
    userAgent: "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36",
  });
  await open(page);
  const { drawn, lifted, done, frames } = await page.evaluate(async () => {
    const { editor: ed } = (window as any).whitey;
    ed.setLook({ pattern: "none" });
    ed.setView({ x: 0, y: 0, zoom: 1 });
    const board = document.querySelector("canvas")!;
    const over = document.querySelectorAll("canvas")[1] as HTMLCanvasElement;
    const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    /** How dark the middle of the page is, with the line on her pen on top. */
    const ink = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 40;
      const x = c.getContext("2d", { willReadFrequently: true })!;
      for (const from of [board, over]) x.drawImage(from, 0, board.height / 4, board.width, board.height / 2, 0, 0, 40, 40);
      return x.getImageData(0, 0, 40, 40).data.reduce((sum, v, i) => sum + (i % 4 === 0 ? 255 - v : 0), 0) / 1600;
    };
    const points: number[] = [];
    for (let i = 0; i < 500; i++) points.push(200 + 130 * Math.sin(i / 7), 120 + i, 0.5);
    const s = { id: "big", type: "stroke", color: "#2e7bd6", width: 60, pressure: false, brush: "lace" };
    for (const n of [480, 490, 500]) { ed.setLive({ stroke: { ...s, points: points.slice(0, n * 3) } }); await frame(); }
    const drawn = ink();
    ed.setLive({});
    ed.commit([{ ...s, points }], "Draw");
    // Reading the canvas for each step, so a picture made in one go shows as a single one.
    let frames = 0, busy = 0;
    const read = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (...a: any) { if (a[2] === 1) busy++; return (read as any).apply(this, a); };
    const lifted: number[] = [];
    for (let i = 0; i < 60; i++) {
      const before = busy;
      await frame();
      if (busy > before) frames++;
      if (i < 20) lifted.push(ink());
    }
    return { drawn, lifted, done: ink(), frames };
  });
  expect(frames).toBeGreaterThan(1);
  expect(drawn).toBeGreaterThan(20);
  for (const now of [...lifted, done]) expect(Math.abs(now - drawn)).toBeLessThan(drawn * 0.06);
  await page.close();
});

test("leaving a crowded board doesn't wait for its picture, which follows", async ({ page }) => {
  await open(page);
  const id = await page.evaluate(async () => {
    const w = (window as any).whitey;
    w.editor.commit(Array.from({ length: 60 }, (_, i) => ({
      id: "k" + i, type: "stroke", color: "#c33", width: 40, pressure: false, brush: "airbrush",
      points: Array.from({ length: 40 }, (_, k) => [(i % 10) * 90 + k * 4, Math.floor(i / 10) * 90 + (k % 5) * 9, 0.5]).flat(),
    })), "Test");
    const id = w.tabs.active;
    await w.createBoard("blank");
    return id;
  });
  const thumb = () => page.evaluate((id) => (window as any).whitey.tabs.tabs.find((t: any) => t.id === id).thumb ?? "", id);
  await expect.poll(async () => (await thumb()).length).toBeGreaterThan(1000);
  // Emptied and left again: the old picture goes away.
  await page.evaluate(async (id) => {
    const w = (window as any).whitey;
    await w.switchTab(id);
    w.editor.commit([], "Clear");
    await w.stepTab(1);
  }, id);
  await expect.poll(thumb).toBe("");
});

test("on Android a board's small picture is made in ordinary memory", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: "Mozilla/5.0 (Linux; Android 17) AppleWebKit/537.36 Chrome/159.0 Mobile Safari/537.36" });
  const page = await context.newPage();
  await open(page);
  const [apart, chip] = await page.evaluate(async () => {
    const w = (window as any).whitey, draw = CanvasRenderingContext2D.prototype.drawImage;
    const seen = { apart: 0, chip: 0 };
    // Whole lines on their way to the picture come from a surface as big as it is.
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, src: any, ...rest: any[]) {
      const to = this.canvas;
      if (!to.isConnected && src instanceof HTMLCanvasElement && to.width <= 240 && src.width === to.width && src.height === to.height) {
        seen.apart++;
        for (const c of [src, to]) if (!c.getContext("2d")!.getContextAttributes().willReadFrequently) seen.chip++;
      }
      return (draw as any).call(this, src, ...rest);
    };
    w.editor.commit(Array.from({ length: 20 }, (_, i) => ({
      id: "m" + i, type: "stroke", color: "#c33", width: 60, pressure: false, brush: "watercolor", opacity: 0.8,
      points: [(i % 5) * 180, Math.floor(i / 5) * 120, 0.5, (i % 5) * 180 + 150, Math.floor(i / 5) * 120 + 40, 0.5],
    })), "Test");
    const id = w.tabs.active;
    await w.createBoard("blank");
    while (!w.tabs.tabs.find((t: any) => t.id === id).thumb) await new Promise((on) => setTimeout(on, 50));
    return [seen.apart, seen.chip];
  });
  expect(apart).toBeGreaterThan(15);
  expect(chip).toBe(0);
  await context.close();
});
