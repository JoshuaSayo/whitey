import { expect, test, type Page } from "@playwright/test";
import type { StrokeItem } from "../src/model/types";

async function open(page: Page, settings = {}, mobile = false) {
  await page.addInitScript(({ settings, mobile }) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, ...settings }));
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
  }, { settings, mobile });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}
const ink = (page: Page): Promise<StrokeItem[]> => page.evaluate(() => (window as any).whitey.editor.items);
const tool = (page: Page) => page.evaluate(() => (window as any).whitey.editor.tool);
const view = (page: Page) => page.evaluate(() => (window as any).whitey.editor.view);
const ring = (page: Page) => page.locator("dialog[open] .quick-ring");
const button = (page: Page, name: string) => ring(page).getByRole("button", { name, exact: true });
const pointer = (page: Page, type: string, x: number, y: number, buttons = 1, pressure = .5, button = 0) =>
  page.locator("#stage").dispatchEvent(type, { pointerId: 56, pointerType: "pen", isPrimary: true,
    button, buttons, clientX: x, clientY: y, pressure, bubbles: true, cancelable: true });
async function drag(page: Page, x: number, y: number, x2: number, y2: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x2, y2, { steps: 6 });
  await page.mouse.up();
}

test("right drag pans, click opens the wheel, paw picks a color and undo changes just the drawing", async ({ page }) => {
  await open(page);
  const initial = await view(page);
  await page.mouse.move(320, 410);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(375, 430);
  await page.mouse.up({ button: "right" });
  await expect(ring(page)).toBeHidden();
  expect((await view(page)).x).toBeCloseTo(initial.x - 55);
  await page.mouse.click(1260, 164, { button: "right" });
  await expect(ring(page)).toBeInViewport({ ratio: .99 });
  await button(page, "Favorite 3").click();
  expect(await tool(page)).toBe("highlighter");
  await page.mouse.click(490, 350, { button: "right" });
  await button(page, "Show colors").click();
  const choice = ring(page).locator(".quick-color").nth(1);
  const label = await choice.getAttribute("aria-label");
  await choice.click();
  await drag(page, 140, 240, 280, 250);
  expect((await ink(page))[0]).toMatchObject({ highlight: true, color: label!.slice(6) });
  await page.mouse.click(490, 350, { button: "right" });
  await button(page, "Undo").click();
  expect(await ink(page)).toEqual([]);
  await page.mouse.click(490, 350, { button: "right" });
  await button(page, "Redo").click();
  expect(await ink(page)).toHaveLength(1);
  await page.mouse.click(490, 350, { button: "right" });
  await page.mouse.click(100, 300);
  await expect(ring(page)).toBeHidden();
  expect(await ink(page)).toHaveLength(1);
});

test("a delayed close event from an earlier wheel cannot disable outside dismissal", async ({ page }) => {
  await open(page);
  await page.mouse.click(490, 350, { button: "right" });
  await expect(ring(page)).toBeVisible();
  // A shared dialog can be reopened before the browser delivers its queued close.
  await page.locator("dialog[open]").dispatchEvent("close");
  await page.mouse.click(100, 300);
  await expect(ring(page)).toBeHidden();
  expect(await ink(page)).toEqual([]);
});

test("pen preferences show live pressure, save assignments, and keep test strokes separate", async ({ page }) => {
  await open(page);
  await pointer(page, "pointerdown", 350, 350, 2, 0, 2);
  await pointer(page, "pointerup", 350, 350, 0, 0, 2);
  await button(page, "Customize QuickMenu").click();
  await page.getByLabel("Pressure feel").selectOption("soft");
  await page.getByLabel("Pen side button").selectOption("highlighter");
  await page.getByLabel("Eraser end").selectOption("previous");
  await page.getByLabel("Slot 1", { exact: true }).selectOption("hand");
  const pad = page.getByLabel("Try your pen");
  await pad.dispatchEvent("pointerdown", { pointerId: 12, pointerType: "pen", button: 2, buttons: 2, pressure: .25 });
  await expect(page.locator(".pen-test output")).toContainText("Side button · 25%");
  await expect(page.locator(".pen-test meter")).toHaveJSProperty("value", .5);
  await pad.dispatchEvent("pointerup", { pointerId: 12, pointerType: "pen" });
  await page.getByText("Clear pad", { exact: true }).click();
  await expect(page.locator(".pen-test meter")).toHaveJSProperty("value", 0);
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings")!).penControls?.slots[0])).toBe("hand");
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
  await pointer(page, "pointerdown", 350, 350, 2, 0, 2);
  await pointer(page, "pointerup", 350, 350, 0, 0, 2);
  expect(await tool(page)).toBe("highlighter");
  await pointer(page, "pointerdown", 350, 350, 32, .2, 5);
  await pointer(page, "pointerup", 350, 350, 0, 0, 5);
  expect(await tool(page)).toBe("pen");
  await page.mouse.click(350, 350, { button: "right" });
  await button(page, "Hand").click();
  expect(await tool(page)).toBe("hand");
  expect(await ink(page)).toEqual([]);
});

test("hover previews the actual tip, a zero-pressure dot survives and the eraser end remains temporary", async ({ page }) => {
  await open(page, { color: "#dc4455", widthIndex: 2 });
  await pointer(page, "pointermove", 410, 310, 0, 0, -1);
  await expect(page.locator("#stage")).toHaveAttribute("data-tip", "true");
  const tip = await page.evaluate(() => (window as any).whitey.editor.live.tip);
  expect(tip.width).toBe(8);
  expect(tip.color.toLowerCase()).toBe("#dc4455");
  expect(await ink(page)).toHaveLength(0);
  await pointer(page, "pointerdown", 410, 310, 1, 0);
  await pointer(page, "pointerup", 410, 310, 0, 0);
  await expect(page.locator("#stage")).not.toHaveAttribute("data-tip", "true");
  const [dot] = await ink(page);
  expect(dot.points).toHaveLength(3);
  expect(dot.points[2]).toBe(.15);
  await pointer(page, "pointerdown", 410, 310, 32, .5, 5);
  await pointer(page, "pointerup", 410, 310, 0, 0, 5);
  expect(await ink(page)).toHaveLength(0);
  expect(await tool(page)).toBe("pen");
});

for (const level of [0, 8]) {
  test("ink ends at lift and an OS cancellation preserves the path at steady level " + level, async ({ page }) => {
    await open(page, { steady: { pen: level }, penControls: { feel: "firm" } });
    const v = await view(page);
    await pointer(page, "pointerdown", 400, 300);
    await pointer(page, "pointermove", 455, 314);
    await pointer(page, "pointermove", 466, 319, 1, 0);
    await pointer(page, "pointerup", 476, 320, 0, 0);
    const [stroke] = await ink(page);
    expect(stroke.points.slice(-3)).toEqual([v.x + 476, v.y + 320, .25]);
    expect(stroke.points.filter((_, i) => i % 3 === 2).every(p => p === .25)).toBe(true);
    await pointer(page, "pointerdown", 400, 350);
    await pointer(page, "pointermove", 498, 340);
    await pointer(page, "pointercancel", 0, 0, 0, 0);
    const interrupted = await ink(page);
    expect(interrupted).toHaveLength(2);
    expect(interrupted[1].points.slice(-3)).toEqual([v.x + 498, v.y + 340, .25]);
    await pointer(page, "pointerdown", 430, 390);
    await pointer(page, "pointermove", 482, 388);
    await page.keyboard.press("Escape");
    await pointer(page, "pointerup", 488, 392, 0, 0);
    expect(await ink(page)).toEqual(interrupted);
    await page.keyboard.press("Control+z");
    expect(await ink(page)).toEqual([stroke]);
  });
}

test("filtered taps and box selection skip other layers in a mixed group", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    const base = { groupId: "pair", color: "#664499" };
    ed.commit([{ ...base, type: "stroke", id: "ink", width: 3, points: [-30, 0, .5, 40, 0, .5], pressure: false },
      { ...base, type: "note", id: "note", text: "Title", w: 200, h: 140, x: -100, y: -70, fontSize: 20 }], "Mixed group");
  });
  const selected = () => page.evaluate(() => [...(window as any).whitey.editor.selection]);
  await page.keyboard.press("l");
  const select = async (filter: string) => {
    await page.locator('[data-tour="lasso"]').click();
    await page.locator('[data-filter="' + filter + '"]').click();
  };
  await select("ink");
  await page.mouse.click(650, 400);
  expect(await selected()).toEqual(["ink"]);
  await expect(page.getByRole("button", { name: "Make it text" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("s");
  await drag(page, 480, 280, 850, 520);
  expect(await selected()).toEqual(["ink"]);
  await select("words");
  await page.mouse.click(655, 412);
  expect(await selected()).toEqual(["note"]);
  await select("all");
  await page.mouse.click(680, 425);
  expect(await selected()).toEqual(["ink", "note"]);
});

test("Present effects are temporary and cannot edit the board with pen, clipboard or shortcuts", async ({ page }) => {
  await open(page);
  await drag(page, 520, 350, 620, 390);
  const before = await ink(page);
  await page.keyboard.press("F5");
  const mode = page.getByLabel("Presentation pointer");
  const fx = page.locator("#present-effects");
  await expect(mode).toHaveValue("pan");
  await page.waitForTimeout(160);
  await mode.selectOption("laser");
  await page.mouse.move(430, 350);
  await expect(fx).toBeVisible();
  const alpha = (x: number, y: number) => fx.evaluate((c: HTMLCanvasElement, [x, y]) =>
    c.getContext("2d")!.getImageData(x, y, 1, 1).data[3], [x, y]);
  await expect.poll(() => alpha(430, 350)).toBeGreaterThan(0);
  await mode.selectOption("spot");
  await page.mouse.move(460, 320);
  await expect(fx).toBeVisible();
  expect(await alpha(460, 320)).toBe(0);
  expect(await alpha(30, 30)).toBeGreaterThan(100);
  await mode.selectOption("ink");
  await drag(page, 345, 300, 555, 300);
  await expect(fx).toBeVisible();
  expect(await alpha(450, 300)).toBeGreaterThan(0);
  await expect(fx).toHaveCount(0, { timeout: 5000 });
  await mode.selectOption("hidden");
  await page.mouse.move(600, 410);
  await expect(fx).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "Stay out of this board");
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }));
  });
  await pointer(page, "pointerdown", 560, 360, 32, .5, 5);
  await pointer(page, "pointerup", 560, 360, 0, 0, 5);
  await page.keyboard.press("Escape");
  await expect(page.locator("#present-bar")).toBeHidden();
  await expect(fx).toHaveCount(0);
  expect(await ink(page)).toEqual(before);
});

test("a pen takes over a resting palm without adding a dot, menu or accidental pan", async ({ page }) => {
  await open(page);
  const v = await view(page);
  const touch = (type: string, x: number) => page.locator("#stage").dispatchEvent(type, {
    pointerId: 24, pointerType: "touch", isPrimary: true, button: 0, buttons: 1,
    clientX: x, clientY: 470, bubbles: true, cancelable: true,
  });
  await touch("pointerdown", 620);
  await pointer(page, "pointerdown", 400, 300);
  await touch("pointermove", 700);
  await pointer(page, "pointermove", 430, 325);
  await pointer(page, "pointerup", 440, 330, 0, 0);
  await touch("pointerup", 710);
  const items = await ink(page);
  expect(items).toHaveLength(1);
  expect(items[0].points.slice(0, 2)).toEqual([v.x + 400, v.y + 300]);
  expect(await view(page)).toEqual(v);
  await expect(ring(page)).toBeHidden();
});

test.describe("touch shortcuts", () => {
  test.use({ viewport: { width: 320, height: 610 }, hasTouch: true, isMobile: true });
  test("a three-finger tap opens the wheel without leaving ink, a moving pinch does not", async ({ page }) => {
    await open(page, {}, true);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchEnd" | "touchMove", xs: number[]) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: xs.map((x, id) => ({ x, y: 290, id, force: 1 })) });
    await touch("touchStart", [90, 160, 236]);
    await touch("touchEnd", []);
    await expect(ring(page)).toBeInViewport({ ratio: .99 });
    await button(page, "Eraser").tap();
    expect(await tool(page)).toBe("eraser");
    await touch("touchStart", [90, 236]);
    await touch("touchMove", [50, 276]);
    await touch("touchStart", [50, 276, 162]);
    await touch("touchEnd", []);
    await expect(ring(page)).toBeHidden();
    expect(await ink(page)).toEqual([]);
    await page.keyboard.press("F5");
    await expect(page.getByLabel("Presentation pointer")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: /Stop presenting/ })).toBeInViewport({ ratio: 1 });
  });
});

const circle = Array.from({ length: 33 }, (_, i) => [
  162 + 85 * Math.cos((i * Math.PI) / 16),
  248 + 82 * Math.sin((i * Math.PI) / 16),
]);
const scratch = [
  [104, 218],
  [226, 233],
  [105, 244],
  [227, 255],
  [105, 270],
];
async function penPath(page: Page, points: number[][], pointerType = "pen", cancel = false) {
  await page.evaluate(
    ({ points, pointerType, cancel }) => {
      const stage = document.getElementById("stage")!;
      points.forEach(([x, y], i) =>
        stage.dispatchEvent(
          new PointerEvent(i ? "pointermove" : "pointerdown", {
            pointerId: 41,
            pointerType,
            isPrimary: true,
            button: i ? -1 : 0,
            buttons: 1,
            clientX: x,
            clientY: y,
            pressure: 0.5,
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
      const [x, y] = points.at(-1)!;
      stage.dispatchEvent(
        new PointerEvent(cancel ? "pointercancel" : "pointerup", {
          pointerId: 41,
          pointerType,
          isPrimary: true,
          button: 0,
          buttons: 0,
          clientX: x,
          clientY: y,
          pressure: 0,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    { points, pointerType, cancel },
  );
}
const suggestion = (page: Page) => page.getByRole("group", { name: "Pen gesture", exact: true });

test("pen gestures require consent and reject a stale action after another stroke or board", async ({ page }) => {
  await open(page);
  await penPath(page, [
    [160, 200],
    [160, 285],
  ]);
  await penPath(page, circle);
  await expect(suggestion(page)).toHaveCount(0);
  await page.evaluate(() => {
    const a = (window as any).whitey;
    a.editor.undo();
    a.openPreferences("pen");
  });
  const choice = page.getByLabel("Pen gestures", { exact: true });
  await expect(choice).toHaveValue("off");
  await choice.selectOption("stylus");
  await page.keyboard.press("Escape");
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings")!).penControls?.gestures))
    .toBe("stylus");
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
  await penPath(page, circle, "mouse");
  await expect(suggestion(page)).toHaveCount(0);
  await page.evaluate(() => (window as any).whitey.editor.undo());
  await penPath(page, scratch);
  await expect(suggestion(page)).toBeVisible();
  await penPath(page, [
    [415, 295],
    [435, 308],
  ]);
  await expect(suggestion(page)).toHaveCount(0);
  expect(await ink(page)).toHaveLength(3);
  await penPath(page, circle);
  await expect(suggestion(page)).toBeVisible();
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.load([], ed.view);
  });
  await expect(suggestion(page)).toHaveCount(0);
  expect(await ink(page)).toEqual([]);
});
test("scratch requires a tap and undo restores only crossed ink", async ({ page }) => {
  await open(page, { penControls: { gestures: "stylus" } });
  await penPath(page, [
    [160, 200],
    [160, 285],
  ]);
  await penPath(page, [
    [295, 200],
    [295, 285],
  ]);
  const original = await ink(page);
  expect(original).toHaveLength(2);
  // An OS interruption keeps any ink already drawn but must never erase anything.
  await penPath(page, scratch, "pen", true);
  await expect(suggestion(page)).toHaveCount(0);
  expect((await ink(page)).slice(0, 2)).toEqual(original);
  expect(await ink(page)).toHaveLength(3);
  await page.evaluate(() => (window as any).whitey.editor.undo());
  await penPath(page, scratch);
  expect(await ink(page)).toHaveLength(3);
  await suggestion(page).getByText("Keep ink").click();
  expect(await ink(page)).toHaveLength(3);
  await page.evaluate(() => (window as any).whitey.editor.undo());
  await penPath(page, scratch);
  await suggestion(page).getByText("Erase 1 stroke").click();
  expect(await ink(page)).toEqual([original[1]]);
  await page.evaluate(() => (window as any).whitey.editor.undo());
  expect(await ink(page)).toEqual(original);
  await page.evaluate(() => (window as any).whitey.editor.redo());
  expect(await ink(page)).toEqual([original[1]]);
});
test("circle selects with all pen input on a short phone without leaving a ring", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 530 });
  await open(page, { penControls: { gestures: "all" } }, true);
  await penPath(
    page,
    [
      [160, 200],
      [160, 285],
    ],
    "mouse",
  );
  const before = await ink(page);
  await penPath(page, circle, "mouse");
  await expect(suggestion(page)).toBeInViewport({ ratio: 1 });
  await suggestion(page).getByText("Select 1 stroke").click();
  expect(await tool(page)).toBe("lasso");
  expect(await ink(page)).toEqual(before);
  expect(await page.evaluate(() => Array.from((window as any).whitey.editor.selection))).toEqual([before[0].id]);
});
