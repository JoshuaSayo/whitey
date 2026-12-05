import { expect, test, type Page } from "@playwright/test";

type Pt = [number, number];

async function drag(page: Page, pts: Pt[]) {
  await page.mouse.move(pts[0][0], pts[0][1]);
  await page.mouse.down();
  for (const [x, y] of pts.slice(1)) await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.up();
}
const hline = (x0: number, x1: number, y: number): Pt[] => {
  const out: Pt[] = [];
  for (let x = x0; x <= x1; x += 20) out.push([x, y]);
  return out;
};
const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const selection = (page: Page) => page.evaluate(() => [...(window as any).whitey.editor.selection] as string[]);
const savedDoc = (page: Page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem("whitey.workspace");
    return raw ? JSON.parse(raw) : null;
  });

async function fresh(page: Page, { tour = false } = {}) {
  // Each test has its own browser context, so storage starts empty. Settings are
  // seeded before the app boots (most tests skip the first-run tour). The guard
  // keeps later reloads in the same test from resetting anything.
  await page.addInitScript((tourDone) => {
    if (sessionStorage.getItem("e2e-seeded")) return;
    sessionStorage.setItem("e2e-seeded", "1");
    if (tourDone) localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
  }, !tour);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/New board|Saved/);
}

test.beforeEach(async ({ page }, testInfo) => {
  await fresh(page, { tour: testInfo.titlePath.includes("first-run tour") });
});

test("draws vector strokes that survive a reload, with the view restored", async ({ page }) => {
  await drag(page, hline(300, 600, 300));
  await page.click('[data-color="#2e7bd6"]');
  await drag(page, hline(300, 600, 360));
  let it = await items(page);
  expect(it).toHaveLength(2);
  expect(it[0].type).toBe("stroke");
  expect(it[0].points.length % 3).toBe(0);
  expect(it[1].color).toBe("#2e7bd6");

  // zoom in: strokes remain vector data (same points), only the view changes
  await page.mouse.move(450, 330);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -400);
  await page.keyboard.up("Control");
  const zoom = await page.evaluate(() => (window as any).whitey.editor.view.zoom);
  expect(zoom).toBeGreaterThan(1.5);
  expect((await items(page))[0].points).toEqual(it[0].points);

  await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
  const before = await page.evaluate(() => (window as any).whitey.editor.view);
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  it = await items(page);
  expect(it).toHaveLength(2);
  const after = await page.evaluate(() => (window as any).whitey.editor.view);
  expect(after.zoom).toBeCloseTo(before.zoom, 3);
  expect(after.x).toBeCloseTo(before.x, 1);
});

test("precise eraser cuts a stroke in two; undo and redo restore it", async ({ page }) => {
  await drag(page, hline(300, 700, 300));
  await page.keyboard.press("e");
  await drag(page, [
    [500, 250],
    [500, 350],
  ]);
  let it = await items(page);
  expect(it).toHaveLength(2);
  expect(it.every((i: any) => i.type === "stroke")).toBe(true);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toHaveLength(1);
  await page.keyboard.press("Control+y");
  expect(await items(page)).toHaveLength(2);

  // whole-stroke mode removes everything it touches
  await page.evaluate(() => {
    (window as any).whitey.editor.eraserMode = "whole";
  });
  await drag(page, [
    [350, 250],
    [350, 350],
  ]);
  it = await items(page);
  expect(it).toHaveLength(1);
});

test("lasso selects, moves, resizes, groups and ungroups", async ({ page }) => {
  await drag(page, hline(300, 400, 300));
  await drag(page, hline(300, 400, 340));
  await drag(page, hline(700, 800, 600)); // outside the lasso
  await page.keyboard.press("l");
  await drag(page, [
    [270, 270],
    [440, 270],
    [440, 370],
    [270, 370],
    [270, 270],
  ]);
  expect(await selection(page)).toHaveLength(2);
  await expect(page.locator("#contextbar")).toBeVisible();

  // the bar offers a labeled Group button (no Ungroup yet, no stacking buttons)
  const bar = page.locator("#contextbar");
  await expect(bar.getByRole("button", { name: "Group", exact: true })).toHaveText("Group");
  await expect(bar.getByRole("button", { name: "Ungroup" })).toHaveCount(0);
  await expect(bar.locator('[aria-label="Bring to front"], [aria-label="Send to back"]')).toHaveCount(0);

  // group via the context bar
  await bar.getByRole("button", { name: "Group", exact: true }).click();
  await expect(bar.getByRole("button", { name: "Ungroup" })).toHaveText("Ungroup");
  await expect(bar.getByRole("button", { name: "Group", exact: true })).toHaveCount(0);
  let it = await items(page);
  expect(it[0].groupId).toBeTruthy();
  expect(it[0].groupId).toBe(it[1].groupId);

  // clicking one member selects the whole group; drag moves both
  const orig = it;
  await page.mouse.click(900, 200);
  expect(await selection(page)).toHaveLength(0);
  await drag(page, [
    [350, 300],
    [450, 400],
  ]);
  it = await items(page);
  expect(it[0].points[0] - orig[0].points[0]).toBeCloseTo(100, 0);
  expect(it[1].points[1] - orig[1].points[1]).toBeCloseTo(100, 0);
  expect(it[2].points[0]).toBe(orig[2].points[0]);

  // resize from the bottom-right handle doubles the width
  const box = await page.evaluate(() => (window as any).whitey.renderer.selectionScreenBox());
  const w0 = box.maxX - box.minX;
  await drag(page, [
    [box.maxX, box.maxY],
    [box.maxX + w0 - 12, box.maxY + 40],
  ]);
  const box2 = await page.evaluate(() => (window as any).whitey.renderer.selectionScreenBox());
  expect(box2.maxX - box2.minX).toBeGreaterThan(w0 * 1.6);

  // ungroup with the labeled button, undo all the way back
  await bar.getByRole("button", { name: "Ungroup" }).click();
  it = await items(page);
  expect(it.every((i: any) => !i.groupId)).toBe(true);
  await expect(bar.getByRole("button", { name: "Group", exact: true })).toBeVisible();
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  it = await items(page);
  expect(it[0].points[0]).toBe(orig[0].points[0]);
  expect(it[0].groupId).toBeUndefined();
});

test("sticky notes can be added, edited, recolored and deleted", async ({ page }) => {
  await page.keyboard.press("n");
  await page.mouse.click(400, 300);
  await expect(page.locator("#note-editor")).toBeVisible();
  await page.keyboard.type("Groceries\n- tulips");
  await page.keyboard.press("Escape");
  let it = await items(page);
  expect(it).toHaveLength(1);
  expect(it[0].type).toBe("note");
  expect(it[0].text).toBe("Groceries\n- tulips");

  // a tap outside an open note only closes it
  await page.mouse.click(400, 300);
  await expect(page.locator("#note-editor")).toBeVisible();
  await page.mouse.click(900, 600);
  await expect(page.locator("#note-editor")).toBeHidden();
  expect(await items(page)).toHaveLength(1);

  // double-tap with the lasso tool edits; context bar recolors
  await page.keyboard.press("l");
  await page.mouse.dblclick(450, 350);
  await expect(page.locator("#note-editor")).toBeVisible();
  await page.keyboard.type(" and soap");
  await page.keyboard.press("Escape");
  expect((await items(page))[0].text).toBe("Groceries\n- tulips and soap");
  await page.mouse.click(450, 350);
  await page.locator('#contextbar [data-tip="Mint note"]').click();
  expect((await items(page))[0].color).toBe("mint");
  await page.keyboard.press("Delete");
  expect(await items(page)).toHaveLength(0);
});

test("shapes act as organizers behind handwriting", async ({ page }) => {
  await drag(page, hline(320, 420, 320));
  await page.keyboard.press("r");
  await drag(page, [
    [280, 280],
    [480, 380],
  ]);
  await page.keyboard.press("a");
  await drag(page, [
    [500, 330],
    [650, 330],
  ]);
  let it = await items(page);
  expect(it.map((i: any) => i.kind ?? i.type)).toEqual(["stroke", "rect", "arrow"]);
  // select the rectangle by its edge and send it to the back
  await page.keyboard.press("l");
  await page.mouse.click(280, 330);
  expect(await selection(page)).toEqual([it[1].id]);
  await page.keyboard.press("Control+[");
  it = await items(page);
  expect(it[0].kind).toBe("rect");
});

test("a shape and a drawing can be grouped and ungrouped from the bar", async ({ page }) => {
  await page.keyboard.press("r");
  await drag(page, [
    [300, 300],
    [500, 420],
  ]);
  await page.keyboard.press("p");
  await drag(page, hline(330, 470, 360));
  await page.keyboard.press("l");
  await drag(page, [
    [270, 270],
    [530, 270],
    [530, 450],
    [270, 450],
    [270, 270],
  ]);
  expect(await selection(page)).toHaveLength(2);
  const bar = page.locator("#contextbar");
  await bar.getByRole("button", { name: "Group", exact: true }).click();
  let it = await items(page);
  expect(it.map((i: any) => i.kind ?? i.type).sort()).toEqual(["rect", "stroke"]);
  expect(it[0].groupId).toBeTruthy();
  expect(it[0].groupId).toBe(it[1].groupId);
  // tapping only the drawing later selects the whole group
  await page.mouse.click(900, 200);
  await page.mouse.click(400, 360);
  expect(await selection(page)).toHaveLength(2);
  await bar.getByRole("button", { name: "Ungroup" }).click();
  it = await items(page);
  expect(it.every((i: any) => !i.groupId)).toBe(true);
});

test.describe("layers panel", () => {
  async function board(page: Page) {
    await page.keyboard.press("r");
    await drag(page, [
      [200, 250],
      [400, 370],
    ]);
    await page.keyboard.press("p");
    await drag(page, hline(230, 370, 310));
    await page.keyboard.press("o");
    await drag(page, [
      [500, 450],
      [620, 540],
    ]);
  }
  const rows = (page: Page) => page.locator("#layers .layer-row");
  // the panel redraws on the next frame, so use retrying assertions on the row names
  const names = (page: Page) => page.locator("#layers .layer-row .layer-name");

  test("lists layers top first and selects from the list", async ({ page }) => {
    await board(page);
    await page.locator('[data-tour="layers"]').click();
    await expect(page.locator("#layers")).toBeVisible();
    await expect(page.locator('[data-tour="layers"]')).toHaveAttribute("aria-pressed", "true");
    await expect(names(page)).toHaveText(["Ellipse", "Drawing", "Rectangle"]);
    const it = await items(page);

    // tap selects that layer and switches to the lasso so the bar shows
    await rows(page).filter({ hasText: "Rectangle" }).click();
    expect(await selection(page)).toEqual([it[0].id]);
    await expect(page.locator('[data-tour="lasso"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#contextbar")).toBeVisible();

    // Ctrl + tap adds, then Group from the panel footer
    await rows(page).filter({ hasText: "Drawing" }).click({ modifiers: ["Control"] });
    expect((await selection(page)).sort()).toEqual([it[0].id, it[1].id].sort());
    await page.locator("#layers .layers-foot").getByRole("button", { name: "Group", exact: true }).click();
    await expect(names(page)).toHaveText(["Ellipse", "Group · 2 items"]);

    // open the group and pick just one member, then take it out with Ungroup
    await page.locator("#layers .layer-caret").click();
    await expect(names(page)).toHaveText(["Ellipse", "Group · 2 items", "Drawing", "Rectangle"]);
    await page.locator("#layers .layer-row.child").filter({ hasText: "Drawing" }).click();
    expect(await selection(page)).toEqual([it[1].id]);
    await page.locator("#layers .layers-foot").getByRole("button", { name: "Ungroup" }).click();
    const after = await items(page);
    expect(after.find((i: any) => i.id === it[1].id).groupId).toBeUndefined();
    expect(after.find((i: any) => i.id === it[0].id).groupId).toBeTruthy();

    // hovering a row outlines it on the board
    await rows(page).filter({ hasText: "Ellipse" }).hover();
    expect(await page.evaluate(() => (window as any).whitey.editor.live.highlight)).toEqual([it[2].id]);

    // closes with its X, and the toolbar button shows it closed
    await page.locator("#layers").getByRole("button", { name: "Close layers" }).click();
    await expect(page.locator("#layers")).toBeHidden();
    await expect(page.locator('[data-tour="layers"]')).toHaveAttribute("aria-pressed", "false");
  });

  test("drag a layer to restack it; undo puts it back", async ({ page }) => {
    await board(page);
    await page.locator('[data-tour="layers"]').click();
    const order = async () => (await items(page)).map((i: any) => i.kind ?? i.type);
    expect(await order()).toEqual(["rect", "stroke", "ellipse"]);
    const from = await rows(page).filter({ hasText: "Rectangle" }).boundingBox();
    const to = await rows(page).filter({ hasText: "Ellipse" }).boundingBox();
    await page.mouse.move(from!.x + 120, from!.y + from!.height / 2);
    await page.mouse.down();
    await page.mouse.move(from!.x + 120, from!.y + from!.height / 2 - 20, { steps: 3 });
    await expect(page.locator(".layer-ghost")).toBeVisible();
    await page.mouse.move(to!.x + 120, to!.y + 4, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator(".layer-ghost")).toHaveCount(0);
    expect(await order()).toEqual(["stroke", "ellipse", "rect"]);
    await expect(names(page)).toHaveText(["Rectangle", "Ellipse", "Drawing"]);
    await page.keyboard.press("Control+z");
    expect(await order()).toEqual(["rect", "stroke", "ellipse"]);
  });

  test("the Overlapping tab shows only what touches the selection", async ({ page }) => {
    await board(page);
    await page.locator('[data-tour="layers"]').click();
    await expect(page.locator("#layers").getByRole("tab", { name: "Overlapping" })).toBeDisabled();
    await rows(page).filter({ hasText: "Rectangle" }).click();
    await page.locator("#layers").getByRole("tab", { name: "Overlapping" }).click();
    await expect(names(page)).toHaveText(["Drawing", "Rectangle"]);
    await page.locator("#layers").getByRole("tab", { name: "All" }).click();
    await expect(names(page)).toHaveCount(3);
  });

  test("opening Help closes Layers and the other way round", async ({ page }) => {
    await page.locator('[data-tour="layers"]').click();
    await expect(page.locator("#layers .layers-empty")).toContainText("Nothing here yet");
    await page.keyboard.press("F1");
    await expect(page.locator("#manual")).toBeVisible();
    await expect(page.locator("#layers")).toBeHidden();
    await page.locator('[data-tour="layers"]').click();
    await expect(page.locator("#layers")).toBeVisible();
    await expect(page.locator("#manual")).toBeHidden();
  });
});

test("pin toggle is remembered between sessions", async ({ page }) => {
  const pin = page.locator(".pin-btn");
  await expect(pin).toHaveAttribute("aria-pressed", "false");
  await pin.click();
  await expect(pin).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1000); // settings are saved after a short delay
  await page.reload();
  await expect(page.locator(".pin-btn")).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.dataset.ontop)).toBe("true");
});

test("a damaged board is moved aside and the previous save is restored", async ({ page }) => {
  await drag(page, hline(300, 500, 300));
  await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
  await drag(page, hline(300, 500, 360));
  await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
  await page.evaluate(() => localStorage.setItem("whitey.workspace", "{ this is not json"));
  await page.reload();
  await expect(page.locator(".toast-msg").first()).toContainText("restored your previous save");
  expect(await items(page)).toHaveLength(1);
  const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("whitey.corrupt.")));
  expect(kept).toHaveLength(1);
});

test("a board from a newer Whitey opens read-only and is never overwritten", async ({ page }) => {
  const future = JSON.stringify({ format: "whitey", version: 99, items: [], view: { x: 0, y: 0, zoom: 1 } });
  await page.evaluate((f) => localStorage.setItem("whitey.workspace", f), future);
  await page.reload();
  await expect(page.locator("#banner")).toContainText("newer Whitey");
  await drag(page, hline(300, 500, 300));
  expect(await items(page)).toHaveLength(0);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => localStorage.getItem("whitey.workspace"))).toBe(future);
});

test("fit to content frames everything", async ({ page }) => {
  await drag(page, hline(100, 200, 150));
  await page.keyboard.press("h");
  await drag(page, [
    [600, 400],
    [100, 100],
  ]);
  await drag(page, [
    [600, 400],
    [100, 100],
  ]);
  await page.keyboard.press("Shift+!");
  const v = await page.evaluate(() => (window as any).whitey.editor.view);
  const it = (await items(page))[0];
  const sx = (it.points[0] - v.x) * v.zoom;
  expect(sx).toBeGreaterThan(0);
  expect(sx).toBeLessThan(1280);
  const doc = await savedDoc(page);
  expect(doc === null || doc.format === "whitey").toBe(true);
});

test.describe("first-run tour", () => {
  test("walks through try-it steps, then offers to clear practice drawings", async ({ page }) => {
    const card = page.locator(".tour-card");
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute("data-step", "welcome");
    await card.getByRole("button", { name: "Show me around" }).click();
    await expect(card).toHaveAttribute("data-step", "pen");
    await expect(page.locator(".spotlight:not([hidden])")).toBeVisible();

    // drawing completes the pen step by itself
    await drag(page, hline(300, 600, 450));
    await expect(card.locator(".tour-task")).toHaveText(/Nice/);
    await expect(card).toHaveAttribute("data-step", "colors");

    // choosing a color and drawing completes the colors step
    await page.click('#palette-inline [data-color="#d9435a"]');
    await drag(page, hline(300, 600, 520));
    await expect(card).toHaveAttribute("data-step", "eraser");

    // the rest with Next, checking Back works
    await card.getByRole("button", { name: "Next" }).click();
    await expect(card).toHaveAttribute("data-step", "undo");
    await card.getByRole("button", { name: "Back" }).click();
    await expect(card).toHaveAttribute("data-step", "eraser");
    for (const id of ["undo", "lasso", "layers", "note", "shapes", "move", "pin", "help", "done"]) {
      await card.getByRole("button", { name: "Next" }).click();
      await expect(card).toHaveAttribute("data-step", id);
    }
    expect(await items(page)).toHaveLength(2);
    await card.getByRole("button", { name: "Clear them" }).click();
    await expect(card).toBeHidden();
    expect(await items(page)).toHaveLength(0);
    // clearing is undoable
    await page.keyboard.press("Control+z");
    expect(await items(page)).toHaveLength(2);

    // not shown again
    await page.waitForTimeout(300);
    await page.reload();
    await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
    await page.waitForTimeout(800);
    await expect(page.locator(".tour-card")).toBeHidden();
  });

  test("can be skipped with the button or Esc, and replayed from Help", async ({ page }) => {
    const card = page.locator(".tour-card");
    await expect(card).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();
    const settings = await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings") ?? "{}"));
    expect(settings.tourDone).toBe(true);

    await page.locator('[data-tour="help"]').click();
    await expect(page.locator("#manual")).toBeVisible();
    await page.getByRole("button", { name: "Replay the welcome tour" }).click();
    await expect(page.locator("#manual")).toBeHidden();
    await expect(card).toHaveAttribute("data-step", "welcome");
    await card.getByRole("button", { name: "Skip" }).click();
    await expect(card).toBeHidden();
  });

  test("the lasso and note steps complete when she does them", async ({ page }) => {
    const card = page.locator(".tour-card");
    await card.getByRole("button", { name: "Show me around" }).click();
    await drag(page, hline(300, 600, 450));
    await expect(card).toHaveAttribute("data-step", "colors");
    for (let i = 0; i < 3; i++) await card.getByRole("button", { name: "Next" }).click();
    await expect(card).toHaveAttribute("data-step", "lasso");
    await page.locator('[data-tour="lasso"]').click();
    await drag(page, [
      [280, 420],
      [620, 420],
      [620, 480],
      [280, 480],
      [280, 420],
    ]);
    await expect(card).toHaveAttribute("data-step", "layers");
    await card.getByRole("button", { name: "Next" }).click();
    await expect(card).toHaveAttribute("data-step", "note");
    await page.locator('[data-tour="note"]').click();
    await page.mouse.click(800, 600);
    await page.keyboard.type("hello");
    await page.mouse.click(300, 700);
    await expect(card).toHaveAttribute("data-step", "shapes");
  });
});

test.describe("help guide", () => {
  test("opens with F1, searches, shows where a tool is and lets her try it", async ({ page }) => {
    await page.keyboard.press("F1");
    const manual = page.locator("#manual");
    await expect(manual).toBeVisible();
    await expect(manual.locator(".manual-topic")).toHaveCount(14);

    await manual.locator(".manual-search").fill("rub");
    await expect(manual.locator(".manual-topic:visible")).toHaveCount(1);
    await expect(manual.locator('[data-topic="erase"]')).toHaveAttribute("open", "");
    await manual.locator('[data-topic="erase"]').getByRole("button", { name: "Show me where" }).click();
    await expect(page.locator(".spotlight:not([hidden])")).toBeVisible();

    await manual.locator(".manual-search").fill("xyzzy");
    await expect(manual.locator(".manual-empty")).toBeVisible();
    await manual.locator(".manual-search").fill("");

    // typing in the search box must not trigger tool shortcuts
    await manual.locator(".manual-search").fill("pen");
    expect(await page.evaluate(() => (window as any).whitey.editor.tool)).toBe("pen");
    await manual.locator(".manual-search").fill("");

    await manual.locator('[data-topic="notes"] summary').click();
    await manual.locator('[data-topic="notes"]').getByRole("button", { name: "Add a note" }).click();
    await expect(manual).toBeHidden();
    expect(await page.evaluate(() => (window as any).whitey.editor.tool)).toBe("note");

    await page.keyboard.press("?");
    await expect(manual).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(manual).toBeHidden();
  });

  test("is reachable from the menu, with the shortcuts list", async ({ page }) => {
    await page.locator('[aria-label="Menu"]').click();
    await page.getByRole("button", { name: /How to use Whitey/ }).click();
    const manual = page.locator("#manual");
    await expect(manual).toBeVisible();
    await manual.locator('[data-topic="shortcuts"] summary').click();
    await expect(manual.locator('[data-topic="shortcuts"] kbd').first()).toBeVisible();
  });
});
