import { expect, test, type Page } from "@playwright/test";

// v0.1.14: palettes (Preferences > Colors), the palette switcher, dashed lines,
// opacity, the eyedropper, start colors for notes and the highlighter, and
// recoloring a selection (notes get a soft version). Real editor in Chromium.

const ink = (id: string, x: number, y: number, color = "#26262e") => ({
  id,
  type: "stroke",
  color,
  width: 6,
  pressure: false,
  points: [x, y, 0.5, x + 60, y, 0.5, x + 120, y, 0.5],
});
const note = (id: string, x: number, y: number, color = "lemon") => ({ id, type: "note", x, y, w: 200, h: 120, text: "Plot twist", color, fontSize: 18 });
const doc = (items: object[], version = 5) => ({
  format: "whitey",
  version,
  items,
  view: { x: -640, y: -400, zoom: 1 },
  meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.13" },
});
const PASTEL = ["#6e6577", "#f19bb0", "#f7b98f", "#f3d77a", "#a9d99a", "#8fd0c8", "#9dbdf0", "#c3a9ec"];
const WHITEY = ["#26262e", "#d9435a", "#ee8427", "#d9a514", "#3b9a5e", "#2e7bd6", "#7b5bd5", "#8a8f99"];

async function open(page: Page, { items = [] as object[], settings = {} as object, version = 5, mobile = false } = {}) {
  await page.addInitScript(
    ([d, s, m]) => {
      if (sessionStorage.getItem("e2e-seeded")) return;
      sessionStorage.setItem("e2e-seeded", "1");
      if (m) localStorage.setItem("whitey.e2e.mobile", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, ...(s as object) }));
      localStorage.setItem("whitey.workspace", JSON.stringify(d));
    },
    [doc(items, version), settings, mobile] as const,
  );
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}

const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const editor = (page: Page, key: string) => page.evaluate((k) => (window as any).whitey.editor[k], key);
const settings = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings") ?? "{}"));
const savedDoc = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace") ?? "null"));
const toolbarColors = (page: Page) => page.locator("#palette-inline .swatches [data-color]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.color));
/** Board point → screen point (the board starts with (-640, -400) at the top left, zoom 1). */
const S = (x: number, y: number) => ({ x: x + 640, y: y + 400 });

async function draw(page: Page, x: number, y: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(x + i * 10, y + Math.sin(i / 3) * 20);
  await page.mouse.up();
}

async function openColors(page: Page) {
  await page.keyboard.press("Control+,");
  await page.click('.prefs-nav [data-section="colors"]');
  await expect(page.locator(".pal-editor")).toBeVisible();
}

test.describe("palettes", () => {
  test("adds a palette from a theme, names it, and the toolbar uses it (kept after a restart)", async ({ page }) => {
    await open(page);
    expect(await toolbarColors(page)).toEqual(WHITEY);
    await openColors(page);
    await page.click('[data-pref="addPalette"]');
    await page.click('.pal-choice[data-start="pastel"]');
    await expect(page.locator(".pal-card")).toHaveCount(2);
    await expect(page.locator('.pal-card[aria-pressed="true"] .pal-badge')).toHaveText("In use");
    await page.fill(".pal-name", "Manhwa moods");
    await page.keyboard.press("Tab");
    await expect(page.locator('.pal-card[aria-pressed="true"] .pal-card-name')).toHaveText("Manhwa moods");
    await page.keyboard.press("Escape");
    expect(await toolbarColors(page)).toEqual(PASTEL);
    await page.waitForTimeout(1000);
    const s = await settings(page);
    expect(s.palettes).toHaveLength(2);
    expect(s.palettes[1]).toMatchObject({ name: "Manhwa moods", colors: PASTEL });
    expect(s.palette).toBe(s.palettes[1].id);

    await page.reload();
    await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
    expect(await toolbarColors(page)).toEqual(PASTEL);
  });

  test("changes one color with the hex box, adds and removes colors, and resets Whitey's colors", async ({ page }) => {
    await open(page);
    await openColors(page);
    await page.click('.pal-slot[data-slot="1"]');
    await page.fill(".cw-hex", "#123456");
    await page.keyboard.press("Enter");
    await expect(page.locator('.pal-slot[data-slot="1"]')).toHaveAttribute("aria-label", /Dark blue/);
    await page.click('[data-pref="removeColor"]');
    await expect(page.locator(".pal-slot[data-slot]")).toHaveCount(7);
    await page.click('[data-pref="addColor"]');
    await expect(page.locator(".pal-slot[data-slot]")).toHaveCount(8);
    await expect(page.locator('[data-pref="addColor"]')).toHaveCount(0);
    await page.keyboard.press("Escape");
    expect((await toolbarColors(page)).length).toBe(8);
    expect(await toolbarColors(page)).not.toContain("#d9435a");

    await openColors(page);
    await page.click('[data-pref="resetWhitey"]');
    await page.keyboard.press("Escape");
    expect(await toolbarColors(page)).toEqual(WHITEY);
    await page.waitForTimeout(1000);
    expect((await settings(page)).palettes).toBeUndefined();
  });

  test("the Saturation and Brightness sliders move every color together; Reset colors puts them back", async ({ page }) => {
    await open(page);
    await openColors(page);
    await expect(page.locator(".pal-slider")).toHaveText(["Saturation", "Brightness"]);
    const reset = page.locator('[data-pref="resetColors"]');
    await expect(reset).toBeHidden();
    const slider = page.locator('[data-pref="light"]');
    await slider.fill("40");
    await slider.dispatchEvent("change");
    await expect(reset).toBeVisible();
    await page.keyboard.press("Escape");
    const lighter = await toolbarColors(page);
    expect(lighter).toHaveLength(8);
    lighter.forEach((c, i) => expect(c).not.toBe(WHITEY[i]));

    await openColors(page);
    // Reset goes back to the colors as they were when Preferences opened, not to how Whitey came.
    await expect(reset).toBeHidden();
    await page.locator('[data-pref="soft"]').fill("-50");
    await page.locator('[data-pref="soft"]').dispatchEvent("change");
    await reset.click();
    await expect(reset).toBeHidden();
    await page.keyboard.press("Escape");
    expect(await toolbarColors(page)).toEqual(lighter);
  });

  test("the toolbar's switcher and the color menus switch palettes; a palette can be deleted", async ({ page }) => {
    await open(page, {
      settings: { palettes: [{ id: "whitey", name: "Whitey", colors: WHITEY }, { id: "p2", name: "Night", colors: ["#111111", "#334455", "#ffcc00"] }] },
    });
    await page.click(".palette-switch");
    await page.click('.palette-row[data-palette="p2"]');
    expect(await toolbarColors(page)).toEqual(["#111111", "#334455", "#ffcc00"]);
    await expect(page.locator(".toast-msg").last()).toHaveText("Palette: Night");

    await openColors(page);
    await page.click('.pal-card[data-palette="p2"]');
    await page.click('[data-pref="deletePalette"]');
    await expect(page.locator('[data-pref="deletePalette"]')).toHaveClass(/armed/);
    await page.click('[data-pref="deletePalette"]');
    await expect(page.locator(".pal-card")).toHaveCount(1);
    await page.keyboard.press("Escape");
    expect(await toolbarColors(page)).toEqual(WHITEY);
  });

  test("the trash on a palette's card deletes it after a second tap; Whitey's palette has none", async ({ page }) => {
    await open(page, {
      settings: { palettes: [{ id: "whitey", name: "Whitey", colors: WHITEY }, { id: "p2", name: "Night", colors: ["#111111", "#334455"] }], palette: "p2" },
    });
    await openColors(page);
    await expect(page.locator('[data-delete-palette="whitey"]')).toHaveCount(0);
    const trash = page.locator('[data-delete-palette="p2"]');
    await trash.click();
    await expect(trash).toHaveClass(/armed/);
    await expect(page.locator(".pal-card")).toHaveCount(2);
    await trash.click();
    await expect(page.locator(".pal-card")).toHaveCount(1);
    await expect.poll(async () => ((await settings(page)).palettes ?? [WHITEY]).length).toBe(1);
    await page.keyboard.press("Escape");
    expect(await toolbarColors(page)).toEqual(WHITEY);
  });
});

test.describe("dashes, opacity and the eyedropper", () => {
  test("D makes dashed lines and the opacity menu makes see-through ink; the board keeps them", async ({ page }) => {
    await open(page);
    await page.keyboard.press("d");
    await expect(page.locator("#palette-inline .dash-btn")).toHaveAttribute("aria-pressed", "true");
    await draw(page, 300, 300);
    await page.click("#palette-inline .opacity-btn");
    await page.click('.opacity-step[data-opacity="0.5"]');
    await expect(page.locator("#palette-inline .opacity-btn")).toHaveAttribute("data-badge", "50");
    await page.keyboard.press("Escape");
    await page.keyboard.press("r");
    await page.mouse.move(700, 300);
    await page.mouse.down();
    await page.mouse.move(900, 450, { steps: 5 });
    await page.mouse.up();
    const [a, b] = await items(page);
    expect(a).toMatchObject({ type: "stroke", dash: true });
    expect(a).not.toHaveProperty("opacity");
    expect(b).toMatchObject({ type: "shape", dash: true, opacity: 0.5 });
    await expect(page.locator(".save-state")).toHaveText("Saved");
    const saved = await savedDoc(page);
    expect(saved.version).toBe(25);
    expect(saved.items[1]).toMatchObject({ dash: true, opacity: 0.5 });
    await page.waitForTimeout(1000);
    expect(await settings(page)).toMatchObject({ dash: true, opacity: 0.5 });
  });

  test("the selection bar dashes, fades and recolors; notes get a soft version of the color", async ({ page }) => {
    await open(page, { items: [ink("s", 0, 0), note("n", 0, 60)], version: 4 });
    expect((await items(page))[1].color).toBe("#fff1a6"); // the old "lemon" note opened fine
    await page.keyboard.press("Control+a");
    const bar = page.locator("#contextbar");
    await bar.locator(".dash-btn").click();
    expect((await items(page))[0]).toMatchObject({ dash: true });
    await bar.locator(".opacity-btn").click();
    await page.click('.opacity-step[data-opacity="0.25"]');
    expect((await items(page))[0]).toMatchObject({ opacity: 0.25 });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+a");
    await bar.locator('button:has-text("Color")').click();
    await page.click('.popover [data-recolor="#2e7bd6"]');
    const [s, n] = await items(page);
    expect(s.color).toBe("#2e7bd6");
    expect(n.color).not.toBe("#2e7bd6");
    expect(n.color).toMatch(/^#[c-f][0-9a-f]/); // light
    await page.keyboard.press("Control+z");
    expect((await items(page))[1].color).toBe("#fff1a6");
    // Classic papers are still there for notes.
    await page.keyboard.press("Control+a");
    await bar.locator('button:has-text("Color")').click();
    await page.click('.popover [data-paper="#cdeedb"]');
    expect((await items(page))[1].color).toBe("#cdeedb");
  });

  test("K picks up a color from the board, Esc cancels, and a picked color can join the palette", async ({ page }) => {
    await open(page, {
      items: [ink("s", 0, 0, "#c0ffee"), note("n", 0, 60, "#ffd8c4")],
      settings: { palettes: [{ id: "p", name: "Small", colors: ["#26262e", "#d9435a"] }] },
    });
    await page.keyboard.press("k");
    await expect(page.locator("#stage")).toHaveAttribute("data-picking", "true");
    await page.keyboard.press("Escape");
    await expect(page.locator("#stage")).not.toHaveAttribute("data-picking", "true");

    await page.keyboard.press("k");
    const at = S(60, 0);
    await page.mouse.click(at.x, at.y);
    expect(await editor(page, "color")).toBe("#c0ffee");
    expect(await items(page)).toHaveLength(2); // the tap made no mark
    await expect(page.locator("#palette-inline .custom-swatch")).toBeVisible();
    await page.locator('.toast-action:has-text("Add to palette")').click();
    expect(await toolbarColors(page)).toEqual(["#26262e", "#d9435a", "#c0ffee"]);
    await expect(page.locator("#palette-inline .custom-swatch")).toBeHidden();

    // Alt+click with the pen picks too.
    const n = S(100, 120);
    await page.keyboard.down("Alt");
    await page.mouse.click(n.x, n.y);
    await page.keyboard.up("Alt");
    expect(await editor(page, "color")).toBe("#ffd8c4");
    expect(await items(page)).toHaveLength(2);
  });

  test("the eyedropper in the selection's Color menu recolors the selection", async ({ page }) => {
    await open(page, { items: [ink("a", 0, 0, "#123456"), ink("b", 0, 100, "#26262e")] });
    await page.keyboard.press("l");
    const b = S(60, 100);
    await page.mouse.click(b.x, b.y);
    await page.locator('#contextbar button:has-text("Color")').click();
    await page.click('.popover .menu-item:has-text("Pick a color")');
    const a = S(60, 0);
    await page.mouse.click(a.x, a.y);
    const [ia, ib] = await items(page);
    expect(ib.color).toBe("#123456");
    expect(ia.color).toBe("#123456");
  });
});

test.describe("start colors", () => {
  test("new sticky notes and the highlighter start with the colors picked in Preferences", async ({ page }) => {
    await open(page);
    await openColors(page);
    await page.click('.pal-def-row:has([data-pref="noteColor"]) [data-quick="#cdeedb"]');
    await page.click('.pal-def-row:has([data-pref="hlColor"]) [data-quick="#2e7bd6"]');
    await page.keyboard.press("Escape");
    await page.keyboard.press("n");
    await page.mouse.click(400, 300);
    await page.keyboard.press("Escape");
    expect((await items(page))[0]).toMatchObject({ type: "note", color: "#cdeedb" });
    await page.keyboard.press("m");
    await draw(page, 300, 500);
    expect((await items(page))[1]).toMatchObject({ highlight: true, color: "#2e7bd6" });
    await page.waitForTimeout(1000);
    expect(await settings(page)).toMatchObject({ noteColor: "#cdeedb", hlColor: "#2e7bd6" });

    // With the Note tool out, a toolbar color picks a soft paper for new notes.
    await page.keyboard.press("n");
    await page.click('#palette-inline [data-color="#d9435a"]');
    expect(await editor(page, "tool")).toBe("note");
    expect(await editor(page, "noteColor")).not.toBe("#d9435a");
  });
});

test.describe("Android", () => {
  test.use({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });

  test("Colors is in Preferences, and the colors button holds dashes, opacity and the eyedropper", async ({ page }) => {
    await open(page, { mobile: true });
    await page.click('button[aria-label="Menu"]');
    await page.locator(".main-menu").getByText("Workspace", { exact: true }).click();
    await page.click('.menu-item:has-text("Preferences")');
    await expect(page.locator(".prefs-nav button")).toHaveText(["General", "Pen and buttons", "Colors", "Fonts", "Toolbar", "Saving"]);
    await page.click('.prefs-nav [data-section="colors"]');
    await expect(page.locator(".cw-wheel")).toBeVisible();
    await page.click(".prefs-close");
    await page.locator("#palette-compact button").tap();
    const pop = page.locator(".popover.color-menu");
    await expect(pop.locator(".swatch[data-color]")).toHaveCount(8);
    await pop.locator(".dash-btn").tap();
    expect(await editor(page, "dash")).toBe(true);
    await expect(page.locator(".popover .dash-btn")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".popover .eyedropper-btn")).toBeVisible();
  });
});
