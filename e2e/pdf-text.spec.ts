import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

// Typed text in an exported PDF can be searched and copied, and only what shows can.

const base = { color: "#2d2a26" };
const note = (id: string, text: string, x: number, y: number, more = {}) => ({ id, type: "note", x, y, w: 220, h: 140, text, color: "lemon", fontSize: 18, ...more });
const text = (id: string, text: string, x: number, y: number, more = {}) => ({ id, type: "text", x, y, w: 420, h: 29, text, fontSize: 22, ...base, ...more });
const box = (id: string, x1: number, y1: number, x2: number, y2: number, more = {}) => ({ id, type: "shape", kind: "rect", x1, y1, x2, y2, width: 2, fill: false, ...base, ...more });
const ink = (id: string, x1: number, x2: number, y: number, width: number, more = {}) => ({ id, type: "stroke", color: "#111111", width, pressure: false, points: [x1, y, 0.5, (x1 + x2) / 2, y, 0.5, x2, y, 0.5], ...more });

async function open(page: Page, items: object[], mobile = false) {
  await page.addInitScript(
    ([items, mobile]) => {
      if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      localStorage.setItem(
        "whitey.workspace",
        JSON.stringify({ format: "whitey", version: 7, items, view: { x: -100, y: -100, zoom: 1 }, meta: { created: "", modified: "", app: "0.1.7" } }),
      );
    },
    [items, mobile] as const,
  );
  await page.goto("/");
  await page.waitForFunction((n) => (window as any).whitey?.editor.items.length === n, items.length);
}

interface Word { text: string; x: number; y: number; w: number; angle: number }

async function read(file: Buffer) {
  const doc = await getDocument({ data: new Uint8Array(file), verbosity: 0 }).promise;
  const pages: { words: Word[]; text: string; height: number }[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const { items } = await page.getTextContent();
    const words = items.flatMap((t) =>
      "str" in t && t.str.trim() ? [{ text: t.str, x: t.transform[4], y: t.transform[5], w: t.width, angle: Math.atan2(t.transform[1], t.transform[0]) }] : [],
    );
    pages.push({ words, text: items.map((t) => ("str" in t ? t.str + (t.hasEOL ? "\n" : "") : "")).join(""), height: page.view[3] });
  }
  return pages;
}

async function exportBoard(page: Page, size = "2×") {
  await page.evaluate(() => (window as any).whitey.editor.clearSelection());
  await page.keyboard.press("Control+Shift+E");
  const dlg = page.locator("dialog");
  await dlg.getByRole("radio", { name: "PDF" }).click();
  await dlg.getByRole("radio", { name: size }).click();
  const file = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Export PDF" }).click();
  const path = await (await file).path();
  await expect(dlg).toBeHidden();
  return read(await readFile(path));
}

// Small enough to stay on one line whichever font this computer uses for Classic.
test("every kind of typed text can be found, in place", async ({ page }) => {
  await open(page, [
    text("t", "Moonlit Bakery (chapter 4) \\ ñ é — “tahanan”", 0, 0, { w: 480, h: 21, fontSize: 16 }),
    note("n", "Hana finds the old recipe book in the attic.", 0, 80),
    text("other", "Привет 東京 🍜 ok", 0, 260, { h: 21, fontSize: 16 }),
    text("turned", "Sideways words", 300, 300, { rot: Math.PI / 2, w: 200 }),
    text("right", "Rightmost", 0, 330, { align: "right", bold: true }),
    box("shape", 500, 0, 700, 100, { label: "Decision" }),
    box("frame", 480, 150, 800, 400, { frame: "Opening scene", color: "#6650b5" }),
    { id: "link", type: "link", x: 500, y: 450, w: 280, h: 74, url: "https://example.com/a", title: "Festival lanterns" },
    text("boom", "KABOOM", 0, 450, {
      fontSize: 48, h: 63, w: 300,
      letter: { kind: "effect", tx: 0.5, ty: 1.2, paper: "#ffffff", edge: "#000000", padding: 10, border: 6, opacity: 100, shadow: "#ff0000", offset: 8, curve: 40, stretch: 100, gradient: false, rays: "none" },
    }),
  ]);
  const [pdf] = await exportBoard(page);
  for (const phrase of [
    "Moonlit Bakery (chapter 4) \\ ñ é — “tahanan”", "Hana finds", "Привет 東京 🍜 ok", "Sideways words", "Rightmost",
    "Decision", "Opening scene", "Festival lanterns", "example.com",
  ]) expect(pdf.text).toContain(phrase);
  // Curved lettering with a shadow is one word, once.
  expect(pdf.text.match(/KABOOM/g)).toHaveLength(1);

  const find = (s: string) => pdf.words.find((w) => w.text.startsWith(s))!;
  // Text at x = 0 starts where the picture has it, 0.75 points per board unit.
  const left = find("Moonlit").x;
  expect(find("Привет").x).toBeCloseTo(left, 1);
  expect((find("Moonlit").y - find("Привет").y) / 0.75).toBeCloseTo(260, 0);
  // Right-aligned text ends at the box's right edge.
  const right = find("Rightmost");
  expect((right.x + right.w - left) / 0.75).toBeCloseTo(420, 0);
  // Turned a quarter clockwise, the words read down the page.
  expect(find("Sideways").angle).toBeCloseTo(-Math.PI / 2, 3);
});

test("covered, cropped and hidden words stay out of the file", async ({ page }) => {
  await open(page, [
    text("under", "Buried under a note", 10, 30, { w: 200 }),
    note("over", "On top", 0, 0),
    text("inked", "Password swordfish end", 300, 20),
    ink("black", 392, 482, 33, 30),
    text("marked", "Highlighted stays", 300, 80),
    ink("marker", 295, 480, 95, 26, { color: "#ffe45c", highlight: true }),
    text("struck", "Struck through stays", 300, 130),
    ink("strike", 295, 500, 144, 2),
    text("gone", "Hidden layer", 300, 180, { hidden: true }),
    box("panel", 0, 250, 150, 330, { panel: { radius: 0 } }),
    text("cropped", "Inside then far outside", 10, 270, { panelId: "panel" }),
    text("clear", "Behind clear glass", 300, 250),
    box("glass", 290, 240, 520, 290, { fill: true }),
  ]);
  const [pdf] = await exportBoard(page);
  expect(pdf.text).not.toMatch(/Buried|under|swordfish|Hidden|outside/);
  for (const shown of ["On top", "Password", "end", "Highlighted stays", "Struck through stays", "Inside", "Behind clear glass"]) expect(pdf.text).toContain(shown);
});

test("a large board keeps its text across the whole page", async ({ page }) => {
  const items = Array.from({ length: 60 }, (_, i) => note("n" + i, `Scene number ${i}`, (i % 10) * 900, Math.floor(i / 10) * 900));
  await open(page, items);
  const [pdf] = await exportBoard(page, "1×");
  for (let i = 0; i < 60; i++) expect(pdf.words.some((w) => w.text === `Scene number ${i}`)).toBe(true);
});

for (const mobile of [false, true])
  test(`frames to PDF put each page's own words on it${mobile ? " on a phone" : ""}`, async ({ page }) => {
    if (mobile) await page.setViewportSize({ width: 390, height: 780 });
    const frame = (id: string, x: number, name: string) => box(id, x, 0, x + 400, 300, { frame: name });
    await open(page, [
      frame("b", 500, "Second"),
      frame("a", 0, "First"),
      note("an", "Morning train", 40, 60, { frameId: "a" }),
      note("bn", "Evening train", 540, 60, { frameId: "b" }),
      text("edge", "Start past the edge of paper", 320, 250, { frameId: "a" }),
      note("loose", "Private reminder", 60, 100),
    ], mobile);
    await page.evaluate(() => (window as any).whitey.exportBoard());
    await page.getByText("Frames to PDF", { exact: true }).click();
    await page.locator(".page-pdf").getByText("Select all").click();
    const file = page.waitForEvent("download");
    await page.locator(".page-pdf").getByText("Save PDF").click();
    const pages = await read(await readFile(await (await file).path()));
    expect(pages).toHaveLength(2);
    expect(pages[0].text).toContain("Morning train");
    expect(pages[0].text).toContain("Start");
    expect(pages[0].text).not.toMatch(/Evening|Private|edge|paper/);
    expect(pages[1].text).toContain("Evening train");
    expect(pages[1].text).not.toMatch(/Morning|Private/);
  });
