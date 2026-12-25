import { expect, test, type Locator, type Page } from "@playwright/test";

// Boards in tabs (v0.1.16): her board from before tabs becomes tab 1, New board
// with templates, the save prompt, closing and reopening, renaming and moving
// tabs, and the phone's Boards sheet. Boards other than tab 1 live under
// localStorage "whitey.board.<id>" in the browser stand-in, the tab list under
// "whitey.tabs" (src/platform/browser.ts).

const note = (id: string, text: string, x: number, y: number) => ({ id, type: "note", x, y, w: 220, h: 140, text, color: "#fff1a6", fontSize: 18 });
const ink = (id: string, x: number, y: number) => ({ id, type: "stroke", color: "#26262e", width: 3, pressure: false, points: [x, y, 0.5, x + 80, y + 20, 0.5, x + 160, y, 0.5] });
const BOARD = [note("n1", "Hana finds the recipe book.", -300, -200), note("n2", "Jun lies about the festival.", -40, -200), ink("k1", -300, 0)];
const doc = (items: object[]) => ({
  format: "whitey",
  version: 5,
  items,
  view: { x: -640, y: -400, zoom: 1 },
  meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.15" },
});

interface Seed {
  settings?: object;
  mobile?: boolean;
  items?: object[] | null;
  extra?: Record<string, string>;
}

async function open(page: Page, { settings = {}, mobile = false, items = BOARD, extra = {} }: Seed = {}) {
  await page.addInitScript(
    ([s, m, d, x]) => {
      if (sessionStorage.getItem("e2e-seeded")) return;
      sessionStorage.setItem("e2e-seeded", "1");
      if (m) localStorage.setItem("whitey.e2e.mobile", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, ...s }));
      if (d) localStorage.setItem("whitey.workspace", JSON.stringify(d));
      for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v);
    },
    [settings, mobile, items ? doc(items) : null, extra] as const,
  );
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}

const itemIds = (page: Page) => page.evaluate(() => ((window as any).whitey.editor.items as any[]).map((i) => i.id) as string[]);
const tabList = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.tabs") ?? "null"));
const tabNames = (page: Page) => page.locator(".tab .tab-name").allInnerTexts();
const savedMain = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem("whitey.workspace")!).items as any[]).map((i) => i.id));
const backups = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem("whitey.backups") ?? "[]") as any[]).map((b) => b.name as string));

async function draw(page: Page, x: number, y: number) {
  await page.keyboard.press("p");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 40, { steps: 6 });
  await page.mouse.up();
}

test.describe("boards in tabs", () => {
  test("her board from before tabs becomes tab 1, “My board”, after a backup", async ({ page }) => {
    await open(page);
    await expect(page.locator(".tab")).toHaveCount(1);
    await expect(page.locator('.tab[aria-selected="true"]')).toContainText("My board");
    expect(await itemIds(page)).toEqual(["n1", "n2", "k1"]);
    await expect.poll(() => tabList(page)).toMatchObject({ version: 1, tabs: [{ id: "main", name: "My board" }], active: "main", closed: [] });
    expect((await backups(page)).filter((n) => n.endsWith("-before-tabs.whitey"))).toHaveLength(1);
    // Her board stays where it was (a downgrade still finds it); the backup is made only once.
    await page.reload();
    await expect(page.locator(".save-state")).toHaveText(/Saved/);
    expect(await savedMain(page)).toEqual(["n1", "n2", "k1"]);
    expect((await backups(page)).filter((n) => n.endsWith("-before-tabs.whitey"))).toHaveLength(1);
  });

  test("+ shows the templates; the new board opens in a new tab and her board is untouched", async ({ page }) => {
    await open(page);
    await page.locator(".tab-new").click();
    const dlg = page.locator("dialog");
    await expect(dlg.locator("h2")).toContainText("New board");
    await expect(dlg.locator(".template-card")).toHaveCount(7);
    await expect(dlg.locator(".template-card canvas")).toHaveCount(7);
    await dlg.locator('[data-template="story"]').click();
    await expect(dlg).toBeHidden();
    await expect(page.locator(".tab")).toHaveCount(2);
    await expect(page.locator('.tab[aria-selected="true"]')).toContainText("Story plan");
    const ids = await itemIds(page);
    expect(ids.length).toBeGreaterThan(20);
    const spots = await page.evaluate(() => ((window as any).whitey.editor.spots as any[]).map((s) => s.name));
    expect(spots).toEqual(["Characters", "World", "Plot", "Chapters"]);
    // Its own file, saved right away; tab 1's file is as it was.
    const list = await tabList(page);
    const id = list.tabs[1].id;
    await expect.poll(() => page.evaluate((id) => (JSON.parse(localStorage.getItem(`whitey.board.${id}`) ?? '{"items":[]}').items as any[]).length, id)).toBe(ids.length);
    expect(await savedMain(page)).toEqual(["n1", "n2", "k1"]);
    await page.locator(".tab").first().click();
    await expect.poll(() => itemIds(page)).toEqual(["n1", "n2", "k1"]);
    await expect(page.locator('.tab[aria-selected="true"]')).toContainText("My board");
  });

  test("Ctrl+N, Ctrl+Tab, Ctrl+W and Ctrl+Shift+T; each tab keeps its own Undo", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+n");
    await expect(page.locator(".tab")).toHaveCount(2);
    await expect(page.locator('.tab[aria-selected="true"]')).toContainText("Board");
    expect(await itemIds(page)).toEqual([]);
    await draw(page, 500, 300);
    await expect.poll(async () => (await itemIds(page)).length).toBe(1);

    // Back to her board: its Undo is its own (nothing to undo there yet).
    await page.keyboard.press("Control+Tab");
    await expect(page.locator('.tab[aria-selected="true"]')).toContainText("My board");
    expect(await itemIds(page)).toEqual(["n1", "n2", "k1"]);
    await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
    await page.keyboard.press("Control+Shift+Tab");
    await expect(page.locator('.tab[aria-selected="true"]')).toContainText("Board");
    await expect.poll(async () => (await itemIds(page)).length).toBe(1);
    await page.keyboard.press("Control+z");
    expect(await itemIds(page)).toEqual([]);
    await page.keyboard.press("Control+y");
    expect(await itemIds(page)).toHaveLength(1);

    // Close it; it waits in Recently closed, and Ctrl+Shift+T brings it back.
    await page.keyboard.press("Control+w");
    await expect(page.locator(".tab")).toHaveCount(1);
    await expect(page.locator(".toast-msg").last()).toContainText("Closed “Board”");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.locator(".main-menu").getByText("Boards & backups", { exact: true }).click();
    await expect(page.locator('[data-menu="closed"] .menu-count')).toHaveText("1");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+Shift+T");
    await expect(page.locator(".tab")).toHaveCount(2);
    await expect.poll(async () => (await itemIds(page)).length).toBe(1);
    expect((await tabList(page)).closed).toEqual([]);

    // The only tab left can't be closed.
    await page.keyboard.press("Control+w");
    await expect(page.locator(".tab")).toHaveCount(1);
    await page.keyboard.press("Control+w");
    await expect(page.locator(".tab")).toHaveCount(1);
    await expect(page.locator(".toast-msg").last()).toContainText("only board");
  });

  test("Recently closed lists closed boards and opens one again", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+n");
    await expect(page.locator(".tab")).toHaveCount(2);
    await page.locator('.tab[aria-selected="true"] .tab-x').click();
    await expect(page.locator(".tab")).toHaveCount(1);
    await page.getByRole("button", { name: "Menu" }).click();
    await page.locator(".main-menu").getByText("Boards & backups", { exact: true }).click();
    await page.locator('[data-menu="closed"]').click();
    const dlg = page.locator("dialog");
    await expect(dlg).toContainText("Recently closed");
    await expect(dlg.locator("[data-closed]")).toHaveCount(1);
    await expect(dlg.locator("[data-closed]")).toContainText(/Board.*Closed just now/s);
    await dlg.locator("[data-closed]").click();
    await expect(page.locator(".tab")).toHaveCount(2);
    await expect(page.locator('.tab[aria-selected="true"]')).toContainText("Board");
  });

  test("double-click renames a tab, dragging moves it, and both are kept", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+n");
    await page.keyboard.press("Control+n");
    await expect(page.locator(".tab")).toHaveCount(3);
    expect(await tabNames(page)).toEqual(["My board", "Board", "Board 2"]);
    await page.locator(".tab").nth(1).locator(".tab-name").dblclick();
    const input = page.locator(".tab-rename");
    await expect(input).toBeFocused();
    await input.fill("Chapter 5 ideas");
    await page.keyboard.press("Enter");
    await expect(page.locator(".tab").nth(1)).toContainText("Chapter 5 ideas");
    // Esc leaves the name as it was.
    await page.locator(".tab").nth(2).locator(".tab-name").dblclick();
    await page.locator(".tab-rename").fill("Oops");
    await page.keyboard.press("Escape");
    await expect(page.locator(".tab").nth(2)).toContainText("Board 2");

    // Drag the last tab to the front.
    const last = (await page.locator(".tab").nth(2).boundingBox())!;
    const first = (await page.locator(".tab").nth(0).boundingBox())!;
    await page.mouse.move(last.x + 30, last.y + last.height / 2);
    await page.mouse.down();
    await page.mouse.move(last.x - 40, last.y + last.height / 2, { steps: 4 });
    await page.mouse.move(first.x + 10, first.y + first.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => tabNames(page)).toEqual(["Board 2", "My board", "Chapter 5 ideas"]);

    await page.reload();
    await expect(page.locator(".save-state")).toHaveText(/Saved/);
    expect(await tabNames(page)).toEqual(["Board 2", "My board", "Chapter 5 ideas"]);
  });

  test("Save your progress first? asks only when something is unsaved, or every time when switched on", async ({ page }) => {
    await open(page, { settings: { autosave: "manual" } });
    // Nothing unsaved: no question.
    await page.keyboard.press("Control+n");
    await expect(page.locator(".tab")).toHaveCount(2);
    await expect(page.locator("dialog")).toBeHidden();
    await page.locator(".tab").first().click();
    await expect(page.locator('.tab[aria-selected="true"]')).toContainText("My board");

    await draw(page, 400, 450);
    await expect(page.locator(".save-state")).toContainText("Not saved yet");
    await expect(page.locator('.tab[aria-selected="true"]')).toHaveAttribute("data-unsaved", "true");
    await page.keyboard.press("Control+n");
    const dlg = page.locator("dialog");
    await expect(dlg).toContainText("Save your progress first?");
    await expect(dlg).toContainText("“My board” has changes that are not saved yet");
    await dlg.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator(".tab")).toHaveCount(2);
    expect(await savedMain(page)).toHaveLength(3);

    await page.keyboard.press("Control+n");
    await dlg.getByRole("button", { name: "Save and continue" }).click();
    await expect(page.locator(".tab")).toHaveCount(3);
    await expect.poll(() => savedMain(page)).toHaveLength(4);

    // Preferences > Saving: Always ask before a new board.
    await page.keyboard.press("Control+,");
    await page.locator('.prefs-nav [data-section="saving"]').click();
    const sw = page.locator('[data-pref="ask-new-board"]');
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "Close preferences" }).click();
    await page.locator(".tab-new").click();
    await expect(dlg).toContainText("stays open in its own tab");
    await dlg.getByRole("button", { name: "Continue without saving" }).click();
    await expect(dlg.locator("h2")).toContainText("New board");
    await dlg.locator('[data-template="blank"]').click();
    await expect(page.locator(".tab")).toHaveCount(4);
  });

  test("she saves only when asked: other tabs keep their changes, and closing asks first", async ({ page }) => {
    await open(page, { settings: { autosave: "manual" } });
    await draw(page, 400, 450);
    await page.keyboard.press("Control+n");
    await page.locator("dialog").getByRole("button", { name: "Continue without saving" }).click();
    await expect(page.locator(".tab")).toHaveCount(2);
    // Her board's change waits in memory, marked on its tab, and comes back with it.
    expect(await savedMain(page)).toHaveLength(3);
    await expect(page.locator(".tab").first()).toHaveAttribute("data-unsaved", "true");
    await page.locator(".tab").first().click();
    await expect.poll(async () => (await itemIds(page)).length).toBe(4);
    await expect(page.locator(".save-state")).toContainText("Not saved yet");

    // Closing it asks; "Close without saving" keeps what was unsaved as a backup.
    await page.keyboard.press("Control+w");
    const dlg = page.locator("dialog");
    await expect(dlg).toContainText("Save “My board” before closing it?");
    await dlg.getByRole("button", { name: "Close without saving" }).click();
    await expect(page.locator(".tab")).toHaveCount(1);
    expect(await savedMain(page)).toHaveLength(3);
    const kept = (await backups(page)).filter((n) => n.endsWith("-before-close.whitey"));
    expect(kept).toHaveLength(1);
    const json = await page.evaluate((name) => (JSON.parse(localStorage.getItem("whitey.backups")!) as any[]).find((b) => b.name === name).json, kept[0]);
    expect(JSON.parse(json).items).toHaveLength(4);
  });

  test("a board file opens in its own tab; backups are listed per board", async ({ page }) => {
    await open(page, {
      extra: {
        "whitey.files": JSON.stringify({ "chapter-9.whitey": JSON.stringify(doc([note("f1", "From a file", 0, 0)])) }),
      },
    });
    await page.evaluate(() => {
      const w = (window as any).whitey;
      return w.openRecent({ path: "chapter-9.whitey", name: "chapter-9.whitey", at: Date.now(), action: "opened" });
    });
    await expect(page.locator(".tab")).toHaveCount(2);
    await expect(page.locator('.tab[aria-selected="true"]')).toContainText("chapter-9");
    expect(await itemIds(page)).toEqual(["f1"]);
    expect(await savedMain(page)).toEqual(["n1", "n2", "k1"]);

    // A backup of this board carries its id, and the list shows only this board's.
    await page.evaluate(() => (window as any).whitey.saveNow());
    await page.evaluate(() => (window as any).whitey.showBackups());
    const rows = page.locator(".backup-list button");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("When you pressed Save");
    await expect(page.locator("dialog p").first()).toContainText("“chapter-9”");
    await page.keyboard.press("Escape");
    await page.locator(".tab").first().click();
    await page.evaluate(() => (window as any).whitey.showBackups());
    await expect(page.locator(".backup-list")).not.toContainText("When you pressed Save");
    await expect(page.locator(".backup-list")).toContainText("Before boards moved into tabs");
  });

  test("a lost tab list is rebuilt from the boards that are there", async ({ page }) => {
    await open(page, { extra: { "whitey.board.bold1234": JSON.stringify(doc([note("b1", "Kept", 0, 0)])) } });
    await expect(page.locator(".tab")).toHaveCount(2);
    expect(await tabNames(page)).toEqual(["My board", "Board 2"]);
    await page.locator(".tab").nth(1).click();
    await expect.poll(() => itemIds(page)).toEqual(["b1"]);
  });

  test("a narrow window shows each board as its first letter", async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 700 });
    await open(page);
    for (let i = 0; i < 6; i++) await page.keyboard.press("Control+n");
    await expect(page.locator(".tab")).toHaveCount(7);
    await expect(page.locator("#tabstrip")).toHaveClass(/compact/);
    await expect(page.locator(".tab-letter").first()).toHaveText("M");
    await expect(page.locator(".tab-name").first()).toBeHidden();
    const strip = (await page.locator("#tabstrip").boundingBox())!;
    const plus = (await page.locator(".tab-new").boundingBox())!;
    expect(plus.x + plus.width).toBeLessThanOrEqual(strip.x + strip.width);
    // The toolbar sits under the tabs.
    const tb = (await page.locator("#toolbar").boundingBox())!;
    expect(tb.y).toBeGreaterThanOrEqual(strip.y + strip.height);
  });

  test("presenting and Hide the toolbar hide the tabs too", async ({ page }) => {
    await open(page);
    await expect(page.locator("#tabstrip")).toBeVisible();
    await page.keyboard.press("Control+\\");
    await expect(page.locator("#tabstrip")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(page.locator("#tabstrip")).toBeVisible();
  });
});

const NAMES = ["Beach episode", "Lin and Mara", "Quick notes", "Quarter plan", "Bakery map", "Episode 12"];
const many = (n: number, active = 0) => {
  const tabs = [...Array(n)].map((_, i) => ({ id: i ? `bd${i}aa` : "main", name: `${NAMES[i % NAMES.length]} ${i + 1}` }));
  return { "whitey.tabs": JSON.stringify({ version: 1, tabs, active: tabs[active].id, closed: [] }) };
};
const tabIds = (page: Page) => tabList(page).then((l) => l.tabs.map((t: { id: string }) => t.id));
const settings = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings") ?? "{}"));
const tab = (page: Page, id: string) => page.locator(`.tab[data-tab="${id}"]`);
async function drag(page: Page, from: Locator, to: Locator, part = 0.25) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + 30, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * part, b.y + b.height * part, { steps: 8 });
  await page.mouse.up();
}

test.describe("many tabs", () => {
  test("a wide window keeps the names and a line between tabs, and the wheel reaches the rest", async ({ page }) => {
    await page.setViewportSize({ width: 1534, height: 700 });
    await open(page, { extra: many(16, 15) });
    await expect(page.locator("#tabstrip")).not.toHaveClass(/compact/);
    await expect(page.locator(".tab-name").last()).toBeVisible();
    expect(await page.locator(".tab").nth(12).evaluate((t) => getComputedStyle(t, "::after").width)).toBe("1.5px");
    await expect(tab(page, "bd15aa")).toBeInViewport();
    await expect(tab(page, "main")).not.toBeInViewport();
    await tab(page, "bd14aa").hover();
    await page.mouse.wheel(0, -5000);
    await expect(tab(page, "main")).toBeInViewport();
    // Drawing the strip again, as a save does, leaves it where she scrolled it.
    await page.evaluate(() => (window as any).whitey.tabStrip.render());
    await expect(tab(page, "main")).toBeInViewport();
    await tab(page, "main").click();
    await expect(tab(page, "main")).toHaveAttribute("aria-selected", "true");
  });

  test("letters in a narrow window are only as wide as the letter", async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 700 });
    await open(page, { extra: many(7) });
    await expect(page.locator("#tabstrip")).toHaveClass(/compact/);
    expect((await tab(page, "bd3aa").boundingBox())!.width).toBeLessThan(50);
  });
});

test("a tab she hasn't used for a while sleeps, and wakes with its Undo and Redo", async ({ page }) => {
  await open(page);
  await draw(page, 500, 300);
  await draw(page, 500, 400);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await itemIds(page)).length).toBe(4);
  const before = await itemIds(page);
  await page.keyboard.press("Control+n");
  await expect(page.locator(".tab")).toHaveCount(2);
  const asleep = (later: number) =>
    page.evaluate((ms) => {
      const app = (window as any).whitey;
      app.sleepTabs(Date.now() + ms);
      return !!app.sessions.get("main").asleep;
    }, later);
  expect(await asleep(60_000)).toBe(false);
  expect(await asleep(6 * 60_000)).toBe(true);
  await page.locator(".tab").first().click();
  await expect.poll(() => itemIds(page)).toEqual(before);
  await page.keyboard.press("Control+z");
  expect(await itemIds(page)).toEqual(["n1", "n2", "k1"]);
  await page.keyboard.press("Control+y");
  await page.keyboard.press("Control+y");
  expect(await itemIds(page)).toHaveLength(5);
});

test.describe("tab groups", () => {
  const grouped = { boardLabels: { bd1aa: { collection: "Comic" }, bd3aa: { collection: "Comic" } } };

  test("a group is a folder: make one from a tab, add to it, fold, rename and ungroup", async ({ page }) => {
    await open(page, { extra: many(5) });
    await tab(page, "bd1aa").click({ button: "right" });
    await page.getByText("Add to a group…").click();
    await page.locator("dialog input").fill("<b>Comic");
    await page.locator("dialog input").press("Enter");
    const label = page.locator(".tab-group");
    await expect(label).toHaveText("<b>Comic");
    await tab(page, "bd3aa").click({ button: "right" });
    await page.getByText("Add to a group…").click();
    await page.locator(".menu-item", { hasText: "<b>Comic" }).click();
    await expect.poll(() => tabIds(page)).toEqual(["main", "bd1aa", "bd3aa", "bd2aa", "bd4aa"]);
    // Boards shows the same folder.
    await page.keyboard.press("b");
    await expect(page.locator("#boards-panel .bp-folder")).toContainText("<b>Comic");
    await page.keyboard.press("b");

    await label.click();
    await expect(label).toHaveAttribute("aria-expanded", "false");
    await expect(label.locator("small")).toHaveText("2");
    await expect(page.locator(".tab")).toHaveCount(3);
    // The board on screen is never folded out of sight.
    await page.keyboard.press("Control+Tab");
    await expect(tab(page, "bd1aa")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(".tab")).toHaveCount(4);

    await label.click({ button: "right" });
    await page.getByText("Rename group…").click();
    await page.locator("dialog input").fill("Bakery");
    await page.locator("dialog input").press("Enter");
    await expect(label.locator("span")).toHaveText("Bakery");
    await expect(label).toHaveAttribute("aria-expanded", "false");
    await expect.poll(() => settings(page)).toMatchObject({ boardLabels: { bd1aa: { collection: "Bakery" }, bd3aa: { collection: "Bakery" } } });
    await label.click({ button: "right" });
    await page.locator(".menu-item", { hasText: "Ungroup" }).click();
    await expect(label).toHaveCount(0);
    await expect(page.locator(".tab")).toHaveCount(5);
  });

  test("folders she already has gather their tabs; dragging joins, leaves and moves a group", async ({ page }) => {
    await open(page, { extra: many(5), settings: grouped });
    await expect.poll(() => tabIds(page)).toEqual(["main", "bd1aa", "bd3aa", "bd2aa", "bd4aa"]);
    await drag(page, tab(page, "bd4aa"), tab(page, "bd3aa"));
    await expect.poll(() => tabIds(page)).toEqual(["main", "bd1aa", "bd4aa", "bd3aa", "bd2aa"]);
    await expect(tab(page, "bd4aa")).toHaveAttribute("data-in", "Comic");
    await drag(page, tab(page, "bd4aa"), tab(page, "main"));
    await expect.poll(() => tabIds(page)).toEqual(["bd4aa", "main", "bd1aa", "bd3aa", "bd2aa"]);
    await expect(tab(page, "bd4aa")).not.toHaveAttribute("data-in", "Comic");
    await drag(page, page.locator(".tab-group"), tab(page, "bd4aa"));
    await expect.poll(() => tabIds(page)).toEqual(["bd1aa", "bd3aa", "bd4aa", "main", "bd2aa"]);
    await expect(page.locator(".tab-group")).toHaveAttribute("aria-expanded", "true");
    // Folded, it still moves with all its tabs.
    await page.locator(".tab-group").click();
    await drag(page, page.locator(".tab-group"), tab(page, "bd2aa"), 0.9);
    await expect.poll(() => tabIds(page)).toEqual(["bd4aa", "main", "bd2aa", "bd1aa", "bd3aa"]);
  });

  test("closing a group closes its tabs and keeps the boards in their folder", async ({ page }) => {
    await open(page, { extra: many(5, 1), settings: grouped });
    await page.locator(".tab-group").click({ button: "right" });
    await page.getByText("Close its tabs").click();
    await expect.poll(() => tabIds(page)).toEqual(["main", "bd2aa", "bd4aa"]);
    expect((await tabList(page)).closed.map((t: { id: string }) => t.id).sort()).toEqual(["bd1aa", "bd3aa"]);
    expect((await settings(page)).boardLabels).toEqual(grouped.boardLabels);
  });
});

test.describe("tabs down the side", () => {
  test("switch from a tab's menu; the board's controls make room; small windows go back to the top", async ({ page }) => {
    await open(page, { extra: many(6), settings: { boardLabels: { bd1aa: { collection: "Comic" }, bd2aa: { collection: "Comic" } } } });
    await tab(page, "main").click({ button: "right" });
    await page.locator(".menu-item", { hasText: "Tabs down the side" }).click();
    const strip = page.locator("#tabstrip");
    const width = (await strip.boundingBox())!.width;
    expect((await strip.boundingBox())!.height).toBe(800);
    const first = (await tab(page, "main").boundingBox())!;
    const last = (await tab(page, "bd5aa").boundingBox())!;
    expect(last.y).toBeGreaterThan(first.y + 100);
    const bar = (await page.locator("#toolbar").boundingBox())!;
    expect(bar.x).toBeGreaterThan(width);
    expect(bar.height).toBeLessThan(60);
    expect(bar.y).toBeLessThan(20);
    await page.locator(".boards-open").click();
    expect((await page.locator("#boards-panel").boundingBox())!.x).toBeGreaterThan(width);
    await page.locator(".boards-open").click();

    await drag(page, tab(page, "bd5aa"), tab(page, "main"));
    await expect.poll(() => tabIds(page)).toEqual(["bd5aa", "main", "bd1aa", "bd2aa", "bd3aa", "bd4aa"]);
    await tab(page, "main").focus();
    await page.keyboard.press("ArrowDown");
    await expect(tab(page, "bd1aa")).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("Control+\\");
    await expect(strip).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(strip).toBeVisible();

    await page.setViewportSize({ width: 800, height: 700 });
    await expect.poll(async () => (await strip.boundingBox())!.width).toBe(800);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => (await strip.boundingBox())!.width).toBe(width);
    await expect.poll(async () => (await settings(page)).sideTabs).toBe(true);
    await page.reload();
    await expect.poll(async () => (await strip.boundingBox())!.width).toBe(width);
  });

  test("Preferences has the same choice", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+,");
    await page.locator("dialog").getByText("General", { exact: true }).first().click();
    const pref = page.locator('[data-pref="side-tabs"]');
    await pref.click();
    await expect(page.locator("html")).toHaveAttribute("data-tabs", "side");
    await pref.click();
    await expect(page.locator("html")).not.toHaveAttribute("data-tabs", "side");
  });
});

test.describe("boards on Android", () => {
  test.use({ viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true });

  test("the Boards button opens a sheet to switch, add, rename and close boards; Back closes it", async ({ page }) => {
    await open(page, { mobile: true });
    await expect(page.locator("#tabstrip")).toBeHidden();
    const btn = page.locator(".boards-btn");
    await expect(btn).toBeVisible();
    await expect(btn).toContainText("My board");

    await btn.tap();
    const sheet = page.locator(".boards-sheet");
    await expect(sheet).toBeVisible();
    const boards = sheet.locator(".bp-board");
    await expect(boards).toHaveCount(1);
    // Android's back button steps back in the WebView: the sheet closes.
    await page.goBack();
    await expect(sheet).toBeHidden();

    await btn.tap();
    await sheet.getByRole("button", { name: "New board" }).tap();
    await page.locator('[data-template="mood"]').tap();
    await expect(btn).toContainText("Mood board");
    await expect(btn).toHaveAttribute("data-count", "2");
    const paper = await page.evaluate(() => (window as any).whitey.editor.look.paper);
    expect(paper).toBe("blush");

    // Tap a board to switch to it; its row shows a picture of it.
    await btn.tap();
    await expect(sheet.locator('[data-board="main"] img')).toHaveAttribute("src", /^data:image\/jpeg/);
    await sheet.locator('[data-board="main"] .bp-go').tap();
    await expect(sheet).toBeHidden();
    await expect(btn).toContainText("My board");
    expect(await itemIds(page)).toEqual(["n1", "n2", "k1"]);

    // ⋯ has the actions, with their names.
    await btn.tap();
    await sheet.getByRole("button", { name: "More for Mood board" }).tap();
    await sheet.getByRole("button", { name: "Rename" }).tap();
    await sheet.getByLabel("Board name").fill("Looks for ch. 2");
    await sheet.getByRole("button", { name: "Done" }).tap();
    await expect.poll(() => tabList(page).then((l) => l.tabs.map((t: any) => t.name))).toEqual(["My board", "Looks for ch. 2"]);

    await sheet.getByRole("button", { name: "More for Looks for ch. 2" }).tap();
    await sheet.getByRole("button", { name: "Close tab" }).tap();
    await expect(btn).toHaveAttribute("data-count", "1");
    // Still in the list, and a tap opens it again.
    await btn.tap();
    await expect(boards).toHaveCount(2);
    await boards.filter({ hasText: "Looks for ch. 2" }).locator(".bp-go").tap();
    await expect(btn).toContainText("Looks for ch. 2");
  });

  test("a tablet gets the tab strip", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, { mobile: true });
    await expect(page.locator("#tabstrip")).toBeVisible();
    await expect(page.locator(".boards-btn")).toBeHidden();
  });
});
