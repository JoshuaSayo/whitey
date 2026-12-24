import { test, expect, type Page } from "@playwright/test";

const items = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as any[]);
const layout = (p: Page, name: string) => p.locator(".row-picks").getByRole("button", { name, exact: true });

async function start(p: Page, phone = false) {
  await p.addInitScript((phone) => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
  }, phone);
  await p.goto("/");
  await expect(p.locator(".save-state")).toHaveText(/Saved|New board/);
}
async function openLayouts(p: Page) {
  await p.getByRole("button", { name: "Menu", exact: true }).click();
  await p.locator(".main-menu").getByText("Comics & replay", { exact: true }).click();
  await p.locator(".menu-item").filter({ hasText: "Panel layouts" }).click();
  await expect(p.locator(".row-picks button")).toHaveCount(9);
}
/** The newest `n` panels on screen, once the camera has stopped. */
async function onScreen(p: Page, n: number) {
  await expect.poll(() => p.evaluate(() => (window as any).whitey.editor.gliding)).toBe(false);
  return p.evaluate((n) => {
    const { items, view: v } = (window as any).whitey.editor;
    const row = items.slice(-n);
    const at = (x: number, y: number) => [(x - v.x) * v.zoom, (y - v.y) * v.zoom];
    const [left, top] = at(Math.min(...row.map((i: any) => i.x1)), Math.min(...row.map((i: any) => i.y1)));
    const [right, bottom] = at(Math.max(...row.map((i: any) => i.x2)), Math.max(...row.map((i: any) => i.y2)));
    return { left, top, right, bottom };
  }, n);
}

test("rows stack below each other, clip the pen and undo one at a time", async ({ page: p }) => {
  await start(p);
  await openLayouts(p);
  const tool = await p.locator("#stage").getAttribute("data-tool");
  await layout(p, "Wide").click();
  await layout(p, "Slanted").click();
  const row = await onScreen(p, 2);
  const shelf = (await p.locator(".comic-shelf").boundingBox())!;
  expect(row.right).toBeLessThan(shelf.x);
  expect(row.top).toBeGreaterThan(0);
  expect(row.bottom).toBeLessThan(800);
  const [wide, left, right] = await items(p);
  expect(left.y1).toBeGreaterThan(wide.y2);
  expect([left.x1, right.x2]).toEqual([wide.x1, wide.x2]);

  // The tool she had stays on, so the next stroke lands in a panel.
  await expect(p.locator("#stage")).toHaveAttribute("data-tool", tool!);
  await p.mouse.move(row.left + 40, row.top + 60);
  await p.mouse.down();
  await p.mouse.move(row.left + 120, row.top + 90, { steps: 8 });
  await p.mouse.up();
  await expect.poll(async () => (await items(p)).at(-1).panelId).toBe(left.id);

  const undo = p.getByRole("button", { name: /^Undo/ }).first();
  await undo.click();
  await undo.click();
  expect(await items(p)).toHaveLength(1);
});

test("dragging a row drops it under the pointer", async ({ page: p }) => {
  await start(p);
  await openLayouts(p);
  const b = (await layout(p, "Wide").boundingBox())!;
  await p.mouse.move(b.x + 20, b.y + 20);
  await p.mouse.down();
  await p.mouse.move(420, 480, { steps: 10 });
  await expect(p.locator(".comic-ghost")).toHaveText("Wide");
  await p.mouse.up();
  await expect.poll(async () => (await items(p)).length).toBe(1);
  const r = await onScreen(p, 1);
  expect((r.left + r.right) / 2).toBeCloseTo(420, 0);
  expect((r.top + r.bottom) / 2).toBeCloseTo(480, 0);
});

test("a row added in a focused frame belongs to that frame and leaves the rest alone", async ({ page: p }) => {
  await start(p);
  await openLayouts(p);
  await layout(p, "Wide").click();
  await p.evaluate(() => {
    const e = (window as any).whitey.editor;
    const [a] = e.items;
    const frame = { ...a, id: "page", frame: "Page", panel: undefined, x1: a.x1 + 2000, x2: a.x2 + 2100, y2: a.y2 + 900 };
    const inside = { ...a, id: "inside", frameId: "page", x1: a.x1 + 2050, x2: a.x2 + 2050, y1: a.y1 + 50 };
    e.commit([a, frame, inside], "Seed", []);
    e.enterFrameFocus("page");
  });
  await layout(p, "Two").click();
  const all = await items(p);
  expect(all).toHaveLength(5);
  expect(all.slice(-2).map((i) => i.frameId)).toEqual(["page", "page"]);
  expect(all[3].x1).toBe(all[2].x1);
});

for (const [name, width, height] of [["upright", 393, 851], ["sideways", 851, 393], ["small", 320, 568]] as const)
  test(`phone ${name}: every row can be reached and shows where it landed`, async ({ page: p }) => {
    await p.setViewportSize({ width, height });
    await start(p, true);
    await openLayouts(p);
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await layout(p, "Big right").click();
    await layout(p, "Steps").click();
    const row = await onScreen(p, 2);
    const shelf = (await p.locator(".comic-shelf").boundingBox())!;
    expect(row.left).toBeGreaterThanOrEqual(0);
    expect(row.right).toBeLessThanOrEqual(width);
    expect(row.top).toBeGreaterThan(0);
    // A sheet along the bottom may cover the end of a tall row, never its top.
    if (shelf.width > width * 0.8) expect(row.top).toBeLessThan(shelf.y - 60);
    else expect(row.right).toBeLessThanOrEqual(shelf.x);
  });

test.describe("by touch", () => {
  test.use({ hasTouch: true, viewport: { width: 393, height: 640 } });

  test("a swipe on a row scrolls the list, and holding first drags the row", async ({ page: p }) => {
    await start(p, true);
    await openLayouts(p);
    const cdp = await p.context().newCDPSession(p);
    const touch = (type: string, x = 0, y = 0) =>
      cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const scrolled = () => p.locator(".comic-shelf section").evaluate((e) => e.scrollTop);
    const middle = async (name: string) => {
      const b = (await layout(p, name).boundingBox())!;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };

    // The swipe ends over the board, which must not count as dropping the row there.
    const from = await middle("Three");
    await touch("touchStart", from.x, from.y);
    for (let i = 1; i <= 12; i++) await touch("touchMove", from.x, from.y + ((120 - from.y) * i) / 12);
    await touch("touchEnd");
    await expect.poll(scrolled).toBeGreaterThan(20);
    expect(await items(p)).toHaveLength(0);
    await expect(p.locator(".comic-ghost")).toHaveCount(0);

    await layout(p, "Big right").scrollIntoViewIfNeeded();
    const before = await scrolled();
    const row = await middle("Big right");
    await touch("touchStart", row.x, row.y);
    await expect(p.locator(".comic-ghost")).toHaveText("Big right");
    for (let i = 1; i <= 12; i++) await touch("touchMove", row.x + ((200 - row.x) * i) / 12, row.y + ((160 - row.y) * i) / 12);
    await touch("touchEnd");
    await expect.poll(async () => (await items(p)).length).toBeGreaterThan(1);
    expect(await scrolled()).toBe(before);
    const at = await onScreen(p, (await items(p)).length);
    expect((at.left + at.right) / 2).toBeCloseTo(200, 0);
    expect((at.top + at.bottom) / 2).toBeCloseTo(160, 0);
  });
});
