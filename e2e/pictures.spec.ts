import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { GifWriter } from "../src/model/gif";
import { DOC_VERSION } from "../src/model/types";

// Study covers, SVG drawings and playing GIFs.

const board = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as any[]);
const bar = (p: Page, name: string) => p.locator("#contextbar").getByRole("button", { name, exact: true });
const pixel = (p: Page, x: number, y: number) => p.evaluate(([x, y]) => (window as any).whitey.renderer.pixelAt(x, y) as string, [x, y]);
const COVER = "#f4c95d", RED = "#ff0000", BLUE = "#0000ff";

async function start(page: Page, { mobile = false } = {}) {
  if (mobile) await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(({ mobile, version }) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version, items: [], view: { x: 0, y: 0, zoom: 1 } }));
  }, { mobile, version: DOC_VERSION });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}
/** Choose a file with the Picture tool, as she would. */
async function add(page: Page, name: string, mimeType: string, buffer: Buffer) {
  const chooser = page.waitForEvent("filechooser");
  await page.evaluate(() => (window as any).whitey.clipboard.pickPictures({ x: 400, y: 400 }));
  await (await chooser).setFiles({ name, mimeType, buffer });
}
const svg = (inside: string, attrs = 'width="200" height="100"') => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${attrs}>${inside}</svg>`);
/** A blue square that covers a red picture's left half. */
const halves = svg(`<rect width="200" height="100" fill="${RED}"/><rect width="100" height="100" fill="${BLUE}"/>`);
function gif(colors: string[], delay: number) {
  const g = new GifWriter(80, 60, [RED, BLUE]);
  for (const c of colors) g.add(new Uint8ClampedArray(80 * 60 * 4).map((_, i) => (i % 4 === 3 ? 255 : parseInt(c.slice(1 + 2 * (i % 4), 3 + 2 * (i % 4)), 16))), delay);
  return Buffer.from(g.finish());
}
/** The picture where it was put, at a known size: 300 to 500 across, 350 to 450 down. */
async function place(page: Page) {
  await expect.poll(async () => (await board(page)).length).toBe(1);
  await page.evaluate(() => {
    const e = (window as any).whitey.editor;
    e.commit([{ ...e.items[0], id: "pic", x: 300, y: 350, w: 200, h: 100 }], "Place", []);
  });
}
const select = (p: Page, ids: string[]) => p.evaluate((ids) => {
  const e = (window as any).whitey.editor;
  e.setTool("lasso");
  e.select(ids);
}, ids);

test("an SVG becomes a sharp picture at its own size", async ({ page }) => {
  await start(page);
  await add(page, "two halves.svg", "image/svg+xml", halves);
  await expect.poll(() => board(page)).toMatchObject([{ type: "image", w: 200, h: 100, src: expect.stringMatching(/\.png$/) }]);
  await expect.poll(() => pixel(page, 350, 400)).toBe(BLUE);
  await expect.poll(() => pixel(page, 450, 400)).toBe(RED);
  const size = await page.evaluate(() => { const w = (window as any).whitey; const b = w.assets.bitmap(w.editor.items[0].src); return [b.width, b.height]; });
  expect(size).toEqual([1024, 512]);
});

test("SVG sizes: only a view box, millimeters, a small icon, and a file without a type", async ({ page }) => {
  await start(page);
  const sizes: number[][] = [];
  for (const [name, type, attrs] of [["a.svg", "image/svg+xml", 'viewBox="10 10 400 200"'], ["b.svg", "image/svg+xml", 'width="50.8mm" viewBox="0 0 2 1"'], ["c.svg", "image/svg+xml", 'width="24" height="24"'], ["d.SVG", "", 'width="100%" viewBox="0 0 300 200"']]) {
    sizes.push(await page.evaluate(async ([name, type, text]) => {
      const { shown } = await (window as any).whitey.assets.add(new File([text], name, { type }));
      return [Math.round(shown.width), Math.round(shown.height)];
    }, [name, type, svg('<circle r="5"/>', attrs).toString()]));
  }
  expect(sizes).toEqual([[400, 200], [192, 96], [160, 160], [300, 200]]);
});

test("an SVG can't run code or load anything, and one that would freeze Whitey is refused", async ({ page }) => {
  await start(page);
  const asked: string[] = [];
  await page.route("**/leak*", (r) => { asked.push(r.request().url()); return r.abort(); });
  await add(page, "sly.svg", "image/svg+xml", svg(`<script>document.title="ran";window.ran=1</script><image href="http://localhost:4173/leak.png" width="9" height="9"/>
    <style>@import url(http://localhost:4173/leak.css);</style><rect width="200" height="100" fill="${BLUE}" onload="window.ran=1"/>
    <foreignObject width="50" height="50"><div xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="window.ran=1"/><iframe src="http://localhost:4173/leak.html"/></div></foreignObject>`));
  await expect.poll(() => pixel(page, 450, 400)).toBe(BLUE);
  expect(await page.evaluate(() => [(window as any).ran, document.title === "ran"])).toEqual([undefined, false]);
  expect(asked).toEqual([]);

  // Ten uses of ten uses, eight times over: a hundred million circles in 1 KB.
  let bomb = '<g id="a0"><circle r="1"/></g>';
  for (let i = 1; i <= 8; i++) bomb += `<g id="a${i}">${`<use xlink:href="#a${i - 1}"/>`.repeat(10)}</g>`;
  await add(page, "bomb.svg", "image/svg+xml", svg(bomb));
  await expect(page.locator("#toast")).toContainText("could not be drawn");
  await add(page, "broken.svg", "image/svg+xml", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><rect"));
  await expect(page.locator("#toast")).toContainText("could not be drawn");
  // Going around in a circle is only a mistake in a drawing.
  await add(page, "loop.svg", "image/svg+xml", svg('<g id="l"><use xlink:href="#l"/></g><rect width="9" height="9"/>'));
  await expect.poll(async () => (await board(page)).length).toBe(2);
});

for (const mobile of [false, true]) {
  test(`study covers hide a part until it is tapped, ${mobile ? "on a phone" : "on a desktop"}`, async ({ page }) => {
    await start(page, { mobile });
    await add(page, "halves.svg", "image/svg+xml", halves);
    await place(page);
    if (mobile) await page.evaluate(() => { const e = (window as any).whitey.editor; e.commit([{ ...e.items[0], x: 100 }], "Place", []); });
    const x = mobile ? 100 : 300;
    await select(page, ["pic"]);
    await bar(page, "Study").click();
    const canvas = page.getByLabel("Picture to cover");
    await expect(page.getByRole("button", { name: "Remove all" })).toBeDisabled();
    const b = (await canvas.boundingBox())!;
    const at = (u: number, v: number) => [b.x + b.width * u, b.y + b.height * v] as const;
    const drag = async (a: readonly [number, number], z: readonly [number, number]) => {
      await page.mouse.move(...a);
      await page.mouse.down();
      await page.mouse.move(...z, { steps: 4 });
      await page.mouse.up();
    };
    await drag(at(0.4, 0.8), at(0.1, 0.2));
    await drag(at(0.6, 0.2), at(0.9, 0.8));
    await drag(at(0.45, 0.4), at(0.55, 0.6));
    await page.mouse.click(...at(0.5, 0.5));
    await page.screenshot({ path: test.info().outputPath("window.png") });
    await page.locator("#dialog").getByRole("button", { name: "Done" }).click();
    const [pic] = await board(page);
    expect(pic.covers).toHaveLength(2);
    expect(pic.covers[0].x).toBeCloseTo(0.1, 1);
    // The hint makes room for the menu.
    await expect(page.locator("#toast")).toContainText("Tap a cover");
    await bar(page, "Study").click();
    await expect(page.getByRole("button", { name: "Change covers" })).toBeVisible();
    await expect(page.locator("#toast")).not.toContainText("Tap a cover");
    await page.keyboard.press("Escape");

    // A phone moves the board to keep the selection in view.
    await page.evaluate(() => { const e = (window as any).whitey.editor; e.clearSelection(); e.setView({ x: 0, y: 0, zoom: 1 }); });
    const left = [x + 50, 400] as const, right = [x + 150, 400] as const;
    await expect.poll(() => pixel(page, ...left)).toBe(COVER);
    const undo = await page.evaluate(() => (window as any).whitey.editor.items);
    await page.mouse.click(...left);
    await expect.poll(() => pixel(page, ...left)).toBe(BLUE);
    expect(await pixel(page, ...right)).toBe(COVER);
    await page.mouse.click(...left);
    await expect.poll(() => pixel(page, ...left)).toBe(COVER);
    // Looking isn't a change to the board, and doesn't select the picture.
    expect(await page.evaluate(() => (window as any).whitey.editor.items)).toEqual(undo);
    await expect(page.locator("#contextbar")).toBeHidden();

    await select(page, ["pic"]);
    await bar(page, "Study").click();
    await page.getByRole("button", { name: "Show all" }).click();
    await expect.poll(() => pixel(page, ...right)).toBe(RED);
    await bar(page, "Study").click();
    await page.getByRole("button", { name: "Cover all" }).click();
    await expect.poll(() => pixel(page, ...right)).toBe(COVER);
  });
}

test("a drag on a cover moves the picture, and the hand and Present can tap covers", async ({ page }) => {
  await start(page);
  await add(page, "halves.svg", "image/svg+xml", halves);
  await place(page);
  await page.evaluate(() => {
    const e = (window as any).whitey.editor;
    e.commit([{ ...e.items[0], opacity: 0.5, covers: [{ x: 0, y: 0, w: 0.5, h: 1 }] }], "Cover", []);
    e.setTool("lasso");
  });
  // See-through pictures don't let the answer through.
  await expect.poll(() => pixel(page, 350, 400)).toBe(COVER);
  await page.mouse.move(350, 400);
  await page.mouse.down();
  await page.mouse.move(380, 460, { steps: 5 });
  await page.mouse.up();
  expect((await board(page))[0]).toMatchObject({ x: expect.closeTo(330, 0), y: expect.closeTo(410, 0) });
  await expect.poll(() => pixel(page, 380, 460)).toBe(COVER);
  await page.keyboard.press("Control+z");
  await page.evaluate(() => (window as any).whitey.editor.setTool("hand"));
  await page.mouse.click(350, 400);
  await expect.poll(() => pixel(page, 350, 400)).not.toBe(COVER);
  await page.evaluate(() => (window as any).whitey.presenter.start());
  await page.waitForTimeout(800); // It glides to its first view.
  const [px, py] = await page.evaluate(() => { const { x, y, zoom } = (window as any).whitey.editor.view; return [(350 - x) * zoom, (400 - y) * zoom]; });
  await page.mouse.click(px, py);
  await expect.poll(() => pixel(page, px, py)).toBe(COVER);
  await page.evaluate(() => (window as any).whitey.presenter.stop());
  await page.waitForTimeout(800);
  await page.evaluate(() => { const e = (window as any).whitey.editor; e.setView({ x: 0, y: 0, zoom: 1 }); });
  // With the pen, a tap still draws.
  await page.evaluate(() => (window as any).whitey.editor.setTool("pen"));
  await page.mouse.click(350, 400);
  expect(await board(page)).toHaveLength(2);
  // Everything is covered again the next time, and an SVG export has no answers in it.
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect.poll(() => pixel(page, 330, 380)).toBe(COVER);
  await page.keyboard.press("Control+Shift+E");
  await page.getByRole("radio", { name: "SVG" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export SVG" }).click();
  const text = await readFile((await (await download).path())!, "utf8");
  expect(text.match(/<image/g)).toHaveLength(1);
  const src = (await board(page))[0].src;
  const stored = await page.evaluate(async (n) => (await (window as any).whitey.assets.exportAssets([n])).assets[n] as string, src);
  expect(text).not.toContain(stored.slice(0, 400));
});

test("a GIF plays, stops for good, and waits while something is drawn", async ({ page }) => {
  await start(page);
  await add(page, "blink.gif", "image/gif", gif([RED, BLUE], 12));
  await place(page);
  await expect.poll(() => pixel(page, 400, 400), { intervals: [30] }).toBe(BLUE);
  await expect.poll(() => pixel(page, 400, 400), { intervals: [30] }).toBe(RED);
  // Only the part with the GIF is painted again.
  const outside = await page.evaluate(async () => {
    const r = (window as any).whitey.renderer, ctx = r.mainCtx as CanvasRenderingContext2D;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#00ff00";
    ctx.fillRect(700, 500, 20, 20);
    await new Promise((d) => setTimeout(d, 500));
    return [...ctx.getImageData(710, 510, 1, 1).data];
  });
  expect(outside).toEqual([0, 255, 0, 255]);

  const changes = () => page.evaluate(async () => {
    const r = (window as any).whitey.renderer;
    const seen = new Set<string>();
    for (let t = performance.now(); performance.now() - t < 500;) {
      seen.add(r.pixelAt(400, 400));
      await new Promise((d) => setTimeout(d, 30));
    }
    return seen.size;
  });
  expect(await changes()).toBe(2);
  await page.evaluate(() => (window as any).whitey.editor.setTool("pen"));
  await page.mouse.move(700, 200);
  await page.mouse.down();
  await page.mouse.move(760, 240, { steps: 3 });
  await page.waitForTimeout(150);
  expect(await changes()).toBe(1);
  await page.mouse.up();
  await expect.poll(changes).toBe(2);
  // Windows says the page is still visible while its window is minimized.
  await page.evaluate(() => ((window as any).whitey.minimized = true));
  await page.waitForTimeout(150);
  expect(await changes()).toBe(1);
  await page.evaluate(() => ((window as any).whitey.minimized = false));
  await expect.poll(changes).toBe(2);

  await select(page, ["pic"]);
  await bar(page, "Stop").click();
  expect((await board(page))[0].still).toBe(true);
  await expect.poll(() => pixel(page, 400, 400)).toBe(RED);
  expect(await changes()).toBe(1);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect.poll(() => pixel(page, 400, 400)).toBe(RED);
  expect(await changes()).toBe(1);
  await select(page, ["pic"]);
  await bar(page, "Play").click();
  await expect.poll(changes).toBe(2);
  expect((await board(page))[0].still).toBeUndefined();
  // Off screen, it stops.
  await page.evaluate(() => { const e = (window as any).whitey.editor; e.setView({ x: 5000, y: 0, zoom: 1 }); });
  await expect.poll(() => page.evaluate(() => (window as any).whitey.renderer.gifs.films.size)).toBe(0);
});

test("the part painted for a GIF looks like the whole board painted at once", async ({ page }) => {
  await start(page);
  await add(page, "blink.gif", "image/gif", gif([RED, BLUE], 12));
  await place(page);
  await page.evaluate(() => {
    const e = (window as any).whitey.editor, pic = e.items[0], { x, y, w, h } = pic;
    const line = (id: string, more = {}) => ({ id, type: "stroke", color: "#26262e", width: 5, pressure: true, points: [x - 60, y + 20, 0.4, x + w / 2, y + h / 2, 0.8, x + w + 60, y + 30, 0.5], ...more });
    const shape = (id: string, more = {}) => ({ id, type: "shape", kind: "rect", x1: x - 40, y1: y - 40, x2: x + 60, y2: y + 60, color: "#2e7bd6", width: 3, fill: false, ...more });
    e.commit([shape("under", { paint: "#a5d8ff" }), { ...pic, rot: 0.2, opacity: 0.8 }, line("pen"), line("marker", { highlight: true, color: "#ffd54a", width: 24 }), shape("sketch", { sketch: 77, link: "https://example.com/" }),
      { id: "note", type: "note", x: x + w - 50, y: y + h - 50, w: 120, h: 90, text: "On top", color: "#ffe45c", fontSize: 18 },
      { id: "words", type: "text", x: x + 20, y: y + h - 40, w: 160, h: 30, text: "Words", color: "#333333", fontSize: 24 }], "mix", []);
    e.setView({ ...e.view, zoom: 1.3 });
  });
  const layer = page.locator("#gif-parts");
  await expect(layer).toBeVisible();
  // A window that counts as minimized holds the GIF still.
  await page.evaluate(() => ((window as any).whitey.minimized = true));
  await page.waitForTimeout(200);
  const parts = await page.screenshot();
  await page.evaluate(() => { const r = (window as any).whitey.renderer; r.mainDirty = true; r.schedule(); });
  await expect(layer).toBeHidden();
  const whole = await page.screenshot();
  // Cutting out the part moves the smooth edges of lines by a hair, so only clear differences count.
  const off = await page.evaluate(async (shots) => {
    const [a, b] = await Promise.all(shots.map(async (shot) => {
      const picture = await createImageBitmap(await (await fetch("data:image/png;base64," + shot)).blob());
      const c = new OffscreenCanvas(picture.width, picture.height).getContext("2d")!;
      c.drawImage(picture, 0, 0);
      return c.getImageData(0, 0, picture.width, picture.height).data;
    }));
    return a.reduce((n, v, k) => n + Number(Math.abs(v - b[k]) > 40), 0);
  }, [parts.toString("base64"), whole.toString("base64")]);
  expect(off).toBeLessThan(200);

  // Shadows and brushes keep their pictures on the graphics chip, so there the main canvas is painted.
  await page.evaluate(() => {
    const w = (window as any).whitey;
    w.minimized = false;
    w.editor.commit(w.editor.items.map((it: any) => (it.id === "under" ? { ...it, shadow: true } : it)), "shadow", []);
  });
  await expect.poll(() => pixel(page, 550, 560), { intervals: [30] }).not.toBe(await pixel(page, 550, 560));
  await expect(layer).toBeHidden();
});

test("a GIF holds still when the device asks for less motion, until she taps Play", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await start(page);
  await add(page, "blink.gif", "image/gif", gif([RED, BLUE], 8));
  await place(page);
  await page.waitForTimeout(400);
  expect(await pixel(page, 400, 400)).toBe(RED);
  await select(page, ["pic"]);
  await bar(page, "Play").click();
  await expect.poll(() => pixel(page, 400, 400), { intervals: [30] }).toBe(BLUE);
  await expect(bar(page, "Stop")).toBeVisible();
});

test("a GIF with one picture has no Play button", async ({ page }) => {
  await start(page);
  await add(page, "one.gif", "image/gif", gif([RED], 8));
  await place(page);
  await expect.poll(() => pixel(page, 400, 400)).toBe(RED);
  await select(page, ["pic"]);
  await expect(bar(page, "Crop")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).whitey.renderer.gifs.films.size)).toBe(0);
  await expect(bar(page, "Stop")).toBeHidden();
  await expect(bar(page, "Play")).toBeHidden();
});
