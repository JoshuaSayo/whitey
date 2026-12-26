import { expect, test, type Page } from "@playwright/test";

test.use({ hasTouch: true, viewport: { width: 360, height: 720 } });

async function open(page: Page, count = 4) {
  await page.addInitScript((length) => {
    localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 26, view: { x: 0, y: 0, zoom: 1 },
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.2.1" },
      items: Array.from({ length }, (_, i) => ({
        id: String(i), type: "note", color: "#ffeaa8", fontSize: 18, text: "Note " + i,
        x: i * 40, y: 200, w: 120, h: 80,
      })),
    }));
  }, count);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.getByRole("button", { name: "Menu", exact: true }).tap();
  await page.locator(".main-menu").getByText("View & layers").tap();
  await page.locator(".popover").getByText("View layers").tap();
  const panel = page.locator("#layers");
  await expect(panel.getByRole("option").first()).toContainText("Note " + (count - 1));
  return panel;
}

test("tap multiple layers, toggle individual picks and group without a keyboard", async ({ page }) => {
  const panel = await open(page);
  const names = panel.locator(".layer-name");
  const selected = panel.getByRole("option", { selected: true }).locator(".layer-name");
  const multiple = panel.getByRole("button", { name: "Select multiple" });
  await names.nth(0).tap();
  await names.nth(1).tap();
  await expect(selected).toHaveText(["Note: Note 2"]);
  await multiple.tap();
  await names.nth(0).tap();
  await names.nth(2).tap();
  await names.nth(1).tap();
  await expect(selected).toHaveText(["Note: Note 3", "Note: Note 1"]);
  await expect(panel.getByRole("status")).toHaveText("2 selected");
  await panel.getByRole("button", { name: "Done", exact: true }).tap();
  await expect(selected).toHaveCount(2);
  await panel.getByRole("button", { name: "Group", exact: true }).tap();
  await expect(selected).toHaveText(["Group · 2 items"]);
  await multiple.tap();
  await names.nth(1).tap();
  await expect(panel.getByRole("status")).toHaveText("3 selected");
  await names.first().tap();
  await expect(selected).toHaveText(["Note: Note 2"]);
  await panel.getByRole("button", { name: "Close layers" }).tap();
  await page.locator('[data-tour="layers"]').tap();
  await expect(multiple).toBeVisible();
  await names.nth(2).tap();
  await expect(selected).toHaveText(["Note: Note 0"]);
});

test("multiple picks skip protected layers, survive filtering, and reset with the board", async ({ page }) => {
  const panel = await open(page);
  const rows = panel.getByRole("option");
  const count = panel.getByRole("status");
  const multi = panel.getByRole("button", { name: "Select multiple" });
  await rows.nth(2).getByRole("button", { name: "Lock so it stays put" }).tap();
  await rows.nth(3).getByRole("button", { name: "Hide from the board" }).tap();
  await multi.tap();
  await rows.first().locator(".layer-name").tap();
  await rows.nth(2).locator(".layer-name").tap();
  await rows.nth(3).locator(".layer-name").tap();
  await expect(count).toHaveText("1 selected");
  await panel.getByRole("tab", { name: "Overlapping" }).tap();
  await rows.nth(1).locator(".layer-name").tap();
  await expect(count).toHaveText("2 selected");
  await page.evaluate(() => (window as any).whitey.editor.load([], { x: 0, y: 0, zoom: 1 }));
  await expect(panel.getByRole("tab", { name: "All" })).toHaveAttribute("aria-selected", "true");
  await expect(multi).toBeDisabled();
  await expect(count).toHaveText("");
});

test("touch scrolls long lists without editing, and the grip still moves a whole layer", async ({ page }) => {
  const panel = await open(page, 32);
  const rows = panel.getByRole("option");
  const cdp = await page.context().newCDPSession(page);
  const drag = async (target: string, dy: number) => {
    const box = (await rows.nth(1).locator(target).boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    for (let i = 0; i <= 8; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: i ? "touchMove" : "touchStart", touchPoints: [{ x, y: y + dy * i / 8 }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await drag(".layer-handle", -61);
  await expect(rows.first()).toContainText("Note 30");
  await page.keyboard.press("Control+z");
  await expect(rows.first()).toContainText("Note 31");
  await panel.getByRole("button", { name: "Select multiple" }).tap();
  await rows.first().locator(".layer-name").tap();
  await expect(panel.getByRole("status")).toHaveText("1 selected");
  await drag(".layer-name", -71);
  await expect.poll(() => panel.getByRole("listbox").evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect(panel.getByRole("status")).toHaveText("1 selected");
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
});

test("the full Menu target stays reachable beside Layers on small phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 710 });
  const panel = await open(page);
  await panel.getByRole("button", { name: "Close layers" }).tap();
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  for (const width of [320, 345, 346, 360]) {
    await page.setViewportSize({ width, height: 710 });
    const bounds = (await menu.boundingBox())!;
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 8);
    await expect(page.locator(".zoom-box").getByRole("button", { name: "Fit everything in view" })).toBeInViewport();
    await expect(page.locator(".appbar .tb-fit")).toBeVisible({ visible: width >= 346 });
  }
});

test("multiple selection fits in landscape and leaves room to pick another layer", async ({ page }) => {
  const panel = await open(page);
  await panel.getByRole("button", { name: "Select multiple" }).tap();
  await panel.locator(".layer-name").nth(0).tap();
  await panel.locator(".layer-name").nth(1).tap();
  await page.setViewportSize({ width: 640, height: 320 });
  await expect(panel.getByRole("button", { name: "Group", exact: true })).toBeInViewport();
  const list = (await panel.getByRole("listbox").boundingBox())!;
  const row = (await panel.getByRole("option").first().boundingBox())!;
  expect(list.height).toBeGreaterThanOrEqual(2 * row.height);
});
