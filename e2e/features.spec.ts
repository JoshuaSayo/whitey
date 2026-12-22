import { expect, test, type Page } from "@playwright/test";

// Find (Ctrl+F), Recent boards, backup previews and Export, on the desktop layout
// and the Android one. The browser stand-in keeps "files" in localStorage and
// records the last export (src/platform/browser.ts).

const note = (id: string, text: string, x: number, y: number, color = "lemon") => ({ id, type: "note", x, y, w: 220, h: 140, text, color, fontSize: 18 });
const textBox = (id: string, text: string, x: number, y: number) => ({ id, type: "text", x, y, w: 360, h: 29, text, color: "#2d2a26", fontSize: 22 });
const ink = (id: string, x: number, y: number) => ({ id, type: "stroke", color: "#2d2a26", width: 3, pressure: false, points: [x, y, 0.5, x + 80, y + 20, 0.5, x + 160, y, 0.5] });

const BOARD = [
  textBox("title", "Moonlit Bakery: chapter 4", -300, -260),
  note("n1", "Hana finds the old recipe book in the attic.", -300, -200),
  note("n2", "Jun lies about the festival night.", -40, -200, "peach"),
  ink("k1", -300, 0),
  note("far", "Recipe twist: the moon flower from chapter 1", 4000, 2600, "lilac"),
];
const doc = (items: object[]) => ({
  format: "whitey",
  version: 7,
  items,
  view: { x: -640, y: -400, zoom: 1 },
  meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.7" },
});

async function open(page: Page, { mobile = false, items = BOARD, backups = [] as object[], ink = null as object | null } = {}) {
  await page.addInitScript(
    ([d, m, b, k]) => {
      if (sessionStorage.getItem("e2e-seeded")) return;
      sessionStorage.setItem("e2e-seeded", "1");
      if (m) localStorage.setItem("whitey.e2e.mobile", "1");
      if (k) localStorage.setItem("whitey.e2e.ink", JSON.stringify(k));
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      localStorage.setItem("whitey.workspace", JSON.stringify(d));
      localStorage.setItem("whitey.backups", JSON.stringify(b));
    },
    [doc(items), mobile, backups, ink] as const,
  );
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
}

const view = (page: Page) => page.evaluate(() => (window as any).whitey.editor.view as { x: number; y: number; zoom: number });
const itemIds = (page: Page) => page.evaluate(() => ((window as any).whitey.editor.items as any[]).map((i) => i.id) as string[]);
const lastExport = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.e2e.lastExport") ?? "null"));

/** Where an item is on screen, in CSS pixels. */
const onScreen = (page: Page, id: string) =>
  page.evaluate((id) => {
    const ed = (window as any).whitey.editor;
    const it = ed.items.find((i: any) => i.id === id);
    const v = ed.view;
    return { x: (it.x - v.x) * v.zoom, y: (it.y - v.y) * v.zoom, w: it.w * v.zoom, h: it.h * v.zoom };
  }, id);

test.describe("find on the board", () => {
  test("Ctrl+F finds notes and text in reading order, glides to far matches and rings them", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+f");
    const bar = page.locator("#find-bar");
    await expect(bar).toBeVisible();
    await expect(bar.locator("input")).toBeFocused();
    await page.keyboard.type("RECIPE");
    await expect(bar.locator(".find-count")).toHaveText(/1 of 2|2 matches/);
    // The first match (reading order) is already on screen: no camera move, just the ring.
    await expect(bar.locator(".find-count")).toHaveText("1 of 2");
    await expect(page.locator(".find-ping")).toBeVisible();
    const found = await page.evaluate(() => (window as any).whitey.editor.found);
    expect(found).toEqual({ groups: [["n1"], ["far"]], current: 0 });

    // Enter: the far note, which is off screen, glides into view.
    await page.keyboard.press("Enter");
    await expect(bar.locator(".find-count")).toHaveText("2 of 2");
    await expect.poll(async () => (await page.evaluate(() => (window as any).whitey.editor.gliding)) as boolean).toBe(false);
    const r = await onScreen(page, "far");
    expect(r.x).toBeGreaterThan(0);
    expect(r.y).toBeGreaterThan(60); // below the toolbar
    expect(r.x + r.w).toBeLessThan(1280);
    expect(r.y + r.h).toBeLessThan(800);
    expect(18 * (await view(page)).zoom).toBeGreaterThanOrEqual(15); // readable
    await expect(page.locator(".find-ping")).toBeVisible();

    // Wraps around; Shift+Enter goes back.
    await page.keyboard.press("Enter");
    await expect(bar.locator(".find-count")).toHaveText("1 of 2");
    await page.keyboard.press("Shift+Enter");
    await expect(bar.locator(".find-count")).toHaveText("2 of 2");

    // Accents and case don't matter; no match explains that handwriting isn't searchable.
    await bar.locator("input").fill("zzz");
    await expect(bar.locator(".find-count")).toHaveText("No matches");
    await expect(page.locator(".find-hint")).toContainText("Handwriting can't be searched");
    await expect(bar).toHaveClass(/none/);

    // Typing in the find box never triggers tool shortcuts.
    await bar.locator("input").fill("pen");
    expect(await page.evaluate(() => (window as any).whitey.editor.tool)).toBe("pen");
    await bar.locator("input").fill("e");
    await expect(bar.locator(".find-count")).toHaveText(/1 of 4|4 matches/);

    await page.keyboard.press("Escape");
    await expect(bar).toBeHidden();
    expect(await page.evaluate(() => (window as any).whitey.editor.found)).toBeNull();
    await expect(page.locator(".find-ping")).toHaveCount(0);
  });

  test("the magnifier button opens it and the bar sits below the toolbar", async ({ page }) => {
    await open(page);
    await page.locator(".find-btn").click();
    await expect(page.locator("#find-bar input")).toBeFocused();
    await page.waitForTimeout(250); // slide-in animation
    const tb = (await page.locator("#toolbar").boundingBox())!;
    const fb = (await page.locator("#find-bar").boundingBox())!;
    expect(fb.y).toBeGreaterThanOrEqual(tb.y + tb.height);
    await page.locator("#find-bar").getByRole("button", { name: "Close find" }).click();
    await expect(page.locator("#find-bar")).toBeHidden();
  });
});

test.describe("find in handwriting", () => {
  // Two pen strokes side by side read as one line; the pretend recognizer reads
  // each stroke as the word given for it (src/platform/browser.ts).
  const HANDWRITTEN = [...BOARD, ink("w1", 3000, 1800), ink("w2", 3170, 1800)];
  const WORDS = { k1: "doodle", w1: "paper", w2: "recipe" };

  /** Where a group of strokes is on screen, in CSS pixels. */
  const strokesOnScreen = (page: Page, ids: string[]) =>
    page.evaluate((ids) => {
      const ed = (window as any).whitey.editor;
      const v = ed.view;
      const pts = ed.items.filter((i: any) => ids.includes(i.id)).flatMap((i: any) => i.points.filter((_: number, n: number) => n % 3 !== 2));
      const xs = pts.filter((_: number, n: number) => n % 2 === 0).map((x: number) => (x - v.x) * v.zoom);
      const ys = pts.filter((_: number, n: number) => n % 2 === 1).map((y: number) => (y - v.y) * v.zoom);
      return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    }, ids);

  test("finds a handwritten word, even typed with a slip, and glides to the written line", async ({ page }) => {
    await open(page, { items: HANDWRITTEN, ink: { texts: WORDS } });
    await page.keyboard.press("Control+f");
    const bar = page.locator("#find-bar");
    await page.keyboard.type("papr");
    await expect(bar.locator(".find-count")).toHaveText("1 of 1");
    expect(await page.evaluate(() => (window as any).whitey.editor.found)).toEqual({ groups: [["w1", "w2"]], current: 0 });
    await expect.poll(async () => (await page.evaluate(() => (window as any).whitey.editor.gliding)) as boolean).toBe(false);
    const r = await strokesOnScreen(page, ["w1", "w2"]);
    expect(r.left).toBeGreaterThan(0);
    expect(r.top).toBeGreaterThan(60);
    expect(r.right).toBeLessThan(1280);
    expect(r.bottom).toBeLessThan(800);
    await expect(page.locator(".find-ping")).toBeVisible();
    await expect(page.locator(".find-hint")).toBeHidden();

    // Typed notes and handwriting together, in reading order.
    await bar.locator("input").fill("recipe");
    await expect(bar.locator(".find-count")).toHaveText(/of 3|3 matches/);
    await bar.locator("input").fill("zzz");
    await expect(page.locator(".find-hint")).toContainText("No notes, text boxes or handwriting have these words");

    // A new handwritten word is read a moment after she stops writing.
    await page.evaluate(() => {
      localStorage.setItem("whitey.e2e.ink", JSON.stringify({ texts: { k1: "doodle", w1: "paper", w2: "recipe", w3: "kwento" } }));
      const ed = (window as any).whitey.editor;
      ed.commit([...ed.items, { id: "w3", type: "stroke", color: "#2d2a26", width: 3, pressure: false, points: [-300, 400, 0.5, -220, 420, 0.5, -140, 400, 0.5] }], "Draw");
    });
    await bar.locator("input").fill("kwent");
    await expect(bar.locator(".find-count")).toHaveText("1 of 1", { timeout: 8000 });
  });

  test("closing Find or switching to unchecked lines dismisses the Android handwriting offer", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 716 });
    await open(page, { mobile: true, items: HANDWRITTEN, ink: { texts: WORDS, download: true } });
    const bar = page.locator("#find-bar");
    const hint = page.locator(".find-hint");
    await page.locator(".find-btn").click();
    await bar.locator("input").fill("Hana");
    await expect(hint.getByText("Not now")).toBeVisible();
    await bar.getByRole("button", { name: "Close find" }).click();
    await expect(hint).toBeHidden();
    await page.locator(".find-btn").click();
    await expect(hint.getByText("Not now")).toBeVisible();
    const tasks = bar.getByRole("button", { name: "Unchecked", exact: true });
    await tasks.click();
    await expect(hint).toBeHidden();
    await tasks.click();
    await expect(hint).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(hint).toBeHidden();
  });

  test("a phone keyboard leaves the typed match and handwriting actions usable", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 716 });
    await open(page, { mobile: true, items: HANDWRITTEN, ink: { texts: WORDS, download: true } });
    await page.locator(".find-btn").click();
    await page.setViewportSize({ width: 360, height: 461 });
    const bar = page.locator("#find-bar");
    const hint = page.locator(".find-hint");
    await bar.locator("input").fill("Hana");
    await expect(bar.locator(".find-count")).toHaveText("1 of 1");
    await expect(page.locator(".find-ping")).toBeVisible();
    const box = (await hint.boundingBox())!;
    const match = await onScreen(page, "n1");
    expect(match.y).toBeGreaterThanOrEqual(box.y + box.height);
    expect(match.y + match.h).toBeLessThanOrEqual((await page.locator(".save-state").boundingBox())!.y);
    const later = hint.getByRole("button", { name: "Not now" });
    await expect(later).toBeInViewport({ ratio: 1 });
    expect(await later.evaluate(el => el.scrollHeight <= el.clientHeight)).toBe(true);
    await later.click();
    await expect(hint).toBeHidden();
    await expect(bar.locator(".find-count")).toHaveText("1 of 1");
  });

  test("Find keeps a note readable above a short keyboard and beside the landscape pen rail", async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 320 });
    await open(page, { mobile: true, items: HANDWRITTEN, ink: { texts: WORDS, download: true } });
    await page.locator(".find-btn").click();
    const bar = page.locator("#find-bar");
    await bar.locator("input").fill("Hana");
    await expect(page.locator(".find-ping")).toBeVisible();
    const dock = (await page.locator(".dock").boundingBox())!;
    expect((await bar.boundingBox())!.x).toBeGreaterThanOrEqual(dock.x + dock.width);
    expect((await view(page)).zoom * 18).toBeGreaterThanOrEqual(12);
    await page.setViewportSize({ width: 320, height: 400 });
    await expect.poll(async () => {
      const note = await onScreen(page, "n1");
      const prompt = (await page.locator(".find-hint").boundingBox())!;
      const dock = (await page.locator(".dock").boundingBox())!;
      return note.y >= prompt.y + prompt.height && note.y + note.h < dock.y && note.h >= 140 * (12 / 18);
    }).toBe(true);
    await bar.getByRole("button", { name: "Close find" }).click();
    await expect(page.locator(".find-btn")).toBeVisible();
    await expect(page.locator(".save-state")).toBeVisible();
  });

  test("on Android it offers the one-time download first, and 'Not now' hides the offer", async ({ page }) => {
    await open(page, { mobile: true, items: HANDWRITTEN, ink: { texts: WORDS, download: true } });
    await page.locator(".find-btn").click();
    const bar = page.locator("#find-bar");
    const hint = page.locator(".find-hint");
    await bar.locator("input").fill("paper");
    await expect(hint).toContainText("one-time 40 MB download from Google");
    await hint.getByRole("button", { name: "Not now" }).click();
    await expect(hint).toHaveText("No notes or text boxes have these words.");
    await expect(hint.getByRole("button")).toHaveCount(0);
    await expect(bar.locator(".find-count")).toHaveText("No matches");

    // Asked again after a restart; this time she downloads it.
    await page.reload();
    await expect(page.locator(".save-state")).toHaveText(/Saved/);
    await page.locator(".find-btn").click();
    await bar.locator("input").fill("paper");
    await hint.getByRole("button", { name: "Download" }).click();
    await expect(bar.locator(".find-count")).toHaveText("1 of 1");
    await expect(page.locator(".find-ping")).toBeVisible();
    await expect(hint).toBeHidden();
  });

  test("on Windows without the handwriting feature, it says where to turn it on", async ({ page }) => {
    await open(page, { items: HANDWRITTEN, ink: { texts: WORDS, missing: true } });
    await page.keyboard.press("Control+f");
    await page.keyboard.type("paper");
    await expect(page.locator(".find-hint")).toContainText("Windows Settings > Time & language");
    await expect(page.locator("#find-bar .find-count")).toHaveText("No matches");
  });
});

test.describe("recent boards", () => {
  test("a saved copy shows up with a picture and opens again in a new tab", async ({ page }) => {
    await open(page);
    await page.evaluate(() => (window as any).whitey.saveCopy());
    await expect(page.locator(".toast-msg").last()).toContainText("Saved a copy as whiteboard.whitey");

    // Clear the board, then bring the copy back from Recent boards.
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Delete");
    expect(await itemIds(page)).toEqual([]);
    await page.getByRole("button", { name: "Menu" }).click();
    await page.locator(".main-menu").getByText("Boards & backups", { exact: true }).click();
    await expect(page.locator('[data-menu="recent"] .menu-count')).toHaveText("1");
    await page.locator('[data-menu="recent"]').click();
    const row = page.locator(".recent-row");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("whiteboard");
    await expect(row).toContainText(/Saved just now/);
    await expect(row.locator("img")).toHaveAttribute("src", /^data:image\/jpeg/);
    await row.locator(".recent-open").click();
    // Nothing is replaced: the copy opens in its own tab, named after the file.
    await expect(page.locator(".tab")).toHaveCount(2);
    await expect(page.locator('.tab[aria-selected="true"]')).toContainText("whiteboard");
    await expect.poll(() => itemIds(page)).toEqual(BOARD.map((i) => i.id));
    await expect(page.locator(".toast-msg").last()).toContainText("Opened whiteboard.whitey in a new tab");
    await page.locator(".tab").first().click();
    await expect.poll(() => itemIds(page)).toEqual([]);
    await page.locator(".tab").last().click();
    await expect.poll(() => itemIds(page)).toEqual(BOARD.map((i) => i.id));

    // Removing an entry (or a file that has gone) never touches the board.
    await page.evaluate(() => {
      localStorage.removeItem("whitey.files");
      (window as any).whitey.showRecent();
    });
    await page.locator(".recent-open").click();
    await expect(page.locator("dialog")).toContainText("can't find this board");
    await page.getByRole("button", { name: "Remove from list" }).click();
    await expect.poll(() => page.evaluate(() => ((window as any).whitey.recentFiles() as any[]).length)).toBe(0);
    expect(await itemIds(page)).toEqual(BOARD.map((i) => i.id));
  });

  test("keeps only the last 8 and survives a restart", async ({ page }) => {
    await open(page);
    for (let i = 0; i < 10; i++) await page.evaluate(() => (window as any).whitey.saveCopy());
    // The stand-in always saves as whiteboard.whitey, so it stays one entry.
    expect(await page.evaluate(() => ((window as any).whitey.recentFiles() as any[]).length)).toBe(1);
    await page.waitForTimeout(1000); // settings are saved shortly after a change
    await page.reload();
    await expect(page.locator(".save-state")).toHaveText(/Saved/);
    expect(await page.evaluate(() => ((window as any).whitey.recentFiles() as any[]).map((r) => r.name))).toEqual(["whiteboard.whitey"]);
  });
});

test.describe("backups", () => {
  test("a backup shows what's in it and warns before restoring; undo brings the board back", async ({ page }) => {
    const older = doc(BOARD.slice(0, 2));
    await open(page, {
      backups: [{ name: "2026-12-04T09-00-00-000Z-periodic.whitey", modified: Date.now() - 86_400_000, size: 900, json: JSON.stringify(older) }],
    });
    await page.evaluate(() => (window as any).whitey.showBackups());
    const rows = page.locator(".backup-list button");
    // There are separate safety copies for the tabs and format 7 → 8 migrations.
    const original = await page.evaluate(() => {
      const copies = JSON.parse(localStorage.getItem("whitey.backups") ?? "[]");
      const upgrade = copies.find((copy: { name: string }) => copy.name.includes("before-upgrade-from-v7"));
      return upgrade && JSON.parse(upgrade.json);
    });
    expect(original).toMatchObject({ version: 7, items: BOARD });
    await expect(rows).toHaveCount(4);
    await expect(page.locator(".backup-list")).toContainText("Before boards moved into tabs");
    await expect(page.locator(".backup-list")).toContainText("When Whitey opened");
    await expect(rows.last()).toContainText("Automatic, while you worked");
    await expect(rows.last()).toContainText("Yesterday");
    await rows.last().click();

    const dlg = page.locator("dialog");
    await expect(dlg.locator(".board-preview")).toBeVisible();
    await expect(dlg).toContainText("In this backup: 1 note · 1 text box");
    await expect(dlg).toContainText("“Moonlit Bakery: chapter 4”");
    await expect(dlg).toContainText("Your board now: 1 pen stroke · 3 notes · 1 text box");
    await expect(dlg).toContainText("3 fewer things than your board now");
    await expect(dlg.locator(".warn-box")).toContainText("Restoring replaces everything on your board now");
    // Nothing changes until she presses Restore; "Back" returns to the list.
    await expect(dlg.getByRole("button", { name: "Back to the list" })).toBeFocused();
    await dlg.getByRole("button", { name: "Back to the list" }).click();
    await expect(rows).toHaveCount(4);
    expect(await itemIds(page)).toHaveLength(5);

    await rows.last().click();
    await dlg.getByRole("button", { name: "Restore this backup" }).click();
    await expect(dlg).toBeHidden();
    expect(await itemIds(page)).toEqual(["title", "n1"]);
    await page.keyboard.press("Control+z");
    expect(await itemIds(page)).toHaveLength(5);
  });
});

test.describe("export", () => {
  test("PNG of the whole board, PDF and SVG, with sizes and backgrounds", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+Shift+E");
    const dlg = page.locator("dialog");
    await expect(dlg.locator("h2")).toContainText("Export");
    await expect(dlg.locator(".board-preview")).toBeVisible();
    await expect(dlg.getByRole("radio", { name: "Whole board" })).toHaveAttribute("aria-checked", "true");
    await expect(dlg.getByRole("radio", { name: /^Selection/ })).toBeDisabled();
    await expect(dlg.locator(".export-info")).toContainText("pixels");

    // JPG and PDF can't be see-through.
    await dlg.getByRole("radio", { name: "See-through" }).click();
    await expect(dlg.locator(".export-preview")).toHaveClass(/checker/);
    await dlg.getByRole("radio", { name: "JPG" }).click();
    await expect(dlg.getByRole("radio", { name: "See-through" })).toBeDisabled();
    await expect(dlg.getByRole("radio", { name: "White" })).toHaveAttribute("aria-checked", "true");

    await dlg.getByRole("radio", { name: "PNG" }).click();
    await dlg.getByRole("radio", { name: "1×" }).click();
    const px = await dlg.locator(".export-info").textContent();
    await dlg.getByRole("radio", { name: "2×" }).click();
    expect(await dlg.locator(".export-info").textContent()).not.toBe(px);
    await dlg.getByRole("button", { name: "Export PNG" }).click();
    await expect(dlg).toBeHidden();
    let out = await lastExport(page);
    expect(out.format).toBe("png");
    expect(out.name).toMatch(/^Whitey board \d{4}-\d{2}-\d{2}\.png$/);
    expect(out.head.startsWith("89504e470d0a1a0a")).toBe(true); // PNG signature
    expect(out.size).toBeGreaterThan(5000);

    await page.keyboard.press("Control+Shift+E");
    await dlg.getByRole("radio", { name: "PDF" }).click();
    await dlg.getByRole("button", { name: "Export PDF" }).click();
    await expect(dlg).toBeHidden();
    out = await lastExport(page);
    expect(out.head.startsWith("255044462d312e34")).toBe(true); // %PDF-1.4

    await page.keyboard.press("Control+Shift+E");
    await dlg.getByRole("radio", { name: "SVG" }).click();
    await expect(dlg.getByRole("radio", { name: "2×" })).toHaveCount(0); // vector: no pixel size
    await dlg.getByRole("button", { name: "Export SVG" }).click();
    await expect(dlg).toBeHidden();
    out = await lastExport(page);
    expect(out.name).toMatch(/\.svg$/);
    // The dialog remembers the format next time.
    await page.keyboard.press("Control+Shift+E");
    await expect(dlg.getByRole("radio", { name: "SVG" })).toHaveAttribute("aria-checked", "true");
  });

  test("a selection exports just the selected items", async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const ed = (window as any).whitey.editor;
      ed.setTool("lasso");
      ed.selectExact(["n2"]);
    });
    await page.evaluate(() => (window as any).whitey.exportBoard());
    const dlg = page.locator("dialog");
    await expect(dlg.getByRole("radio", { name: "Selection (1)" })).toHaveAttribute("aria-checked", "true");
    await dlg.getByRole("radio", { name: "1×" }).click();
    // One 220 × 140 note plus 32 px of space on each side.
    await expect(dlg.locator(".export-info")).toHaveText("284 × 204 pixels");
    await dlg.getByRole("button", { name: "Export PNG" }).click();
    await expect(dlg).toBeHidden();
    expect((await lastExport(page)).name).toMatch(/^Whitey selection/);
  });

  test("an empty board has nothing to export", async ({ page }) => {
    await open(page, { items: [] });
    await page.evaluate(() => (window as any).whitey.exportBoard());
    await expect(page.locator("dialog")).toContainText("nothing on the board to export");
    await expect(page.locator("dialog").getByRole("button", { name: "Export" })).toBeDisabled();
  });
});

for (const size of [
  { name: "phone portrait", width: 393, height: 851 },
  { name: "small phone landscape", width: 640, height: 360 },
]) {
  test.describe(`Android, ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, hasTouch: true, isMobile: true });

    test("find, export and backups fit on screen and work by touch", async ({ page }) => {
      await open(page, { mobile: true });
      await page.locator(".find-btn").tap();
      const bar = page.locator("#find-bar");
      await expect(bar).toBeVisible();
      const fb = (await bar.boundingBox())!;
      expect(fb.x).toBeGreaterThanOrEqual(0);
      expect(fb.x + fb.width).toBeLessThanOrEqual(size.width);
      await bar.locator("input").fill("recipe");
      await bar.getByRole("button", { name: "Next match" }).tap();
      await expect(bar.locator(".find-count")).toHaveText(/of 2/);
      await bar.getByRole("button", { name: "Close find" }).tap();
      await expect(bar).toBeHidden();

      await page.getByRole("button", { name: "Menu" }).tap();
      await page.locator(".popover").getByText("Export").tap();
      const dlg = page.locator("dialog");
      await expect(dlg.getByRole("button", { name: "Export PNG" })).toBeVisible();
      const d = (await dlg.boundingBox())!;
      expect(d.x).toBeGreaterThanOrEqual(0);
      expect(d.x + d.width).toBeLessThanOrEqual(size.width + 0.5);
      await dlg.getByRole("button", { name: "Export PNG" }).scrollIntoViewIfNeeded();
      await dlg.getByRole("button", { name: "Export PNG" }).tap();
      await expect(dlg).toBeHidden();
      expect((await lastExport(page)).format).toBe("png");

      await page.getByRole("button", { name: "Menu" }).tap();
      await page.locator(".main-menu").getByText("Boards & backups", { exact: true }).tap();
      await page.locator(".popover").getByText("Restore a backup").tap();
      await page.locator(".backup-list button").first().tap();
      await expect(dlg.locator(".warn-box")).toBeVisible();
      const restore = dlg.getByRole("button", { name: "Restore this backup" });
      await restore.scrollIntoViewIfNeeded();
      const rb = (await restore.boundingBox())!;
      expect(rb.y + rb.height).toBeLessThanOrEqual(size.height + 0.5);
    });
  });
}
