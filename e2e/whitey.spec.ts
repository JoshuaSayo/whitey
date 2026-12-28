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
    // These drags create pen layers. A slow machine can pause between pointer
    // moves long enough to straighten one. The tour keeps the actual defaults.
    if (tourDone) localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, straighten: false }));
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
  await page.locator('#contextbar button:has-text("Color")').click();
  await page.locator('.popover [data-tip="Mint paper"]').click();
  expect((await items(page))[0].color).toBe("#cdeedb");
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

test.describe("pictures and text", () => {
  /** Paste a picture the way Windows does after a screenshot: an image/png file on the clipboard. */
  async function pastePicture(page: Page, w: number, h: number, extraText = "") {
    await page.evaluate(
      async ([w, h, extraText]) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const g = c.getContext("2d")!;
        g.fillStyle = "#2e7bd6";
        g.fillRect(0, 0, w, h);
        const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
        const dt = new DataTransfer();
        dt.items.add(new File([blob], "shot.png", { type: "image/png" }));
        if (extraText) dt.setData("text/plain", extraText);
        document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      },
      [w, h, extraText] as const,
    );
  }
  async function pasteText(page: Page, text: string) {
    await page.evaluate((text) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, text);
  }
  const pictureReady = (page: Page, src: string) =>
    page.evaluate((src) => {
      const a = (window as any).whitey.assets;
      return a.bitmap(src) !== null && !a.isMissing(src);
    }, src);

  test("a slow picture paste cannot land on a different board", async ({ page }) => {
    await page.evaluate(() => {
      const w = window as any;
      const app = w.whitey;
      const add = app.assets.add.bind(app.assets);
      app.assets.add = async (file: File) => {
        const saved = await add(file);
        await new Promise<void>(resolve => { w.finishPicture = resolve; });
        return saved;
      };
      const paste = app.clipboard.pasteData.bind(app.clipboard);
      app.clipboard.pasteData = (dt: DataTransfer) => (w.pasting = paste(dt, null));
    });
    await pastePicture(page, 120, 60);
    await page.waitForFunction(() => !!(window as any).finishPicture);
    await page.evaluate(async () => {
      const w = window as any;
      await w.whitey.createBoard("blank");
      w.finishPicture();
      await w.pasting;
      await w.whitey.flushAll();
    });
    expect(await page.evaluate(() => (window as any).whitey.tabs.active)).not.toBe("main");
    expect(await items(page)).toEqual([]);
    await page.reload();
    await page.waitForFunction(() => (window as any).whitey?.tabs?.tabs.length === 2);
    expect(await items(page)).toEqual([]);
  });

  test("a pasted picture becomes a selected layer, survives a reload, and Ctrl+Z removes it", async ({ page }) => {
    await pastePicture(page, 600, 300);
    await expect.poll(async () => (await items(page)).length).toBe(1);
    const [pic] = await items(page);
    expect(pic.type).toBe("image");
    expect([pic.w, pic.h]).toEqual([600, 300]);
    expect(pic.src).toMatch(/^[0-9a-f]{64}\.png$/);
    expect(await selection(page)).toEqual([pic.id]);
    expect(await page.evaluate(() => (window as any).whitey.editor.tool)).toBe("lasso");
    // the board file only refers to the picture; its pixels are stored separately
    await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
    const saved = await savedDoc(page);
    expect(saved.version).toBe(30);
    expect(saved.items[0].src).toBe(pic.src);
    expect(JSON.stringify(saved).length).toBeLessThan(2000);

    await page.reload();
    await expect(page.locator(".save-state")).toHaveText("Saved");
    expect((await items(page))[0].src).toBe(pic.src);
    await expect.poll(() => pictureReady(page, pic.src)).toBe(true);

    await page.mouse.click(640, 400);
    await page.keyboard.press("Control+z");
    expect(await items(page)).toHaveLength(1); // the reload started a fresh undo history
    await pastePicture(page, 200, 100);
    await expect.poll(async () => (await items(page)).length).toBe(2);
    await page.keyboard.press("Control+z");
    expect(await items(page)).toHaveLength(1);
  });

  test("pasting the same picture twice offsets the second copy so both are visible", async ({ page }) => {
    await pastePicture(page, 300, 200);
    await expect.poll(async () => (await items(page)).length).toBe(1);
    await pastePicture(page, 300, 200);
    await expect.poll(async () => (await items(page)).length).toBe(2);
    const [a, b] = await items(page);
    expect(b.src).toBe(a.src);
    expect(b.x - a.x).toBeCloseTo(24, 5);
    expect(b.y - a.y).toBeCloseTo(24, 5);
  });

  test("text from another app becomes an editable text layer", async ({ page }) => {
    await pasteText(page, "Grocery list\r\n- eggs\r\n");
    await expect.poll(async () => (await items(page)).length).toBe(1);
    const [t] = await items(page);
    expect(t.type).toBe("text");
    expect(t.text).toBe("Grocery list\n- eggs");
    expect(t.h).toBeCloseTo(2 * 24 * 1.3, 1);
    await expect(page.locator("#contextbar")).toContainText("Edit text");

    // double-tap opens the editor; Esc keeps the change; Ctrl+Z restores the old words
    const cx = 640;
    const cy = 400;
    await page.mouse.dblclick(cx, cy);
    const ed = page.locator("#text-editor");
    await expect(ed).toBeVisible();
    await expect(ed).toHaveText("Grocery list\n- eggs", { useInnerText: true });
    await ed.press("End");
    await ed.pressSequentially("\n- milk");
    await ed.press("Escape");
    await expect(ed).toBeHidden();
    let [edited] = await items(page);
    expect(edited.text).toBe("Grocery list\n- eggs\n- milk");
    expect(edited.h).toBeCloseTo(3 * 24 * 1.3, 1);
    await page.keyboard.press("Control+z");
    expect((await items(page))[0].text).toBe("Grocery list\n- eggs");

    // picking a color recolors the selected text
    await page.click('[data-color="#d9435a"]');
    expect((await items(page))[0].color).toBe("#d9435a");

    // the Edit text button works too, and emptying the text removes the layer
    await page.locator("#contextbar").getByRole("button", { name: "Edit text" }).click();
    await expect(ed).toBeVisible();
    await ed.press("Control+a");
    await ed.press("Delete");
    await ed.press("Escape");
    expect(await items(page)).toHaveLength(0);
    await page.keyboard.press("Control+z");
    expect(await items(page)).toHaveLength(1);
  });

  test("an Office-style clipboard with both text and a picture pastes the text", async ({ page }) => {
    await pastePicture(page, 100, 40, "Cell A1");
    await expect.poll(async () => (await items(page)).length).toBe(1);
    const [t] = await items(page);
    expect(t.type).toBe("text");
    expect(t.text).toBe("Cell A1");
  });

  test("Ctrl+C / Ctrl+V copy layers with new ids, Ctrl+X cuts, and each paste undoes", async ({ page }) => {
    await drag(page, hline(300, 500, 300));
    await pasteText(page, "Label");
    await expect.poll(async () => (await items(page)).length).toBe(2);
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+g");
    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    await expect.poll(async () => (await items(page)).length).toBe(4);
    let it = await items(page);
    const [s0, t0, s1, t1] = it;
    expect(new Set(it.map((i: any) => i.id)).size).toBe(4);
    expect(s1.groupId).toBeTruthy();
    expect(s1.groupId).toBe(t1.groupId);
    expect(s1.groupId).not.toBe(s0.groupId);
    expect(t1.x - t0.x).toBeCloseTo(24, 5);
    expect(s1.points[0] - s0.points[0]).toBeCloseTo(24, 5);
    expect((await selection(page)).sort()).toEqual([s1.id, t1.id].sort());

    await page.keyboard.press("Control+v");
    await expect.poll(async () => (await items(page)).length).toBe(6);
    expect((await items(page))[5].x - t0.x).toBeCloseTo(48, 5);
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+z");
    expect(await items(page)).toHaveLength(2);

    // cut, then paste puts it back where it was
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+x");
    expect(await items(page)).toHaveLength(0);
    await page.keyboard.press("Control+v");
    await expect.poll(async () => (await items(page)).length).toBe(2);
    it = await items(page);
    expect(it[1].x).toBeCloseTo(t0.x, 5);
    expect(it[0].id).not.toBe(s0.id);
  });

  test("resize uses the release position even if the last movement was not delivered", async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    const note = { id: "card", type: "note", x: -120, y: -65, w: 240, h: 130, text: "Draft", color: "#ffe498", fontSize: 18 };
    const box = await page.evaluate(n => {
      const { editor, renderer } = (window as any).whitey;
      editor.commit([n], "Add note");
      editor.setTool("lasso");
      editor.select([n.id]);
      return renderer.selectionScreenBox();
    }, note);
    const x = Math.round(box.maxX) + 3, y = Math.round((box.minY + box.maxY) / 2);
    const send = (type: "mousePressed" | "mouseMoved" | "mouseReleased", dx: number) =>
      cdp.send("Input.dispatchMouseEvent", { type, x: x + dx, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });

    for (const last of [114, undefined]) {
      await send("mousePressed", 0);
      if (last !== undefined) await send("mouseMoved", last);
      await send("mouseReleased", 120);
      const end = await page.evaluate(() => (window as any).whitey.renderer.selectionScreenBox());
      expect(end.maxX - box.maxX).toBeCloseTo(120, 1);
      expect(end.minX).toBeCloseTo(box.minX, 1);
      await page.keyboard.press("Control+z");
      expect(await items(page)).toEqual([note]);
    }
    await send("mousePressed", 0);
    await send("mouseReleased", 1);
    expect(await items(page)).toEqual([note]);
    await page.keyboard.press("Control+z");
    expect(await items(page)).toEqual([]);
  });

  test("a sticky note's side follows the grab point without tilting or moving the opposite edge", async ({ page }) => {
    for (const rot of [0, Math.PI / 4]) {
      const note = { id: "card", type: "note", x: -120, y: -65, w: 240, h: 130, text: "Draft", color: "#ffe498", fontSize: 18, rot };
      const box = await page.evaluate(n => {
        const { editor, renderer } = (window as any).whitey;
        editor.commit([n], "Add note");
        editor.setTool("lasso");
        editor.select([n.id]);
        return renderer.selectionScreenBox();
      }, note);
      const x = Math.round(box.maxX) + 4, y = (box.maxY + box.minY) / 2;
      await drag(page, [[x, y], [x + 120, y]]);
      const next = await page.evaluate(() => (window as any).whitey.renderer.selectionScreenBox());
      expect(next.minX).toBeCloseTo(box.minX, 1);
      expect(next.maxX - box.maxX).toBeCloseTo(120, 1);
      expect((await items(page))[0].rot ?? 0).toBeCloseTo(rot);
      await page.keyboard.press("Control+z");
      expect(await items(page)).toEqual([note]);
    }
  });

  test("a picture keeps its proportions from a side handle; text gets wider without growing its font", async ({ page }) => {
    await pastePicture(page, 400, 200);
    await expect.poll(async () => (await items(page)).length).toBe(1);
    // picture spans x 440..840, y 300..500 on screen; drag the right-middle handle
    await drag(page, [
      [846, 400],
      [946, 400],
    ]);
    const [pic] = await items(page);
    expect(pic.w / pic.h).toBeCloseTo(2, 3);
    expect(pic.w).toBeGreaterThan(450);

    await page.keyboard.press("Delete");
    await pasteText(page, "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen");
    await expect.poll(async () => (await items(page)).length).toBe(1);
    const [t] = await items(page);
    const box = await page.evaluate(() => (window as any).whitey.renderer.selectionScreenBox());
    const my = (box.minY + box.maxY) / 2;
    await drag(page, [
      [box.minX, my],
      [box.minX + 200, my],
    ]);
    const [narrow] = await items(page);
    expect(narrow.fontSize).toBe(t.fontSize);
    expect(narrow.w).toBeLessThan(t.w - 150);
    expect(narrow.h).toBeGreaterThan(t.h);
  });

  test("dropping a picture file on the board adds it where it was dropped", async ({ page }) => {
    await page.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = 80;
      c.height = 60;
      c.getContext("2d")!.fillRect(0, 0, 80, 60);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], "photo.png", { type: "image/png" }));
      const stage = document.getElementById("stage")!;
      stage.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
      stage.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
    });
    await expect.poll(async () => (await items(page)).length).toBe(1);
    const [pic] = await items(page);
    const center = await page.evaluate(
      ([x, y]) => {
        const v = (window as any).whitey.editor.view;
        return { x: v.x + x / v.zoom, y: v.y + y / v.zoom };
      },
      [300, 300],
    );
    expect(pic.x + pic.w / 2).toBeCloseTo(center.x, 3);
    expect(pic.y + pic.h / 2).toBeCloseTo(center.y, 3);
  });

  test("the Layers panel names picture and text layers", async ({ page }) => {
    await pastePicture(page, 120, 80);
    await expect.poll(async () => (await items(page)).length).toBe(1);
    await pasteText(page, "Hello there");
    await expect.poll(async () => (await items(page)).length).toBe(2);
    await page.locator('[data-tour="layers"]').click();
    await expect(page.locator("#layers .layer-row .layer-name")).toHaveText(["Text: Hello there", "Image"]);
  });

  test("a saved copy carries its pictures and opens complete in a fresh Whitey", async ({ page, browser }) => {
    await pastePicture(page, 160, 90);
    await expect.poll(async () => (await items(page)).length).toBe(1);
    const [pic] = await items(page);
    const download = page.waitForEvent("download");
    await page.keyboard.press("Control+Shift+s");
    const file = await (await download).path();
    const fs = await import("node:fs");
    const copy = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(Object.keys(copy.assets)).toEqual([pic.src]);

    // another computer: empty storage, no pictures yet
    const other = await browser.newPage();
    await other.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
    await other.goto("/");
    await expect(other.locator(".save-state")).toHaveText(/New board/);
    await other.bringToFront();
    const chooser = other.waitForEvent("filechooser");
    await other.keyboard.press("Control+o");
    await (await chooser).setFiles(file);
    // It opens in a new tab beside the empty board.
    await expect(other.locator(".tab")).toHaveCount(2);
    await expect.poll(async () => (await items(other)).length).toBe(1);
    await expect.poll(() => pictureReady(other, pic.src)).toBe(true);
    await other.close();
  });
});

test.describe("text boxes", () => {
  const ed = (page: Page) => page.locator("#text-editor");
  const bar = (page: Page) => page.locator("#contextbar");
  async function addText(page: Page, x: number, y: number, words: string) {
    await page.locator('[data-tour="text"]').click();
    await page.mouse.click(x, y);
    await expect(ed(page)).toBeVisible();
    await page.keyboard.type(words);
    await page.mouse.click(1000, 700);
    await expect(ed(page)).toBeHidden();
  }

  test("the Text tool adds a box where she taps; it is one undo step, and an empty box leaves nothing behind", async ({ page }) => {
    await drag(page, hline(300, 500, 600));
    await page.click('[data-color="#2e7bd6"]');
    await page.keyboard.press("t");
    await expect(page.locator('[data-tour="text"]')).toHaveAttribute("aria-pressed", "true");
    await page.mouse.click(500, 300);
    await expect(ed(page)).toBeVisible();
    await expect(ed(page)).toHaveAttribute("aria-placeholder", "Type something");
    await expect(ed(page)).toBeFocused();
    // the bar is there while she types, and the tool is back to select (as in Canva)
    await expect(bar(page).getByRole("button", { name: "Bigger text" })).toBeVisible();
    await expect(page.locator('[data-tour="lasso"]')).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.type("Hello there");
    await page.mouse.click(1000, 700);
    await expect(ed(page)).toBeHidden();
    let it = await items(page);
    expect(it).toHaveLength(2);
    const t = it[1];
    expect(t).toMatchObject({ type: "text", text: "Hello there", color: "#2e7bd6" });
    expect(t.fontSize).toBeCloseTo(24, 5);
    // its top-left is near where she tapped, and the box fits the words
    expect(t.x).toBeCloseTo((await page.evaluate(() => (window as any).whitey.editor.view.x)) + 500, 0);
    expect(t.w).toBeGreaterThan(90);
    expect(t.w).toBeLessThan(200);

    // one Ctrl+Z takes the whole box away; Ctrl+Y brings it back with its words
    await page.keyboard.press("Control+z");
    expect(await items(page)).toHaveLength(1);
    await page.keyboard.press("Control+y");
    expect((await items(page))[1].text).toBe("Hello there");

    // a box closed without typing disappears and adds no undo step
    await page.keyboard.press("t");
    await page.mouse.click(600, 450);
    await expect(ed(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(ed(page)).toBeHidden();
    expect(await items(page)).toHaveLength(2);
    await page.keyboard.press("Control+z");
    expect(await items(page)).toHaveLength(1);

    // with the Text tool, tapping text that is already there edits it
    await page.keyboard.press("Control+y");
    const box = await page.evaluate(() => {
      const w = (window as any).whitey;
      const t = w.editor.items[1];
      const v = w.editor.view;
      return { x: (t.x - v.x) * v.zoom + 10, y: (t.y - v.y) * v.zoom + 10 };
    });
    await page.keyboard.press("t");
    await page.mouse.click(box.x, box.y);
    await expect(ed(page)).toHaveText("Hello there");
    await page.keyboard.press("Escape");
    expect(await items(page)).toHaveLength(2);
  });

  test("the text bar changes size, bold, italic, alignment and color; each is one undo step and survives a reload", async ({ page }) => {
    await addText(page, 400, 300, "Big idea");
    const one = async () => (await items(page))[0];
    const w0 = (await one()).w;
    await bar(page).getByRole("button", { name: "Bigger text" }).click();
    await bar(page).getByRole("button", { name: "Bigger text" }).click();
    expect((await one()).fontSize).toBe(32);
    expect((await one()).w).toBeCloseTo((w0 * 32) / 24, 3);
    await expect(bar(page).locator(".size-value")).toHaveText("32");
    await bar(page).getByRole("button", { name: "Smaller text" }).click();
    expect((await one()).fontSize).toBe(28);

    // the number opens a list of sizes
    await bar(page).locator(".size-value").click();
    await page.locator(".size-menu").getByRole("button", { name: "48", exact: true }).click();
    expect((await one()).fontSize).toBe(48);

    await bar(page).getByRole("button", { name: "Bold" }).click();
    await bar(page).getByRole("button", { name: "Italic" }).click();
    await bar(page).getByRole("button", { name: /Align text/ }).click();
    await bar(page).locator(".text-color").click();
    await page.locator('[data-text-color="#d9435a"]').click();
    expect(await one()).toMatchObject({ fontSize: 48, bold: true, italic: true, align: "center", color: "#d9435a" });
    await expect(bar(page).getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
    await expect(bar(page).getByRole("button", { name: "Align text: centered" })).toBeVisible();

    // each change is its own undo step
    await page.keyboard.press("Control+z");
    expect((await one()).color).not.toBe("#d9435a");
    await page.keyboard.press("Control+z");
    expect((await one()).align).toBeUndefined();
    await page.keyboard.press("Control+y");
    await page.keyboard.press("Control+y");

    // Ctrl+B switches bold off for the selected text
    await page.keyboard.press("Control+b");
    expect((await one()).bold).toBeUndefined();
    await page.keyboard.press("Control+b");

    // the editor shows the same look while she types
    await bar(page).getByRole("button", { name: "Edit text" }).click();
    await expect(ed(page)).toHaveCSS("font-weight", "700");
    await expect(ed(page)).toHaveCSS("font-style", "italic");
    await expect(ed(page)).toHaveCSS("text-align", "center");
    await page.keyboard.press("Escape");

    await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
    await page.reload();
    await expect(page.locator(".save-state")).toHaveText("Saved");
    expect(await one()).toMatchObject({ text: "Big idea", fontSize: 48, bold: true, italic: true, align: "center", color: "#d9435a" });
    expect((await savedDoc(page)).version).toBe(30);
  });

  test("using the bar while typing keeps the text open", async ({ page }) => {
    await page.keyboard.press("t");
    await page.mouse.click(400, 300);
    await page.keyboard.type("Part one");
    await bar(page).getByRole("button", { name: "Bigger text" }).click();
    await bar(page).getByRole("button", { name: "Bold" }).click();
    await expect(ed(page)).toBeVisible();
    await expect(ed(page)).toBeFocused();
    await page.keyboard.press("Control+i");
    await page.keyboard.type(", part two");
    await page.keyboard.press("Escape");
    const [t] = await items(page);
    expect(t).toMatchObject({ text: "Part one, part two", fontSize: 28, bold: true, italic: true });
  });
});

test.describe("layers polish", () => {
  const rows = (page: Page) => page.locator("#layers .layer-row");
  const names = (page: Page) => page.locator("#layers .layer-row .layer-name");

  test("strokes drawn one after another share one Drawing row that selects, opens and moves as one", async ({ page }) => {
    for (let i = 0; i < 3; i++) await drag(page, hline(300, 500, 400 + i * 20));
    await page.keyboard.press("t");
    await page.mouse.click(700, 300);
    await page.keyboard.type("Title");
    await page.keyboard.press("Escape");
    await page.locator('[data-tour="layers"]').click();
    const it = await items(page);
    const strokes = it.filter((i: any) => i.type === "stroke").map((i: any) => i.id);
    await expect(names(page)).toHaveText(["Text: Title", "Drawing · 3 strokes"]);
    await expect(rows(page).first().locator("canvas")).toBeVisible();

    // tap selects every stroke in the drawing
    await rows(page).filter({ hasText: "Drawing · 3 strokes" }).click();
    expect((await selection(page)).sort()).toEqual(strokes.slice(0, 3).sort());

    // open it and pick one stroke; the drawing row shows it is partly selected
    await page.locator("#layers .layer-caret").click();
    await expect(names(page)).toHaveText(["Text: Title", "Drawing · 3 strokes", "Drawing", "Drawing", "Drawing"]);
    await page.locator("#layers .layer-row.child").first().click();
    expect(await selection(page)).toHaveLength(1);
    await expect(rows(page).filter({ hasText: "Drawing · 3 strokes" })).toHaveClass(/partial/);

    // drag the whole drawing above the text
    await page.locator("#layers .layer-caret").click();
    const from = await rows(page).filter({ hasText: "Drawing · 3 strokes" }).boundingBox();
    const to = await rows(page).filter({ hasText: "Text: Title" }).boundingBox();
    await page.mouse.move(from!.x + 120, from!.y + from!.height / 2);
    await page.mouse.down();
    await page.mouse.move(from!.x + 120, from!.y + from!.height / 2 - 20, { steps: 3 });
    await page.mouse.move(to!.x + 120, to!.y + 4, { steps: 6 });
    await page.mouse.up();
    await expect(names(page)).toHaveText(["Drawing · 3 strokes", "Text: Title"]);
    expect((await items(page)).map((i: any) => i.type)).toEqual(["text", "stroke", "stroke", "stroke"]);
  });

  test("the panel has Duplicate and Delete for the selection, and text rows show Aa", async ({ page }) => {
    await page.keyboard.press("t");
    await page.mouse.click(500, 300);
    await page.keyboard.type("Copy me");
    await page.keyboard.press("Escape");
    await page.locator('[data-tour="layers"]').click();
    await rows(page).filter({ hasText: "Text: Copy me" }).click();
    const foot = page.locator("#layers .layers-foot");
    await foot.getByRole("button", { name: "Duplicate" }).click();
    await expect(names(page)).toHaveText(["Text: Copy me", "Text: Copy me"]);
    expect(await items(page)).toHaveLength(2);
    expect(await selection(page)).toEqual([(await items(page))[1].id]);
    await foot.getByRole("button", { name: "Delete" }).click();
    await expect(names(page)).toHaveText(["Text: Copy me"]);
    await expect(foot).toContainText("Tap a layer");
    await page.keyboard.press("Control+z");
    await expect(names(page)).toHaveCount(2);
  });
});

test.describe("update pop-up", () => {
  async function fakeUpdate(page: Page) {
    await page.evaluate(() =>
      localStorage.setItem(
        "whitey.e2e.update",
        JSON.stringify({ version: "9.9.9", notes: "- Paste pictures with Ctrl+V.\n- A tidier welcome tour." }),
      ),
    );
  }

  test("a found update pops up what's new once she pauses; Update later keeps the pill", async ({ page }) => {
    await fakeUpdate(page);
    // she is drawing when the automatic check finds the update: no pop-up mid-stroke
    await page.mouse.move(300, 300);
    await page.mouse.down();
    await page.evaluate(() => (window as any).whitey.checkForUpdates(false));
    await page.mouse.move(500, 320, { steps: 5 });
    const dlg = page.locator("#dialog");
    await expect(dlg).toBeHidden();
    await page.mouse.up();
    await expect(dlg).toBeVisible({ timeout: 6000 });
    await expect(dlg.locator("h2")).toHaveText(/Whitey 9\.9\.9 is ready/);
    await expect(dlg.locator(".notes li")).toHaveText(["Paste pictures with Ctrl+V.", "A tidier welcome tour."]);
    await expect(page.locator(".update-pill")).toHaveText("Update 9.9.9 ready");

    await dlg.getByRole("button", { name: "Update later" }).click();
    await expect(dlg).toBeHidden();
    await expect(page.locator("#toast")).toContainText("Update 9.9.9 ready");
    // the next automatic check this session does not nag again
    await page.evaluate(() => (window as any).whitey.checkForUpdates(false));
    await page.waitForTimeout(3500);
    await expect(dlg).toBeHidden();
    // the pill opens it again
    await page.locator(".update-pill").click();
    await expect(dlg).toBeVisible();
    expect(await page.evaluate(() => (window as any).whiteyNotifications ?? [])).toEqual([]);
  });

  test("renders the update label as plain text in the dialog and status bar", async ({ page }) => {
    const version = "9.9.9 <preview>";
    await page.evaluate((label) => {
      localStorage.setItem("whitey.e2e.update", JSON.stringify({ version: label, notes: "" }));
      return (window as any).whitey.checkForUpdates(false);
    }, version);
    await expect(page.locator("#dialog h2")).toHaveText(`Whitey ${version} is ready`, { timeout: 6000 });
    await expect(page.locator(".update-pill")).toHaveText(`Update ${version} ready`);
  });

  test("sends a Windows notification when Whitey is in the background, and Update now installs", async ({ page }) => {
    await fakeUpdate(page);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.evaluate(() => (window as any).whitey.checkForUpdates(false));
    expect(await page.evaluate(() => (window as any).whiteyNotifications)).toEqual([
      { title: "Whitey 9.9.9 is ready", body: expect.stringContaining("what's new") },
    ]);
    const dlg = page.locator("#dialog");
    await expect(dlg).toBeVisible({ timeout: 6000 });
    await dlg.getByRole("button", { name: "Update now" }).click();
    // the stand-in "installs" and reloads, like the app restarting
    await expect.poll(() => page.evaluate(() => localStorage.getItem("whitey.e2e.update.installed"))).toBe("9.9.9");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("whitey.backups") ?? "")).toContain("before-update");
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

test("a denied startup change leaves the switch in sync and can be retried", async ({ page }) => {
  await page.evaluate(() => {
    const platform = (window as any).whitey.platform;
    const write = platform.setAutostart.bind(platform);
    platform.setAutostart = async () => {
      platform.setAutostart = write;
      throw new Error("Permission denied");
    };
  });
  await page.keyboard.press("Control+,");
  const startup = page.getByRole("switch", { name: "Open Whitey when Windows starts" });
  await startup.click();
  await expect(page.locator(".toast-msg").last()).toContainText("Permission denied");
  await expect(startup).toHaveAttribute("aria-checked", "false");
  await expect(startup).toBeEnabled();
  await startup.click();
  await expect(startup).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate(() => localStorage.getItem("whitey.e2e.autostart"))).toBe("on");
});

test("Preferences > General > Window: Open when Windows starts and Keep on top", async ({ page }) => {
  const openPrefs = async () => {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.locator(".main-menu").getByText("Workspace", { exact: true }).click();
    await expect(page.locator(".popover")).not.toContainText("Windows starts");
    await page.locator(".popover").getByText("Preferences").click();
  };
  const win = page.locator('[data-pref-card="window"]');
  const autostart = win.locator('[data-pref="autostart"]');
  await openPrefs();
  await expect(win).toContainText("Open Whitey when Windows starts");
  await expect(autostart).toHaveAttribute("aria-checked", "false");
  await autostart.click();
  await expect(page.locator(".toast-msg").last()).toContainText("open by itself when you turn on your computer");
  expect(await page.evaluate(() => localStorage.getItem("whitey.e2e.autostart"))).toBe("on");

  // The pin switch and the toolbar's pin are the same thing.
  const pin = win.locator('[data-pref="pin"]');
  await expect(pin).toHaveAttribute("aria-checked", "false");
  await pin.click();
  await expect(page.locator(".pin-btn")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Close preferences" }).click();
  await page.locator(".pin-btn").click();
  await expect(page.locator(".pin-btn")).toHaveAttribute("aria-pressed", "false");

  // The system keeps the autostart setting, so it still reads On after a restart.
  await page.reload();
  await openPrefs();
  await expect(autostart).toHaveAttribute("aria-checked", "true");
  await expect(pin).toHaveAttribute("aria-checked", "false");
  await autostart.click();
  expect(await page.evaluate(() => localStorage.getItem("whitey.e2e.autostart"))).toBeNull();
  await page.getByRole("button", { name: "Close preferences" }).click();

  // Help explains it and opens the switch.
  await page.keyboard.press("F1");
  await page.locator(".manual-search").fill("startup");
  await expect(page.locator("#manual")).toContainText("Opening Whitey when the computer starts");
  const topic = page.locator('[data-topic="startup"]');
  if (!(await topic.evaluate((d) => (d as HTMLDetailsElement).open))) await topic.locator("summary").click();
  await topic.getByRole("button", { name: "Open the switch" }).click();
  await expect(autostart).toBeVisible();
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
  await page.evaluate(() => { (window as any).whitey.editor.straighten = true; });
  await page.mouse.move(800, 620);
  await page.mouse.down();
  await page.mouse.move(1040, 620, { steps: 12 });
  await page.waitForFunction(() => (window as any).whitey.editor.live.shape?.kind === "line");
  await page.mouse.up();
  expect(await items(page)).toMatchObject([{ type: "stroke" }, { type: "shape", kind: "line" }]);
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
  const [ink, line] = await items(page);
  const ends = [[line.x1, line.y1], [line.x2, line.y2]];
  for (let i = 0; i < ink.points.length; i += 3) ends.push([ink.points[i], ink.points[i + 1]]);
  const { width, height } = page.viewportSize()!;
  for (const [x, y] of ends) {
    expect((x - v.x) * v.zoom).toBeGreaterThan(0);
    expect((x - v.x) * v.zoom).toBeLessThan(width);
    expect((y - v.y) * v.zoom).toBeGreaterThan(0);
    expect((y - v.y) * v.zoom).toBeLessThan(height);
  }
  await expect.poll(() => savedDoc(page)).toMatchObject({ format: "whitey", items: [{ type: "stroke" }, { kind: "line" }] });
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
    for (const id of ["undo", "lasso", "layers", "note", "text", "shapes", "move", "spots", "pin", "help", "done"]) {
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

  test("holding the pen to straighten the first line counts as drawing", async ({ page }) => {
    const card = page.locator(".tour-card");
    await card.getByRole("button", { name: "Show me around" }).click();
    await expect(card).toHaveAttribute("data-step", "pen");
    await page.mouse.move(300, 450);
    await page.mouse.down();
    await page.mouse.move(600, 450, { steps: 12 });
    await page.waitForFunction(() => (window as any).whitey.editor.live.shape?.kind === "line");
    await page.mouse.up();
    expect(await items(page)).toMatchObject([{ type: "shape", kind: "line" }]);
    await expect(card).toHaveAttribute("data-step", "colors");
  });

  test("every step's card fits its buttons and stays clear of the highlight and the toolbar", async ({ page }) => {
    const card = page.locator(".tour-card");
    await expect(card).toBeVisible();
    // A wide window, a medium one, and one narrow enough that the toolbar wraps to two rows.
    const sizes = [
      { width: 1236, height: 760 },
      { width: 900, height: 640 },
      { width: 600, height: 640 },
    ];
    const problems: string[] = [];
    for (;;) {
      const step = await card.getAttribute("data-step");
      for (const size of sizes) {
        await page.setViewportSize(size);
        const found = await page.evaluate(async () => {
          // Resize should move both pieces together by the next paint, even on a slow display.
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          const out: string[] = [];
          const c = document.querySelector(".tour-card")!.getBoundingClientRect();
          for (const el of document.querySelectorAll(".tour-card button, .tour-card .tour-dots, .tour-card .tour-task")) {
            const e = el.getBoundingClientRect();
            if (e.left < c.left || e.right > c.right || e.bottom > c.bottom) out.push(`"${el.textContent || el.className}" sticks out of the card`);
          }
          const overlaps = (a: DOMRect | { left: number; right: number; top: number; bottom: number }) =>
            a.right > c.left && a.left < c.right && a.bottom > c.top && a.top < c.bottom;
          const ring = document.querySelector<HTMLElement>(".spotlight:not([hidden])");
          if (ring) {
            if (ring.getAnimations().some(a => a instanceof CSSTransition && a.playState === "running"))
              out.push("ring is still sliding after resize");
            const r = ring.getBoundingClientRect();
            // 3px border plus the 12px pulse around the ring box
            if (overlaps({ left: r.left - 15, right: r.right + 15, top: r.top - 15, bottom: r.bottom + 15 })) out.push("card touches the highlight ring");
          }
          if (overlaps(document.querySelector("#toolbar")!.getBoundingClientRect())) out.push("card covers the toolbar");
          if (c.left < 0 || c.top < 0 || c.right > innerWidth || c.bottom > innerHeight) out.push("card is off screen");
          return out;
        });
        for (const f of found) problems.push(`${step} at ${size.width}px: ${f}`);
      }
      if (step === "done") break;
      await card.locator(".tour-primary").click();
    }
    expect(problems).toEqual([]);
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

  test("the lasso, note and text steps complete when she does them", async ({ page }) => {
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
    await expect(card).toHaveAttribute("data-step", "text");
    await page.locator('[data-tour="text"]').click();
    await page.mouse.click(700, 420);
    await page.keyboard.type("a title");
    await page.mouse.click(300, 760);
    await expect(card).toHaveAttribute("data-step", "shapes");
  });
});

test.describe("help guide", () => {
  test("opens with F1, searches, shows where a tool is and lets her try it", async ({ page }) => {
    await page.keyboard.press("F1");
    const manual = page.locator("#manual");
    await expect(manual).toBeVisible();
    await expect(manual.locator(".manual-topic")).toHaveCount(55);
    await manual.locator(".manual-search").fill("copy section");
    await expect(manual.locator('[data-topic="sections"]')).toBeVisible();
    await expect(manual.locator('[data-topic="sections"]')).toContainText("Bring editable copy");
    await manual.locator(".manual-search").fill("PDF pages");
    await expect(manual.locator('[data-topic="pdf-pages"]')).toBeVisible();
    await manual.locator(".manual-search").fill("tidy up");
    await expect(manual.locator('[data-topic="board-tools"]')).toBeVisible();
    await manual.locator(".manual-search").fill("webtoon");
    await expect(manual.locator('[data-topic="panels"]')).toBeVisible();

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
    await page.locator(".main-menu").getByText("Help & updates", { exact: true }).click();
    await page.getByRole("button", { name: /How to use Whitey/ }).click();
    const manual = page.locator("#manual");
    await expect(manual).toBeVisible();
    await manual.locator('[data-topic="shortcuts"] summary').click();
    await expect(manual.locator('[data-topic="shortcuts"] kbd').first()).toBeVisible();
  });
});
