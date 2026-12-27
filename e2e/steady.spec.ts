import { expect, test, type Page } from "@playwright/test";

// v0.1.19: Steady lines. A 0-10 level for the pen and one for the highlighter
// (My pens, the phone strip and Preferences > General), kept in saved pens, a pull
// line while the ink trails the pointer, and lines that end where the pen lifted.

async function open(page: Page, settings: object = {}, opts: { mobile?: boolean } = {}) {
  await page.addInitScript(
    ([s, mobile]) => {
      if (sessionStorage.getItem("e2e-seeded")) return;
      sessionStorage.setItem("e2e-seeded", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, ...(s as object) }));
      if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    },
    [settings, !!opts.mobile] as const,
  );
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}

const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const settings = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings") ?? "{}"));
/** Run `fn` on the app's editor in the page. */
const editor = <T>(page: Page, fn: (ed: any) => T) =>
  page.evaluate((src) => (0, eval)(`(${src})`)((window as any).whitey.editor), fn.toString()) as Promise<T>;

/** A shaky line drawn with the mouse: left to right, zigzagging 4 px up and down. */
async function shakyLine(page: Page, y: number) {
  await page.mouse.move(300, y);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) {
    await page.mouse.move(300 + i * 10, y + (i % 2 ? 4 : -4));
    await page.waitForTimeout(12);
  }
  await page.mouse.move(710, y);
  await page.mouse.up();
}

/** How far the stored points stray up and down from the line's middle (screen pixels at zoom 1). */
function wobble(points: number[], y: number): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i];
    if (x < 340 - 640 || x > 670 - 640) continue;
    sum += Math.abs(points[i + 1] - (y - 400));
    n++;
  }
  return sum / n;
}

test("My pens has a Steady lines slider for the pen and one for the highlighter, kept after a restart", async ({ page }) => {
  await open(page);
  await page.locator('[data-tour="pen"]').click(); // second tap opens My pens
  const pens = page.locator(".popover.pens-menu");
  const slider = pens.locator('input[data-steady="pen"]');
  await expect(slider).toHaveValue("0");
  await expect(pens.locator(".steady-value")).toHaveText("Off");
  await slider.fill("6");
  await expect(pens.locator(".steady-value")).toHaveText("6");
  await expect.poll(async () => (await settings(page)).steady).toEqual({ pen: 6 });
  await page.keyboard.press("Escape");

  await page.locator('[data-tour="highlighter"]').click(); // the highlighter...
  await page.locator('[data-tour="highlighter"]').click(); // ...and its My pens
  const hl = page.locator('.popover.pens-menu input[data-steady="highlighter"]');
  await expect(hl).toHaveValue("0");
  await hl.fill("3");
  await expect.poll(async () => (await settings(page)).steady).toEqual({ pen: 6, highlighter: 3 });

  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
  expect(await editor(page, (ed) => [ed.steady, ed.hlSteady])).toEqual([6, 3]);
});

test("a shaky mouse line comes out steadier at level 8 than at 0, and ends where the mouse let go", async ({ page }) => {
  // A busy runner can pause between mouse samples long enough to trigger the
  // separate hold-to-straighten gesture. This test needs two freehand strokes.
  await open(page, { straighten: false });
  await shakyLine(page, 300);
  await editor(page, (ed) => ed.setSteady("pen", 8));
  await shakyLine(page, 500);
  const [loose, steady] = await items(page);
  expect(loose.type).toBe("stroke");
  expect(steady.type).toBe("stroke");
  const a = wobble(loose.points, 300);
  const b = wobble(steady.points, 500);
  expect(a).toBeGreaterThan(2.5);
  expect(b).toBeLessThan(a * 0.5);
  // the steady line still reaches the very end, where the mouse was let go
  const n = steady.points.length;
  expect(steady.points[n - 3]).toBeCloseTo(710 - 640, 1);
  expect(steady.points[n - 2]).toBeCloseTo(500 - 400, 1);
});

test("the pull line shows while the ink trails the pointer and is gone after lifting", async ({ page }) => {
  await open(page, { steady: { pen: 10 } });
  await page.mouse.move(300, 400);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(300 + i * 20, 400);
  expect(await editor(page, (ed) => !!ed.live.pull)).toBe(true);
  // held still, the ink eases up to the end of the string and waits there
  await page.waitForTimeout(300);
  const gap = await editor(page, (ed) => {
    const p = ed.live.pull;
    return p ? Math.hypot(p.to.x - p.from.x, p.to.y - p.from.y) : 0;
  });
  expect(gap).toBeGreaterThan(8);
  expect(gap).toBeLessThan(16);
  await page.mouse.up();
  expect(await editor(page, (ed) => ed.live.pull ?? null)).toBeNull();
  const [s] = await items(page);
  expect(s.points[s.points.length - 3]).toBeCloseTo(500 - 640, 1);
});

test("saved pens keep their Steady lines; Hold to straighten still works", async ({ page }) => {
  await open(page);
  await editor(page, (ed) => ed.setSteady("pen", 5));
  await page.locator('[data-tour="pen"]').click();
  await page.locator(".pens-menu .pen-row").nth(0).locator(".pen-save").click();
  await expect.poll(async () => (await settings(page)).favorites?.[0]?.steady).toBe(5);
  await page.keyboard.press("Escape");
  await editor(page, (ed) => ed.setSteady("pen", 0));
  await page.keyboard.press("2");
  expect(await editor(page, (ed) => ed.steady)).toBe(0);
  await page.keyboard.press("1");
  expect(await editor(page, (ed) => ed.steady)).toBe(5);

  // a rough box held still at its end still turns into a clean rectangle at level 10
  await editor(page, (ed) => ed.setSteady("pen", 10));
  const box: [number, number][] = [
    [700, 300],
    [950, 304],
    [948, 480],
    [702, 476],
    [700, 302],
  ];
  await page.mouse.move(700, 300);
  await page.mouse.down();
  let n = 0;
  for (let i = 1; i < box.length; i++) {
    const [ax, ay] = box[i - 1];
    const [bx, by] = box[i];
    for (let k = 1; k <= 12; k++) {
      const wob = ((n++ * 7919) % 5) - 2;
      await page.mouse.move(ax + ((bx - ax) * k) / 12 + wob * 0.6, ay + ((by - ay) * k) / 12 - wob * 0.6);
    }
  }
  await page.waitForTimeout(900);
  await page.mouse.up();
  const [rect] = await items(page);
  expect(rect).toMatchObject({ type: "shape", kind: "rect" });
});

test("Preferences > General: both sliders, a pad to try them, and Reset puts them back to Off", async ({ page }) => {
  await open(page, { steady: { pen: 7 } });
  await page.keyboard.press("Control+Comma");
  const card = page.locator('[data-pref-card="drawing"]');
  await expect(card.locator('input[data-steady="pen"]')).toHaveValue("7");
  await expect(card.locator('input[data-steady="highlighter"]')).toHaveValue("0");
  await card.locator('input[data-steady="highlighter"]').fill("4");
  await expect.poll(async () => (await settings(page)).steady).toEqual({ pen: 7, highlighter: 4 });

  // drawing on the pad leaves the board alone
  await card.locator("canvas[data-steady-pad]").scrollIntoViewIfNeeded();
  const pad = (await card.locator("canvas[data-steady-pad]").boundingBox())!;
  await expect(card.locator(".steady-pad-hint")).toBeVisible();
  await page.mouse.move(pad.x + 30, pad.y + 60);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(pad.x + 30 + i * 20, pad.y + 60 + (i % 2 ? 5 : -5));
  await page.mouse.up();
  await expect(card.locator(".steady-pad-hint")).toBeHidden();
  const inked = await card.locator("canvas[data-steady-pad]").evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });
  expect(inked).toBeGreaterThan(100);
  expect(await items(page)).toHaveLength(0);

  await page.click('[data-pref="resetAll"]');
  await page.click('[data-pref="resetAll"]');
  await expect(page.locator('[data-pref-card="drawing"] input[data-steady="pen"]')).toHaveValue("0");
  expect(await editor(page, (ed) => [ed.steady, ed.hlSteady])).toEqual([0, 0]);
  await expect.poll(async () => (await settings(page)).steady).toBeUndefined();
});

test.describe("phone", () => {
  test.use({ viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true });

  test("the pen's options strip has the Steady lines slider", async ({ page }) => {
    await open(page, { steady: { pen: 2 } }, { mobile: true });
    await page.click('#toolbar [data-tb-item="pen"]');
    const strip = page.locator(".popover.options-strip");
    await expect(strip.locator('input[data-steady="pen"]')).toHaveValue("2");
    const r = (await strip.locator(".steady-row").boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(393);
    await strip.locator('input[data-steady="pen"]').fill("5");
    expect(await editor(page, (ed) => ed.steady)).toBe(5);
  });
});
