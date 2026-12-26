import { expect, test, type Page } from "@playwright/test";
import { writtenSum } from "./fixtures/sums";

// Sums written with the pen: the answer is worked out on the device, by comparing shapes.

async function open(page: Page, mobile = false) {
  await page.addInitScript((mobile) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
  }, mobile);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("New board");
  await page.evaluate(() => (window as any).whitey.editor.setTool("pen"));
}
const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const answers = async (page: Page) => (await items(page)).filter((i) => i.type === "text").map((i) => i.text);
const card = (page: Page) => page.getByRole("group", { name: "Answer" });
async function write(page: Page, sum: string, x = 300, y = 300) {
  for (const path of writtenSum(sum, x, y)) {
    await page.mouse.move(path[0], path[1]);
    await page.mouse.down();
    for (let i = 2; i < path.length; i += 2) await page.mouse.move(path[i], path[i + 1], { steps: 4 });
    await page.mouse.up();
  }
}

test("a sum gets its answer beside the = with one tap, and Undo takes it back", async ({ page }) => {
  await open(page);
  await write(page, "12+5=");
  const first = card(page).getByRole("button").first();
  await expect(first).toHaveText("12 + 5 = 17");
  expect(await answers(page)).toEqual([]);
  await first.click();
  await expect(card(page)).toHaveCount(0);
  const all = await items(page), answer = all.at(-1);
  expect(answer).toMatchObject({ type: "text", text: "17", font: "caveat" });
  expect(all.filter((i) => i.type === "stroke")).toHaveLength(8);
  // Right of the "=", about as tall as the numbers.
  const view = await page.evaluate(() => (window as any).whitey.editor.view);
  const right = Math.max(...writtenSum("12+5=", 300, 300).flatMap((p) => p.filter((_v, i) => i % 2 === 0)));
  expect((answer.x - view.x) * view.zoom).toBeGreaterThan(right);
  expect((answer.x - view.x) * view.zoom).toBeLessThan(right + 40);
  expect(await page.evaluate(() => (window as any).whitey.editor.tool)).toBe("pen");
  await page.keyboard.press("Control+z");
  expect(await answers(page)).toEqual([]);
  expect((await items(page)).length).toBe(8);
});

test("a wrong reading can be corrected, and is remembered", async ({ page }) => {
  await open(page);
  await write(page, "12+5=");
  await card(page).getByRole("button", { name: "Change" }).click();
  const field = page.getByRole("textbox", { name: "Sum" });
  await expect(field).toHaveValue("12 + 5");
  await field.fill("12 +");
  await expect(page.getByRole("dialog").getByRole("status")).toHaveText("This isn't a sum yet.");
  await expect(page.getByRole("button", { name: "Add answer" })).toBeDisabled();
  await field.fill("12*3");
  await expect(page.getByRole("dialog").getByRole("status")).toHaveText("= 36");
  await field.press("Enter");
  expect(await answers(page)).toEqual(["36"]);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.sums")!).map((s: any) => s.sign).sort().join(""));
  expect(saved).toBe("123=×");
});

test("nothing is offered without a sum, and Not now keeps quiet", async ({ page }) => {
  await open(page);
  await write(page, "125=");
  await page.waitForTimeout(1500);
  await expect(card(page)).toHaveCount(0);
  await write(page, "8÷0=", 300, 420);
  await expect(card(page).getByRole("button").first()).toHaveText("8 ÷ 0: Can't divide by 0");
  await card(page).getByRole("button", { name: "Not now" }).click();
  await page.mouse.wheel(0, 40);
  await page.waitForTimeout(1300);
  await expect(card(page)).toHaveCount(0);
  expect(await answers(page)).toEqual([]);
});

test("the card fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, true);
  await write(page, "9-4=", 90, 260);
  await expect(card(page).getByRole("button").first()).toHaveText("9 − 4 = 5");
  const box = (await card(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await card(page).getByRole("button").first().click();
  expect(await answers(page)).toEqual(["5"]);
});

test("near the edge of a comic panel, the answer stays inside it", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor, v = ed.view;
    ed.commit([{ id: "p", type: "shape", kind: "rect", x1: v.x + 250, y1: v.y + 250, x2: v.x + 450, y2: v.y + 450, color: "#26262e", width: 3, fill: false, panel: { radius: 0 } }], "Panel");
    ed.setTool("pen");
  });
  await write(page, "12+5=", 280, 300);
  await card(page).getByRole("button", { name: "12 + 5 = 17" }).click();
  const all = await items(page), answer = all.at(-1), panel = all[0];
  expect(answer).toMatchObject({ text: "17", panelId: "p" });
  expect(answer.x + answer.w).toBeLessThanOrEqual(panel.x2);
  expect(answer.y).toBeGreaterThan(panel.y1 + 80);
  expect(answer.y + answer.h).toBeLessThanOrEqual(panel.y2);
});
