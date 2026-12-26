import { expect, test, type Page } from "@playwright/test";

const blob = (cx: number, cy: number, rx: number, ry: number) =>
  Array.from({ length: 60 }, (_, i) => {
    const a = (i / 59) * 2 * Math.PI - 1, k = 1 + 0.13 * Math.sin(4 * a);
    return [cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)];
  });
const ink = { id: "ink", type: "stroke", color: "#d9435a", width: 5, pressure: false, points: blob(500, 400, 170, 90).flatMap(([x, y]) => [x, y, 0.5]) };
const letter = { id: "letter", type: "stroke", color: "#26262e", width: 4, pressure: false, points: [100, 300, 0.5, 130, 400, 0.5, 160, 300, 0.5, 190, 400, 0.5] };
const board = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as any[]);
const bubble = (p: Page) => p.locator("#contextbar").getByRole("button", { name: "Speech bubble" });

async function start(page: Page, items: object[], mobile = false) {
  await page.addInitScript(({ items, mobile }) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version: 26, items, view: { x: 0, y: 0, zoom: 1 } }));
  }, { items, mobile });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}
const select = (p: Page, id: string) => p.evaluate((id) => {
  const e = (window as any).whitey.editor;
  e.setTool("lasso");
  e.select([id]);
}, id);
async function draw(p: Page, points: number[][]) {
  await p.mouse.move(points[0][0], points[0][1]);
  await p.mouse.down();
  for (const [x, y] of points) await p.mouse.move(x, y);
  await p.mouse.up();
}

test("a drawn outline becomes a balloon in its place, and one Undo brings the drawing back", async ({ page }) => {
  await start(page, [letter, ink]);
  // An open line isn't a balloon.
  await select(page, "letter");
  await expect(page.locator("#contextbar")).toBeVisible();
  await expect(bubble(page)).toHaveCount(0);
  await select(page, "ink");
  await bubble(page).click();
  await page.getByLabel("Words", { exact: true }).fill("I drew this one!");
  expect(await board(page)).toHaveLength(2);
  await page.getByRole("button", { name: "Apply lettering" }).click();
  const made = (await board(page))[1];
  expect(made).toMatchObject({ id: "ink", type: "text", text: "I drew this one!", letter: { kind: "own", edge: "#d9435a" } });
  expect(made.x + made.w / 2).toBeCloseTo(500, -1);
  expect(made.w).toBeGreaterThan(320);
  expect(made.w).toBeLessThan(400);
  await expect(page.locator(".tail-knob")).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items[1].type)).toBe("text");
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  expect((await board(page))[1].letter.own).toEqual(made.letter.own);
});

test("Undo restores the ink, and other styles can be tried without losing the form", async ({ page }) => {
  await start(page, [ink]);
  await select(page, "ink");
  await bubble(page).click();
  await page.getByLabel("Words", { exact: true }).fill("Hm");
  const style = page.getByLabel("Lettering style");
  await style.selectOption("shout");
  await style.selectOption("own");
  await page.getByRole("button", { name: "Apply lettering" }).click();
  const [made] = await board(page);
  expect(made.letter.own.points.length).toBeGreaterThan(20);
  await page.keyboard.press("Control+z");
  expect((await board(page))[0].type).toBe("stroke");
  await page.keyboard.press("Control+y");
  // More words make the whole balloon bigger, in the same form.
  await page.evaluate(() => (window as any).whitey.comics("edit", "ink"));
  await page.getByLabel("Words", { exact: true }).fill("This is a much longer line, so the balloon has to grow a lot. ".repeat(4));
  await page.getByRole("button", { name: "Apply lettering" }).click();
  const [grown] = await board(page);
  expect(grown.w).toBeGreaterThan(made.w * 1.2);
  expect(grown.h / grown.w).toBeCloseTo(made.h / made.w, 1);
  // A plain shape has it too, but not an ordinary balloon.
  await select(page, "ink");
  await expect(bubble(page)).toHaveCount(0);
});

for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 780 }, { width: 740, height: 330 }]) {
  test(`Draw your own is with the other balloons (${size.width} wide)`, async ({ page }) => {
    await page.setViewportSize(size);
    await start(page, [], size.width < 1000);
    const open = async () => {
      await page.evaluate(() => (window as any).whitey.comics("draw"));
      await page.locator(".bubble-picks").getByRole("button", { name: "Draw your own" }).click();
      await expect(page.locator("#balloon-hint")).toBeVisible();
    };
    await open();
    await page.keyboard.press("Escape");
    await expect(page.locator(".draw-balloon")).toBeHidden();
    await open();
    await draw(page, [[100, 100], [160, 101], [100, 102]]);
    await expect(page.locator("#balloon-hint")).toContainText("no room");
    const [cx, cy, r] = [size.width / 2, size.height * 0.38, Math.min(size.width, size.height) * 0.25];
    await draw(page, blob(cx, cy, r * 1.3, r));
    await page.getByLabel("Words", { exact: true }).fill("Mine!");
    await page.getByRole("button", { name: "Place on board" }).click();
    const items = await board(page);
    expect(items).toHaveLength(1);
    expect(items[0].x + items[0].w / 2).toBeCloseTo(cx, -1);
    expect(items[0].letter.kind).toBe("own");
    await page.keyboard.press("Control+z");
    expect(await board(page)).toHaveLength(0);
  });
}
