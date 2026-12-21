import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Item } from "../src/model/types";

const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
const read = (p: Page): Promise<Item[]> => p.evaluate(() => (window as any).whitey.editor.items);
const select = (p: Page, id: string) => p.evaluate(id => {
  const ed = (window as any).whitey.editor;
  ed.setTool("lasso");
  ed.revealItems([id]);
  ed.select([id]);
}, id);

async function openDemo(p: Page, title = "Night-Class", touch = false) {
  await p.addInitScript(phone => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
  }, touch);
  await p.goto("/");
  await p.waitForFunction(() => !!(window as any).whitey?.editor);
  const chooser = p.waitForEvent("filechooser");
  await p.evaluate(() => { void (window as any).whitey.openBoard(); });
  const name = "Whitey-" + title + ".whitey";
  await (await chooser).setFiles({ name, mimeType: "application/json", buffer: readFileSync("website/boards/" + name) });
  await p.waitForFunction(() => (window as any).whitey.editor.items.some((x: Item) => x.id === "plan"));
  await select(p, "plan");
}

async function section(p: Page) {
  await p.locator("#contextbar .board-actions").click();
  await p.locator(".menu-item").getByText("Copy section", { exact: true }).click();
  await expect(p.locator(".section-review canvas")).toBeVisible();
}

test("Night Class offers just the direct destinations and never changes the original while reviewing", async ({ page }) => {
  await openDemo(page);
  const source = await read(page);
  await section(page);
  const summary = page.locator(".section-review [role=status]");
  await expect(summary).toContainText("13 items");
  for (const [name, count] of [["Telescope view", 15], ["Draw the rings", 49], ["Look side-on", 75]] as const) {
    const box = page.getByRole("checkbox", { name: new RegExp(name) });
    await expect(box).not.toBeChecked();
    await box.check();
    await expect(summary).toContainText(count + " items");
  }
  await expect(summary).toContainText("3 links kept");
  await button(page, "Cancel").click();
  expect(await read(page)).toEqual(source);
});

function verifyLinks(items: Item[], count: number) {
  const frames = new Set(items.filter(i => i.type === "shape" && i.frame).map(i => i.id));
  const linked = items.filter(i => i.jump);
  expect(linked).toHaveLength(count);
  for (const item of linked) {
    expect(item.jump!.board).toBeUndefined();
    expect(item.jump!.kind).toBe("frame");
    expect(frames.has(item.jump!.id)).toBe(true);
  }
}

test("the first arrow or click positions a copy before the browser delivers its initial resize", async ({ page: p }) => {
  await openDemo(p);
  const before = await read(p);
  await section(p);
  await p.getByRole("checkbox", { name: /Telescope view/ }).check();
  // Keep the controls visible, but hold the two notifications that arrive after showModal.
  await p.evaluate(() => {
    const observe = ResizeObserver.prototype.observe;
    ResizeObserver.prototype.observe = function (target, options) {
      if (!target.matches(".placement-stage, .placement-controls")) observe.call(this, target, options);
    };
  });
  await button(p, "Place on board").click();
  const stage = p.locator(".placement-stage");
  await stage.press("ArrowDown");
  await expect(button(p, "Place copy")).toBeEnabled();
  await stage.press("Enter");
  await expect(stage).toBeHidden();
  const items = await read(p);
  expect(items.slice(0, before.length)).toEqual(before);
  expect(items.slice(before.length)).toHaveLength(15);
  verifyLinks(items.slice(before.length), 1);

  await p.keyboard.press("Control+z");
  await select(p, "plan");
  await section(p);
  await button(p, "Place on board").click();
  await stage.click({ position: { x: 210, y: 330 } });
  await expect(button(p, "Place copy")).toBeEnabled();
  await stage.press("Escape");
  await expect(stage).toBeHidden();
  expect(await read(p)).toEqual(before);
});

test("a borrowed frame stays editable, linked only to its own copies, with one undo step", async ({ page: p }) => {
  await openDemo(p);
  const source = await read(p);
  const view = () => p.evaluate(() => (window as any).whitey.editor.view);
  const before = await view();
  await section(p);
  await button(p, "Place on board").click();
  const stage = p.locator(".placement-stage");
  await expect(stage).toBeVisible();
  await stage.press("ArrowLeft");
  await stage.press("Escape");
  await expect(stage).toBeHidden();
  expect(await read(p)).toEqual(source);
  await expect.poll(view).toEqual(before);
  await section(p);
  await p.getByRole("checkbox", { name: /Telescope view/ }).check();
  await button(p, "Place on board").click();
  await stage.press("ArrowDown");
  expect(await read(p)).toEqual(source);
  await stage.press("Enter");
  await expect(stage).toBeHidden();
  const result = await read(p);
  expect(result.slice(0, source.length)).toEqual(source);
  const copy = result.slice(source.length);
  expect(copy).toHaveLength(15);
  verifyLinks(copy, 1);
  const slides = (items: Item[]) => items.filter(i => i.type === "shape" && i.frame)
    .map(i => i.type === "shape" ? i.frameOrder : undefined);
  const last = Math.max(...slides(source).map(n => n ?? -1));
  expect(slides(copy).every(n => n !== undefined && n > last)).toBe(true);
  expect(copy.filter(i => i.type === "note")).toHaveLength(3);
  await p.keyboard.press("Control+z");
  expect(await read(p)).toEqual(source);
  await p.keyboard.press("Control+y");
  expect(await read(p)).toEqual(result);
});

test("My Stuff keeps the reviewed links after reload and finds space for the next copy", async ({ page: p }) => {
  await openDemo(p);
  await p.locator("#contextbar").getByText("My Stuff", { exact: true }).click();
  await p.getByLabel("Item name").fill("Stargazing");
  await button(p, "Save selection").click();
  for (const name of [/Telescope view/, /Draw the rings/, /Look side-on/])
    await p.getByRole("checkbox", { name }).check();
  await button(p, "Save to My Stuff").click();
  await expect(button(p, "Place Stargazing")).toBeVisible();
  await button(p, "Close comic tools").click();
  await p.evaluate(async () => (window as any).whitey.newBlankBoard());
  await p.reload();
  await p.waitForFunction(() => (window as any).whitey?.editor.items.length === 0);
  await p.evaluate(() => (window as any).whitey.editor.setView({ x: -200, y: -200, zoom: 0.14 }));
  for (const n of [1, 2]) {
    await p.evaluate(() => (window as any).whitey.comics("library"));
    await button(p, "Place Stargazing").click();
    await expect(button(p, "Place copy")).toBeEnabled();
    await button(p, "Place copy").click();
    const items = await read(p);
    expect(items).toHaveLength(n * 75);
    verifyLinks(items.slice(-75), 3);
    expect(items.slice(-75).filter(i => i.type === "stroke")).toHaveLength(58);
  }
  const all = await read(p);
  const { bboxIntersects, itemsBBox } = await import("../src/model/geometry");
  expect(bboxIntersects(itemsBBox(all.slice(0, 75)), itemsBBox(all.slice(75)))).toBe(false);
  await expect(p.locator(".save-state")).toHaveText(/Saved/);
  await p.reload();
  await p.waitForFunction(() => (window as any).whitey?.editor.items.length === 150);
  const later = await read(p);
  verifyLinks(later.slice(0, 75), 3);
  verifyLinks(later.slice(75), 3);
  const link = later.find(i => i.jump)!;
  await p.evaluate(id => (window as any).whitey.ui.followBoardLink(id), link.id);
  await expect(p.getByText(/Destination missing/)).toHaveCount(0);
});

test("hand off the visible section only, verify the file and reopen it independently", async ({ page: p }) => {
  await openDemo(p);
  const source = await read(p);
  await button(p, "Menu").click();
  await p.locator(".main-menu").getByText("Boards & backups", { exact: true }).click();
  await p.locator(".main-menu").getByText("Device handoff", { exact: true }).click();
  await expect(p.locator(".handoff-board")).toContainText("136 items");
  await button(p, "Selection").click();
  await button(p, "Cancel").click();
  await button(p, "Selection").click();
  await p.getByRole("checkbox", { name: /Telescope view/ }).check();
  await button(p, "Use selection").click();
  await expect(p.locator(".handoff-board")).toContainText("15 items · 4 pictures");
  await expect(p.locator(".handoff [role=status]")).toContainText(/Checked · .+ [KM]?B/);
  const down = p.waitForEvent("download");
  await button(p, "Save a handoff").click();
  const file = await down;
  const bytes = readFileSync(await file.path());
  const doc = JSON.parse(bytes.toString("utf8"));
  expect(doc.items).toHaveLength(15);
  verifyLinks(doc.items, 1);
  expect(doc.spots ?? []).toHaveLength(0);
  const expected = source.filter(i => i.frameId === "plan" || i.frameId === "source")
    .map(i => i.type === "image" ? i.src : i.type === "note" ? i.photo : undefined).filter(Boolean);
  expect(Object.keys(doc.assets).sort()).toEqual(expected.sort());
  expect(doc.items.every((i: Item) => !source.some(a => a.id === i.id))).toBe(true);
  expect(file.suggestedFilename()).not.toContain("Night-Class");
  await button(p, "Done").click();
  expect(await read(p)).toEqual(source);
  const chooser = p.waitForEvent("filechooser");
  await p.evaluate(() => { void (window as any).whitey.openBoard(); });
  await (await chooser).setFiles({ name: file.suggestedFilename(), mimeType: "application/json", buffer: bytes });
  await button(p, "Open in new tab").click();
  await p.waitForFunction(() => (window as any).whitey.editor.items.length === 15);
  verifyLinks(await read(p), 1);
  await p.reload();
  await p.waitForFunction(() => (window as any).whitey?.editor.items.length === 15);
  verifyLinks(await read(p), 1);
});

test("a loose stroke is optional, attached ink beyond the border travels, hidden work stays private", async ({ page: p }) => {
  await openDemo(p, "Paper-Flight");
  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    const s = { type: "stroke", color: "#282335", width: 5, pressure: false, points: [700, 1090, .5, 810, 1160, .5] };
    // New strokes inside a frame attach automatically. Move an existing loose mark across its border.
    ed.commit([...ed.items, { ...s, id: "loose", points: [-60, 1090, .5, -80, 1160, .5] },
      { ...s, id: "joined", frameId: "plan", points: [-60, 1320, .5, -100, 1230, .5] },
      { ...s, id: "private", frameId: "plan", hidden: true }], "Seed section");
    ed.commit(ed.items.map((i: Item) => i.id === "loose" ? { ...i, points: s.points } : i), "Move ink");
    ed.select(["plan"]);
  });
  const before = await read(p);
  await section(p);
  const review = p.locator(".section-review");
  await expect(review).toContainText("14 items");
  await expect(review).toContainText("1 hidden item");
  await expect(review).toContainText("outside the frame");
  const preview = review.locator("canvas");
  await preview.press("Space");
  await expect(p.getByRole("checkbox", { name: "Include loose ink" })).toBeChecked();
  await preview.press("Space");
  await expect(review).toContainText("14 items");
  await p.getByRole("checkbox", { name: "Include loose ink" }).check();
  await expect(review).toContainText("15 items");
  await button(p, "Place on board").click();
  await p.locator(".placement-stage").press("ArrowDown");
  await button(p, "Place copy").click();
  const after = await read(p);
  expect(after.slice(0, before.length)).toEqual(before);
  const added = after.slice(before.length);
  expect(added).toHaveLength(15);
  const frame = added.find(i => i.type === "shape" && i.frame)!;
  const strokes = added.filter(i => i.type === "stroke");
  expect(strokes).toHaveLength(6);
  expect(strokes.every(s => s.frameId === frame.id && !s.hidden)).toBe(true);
  const arrows = added.filter(i => i.type === "shape" && i.connector);
  expect(arrows).toHaveLength(3);
  for (const i of arrows) if (i.type === "shape") {
    expect(added.some(a => a.id === i.connector!.to)).toBe(true);
    expect(added.some(a => a.id === i.connector!.from)).toBe(true);
  }
});

test.describe("phone and tablet", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 600 } });
  test("review and position work on touch through rotation without committing early", async ({ page: p }) => {
    await openDemo(p, "Night-Class", true);
    const before = await read(p);
    await section(p);
    const review = p.locator(".section-review");
    await p.getByRole("checkbox", { name: /Telescope view/ }).tap();
    for (const [width, height] of [[320, 600], [640, 320], [390, 844], [820, 640]]) {
      await p.setViewportSize({ width, height });
      await expect(review.locator("canvas")).toBeInViewport();
      await expect(button(p, "Place on board")).toBeInViewport({ ratio: 1 });
      await expect(p.getByRole("checkbox", { name: /Telescope view/ })).toBeInViewport({ ratio: 1 });
      expect(await review.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      if (process.env.WHITEY_QA) await p.screenshot({ path: process.env.WHITEY_QA + "/review-" + width + ".png" });
    }
    await p.setViewportSize({ width: 320, height: 600 });
    await button(p, "Place on board").tap();
    const stage = p.locator(".placement-stage");
    await expect(stage.locator("canvas")).toBeVisible();
    await p.touchscreen.tap(115, 227);
    await expect(button(p, "Place copy")).toBeEnabled();
    await p.setViewportSize({ width: 640, height: 320 });
    await p.touchscreen.tap(380, 126);
    await expect(button(p, "Place copy")).toBeInViewport({ ratio: 1 });
    if (process.env.WHITEY_QA) await p.screenshot({ path: process.env.WHITEY_QA + "/place-640.png" });
    expect(await read(p)).toEqual(before);
    await button(p, "Place copy").tap();
    const result = await read(p);
    expect(result).toHaveLength(before.length + 15);
    verifyLinks(result.slice(-15), 1);
    await p.keyboard.press("Control+z");
    expect(await read(p)).toEqual(before);
  });
});

test("My Stuff protects its own pictures and excludes hidden layers in legacy saves", async ({ page: p }) => {
  await openDemo(p);
  const source = await read(p);
  const pictures = source.filter(i => i.frameId === "plan" && i.type === "note").map(i => i.type === "note" && i.photo);
  expect(pictures).toHaveLength(3);
  await p.locator("#contextbar").getByText("My Stuff", { exact: true }).click();
  await p.getByLabel("Item name").fill("Notebook");
  await button(p, "Save selection").click();
  await button(p, "Save to My Stuff").click();
  await expect(button(p, "Place Notebook")).toBeVisible();
  await p.evaluate(async () => {
    // Simulate an older entry with a hidden child that never appeared on its thumbnail.
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("whitey-comics", 1);
      req.onsuccess = () => {
        const tx = req.result.transaction("library", "readwrite");
        const store = tx.objectStore("library");
        const all = store.getAll();
        all.onsuccess = () => {
          const [row] = all.result;
          const clip = JSON.parse(row.clip);
          clip.items.push({ ...clip.items.find((i: Item) => i.type === "note"),
            id: "private", hidden: true, text: "Private note" });
          store.put({ ...row, clip: JSON.stringify(clip) });
        };
        tx.oncomplete = () => { req.result.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
    });
    // Keep only the library in this disposable browser profile. No source tabs or backups.
    localStorage.clear();
  });
  await p.reload();
  await p.waitForFunction(() => (window as any).whitey?.editor.items.length === 0);
  const names = await p.evaluate(async () => (await (window as any).whitey.reviewFiles()).map((x: any) => x.name));
  expect.soft(names).toHaveLength(2);
  expect.soft(names.filter((name: string) => pictures.includes(name))).toEqual([]);
  await p.evaluate(() => (window as any).whitey.comics("library"));
  await button(p, "Place Notebook").click();
  await button(p, "Place copy").click();
  const result = await read(p);
  expect(result.some(i => i.hidden)).toBe(false);
  expect(result).toHaveLength(13);
});

async function checkOversizedPlacement(p: Page, wrapped = false) {
  await p.setViewportSize(wrapped ? { width: 481, height: 760 } : { width: 320, height: 600 });
  await openDemo(p);
  if (wrapped) {
    // Force a second line regardless of the system font on the test runner.
    await p.addStyleTag({ content: "#placement-hint { font-size: 16px; max-width: 160px }" });
  }
  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.commit(ed.items.map((i: Item) => i.id === "plan" ? { ...i, x2: 18000, y2: 18000 } : i), "Enlarge");
    ed.select(["plan"]);
  });
  await section(p);
  // The first hint used to resize the controls and shift the preview under the user's finger.
  const tops = await button(p, "Place on board").evaluate(async trigger => {
    (trigger as HTMLButtonElement).click();
    const positions: number[] = [];
    for (let frame = 0; frame < 30 && positions.length < 3; frame++) {
      await new Promise<number>(requestAnimationFrame);
      const preview = document.querySelector<HTMLCanvasElement>(".placement-stage canvas");
      if (preview?.style.transform) positions.push(preview.getBoundingClientRect().top);
    }
    return positions;
  });
  expect(tops).toHaveLength(3);
  expect(new Set(tops).size).toBe(1);
  const stage = p.locator(".placement-stage");
  const hint = p.locator("#placement-hint");
  await expect(hint).toHaveText("Too big to fit. Tap or use arrows.");
  await expect(stage).toHaveAccessibleDescription("Too big to fit. Tap or use arrows.");
  if (wrapped) {
    expect(await hint.evaluate(el => el.clientHeight > parseFloat(getComputedStyle(el).lineHeight) * 1.5)).toBe(true);
  }
  await expect(button(p, "Place copy")).toBeDisabled();
  const pos = () => stage.locator("canvas").evaluate(el => el.getBoundingClientRect().x);
  const x = await pos();
  await stage.press("ArrowRight");
  expect(await pos()).toBeGreaterThan(x);
  await button(p, "Place copy").click();
  expect(await read(p)).toHaveLength(149);
}

test("a section larger than the minimum zoom still moves when the user chooses a spot", async ({ page }) => {
  await checkOversizedPlacement(page);
});

test("a wrapped positioning hint keeps the oversized copy still", async ({ page }) => {
  await checkOversizedPlacement(page, true);
});
