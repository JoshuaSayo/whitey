import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const note = (id: string, x: number, y: number) => ({
  id, type: "note", x, y, w: 120, h: 100, text: id, fontSize: 18, color: "lemon",
});
async function open(page: Page, mobile = false) {
  const items = mobile
    ? [note("A", 20, 125), note("B", 185, 330)]
    : [note("A", 150, 300), note("B", 810, 300), note("C", 810, 540)];
  await page.addInitScript(({ items, mobile }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 7, items, view: { x: 0, y: 0, zoom: 1 },
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.22" },
    }));
  }, { items, mobile });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
}
const line = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items.at(-1));
const edit = (page: Page) => page.locator("#contextbar").getByRole("button", { name: "Connector", exact: true });

async function drag(page: Page, x: number, y: number, toX: number, toY: number, hold = false) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(toX, toY, { steps: 28 });
  if (hold) await page.waitForTimeout(850);
  await page.mouse.up();
}

async function useShape(page: Page, kind: "line" | "arrow") {
  await page.evaluate(kind => {
    const ed = (window as any).whitey.editor;
    ed.shapeKind = kind;
    ed.setTool("shape");
  }, kind);
}

for (const kind of ["line", "arrow"] as const) {
  test(`free vector: ${kind} keeps both points over notes, through a crossing and after reopening`, async ({ page }) => {
    await open(page);
    await useShape(page, kind);
    await page.mouse.move(176, 314);
    await page.mouse.down();
    await page.mouse.move(928, 385, { steps: 6 });
    const preview = await page.evaluate(() => (window as any).whitey.editor.live.shape);
    await page.mouse.up();
    const original = await line(page);
    const points = { x1: 176, y1: 314, x2: 928, y2: 385 };
    expect(preview).toMatchObject({ kind, ...points });
    expect(original).toMatchObject({ kind, ...points });
    expect(original.connector).toBeUndefined();
    await page.keyboard.press("l");
    await page.mouse.click(552, 350);
    await expect(page.locator("#contextbar").getByRole("button", { name: "Rotate", exact: true })).toBeVisible();
    await drag(page, 928, 385, 142, 569);
    expect(await line(page)).toMatchObject({ x1: 176, y1: 314, x2: 142, y2: 569 });
    await drag(page, 176, 314, 833, 602);
    const moved = await line(page);
    expect(moved).toMatchObject({ x1: 833, y1: 602, x2: 142, y2: 569 });
    expect(moved.connector).toBeUndefined();
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+z");
    expect(await line(page)).toEqual(original);
    await page.keyboard.press("Control+y");
    await page.keyboard.press("Control+y");
    await expect(page.locator(".save-state")).toHaveText(/Saved/);
    await page.reload();
    await expect(page.locator(".save-state")).toHaveText(/Saved/);
    expect(await line(page)).toEqual(moved);
  });
}

test("free vector: the context bar leaves a right-to-left line's turn handle reachable", async ({ page }) => {
  await open(page);
  await useShape(page, "line");
  await drag(page, 690, 470, 330, 470);
  await page.keyboard.press("l");
  await page.mouse.click(510, 470);
  const bar = page.locator("#contextbar");
  await expect(bar).toBeVisible();
  const b = (await bar.boundingBox())!;
  expect(b.y + b.height <= 434 - 12 || b.y >= 470 + 12).toBe(true);
  await drag(page, 510, 434, 546, 470);
  const turned = await line(page);
  expect(turned.x1).toBeCloseTo(510);
  expect(turned.y1).toBeCloseTo(650);
  expect(turned.x2).toBeCloseTo(510);
  expect(turned.y2).toBeCloseTo(290);
});

test("free vector: move the entire line, use Shift to aim and drag an end back to its origin", async ({ page }) => {
  await open(page);
  await useShape(page, "arrow");
  await drag(page, 330, 465, 573, 465);
  await page.keyboard.press("l");
  await page.mouse.click(463, 465);
  await drag(page, 461, 465, 465, 398);
  const placed = await line(page);
  expect(placed).toMatchObject({ x1: 334, y1: 398, x2: 577, y2: 398 });
  await page.keyboard.down("Shift");
  await drag(page, 334, 398, 333, 391);
  await page.keyboard.up("Shift");
  const angled = await line(page);
  expect(angled.y1).toBeCloseTo(398);
  expect(angled.x1).toBeCloseTo(577 - Math.hypot(244, 7));
  await drag(page, 577, 398, 333, 398);
  expect(await line(page)).toEqual(angled);
  await page.mouse.move(577, 398);
  await page.mouse.down();
  await page.mouse.move(582, 492);
  await page.mouse.move(577, 398);
  await page.mouse.up();
  expect(await line(page)).toEqual(angled);
  // No change means no extra undo step.
  await page.keyboard.press("Control+z");
  expect(await line(page)).toEqual(placed);
});

test("free vector: editing an endpoint turns just that end, without a box resize or a snap", async ({ page }) => {
  await open(page);
  await useShape(page, "line");
  await drag(page, 310, 464, 630, 464);
  await page.keyboard.press("l");
  await page.mouse.click(490, 464);
  await drag(page, 630, 464, 620, 223);
  expect(await line(page)).toMatchObject({ x1: 310, y1: 464, x2: 620, y2: 223 });
  await drag(page, 310, 464, 899, 353);
  expect(await line(page)).toMatchObject({ x1: 899, y1: 353, x2: 620, y2: 223 });
  expect((await line(page)).connector).toBeUndefined();
  // The empty corner of a line's bounds is board space, not a move target.
  await drag(page, 625, 349, 633, 363);
  expect(await line(page)).toMatchObject({ x1: 899, y1: 353, x2: 620, y2: 223 });
});

test("free vector: release coordinates win when Windows delivers no final move", async ({ page }) => {
  await open(page);
  await useShape(page, "line");
  const cdp = await page.context().newCDPSession(page);
  const draw = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, y: number) =>
    cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1 });
  await draw("mousePressed", 310, 468);
  await draw("mouseMoved", 536, 468);
  await draw("mouseReleased", 631, 468);
  expect(await line(page)).toMatchObject({ x1: 310, y1: 468, x2: 631, y2: 468 });
  await page.keyboard.press("l");
  await page.mouse.click(453, 468);
  await draw("mousePressed", 631, 468);
  await draw("mouseReleased", 472, 206);
  expect(await line(page)).toMatchObject({ x1: 310, y1: 468, x2: 472, y2: 206 });
  await draw("mousePressed", 391, 337);
  await draw("mouseMoved", 405, 363);
  await draw("mouseReleased", 421, 385);
  expect(await line(page)).toMatchObject({ x1: 340, y1: 516, x2: 502, y2: 254 });
});

test("free vector: detach an existing connection, rotate about its center and undo the two steps", async ({ page }) => {
  await open(page);
  await page.keyboard.press("c");
  await drag(page, 210, 350, 870, 350);
  const attached = await line(page);
  const bar = page.locator("#contextbar");
  await bar.getByRole("button", { name: "Detach", exact: true }).click({ timeout: 2200 });
  const free = await line(page);
  expect(free.connector?.from).toBeUndefined();
  expect(free.connector?.to).toBeUndefined();
  await bar.getByRole("button", { name: "Rotate", exact: true }).click();
  const turned = await line(page);
  expect(turned.x1).toBeCloseTo(540);
  expect(turned.x2).toBeCloseTo(540);
  expect(turned.y1).toBeCloseTo(80);
  expect(turned.y2).toBeCloseTo(620);
  await page.keyboard.press("Control+z");
  expect(await line(page)).toEqual(free);
  await page.keyboard.press("Control+z");
  expect(await line(page)).toEqual(attached);
});

test("a connector follows a note, keeps its style through undo, save, reload and SVG export", async ({ page }) => {
  await open(page);
  await page.keyboard.press("c");
  await drag(page, 210, 350, 870, 350);
  expect(await line(page)).toMatchObject({ x1: 270, x2: 810, connector: { from: "A", to: "B" } });
  await edit(page).click();
  const menu = page.locator(".connector-menu");
  await expect(menu).toContainText("Both ends attached");
  await menu.getByText("Curved").click();
  await menu.getByText("Both", { exact: true }).click();
  await menu.getByLabel("Connector label").fill("Rain & shine");
  await menu.getByText("Apply").click();
  const styled = await line(page);
  expect(styled.connector).toMatchObject({ route: "curved", heads: "both", label: "Rain & shine" });
  await page.keyboard.press("Control+z");
  expect((await line(page)).connector.route).toBe("straight");
  await page.keyboard.press("Control+y");
  expect(await line(page)).toEqual(styled);
  await drag(page, 210, 350, 310, 350);
  expect(await line(page)).toMatchObject({ x1: 370, x2: 810, connector: styled.connector });
  await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  expect(await line(page)).toMatchObject({ x1: 370, x2: 810, connector: styled.connector });
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.locator("dialog");
  await dialog.getByRole("radio", { name: "SVG" }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export SVG" }).click();
  await expect(dialog).toBeHidden();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.svg$/);
  const svg = await readFile(await file.path(), "utf8");
  expect(svg).toContain("Rain &amp; shine");
  expect(svg).toContain(" Q");
  expect(svg.match(/<polyline /g)).toHaveLength(2);
});

test("drag a ring to reattach, free one end, undo and detach both", async ({ page }) => {
  await open(page);
  await page.keyboard.press("c");
  await drag(page, 210, 350, 870, 350);
  await drag(page, 810, 350, 870, 590);
  const moved = await line(page);
  expect(moved.connector).toMatchObject({ from: "A", to: "C" });
  await drag(page, moved.x2, moved.y2, 620, 630);
  expect((await line(page)).connector.to).toBeUndefined();
  await page.keyboard.press("Control+z");
  expect(await line(page)).toEqual(moved);
  await edit(page).click();
  await page.locator(".connector-menu").getByText("Detach").click();
  expect(await line(page)).toMatchObject({ kind: "arrow", x1: moved.x1, y1: moved.y1, x2: moved.x2, y2: moved.y2 });
  expect((await line(page)).connector).toBeUndefined();
});

async function connectOnHold(page: Page) {
  await page.keyboard.press("Control+,");
  const toggle = page.locator('[data-pref="connect-on-hold"]');
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings")!).connectOnHold)).toBe(true);
}

test("free vector: a held pen line stays where drawn until I opt in to attaching", async ({ page }) => {
  await open(page);
  await page.keyboard.press("p");
  await drag(page, 178, 319, 904, 381, true);
  const drawn = await line(page);
  expect(drawn).toMatchObject({ kind: "line", x1: 178, y1: 319, x2: 904, y2: 381 });
  expect(drawn.connector).toBeUndefined();
  await connectOnHold(page);
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.keyboard.press("p");
  await drag(page, 210, 350, 870, 350, true);
  expect(await line(page)).toMatchObject({ kind: "line", connector: { from: "A", to: "B", heads: "none" } });
  await useShape(page, "arrow");
  await drag(page, 187, 375, 880, 322);
  expect((await line(page)).connector).toBeUndefined();
});

test("free vector: drag the turn handle, keep length, cancel a second edit and undo once", async ({ page }) => {
  await open(page);
  await useShape(page, "line");
  await drag(page, 318, 462, 618, 462);
  const before = await line(page);
  await page.keyboard.press("l");
  await page.mouse.click(450, 462);
  await drag(page, 468, 498, 420, 462);
  const after = await line(page);
  expect(after.x1).toBeCloseTo(468);
  expect(after.x2).toBeCloseTo(468);
  expect(after.y1).toBeCloseTo(312);
  expect(after.y2).toBeCloseTo(612);
  await page.mouse.move(468, 312);
  await page.mouse.down();
  await page.mouse.move(380, 263, { steps: 6 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect(await line(page)).toEqual(after);
  await page.keyboard.press("Control+z");
  expect(await line(page)).toEqual(before);
});

test("pen hold between two notes sticks the straightened line to both", async ({ page }) => {
  await open(page);
  await connectOnHold(page);
  await page.keyboard.press("p");
  await drag(page, 210, 350, 870, 350, true);
  expect(await line(page)).toMatchObject({ kind: "line", connector: { from: "A", to: "B", heads: "none" } });
});

test("a pen-drawn barb and hold creates an attached arrow", async ({ page }) => {
  await open(page);
  await connectOnHold(page);
  await page.keyboard.press("p");
  const cdp = await page.context().newCDPSession(page);
  const pen = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, y: number) =>
    cdp.send("Input.dispatchMouseEvent", {
      type, x, y, pointerType: "pen", button: "left", buttons: type === "mouseReleased" ? 0 : 1, force: 0.6,
    });
  await pen("mousePressed", 210, 350);
  for (let i = 1; i <= 33; i++) await pen("mouseMoved", 210 + 20 * i, 350);
  for (let i = 1; i <= 7; i++) await pen("mouseMoved", 870 - 13 * i, 350 - 8 * i);
  await page.waitForTimeout(850);
  await pen("mouseReleased", 779, 294);
  expect(await line(page)).toMatchObject({ kind: "arrow", connector: { from: "A", to: "B", heads: "end" } });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 320, height: 600 }, hasTouch: true, isMobile: true });
  test("free vector: on a phone drag either end without disturbing the other", async ({ page }) => {
    await open(page, true);
    await page.locator(".add-btn").tap();
    await page.locator(".sheet-tile").getByText("Line", { exact: true }).tap();
    const cdp = await page.context().newCDPSession(page);
    async function stroke(x: number, y: number, dx: number, dy: number) {
      for (let i = 0; i <= 10; i++) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: i ? "touchMove" : "touchStart",
          touchPoints: [{ x: x + dx * i / 10, y: y + dy * i / 10, id: 1 }],
        });
      }
      await page.waitForTimeout(180);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await stroke(74, 157, 176, 204);
    expect(await line(page)).toMatchObject({ kind: "line", x1: 74, y1: 157, x2: 250, y2: 361 });
    await page.keyboard.press("l");
    await page.touchscreen.tap(162, 259);
    await stroke(250, 361, -160, 0);
    expect(await line(page)).toMatchObject({ x1: 74, y1: 157, x2: 90, y2: 361 });
    await stroke(74, 157, 176, 28);
    expect(await line(page)).toMatchObject({ x1: 250, y1: 185, x2: 90, y2: 361 });
    expect((await line(page)).connector).toBeUndefined();
  });

  test("Add offers Connector and the whole editing panel fits", async ({ page }) => {
    await open(page, true);
    await page.locator(".add-btn").tap();
    await page.locator(".sheet-tile").getByText("Connector").tap();
    const cdp = await page.context().newCDPSession(page);
    for (let i = 0; i <= 10; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: i === 0 ? "touchStart" : "touchMove",
        touchPoints: [{ x: 80 + 16.5 * i, y: 175 + 20.5 * i, id: 1 }],
      });
    }
    // Settle on B before lifting. A fling suppresses the next tap in Chromium.
    await page.waitForTimeout(180);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await edit(page).tap();
    const menu = page.locator(".connector-menu");
    await expect(menu).toBeVisible();
    expect(await menu.evaluate(el => {
      const b = el.getBoundingClientRect();
      return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && el.scrollWidth <= el.clientWidth;
    })).toBe(true);
    await expect(page.locator(".connector-hint")).toHaveCount(0);
    await menu.getByText("Elbow").tap();
    await menu.getByText("Apply").tap();
    expect((await line(page)).connector).toMatchObject({ from: "A", to: "B", route: "elbow" });
  });
});

test("on a phone on its side the keyboard leaves the label and Apply in view", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 360 }, hasTouch: true, isMobile: true });
  await open(page, true);
  await page.evaluate(() => {
    const { editor: ed } = (window as any).whitey;
    ed.setTool("lasso");
    ed.commit([...ed.items, { id: "L", type: "shape", kind: "arrow", x1: 200, y1: 180, x2: 420, y2: 200, color: "#26262e", width: 3, connector: { route: "straight", heads: "end" } }], "Test", ["L"]);
  });
  await edit(page).click();
  const menu = page.locator(".connector-menu"), label = menu.getByLabel("Connector label");
  await label.fill("Rain");
  // Android makes the page shorter by the keyboard's height.
  for (const height of [190, 130]) {
    await page.setViewportSize({ width: 800, height });
    for (const part of [label, menu.getByText("Apply")]) {
      await expect.poll(async () => {
        const b = (await part.boundingBox())!;
        return b.y >= 0 && b.y + b.height <= height;
      }).toBe(true);
    }
  }
  await menu.getByText("Apply").tap();
  expect((await line(page)).connector.label).toBe("Rain");
  await page.close();
});
