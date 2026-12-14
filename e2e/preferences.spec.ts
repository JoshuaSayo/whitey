import { expect, test, type Page } from "@playwright/test";

// Preferences (Menu > Preferences, Ctrl+,): the keyboard shortcuts editor and the
// saving choices, on the desktop layout and the Android one.

const settings = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings") ?? "{}"));
const tool = (page: Page) => page.evaluate(() => (window as any).whitey.editor.tool as string);

async function open(page: Page, { mobile = false, saved = {} as object } = {}) {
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

async function openShortcuts(page: Page) {
  await page.keyboard.press("Control+,");
  await expect(page.locator(".prefs-dlg")).toBeVisible();
  await page.click('.prefs-nav [data-section="keys"]');
  await expect(page.locator(".keys-list")).toBeVisible();
}

const caps = (page: Page, action: string) => page.locator(`.key-row[data-action="${action}"] .keycap`);

test("Menu opens Preferences, and Esc closes it", async ({ page }) => {
  await open(page);
  await page.click('button[aria-label="Menu"]');
  await page.locator(".main-menu").getByText("Workspace", { exact: true }).click();
  await page.click('.menu-item:has-text("Preferences")');
  await expect(page.locator(".prefs-dlg")).toBeVisible();
  await expect(page.locator(".prefs-nav button")).toHaveText(["General", "Pen and buttons", "Colors", "Fonts", "Toolbar", "Saving", "Keyboard shortcuts"]);
  await page.keyboard.press("Escape");
  await expect(page.locator(".prefs-dlg")).toBeHidden();
});

test("rebinds a tool by pressing new keys, and it works and is kept", async ({ page }) => {
  await open(page);
  await openShortcuts(page);
  await caps(page, "pen").first().click();
  await expect(page.locator(".keycap.listening")).toBeVisible();
  await page.keyboard.press("q");
  await expect(caps(page, "pen")).toHaveText(["Q×"]);
  await expect(page.locator('.key-row[data-action="pen"]')).toHaveClass(/changed/);
  await expect(page.locator(".keys-count")).toHaveText("1 changed");
  await page.keyboard.press("Escape");
  await expect(page.locator(".prefs-dlg")).toBeHidden();

  await page.keyboard.press("h");
  expect(await tool(page)).toBe("hand");
  await page.keyboard.press("q");
  expect(await tool(page)).toBe("pen");
  // P is free now.
  await page.keyboard.press("h");
  await page.keyboard.press("p");
  expect(await tool(page)).toBe("hand");

  // The tooltip shows her key.
  await page.hover('[data-tour="pen"]');
  await expect(page.locator("#tooltip kbd")).toHaveText("Q");

  await expect.poll(async () => (await settings(page)).keybinds).toEqual({ pen: ["Q"] });
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/New board|Saved/);
  await page.keyboard.press("h");
  await page.keyboard.press("q");
  expect(await tool(page)).toBe("pen");
});

test("asks before taking another action's key: swap, use it here, or cancel", async ({ page }) => {
  await open(page);
  await openShortcuts(page);

  await caps(page, "pen").first().click();
  await page.keyboard.press("e");
  const bubble = page.locator(".key-bubble.clash");
  await expect(bubble).toContainText("E is already the key for Eraser");
  await expect(page.locator('.key-row[data-action="eraser"]')).toHaveClass(/is-other/);
  await page.click('[data-pref="cancelClash"]');
  await expect(bubble).toBeHidden();
  await expect(caps(page, "pen")).toHaveText(["P×"]);

  await caps(page, "pen").first().click();
  await page.keyboard.press("e");
  await page.click('[data-pref="swap"]');
  await expect(caps(page, "pen")).toHaveText(["E×"]);
  await expect(caps(page, "eraser")).toHaveText(["P×"]);

  // Adding a second key: nothing to swap, so it offers to take it.
  await page.click('.key-row[data-action="text"] .key-add');
  await page.keyboard.press("n");
  await expect(page.locator('[data-pref="swap"]')).toHaveCount(0);
  await page.click('[data-pref="steal"]');
  await expect(caps(page, "text")).toHaveText(["T×", "N×"]);
  await expect(page.locator('.key-row[data-action="note"] .keycap')).toHaveCount(0);

  await page.keyboard.press("Escape");
  await page.keyboard.press("p");
  expect(await tool(page)).toBe("eraser");
  await page.keyboard.press("n");
  expect(await tool(page)).toBe("text");
});

test("won't take keys Whitey needs, and Esc only stops listening", async ({ page }) => {
  await open(page);
  await openShortcuts(page);
  await caps(page, "pen").first().click();
  await page.keyboard.press("Control+v");
  await expect(page.locator(".key-bubble.oops")).toContainText("copy and paste");
  await expect(page.locator(".keycap.listening")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".keycap.listening")).toHaveCount(0);
  await expect(page.locator(".prefs-dlg")).toBeVisible();
  await expect(caps(page, "pen")).toHaveText(["P×"]);
  await expect(page.locator(".keys-fixed")).toContainText("Copy / Cut / Paste");
});

test("removes a key, resets one action, and resets them all", async ({ page }) => {
  await open(page);
  await openShortcuts(page);
  await caps(page, "delete").nth(1).hover();
  await page.click('.key-row[data-action="delete"] .keycap >> nth=1 >> .keycap-x');
  await expect(caps(page, "delete")).toHaveText(["Delete×"]);
  await page.click('.key-row[data-action="delete"] .key-reset');
  await expect(caps(page, "delete")).toHaveText(["Delete×", "Backspace×"]);

  await caps(page, "undo").first().click();
  await page.keyboard.press("Control+u");
  await expect(caps(page, "undo")).toHaveText(["Ctrl+U×"]);
  await page.fill(".keys-search", "undo");
  await expect(page.locator(".key-row")).toHaveCount(1);
  await page.fill(".keys-search", "");
  await page.click('[data-pref="resetKeys"]');
  await expect(caps(page, "undo")).toHaveText(["Ctrl+Z×"]);
  await expect(page.locator(".keys-count")).toBeHidden();
  await expect.poll(async () => (await settings(page)).keybinds).toBeUndefined();
});

test("Help lists her keys", async ({ page }) => {
  await open(page, { saved: { keybinds: { find: ["Ctrl+K"] } } });
  await page.keyboard.press("F1");
  await page.fill(".manual-search", "find on board");
  await expect(page.locator('[data-topic="shortcuts"]')).toContainText("Ctrl+K");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await expect(page.locator("#find-bar")).toBeVisible();
});

test("saving only when asked shows it is not saved yet, until Save now", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Control+,");
  await page.click('.prefs-nav [data-section="saving"]');
  await expect(page.locator('[data-pref="autosave-instant"]')).toHaveAttribute("aria-checked", "true");
  await page.click('[data-pref="autosave-manual"]');
  await expect(page.locator(".pref-warn")).toBeVisible();
  await page.click('[data-pref="backup-30"]');
  await expect(page.locator('[data-pref="backup-30"]')).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");

  const before = await page.evaluate(() => localStorage.getItem("whitey.workspace"));
  await page.mouse.move(400, 400);
  await page.mouse.down();
  for (let x = 420; x <= 600; x += 30) await page.mouse.move(x, 400, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator(".save-state")).toHaveText(/Not saved yet \(Ctrl\+S\)/);
  await page.waitForTimeout(6000);
  expect(await page.evaluate(() => localStorage.getItem("whitey.workspace"))).toBe(before);
  await page.keyboard.press("Control+s");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  expect(await page.evaluate(() => localStorage.getItem("whitey.workspace"))).not.toBe(before);
  await expect.poll(async () => settings(page)).toMatchObject({ autosave: "manual", backupMinutes: 30 });
});

test("bad saved preferences fall back to the defaults", async ({ page }) => {
  await open(page, { saved: { keybinds: { pen: ["Escape", 7], bogus: ["Q"] }, autosave: "hourly", backupMinutes: 2 } });
  await page.keyboard.press("p");
  expect(await tool(page)).toBe("pen");
  await page.keyboard.press("Control+,");
  await page.click('.prefs-nav [data-section="saving"]');
  await expect(page.locator('[data-pref="autosave-instant"]')).toHaveAttribute("aria-checked", "true");
  await expect(page.locator('[data-pref="backup-10"]')).toHaveAttribute("aria-checked", "true");
});

test("on Android, Preferences has no keyboard section", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, { mobile: true });
  await page.click('button[aria-label="Menu"]');
  await page.locator(".main-menu").getByText("Workspace", { exact: true }).click();
  await page.click('.menu-item:has-text("Preferences")');
  await expect(page.locator(".prefs-nav button")).toHaveText(["General", "Pen and buttons", "Colors", "Fonts", "Toolbar", "Saving"]);
  await expect(page.locator('[data-pref="finger"]')).toBeVisible();
});

test("the mouse wheel can zoom instead of scroll, and Ctrl+wheel then scrolls", async ({ page }) => {
  const view = () => page.evaluate(() => ({ ...(window as any).whitey.editor.view }) as { x: number; y: number; zoom: number });
  await open(page);
  await openShortcuts(page);
  const card = page.locator('[data-pref-card="wheel"]');
  await expect(card.locator('[data-pref="wheel-scroll"]')).toHaveAttribute("aria-checked", "true");
  await expect(card.locator(".pref-hint")).toContainText("Hold Ctrl and turn the wheel to zoom");

  await card.locator('[data-pref="wheel-zoom"]').click();
  await expect(card.locator('[data-pref="wheel-zoom"]')).toHaveAttribute("aria-checked", "true");
  await expect(card.locator(".pref-hint")).toContainText("Hold Ctrl and turn the wheel to scroll");
  await expect.poll(async () => (await settings(page)).wheel).toBe("zoom");
  await page.keyboard.press("Escape");

  // The wheel on its own zooms around the cursor.
  await page.mouse.move(450, 330);
  let before = await view();
  await page.mouse.wheel(0, -400);
  await expect.poll(async () => (await view()).zoom).toBeGreaterThan(before.zoom * 1.5);

  // Ctrl+wheel moves the board up and down and keeps the zoom.
  before = await view();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, 200);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await view()).y).not.toBe(before.y);
  expect((await view()).zoom).toBeCloseTo(before.zoom, 5);

  // The choice is kept after a restart.
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/New board|Saved/);
  before = await view();
  await page.mouse.move(450, 330);
  await page.mouse.wheel(0, 300);
  await expect.poll(async () => (await view()).zoom).toBeLessThan(before.zoom);

  // Back to scrolling: the plain wheel moves the board again.
  await openShortcuts(page);
  await page.locator('[data-pref="wheel-scroll"]').click();
  await page.keyboard.press("Escape");
  before = await view();
  await page.mouse.wheel(0, 200);
  await expect.poll(async () => (await view()).y).not.toBe(before.y);
  expect((await view()).zoom).toBeCloseTo(before.zoom, 5);
  await expect.poll(async () => (await settings(page)).wheel).toBeUndefined();
});

test("a mouse side button can be a shortcut: set it by pressing it, and it runs the action", async ({ page }) => {
  const items = () => page.evaluate(() => (window as any).whitey.editor.items.length as number);
  // Chromium reports the back button as button 3 and forward as button 4.
  const side = (button: 3 | 4, opts: { at?: [number, number]; ctrl?: boolean } = {}) =>
    page.evaluate(
      ([b, at, ctrl]) => {
        const [x, y] = at ?? [500, 500];
        const target = document.elementFromPoint(x, y) ?? document.body;
        const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: b, pointerType: "mouse", pointerId: 1, isPrimary: true, ctrlKey: ctrl };
        const down = new PointerEvent("pointerdown", { ...init, buttons: b === 3 ? 8 : 16 });
        target.dispatchEvent(down);
        const up = new PointerEvent("pointerup", { ...init, buttons: 0 });
        target.dispatchEvent(up);
        return down.defaultPrevented && up.defaultPrevented;
      },
      [button, opts.at ?? null, opts.ctrl ?? false] as const,
    );

  await open(page);
  await openShortcuts(page);
  await expect(page.locator(".keys-sub")).toContainText("a side button on your mouse");
  await page.locator('.key-row[data-action="undo"] .key-add').click();
  await expect(page.locator(".keycap.listening")).toBeVisible();
  await side(3);
  await expect(caps(page, "undo")).toHaveText(["Ctrl+Z×", "Mouse back×"]);
  // Ctrl + forward goes to Redo.
  await page.locator('.key-row[data-action="redo"] .keycap').first().click();
  await side(4, { ctrl: true });
  await expect(caps(page, "redo")).toHaveText(["Ctrl+Mouse forward×", "Ctrl+Shift+Z×"]);
  await expect.poll(async () => (await settings(page)).keybinds).toEqual({ undo: ["Ctrl+Z", "Mouse4"], redo: ["Ctrl+Mouse5", "Ctrl+Shift+Z"] });
  await page.keyboard.press("Escape");
  await expect(page.locator(".prefs-dlg")).toBeHidden();

  // Draw a line, then the back button undoes it and Ctrl + forward brings it back.
  await page.mouse.move(400, 400);
  await page.mouse.down();
  for (let x = 420; x <= 600; x += 30) await page.mouse.move(x, 400, { steps: 3 });
  await page.mouse.up();
  expect(await items()).toBe(1);
  const view = await page.evaluate(() => ({ ...(window as any).whitey.editor.view }));
  expect(await side(3)).toBe(true); // the browser's own Back is stopped
  await expect.poll(items).toBe(0);
  await side(4, { ctrl: true });
  await expect.poll(items).toBe(1);
  // A side button never moves the board, even with the hand tool.
  await page.keyboard.press("h");
  await side(4);
  expect(await page.evaluate(() => ({ ...(window as any).whitey.editor.view }))).toEqual(view);
  expect(await page.evaluate(() => location.pathname)).toBe("/");

  // Help lists the mouse buttons with the keys.
  await page.keyboard.press("F1");
  const list = page.locator('details[data-topic="shortcuts"] .shortcut-grid');
  await expect(list).toContainText("Mouse back");
  await expect(list).toContainText("Ctrl+Mouse forward");
});
