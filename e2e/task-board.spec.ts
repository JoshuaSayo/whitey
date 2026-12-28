import { expect, test, type Page } from "@playwright/test";
import type { Item, NoteItem, ShapeItem } from "../src/model/types";

// A Monday. Dates are written without a year, so the clock has to stand still.
const NOW = new Date(2026, 11, 28, 14, 0);

async function start(page: Page, o: { phone?: boolean; items?: Item[]; sketchy?: boolean } = {}) {
  await page.clock.install({ time: NOW });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(({ phone, sketchy }) => {
    if (!localStorage.getItem("whitey.settings")) localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, sketchy }));
    if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
  }, { phone: !!o.phone, sketchy: !!o.sketchy });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
  if (o.items) await page.evaluate((items) => {
    const ed = (window as any).whitey.editor;
    ed.setView({ x: 0, y: 0, zoom: 1 });
    ed.commit(items, "Plan", []);
  }, o.items);
}
const items = (page: Page): Promise<Item[]> => page.evaluate(() => (window as any).whitey.editor.items);
const note = (id: string, text: string, x: number, y: number, extra: Partial<NoteItem> = {}): NoteItem =>
  ({ id, type: "note", x, y, w: 180, h: 100, text, color: "#fff1a6", fontSize: 18, ...extra });
const notes = async (page: Page) => (await items(page)).filter((i): i is NoteItem => i.type === "note").map((n) => n.text);
const dialog = (page: Page) => page.getByRole("dialog");
const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), key);

test("a hand-drawn Task board takes a brain dump, and its dates are in the Dates list", async ({ page }) => {
  await start(page, { sketchy: true });
  await page.evaluate(() => void (window as any).whitey.newBoard());
  await dialog(page).getByRole("button", { name: /Task board/ }).click();
  await page.getByRole("button", { name: "Brain dump" }).click();
  const board = await items(page);
  expect(board.filter((i) => i.type === "shape").every((i) => (i as ShapeItem).sketch)).toBe(true);

  const list = page.getByLabel("Thoughts, one per line");
  await list.fill("Finish chapter 3 by Jan 9\n\nNew shoes\nCall Bea tomorrow");
  // Closing by accident keeps the list.
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window as any).whitey.brainDump());
  await expect(list).toHaveValue(/New shoes/);
  await dialog(page).getByRole("button", { name: "Choose cards" }).click();
  await expect(dialog(page).getByRole("listitem")).toHaveCount(3);
  await dialog(page).getByRole("checkbox", { name: /New shoes/ }).uncheck();
  await dialog(page).getByRole("button", { name: "Edit list" }).click();
  await dialog(page).getByRole("button", { name: "Choose cards" }).click();
  await expect(dialog(page).getByRole("checkbox", { name: /New shoes/ })).not.toBeChecked();
  await expect(dialog(page).getByRole("listitem").last()).toContainText("In Dates: Dec 29");
  await dialog(page).getByRole("button", { name: "Add 2 cards" }).click();
  const after = await notes(page);
  expect(after.slice(-2)).toEqual(["Finish chapter 3 by Jan 9", "Call Bea tomorrow (Dec 29)"]);
  expect(after).toHaveLength(6);

  await page.keyboard.press("Control+f");
  const bar = page.locator("#find-bar");
  await bar.getByRole("button", { name: "Dates", exact: true }).click();
  await expect(bar.locator(".find-date-line")).toHaveText([/Call Bea tomorrow.*Tue, Dec 29 · tomorrow/, /Finish chapter 3.*Sat, Jan 9, 2027 · in 12 days/]);
  // A card in Done is finished.
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.commit(ed.items.map((i: any) => (i.text?.startsWith("Call Bea") ? { ...i, x: i.x + 660 } : i)), "Move");
  });
  await expect(bar.locator(".find-date-line")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.evaluate(() => { const ed = (window as any).whitey.editor; ed.undo(); ed.undo(); });
  expect(await items(page)).toEqual(board);
});

test("Brain dump on another board makes the columns beside what is there", async ({ page }) => {
  await start(page, { items: [note("n", "Mine", 500, 300)] });
  await page.evaluate(() => (window as any).whitey.brainDump());
  await page.getByLabel("Thoughts, one per line").fill("One");
  await dialog(page).getByRole("button", { name: "Choose cards" }).click();
  await expect(dialog(page)).toContainText("Whitey adds To do, Doing and Done");
  await dialog(page).getByRole("button", { name: "Add 1 card" }).click();
  expect((await items(page)).filter((i) => i.type === "shape")).toHaveLength(3);
  expect(await notes(page)).toEqual(["Mine", "One"]);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toHaveLength(1);
});

/** Three handwritten lines, two of them selected. The pretend reader knows what they say. */
async function writing(page: Page, phone = false) {
  await page.addInitScript(() => localStorage.setItem("whitey.e2e.ink", JSON.stringify({ texts: { a: "Exam Jan 5", b: "Cal Bea", c: "not this one" } })));
  await start(page, { phone });
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    const pen = (id: string, y: number) => ({
      id, type: "stroke", color: "#755aeb", width: 3, pressure: false, points: [60, y, .5, 72, y + 35, .5, 84, y, .5, 200, y + 30, .5],
    });
    ed.setView({ x: 0, y: 0, zoom: 1 });
    ed.setTool("lasso");
    ed.commit([pen("a", 180), pen("b", 260), pen("c", 340)], "Ink", ["a", "b"]);
  });
}

test("Brain dump reads the selected handwriting, and the words can be fixed first", async ({ page }) => {
  await writing(page);
  await page.locator("#contextbar").getByRole("button", { name: "Board tools" }).click();
  await page.locator(".popover").getByText("Brain dump", { exact: true }).click();
  const line = (n: number) => page.getByLabel("Handwritten line " + n, { exact: true });
  await expect(line(1)).toHaveValue("Exam Jan 5");
  await expect(line(3)).toHaveCount(0);
  await line(2).fill("Call Bea");
  const use = dialog(page).getByRole("button", { name: "Use these words" });
  await use.click();
  const list = page.getByLabel("Thoughts, one per line");
  await expect(list).toHaveValue("Exam Jan 5\nCall Bea");
  // Opened again, the fixed words are still there and no line is added twice.
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window as any).whitey.brainDump());
  await expect(line(2)).toHaveValue("Call Bea");
  await use.click();
  await expect(list).toHaveValue("Exam Jan 5\nCall Bea");
  // Corrected once more: the new words take the place of the old ones.
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window as any).whitey.brainDump());
  await line(2).fill("Call Bea soon");
  await use.click();
  await expect(list).toHaveValue("Exam Jan 5\nCall Bea soon");
  await dialog(page).getByRole("button", { name: "Choose cards" }).click();
  await expect(dialog(page).getByRole("listitem").first()).toContainText("In Dates");
  await dialog(page).getByRole("button", { name: "Add 2 cards" }).click();
  expect(await notes(page)).toEqual(["Exam Jan 5", "Call Bea soon"]);
  expect((await items(page)).filter((i) => i.type === "stroke")).toHaveLength(3);
});

test("Brain dump can be typed instead of read, and says how to use handwriting that isn't selected", async ({ page }) => {
  await writing(page);
  await page.evaluate(() => { (window as any).whitey.platform.recognizeInk = async () => { throw Error("offline"); }; });
  await page.evaluate(() => (window as any).whitey.brainDump());
  await expect(dialog(page).getByRole("button", { name: "Use these words" })).toBeDisabled();
  await dialog(page).getByRole("button", { name: "Type instead" }).click();
  await expect(page.getByLabel("Thoughts, one per line")).toBeFocused();
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window as any).whitey.editor.select([]));
  await page.evaluate(() => (window as any).whitey.brainDump());
  await expect(dialog(page)).toContainText("Written by hand already?");
});

for (const [width, height] of [[1280, 800], [1024, 700], [800, 600]]) test(`after a long brain dump the first card can be read at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  // A PC with a touch screen keeps more room between the bar and the cards.
  await page.addInitScript(() => Object.defineProperty(navigator, "maxTouchPoints", { get: () => 10 }));
  await start(page);
  await page.evaluate(() => (window as any).whitey.brainDump());
  await dialog(page).getByRole("textbox").fill(Array.from({ length: 30 }, (_, i) => `Thought ${i + 1}`).join("\n"));
  await dialog(page).getByRole("button", { name: "Choose cards" }).click();
  await dialog(page).getByRole("button", { name: "Add 30 cards" }).click();
  const gap = () => page.evaluate(() => {
    const { items, view } = (window as any).whitey.editor;
    const first = items.find((i: any) => i.text === "Thought 1");
    return view.zoom < 0.5 ? -1 : (first.y - view.y) * view.zoom - document.querySelector("#contextbar")!.getBoundingClientRect().bottom;
  });
  await expect(page.locator("#contextbar")).toBeVisible();
  await expect.poll(gap).toBeGreaterThanOrEqual(0);
});

test("Dates jumps to a line, sets a reminder, and shows it when it is due", async ({ page }) => {
  await start(page, { items: [note("a", "Exam Jan 5", 4000, 3000), note("b", "Party\nDec 28 3pm", 200, 300), note("c", "Paid Dec 20", 200, 500)] });
  await page.keyboard.press("Control+f");
  const bar = page.locator("#find-bar");
  await bar.getByRole("button", { name: "Dates", exact: true }).click();
  await expect(bar.getByRole("heading")).toHaveText(["Today", "Coming up", "Passed"]);
  const before = await page.evaluate(() => (window as any).whitey.editor.view);
  await bar.getByRole("button", { name: /^Exam/ }).click();
  const ping = page.locator(".find-ping"), panel = bar.locator(".find-tasks");
  await expect(ping).toBeVisible();
  expect((await ping.boundingBox())!.y).toBeGreaterThan((await panel.boundingBox())!.y + (await panel.boundingBox())!.height - 2);
  await bar.getByRole("button", { name: "Back to last view" }).click();
  expect(await page.evaluate(() => (window as any).whitey.editor.view)).toEqual(before);

  await bar.getByRole("button", { name: "Remind me: Exam Jan 5" }).click();
  await expect(dialog(page)).toContainText("Whitey can only remind you while it's open");
  const when = dialog(page).getByLabel("When");
  await expect(when).toHaveValue("2027-01-05T09:00");
  await when.fill("2026-12-28T13:00");
  await dialog(page).getByRole("button", { name: "Set reminder" }).click();
  await expect(dialog(page).getByRole("alert")).toHaveText(/still ahead/);
  await when.fill("2027-01-04T19:00");
  await dialog(page).getByRole("button", { name: "Set reminder" }).click();
  await expect(bar.getByRole("button", { name: /^Reminder Mon, Jan 4, 2027 at 7:00/ })).toHaveAttribute("aria-pressed", "true");

  // Written time first, and otherwise the day and hour she chose the last time.
  await bar.getByRole("button", { name: /^Remind me: Dec 28 3pm/ }).click();
  await expect(when).toHaveValue("2026-12-28T15:00");
  await dialog(page).getByRole("button", { name: "Set reminder" }).click();
  expect((await stored(page, "whitey.habits")).reminder).toEqual({ before: 1, minutes: 1140 });
  await page.keyboard.press("Escape");

  await page.clock.fastForward("59:00");
  await expect(dialog(page)).toBeHidden();
  await page.clock.fastForward("01:30");
  await expect(dialog(page)).toContainText("Dec 28 3pm");
  await dialog(page).getByRole("button", { name: "In an hour" }).click();
  await expect.poll(async () => (await stored(page, "whitey.reminders")).every((r: any) => r.at > new Date(2026, 11, 28, 16).getTime())).toBe(true);
  await page.clock.fastForward("30:00");
  await expect(dialog(page)).toBeHidden();
  await page.clock.fastForward("31:00");
  await dialog(page).getByRole("button", { name: "Show Dec 28 3pm" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect.poll(() => stored(page, "whitey.reminders")).toHaveLength(1);
});

test("a reminder that passed while Whitey was closed shows at the next start, for another board too", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("whitey.reminders", JSON.stringify([
    { id: "r1", board: "main", item: "a", text: "Exam Dec 27", at: new Date(2026, 11, 27, 9).getTime() },
    { id: "r2", board: "gone", item: "z", text: "Later", at: new Date(2027, 5, 1).getTime() }, { bad: true },
  ])));
  await start(page);
  await page.clock.fastForward(5000);
  await expect(dialog(page)).toContainText("Exam Dec 27");
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect.poll(async () => (await stored(page, "whitey.reminders")).map((r: any) => r.id)).toEqual(["r2"]);
  await page.keyboard.press("Control+f");
  await page.locator("#find-bar").getByRole("button", { name: "Dates", exact: true }).click();
  await page.getByRole("button", { name: "Change reminder: Later" }).click();
  await dialog(page).getByRole("button", { name: "Remove" }).click();
  await expect.poll(() => stored(page, "whitey.reminders")).toEqual([]);
});

test("writing a date offers a reminder, and stops after three that she lets pass", async ({ page }) => {
  await start(page, { items: [note("n", "", 400, 300)] });
  const write = async (text: string) => {
    await page.evaluate(() => (window as any).whitey.ui.editNote("n"));
    await page.keyboard.press("Control+a");
    await page.keyboard.type(text);
    await page.evaluate(() => (window as any).whitey.ui.commitNoteEdit());
  };
  const offer = page.locator(".toast-msg", { hasText: "Want a reminder?" });
  await write("Buy milk");
  await expect(offer).toHaveCount(0);
  await write("Trip Jan 8");
  await expect(offer).toContainText("Fri, Jan 8, 2027");
  await offer.getByRole("button", { name: "Remind me" }).click();
  await dialog(page).getByRole("button", { name: "Set reminder" }).click();
  for (const day of [9, 10, 11]) {
    await write(`Trip Jan ${day}`);
    await expect(offer).toHaveCount(1);
    await page.clock.fastForward(8000);
    await expect(offer).toHaveCount(0);
  }
  await write("Trip Jan 12");
  await expect(offer).toHaveCount(0);
});

test("tomorrow in a text box gets its day when she takes the reminder, in the style of the word", async ({ page }) => {
  const box = { id: "t", type: "text", x: 300, y: 300, w: 200, h: 30, text: "Notes", color: "#26262e", fontSize: 24 } as Item;
  await start(page, { items: [box] });
  const words = () => page.evaluate(() => (window as any).whitey.editor.items.find((i: any) => i.id === "t").text);
  await page.evaluate(() => (window as any).whitey.ui.editNote("t"));
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Call Bea tomorrow");
  await page.evaluate(() => (window as any).whitey.ui.commitNoteEdit());
  expect(await words()).toBe("Call Bea tomorrow");
  await page.locator(".toast-msg", { hasText: "Want a reminder?" }).getByRole("button", { name: "Remind me" }).click();
  expect(await words()).toBe("Call Bea tomorrow (Dec 29)");
  await dialog(page).getByRole("button", { name: "Set reminder" }).click();
  await page.locator(".find-btn").click();
  await page.getByRole("button", { name: "Dates", exact: true }).click();
  await expect(page.locator(".find-bell")).toHaveAttribute("aria-pressed", "true");
});

test("a reminder stays when its board can't open because all tabs are taken", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const app = (window as any).whitey;
    app.tabs = { ...app.tabs, tabs: [...app.tabs.tabs, ...Array.from({ length: 30 - app.tabs.tabs.length }, (_, i) => ({ id: "x" + i, name: "X" }))], closed: [{ id: "far", name: "Far", closedAt: Date.now() }] };
    localStorage.setItem("whitey.reminders", JSON.stringify([{ id: "r", board: "far", item: "n", text: "Far one", at: Date.now() - 1000 }]));
    app.reminders.check();
  });
  await dialog(page).getByRole("button", { name: "Show Far one" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect.poll(async () => (await stored(page, "whitey.reminders"))[0].at > (await page.evaluate(() => Date.now())) + 3_000_000).toBe(true);
});

test("Continue adds the next in a row, again and again", async ({ page }) => {
  await start(page, { items: [1, 2, 3].map((n) => note("n" + n, `Episode ${n}`, n * 200 - 100, 300)) });
  await page.evaluate(() => { const ed = (window as any).whitey.editor; ed.setTool("lasso"); ed.select(["n1", "n2", "n3"]); });
  const next = page.getByRole("button", { name: "Continue", exact: true });
  await next.click();
  await next.click();
  expect(await notes(page)).toEqual(["Episode 1", "Episode 2", "Episode 3", "Episode 4", "Episode 5"]);
  expect(((await items(page))[4] as NoteItem).x).toBe(900);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toHaveLength(4);
  await page.evaluate(() => { const ed = (window as any).whitey.editor; ed.commit(ed.items.map((i: any) => (i.id === "n2" ? { ...i, text: "Other" } : i)), "Edit"); });
  await expect(next).toHaveCount(0);
});

test("the menu shows commands she uses often, and Preferences forgets them", async ({ page }) => {
  await start(page);
  const open = async () => page.evaluate(() => document.querySelector<HTMLElement>('[data-tour="menu"], .menu-btn')!.click());
  const menu = page.locator(".main-menu");
  for (let i = 0; i < 3; i++) {
    await open();
    await expect(menu.locator(".command-often")).toHaveCount(0);
    await menu.locator("input").fill("about");
    await menu.getByRole("button", { name: "About Whitey" }).click();
    await page.keyboard.press("Escape");
  }
  await open();
  const often = menu.getByRole("group", { name: "You use often" });
  await expect(often.getByRole("button")).toHaveText(["About Whitey"]);
  await often.getByRole("button").click();
  await expect(dialog(page)).toContainText("Whitey");
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window as any).whitey.openPreferences());
  const card = page.locator('[data-pref-card="learned"]');
  await card.getByRole("button", { name: "Forget what it learned" }).click();
  await card.getByRole("button", { name: /Sure/ }).click();
  expect(await stored(page, "whitey.habits")).toBeNull();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });

  test("Brain dump and Dates fit", async ({ page }) => {
    await start(page, { phone: true, items: [note("a", "A long line about the school exam on Jan 5", 3000, 100)] });
    await page.locator(".find-btn").tap();
    const bar = page.locator("#find-bar");
    await bar.getByRole("button", { name: "Dates", exact: true }).tap();
    expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    for (const b of await bar.locator(".find-lists button").all()) expect(await b.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await bar.locator(".find-date-line").tap();
    await expect(page.locator(".find-ping")).toBeVisible();
    await bar.getByRole("button", { name: /^Remind me/ }).tap();
    const box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    await dialog(page).getByRole("button", { name: "Cancel" }).tap();
    await bar.getByRole("button", { name: "Close find" }).tap();
    await page.evaluate(() => (window as any).whitey.brainDump());
    await page.getByLabel("Thoughts, one per line").fill(Array.from({ length: 30 }, (_, i) => `Thought ${i}`).join("\n"));
    await dialog(page).getByRole("button", { name: "Choose cards" }).tap();
    const add = dialog(page).getByRole("button", { name: "Add 30 cards" });
    await expect(add).toBeInViewport({ ratio: 1 });
    await add.tap();
    expect(await notes(page)).toHaveLength(31);
  });

  test("handwriting for Brain dump fits", async ({ page }) => {
    await writing(page, true);
    await page.locator("#contextbar").getByRole("button", { name: "Board tools" }).tap();
    await page.locator(".popover").getByText("Brain dump", { exact: true }).tap();
    const use = dialog(page).getByRole("button", { name: "Use these words" });
    const first = page.getByLabel("Handwritten line 1", { exact: true });
    await first.fill("Exam Jan 5");
    await expect(use).toBeInViewport({ ratio: 1 });
    expect(await dialog(page).evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
    for (const b of await dialog(page).locator(".actions button:visible").all()) expect(await b.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await use.tap();
    await expect(page.getByLabel("Thoughts, one per line")).toHaveValue("Exam Jan 5\nCal Bea");
  });

  test("new cards can be read on a new Task board, and a reminder's time shows whole", async ({ page }) => {
    await page.setViewportSize({ width: 392, height: 800 });
    await start(page, { phone: true });
    await page.evaluate(() => void (window as any).whitey.newBoard());
    await dialog(page).getByRole("button", { name: /Task board/ }).tap();
    await page.evaluate(() => (window as any).whitey.brainDump());
    await page.getByLabel("Thoughts, one per line").fill("Exam Jan 5\nTwo\nThree\nFour\nFive\nSix");
    await dialog(page).getByRole("button", { name: "Choose cards" }).tap();
    await dialog(page).getByRole("button", { name: "Add 6 cards" }).tap();
    await expect.poll(() => page.evaluate(() => (window as any).whitey.editor.view.zoom)).toBeGreaterThanOrEqual(0.5);
    await page.locator("#contextbar .dock-done").tap();
    await page.locator(".find-btn").tap();
    const bar = page.locator("#find-bar");
    await bar.getByRole("button", { name: "Dates", exact: true }).tap();
    await bar.getByRole("button", { name: /^Remind me/ }).tap();
    // The field has the row to itself, so the phone's own button fits beside AM and PM.
    const field = (await dialog(page).locator("input").boundingBox())!, box = (await dialog(page).boundingBox())!;
    expect(field.width).toBeGreaterThan(box.width - 60);
  });
});
