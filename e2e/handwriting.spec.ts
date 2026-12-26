import { readFileSync } from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { expect, test, type Page } from "@playwright/test";

// v0.2.17: a font from her own handwriting (D127), written in a window inside Whitey.

const text = (id: string, y: number, extra: object = {}) => ({ id, type: "text", x: 0, y, w: 360, h: 52, text: "lol hill", color: "#26262e", fontSize: 40, ...extra });

async function open(page: Page, items: object[] = [], mobile = false) {
  await page.addInitScript(([list, phone]) => {
    if (sessionStorage.getItem("e2e-seeded")) return;
    sessionStorage.setItem("e2e-seeded", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version: 27, items: list, view: { x: -100, y: -200, zoom: 1 } }));
    if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
  }, [items, mobile] as const);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}

const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const library = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings")!).fonts ?? []);
const select = (page: Page, id: string) => page.evaluate((i) => {
  const ed = (window as any).whitey.editor;
  ed.setTool("lasso");
  ed.select([i]);
}, id);

/** Write one stroke on the pad, as parts of its size. */
async function stroke(page: Page, ...points: [number, number][]) {
  const r = (await page.locator(".hw-pad").boundingBox())!;
  const at = ([x, y]: [number, number]) => [r.x + r.width * x, r.y + r.height * y] as const;
  await page.mouse.move(...at(points[0]));
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(...at(p), { steps: 6 });
  await page.mouse.up();
}
const char = (page: Page, c: string) => page.locator(`.hw-chars button[data-char="${c}"]`);

/** Two versions of l, one of h, i and o, saved as "My hand". */
async function writeFont(page: Page) {
  await char(page, "l").click();
  await stroke(page, [0.5, 0.2], [0.5, 0.7]);
  await page.getByRole("button", { name: "Write another version" }).click();
  await stroke(page, [0.52, 0.2], [0.48, 0.7], [0.53, 0.7]);
  await char(page, "o").click();
  await stroke(page, [0.55, 0.45], [0.45, 0.45], [0.45, 0.7], [0.55, 0.7], [0.55, 0.45]);
  await char(page, "h").click();
  await stroke(page, [0.45, 0.2], [0.45, 0.7], [0.45, 0.5], [0.55, 0.5], [0.55, 0.7]);
  await page.locator(".hw-next").click(); // on to i, which isn't written yet
  await expect(page.locator(".hw-now strong")).toHaveText("i");
  await stroke(page, [0.5, 0.45], [0.5, 0.7]);
  await expect(page.locator('.hw-sets [aria-selected="true"] small')).toHaveText("4/26");
  await page.locator(".hw-name").fill("My hand");
  await page.locator(".hw-save").click();
  await expect(page.locator(".toast-msg", { hasText: "Added My hand to your fonts" })).toBeVisible();
}

async function useFont(page: Page) {
  await select(page, "t1");
  await page.locator("#contextbar .font-pick").click();
  await page.locator(".popover.font-menu").getByRole("button", { name: "Make a handwriting font…" }).click();
  await writeFont(page);
  await expect.poll(async () => (await items(page))[0].hand).toBeTruthy();
}

async function exportAs(page: Page, format: string) {
  await page.keyboard.press("Control+Shift+E");
  const dlg = page.locator("dialog[open]");
  await dlg.getByRole("radio", { name: format }).click();
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: `Export ${format}` }).click();
  return readFileSync(await (await download).path());
}

test("letters written in the window become a font, and the text that asked for it uses it", async ({ page }) => {
  await open(page, [text("t1", 0)]);
  await useFont(page);
  const [t] = await items(page);
  expect(t).toMatchObject({ fontName: "My hand", hand: { messy: 4 } });
  await expect.poll(() => library(page)).toEqual([{ file: t.font, name: "My hand", hand: true }]);

  // A picture made of outlines, with the words still there for a reader.
  const svg = (await exportAs(page, "SVG")).toString();
  expect(svg).toContain('aria-label="lol hill"');
  expect(svg).not.toMatch(/<text/);
  const pdf = await getDocument({ data: new Uint8Array(await exportAs(page, "PDF")), verbosity: 0 }).promise;
  const words = (await (await pdf.getPage(1)).getTextContent()).items.map((i: any) => i.str).join(" ");
  expect(words).toContain("lol hill");
});

test("Messy and Shuffle change the look, one word fixed keeps the others, and it stays after a restart", async ({ page }) => {
  await open(page, [text("t1", 0)]);
  await useFont(page);
  const look = async () => (await items(page))[0].hand;
  const first = await look();
  await page.locator("#contextbar").getByRole("button", { name: "Handwriting" }).click();
  const menu = page.locator(".popover.hand-menu");
  await menu.getByLabel("Neat to messy").fill("9");
  await expect.poll(look).toEqual({ ...first, messy: 9 });
  await menu.getByRole("button", { name: "Shuffle" }).click();
  await expect.poll(async () => (await look()).seed).not.toBe(first.seed);
  const shuffled = await look();
  await page.keyboard.press("Escape");

  await page.evaluate(() => (window as any).whitey.ui.editNote("t1"));
  const box = page.locator("#text-editor:focus");
  await box.fill("lol big hill");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await items(page))[0].text).toBe("lol big hill");
  const longer = await look();
  expect(longer).toMatchObject({ seed: shuffled.seed, messy: 9 });
  expect(longer.words).toHaveLength(3);
  await expect(page.locator(".save-state")).toHaveText("Saved");

  await page.reload();
  await expect.poll(look).toEqual(longer);
  await expect.poll(() => page.evaluate(() => {
    const w = (window as any).whitey;
    return !!w.fonts.handOf(w.editor.items[0]);
  })).toBe(true);
});

test("changing a letter later updates the text on the board, in one undo step", async ({ page }) => {
  await open(page, [text("t1", 0), text("t2", 100)]);
  await useFont(page);
  const old = (await items(page))[0].font;
  await page.evaluate(() => (window as any).whitey.openPreferences("fonts"));
  await page.getByRole("button", { name: "Edit My hand" }).click();
  await char(page, "o").click();
  await expect(page.locator(".hw-undo")).toBeEnabled();
  await page.locator(".hw-clear").click();
  await expect(char(page, "o")).not.toHaveClass(/written/);
  await stroke(page, [0.4, 0.5], [0.6, 0.5], [0.5, 0.7], [0.4, 0.5]);
  await page.locator(".hw-save").click();
  await expect.poll(async () => (await items(page))[0].font).not.toBe(old);
  const [t1, t2] = await items(page);
  expect(t2).not.toHaveProperty("font");
  await expect.poll(() => library(page)).toEqual([{ file: t1.font, name: "My hand", hand: true, was: [old] }]);
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window as any).whitey.editor.undo());
  expect((await items(page))[0].font).toBe(old);
});

test("text with an earlier version of a font keeps it in a speech bubble, and a copy of it adds nothing to the list", async ({ page }) => {
  await open(page, [text("t1", 0), text("t2", 100)]);
  await useFont(page);
  const old = (await items(page))[0].font;
  await page.evaluate(() => (window as any).whitey.openPreferences("fonts"));
  await page.getByRole("button", { name: "Edit My hand" }).click();
  await char(page, "o").click();
  await page.locator(".hw-clear").click();
  await stroke(page, [0.4, 0.5], [0.6, 0.5], [0.5, 0.7], [0.4, 0.5]);
  await page.locator(".hw-save").click();
  await expect.poll(async () => (await items(page))[0].font).not.toBe(old);
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window as any).whitey.editor.undo());
  const list = await library(page);

  await select(page, "t1");
  await page.locator("#contextbar").getByText("Lettering", { exact: true }).click();
  await expect(page.locator(".letter-dialog .face option:checked")).toHaveText("My hand (as it was)");
  await page.getByRole("button", { name: "Apply lettering", exact: true }).click();
  expect((await items(page))[0]).toMatchObject({ font: old, fontName: "My hand", letter: {} });

  await page.evaluate(() => (window as any).whitey.saveCopy());
  await expect(page.locator(".toast-msg").last()).toContainText("Saved a copy as whiteboard.whitey");
  const copy = await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.files")!)["whiteboard.whitey"]);
  const pick = page.waitForEvent("filechooser");
  await page.evaluate(() => void (window as any).whitey.openBoard());
  await (await pick).setFiles({ name: "Story.whitey", mimeType: "application/json", buffer: Buffer.from(copy) });
  await expect(page.locator(".toast-msg", { hasText: "Opened Story.whitey in a new tab" })).toBeVisible();
  expect((await items(page))[0].font).toBe(old);
  expect(await library(page)).toEqual(list);
});

test("a board full of handwriting is drawn from pictures, which follow its color", async ({ page }) => {
  await open(page, [text("t1", 0)]);
  await useFont(page);
  const pan = () => page.evaluate(async () => {
    const { editor: ed, renderer } = (window as any).whitey;
    let fills = 0;
    const fill = CanvasRenderingContext2D.prototype.fill;
    CanvasRenderingContext2D.prototype.fill = function (...a: any[]) {
      if (this.canvas === renderer.mainCtx.canvas) fills++;
      return (fill as any).apply(this, a);
    };
    for (let i = 0; i < 40; i++) {
      fills = 0;
      ed.setView({ x: -100 + (i % 2), y: -200, zoom: 1 });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    }
    CanvasRenderingContext2D.prototype.fill = fill;
    // The darkest ink, in reddish pixels of the last box.
    const c = renderer.mainCtx, box = ed.items.at(-1);
    const d = c.getImageData(box.x + 100, box.y + 200, box.w, 60).data;
    let red = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 90) red++;
    return { fills, red };
  });
  await page.evaluate(() => {
    const { editor: ed, renderer } = (window as any).whitey;
    const t = ed.items[0];
    // Duplicated boxes share one look; these have a width each.
    ed.commit(Array.from({ length: 6 }, (_, i) => renderer.fitText({ ...t, id: `b${i}`, y: i * 60, text: "hello hill hi ".repeat(20), w: 900 - i * 40, fontSize: 14 })), "fill");
  });
  const before = await pan();
  expect(before.fills).toBeLessThan(120); // about 200 if every letter were filled
  expect(before.red).toBe(0);
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.commit(ed.items.map((i: any) => ({ ...i, color: "#e00000" })), "color");
  });
  expect((await pan()).red).toBeGreaterThan(20);
});

test("on a phone, a closed window keeps the letters, and other characters can be added", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await open(page, [], true);
  const start = () => page.evaluate(() => void (window as any).whitey.makeHandwriting());
  await start();
  // Save font is fully in view, without scrolling.
  expect(await page.locator("dialog[open]").evaluate((d) => d.scrollHeight - d.clientHeight)).toBe(0);
  await stroke(page, [0.5, 0.45], [0.5, 0.7]);
  await expect(char(page, "a")).toHaveClass(/written/);
  await page.locator(".hw-close").click();
  await expect(page.locator(".toast-msg", { hasText: "Your letters are kept" })).toBeVisible();
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
  await start();
  await expect(char(page, "a")).toHaveClass(/written/);

  await page.getByRole("tab", { name: /Extras/ }).click();
  await page.locator(".hw-other").fill("ж");
  await page.locator(".hw-other").press("Enter");
  await expect(page.locator(".hw-now strong")).toHaveText("ж");
  await stroke(page, [0.4, 0.45], [0.6, 0.7]);
  await expect(char(page, "ж")).toHaveClass(/written/);
  const sizes = await page.locator(".handwriting").evaluate((d) => [d.scrollWidth, d.clientWidth, d.getBoundingClientRect().bottom, innerHeight]);
  expect(sizes[0]).toBeLessThanOrEqual(sizes[1]);
  expect(sizes[2]).toBeLessThanOrEqual(sizes[3]);
});

test("on a phone on its side, Save font needs no scrolling, and scrolling over the slider doesn't move it", async ({ browser }) => {
  const phone = await browser.newContext({ viewport: { width: 830, height: 360 }, hasTouch: true, isMobile: true });
  const page = await phone.newPage();
  await open(page, [], true);
  await page.evaluate(() => void (window as any).whitey.makeHandwriting());
  for (const part of [".hw-name", ".hw-save", ".hw-next", ".hw-pad"]) await expect(page.locator(part)).toBeInViewport({ ratio: 1 });

  const dialog = page.locator("dialog[open]"), thick = page.locator(".hw-thick");
  await dialog.evaluate((d) => (d.scrollTop = 1000));
  const top = await dialog.evaluate((d) => d.scrollTop);
  const before = await thick.inputValue();
  const r = (await thick.boundingBox())!;
  const touch = await phone.newCDPSession(page);
  const x = r.x + r.width - 8, y = r.y + r.height / 2;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + i * 10 > 355 ? 355 : y + i * 10 }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => dialog.evaluate((d) => d.scrollTop)).toBeLessThan(top);
  await expect(thick).toHaveValue(before);
  await phone.close();
});

test("a shaky mouse is steadied, and a line that leaves the pad stays on it", async ({ page }) => {
  await open(page);
  await page.evaluate(() => void (window as any).whitey.makeHandwriting());
  await expect(page.locator(".hw-now strong")).toHaveText("a");
  const written = (c: string) => page.evaluate((ch) => {
    const d = JSON.parse(localStorage.getItem("whitey.handwriting.")!);
    const points: number[] = d.chars.find((e: any) => e[0] === ch)[1][0][0].points;
    return { xs: points.filter((_, i) => i % 3 === 0), ys: points.filter((_, i) => i % 3 === 1) };
  }, c);
  const r = (await page.locator(".hw-pad").boundingBox())!;
  const perUnit = 1260 / r.height;
  // Along a level line, 3 pixels up and down at every step.
  await page.mouse.move(r.x + 100, r.y + 150);
  await page.mouse.down();
  for (let i = 1; i <= 60; i++) await page.mouse.move(r.x + 100 + i * 4, r.y + 150 + (i % 2 ? 3 : -3));
  await page.mouse.up();
  const { ys } = await written("a");
  const inside = ys.slice(3, -3);
  expect((Math.max(...inside) - Math.min(...inside)) / perUnit).toBeLessThan(3);

  await page.locator(".hw-next").click();
  await stroke(page, [0.5, 0.5], [2, 0.5]);
  const { xs } = await written("b");
  expect(Math.max(...xs)).toBeLessThan((r.width / 2 + 3) * perUnit); // give or take the border
});

test("a board copy takes the handwriting to a fresh device, where it can be changed", async ({ page, browser }) => {
  await open(page, [text("t1", 0)]);
  await useFont(page);
  await page.evaluate(() => (window as any).whitey.saveCopy());
  await expect(page.locator(".toast-msg").last()).toContainText("Saved a copy as whiteboard.whitey");
  const copy = await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.files")!)["whiteboard.whitey"]);
  const device = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const fresh = await device.newPage();
  await open(fresh);
  const pick = fresh.waitForEvent("filechooser");
  await fresh.evaluate(() => void (window as any).whitey.openBoard());
  await (await pick).setFiles({ name: "Story.whitey", mimeType: "application/json", buffer: Buffer.from(copy) });
  await expect(fresh.locator(".toast-msg", { hasText: "Opened Story.whitey in a new tab" })).toBeVisible();
  expect((await items(fresh))[0]).toEqual((await items(page))[0]);
  await expect.poll(() => library(fresh)).toEqual(await library(page));
  await fresh.evaluate(() => (window as any).whitey.openPreferences("fonts"));
  await fresh.getByRole("button", { name: "Edit My hand" }).click();
  await expect(fresh.locator('.hw-chars button[data-char="l"]')).toHaveClass(/written/);
  await device.close();
});

test("an exported font works outside Whitey, and Whitey can take it back", async ({ page, browser }) => {
  await open(page, [text("t1", 0)]);
  await useFont(page);
  await page.evaluate(() => (window as any).whitey.openPreferences("fonts"));
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export My hand for other apps" }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe("My hand.ttf");
  await expect(page.locator(".toast-msg", { hasText: "Saved My hand.ttf" })).toBeVisible();
  const path = await saved.path();

  // An ordinary web page: "ll" shows two different l's of the same width.
  const other = await browser.newPage();
  const seen = await other.evaluate(async (b64) => {
    const face = new FontFace("Mine", `url(data:font/ttf;base64,${b64})`);
    document.fonts.add(await face.load());
    const draw = (s: string) => {
      const c = document.createElement("canvas").getContext("2d")!;
      c.font = "100px Mine";
      c.fillText(s, 0, 100);
      const w = Math.round(c.measureText("l").width);
      const cut = (x: number) => [...c.getImageData(x, 0, w, 150).data].filter((_, i) => i % 4 === 3).map((v) => (v > 127 ? 1 : 0)).join("");
      return { first: cut(0), second: cut(w), width: c.measureText(s).width, one: c.measureText("l").width };
    };
    return draw("ll");
  }, readFileSync(path).toString("base64"));
  expect(seen.first).toContain("1");
  expect(seen.second).not.toBe(seen.first);
  // Some computers round each letter to a whole pixel; the unit tests check the exact widths.
  expect(Math.abs(seen.width - 2 * seen.one)).toBeLessThanOrEqual(1);

  await open(other);
  await other.evaluate(() => (window as any).whitey.openPreferences("fonts"));
  const pick = other.waitForEvent("filechooser");
  await other.getByRole("button", { name: "Add a font file…" }).click();
  await (await pick).setFiles({ name: "My hand.ttf", mimeType: "font/ttf", buffer: readFileSync(path) });
  await expect(other.getByRole("button", { name: "Edit My hand" })).toBeVisible();
  await other.close();
});

test("some words in a handwriting font get their own color, weight and highlight, also in a picture", async ({ page }) => {
  await open(page, [text("t1", 0)]);
  await useFont(page);
  await page.evaluate(() => (window as any).whitey.ui.editNote("t1"));
  await expect(page.locator("#text-editor")).toBeFocused();
  await page.keyboard.press("Control+Home");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Control+b");
  const bar = page.locator("#contextbar");
  await bar.locator(".text-color").click();
  await page.locator('[data-text-color="#d9435a"]').click();
  await bar.getByRole("button", { name: "Highlight" }).click();
  await page.locator('[data-text-highlight="#ffe45c"]').click();
  await page.keyboard.press("Escape");
  const [t] = await items(page);
  expect(t.marks).toEqual([{ from: 0, to: 3, bold: true, color: "#d9435a", back: "#ffe45c" }]);
  // On the board: the highlight, the red letters on it, and the other word in the box's own color.
  const seen = await page.evaluate(() => {
    const { editor, renderer } = (window as any).whitey;
    const t = editor.items[0];
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(t.w * 4);
    canvas.height = Math.ceil(t.h * 4);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(4, 0, 0, 4, -t.x * 4, -t.y * 4);
    renderer.drawItemsAt(ctx, [t], 4);
    const { data, width } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const found: Record<string, number[]> = {};
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 255) continue;
      const hex = "#" + [data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("");
      if (["#d9435a", "#ffe45c", t.color].includes(hex)) (found[hex] ??= []).push((i / 4) % width);
    }
    return Object.fromEntries(Object.entries(found).map(([hex, xs]) => [hex, [Math.min(...xs), Math.max(...xs)]]));
  });
  expect(Object.keys(seen).sort()).toEqual(["#d9435a", "#ffe45c", t.color].sort());
  expect(seen["#d9435a"][1]).toBeLessThan(seen[t.color][0]);
  const svg = (await exportAs(page, "SVG")).toString();
  expect(svg).toMatch(/<rect [^>]*fill="#ffe45c"\/>.*<path [^>]*fill="#d9435a" stroke="#d9435a"/s);
});
