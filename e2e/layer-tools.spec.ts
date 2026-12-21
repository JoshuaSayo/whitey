import { expect, test, type Page } from "@playwright/test";

const note = (id: string, text: string, frameId?: string) => ({
  id, type: "note", color: "#ffeaa8", text, fontSize: 18, frameId, x: 100, y: 240, w: 120, h: 80,
});
const stroke = (id: string) => ({
  id, type: "stroke", color: "#222", width: 3, pressure: false, points: [110, 260, 0.5, 180, 260, 0.5],
});
const samples = [note("a", "Bottom"), stroke("first"), stroke("second"), note("b", "Between"), note("c", "Top")];

async function open(page: Page, items: object[] = samples, mobile = false) {
  await page.addInitScript(({ items, mobile }) => {
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 18, view: { x: 0, y: 0, zoom: 1 },
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.2.2" },
      items,
    }));
  }, { items, mobile });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  if (mobile) {
    await page.getByRole("button", { name: "Menu", exact: true }).tap();
    await page.locator(".main-menu").getByText("View & layers").tap();
    await page.locator(".popover").getByText("View layers").tap();
  } else {
    await page.locator('[data-tour="layers"]').click();
  }
  const panel = page.locator("#layers");
  await expect(panel.getByRole("option").first()).toBeVisible();
  return panel;
}

const order = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items.map((i: { id: string }) => i.id));

test("find a member by name, frame, type and state without revealing hidden text", async ({ page }) => {
  const panel = await open(page, [
    { id: "sheet", type: "shape", kind: "rect", frame: "Worksheet", color: "#ff6600", x1: 50, y1: 150, x2: 580, y2: 600, width: 2, fill: false },
    { ...note("outside", "Cafe outside"), x: 1800 },
    { ...note("inside", "Café Rose", "sheet"), locked: true },
    { ...note("hidden", "A private clue"), hidden: true }, stroke("ink"),
  ]);
  const names = panel.locator(".layer-name");
  await expect(panel).not.toContainText("private clue");
  await panel.getByRole("button", { name: "Find layers" }).click();
  const search = panel.getByRole("searchbox", { name: "Search layers" });
  await search.fill("cafe");
  await expect(names).toHaveText(["Note: Café Rose", "Note: Cafe outside"]);
  await panel.getByLabel("Layer frame").selectOption({ label: "Worksheet" });
  await panel.getByLabel("Layer type").selectOption("note");
  await panel.getByLabel("Layer state").selectOption("locked");
  await expect(names).toHaveText(["Note: Café Rose"]);
  await panel.getByRole("button", { name: "Unlock so it can be moved" }).click();
  await expect(panel.locator(".layers-empty")).toContainText("No matching layers");
  await panel.getByRole("button", { name: "Clear layer filters" }).click();
  await panel.getByLabel("Layer state").selectOption("hidden");
  await expect(names).toHaveText(["Hidden note"]);
  await search.fill("private");
  await expect(names).toHaveCount(0);
  await panel.getByRole("button", { name: "Clear layer filters" }).click();
  await search.fill("outside");
  await names.first().click();
  await expect(panel.getByRole("listbox").getByRole("option", { selected: true })).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).whitey.editor.view.x)).toBeGreaterThan(0);
});

test("a closed list picks up edits and forgets search results and previews on a board switch", async ({ page }) => {
  const panel = await open(page, [note("n", "Old page")]);
  const rows = panel.locator(".layer-name");
  const toggle = page.locator('[data-tour="layers"]');
  const close = panel.getByRole("button", { name: "Close layers" });
  await panel.getByRole("button", { name: "Find layers" }).click();
  const query = panel.getByRole("searchbox");
  await query.fill("old");
  await expect(rows).toHaveText(["Note: Old page"]);
  await close.click();
  await toggle.click();
  await expect(query).toBeHidden();
  await expect(rows).toHaveText(["Note: Old page"]);
  await close.click();
  await page.evaluate(item => (window as any).whitey.editor.commit([item], "Edit"), note("n", "Edited page"));
  await toggle.click();
  await expect(rows).toHaveText(["Note: Edited page"]);
  await close.click();
  await page.evaluate(item => {
    const ed = (window as any).whitey.editor;
    ed.load([item], ed.view);
  }, { ...note("n", "Other board"), hidden: true });
  await toggle.click();
  await expect(rows).toHaveCount(1);
  await expect(rows).not.toContainText(/Old page|Edited page|Other board/);
  await panel.getByRole("button", { name: "Find layers" }).click();
  await expect(query).toHaveValue("");
  await query.fill("old");
  await expect(rows).toHaveCount(0);
});

test("search works across virtualized rows and offers keyboard selection", async ({ page }) => {
  const panel = await open(page, Array.from({ length: 1000 }, (_, i) => note(String(i), "Lesson " + i)));
  const rows = panel.getByRole("listbox").getByRole("option");
  expect(await rows.count()).toBeLessThan(40);
  await panel.getByRole("button", { name: "Find layers" }).click();
  const search = panel.getByRole("searchbox");
  // A short panel initially virtualizes just a handful of rows. Rotating the
  // screen should fill the larger list without requiring a manual scroll.
  await page.setViewportSize({ width: 640, height: 320 });
  await search.fill("Lesson");
  await page.setViewportSize({ width: 1280, height: 930 });
  await expect(rows.nth(8)).toBeInViewport();
  await search.fill("Lesson 0");
  await expect(rows).toHaveCount(1);
  await rows.first().focus();
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("listbox").getByRole("option", { selected: true })).toHaveText("Note: Lesson 0");
  await page.evaluate(() => (window as any).whitey.editor.load([], { x: 0, y: 0, zoom: 1 }));
  await expect(search).toBeHidden();
  await expect(panel.locator(".layers-empty")).toContainText("Nothing here yet");
});

for (const filtered of [false, true]) {
  test(`selecting and resizing keep a visible layer grip and keyboard focus (${filtered ? "filtered" : "all"})`, async ({ page }) => {
    const panel = await open(page);
    const rows = panel.getByRole("listbox").getByRole("option");
    if (filtered) {
      await panel.getByRole("button", { name: "Find layers" }).click();
      await panel.getByLabel("Layer type").selectOption("note");
      await expect(rows).toHaveCount(3);
    }
    const row = rows.nth(1);
    await row.focus();
    const grip = await row.locator(".layer-handle").elementHandle();
    await page.keyboard.press("Enter");
    await expect(row).toHaveAttribute("aria-selected", "true");
    await page.setViewportSize({ width: 1230, height: 744 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await grip.evaluate(el => el.isConnected)).toBe(true);
    await expect(row).toBeFocused();
  });
}

test("dragging a selected row moves the picks as a block in one undo step", async ({ page }) => {
  const panel = await open(page);
  const rows = panel.getByRole("option");
  await rows.nth(1).click();
  await rows.nth(3).click({ modifiers: ["Control"] });
  const from = (await rows.nth(1).locator(".layer-handle").boundingBox())!;
  const target = (await rows.first().boundingBox())!;
  await page.mouse.move(from.x + 8, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 8, target.y + 3, { steps: 8 });
  await page.mouse.up();
  expect(await order(page)).toEqual(["first", "second", "c", "a", "b"]);
  await page.keyboard.press("Control+z");
  expect(await order(page)).toEqual(samples.map(i => i.id));
  await page.keyboard.press("Control+y");
  expect(await order(page)).toEqual(["first", "second", "c", "a", "b"]);
});

test("Frame focus limits results and leaves every unrelated stacking slot untouched", async ({ page }) => {
  const panel = await open(page, [
    { id: "sheet", type: "shape", kind: "rect", frame: "Worksheet", color: "#ff6600", x1: 50, y1: 150, x2: 580, y2: 600, width: 2, fill: false },
    note("a", "First", "sheet"), note("loose", "Private"), note("b", "Second", "sheet"),
  ]);
  await panel.getByRole("button", { name: "Close layers" }).click();
  await page.evaluate(() => (window as any).whitey.editor.setTool("lasso"));
  await page.mouse.dblclick(120, 165);
  await expect(page.getByRole("group", { name: "Frame focus" })).toBeVisible();
  await page.locator('[data-tour="layers"]').click();
  const names = panel.locator(".layer-name");
  await expect(names).toHaveText(["Note: Second", "Note: First"]);
  await panel.getByRole("button", { name: "Find layers" }).click();
  await expect(panel.getByLabel("Layer frame")).toBeHidden();
  await panel.getByRole("searchbox").fill("Private");
  await expect(names).toHaveCount(0);
  await panel.getByRole("button", { name: "Clear layer filters" }).click();
  await names.last().click();
  await panel.getByRole("button", { name: "Move", exact: true }).click();
  await names.first().click();
  expect(await order(page)).toEqual(["sheet", "b", "loose", "a"]);
  await page.keyboard.press("Control+z");
  expect(await order(page)).toEqual(["sheet", "a", "loose", "b"]);
});

test.describe("phone layers", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 710 } });

  test("covered selection actions leave the accessibility tree and return after resize or dismissal", async ({ page }) => {
    const panel = await open(page, samples, true);
    await panel.getByRole("button", { name: "Select multiple" }).tap();
    await panel.locator(".layer-name").nth(0).tap();
    await panel.locator(".layer-name").nth(1).tap();
    const group = page.getByRole("button", { name: "Group", exact: true });
    await expect(group).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Done", exact: true })).toHaveCount(1);
    const outside = page.locator("#contextbar").getByRole("button", { name: "Group", exact: true });
    await expect(outside).toHaveCount(0);
    await page.setViewportSize({ width: 1240, height: 810 });
    await expect(outside).toBeVisible();
    await page.setViewportSize({ width: 360, height: 700 });
    await expect(outside).toHaveCount(0);
    await panel.getByRole("button", { name: "Close layers" }).tap();
    await expect(outside).toBeVisible();
  });

  test("use Move to place two layers below a filtered target, or cancel without changing the stack", async ({ page }) => {
    const panel = await open(page, samples, true);
    await panel.getByRole("button", { name: "Select multiple" }).tap();
    const layer = (label: string) => panel.locator(".layer-name").filter({ hasText: label });
    await layer("Top").tap();
    await layer("Between").tap();
    const move = panel.getByRole("button", { name: "Move", exact: true });
    await move.tap();
    await panel.getByRole("button", { name: "Cancel", exact: true }).tap();
    expect(await order(page)).toEqual(samples.map(i => i.id));
    await move.tap();
    await panel.getByRole("button", { name: "Below", exact: true }).tap();
    await panel.getByRole("button", { name: "Find layers" }).tap();
    await page.setViewportSize({ width: 640, height: 320 });
    const list = (await panel.getByRole("listbox").boundingBox())!;
    expect(list.height).toBeGreaterThanOrEqual(96);
    await panel.getByRole("searchbox").fill("Bottom");
    await layer("Bottom").tap();
    expect(await order(page)).toEqual(["b", "c", "a", "first", "second"]);
    await page.getByRole("button", { name: "Undo", exact: true }).tap();
    expect(await order(page)).toEqual(samples.map(i => i.id));
  });

  test("a single stroke can leave its Drawing via its own touch grip", async ({ page }) => {
    const panel = await open(page, samples, true);
    await panel.getByRole("button", { name: "Show what's in this drawing" }).tap();
    const from = (await panel.locator('.layer-row[data-key="first"] .layer-handle').boundingBox())!;
    const to = (await panel.getByRole("option").first().boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const x = from.x + from.width / 2, y = from.y + from.height / 2;
    for (let i = 0; i <= 12; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: i ? "touchMove" : "touchStart", touchPoints: [{ x, y: y + (to.y + 4 - y) * i / 12 }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect(await order(page)).toEqual(["a", "second", "b", "c", "first"]);
    await page.keyboard.press("Control+z");
    expect(await order(page)).toEqual(samples.map(i => i.id));
  });
});
