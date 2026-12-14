import { expect, test, type Page } from "@playwright/test";

async function open(p: Page, phone = false) {
  await p.addInitScript((isPhone) => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, autoUpdate: false }));
    if (isPhone) localStorage.setItem("whitey.e2e.mobile", "1");
  }, phone);
  await p.goto("/");
  await expect(p.locator(".save-state")).toHaveText(/Saved|New board/);
  await button(p, "Menu").click();
  await button(p, "Drawing aids").click();
  await expect(p.locator(".aid-panel")).toBeVisible();
}
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
const items = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as any[]);
async function draw(p: Page, x: number, y: number, u: number, v: number) {
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(u, v, { steps: 24 });
  await p.mouse.up();
}
test("mirror preview, one undo, no stored guide or mirrored tap on axis", async ({ page: p }) => {
  await open(p);
  await button(p, "Symmetry").click();
  await p.mouse.move(340, 320);
  await p.mouse.down();
  await p.mouse.move(415, 400, { steps: 15 });
  expect(await p.evaluate(() => !!(window as any).whitey.editor.live.twin)).toBe(true);
  await p.mouse.up();
  const data = await items(p);
  expect(data).toHaveLength(2);
  const [a, b] = data;
  expect(a.id).not.toBe(b.id);
  expect(a.points[1]).toBeCloseTo(b.points[1]);
  expect(Math.abs(a.points[0] - b.points[0])).toBeGreaterThan(40);
  await p.keyboard.press("Control+z");
  expect(await items(p)).toHaveLength(0);
  await p.keyboard.press("Control+y");
  expect(await items(p)).toHaveLength(2);
  await p.mouse.click(640, 340);
  expect(await items(p)).toHaveLength(3);
  await p.keyboard.press("Control+z");
  await button(p, "Close drawing aids").click();
  await expect(p.locator(".aid-overlay")).toHaveCount(0);
  await expect(p.locator(".save-state")).toHaveText("Saved");
  await p.reload();
  await expect(p.locator(".save-state")).toHaveText("Saved");
  expect(await items(p)).toHaveLength(2);
  expect(await p.evaluate(() => !!(window as any).whitey.editor.ruler)).toBe(false);
});
test("perspective lines converge and a curve handle can be adjusted without inking", async ({ page: p }) => {
  await open(p);
  await button(p, "Perspective").click();
  await draw(p, 600, 510, 793, 405);
  const [s] = await items(p);
  const { a, b } = await p.evaluate(() => (window as any).whitey.editor.ruler);
  const [x, y] = s.points,
    [u, v] = s.points.slice(-3);
  const cross = (q: { x: number; y: number }) => Math.abs((u - x) * (q.y - y) - (v - y) * (q.x - x));
  expect(Math.min(cross(a), cross(b))).toBeLessThan(0.1);
  await button(p, "Curve").click();
  await button(p, "Adjust ruler").click();
  const control = p.getByRole("button", { name: "Bend curve" });
  const r = (await control.boundingBox())!;
  await draw(p, r.x + r.width / 2, r.y + r.height / 2, r.x - 30, r.y + 60);
  expect(await items(p)).toHaveLength(1);
  await button(p, "Done adjusting").click();
  await button(p, "Ellipse").click();
  const start = await p.evaluate(() => {
    const e = (window as any).whitey.editor;
    return { x: (e.ruler.b.x - e.view.x) * e.view.zoom, y: (e.ruler.b.y - e.view.y) * e.view.zoom };
  });
  await draw(p, start.x, start.y, start.x - 18, start.y + 90);
  const oval = (await items(p))[1];
  const r2 = await p.evaluate(() => (window as any).whitey.editor.ruler);
  for (let i = 0; i < oval.points.length; i += 3) {
    const x = (oval.points[i] - r2.a.x) / (r2.b.x - r2.a.x),
      y = (oval.points[i + 1] - r2.a.y) / (r2.c.y - r2.a.y);
    expect(x * x + y * y).toBeCloseTo(1, 3);
  }
});
for (const [width, height] of [
  [320, 610],
  [640, 360],
  [768, 640],
]) {
  test("drawing aids fit a phone " + width, async ({ page: p }) => {
    await p.setViewportSize({ width, height });
    await open(p, true);
    const panel = p.locator(".aid-panel");
    await button(p, "Curve").click();
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    await button(p, "Perspective").click();
    await button(p, "Adjust ruler").click();
    for (const name of ["First vanishing point", "Second vanishing point"]) {
      await button(p, name).click({ trial: true });
    }
    await button(p, "Done adjusting").click();
    await button(p, "Minimize drawing aids").click();
    await button(p, "Expand drawing aids").click();
    await button(p, "Close drawing aids").click();
  });
}

test("guided fading is visual only and reverses with undo", async ({ page: p }) => {
  await open(p);
  await button(p, "Close drawing aids").click();
  await button(p, "Draw with Whitey").click();
  await button(p, "Guided sketch").click();
  await p.getByLabel("Fade as I draw").check();
  const [original] = await items(p);
  const darkness = () =>
    p.locator("#board").evaluate((el: HTMLCanvasElement) => {
      const w = el.width,
        h = el.height;
      const data = el
        .getContext("2d")!
        .getImageData(Math.round(w * 0.3), Math.round(h * 0.2), Math.round(w * 0.4), Math.round(h * 0.53)).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += 255 - data[i];
      return sum;
    });
  const before = await darkness();
  for (let i = 0; i < 3; i++) await draw(p, 150, 270 + 30 * i, 220, 295 + 30 * i);
  await expect.poll(darkness).toBeLessThan(before * 0.98);
  expect((await items(p))[0]).toEqual(original);
  for (let i = 0; i < 3; i++) await p.keyboard.press("Control+z");
  expect(await items(p)).toEqual([original]);
  // Antialiasing may vary a little after canvas readback switches rendering paths.
  await expect.poll(async () => Math.abs((await darkness()) - before)).toBeLessThan(before * 0.005);
  await button(p, "Close lesson").click();
  expect(await p.evaluate(() => !!(window as any).whitey.editor.fade)).toBe(false);
});
