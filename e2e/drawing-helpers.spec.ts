import { test, expect, type Page } from "@playwright/test";

const star = (id: string, x: number, y: number) => ({
  id, type: "stroke", color: "#d9a514", width: 4, pressure: false, points: [x, y, 0.5, x + 30, y + 10, 0.5, x + 5, y + 30, 0.5, x, y, 0.5],
});
const panel = { id: "panel", type: "shape", kind: "rect", x1: 600, y1: 200, x2: 1000, y2: 560, color: "#302940", width: 3, fill: false, panel: { radius: 0 } };
const board = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as any[]);
const bar = (p: Page, name: string) => p.locator("#contextbar").getByRole("button", { name, exact: true });

async function start(page: Page, items: object[]) {
  await page.addInitScript((items) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({ format: "whitey", version: 25, items, view: { x: 0, y: 0, zoom: 1 } }));
  }, items);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}
async function select(p: Page, ids: string[]) {
  await p.evaluate((ids) => {
    const e = (window as any).whitey.editor;
    e.setTool("lasso");
    e.select(ids);
  }, ids);
}
async function drag(p: Page, x: number, y: number, xx: number, yy: number) {
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(xx, yy, { steps: 6 });
  await p.mouse.up();
}

test("Repeat fills an area, and one Undo takes it away", async ({ page }) => {
  await start(page, [star("a", 200, 300)]);
  await select(page, ["a"]);
  await bar(page, "Repeat").click();
  const add = page.locator(".repeat .primary");
  await expect(page.locator("#repeat-hint")).toContainText("8 copies");
  // Nothing changes on the board before Add.
  expect(await board(page)).toHaveLength(1);
  await drag(page, 500, 250, 800, 450);
  const hint = await page.locator("#repeat-hint").textContent();
  const copies = parseInt(hint!);
  expect(copies).toBeGreaterThan(20);
  await page.getByRole("button", { name: "Staggered" }).click();
  await page.getByLabel("Gap").fill("100");
  await expect(page.locator("#repeat-hint")).not.toHaveText(hint!);
  const fewer = parseInt((await page.locator("#repeat-hint").textContent())!);
  expect(fewer).toBeLessThan(copies);
  await add.click();
  const items = await board(page);
  expect(items).toHaveLength(fewer + 1);
  expect(new Set(items.slice(1).map((i) => i.groupId)).size).toBe(1);
  expect(items[0].groupId).toBeUndefined();
  await page.keyboard.press("Control+z");
  expect(await board(page)).toHaveLength(1);
});

test("Repeat works from the keyboard, stays inside a panel and can be cancelled", async ({ page }) => {
  await start(page, [panel, star("a", 200, 300)]);
  await select(page, ["a"]);
  await bar(page, "Repeat").click();
  await expect(page.locator("#repeat-hint")).toContainText("8 copies");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#repeat-hint")).toContainText("11 copies");
  await page.keyboard.press("Escape");
  await expect(page.locator(".repeat")).toBeHidden();
  expect(await board(page)).toHaveLength(2);

  await bar(page, "Repeat").click();
  await expect(page.locator("#repeat-hint")).toContainText("8 copies");
  await drag(page, 604, 204, 1150, 640);
  await page.locator(".repeat .primary").click();
  const copies = (await board(page)).slice(2);
  expect(copies.length).toBeGreaterThan(50);
  expect(copies.every((i) => i.panelId === "panel")).toBe(true);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items.length)).toBe(copies.length + 2);
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  expect((await board(page)).slice(2).every((i) => i.panelId === "panel")).toBe(true);
});

test("Shift colors changes everything selected as one step", async ({ page }) => {
  const text = { id: "t", type: "text", x: 300, y: 300, w: 120, h: 40, text: "Night", color: "#2e7bd6", fontSize: 24 };
  await start(page, [star("a", 200, 300), text, { ...star("other", 700, 300), color: "#d9435a" }]);
  const colors = async () => (await board(page)).map((i) => i.color);
  const before = await colors();
  await select(page, ["a", "t"]);
  await bar(page, "Color").click();
  await page.locator(".menu-item").filter({ hasText: "Shift colors" }).click();
  await page.locator('[data-shift="hue"]').fill("90");
  await page.locator('[data-shift="light"]').fill("40");
  const after = await colors();
  expect(after[0]).not.toBe(before[0]);
  expect(after[1]).not.toBe(before[1]);
  expect(after[2]).toBe(before[2]);
  await page.locator(".shift-menu").getByRole("button", { name: "Reset" }).click();
  expect(await colors()).toEqual(before);
  await page.locator('[data-shift="soft"]').fill("-100");
  await page.locator('[data-shift="light"]').fill("-30");
  await page.evaluate(() => (window as any).whitey.editor.undo());
  expect(await colors()).toEqual(before);
  await expect(page.locator('[data-shift="light"]')).toHaveValue("0");
  // Text on its own has its colors behind the A button.
  await select(page, ["t"]);
  await page.locator("#contextbar").getByRole("button", { name: "Text color" }).click();
  await page.locator(".menu-item").filter({ hasText: "Shift colors" }).click();
  await page.locator('[data-shift="light"]').fill("100");
  expect((await colors())[1]).toBe("#ffffff");
});

test("the newer balloons are placed, saved and drawn", async ({ page }) => {
  await start(page, []);
  for (const [name, kind] of [["Heart", "heart"], ["Phone", "phone"], ["Flash", "flash"], ["Ribbon", "ribbon"], ["Shaky", "shaky"], ["Rounded", "rounded"], ["Double", "double"], ["System", "system"], ["Dark", "dark"]]) {
    await page.evaluate(() => (window as any).whitey.ui.actions.comics("draw"));
    await page.locator(".bubble-picks").getByRole("button", { name, exact: true }).click();
    await page.getByLabel("Words", { exact: true }).fill("You came back!");
    await page.getByRole("button", { name: "Place on board" }).click();
    expect((await board(page)).at(-1).letter.kind).toBe(kind);
    // Flashes and ribbons have no tail to aim.
    await expect(page.locator(".tail-knob")).toBeVisible({ visible: !["flash", "ribbon", "system"].includes(kind) });
  }
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items.length)).toBe(9);
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  expect((await board(page)).map((i) => i.letter?.kind)).toEqual(["heart", "phone", "flash", "ribbon", "shaky", "rounded", "double", "system", "dark"]);
  // Light words on dark paper.
  expect((await board(page)).at(-1).color).toBe("#ffffff");
});

test("a short word in a Double balloon stays whole, a Message flips on its own, and Escape and Undo work after a slider", async ({ page }) => {
  await start(page, []);
  const place = async (name: string, words: string) => {
    await page.evaluate(() => (window as any).whitey.ui.actions.comics("draw"));
    await page.locator(".bubble-picks").getByRole("button", { name, exact: true }).click();
    await page.getByLabel("Words", { exact: true }).fill(words);
    await page.getByRole("button", { name: "Place on board" }).click();
    return (await board(page)).at(-1);
  };
  const one = await place("Double", "Hi!");
  const two = await place("Double", "Unbelievable, no!");
  // Taller only when the words fill both rounds.
  expect(two.h).toBeGreaterThan(one.h);

  const message = await place("Message", "ok");
  await page.locator("#contextbar").getByText("Flip", { exact: true }).click();
  await page.getByRole("button", { name: "Flip left to right" }).click();
  expect((await board(page)).at(-1).letter.tx).toBeCloseTo(1 - message.letter.tx);

  await page.locator("#contextbar").getByText("Color", { exact: true }).click();
  await page.getByText("Shift colors…").click();
  const light = page.locator("[data-shift=light]");
  await light.focus();
  await page.keyboard.press("ArrowRight");
  const paper = async () => (await board(page)).at(-1).letter.paper;
  await expect.poll(paper).not.toBe(message.letter.paper);
  await page.keyboard.press("Control+z");
  await expect.poll(paper).toBe(message.letter.paper);
  await page.keyboard.press("Escape");
  await expect(page.locator(".shift-menu")).toHaveCount(0);
});
