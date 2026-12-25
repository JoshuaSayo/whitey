import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

// v0.1.18: fonts for text boxes. Whitey's four bundled fonts, her own OTF/TTF files
// (e2e/fixtures/test-font.ttf: wide box letters, so its text is easy to tell apart),
// the Font list in the text bar, Preferences > Fonts, board copies and SVG export.

const FONT_PATH = "e2e/fixtures/test-font.ttf";
const FONT_BYTES = readFileSync(FONT_PATH);
const FONT_FILE = `${createHash("sha256").update(FONT_BYTES).digest("hex")}.ttf`;
const FONT_NAME = "Whitey Test Blocks";

const text = (id: string, x: number, y: number, extra: object = {}) => ({
  id,
  type: "text",
  x,
  y,
  w: 360,
  h: 39,
  text: "Chapter one: the river",
  color: "#26262e",
  fontSize: 30,
  ...extra,
});
const doc = (items: object[], version = 6) => ({
  format: "whitey",
  version,
  items,
  view: { x: -640, y: -400, zoom: 1 },
  meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.17" },
});

async function open(page: Page, items: object[] = [], settings: object = {}, opts: { mobile?: boolean; version?: number } = {}) {
  await page.addInitScript(
    ([d, s, mobile]) => {
      if (sessionStorage.getItem("e2e-seeded")) return;
      sessionStorage.setItem("e2e-seeded", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, ...(s as object) }));
      localStorage.setItem("whitey.workspace", JSON.stringify(d));
      if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    },
    [doc(items, opts.version), settings, !!opts.mobile] as const,
  );
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}

const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const settings = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings") ?? "{}"));
const S = (x: number, y: number) => ({ x: x + 640, y: y + 400 });

async function selectText(page: Page, id: string) {
  await page.evaluate((i) => {
    const ed = (window as any).whitey.editor;
    ed.setTool("lasso");
    ed.select([i]);
  }, id);
  await expect(page.locator("#contextbar .font-pick")).toBeVisible();
}

/** Is a CSS font family loaded and ready to draw? */
const fontReady = (page: Page, family: string) => page.evaluate((f) => document.fonts.check(`20px "${f}"`, "Ab"), family);

test("the Font list shows each font in its own letters and changes the selected text", async ({ page }) => {
  await open(page, [text("t1", 0, 0)]);
  await selectText(page, "t1");
  const pick = page.locator("#contextbar .font-pick");
  await expect(pick).toHaveText("Classic");
  await pick.click();
  const menu = page.locator(".popover.font-menu");
  await expect(menu.locator(".font-item")).toHaveText(["Classic", "Lora", "Inter", "JetBrains Mono", "Caveat"]);
  await expect(menu.locator('.font-item[aria-current="true"]')).toHaveText("Classic");
  // Names are drawn in their own font
  await expect(menu.locator('.font-item[data-font="lora"] span').first()).toHaveCSS("font-family", /Whitey Lora/);
  await expect(menu.getByRole("button", { name: "Add a font file…" })).toBeVisible();

  const before = (await items(page))[0];
  await menu.locator('.font-item[data-font="lora"]').click();
  await expect.poll(async () => (await items(page))[0].font).toBe("lora");
  expect(await fontReady(page, "Whitey Lora")).toBe(true);
  await expect(pick).toHaveText("Lora");
  // The box keeps its width and size; only the font changes (one undo step)
  const after = (await items(page))[0];
  expect(after.w).toBe(before.w);
  expect(after.fontSize).toBe(before.fontSize);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => "font" in (await items(page))[0]).toBe(false);
  await page.keyboard.press("Control+y");
  await expect.poll(async () => (await items(page))[0].font).toBe("lora");

  // Typing into it uses the same font
  await page.locator("#contextbar").getByRole("button", { name: "Edit text" }).click();
  await expect(page.locator("#note-editor")).toHaveCSS("font-family", /Whitey Lora/);
  await page.keyboard.press("Escape");

  // Saved with the board, as format 6
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!));
  expect(saved.version).toBe(25);
  expect(saved.items[0].font).toBe("lora");
});

test("her own font file: added from the text bar, used right away, still there after a restart", async ({ page }) => {
  await open(page, [text("t1", 0, 0), text("t2", 0, 100)]);
  await selectText(page, "t1");
  await page.locator("#contextbar .font-pick").click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator(".popover.font-menu").getByRole("button", { name: "Add a font file…" }).click();
  await (await chooser).setFiles(FONT_PATH);
  await expect(page.locator(".toast-msg").last()).toContainText(`Added ${FONT_NAME} to your fonts`);
  await expect.poll(async () => (await items(page))[0]).toMatchObject({ font: FONT_FILE, fontName: FONT_NAME });
  await expect.poll(async () => (await settings(page)).fonts).toEqual([{ file: FONT_FILE, name: FONT_NAME }]);
  await expect(page.locator("#contextbar .font-pick")).toHaveText(FONT_NAME);
  // Her text in the wide test font fits more lines in the same box
  expect((await items(page))[0].h).toBeGreaterThan((await items(page))[1].h);

  // The other text box can pick it from "Your fonts"
  await selectText(page, "t2");
  await page.locator("#contextbar .font-pick").click();
  await expect(page.locator(".popover.font-menu .menu-title")).toHaveText(["Whitey's fonts", "Your fonts"]);
  await page.locator(`.popover.font-menu .font-item[data-font="${FONT_FILE}"]`).click();
  await expect.poll(async () => (await items(page))[1].font).toBe(FONT_FILE);

  // Adding the same file again doesn't make a second copy
  await page.locator("#contextbar .font-pick").click();
  const again = page.waitForEvent("filechooser");
  await page.locator(".popover.font-menu").getByRole("button", { name: "Add a font file…" }).click();
  await (await again).setFiles(FONT_PATH);
  await expect(page.locator(".toast-msg").last()).toContainText(`You already have ${FONT_NAME}`);
  await expect.poll(async () => (await settings(page)).fonts).toHaveLength(1);

  // A file that isn't a font is turned away
  await page.locator("#contextbar .font-pick").click();
  const bad = page.waitForEvent("filechooser");
  await page.locator(".popover.font-menu").getByRole("button", { name: "Add a font file…" }).click();
  await (await bad).setFiles({ name: "notes.ttf", mimeType: "font/ttf", buffer: Buffer.from("this is not a font at all") });
  await expect(page.locator(".toast-msg").last()).toContainText("notes.ttf isn't a font file Whitey can use");

  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const family = `Whitey font ${FONT_FILE.slice(0, 16)}`;
  await expect.poll(() => fontReady(page, family)).toBe(true);
  expect(await page.evaluate((t) => (window as any).whitey.fonts.stackFor(t), (await items(page))[0])).toContain(family);
  await expect(page.locator(".toast-msg", { hasText: "doesn't have" })).toHaveCount(0);
});

test("Preferences > Fonts: samples, the font new text starts in, adding and removing her fonts", async ({ page }) => {
  await open(page, [text("t1", 0, 0)]);
  await page.keyboard.press("Control+,");
  await page.locator('.prefs-nav [data-section="fonts"]').click();
  const pane = page.locator(".prefs-pane");
  await expect(pane.locator('[data-pref-card="builtin-fonts"] .font-label')).toHaveText(["Classic", "Lora", "Inter", "JetBrains Mono", "Caveat"]);
  await expect(pane.locator('.font-row[data-font="caveat"] .font-sample')).toHaveCSS("font-family", /Whitey Caveat/);
  await expect(pane.locator('.font-row[data-font="classic"] [data-pref="defaultFont"]')).toHaveText("New text");
  await expect(pane.locator(".font-empty")).toBeVisible();

  await pane.locator('.font-row[data-font="caveat"] [data-pref="defaultFont"]').click();
  await expect(pane.locator('.font-row[data-font="caveat"] [data-pref="defaultFont"]')).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await settings(page)).textFont).toBe("caveat");

  const chooser = page.waitForEvent("filechooser");
  await pane.locator('[data-pref="addFont"]').click();
  await (await chooser).setFiles(FONT_PATH);
  const mine = pane.locator(`.font-row[data-font="${FONT_FILE}"]`);
  await expect(mine.locator(".font-label")).toHaveText(FONT_NAME);
  await expect(pane.locator(".font-empty")).toHaveCount(0);
  await page.locator(".prefs-close").click();

  // A new text box starts in Caveat
  await page.keyboard.press("t");
  await page.mouse.click(S(0, 200).x, S(0, 200).y);
  await page.keyboard.type("Hi");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await items(page)).find((i) => i.text === "Hi")?.font).toBe("caveat");

  // Her font as the default, then removed (two taps): new text goes back to Classic, old text keeps it
  await page.keyboard.press("Control+,");
  await page.locator('.prefs-nav [data-section="fonts"]').click();
  await mine.locator('[data-pref="defaultFont"]').click();
  await expect.poll(async () => (await settings(page)).textFont).toBe(FONT_FILE);
  await page.locator(".prefs-close").click();
  await page.keyboard.press("t");
  await page.mouse.click(S(0, 300).x, S(0, 300).y);
  await page.keyboard.type("Mine");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await items(page)).find((i) => i.text === "Mine")).toMatchObject({ font: FONT_FILE, fontName: FONT_NAME });

  await page.keyboard.press("Control+,");
  await page.locator('.prefs-nav [data-section="fonts"]').click();
  await mine.locator(".font-remove").click();
  await expect(mine.locator(".font-remove")).toHaveText("Sure? Tap again");
  await mine.locator(".font-remove").click();
  await expect(mine).toHaveCount(0);
  await expect.poll(async () => (await settings(page)).fonts).toBeUndefined();
  expect((await settings(page)).textFont).toBeUndefined();
  await expect(pane.locator('.font-row[data-font="classic"] [data-pref="defaultFont"]')).toHaveText("New text");
  await page.locator(".prefs-close").click();
  const kept = (await items(page)).find((i) => i.text === "Mine");
  expect(kept.font).toBe(FONT_FILE);
  expect(await page.evaluate((t) => (window as any).whitey.fonts.stackFor(t), kept)).toContain("Whitey font");
});

test("a board with a font this device doesn't have says so, and gets the font back once it is added", async ({ page }) => {
  // Another computer's copy of the same font (same name, different file)
  const otherFile = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789.ttf";
  await open(page, [text("t1", 0, 0, { font: otherFile, fontName: FONT_NAME })]);
  const toast = page.locator(".toast-msg", { hasText: "doesn't have" });
  await expect(toast).toContainText(`this device doesn't have: ${FONT_NAME}. It shows in Classic until you add it.`);
  const t = (await items(page))[0];
  expect(await page.evaluate((x) => (window as any).whitey.fonts.stackFor(x), t)).not.toContain("Whitey font");

  const chooser = page.waitForEvent("filechooser");
  await toast.getByRole("button", { name: "Add fonts" }).click();
  await (await chooser).setFiles(FONT_PATH);
  await expect.poll(() => page.evaluate((x) => (window as any).whitey.fonts.stackFor(x), t)).toContain(`Whitey font ${FONT_FILE.slice(0, 16)}`);
  // The text box still remembers its own font file
  expect((await items(page))[0].font).toBe(otherFile);
});

for (const turned of [false, true]) {
  test(`restored font updates live ${turned ? "turned" : "upright"} hit targets and handles without an edit`, async ({page}) => {
    const caption = text("caption", 0, 0, {
      w:200, h:78, text:"IIII IIII IIII IIII IIII IIII", font:FONT_FILE, fontName:FONT_NAME,
      rot:turned ? Math.PI / 2 : 0,
    });
    await open(page,[caption]);
    const before=await items(page);
    await selectText(page,"caption");
    const chooser=page.waitForEvent("filechooser");
    await page.getByRole("button",{name:"Add fonts"}).click();
    await (await chooser).setFiles(FONT_PATH);
    await expect.poll(()=>page.evaluate(f=>(window as any).whitey.fonts.state(f),FONT_FILE)).toBe("ready");
    // The fixture has six 39px lines. At 90° the old local top edge is x=139.
    const box = await page.evaluate(()=>(window as any).whitey.renderer.selectionScreenBox());
    expect(turned ? box.maxX - box.minX : box.maxY - box.minY).toBeCloseTo(6 * 39 + 12);
    expect(turned ? box.maxX : box.minY).toBeCloseTo(turned ? 640 + 139 + 6 : 400 - 6);
    await page.evaluate(()=>(window as any).whitey.editor.clearSelection());
    const part = turned ? S(-72,-10) : S(46,215);
    await page.mouse.click(part.x,part.y);
    await expect(page.locator("#contextbar .font-pick")).toBeVisible();
    expect(await items(page)).toEqual(before);
    expect(await page.evaluate(()=>(window as any).whitey.editor.history.canUndo)).toBe(false);
  });
}

for (const turned of [false, true]) {
  test(`restoring a wider font keeps every line in a ${turned ? "rotated selection" : "whole board"} PNG without editing the board`, async ({ page }) => {
    const caption = text("caption", 0, 0, {
      w: 200, h: 78, text: "IIII IIII IIII IIII IIII IIII", font: FONT_FILE, fontName: FONT_NAME,
      rot: turned ? Math.PI / 2 : 0,
    });
    await open(page, turned ? [caption, text("other", 500, 0)] : [caption]);
    const before = await items(page);
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add fonts" }).click();
    await (await chooser).setFiles(FONT_PATH);
    await expect.poll(() => page.evaluate(f => (window as any).whitey.fonts.state(f), FONT_FILE)).toBe("ready");
    if (turned) await selectText(page, "caption");

    await page.keyboard.press("Control+Shift+E");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export PNG", exact: true }).click();
    const bytes = readFileSync(await (await download).path());
    // Count the actual rows of ink, reading across the image for turned text.
    const bands = await page.evaluate(async ({ png, turned }) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(png)], { type: "image/png" }));
      const canvas = document.createElement("canvas");
      canvas.width = turned ? image.height : image.width;
      canvas.height = turned ? image.width : image.height;
      const ctx = canvas.getContext("2d")!;
      if (turned) ctx.setTransform(0, -1, 1, 0, 0, image.width);
      ctx.drawImage(image, 0, 0);
      image.close();
      const { width, height, data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let lines = 0, inLine = false;
      for (let y = 0; y < height; y++) {
        let ink = false;
        for (let x = 0; x < width; x++) {
          const i = 4 * (y * width + x);
          if (data[i] < 140 && data[i + 3] > 70) { ink = true; break; }
        }
        if (ink && !inLine) lines++;
        inLine = ink;
      }
      return lines;
    }, { png: [...bytes], turned });
    expect(bands).toBe(6);
    expect(await items(page)).toEqual(before);
    expect(await page.evaluate(() => (window as any).whitey.editor.history.canUndo)).toBe(false);
  });
}

test("Save a copy carries her fonts, and opening the copy on a fresh device adds them", async ({ page, browser }) => {
  await open(page, [text("t1", 0, 0)]);
  await selectText(page, "t1");
  await page.locator("#contextbar .font-pick").click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator(".popover.font-menu").getByRole("button", { name: "Add a font file…" }).click();
  await (await chooser).setFiles(FONT_PATH);
  await expect.poll(async () => (await items(page))[0].font).toBe(FONT_FILE);

  await page.evaluate(() => (window as any).whitey.saveCopy());
  await expect(page.locator(".toast-msg").last()).toContainText("Saved a copy as whiteboard.whitey");
  const copy = await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.files")!)["whiteboard.whitey"]);
  const parsed = JSON.parse(copy);
  expect(Object.keys(parsed.fonts)).toEqual([FONT_FILE]);
  expect(Buffer.from(parsed.fonts[FONT_FILE], "base64").equals(FONT_BYTES)).toBe(true);

  // A fresh device (its own storage): no fonts kept, nothing in her list
  const device = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const fresh = await device.newPage();
  await fresh.addInitScript(() => {
    if (!localStorage.getItem("whitey.settings")) localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
  });
  await fresh.goto("/");
  await expect(fresh.locator(".save-state")).toHaveText(/Saved|New board/);
  expect(await fresh.evaluate(() => (window as any).whitey.fonts.library.length)).toBe(0);
  const pick = fresh.waitForEvent("filechooser");
  await fresh.evaluate(() => {
    void (window as any).whitey.openBoard();
  });
  await (await pick).setFiles({ name: "Story.whitey", mimeType: "application/json", buffer: Buffer.from(copy) });
  await expect(fresh.locator(".toast-msg", { hasText: "Opened Story.whitey in a new tab" })).toBeVisible();
  await expect.poll(() => fresh.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings")!).fonts)).toEqual([{ file: FONT_FILE, name: FONT_NAME }]);
  const family = `Whitey font ${FONT_FILE.slice(0, 16)}`;
  await expect.poll(() => fresh.evaluate((f) => document.fonts.check(`20px "${f}"`, "Ab"), family)).toBe(true);
  await expect(fresh.locator(".toast-msg", { hasText: "doesn't have" })).toHaveCount(0);
  await device.close();
});

test("an SVG export carries the fonts its text uses", async ({ page }) => {
  await open(page, [text("t1", 0, 0, { font: "lora" }), text("t2", 0, 100, { font: "caveat", italic: true }), text("t3", 0, 200)]);
  await page.keyboard.press("Control+Shift+E");
  const dlg = page.locator("dialog[open]");
  await dlg.getByRole("radio", { name: "SVG" }).click();
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Export SVG" }).click();
  const svg = readFileSync(await (await download).path(), "utf8");
  expect(svg).toContain("<style>");
  expect(svg.match(/@font-face\{font-family:"Whitey Lora"/g)?.length).toBe(4); // normal + italic, two letter sets each
  expect(svg).toContain('@font-face{font-family:"Whitey Caveat"');
  expect(svg).not.toContain('@font-face{font-family:"Whitey Inter"');
  expect(svg).toContain('font-family="&quot;Whitey Lora&quot;, &quot;Segoe UI&quot;');
  expect(svg).toContain('font-style="italic"');
});

test("text from older boards keeps the font it always had", async ({ page }) => {
  await open(page, [text("t1", 0, 0)], { textFont: "inter" }, { version: 5 });
  expect("font" in (await items(page))[0]).toBe(false);
  await selectText(page, "t1");
  await expect(page.locator("#contextbar .font-pick")).toHaveText("Classic");
  // Pasted text starts in the default font (Inter here)
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData("text/plain", "Pasted words");
    return (window as any).whitey.clipboard.pasteData(dt, null);
  });
  await expect.poll(async () => (await items(page)).find((i) => i.text === "Pasted words")?.font).toBe("inter");
  expect("font" in (await items(page))[0]).toBe(false);
});

test("phone: the Font list in the selection dock", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 851 });
  await open(page, [text("t1", -150, 0, { w: 300 })], {}, { mobile: true });
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.setTool("lasso");
    ed.select(["t1"]);
  });
  const pick = page.locator("#contextbar.as-dock .font-pick");
  await expect(pick).toBeVisible();
  await pick.click();
  const menu = page.locator(".popover.font-menu");
  await expect(menu).toBeVisible();
  const box = await menu.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(393);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  await menu.locator('.font-item[data-font="inter"]').click();
  await expect.poll(async () => (await items(page))[0].font).toBe("inter");
});
