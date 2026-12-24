import { expect, test, type Page } from "@playwright/test";

async function setup(p: Page, opts: { phone?: boolean; closed?: number; stray?: boolean } = {}) {
  await p.addInitScript((o) => {
    if (localStorage.getItem("whitey.workspace")) return;
    const save = (key: string, value: unknown) => localStorage.setItem("whitey." + key, JSON.stringify(value));
    const doc = { format: "whitey", version: 19, items: [], view: { x: 0, y: 0, zoom: 1 } };
    if (o.phone) localStorage.setItem("whitey.e2e.mobile", "1");
    save("settings", { tourDone: true });
    const old = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const closed = Array.from({ length: o.closed ?? 1 }, (_, i) => ({ id: "past" + i, name: "Old sketch " + (i + 1), closedAt: old - i }));
    save("tabs", {
      version: 1,
      active: "main",
      tabs: [
        { id: "main", name: "Sketchbook" },
        { id: "ref2", name: "Colour study" },
      ],
      closed,
    });
    save("workspace", doc);
    for (const id of ["ref2", ...closed.map((c) => c.id), ...(o.stray ? ["stray1"] : [])]) save("board." + id, doc);
  }, opts);
  await p.goto("/");
  await p.waitForFunction(() => !!(window as any).whitey?.editor && !(window as any).whitey.editor.readOnly);
}
const panel = (p: Page) => p.locator("#boards-panel");
const open = (p: Page) => p.locator(".boards-open").click();
const row = (p: Page, name: string) => panel(p).locator(".bp-board").filter({ hasText: name });
const setting = (p: Page, key: string) => p.evaluate((k) => JSON.parse(localStorage.getItem("whitey.settings")!)[k], key);
const more = async (p: Page, name: string) => {
  await panel(p).getByRole("button", { name: "More for " + name }).click();
};

test("Boards lists open and long closed boards, opens them, and remembers being open", async ({ page: p }) => {
  await setup(p);
  await expect(panel(p)).toBeHidden();
  await open(p);
  await expect(panel(p).locator(".bp-board")).toHaveCount(3);
  await expect(panel(p).getByLabel("Find a board")).toBeHidden();
  await row(p, "Colour study").locator(".bp-go").click();
  await expect(p.locator('.tab[aria-selected="true"]')).toContainText("Colour study");
  // A board closed three months ago is still here and opens in a tab.
  await row(p, "Old sketch 1").locator(".bp-go").click();
  await expect(p.locator('.tab[aria-selected="true"]')).toContainText("Old sketch 1");
  await expect(panel(p)).toBeVisible();
  await expect.poll(async () => (await setting(p, "boardsPanel"))?.open).toBe(true);
  await p.reload();
  await expect(panel(p)).toBeVisible();
  // B hides it, and presenting hides it too.
  await p.locator("#stage").click({ position: { x: 900, y: 500 } });
  await p.keyboard.press("b");
  await expect(panel(p)).toBeHidden();
});

test("folders: make one, move boards by menu and by dragging, rename, remove, all kept", async ({ page: p }) => {
  await setup(p);
  await open(p);
  await panel(p).getByRole("button", { name: "New folder" }).click();
  await panel(p).getByLabel("Folder name").fill("Night   train");
  await p.keyboard.press("Enter");
  const folder = panel(p).locator(".bp-folder");
  await expect(folder).toContainText("Night train");
  await expect(panel(p)).toContainText("Drag a board here");

  await more(p, "Old sketch 1");
  await panel(p).getByRole("button", { name: "Move to folder" }).click();
  await panel(p).locator(".bp-move").getByRole("button", { name: "Night train" }).click();
  await expect(folder.locator("small")).toHaveText("1");

  const from = (await row(p, "Colour study").boundingBox())!;
  const to = (await folder.boundingBox())!;
  await p.mouse.move(from.x + 80, from.y + 15);
  await p.mouse.down();
  await p.mouse.move(to.x + 90, to.y + 18, { steps: 8 });
  await expect(folder).toHaveClass(/drop/);
  await p.mouse.up();
  await expect(folder.locator("small")).toHaveText("2");
  // Letting go doesn't open the board.
  await expect(p.locator('.tab[aria-selected="true"]')).toContainText("Sketchbook");

  await more(p, "Night train");
  await panel(p).getByRole("button", { name: "Rename" }).click();
  await panel(p).getByLabel("Folder name").fill("Novel");
  await panel(p).getByRole("button", { name: "Done" }).click();
  await expect.poll(async () => [await setting(p, "boardFolders"), await setting(p, "boardLabels")]).toEqual([
    ["Novel"],
    { past0: { collection: "Novel" }, ref2: { collection: "Novel" } },
  ]);
  await p.reload();
  await expect(panel(p).locator(".bp-board.in")).toHaveCount(2);

  await more(p, "Novel");
  await panel(p).getByRole("button", { name: "Remove folder" }).click();
  await expect(folder).toHaveCount(0);
  await expect(panel(p).locator(".bp-board")).toHaveCount(3);
});

test("rename, star, close and put away", async ({ page: p }) => {
  await setup(p, { stray: true });
  await open(p);
  // A board file no list knew waits under Put away.
  const away = panel(p).locator(".bp-away");
  await expect(away.locator("small")).toHaveText("1");

  await more(p, "Colour study");
  await panel(p).getByRole("button", { name: "Star", exact: true }).click();
  await expect(panel(p).locator(".bp-board.star")).toContainText("Colour study");

  await more(p, "Old sketch 1");
  await panel(p).getByRole("button", { name: "Rename" }).click();
  await panel(p).getByLabel("Board name").fill("Lantern");
  await p.keyboard.press("Enter");
  await expect(row(p, "Lantern")).toHaveCount(1);
  // Esc keeps the name.
  await more(p, "Lantern");
  await panel(p).getByRole("button", { name: "Rename" }).click();
  await p.keyboard.type("Nope");
  await p.keyboard.press("Escape");
  await expect(row(p, "Lantern")).toHaveCount(1);

  await more(p, "Sketchbook");
  await expect(panel(p).getByRole("button", { name: "Put away", exact: true })).toHaveCount(0);
  await panel(p).getByRole("button", { name: "Close tab" }).click();
  await expect(p.locator(".tab")).toHaveCount(1);
  await more(p, "Sketchbook");
  await panel(p).locator(".bp-actions").getByRole("button", { name: "Put away" }).click();
  await expect(row(p, "Sketchbook")).toHaveCount(0);
  await expect(away.locator("small")).toHaveText("2");
  await away.locator(".bp-go").click();
  await more(p, "Sketchbook");
  await panel(p).getByRole("button", { name: "Back to the list" }).click();
  await expect(panel(p).locator(".bp-board.loose").filter({ hasText: "Sketchbook" })).toHaveCount(1);
});

test("Find a board shows with many boards and looks in folders", async ({ page: p }) => {
  await setup(p, { closed: 12 });
  await open(p);
  const find = panel(p).getByLabel("Find a board");
  await find.fill("sketch 11");
  await expect(panel(p).locator(".bp-board")).toHaveCount(1);
  await p.keyboard.press("Escape");
  await expect(panel(p).locator(".bp-board")).toHaveCount(14);
  await find.fill("zzz");
  await expect(panel(p)).toContainText("No board or folder has that name");
});

test("the panel fits beside every toolbar place, and hides when presenting", async ({ page: p }) => {
  await setup(p, { closed: 25 });
  await open(p);
  for (const pos of ["top", "bottom", "left", "right"]) {
    await p.evaluate((v) => {
      const ui = (window as any).whitey.ui;
      ui.setToolbarLayout({ ...ui.toolbarLayout, pos: v });
    }, pos);
    const hit = await p.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const a = box("#boards-panel");
      return ["#toolbar", "#statusbar", "#tabstrip"].filter((s) => {
        const b = box(s);
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      });
    });
    expect(hit, pos).toEqual([]);
  }
  await p.keyboard.press("F5");
  await expect(panel(p)).toBeHidden();
  await p.keyboard.press("Escape");
  await expect(panel(p)).toBeVisible();
});

test("phones: folders in the sheet, held sideways too, and Back closes it", async ({ page: p }) => {
  await p.setViewportSize({ width: 360, height: 740 });
  await setup(p, { phone: true, closed: 12 });
  await p.locator(".boards-btn").click();
  const sheet = p.locator(".boards-sheet");
  await sheet.getByRole("button", { name: "New folder" }).click();
  await sheet.getByLabel("Folder name").fill("Comics");
  await sheet.getByRole("button", { name: "Done" }).click();
  await sheet.getByRole("button", { name: "More for Colour study" }).click();
  await sheet.getByRole("button", { name: "Move to folder" }).click();
  await sheet.locator(".bp-move").getByRole("button", { name: "Comics" }).click();
  await expect(sheet.locator(".bp-board.in")).toContainText("Colour study");
  for (const [width, height] of [[360, 740], [740, 360], [320, 568]]) {
    await p.setViewportSize({ width, height });
    if (!(await sheet.isVisible())) await p.locator(".boards-btn").click();
    await expect(sheet.getByRole("button", { name: "New board" })).toBeInViewport();
    expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await sheet.locator(".bp-list").evaluate((el) => el.clientHeight)).toBeGreaterThan(80);
  }
  await p.goBack();
  await expect(sheet).toBeHidden();
});

test("little pictures: the board on screen follows drawing, and a found board gets one from its file", async ({ page: p }) => {
  await setup(p, { stray: true });
  await p.evaluate(() => {
    const at = "whitey.board.stray1";
    const doc = JSON.parse(localStorage.getItem(at)!);
    doc.items = [{ id: "s", type: "shape", kind: "rect", x1: 0, y1: 0, x2: 200, y2: 120, color: "#d6336c", width: 6 }];
    localStorage.setItem(at, JSON.stringify(doc));
  });
  const file = await p.evaluate(() => localStorage.getItem("whitey.board.stray1"));
  await open(p);
  await expect(row(p, "Sketchbook").locator("img")).toHaveCount(0);
  await p.mouse.move(700, 400);
  await p.mouse.down();
  await p.mouse.move(850, 480, { steps: 6 });
  await p.mouse.up();
  const picture = row(p, "Sketchbook").locator("img");
  await expect(picture).toHaveCount(1);
  const before = await picture.getAttribute("src");
  await p.mouse.move(700, 500);
  await p.mouse.down();
  await p.mouse.move(900, 380, { steps: 6 });
  await p.mouse.up();
  await expect(picture).not.toHaveAttribute("src", before!);

  await panel(p).locator(".bp-away .bp-go").click();
  await expect(panel(p).locator(".bp-board.away img")).toHaveCount(1);
  expect(await p.evaluate(() => localStorage.getItem("whitey.board.stray1"))).toBe(file);
});

test("a board held at the top or bottom of the list scrolls it", async ({ page: p }) => {
  await setup(p, { closed: 40 });
  await open(p);
  const list = panel(p).locator(".bp-list");
  const box = (await list.boundingBox())!;
  const scrolled = () => list.evaluate((el) => el.scrollTop);
  const from = (await row(p, "Colour study").boundingBox())!;
  await p.mouse.move(from.x + 80, from.y + 15);
  await p.mouse.down();
  await p.mouse.move(box.x + 90, box.y + box.height - 8, { steps: 6 });
  await expect.poll(scrolled).toBeGreaterThan(300);
  await p.mouse.move(box.x + 90, box.y + 4, { steps: 6 });
  await expect.poll(scrolled).toBe(0);
  await p.mouse.up();
  const still = await scrolled();
  await p.mouse.move(box.x + 90, box.y + box.height - 8);
  await p.waitForTimeout(200);
  expect(await scrolled()).toBe(still);
});

test("a phone on its side: room for the list, and the keyboard hides neither rename nor search", async ({ page: p }) => {
  await p.setViewportSize({ width: 740, height: 340 });
  await setup(p, { phone: true, closed: 12 });
  await p.locator(".boards-btn").click();
  const sheet = p.locator(".boards-sheet");
  const list = sheet.locator(".bp-list");
  expect(await list.evaluate((el) => el.clientHeight)).toBeGreaterThan(180);
  const board = sheet.locator(".bp-board").filter({ hasText: "Old sketch 5" });
  await sheet.getByRole("button", { name: "More for Old sketch 5" }).click();
  await expect(board).toBeInViewport({ ratio: 0.95 });
  await expect(sheet.getByRole("button", { name: "Put away", exact: true })).toBeInViewport({ ratio: 0.95 });
  await sheet.getByRole("button", { name: "Rename" }).click();
  // The keyboard takes most of the height.
  await p.setViewportSize({ width: 740, height: 140 });
  const name = sheet.getByLabel("Board name");
  await expect(name).toBeInViewport({ ratio: 0.95 });
  await expect(name).toBeFocused();
  await name.fill("Lantern");
  await p.keyboard.press("Enter");
  await expect(sheet.locator(".bp-board").filter({ hasText: "Lantern" })).toHaveCount(1);
  const find = sheet.getByLabel("Find a board");
  await find.fill("lant");
  await expect(find).toBeInViewport({ ratio: 0.95 });
  await expect(sheet.locator(".bp-board")).toHaveCount(1);
  await expect(sheet.locator(".bp-board")).toBeInViewport({ ratio: 0.95 });
});

test("pictures of crowded boards are drawn in short steps, and wait while the list scrolls", async ({ page: p }) => {
  await setup(p, { closed: 30 });
  await p.evaluate(() => {
    const brushes = ["leaves", "watercolor", "rough-ink", "charcoal"];
    for (let b = 0; b < 30; b++) {
      const at = "whitey.board.past" + b;
      const doc = JSON.parse(localStorage.getItem(at)!);
      doc.version = 20;
      doc.items = Array.from({ length: 60 }, (_, i) => ({
        id: "s" + i, type: "stroke", color: "#2f6f4f", width: 30, brush: brushes[i % 4],
        points: Array.from({ length: 40 }, (_, n) => [n * 25, i * 14 + Math.sin(n / 3) * 40, 0.5]).flat(),
      }));
      localStorage.setItem(at, JSON.stringify(doc));
    }
  });
  await open(p);
  const list = panel(p).locator(".bp-list");
  const pictures = panel(p).locator(".bp-board.loose img");
  const steps = await p.evaluate(async () => {
    const whitey = (window as any).whitey;
    const renderer = whitey.renderer;
    const real = renderer.drawItem;
    // How many lines one step draws, whatever this computer's speed.
    let inStep = 0;
    let most = 0;
    renderer.drawItem = function (...args: unknown[]) {
      if (!(args[0] as CanvasRenderingContext2D).canvas.isConnected) {
        if (!inStep++) setTimeout(() => (inStep = 0));
        most = Math.max(most, inStep);
      }
      return real.apply(this, args);
    };
    const el = document.querySelector("#boards-panel .bp-list")!;
    const shown = () => document.querySelectorAll("#boards-panel .bp-board.loose img").length;
    await new Promise((r) => setTimeout(r, 200));
    const before = shown();
    for (let i = 0; i < 25; i++) {
      el.scrollTop += 9;
      await new Promise((r) => setTimeout(r, 30));
    }
    const during = shown() - before;
    while (shown() < 4) await new Promise((r) => setTimeout(r, 50));
    return { during, most };
  });
  // One that was nearly done may still finish.
  expect(steps.during).toBeLessThanOrEqual(1);
  expect(steps.most).toBeLessThan(60);
  await expect(pictures.first()).toBeVisible();
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(panel(p).locator("[data-board=past29] img")).toHaveCount(1, { timeout: 20_000 });
});
