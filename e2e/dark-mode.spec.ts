import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Editor } from "../src/editor/editor";
import { contrast } from "../src/model/color";
import { CHALK, NIGHT, isDark } from "../src/model/night";
import { STARTER_THEMES, WHITEY_PALETTE } from "../src/model/palettes";
import { DOC_VERSION } from "../src/model/types";

declare const window: Window & { whitey: { editor: Editor; ui: any } };

const INK = "#26262e", RED = "#d9435a", CREAM = "#f8f5ef";
type P = [number, number];
const stroke = (id: string, x: number, y: number, more: object = {}) => ({
  id, type: "stroke", color: INK, width: 8, pressure: false, points: [x, y, 0.5, x + 60, y, 0.5, x + 120, y, 0.5], ...more,
});
const note = { id: "note", type: "note", x: 700, y: 250, w: 200, h: 160, text: "", color: "#fff1a6", fontSize: 18 };
const painted = { id: "painted", type: "shape", kind: "rect", x1: 950, y1: 250, x2: 1150, y2: 410, color: INK, paint: "#cfe5fb", width: 3, fill: false };

async function open(page: Page, items: object[] = [], { paper = "night", theme = "dark", mobile = false } = {}) {
  await page.addInitScript(({ items, paper, theme, mobile, version }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, theme }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version, items, look: { pattern: "plain", paper }, view: { x: 0, y: 0, zoom: 1 } }));
  }, { items, paper, theme, mobile, version: DOC_VERSION });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
}
const items = (page: Page) => page.evaluate(() => window.whitey.editor.items as any[]);
const colorsOf = async (page: Page) => Object.fromEntries((await items(page)).map((i) => [i.id, i.color]));
const last = async (page: Page) => (await items(page)).at(-1);
const paper = (page: Page) => page.evaluate(() => window.whitey.editor.look.paper);
const isNight = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme === "dark");
async function drag(page: Page, pts: P[]) {
  await page.mouse.move(...pts[0]);
  await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(...p, { steps: 6 });
  await page.mouse.up();
}
/** The board's color at a point, as she sees it. */
const seen = (page: Page, x: number, y: number) => page.evaluate(async ([x, y]) => {
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const board = document.querySelector<HTMLCanvasElement>("#stage canvas")!, k = devicePixelRatio;
  const d = board.getContext("2d")!.getImageData(x * k, y * k, 1, 1).data;
  return "#" + [...d.slice(0, 3)].map((v) => v.toString(16).padStart(2, "0")).join("");
}, [x, y]);
async function pickPaper(page: Page, name: string) {
  await page.evaluate(() => window.whitey.ui.showBackgroundMenu());
  await page.locator(".bg-menu").getByRole("button", { name, exact: true }).click();
}

test("no light board shows while a dark board loads", async ({ page }) => {
  await page.addInitScript(() => {
    // As left by the last start.
    localStorage.setItem("whitey.theme", "dark");
    const seen: string[] = ((window as any).papers = []), fill = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (...box) {
      if (this.canvas.id === "board") seen.push(String(this.fillStyle));
      return fill.apply(this, box);
    };
  });
  await open(page);
  const papers = await page.evaluate(() => (window as any).papers as string[]);
  expect(papers).toContain(NIGHT);
  expect(papers).not.toContain(CREAM);
});

test("the setting turns the menus dark, stays after a restart and never starts white", async ({ page }) => {
  await open(page, [], { theme: "light", paper: "cream" });
  expect(await isNight(page)).toBe(false);
  await page.keyboard.press("Control+Comma");
  await page.getByRole("radio", { name: "Dark", exact: true }).click();
  expect(await isNight(page)).toBe(true);
  const surface = await page.locator(".dlg").first().evaluate((e) => getComputedStyle(e.closest("dialog")!).backgroundColor);
  const [r, g, b] = surface.match(/\d+/g)!.map(Number);
  expect(Math.max(r, g, b)).toBeLessThan(70);
  // The board she already has keeps its paper.
  expect(await paper(page)).toBe("cream");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings")!).theme)).toBe("dark");
  // Only the page itself, before any of the app has loaded.
  await page.route("**/assets/*.js", (route) => route.abort());
  await page.reload();
  expect(await isNight(page)).toBe(true);
  await page.unroute("**/assets/*.js");
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  expect(await isNight(page)).toBe(true);
  await page.keyboard.press("Control+Comma");
  await expect(page.getByRole("radio", { name: "Dark", exact: true })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Light", exact: true }).click();
  expect(await isNight(page)).toBe(false);
});

test("same as device follows the device while Whitey is open", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page, [], { theme: "device", paper: "cream" });
  expect(await isNight(page)).toBe(false);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => isNight(page)).toBe(true);
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => isNight(page)).toBe(false);
});

test("a device in dark mode changes nothing for someone who never chose it", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("New board");
  expect(await isNight(page)).toBe(false);
  expect(await paper(page)).toBe("cream");
});

test("ink is light on Night paper and dark on what lies on it", async ({ page }) => {
  await open(page, [note, painted]);
  expect(await seen(page, 200, 600)).toBe(NIGHT);
  await page.keyboard.press("p");
  await drag(page, [[200, 300], [300, 340], [400, 300]]);
  expect((await last(page)).color).toBe(CHALK);
  await drag(page, [[740, 300], [800, 340], [860, 300]]);
  expect((await last(page)).color).toBe(INK);
  await drag(page, [[980, 300], [1040, 340], [1100, 300]]);
  expect((await last(page)).color).toBe(INK);
  // Colors that can be seen stay exactly as they are.
  await page.evaluate((c) => window.whitey.editor.setColor(c), RED);
  await drag(page, [[200, 500], [300, 540], [400, 500]]);
  expect((await last(page)).color).toBe(RED);
  // Ink is still the color she picked, on this board and on the next one.
  await page.evaluate((c) => window.whitey.editor.setColor(c), INK);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings")!).color)).toBe(INK);
  await page.keyboard.press("r");
  await drag(page, [[200, 600], [320, 680]]);
  expect((await last(page)).color).toBe(CHALK);
});

test("switching paper warns about ink that would vanish, and one undo brings it all back", async ({ page }) => {
  const board = [stroke("ink", 200, 300), stroke("red", 200, 400, { color: RED }), note, stroke("onnote", 740, 330)];
  await open(page, board, { paper: "cream" });
  await pickPaper(page, "Night");
  await expect(page.getByText("One thing is too dark for Night paper")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(await paper(page)).toBe("cream");

  await pickPaper(page, "Night");
  await page.getByRole("button", { name: "Keep the colors" }).click();
  await expect.poll(() => paper(page)).toBe("night");
  expect(await colorsOf(page)).toEqual({ ink: INK, red: RED, note: note.color, onnote: INK });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  expect(await paper(page)).toBe("cream");

  await pickPaper(page, "Night");
  await page.getByRole("button", { name: "Make it light" }).click();
  await expect.poll(() => paper(page)).toBe("night");
  expect(await colorsOf(page)).toEqual({ ink: CHALK, red: RED, note: note.color, onnote: INK });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  expect(await paper(page)).toBe("cream");
  expect(await colorsOf(page)).toEqual({ ink: INK, red: RED, note: note.color, onnote: INK });
  await page.keyboard.press("Control+Shift+z");

  // And back to light paper, where the light ink would vanish.
  await pickPaper(page, "Mint");
  await expect(page.getByText("One thing is too light for Mint paper")).toBeVisible();
  await page.getByRole("button", { name: "Make it dark" }).click();
  await expect.poll(() => paper(page)).toBe("mint");
  expect((await colorsOf(page)).ink).toBe(INK);
});

test("nothing to warn about changes the paper straight away", async ({ page }) => {
  await open(page, [stroke("red", 200, 400, { color: RED }), note], { paper: "cream" });
  await pickPaper(page, "Night");
  expect(await paper(page)).toBe("night");
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  expect(await paper(page)).toBe("night");
  expect(await seen(page, 200, 600)).toBe(NIGHT);
});

test("dark ink brought onto Night paper can be made light", async ({ page }) => {
  await open(page, [stroke("here", 200, 300)]);
  await page.evaluate(() => {
    const ed = window.whitey.editor;
    ed.setTool("lasso");
    ed.select(["here"]);
  });
  await page.keyboard.press("Control+d");
  await page.getByRole("button", { name: "Make it light" }).click();
  const [old, copy] = await items(page);
  expect(old.color).toBe(INK);
  expect(copy.color).toBe(CHALK);
});

test("new boards and templates start on Night paper in dark mode, and nothing on them is lost", async ({ page }) => {
  await open(page, [], { paper: "cream" });
  await page.keyboard.press("Control+n");
  await expect.poll(() => paper(page)).toBe("night");
  for (const id of ["story", "webtoon", "character", "mood", "timeline", "fic"]) {
    const built = await page.evaluate((id) => (window.whitey as any).template(id), id);
    expect(built.look.paper, id).toBe("night");
    for (const it of built.items.filter((i: any) => i.type === "text" && !i.letter)) expect(contrast(it.color, NIGHT), `${id}: ${it.text}`).toBeGreaterThan(3);
  }
  // Light mode starts them on light paper, as before.
  await page.keyboard.press("Control+Comma");
  await page.getByRole("radio", { name: "Light", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+n");
  await expect.poll(() => paper(page)).toBe("cream");
});

test("highlighter glows behind the words instead of hiding them", async ({ page }) => {
  await open(page, [stroke("ink", 200, 300, { color: CHALK }), stroke("mark", 180, 300, { color: "#d9a514", width: 40, highlight: true })]);
  // The words are drawn over the mark, and the mark is brighter than the paper.
  expect(await seen(page, 250, 300)).toBe(CHALK);
  const mark = await seen(page, 250, 312);
  expect(contrast(mark, NIGHT)).toBeGreaterThan(1.3);
  expect(contrast(CHALK, mark)).toBeGreaterThan(4.5);
});

test("exports of a Night board are readable on white, on its paper and see-through", async ({ page }) => {
  await open(page, [stroke("chalk", 200, 300, { color: CHALK }), stroke("red", 200, 400, { color: RED })]);
  const svg = async (background: string, more?: () => Promise<void>) => {
    await page.evaluate(() => (window.whitey as any).exportBoard());
    await page.getByRole("radio", { name: "SVG" }).click();
    await page.getByRole("radio", { name: background, exact: true }).click();
    await more?.();
    const wait = page.waitForEvent("download");
    await page.locator("dialog .actions .primary").click();
    const text = readFileSync((await (await wait).path())!, "utf8");
    if (await page.locator("dialog[open]").count()) await page.keyboard.press("Escape");
    return text;
  };
  const white = await svg("White");
  expect(white).toContain(INK);
  expect(white).not.toContain(CHALK);
  const kept = await svg("White", () => page.getByRole("radio", { name: "Keep it light" }).click());
  expect(kept).toContain(CHALK);
  const onPaper = await svg("Paper");
  expect(onPaper).toContain(NIGHT);
  expect(onPaper).toContain(CHALK);
  const clear = await svg("See-through");
  expect(clear).toContain(CHALK);
  expect(clear).not.toContain(NIGHT);
  // The board itself never changed.
  expect((await colorsOf(page)).chalk).toBe(CHALK);
});

for (const [theme, paper] of [["dark", "night"], ["light", "cream"]]) test(`colors keep their hex code on ${paper} paper, on the screen and in a PNG`, async ({ page }) => {
  // Excalidraw's dark mode shows hex codes as other colors (its issue 3531). #3ad0e6 is an example from there.
  const levels = ["00", "33", "66", "99", "cc", "ff"];
  const all = [...WHITEY_PALETTE.colors, ...STARTER_THEMES.flatMap((t) => t.colors), "#3ad0e6",
    ...levels.flatMap((r) => levels.flatMap((g) => levels.map((b) => `#${r}${g}${b}`)))];
  const at = (i: number): P => [150 + (i % 24) * 40, 170 + Math.floor(i / 24) * 40];
  const board = all.map((color, i) => {
    const [x, y] = at(i), box = { type: "shape", kind: "rect", x1: x - 14, y1: y - 14, x2: x + 14, y2: y + 14 };
    // In turn a pen line and a color inside a shape.
    if (i % 2) return stroke(`c${i}`, x - 14, y, { color, width: 24, points: [x - 14, y, 0.5, x, y, 0.5, x + 14, y, 0.5] });
    return { id: `c${i}`, ...box, width: 2, color: INK, paint: color, fill: false };
  });
  const spots = all.map((_, i) => at(i));
  const onScreen = () => page.evaluate((spots) => {
    const board = document.querySelector<HTMLCanvasElement>("#board")!, ctx = board.getContext("2d")!, k = devicePixelRatio;
    return spots.map(([x, y]) => "#" + [...ctx.getImageData(x * k, y * k, 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, "0")).join(""));
  }, spots);
  await open(page, board, { theme, paper });
  expect(await isNight(page)).toBe(theme === "dark");
  await expect.poll(onScreen).toEqual(all);

  await page.evaluate(() => (window.whitey as any).exportBoard());
  await page.getByRole("radio", { name: "PNG" }).click();
  await page.getByRole("radio", { name: "Paper", exact: true }).click();
  const wait = page.waitForEvent("download");
  await page.locator("dialog .actions .primary").click();
  const png = readFileSync((await (await wait).path())!).toString("base64");
  const exported = await page.evaluate(async (png) => {
    const pic = new Image();
    pic.src = `data:image/png;base64,${png}`;
    await pic.decode();
    const c = document.createElement("canvas"), ctx = c.getContext("2d")!;
    [c.width, c.height] = [pic.width, pic.height];
    ctx.drawImage(pic, 0, 0);
    const found = new Set<string>(), d = ctx.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < d.length; i += 4) found.add("#" + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join(""));
    return [...found];
  }, png);
  expect(all.filter((c) => !exported.includes(c))).toEqual([]);
});

test("a dark color she added is drawn exactly on Night paper, with a note", async ({ page }) => {
  const mine = "#2e0002";
  await open(page);
  await page.keyboard.press("Control+Comma");
  await page.click('.prefs-nav [data-section="colors"]');
  await page.click('.pal-slot[data-slot="1"]');
  await page.fill(".cw-hex", mine);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page.locator(`#palette-inline .swatch[data-color="${mine}"]`).click();
  await expect(page.getByText("This color is hard to see on Night paper.")).toBeVisible();
  await drag(page, [[200, 300], [300, 340], [400, 300]]);
  expect((await last(page)).color).toBe(mine);
  // Whitey's own Ink is still light there, and a color that can be seen needs no note.
  await page.locator(`#palette-inline .swatch[data-color="${CHALK}"]`).click();
  await drag(page, [[200, 500], [300, 540], [400, 500]]);
  expect((await last(page)).color).toBe(CHALK);
});

test("on a phone, the bars, the sheets and the paper are all dark", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, [], { mobile: true });
  await page.evaluate(() => window.whitey.ui.showAddSheet());
  const light = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("body, .popover, .btn, #toolbar, .sheet")]
    .filter((e) => e.checkVisibility()).map((e) => [e.className || e.id || e.tagName, getComputedStyle(e).backgroundColor] as const)
    .filter(([, c]) => { const [r, g, b, a = 1] = c.match(/[\d.]+/g)!.map(Number); return a > 0.5 && Math.min(r, g, b) > 180; }));
  expect(light).toEqual([]);
  expect(isDark(await seen(page, 200, 300))).toBe(true);
  expect(isDark(CREAM)).toBe(false);
});

test("text typed on a sticky note's own color stays dark in its windows", async ({ page }) => {
  await open(page, [{ ...note, text: "Plot twist" }]);
  for (const tool of ["List style", "Note & sticker"]) {
    await page.evaluate(() => {
      const ed = window.whitey.editor;
      ed.setTool("lasso");
      ed.select(["note"]);
    });
    await page.locator("#contextbar").getByText("Board tools").click();
    await page.locator(".popover").getByText(tool).click();
    const [ink, back] = await page.locator("dialog textarea").first().evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
    const hex = (c: string) => "#" + c.match(/\d+/g)!.slice(0, 3).map((v) => Number(v).toString(16).padStart(2, "0")).join("");
    expect(contrast(hex(ink), hex(back)), tool).toBeGreaterThan(4.5);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog")).toBeHidden();
  }
});
