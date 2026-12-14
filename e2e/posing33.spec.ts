import { test, expect, type Page } from "@playwright/test";
import type { PoseItem } from "../src/model/types";

const items = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as PoseItem[]);
const button = (p: Page, name: string) => p.locator(".pose-editor").getByRole("button", { name, exact: true });
async function body(p: Page) {
  await p.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
  await p.goto("/");
  await p.getByRole("button", { name: "Draw with Whitey", exact: true }).click();
  await button(p, "Full body").click();
}

test("undo and redo stay in the pose editor, including one whole slider gesture", async ({ page }) => {
  await body(page);
  await button(page, "Wave").click();
  await page.getByLabel("Body part").selectOption("rightArm");
  const slider = page.locator('[data-key="rightArmLift"]');
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  const after = await slider.inputValue();
  expect(after).not.toBe("102");
  await button(page, "Undo pose").click();
  await expect(slider).toHaveValue("102");
  await page.keyboard.press("Control+Shift+z");
  await expect(slider).toHaveValue(after);
  await page.keyboard.press("Control+z");
  await expect(slider).toHaveValue("102");
  await button(page, "Mirror right arm to left").click();
  await expect(button(page, "Redo pose")).toBeDisabled();
  expect(await items(page)).toHaveLength(0);
  await button(page, "Place reference").click();
  expect((await items(page))[0].pose.joints.leftArmLift).toBe(102);
});

test("pin and plant are session tools and give joint-limit feedback on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await body(page);
  await button(page, "Plant feet").click();
  await expect(button(page, "Pin right foot")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Pin left wrist").click();
  await expect(page.locator(".pins i.pinned")).toHaveCount(3);
  await button(page, "Undo pose").click();
  await expect(page.locator(".pins i.pinned")).toHaveCount(2);
  await page.getByLabel("Body part").selectOption("head");
  await page.locator('[data-key="headTurn"]').press("End");
  await page.locator('[data-key="headTilt"]').press("End");
  await expect(page.locator(".pose-warning")).toContainText(/head|neck/i);
  expect(await page.locator(".pose-editor").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(3);
  await button(page, "Place reference").click();
  const [a] = await items(page);
  expect(a.pose).not.toHaveProperty("pins");
  await page.getByRole("button", { name: "Edit pose", exact: true }).click();
  await expect(button(page, "Pin right foot")).toHaveAttribute("aria-pressed", "false");
  await expect(button(page, "Undo pose")).toBeDisabled();
});

test("a paired scene places two editable guides in a single board step", async ({ page }) => {
  await body(page);
  await button(page, "High five").click();
  await button(page, "Place both figures").click();
  const pair = await items(page);
  expect(pair.map((i) => i.pose.kind)).toEqual(["body", "body"]);
  expect(pair[0].id).not.toBe(pair[1].id);
  expect(pair[0].x).toBeLessThan(pair[1].x);
  await page.keyboard.press("Control+z");
  await expect.poll(() => items(page)).toHaveLength(0);
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(() => items(page)).toHaveLength(2);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.locator(".menu-item").filter({ hasText: "Draw with Whitey" }).click();
  await page.getByLabel("On this board").selectOption(pair[0].id);
  await button(page, "Shy").click();
  await button(page, "Apply changes").click();
  const [first, second] = await items(page);
  expect(first.pose.joints).not.toEqual(pair[0].pose.joints);
  expect(second).toEqual(pair[1]);
});
