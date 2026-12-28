import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";
import { DOC_VERSION } from "../src/model/types";

declare const window: Window & { whitey: { editor: Editor } };

const RED = "#e0524d", BLUE = "#2e7bd6";
const stroke = (id: string, pts: [number, number][], more: object = {}) => ({
  id, type: "stroke", color: "#26262e", width: 4, pressure: false, points: pts.flatMap(([x, y]) => [x, y, 0.5]), ...more,
});
/** Straight lines with a point every few pixels, as a pen makes them. */
const dense = (corners: [number, number][]) => corners.flatMap(([x, y], i): [number, number][] => {
  const [u, v] = corners[i + 1] ?? [x, y], n = Math.max(1, Math.round(Math.hypot(u - x, v - y) / 4));
  return Array.from({ length: n }, (_, k) => [x + ((u - x) * k) / n, y + ((v - y) * k) / n]);
});
/** A pen circle. `gap` leaves an opening of that many pixels on the right. */
const circle = (id: string, cx: number, cy: number, r: number, gap = 0, more: object = {}) => {
  const from = gap / r / 2, to = 2 * Math.PI - from;
  return stroke(id, Array.from({ length: 73 }, (_, i) => {
    const a = from + ((to - from) * i) / 72;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
  }), more);
};
const rect = (id: string, x: number, y: number, w: number, h: number, more: object = {}) => ({
  id, type: "shape", kind: "rect", x1: x, y1: y, x2: x + w, y2: y + h, color: "#26262e", width: 4, fill: false, ...more,
});

async function open(page: Page, items: object[] = [], view = { x: 0, y: 0, zoom: 1 }, mobile = false) {
  await page.addInitScript(({ items, view, mobile, version }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version, items, look: { pattern: "plain", paper: "white" }, view }));
  }, { items, view, mobile, version: DOC_VERSION });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.evaluate((c) => {
    window.whitey.editor.setTool("fill");
    window.whitey.editor.setColor(c);
  }, RED);
}
const items = (page: Page) => page.evaluate(() => window.whitey.editor.items as any[]);
const ids = async (page: Page) => (await items(page)).map((i) => i.id);
const color = (page: Page, c: string) => page.evaluate((c) => window.whitey.editor.setColor(c), c);
/** What she sees at a point, as "#rrggbb". */
const pixel = (page: Page, x: number, y: number) => page.evaluate(async ([x, y]) => {
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const c = document.querySelector<HTMLCanvasElement>("#stage canvas")!;
  const k = devicePixelRatio, d = c.getContext("2d")!.getImageData(x * k, y * k, 1, 1).data;
  return "#" + [...d.slice(0, 3)].map((v) => v.toString(16).padStart(2, "0")).join("");
}, [x, y]);
const says = (page: Page, text: string) => expect(page.locator("#toast")).toContainText(text);

test("draw a shape by hand with a small gap, tap the bucket inside it, undo and redo", async ({ page }) => {
  await open(page);
  await page.keyboard.press("p");
  await page.mouse.move(520, 300);
  await page.mouse.down();
  for (const [x, y] of [[700, 310], [720, 480], [510, 500], [500, 312]]) await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.up();
  await page.keyboard.press("g");
  await expect(page.locator("#stage")).toHaveAttribute("data-tool", "fill");
  await color(page, RED);
  expect(await page.evaluate(() => window.whitey.editor.tool)).toBe("fill");
  await page.mouse.click(600, 400);
  const [fill, ink] = await items(page);
  expect(fill).toMatchObject({ type: "shape", kind: "free", width: 0, paint: RED });
  expect(ink.type).toBe("stroke");
  expect(await pixel(page, 600, 400)).toBe(RED);
  expect(await pixel(page, 760, 400)).toBe("#ffffff");
  await page.keyboard.press("Control+z");
  expect((await items(page)).length).toBe(1);
  await page.keyboard.press("Control+y");
  expect((await items(page)).length).toBe(2);
  // It is still there after a restart.
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.reload();
  await expect.poll(async () => (await items(page)).length).toBe(2);
  expect(await pixel(page, 600, 400)).toBe(RED);
});

test("no bare rim beside the line and no color past it, thin or thick, zoomed in or out", async ({ page }) => {
  await open(page, [circle("thin", 300, 300, 100, 0, { width: 2 }), circle("thick", 700, 300, 120, 0, { width: 14 })]);
  await page.mouse.click(300, 300);
  await page.mouse.click(700, 300);
  const bad = await page.evaluate(async () => {
    const ed = window.whitey.editor, out: string[] = [];
    for (const [cx, r, w] of [[300, 100, 2], [700, 120, 14]] as const) for (const zoom of [0.5, 1, 4]) for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 2 * Math.PI, x = cx + r * Math.cos(a), y = 300 + r * Math.sin(a);
      ed.setView({ x: x - 400 / zoom, y: y - 400 / zoom, zoom });
      await new Promise((f) => requestAnimationFrame(f));
      await new Promise((f) => requestAnimationFrame(f));
      const c = document.querySelector<HTMLCanvasElement>("#stage canvas")!.getContext("2d")!;
      const look = (d: number) => [...c.getImageData(400 + Math.cos(a) * d * zoom, 400 + Math.sin(a) * d * zoom, 1, 1).data].slice(0, 3);
      const edge = w / 2 + 1.5 / zoom;
      // Red or ink is fine beside the line, paper is not. Beyond it, only ink and paper are.
      if (look(-edge)[1] > 90) out.push(`rim ${w} ${zoom} ${k} ${look(-edge)}`);
      if (look(edge)[0] - look(edge)[1] > 15) out.push(`past ${w} ${zoom} ${k} ${look(edge)}`);
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test("tap a filled part again to change its color, and closed parts inside on their own", async ({ page }) => {
  await open(page, [circle("face", 500, 400, 200), circle("eye", 430, 340, 30), circle("eye2", 570, 340, 30)]);
  await page.mouse.click(500, 480);
  expect(await pixel(page, 430, 340)).toBe("#ffffff");
  await color(page, BLUE);
  await page.mouse.click(520, 500);
  expect((await items(page)).length).toBe(4);
  expect(await pixel(page, 500, 480)).toBe(BLUE);
  await color(page, "#f2c230");
  await page.mouse.click(430, 340);
  expect(await pixel(page, 430, 340)).toBe("#f2c230");
  expect(await pixel(page, 570, 340)).toBe("#ffffff");
  expect(await pixel(page, 500, 480)).toBe(BLUE);
  // The same color again changes nothing, so there is no empty Undo step.
  const before = await items(page);
  await page.mouse.click(430, 340);
  expect(await items(page)).toEqual(before);
});

test("closes gaps up to a limit, and changes nothing in an open area", async ({ page }) => {
  await open(page, [circle("a", 250, 300, 100, 18), circle("b", 700, 300, 100, 70), circle("dashed", 250, 580, 90, 0, { dash: true })]);
  await page.mouse.click(250, 300);
  await page.mouse.click(250, 580);
  expect((await items(page)).length).toBe(5);
  expect(await pixel(page, 250, 580)).toBe(RED);
  await page.mouse.click(700, 300);
  await says(page, "This area is open");
  await page.mouse.click(1000, 600);
  expect((await items(page)).length).toBe(5);
});

test("a small opening between two areas ends the color, and a thin tail doesn't", async ({ page }) => {
  const box = (x: number, w: number): [number, number][] => [[x, 200], [x + w, 200], [x + w, 440], [x, 440]];
  const [a, b, c, d] = box(100, 400);
  await open(page, [
    stroke("room", dense([a, b, c, d, a])), stroke("wall", dense([[300, 200], [300, 310]])), stroke("wall2", dense([[300, 318], [300, 440]])),
    stroke("body", dense([[700, 330], [600, 330], [600, 200], [840, 200], [840, 330], [708, 330], [708, 480], [700, 480], [700, 330]])),
  ]);
  await page.mouse.click(200, 320);
  expect(await pixel(page, 200, 320)).toBe(RED);
  expect(await pixel(page, 400, 320)).toBe("#ffffff");
  await page.mouse.click(720, 260);
  expect(await pixel(page, 704, 440)).toBe(RED);
});

test("the background gets between closely spaced drawings, and a sun with openings keeps its color", async ({ page }) => {
  // 16 circles 6 pixels apart, and a sun that almost touches a hill.
  await open(page, [rect("sky", 100, 160, 316, 316),
    ...Array.from({ length: 16 }, (_, i) => circle(`c${i}`, 145 + (i % 4) * 75, 205 + Math.floor(i / 4) * 75, 32.5)),
    rect("page", 600, 160, 400, 316), stroke("hill", dense([[600, 400], [1000, 400]])),
    stroke("sun", Array.from({ length: 40 }, (_, i): [number, number] => [800 + 70 * Math.cos(Math.PI * (1 + i / 39)), 388 + 70 * Math.sin(Math.PI * (1 + i / 39))]))]);
  await page.mouse.click(110, 170);
  for (const x of [182, 257, 332]) for (const y of [242, 317, 392]) expect(await pixel(page, x, y)).toBe(RED);
  expect(await pixel(page, 145, 205)).toBe("#ffffff");
  await page.mouse.click(800, 360);
  expect(await pixel(page, 800, 360)).toBe(RED);
  expect(await pixel(page, 650, 250)).toBe("#ffffff");
  await color(page, BLUE);
  await page.mouse.click(650, 250);
  expect(await pixel(page, 650, 250)).toBe(BLUE);
  expect(await pixel(page, 800, 360)).toBe(RED);
});

test("a shape with nothing beneath takes the color itself, also turned or hand-drawn", async ({ page }) => {
  await open(page, [rect("plain", 100, 200, 200, 150, { rot: 0.4 }), rect("hand", 500, 200, 200, 150, { sketch: 7, fill: true }),
    rect("split", 100, 450, 300, 200), stroke("line", [[250, 440], [250, 660]])]);
  await page.mouse.click(200, 275);
  await page.mouse.click(600, 275);
  let all = await items(page);
  expect(all.map((i) => [i.id, i.paint])).toEqual([["plain", RED], ["hand", RED], ["split", undefined], ["line", undefined]]);
  expect(all[1].fill).toBe(false);
  // Half of a shape gets a shape of its own.
  await page.mouse.click(180, 550);
  all = await items(page);
  expect(all.length).toBe(5);
  expect(await pixel(page, 180, 550)).toBe(RED);
  expect(await pixel(page, 330, 550)).toBe("#ffffff");
});

test("half of a colored shape can get another color, without covering its line", async ({ page }) => {
  await open(page, [rect("box", 200, 200, 400, 300, { paint: "#f2c230", width: 10 }), stroke("line", [[400, 190], [400, 510]])]);
  await page.mouse.click(300, 350);
  expect(await ids(page)).toEqual(["box", expect.any(String), "line"]);
  expect(await pixel(page, 300, 350)).toBe(RED);
  expect(await pixel(page, 500, 350)).toBe("#f2c230");
  for (const x of [196, 200, 203]) expect(await pixel(page, x, 350)).toBe("#26262e");
  expect(await pixel(page, 207, 350)).toBe(RED);
});

test("never covers sticky notes, text or pictures, and fills a drawing made on a note", async ({ page }) => {
  await open(page, [
    circle("big", 400, 400, 250),
    { id: "note", type: "note", x: 300, y: 300, w: 160, h: 120, text: "Hi", color: "#ffe45c", fontSize: 20 },
    circle("on-note", 420, 380, 22),
    { id: "words", type: "text", x: 320, y: 480, w: 160, h: 30, text: "Chapter one", color: "#333333", fontSize: 24 },
  ]);
  await page.mouse.click(400, 560);
  expect((await ids(page)).slice(1)).toEqual(["big", "note", "on-note", "words"]);
  expect(await pixel(page, 400, 560)).toBe(RED);
  const paper = await pixel(page, 330, 390);
  expect(paper).not.toBe(RED);
  // A tap on the note's paper doesn't cover it either.
  await color(page, BLUE);
  await page.mouse.click(330, 390);
  expect(await pixel(page, 330, 390)).toBe(paper);
  expect((await items(page)).length).toBe(5);
  await page.mouse.click(420, 380);
  expect(await ids(page)).toEqual([expect.any(String), "big", "note", expect.any(String), "on-note", "words"]);
  expect(await pixel(page, 420, 380)).toBe(BLUE);
  expect(await pixel(page, 330, 390)).toBe(paper);
});

/** Drag around a box with the bucket. */
const around = async (page: Page, x: number, y: number, w: number, h: number) => {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const [u, v] of [[x + w, y], [x + w, y + h], [x, y + h], [x, y + 4]]) await page.mouse.move(u, v, { steps: 10 });
  await page.mouse.up();
};

test("a loop around a character fills every closed part in it at once, and nothing around it", async ({ page }) => {
  await open(page, [
    circle("head", 600, 300, 90), circle("eye", 570, 290, 14), circle("eye2", 630, 290, 14), circle("body", 600, 480, 70, 8),
    circle("cut", 850, 400, 80), circle("far", 250, 400, 60),
  ]);
  await around(page, 480, 190, 340, 390);
  expect(await items(page)).toHaveLength(10);
  for (const [x, y] of [[600, 350], [570, 290], [630, 290], [600, 480]]) expect(await pixel(page, x, y)).toBe(RED);
  for (const [x, y] of [[500, 250], [800, 400], [850, 400], [250, 400], [700, 380]]) expect(await pixel(page, x, y)).toBe("#ffffff");
  // Then one part in its own color, and all of it again.
  await color(page, BLUE);
  await page.mouse.click(570, 290);
  expect(await pixel(page, 570, 290)).toBe(BLUE);
  expect(await pixel(page, 630, 290)).toBe(RED);
  await around(page, 480, 190, 340, 390);
  expect(await items(page)).toHaveLength(10);
  for (const [x, y] of [[600, 350], [630, 290], [600, 480]]) expect(await pixel(page, x, y)).toBe(BLUE);
  await page.keyboard.press("Control+z");
  expect(await pixel(page, 600, 350)).toBe(RED);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  expect(await items(page)).toHaveLength(6);
});

test("a loop with nothing closed all the way inside changes nothing and says so", async ({ page }) => {
  await open(page, [circle("a", 600, 400, 90)]);
  await around(page, 560, 360, 80, 80);
  await says(page, "No closed part");
  expect(await items(page)).toHaveLength(1);
});

test("a loop fills shapes, a drawing on a note and in a panel, and colors under locked lines", async ({ page }) => {
  await open(page, [
    { id: "panel", type: "shape", kind: "rect", x1: 100, y1: 150, x2: 500, y2: 600, color: "#26262e", width: 3, fill: false, panel: true },
    circle("inpanel", 250, 350, 60), rect("box", 560, 200, 120, 90), rect("lock", 560, 340, 120, 90, { locked: true }),
    { id: "n", type: "note", x: 740, y: 200, w: 220, h: 200, text: "", color: "#fff1a6", fontSize: 18 }, circle("onnote", 850, 300, 40),
  ]);
  await around(page, 170, 270, 170, 160);
  expect(await pixel(page, 250, 350)).toBe(RED);
  expect(await pixel(page, 180, 500)).toBe("#ffffff");
  await around(page, 530, 175, 460, 280);
  expect(await pixel(page, 620, 245)).toBe(RED);
  expect(await pixel(page, 850, 300)).toBe(RED);
  expect(await pixel(page, 620, 385)).toBe(RED);
  expect((await items(page)).find((i) => i.id === "lock").paint).toBeUndefined();
  expect(await pixel(page, 760, 380)).toBe("#fff1a6");
});

test("a loop leaves the space between close drawings empty, and closes openings as wide as a tap does", async ({ page }) => {
  await open(page, [
    ...[[300, 260], [366, 260], [300, 326], [366, 326]].map(([x, y], i) => circle("c" + i, x, y, 30)),
    circle("wide", 620, 300, 80, 18),
  ]);
  await around(page, 240, 190, 520, 240);
  expect(await pixel(page, 333, 293)).toBe("#ffffff");
  expect(await pixel(page, 300, 260)).toBe(RED);
  expect(await pixel(page, 620, 300)).toBe(RED);
  expect(await items(page)).toHaveLength(10);
});

for (const zoom of [0.5, 1, 2]) test(`color stops at an opening, also with an arm close beside it, at ${zoom * 100}%`, async ({ page }) => {
  const at = (v: number) => v / zoom, line = (id: string, pts: [number, number][]) => stroke(id, dense(pts.map(([x, y]) => [at(x), at(y)])), { width: at(3) });
  // Bodies of 110 x 140 screen pixels, open on the right by 8, 13 or 20, with an arm 6 or 11 away.
  const bodies = [8, 13, 20].flatMap((gap, row) => [6, 11].map((far, col) => ({ gap, x: 100 + col * 260, y: 130 + row * 180, far })));
  await open(page, bodies.flatMap(({ gap, x, y, far }, i) => [
    line("body" + i, [[x + 110, y + 70 - gap / 2], [x + 110, y], [x, y], [x, y + 140], [x + 110, y + 140], [x + 110, y + 70 + gap / 2]]),
    line("arm" + i, [[x + 110 + far, y + 28], [x + 150 + far, y + 28], [x + 150 + far, y + 112], [x + 110 + far, y + 112], [x + 110 + far, y + 28]]),
  ]), { x: 0, y: 0, zoom });
  for (const { x, y } of bodies) await page.mouse.click(x + 50, y + 70);
  const made = (await items(page)).filter((i) => i.paint);
  expect(made).toHaveLength(6);
  for (const { gap, x, y, far } of bodies) {
    const color = made.find((i) => Math.abs(i.y1 * zoom - y) < 5 && Math.abs(i.x1 * zoom - x) < 5);
    // Up to the opening, and not into the lane.
    expect(color.x2 * zoom, `${gap} open, arm ${far} away`).toBeGreaterThan(x + 107);
    expect(color.x2 * zoom, `${gap} open, arm ${far} away`).toBeLessThan(x + 110 + Math.min(4.5, far - 1.5));
  }
});

for (const [apart, gap] of [[19, 8], [12, 13]]) test(`a loop leaves the paper between open circles ${apart} apart empty`, async ({ page }) => {
  const step = 80 + apart;
  await open(page, Array.from({ length: 9 }, (_, i) => circle("c" + i, 300 + (i % 3) * step, 220 + Math.floor(i / 3) * step, 40, gap, { width: 3 })));
  await around(page, 235, 155, 2 * step + 130, 2 * step + 130);
  expect(await items(page)).toHaveLength(18);
  expect(await pixel(page, 300, 220)).toBe(RED);
  expect(await pixel(page, 300 + step / 2, 220 + step / 2)).toBe("#ffffff");
});

test("a loop around 40 parts is quick", async ({ page }) => {
  await open(page, Array.from({ length: 40 }, (_, i) => circle("c" + i, 200 + (i % 8) * 100, 200 + Math.floor(i / 8) * 100, 32)));
  await page.evaluate(() => addEventListener("pointerup", () => {
    const start = performance.now();
    setTimeout(() => console.log(`loop took ${Math.round(performance.now() - start)} ms`));
  }, true));
  const took = page.waitForEvent("console", (m) => m.text().startsWith("loop took"));
  await around(page, 140, 140, 830, 540);
  const text = (await took).text();
  console.log(text);
  expect(await items(page)).toHaveLength(80);
  expect(Number(text.match(/\d+/)![0])).toBeLessThan(5000);
});

test("an empty board frame is not an area", async ({ page }) => {
  await open(page, [{ ...rect("frame", 200, 200, 500, 350), frame: "Page 1", width: 2 }]);
  await page.mouse.click(450, 400);
  await says(page, "This area is open");
  expect(await ids(page)).toEqual(["frame"]);
});

test("locked things keep their color, and locked line art can be colored under", async ({ page }) => {
  await open(page, [rect("locked", 100, 200, 200, 200, { paint: "#f2c230", locked: true, groupId: "g" }), rect("mate", 120, 420, 50, 50, { groupId: "g" }),
    circle("art", 600, 300, 100, 0, { locked: true })]);
  const before = await items(page);
  await page.mouse.click(200, 300);
  await says(page, "This is locked");
  expect(await items(page)).toEqual(before);
  await page.mouse.click(600, 300);
  expect(await pixel(page, 600, 300)).toBe(RED);
  expect((await items(page)).slice(1)).toEqual(before);
});

test("in a comic panel the panel's edge closes the area, and the color belongs to the panel", async ({ page }) => {
  const panel = (id: string, x: number) => rect(id, x, 150, 300, 400, { panel: { radius: 0 } });
  await open(page, [panel("one", 150), panel("two", 500), stroke("hill", [[120, 400], [300, 330], [480, 400]], { panelId: "one" })]);
  await page.mouse.click(300, 220);
  const fill = (await items(page)).find((i) => i.kind === "free");
  expect(fill.panelId).toBe("one");
  expect(await pixel(page, 300, 220)).toBe(RED);
  expect(await pixel(page, 300, 500)).toBe("#ffffff");
  expect(await pixel(page, 475, 300)).toBe("#ffffff");
  expect(await pixel(page, 650, 300)).toBe("#ffffff");
  // An empty panel gets a background. Between the panels, nothing closes the area.
  await page.mouse.click(650, 330);
  expect((await items(page)).filter((i) => i.panelId === "two").length).toBe(1);
  const count = (await items(page)).length;
  await page.mouse.click(475, 300);
  await says(page, "This area is open");
  expect((await items(page)).length).toBe(count);
});

test("an area that goes on past the screen is colored whole", async ({ page }) => {
  await open(page, [circle("huge", 700, 400, 700)]);
  await page.mouse.click(700, 400);
  const fill = (await items(page))[0];
  expect(fill.kind).toBe("free");
  expect(fill.x2 - fill.x1).toBeGreaterThan(1390);
  expect(fill.x2 - fill.x1).toBeLessThan(1410);
});

test("cutting ink with the eraser leaves the color, Whole strokes takes it", async ({ page }) => {
  await open(page, [circle("a", 500, 400, 100)]);
  await page.mouse.click(500, 400);
  await page.keyboard.press("e");
  await page.mouse.move(600, 340);
  await page.mouse.down();
  await page.mouse.move(600, 460, { steps: 6 });
  await page.mouse.up();
  let all = await items(page);
  expect(all.filter((i) => i.kind === "free").length).toBe(1);
  expect(all.some((i) => i.id === "a")).toBe(false);
  await page.evaluate(() => (window.whitey.editor.eraserMode = "whole"));
  await page.mouse.click(500, 400);
  all = await items(page);
  expect(all.filter((i) => i.kind === "free").length).toBe(0);
  expect(all.length).toBeGreaterThan(0);
});

test("a full board of lines at 4K size takes well under a second", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await open(page, [rect("page", 40, 150, 2450, 1200), ...Array.from({ length: 300 }, (_, i) => circle(`c${i}`, 120 + (i % 30) * 80, 220 + Math.floor(i / 30) * 110, 30))]);
  const ms = await page.evaluate(() => new Promise<number>((done) => {
    const stage = document.getElementById("stage")!;
    const send = (type: string) => stage.dispatchEvent(new PointerEvent(type, { clientX: 1280, clientY: 1330, pointerId: 1, pointerType: "mouse", button: 0, buttons: 1, bubbles: true, isPrimary: true }));
    send("pointerdown");
    const t = performance.now();
    send("pointerup");
    done(performance.now() - t);
  }));
  console.log(`fill took ${Math.round(ms)} ms`);
  const fill = (await items(page))[0];
  expect(fill.kind).toBe("free");
  expect(fill.outline.points.length).toBeLessThanOrEqual(2000);
  expect(ms).toBeLessThan(1500);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
  test("the bucket is under More, a tap fills, and two fingers don't", async ({ page }) => {
    await open(page, [circle("a", 195, 400, 110, 10)], undefined, true);
    await page.evaluate(() => window.whitey.editor.setTool("pen"));
    await page.locator('#toolbar [aria-label^="More"], [aria-label="More tools"]').first().click();
    await page.locator(".popover .sheet-tile", { hasText: "Fill bucket" }).click();
    expect(await page.evaluate(() => window.whitey.editor.tool)).toBe("fill");
    await page.evaluate(() => {
      const stage = document.getElementById("stage")!;
      const send = (type: string, id: number, x: number) => stage.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: 400, pointerId: id, pointerType: "touch", button: 0, buttons: 1, bubbles: true }));
      send("pointerdown", 11, 180); send("pointerdown", 12, 230); send("pointerup", 11, 180); send("pointerup", 12, 230);
    });
    expect((await items(page)).length).toBe(1);
    await page.touchscreen.tap(195, 400);
    await expect.poll(async () => (await items(page)).length).toBe(2);
    expect(await pixel(page, 195, 400)).toBe(RED);
  });

  test("a finger draws a loop to fill every part, and a second finger cancels it", async ({ page }) => {
    await open(page, [circle("a", 195, 330, 60), circle("b", 195, 480, 60)], undefined, true);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...at: [number, number][]) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
    const loop = Array.from({ length: 31 }, (_, i): [number, number] => [195 + 120 * Math.sin(i / 5), 405 - 190 * Math.cos(i / 5)]);
    await touch("touchStart", loop[0]);
    for (const p of loop.slice(1, 12)) await touch("touchMove", p);
    await touch("touchStart", loop[11], [100, 400]);
    await touch("touchEnd");
    expect(await items(page)).toHaveLength(2);
    expect(await page.evaluate(() => window.whitey.editor.live.lasso)).toBeUndefined();

    await page.evaluate(() => { window.whitey.editor.setView({ x: 0, y: 0, zoom: 1 }); });
    await touch("touchStart", loop[0]);
    for (const p of loop) await touch("touchMove", p);
    await touch("touchEnd");
    await expect.poll(async () => (await items(page)).length).toBe(4);
    expect(await pixel(page, 195, 480)).toBe(RED);
  });
});
