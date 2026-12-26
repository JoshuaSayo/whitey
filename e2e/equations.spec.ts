import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// Equations typed as LaTeX: drawn on the device, kept as LaTeX, and copied for Obsidian.

const FORMULA = "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}";
const equation = (over = {}) => ({ id: "eq", type: "text", tex: true, text: FORMULA, x: 0, y: 0, w: 290, h: 90, color: "#26262e", fontSize: 40, ...over });

async function open(page: Page, items: object[] = [], mobile = false) {
  await page.addInitScript(({ items, mobile }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version: 27, items, view: { x: -300, y: -250, zoom: 1 } }));
  }, { items, mobile });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
}
const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const field = (page: Page) => page.getByRole("textbox", { name: "LaTeX" });
const dialog = (page: Page) => page.locator("dialog[open]");
/** Dark pixels when an item is drawn the way pictures are exported. */
const ink = (page: Page, at = 0) => page.evaluate((at) => {
  const { editor, renderer } = (window as any).whitey, t = editor.items[at];
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(t.w);
  canvas.height = Math.ceil(t.h);
  const ctx = canvas.getContext("2d")!;
  ctx.translate(-t.x, -t.y);
  renderer.drawItemsAt(ctx, [t], 1);
  const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++;
  return n;
}, at);

test("an equation from the Shapes menu: buttons, preview, saved, edited and undone", async ({ page }) => {
  await open(page);
  await page.keyboard.press("r");
  await page.locator('[data-tour="shapes"], [aria-label="Rectangle"]').first().click();
  await page.locator(".popover").getByRole("button", { name: "Equation", exact: true }).click();
  await expect(dialog(page).getByRole("button", { name: "Add", exact: true })).toBeDisabled();
  await field(page).pressSequentially("12");
  await field(page).press("Control+a");
  await dialog(page).getByRole("button", { name: "Fraction" }).click();
  await page.keyboard.type("5");
  await expect(field(page)).toHaveValue("\\frac{12}{5}");
  await expect(dialog(page).locator(".equation-preview svg")).toBeVisible();
  await field(page).press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  const [first] = await items(page);
  expect(first).toMatchObject({ type: "text", tex: true, text: "\\frac{12}{5}", fontSize: 28 });
  expect(first.h).toBeGreaterThan(first.w);

  // The bar has what an equation can have.
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(button("Edit equation")).toBeVisible();
  for (const name of ["Bold", "Lettering", "Highlight"]) await expect(button(name)).toHaveCount(0);
  await button("Bigger text").click();
  const bigger = (await items(page))[0];
  expect(bigger.fontSize).toBeGreaterThan(first.fontSize);
  expect(bigger.w / first.w).toBeCloseTo(bigger.fontSize / first.fontSize);

  await button("Edit equation").click();
  await field(page).fill("\\frac{12}{5");
  await expect(dialog(page).getByRole("status")).toContainText("close brace");
  await expect(dialog(page).getByRole("button", { name: "Save" })).toBeDisabled();
  await field(page).fill("$$\\frac{12}{5}=2.4$$");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  const edited = (await items(page))[0];
  expect(edited.text).toBe("\\frac{12}{5}=2.4");
  expect(edited.x + edited.w / 2).toBeCloseTo(bigger.x + bigger.w / 2);
  await page.keyboard.press("Control+z");
  expect((await items(page))[0].text).toBe("\\frac{12}{5}");

  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.reload();
  await expect.poll(async () => (await items(page))[0]?.tex).toBe(true);
  await expect.poll(() => ink(page)).toBeGreaterThan(50);
});

test("an equation opens with a double-click, copies for Obsidian and keeps its shape", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, [equation()]);
  await expect.poll(() => ink(page)).toBeGreaterThan(800);
  await page.evaluate(() => (window as any).whitey.editor.setTool("lasso"));
  const stage = (await page.locator("#stage").boundingBox())!;
  const on = (x: number, y: number) => [stage.x + x + 300, stage.y + y + 250] as const;
  await page.mouse.dblclick(...on(100, 45));
  await expect(field(page)).toHaveValue(FORMULA);
  await dialog(page).getByRole("button", { name: "Copy for Obsidian" }).click();
  await expect(dialog(page).getByRole("status")).toContainText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`$$${FORMULA}$$`);
  await dialog(page).getByRole("button", { name: "Cancel" }).click();

  // Dragging a side keeps the proportions: an equation has no lines to wrap.
  const shown = () => page.evaluate(() => { const { editor, renderer } = (window as any).whitey; return renderer.screenItem(editor.items[0]); });
  const a = await shown();
  await page.mouse.move(...on(a.w, a.h / 2));
  await page.mouse.down();
  await page.mouse.move(...on(a.w + 100, a.h / 2), { steps: 4 });
  await page.mouse.up();
  const b = await shown();
  expect(b.w).toBeGreaterThan(a.w + 50);
  expect(b.fontSize / a.fontSize).toBeCloseTo(b.w / a.w, 1);
});

test("an SVG export has the outlines, and LaTeX that can't be read shows as typed", async ({ page }) => {
  const tall = `\\left(\\begin{matrix}${"1\\\\".repeat(8)}\\end{matrix}\\right)=\\color{red}\\text{₱5 ñ}`;
  await open(page, [equation(), equation({ id: "bad", text: "\\nope <b>", y: 120 }), equation({ id: "tall", x: 400, y: -150, text: tall })]);
  await expect.poll(() => ink(page)).toBeGreaterThan(800);
  expect(await ink(page, 1)).toBeGreaterThan(200);
  expect(await ink(page, 2)).toBeGreaterThan(800);
  await page.keyboard.press("Control+Shift+E");
  await dialog(page).getByRole("radio", { name: "SVG" }).click();
  const download = page.waitForEvent("download");
  await dialog(page).getByRole("button", { name: "Export SVG" }).click();
  const svg = readFileSync(await (await download).path(), "utf8");
  expect(svg.match(/<clipPath id="equation-clip/g)).toHaveLength(2);
  expect(svg).toMatch(/<text [^>]*fill="red"[^>]*>₱</);
  expect(svg).toContain("\\nope &lt;b&gt;");
  expect(svg).not.toContain("\\frac");
  const wrong = await page.evaluate((s) => new DOMParser().parseFromString(s, "image/svg+xml").querySelector("parsererror")?.textContent, svg);
  expect(wrong).toBeUndefined();
});

test("on a phone, an equation comes from Add and the window fits", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await open(page, [], true);
  await page.getByRole("button", { name: /^Add/ }).first().tap();
  await page.getByRole("button", { name: "Equation", exact: true }).tap();
  await field(page).fill(FORMULA);
  await expect(dialog(page).locator(".equation-preview svg")).toBeVisible();
  const add = dialog(page).getByRole("button", { name: "Add", exact: true });
  const box = (await add.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y + box.height).toBeLessThanOrEqual(760);
  expect(await dialog(page).evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  await add.tap();
  expect((await items(page))[0]).toMatchObject({ tex: true, text: FORMULA });
  await context.close();
});

test("with a phone on its side and the keyboard open, everything is still in reach", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 800, height: 123 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await open(page, [], true);
  await page.evaluate(() => (window as any).whitey.ui.equations.add({ x: 0, y: 0 }));
  await field(page).fill(FORMULA);
  for (const part of [field(page), dialog(page).locator(".equation-preview svg"), dialog(page).getByRole("button", { name: "Fraction" }), dialog(page).getByRole("button", { name: "Add", exact: true })])
    await expect(part).toBeInViewport({ ratio: 1 });
  expect(await dialog(page).evaluate((d) => d.scrollHeight <= d.clientHeight)).toBe(true);
  await context.close();
});
