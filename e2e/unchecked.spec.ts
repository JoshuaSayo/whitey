import { expect, test, type Page } from "@playwright/test";
import type { Item, NoteItem, ShapeItem } from "../src/model/types";

const note: NoteItem = {
  type: "note", id: "tasks", x: 4100, y: -1300, w: 210, h: 450, fontSize: 20, color: "#fff1a6",
  frameId: "f", text: "Launch\n☑ Book\n☐ Café\n☐ Café",
};

async function open(page: Page, phone = false) {
  await page.addInitScript(mobile => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
  }, phone);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
  // The loose sticky is inside the frame. The assigned sticky is far outside it.
  const frame: ShapeItem = {
    type: "shape", id: "f", frame: "Launch", kind: "rect", x1: -200, y1: -300, x2: 300, y2: 350,
    color: "#7153be", width: 2, fill: false,
  };
  await page.evaluate(items => (window as any).whitey.editor.commit(items, "Plan"), [
    frame, note,
    { ...note, id: "loose", frameId: undefined, text: "☐ Share", x: -100, y: -200 },
    { ...note, id: "locked", locked: true, text: "☐ Archive", x: 1800 },
    { ...note, id: "hidden", hidden: true, text: "☐ Secret" },
  ] as Item[]);
  if (phone) await page.locator(".find-btn").tap();
  else await page.keyboard.press("Control+f");
  const bar = page.locator("#find-bar");
  await bar.getByRole("button", { name: "Unchecked", exact: true }).click();
  return bar;
}

const board = (page: Page) => page.evaluate(() => {
  const { items, view, tool } = (window as any).whitey.editor;
  return { view, tool, text: items.find((it: Item) => it.id === "tasks").text };
});

test("Unchecked groups by membership and visits the exact duplicate on the original sticky", async ({ page }) => {
  const bar = await open(page);
  const before = await board(page);
  await expect(bar.getByRole("heading")).toHaveText(["Launch", "Unframed"]);
  await expect(bar.getByRole("button", { name: /Archive.*Locked/ })).toBeVisible();
  await expect(bar).not.toContainText("Secret");
  await expect(bar).not.toContainText("Book");
  await bar.locator("input").fill("cafe");
  const results = bar.getByRole("button", { name: /Café/ });
  await expect(results).toHaveCount(2);
  await results.last().click();
  const ping = page.locator(".find-ping");
  await expect(ping).toBeVisible();
  const ring = (await ping.boundingBox())!;
  const { view } = await board(page);
  // The drawn box is centred at x + 14 + 8 and y + 14 + three line steps + 11.
  const x = (note.x + 22 - view.x) * view.zoom;
  const y = (note.y + 103 - view.y) * view.zoom;
  expect(ring.x + ring.width / 2).toBeCloseTo(x, 0);
  expect(ring.y + ring.height / 2).toBeCloseTo(y, 0);
  await page.mouse.click(x, y);
  await expect(results).toHaveCount(1);
  expect((await board(page)).text).toBe("Launch\n☑ Book\n☐ Café\n☑ Café");
  await page.keyboard.press("Control+z");
  await expect(results).toHaveCount(2);
  expect((await board(page)).text).toBe(note.text);
  await bar.getByRole("button", { name: "Back to last view" }).click();
  await expect.poll(() => board(page)).toEqual(before);
  await bar.getByRole("button", { name: "Unchecked", exact: true }).click();
  await bar.locator("input").fill("book");
  await expect(bar.locator(".find-count")).toHaveText("1 of 1");
});

test("edits refresh open lines and a locked original stays locked", async ({ page }) => {
  const bar = await open(page);
  await bar.getByRole("button", { name: /Archive.*Locked/ }).click();
  const ping = page.locator(".find-ping");
  await expect(ping).toBeVisible();
  const ring = (await ping.boundingBox())!;
  await page.mouse.click(ring.x + ring.width / 2, ring.y + ring.height / 2);
  const locked = await page.evaluate(() => (window as any).whitey.editor.items.find((it: Item) => it.id === "locked"));
  expect(locked).toMatchObject({ locked: true, text: "☐ Archive" });
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.patchItem("tasks", (it: NoteItem) => ({ ...it, text: "☐ Rewrite\n☑ Café" }), "Edit sticky");
  });
  await expect(bar.getByRole("button", { name: /Café/ })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: /Rewrite.*Line 1/ })).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(bar.getByRole("button", { name: /Café/ })).toHaveCount(2);
});

test.describe("Unchecked at 320px", () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });

  test("the original checkbox stays below results after the keyboard closes", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const bar = await open(page, true);
    await page.setViewportSize({ width: 320, height: 400 });
    await bar.getByRole("button", { name: /Café/ }).first().tap();
    await page.setViewportSize({ width: 320, height: 640 });
    const ping = page.locator(".find-ping");
    await expect.poll(async () => {
      const box = await ping.boundingBox();
      const panel = await bar.locator(".find-tasks").boundingBox();
      return box && panel ? box.y - panel.y - panel.height : -1;
    }).toBeGreaterThan(16);
    const ring = (await ping.boundingBox())!;
    await page.touchscreen.tap(ring.x + ring.width / 2, ring.y + ring.height / 2);
    await expect.poll(async () => (await board(page)).text).toBe("Launch\n☑ Book\n☑ Café\n☐ Café");
  });

  test("a touch on the highlighted box checks it without the results covering it", async ({ page }) => {
    const bar = await open(page, true);
    await bar.getByRole("button", { name: /Café/ }).first().tap();
    const ping = page.locator(".find-ping");
    await expect(ping).toBeVisible();
    const ring = (await ping.boundingBox())!;
    expect(await bar.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.touchscreen.tap(ring.x + ring.width / 2, ring.y + ring.height / 2);
    await expect.poll(async () => (await board(page)).text).toBe("Launch\n☑ Book\n☑ Café\n☐ Café");
    await expect(bar.getByRole("button", { name: /Café/ })).toHaveCount(1);
    await bar.getByRole("button", { name: "Close find" }).tap();
    expect((await board(page)).tool).toBe("pen");
    await page.locator(".find-btn").tap();
    await expect(bar.locator(".find-count")).toBeEmpty();
  });
});
