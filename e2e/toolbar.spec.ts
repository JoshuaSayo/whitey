import { expect, test, type Page } from "@playwright/test";

// Phase 3 of "make everything customizable": her own toolbar. On wide screens the
// buttons can be moved, hidden and put on any side (Menu > Customize toolbar, or
// Preferences > Toolbar). On phones the tools sit in a slim dock she picks, with
// + Add and More sheets, an options strip, a selection dock and a fade while drawing.

const settings = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings") ?? "{}"));
const tool = (page: Page) => page.evaluate(() => (window as any).whitey.editor.tool as string);
const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const order = (page: Page) =>
  page.locator("#toolbar [data-tb-item]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.tbItem));

async function open(page: Page, { mobile = false, saved = {} as object } = {}) {
  // The wiggle never settles, so Playwright would wait forever for "stable" buttons.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(
    ([m, s]) => {
      if (sessionStorage.getItem("e2e-seeded")) return;
      sessionStorage.setItem("e2e-seeded", "1");
      if (m) localStorage.setItem("whitey.e2e.mobile", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, ...s }));
    },
    [mobile, saved] as const,
  );
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/New board|Saved/);
}

async function customize(page: Page) {
  await page.click('button[aria-label="Menu"]');
  await page.locator(".main-menu").getByText("Workspace", { exact: true }).click();
  await page.click('.menu-item:has-text("Customize toolbar")');
  await expect(page.locator("#toolbar.customizing")).toBeVisible();
  await expect(page.locator("#tb-customize")).toBeVisible();
}

test.describe("desktop toolbar", () => {
  test("Customize toolbar: tap hides a button, the Menu stays, Done keeps it, and hidden tools still work by key", async ({ page }) => {
    await open(page);
    await customize(page);
    const eraser = page.locator('#toolbar [data-tb-item="eraser"]');
    await eraser.click();
    await expect(eraser).toHaveClass(/is-hidden/);
    await expect(page.locator('#toolbar [data-tb-item="menu"]')).toBeVisible();
    await page.click('#toolbar [data-tb-item="menu"]');
    await expect(page.locator(".toast-msg")).toContainText("The Menu always stays");
    await expect(page.locator('#toolbar [data-tb-item="menu"]')).not.toHaveClass(/is-hidden/);
    // a tap while customizing doesn't use the tool
    await page.click('#toolbar [data-tb-item="text"]');
    expect(await tool(page)).toBe("pen");
    await page.click('#toolbar [data-tb-item="text"]'); // and a second tap brings it back
    await expect(page.locator('#toolbar [data-tb-item="text"]')).not.toHaveClass(/is-hidden/);

    await page.click('[data-tbc="done"]');
    await expect(page.locator("#tb-customize")).toHaveCount(0);
    await expect(eraser).toHaveCount(0);
    await page.mouse.click(640, 400);
    await page.keyboard.press("e");
    expect(await tool(page)).toBe("eraser");
    await expect.poll(async () => (await settings(page)).toolbar?.hidden).toEqual(["eraser"]);

    await page.reload();
    await expect(page.locator(".save-state")).toHaveText(/New board|Saved/);
    await expect(page.locator('#toolbar [data-tb-item="eraser"]')).toHaveCount(0);
    await expect(page.locator('#toolbar [data-tb-item="pen"]')).toBeVisible();
  });

  test("drag a button to a new place, or move the focused one with the arrow keys", async ({ page }) => {
    await open(page);
    await customize(page);
    const text = (await page.locator('#toolbar [data-tb-item="text"]').boundingBox())!;
    const pen = (await page.locator('#toolbar [data-tb-item="pen"]').boundingBox())!;
    await page.mouse.move(text.x + text.width / 2, text.y + text.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) {
      const x = text.x + text.width / 2 + ((pen.x + 4 - (text.x + text.width / 2)) * i) / 12;
      await page.mouse.move(x, pen.y + pen.height / 2);
    }
    await page.mouse.up();
    // Background stays first; the text box lands just before the pen.
    expect((await order(page)).slice(0, 3)).toEqual(["background", "text", "pen"]);
    await expect.poll(async () => (await settings(page)).toolbar?.order?.slice(0, 3)).toEqual(["background", "text", "pen"]);
    // the drag didn't also hide it
    await expect(page.locator('#toolbar [data-tb-item="text"]')).not.toHaveClass(/is-hidden/);

    await page.locator('#toolbar [data-tb-item="text"]').focus();
    await page.keyboard.press("ArrowRight");
    expect((await order(page)).slice(1, 3)).toEqual(["pen", "text"]);
    await page.keyboard.press("Escape");
    await expect(page.locator("#toolbar.customizing")).toHaveCount(0);
  });

  test("the toolbar can sit on any side, and Reset puts it back", async ({ page }) => {
    await open(page);
    await customize(page);
    for (const pos of ["left", "right", "bottom"] as const) {
      await page.click(`#tb-customize [data-pos="${pos}"]`);
      await expect(page.locator("html")).toHaveAttribute("data-toolbar-pos", pos);
      const box = (await page.locator("#toolbar").boundingBox())!;
      if (pos === "bottom") expect(box.y + box.height).toBeGreaterThan(800 - 80);
      else {
        expect(box.height).toBeGreaterThan(box.width);
        if (pos === "left") expect(box.x).toBeLessThan(40);
        else expect(box.x + box.width).toBeGreaterThan(1280 - 40);
      }
      // every button still fits on screen
      for (const b of await page.locator("#toolbar [data-tb-item] button:visible, #toolbar button[data-tb-item]:visible").all()) {
        const r = (await b.boundingBox())!;
        expect(r.y + r.height).toBeLessThanOrEqual(800);
        expect(r.x + r.width).toBeLessThanOrEqual(1280);
      }
    }
    await page.click('#toolbar [data-tb-item="find"]');
    await page.click('[data-tbc="reset"]');
    await expect(page.locator("html")).toHaveAttribute("data-toolbar-pos", "top");
    await expect(page.locator('#toolbar [data-tb-item="find"]')).not.toHaveClass(/is-hidden/);
    await page.click('[data-tbc="done"]');
    await expect.poll(async () => (await settings(page)).toolbar).toBeUndefined();
  });

  test("Preferences > Toolbar shows, hides, reorders and moves the buttons", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+,");
    await page.click('.prefs-nav [data-section="toolbar"]');
    await expect(page.locator('[data-pref="arrange"]')).toBeVisible();
    await expect(page.locator('[data-pref="show-menu"]')).toBeDisabled();
    await expect(page.locator('[data-pref="resetToolbar"]')).toBeDisabled();

    await page.click('[data-pref="show-find"]');
    await expect(page.locator('#toolbar [data-tb-item="find"]')).toHaveCount(0);
    await expect(page.locator('[data-pref="show-find"]')).toHaveAttribute("aria-checked", "false");
    await page.click('.tb-row[data-item="highlighter"] [data-nudge="-1"]');
    expect((await order(page)).slice(1, 3)).toEqual(["highlighter", "pen"]);
    await page.click('[data-pref="pos-bottom"]');
    await expect(page.locator("html")).toHaveAttribute("data-toolbar-pos", "bottom");
    await expect.poll(async () => (await settings(page)).toolbar).toMatchObject({ pos: "bottom", hidden: ["find"] });

    await page.click('[data-pref="resetToolbar"]');
    await expect(page.locator("html")).toHaveAttribute("data-toolbar-pos", "top");
    await expect(page.locator('#toolbar [data-tb-item="find"]')).toBeVisible();
    expect((await order(page)).slice(0, 3)).toEqual(["background", "pen", "highlighter"]);

    // "Customize toolbar" closes Preferences and starts the wiggle
    await page.click('[data-pref="arrange"]');
    await expect(page.locator(".prefs-dlg")).toBeHidden();
    await expect(page.locator("#toolbar.customizing")).toBeVisible();
  });

  test("Hide the toolbar (Ctrl+\\) clears the screen; the corner button, the key or Esc brings them back", async ({ page }) => {
    await open(page);
    await page.mouse.click(640, 400);
    await page.keyboard.press("Control+\\");
    await expect(page.locator("#toolbar")).toBeHidden();
    await expect(page.locator("#focus-exit")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#toolbar")).toBeVisible();
    await expect(page.locator("#focus-exit")).toBeHidden();

    await page.click('button[aria-label="Menu"]');
    await page.locator(".main-menu").getByText("Workspace", { exact: true }).click();
    await page.click('.menu-item:has-text("Hide the toolbar")');
    await expect(page.locator("#toolbar")).toBeHidden();
    await page.click("#focus-exit");
    await expect(page.locator("#toolbar")).toBeVisible();

    await page.keyboard.press("Control+\\");
    await page.keyboard.press("Control+\\");
    await expect(page.locator("#toolbar")).toBeVisible();
  });

  test("Help explains the toolbar and points at a hidden button's way back", async ({ page }) => {
    await open(page, { saved: { toolbar: { hidden: ["layers"] } } });
    await page.keyboard.press("F1");
    const topic = page.locator('[data-topic="toolbar"]');
    await topic.locator("summary").click();
    await expect(topic).toContainText("Customize toolbar");
    await page.locator('[data-topic="layers"] summary').click();
    await page.locator('[data-topic="layers"]').getByRole("button", { name: "Show me where" }).click();
    // Layers is hidden, so the spotlight lands on the Menu (where Layers still is)
    const ring = (await page.locator(".spotlight:visible").boundingBox())!;
    const menu = (await page.locator('#toolbar [data-tb-item="menu"]').boundingBox())!;
    expect(Math.abs(ring.x + ring.width / 2 - (menu.x + menu.width / 2))).toBeLessThan(4);
  });
});

test.describe("phone dock", () => {
  test.use({ viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true });

  test("the dock holds her 5 tools, colors and More; More has the rest", async ({ page }) => {
    await open(page, { mobile: true });
    const dock = page.locator("#toolbar .dock");
    await expect(dock.locator("[data-tb-item]")).toHaveCount(5); // pen, highlighter, eraser, lasso, colors
    await expect(dock.locator(".add-btn")).toBeVisible();
    await expect(dock.locator(".more-btn")).toBeVisible();
    await expect(page.locator('#toolbar [data-tb-item="note"]')).toHaveCount(0);

    await page.click(".more-btn");
    const sheet = page.locator('.popover.sheet[data-sheet="more"]');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator(".sheet-tile")).toHaveText(["Board background", "Fill bucket", "Smudge", "Hand (move around)", "Shapes", "Sticky note", "Text", "Picture"]);
    await sheet.locator('.sheet-tile:has-text("Hand")').click();
    expect(await tool(page)).toBe("hand");
    await expect(sheet).toHaveCount(0);
    await expect(page.locator(".more-btn")).toHaveAttribute("aria-pressed", "true");
    // everything stays on screen and big enough to tap
    for (const b of await dock.locator("button:visible").all()) {
      const r = (await b.boundingBox())!;
      expect(r.x + r.width).toBeLessThanOrEqual(393);
      expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(34);
    }
  });

  test("+ Add puts a sticky note in the middle of the screen, ready to type, and arms the shapes", async ({ page }) => {
    await open(page, { mobile: true });
    await page.click(".add-btn");
    const sheet = page.locator('.popover.sheet[data-sheet="add"]');
    await expect(sheet).toBeVisible();
    // the sheet sits above the dock, so + Add can close it again
    const s = (await sheet.boundingBox())!;
    const add = (await page.locator(".add-btn").boundingBox())!;
    expect(s.y + s.height).toBeLessThanOrEqual(add.y);
    await page.click(".add-btn");
    await expect(sheet).toHaveCount(0);

    await page.click(".add-btn");
    await sheet.getByRole("button", { name: "Sticky note", exact: true }).click();
    const all = await items(page);
    expect(all).toHaveLength(1);
    expect(all[0].type).toBe("note");
    const box = (await page.locator("#note-editor").boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - 393 / 2)).toBeLessThan(30);
    await page.keyboard.type("chapter 3");

    await page.click(".add-btn");
    await sheet.locator('.sheet-tile:has-text("Arrow")').click();
    expect(await tool(page)).toBe("shape");
    expect(await page.evaluate(() => (window as any).whitey.editor.shapeKind)).toBe("arrow");
    await expect.poll(async () => (await items(page))[0].text).toBe("chapter 3");
  });

  test("a second tap on the pen opens the options strip; a selection turns the dock into its actions", async ({ page }) => {
    await open(page, { mobile: true });
    await page.click('#toolbar [data-tb-item="pen"]');
    const strip = page.locator(".popover.options-strip");
    await expect(strip).toBeVisible();
    await expect(strip.locator(".strip-pens")).toBeVisible();
    const r = (await strip.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(393);
    await page.mouse.click(200, 300);
    await expect(strip).toHaveCount(0);

    await page.click(".add-btn");
    await page.getByRole("button", { name: "Sticky note", exact: true }).click();
    await page.keyboard.type("hi");
    await page.evaluate(() => {
      const ed = (window as any).whitey.editor;
      ed.setTool("lasso");
    });
    await page.evaluate(() => {
      const ed = (window as any).whitey.editor;
      ed.select([ed.items[0].id]);
    });
    const bar = page.locator("#contextbar.as-dock");
    await expect(bar).toBeVisible();
    await expect(page.locator("#toolbar .dock")).toBeHidden();
    const done = page.locator("#contextbar .dock-done");
    const d = (await done.boundingBox())!;
    expect(d.x + d.width).toBeLessThanOrEqual(393 + 0.5);
    expect(d.x).toBeGreaterThanOrEqual(0);
    await done.click();
    await expect(bar).toHaveCount(0);
    await expect(page.locator("#toolbar .dock")).toBeVisible();
    expect(await page.evaluate(() => (window as any).whitey.editor.selection.size)).toBe(0);
  });

  test("the dock fades while she draws, and comes back when she lifts", async ({ page }) => {
    await open(page, { mobile: true });
    await page.mouse.move(200, 400);
    await page.mouse.down();
    await page.mouse.move(240, 430);
    await expect(page.locator("html")).toHaveAttribute("data-drawing", "true");
    await page.mouse.move(260, 460);
    await page.mouse.up();
    await expect(page.locator("html")).not.toHaveAttribute("data-drawing", "true");
  });

  test("Change the dock: pick other tools, at most 5, and turn the fade off", async ({ page }) => {
    await open(page, { mobile: true });
    await page.click(".more-btn");
    await page.click('[data-sheet-action="dock"]');
    await expect(page.locator('.prefs-nav [data-section="toolbar"]')).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-pref="arrange"]')).toHaveCount(0);
    await page.click('[data-pref="dock-note"]');
    await expect(page.locator(".tb-full")).toBeVisible();
    await page.click('[data-pref="dock-eraser"]');
    await page.click('[data-pref="dock-note"]');
    await page.click('[data-pref="fade"]');
    await page.click(".prefs-close");
    const dock = page.locator("#toolbar .dock");
    await expect(dock.locator('[data-tb-item="note"]')).toBeVisible();
    await expect(dock.locator('[data-tb-item="eraser"]')).toHaveCount(0);
    await expect.poll(async () => (await settings(page)).toolbar).toMatchObject({ fade: false, dock: ["pen", "highlighter", "lasso", "add", "note"] });

    await page.mouse.move(200, 400);
    await page.mouse.down();
    await page.mouse.move(240, 430);
    await expect(page.locator("html")).not.toHaveAttribute("data-drawing", "true");
    await page.mouse.up();

    await page.click(".more-btn");
    await page.click('[data-sheet-action="focus"]');
    await expect(page.locator("#toolbar")).toBeHidden();
    await page.click("#focus-exit");
    await expect(page.locator("#toolbar")).toBeVisible();
  });
});
