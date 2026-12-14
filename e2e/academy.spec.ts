import { test, expect, type Page } from "@playwright/test";
import type { StrokeItem } from "../src/model/types";

const items = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as StrokeItem[]);
const button = (p: Page, name: string) => p.locator("dialog").getByRole("button", { name, exact: true });
const sheet = (p: Page) => p.getByLabel("Practice pad");

async function open(p: Page) {
  await p.goto("/");
  await expect(p.locator(".save-state")).toHaveText(/Saved|New board/);
  await p.getByRole("button", { name: "Menu", exact: true }).click();
  await p.getByLabel("Search commands").fill("academy");
  await p.locator(".menu-item").filter({ hasText: "Drawing Academy" }).click();
  await expect(sheet(p)).toBeVisible();
}
async function line(p: Page, y = 0.3) {
  const box = (await sheet(p).boundingBox())!;
  await p.mouse.move(box.x + box.width * 0.2, box.y + box.height * y);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.8, box.y + box.height * y, { steps: 8 });
  await p.mouse.up();
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
});

test("practice, undo, retry and leaving the lesson never touch the board", async ({ page: p }) => {
  await open(p);
  expect(await p.locator("dialog").evaluate((d) => d.scrollHeight <= d.clientHeight)).toBe(true);
  await expect(button(p, "Add to board")).toBeDisabled();
  await button(p, "Replay step").click();
  await expect(p.locator(".academy-guide path").first()).toHaveAttribute("stroke-dashoffset", /[1-9]/);
  await line(p);
  await button(p, "Undo").click();
  await expect(button(p, "Add to board")).toBeDisabled();
  await line(p);
  await button(p, "Retry").click();
  await expect(button(p, "Add to board")).toBeDisabled();
  await p.keyboard.press("Control+z");
  await expect(button(p, "Add to board")).toBeEnabled();
  await p.getByRole("slider", { name: "Guide" }).press("Home");
  await expect(p.locator(".academy-guide")).toHaveCSS("opacity", "0");
  await line(p);
  await p.keyboard.press("Escape");
  await expect(sheet(p)).toBeHidden();
  expect(await items(p)).toEqual([]);
});

test("completion survives reopening and a lesson change keeps drafts separate", async ({ page: p }) => {
  await open(p);
  await line(p);
  await button(p, "Next step").click();
  await button(p, "Next step").click();
  await button(p, "Finish lesson").click();
  await expect(p.getByRole("slider", { name: "Guide" })).toHaveValue("0");
  await expect(p.getByRole("progressbar", { name: "Lessons finished" })).toHaveJSProperty("value", 1);
  await button(p, "Next lesson").click();
  await expect(p.getByRole("slider", { name: "Guide" })).toHaveValue("60");
  await expect(button(p, "Add to board")).toBeDisabled();
  await button(p, "Paper plane").click();
  await expect(button(p, "Add to board")).toBeEnabled();
  await button(p, "Close Academy").click();
  await open(p);
  await expect(p.getByRole("progressbar", { name: "Lessons finished" })).toHaveJSProperty("value", 1);
  await expect(button(p, "Add to board")).toBeDisabled();
  expect(await items(p)).toEqual([]);
});

test("only the learner's own lines become ordinary editable strokes in one undo", async ({ page: p }) => {
  await open(p);
  await button(p, "Level 6, Manhwa poses").click();
  await button(p, "Next step").click();
  await line(p);
  await line(p, 0.65);
  expect(await items(p)).toEqual([]);
  await button(p, "Add to board").click();
  await expect(sheet(p)).toBeHidden();
  const ink = await items(p);
  expect(ink.map((s) => s.type)).toEqual(["stroke", "stroke"]);
  expect(ink[1].points[1]).toBeGreaterThan(ink[0].points[1]);
  expect(await p.evaluate(() => [...(window as any).whitey.editor.selection])).toEqual(ink.map((s) => s.id));
  await p.keyboard.press("Control+z");
  await expect.poll(() => items(p)).toEqual([]);
  await p.keyboard.press("Control+y");
  await expect.poll(() => items(p)).toEqual(ink);
});

test.describe("small touch screen", () => {
  test.use({ viewport: { width: 360, height: 710 }, hasTouch: true, reducedMotion: "reduce" });
  test("all levels stay reachable with motion reduced and a bad progress record", async ({ page: p }) => {
    await p.addInitScript(() => {
      localStorage.setItem("whitey.e2e.mobile", "1");
      localStorage.setItem("whitey.academy", "{");
    });
    await open(p);
    await button(p, "All lessons").tap();
    await button(p, "Level 4, Hands & fingers").tap();
    await expect(p.locator(".academy-guide path").first()).not.toHaveAttribute("stroke-dashoffset");
    await expect(p.locator(".academy-paper")).toContainText("Your turn");
    await sheet(p).tap();
    await expect(button(p, "Add to board")).toBeEnabled();
    const fits = () => p.locator("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth);
    expect(await fits()).toBe(true);
    await p.setViewportSize({ width: 320, height: 610 });
    await p.addStyleTag({ content: ".academy, .academy * { letter-spacing: 1.4px !important }" });
    expect(await fits()).toBe(true);
    const slider = p.getByRole("slider", {name:"Guide"});
    expect((await slider.boundingBox())!.width).toBeGreaterThan(44);
    for (const control of [sheet(p), button(p, "Add to board"), button(p, "Next step")]) {
      const rect = (await control.boundingBox())!;
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(320);
    }
  });
});

test("a cancelled stroke leaves no stray mark and a pen keeps its pressure", async ({ page: p }) => {
  await open(p);
  const box = (await sheet(p).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const session = await p.context().newCDPSession(p);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await expect(button(p, "Add to board")).toBeDisabled();
  const tip = { x, y, pointerType: "pen", button: "left", clickCount: 1 } as const;
  await session.send("Input.dispatchMouseEvent", { ...tip, type: "mousePressed", buttons: 1, force: 0.25 });
  await session.send("Input.dispatchMouseEvent", { ...tip, type: "mouseMoved", buttons: 1, x: x + 50, force: 0.75 });
  await session.send("Input.dispatchMouseEvent", { ...tip, type: "mouseReleased", x: x + 50 });
  await button(p, "Add to board").click();
  const ink = await items(p);
  expect(ink).toHaveLength(1);
  expect(ink[0].pressure).toBe(true);
  expect(ink[0].points[2]).toBeCloseTo(0.25);
  expect(ink[0].points[5]).toBeCloseTo(0.75);
});
