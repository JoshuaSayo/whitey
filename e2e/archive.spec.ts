import { test, expect, type Browser, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const picture = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const font = readFileSync("e2e/fixtures/test-font.ttf");
const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const pic = hash(picture) + ".png", type = hash(font) + ".ttf";
const note = (id: string, text: string, more = {}) => ({ id, type: "note", x: 100, y: 130, w: 165, h: 120, fontSize: 18, color: "#ffd960", text, ...more });
const doc = (items: object[], more = {}) => ({ format: "whitey", version: 29, items, view: { x: 0, y: 0, zoom: 1 }, ...more });
const button = (p: Page, name: string | RegExp) => p.getByRole("button", { name, exact: true });
const sheet = (p: Page) => p.locator(".archive");
const status = (p: Page) => sheet(p).locator("[role=status]");
const stored = (p: Page, key: string) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), key);
const tabs = (p: Page) => stored(p, "whitey.tabs");

type Seed = Record<string, unknown>;
async function start(p: Page, seed: Seed = {}) {
  await p.addInitScript((seed) => {
    if (sessionStorage.seed) return;
    sessionStorage.seed = "1";
    for (const [k, v] of Object.entries({ "whitey.settings": { tourDone: true }, ...seed })) localStorage.setItem(k, JSON.stringify(v));
  }, seed);
  await p.goto("/");
  await p.waitForFunction(() => (window as any).whitey?.editor && !(window as any).whitey.editor.readOnly);
}
async function open(p: Page, item: string) {
  await button(p, "Menu").click();
  await p.locator(".main-menu").getByText("Boards & backups", { exact: true }).click();
  await p.locator(".main-menu").getByText(item, { exact: true }).click();
  await expect(sheet(p)).toBeVisible();
}
async function backUp(p: Page) {
  await open(p, "Back up all boards");
  const saved = p.waitForEvent("download");
  await button(p, "Save backup").click();
  const file = await saved;
  await expect(sheet(p).locator("h3")).toHaveText("Saved");
  return { name: file.suggestedFilename(), buffer: readFileSync(await file.path()), mimeType: "application/octet-stream" };
}
type File = Awaited<ReturnType<typeof backUp>>;
async function pick(p: Page, file: File, label = "Choose a file") {
  const chooser = p.waitForEvent("filechooser");
  await button(p, label).click();
  await (await chooser).setFiles(file);
}
const story: Seed = {
  "whitey.workspace": doc([note("a", "Chapter one", { photo: pic, jump: { kind: "spot", id: "s1", board: "b222" } })]),
  "whitey.board.b222": doc([
    note("b", "People", { jump: { kind: "spot", id: "s0", board: "main" } }),
    { ...note("t", "A train"), type: "text", font: type, fontName: "Blocks" },
  ], { spots: [{ id: "s1", name: "Start", x: 0, y: 0, zoom: 1 }] }),
  "whitey.board.b333": doc([note("c", "Old plan")]),
  "whitey.tabs": {
    version: 1, active: "b222",
    tabs: [{ id: "main", name: "Story" }, { id: "b222", name: "Characters" }],
    closed: [{ id: "b333", name: "Old", closedAt: Date.now() }],
  },
  "whitey.settings": { tourDone: true, boardLabels: { main: { star: true, collection: "Comics" } } },
};
async function addFiles(p: Page) {
  await p.evaluate(async ({ files }) => {
    const { platform } = (window as any).whitey;
    for (const [name, b64, isFont] of files) {
      const bytes = Uint8Array.from(atob(b64 as string), (c) => c.charCodeAt(0));
      await (isFont ? platform.saveFont(name, bytes) : platform.saveAsset(name, bytes));
    }
  }, { files: [[pic, picture.toString("base64"), false], [type, font.toString("base64"), true]] });
}
const fresh = async (browser: Browser, seed: Seed = {}) => {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await start(p, seed);
  return p;
};

test("a backup brings every board back on a fresh install, with tabs, links, pictures, fonts and stars", async ({ page: a, browser }) => {
  await start(a, story);
  await addFiles(a);
  // Typed a moment ago and not saved yet: it must be in the file.
  await a.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.commit([...ed.items, { ...ed.items[0], id: "late", text: "Just typed", x: 500, jump: undefined }]);
  });
  const file = await backUp(a);
  expect(file.name).toMatch(/^Whitey backup \d{4}-\d\d-\d\d\.whiteybackup$/);
  await expect(sheet(a)).toContainText("3 boards · 1 picture · 1 font");

  const b = await fresh(browser);
  await open(b, "Restore all boards");
  await pick(b, file);
  await expect(sheet(b).locator("label strong")).toHaveText(["Story", "Characters", "Old", "Preferences"]);
  await expect(sheet(b).locator("label").nth(2)).toContainText("1 note · closed tab");
  // Looking inside adds nothing.
  expect(await b.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("whitey.board.")))).toEqual([]);
  await button(b, "Restore 3 boards").click();
  await expect(sheet(b)).toBeHidden();
  await expect(b.getByText("Restored 3 boards. 1 of them is closed. Find it in Boards.")).toBeVisible();

  const list = await tabs(b);
  expect(list.tabs.map((t: any) => t.name)).toEqual(["Story", "Characters"]);
  expect(list.active).toBe("b222");
  expect(list.closed.map((t: any) => [t.id, t.name])).toEqual([["b333", "Old"]]);
  const main = list.tabs[0].id;
  expect(main).not.toBe("main");
  expect((await stored(b, "whitey.board." + main)).items[0].jump).toEqual({ kind: "spot", id: "s1", board: "b222" });
  const people = await stored(b, "whitey.board.b222");
  expect(people.items[0].jump.board).toBe(main);
  expect(people.items.map((i: any) => i.text)).toEqual(["People", "A train", "Just typed"]);
  expect(people.spots[0].name).toBe("Start");
  expect(await b.evaluate(() => (window as any).whitey.editor.items.map((i: any) => i.text))).toContain("Just typed");
  const files = await b.evaluate(async ([pic, type]) => {
    const { platform, fonts } = (window as any).whitey;
    return [(await platform.readAsset(pic)).length, (await platform.readFont(type)).length, fonts.library.length];
  }, [pic, type]);
  expect(files).toEqual([picture.length, font.length, 1]);
  await expect.poll(async () => (await stored(b, "whitey.settings")).boardLabels).toEqual({ [main]: { star: true, collection: "Comics" } });
  // Still there after a restart.
  await b.reload();
  await expect(b.locator(".tab")).toHaveCount(2);
});

test("on the same device, only what differs is ticked and the board here stays as it is", async ({ page: p }) => {
  await start(p, story);
  await addFiles(p);
  const file = await backUp(p);
  await button(p, "Done").click();
  await open(p, "Restore all boards");
  await pick(p, file);
  await expect(status(p)).toHaveText("These boards are already on this device.");
  await expect(sheet(p).locator("input:checked")).toHaveCount(0);
  await expect(button(p, "Restore")).toBeDisabled();
  await button(p, "Close").click();

  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.commit(ed.items.map((i: any) => (i.id === "b" ? { ...i, text: "Changed" } : i)));
  });
  await open(p, "Restore all boards");
  await pick(p, file);
  await expect(sheet(p).locator("input:checked")).toHaveCount(1);
  await button(p, "Restore 1 board").click();
  await expect(sheet(p)).toBeHidden();
  const list = await tabs(p);
  expect(list.tabs.map((t: any) => t.name)).toEqual(["Story", "Characters", "Characters 2"]);
  expect(list.active).toBe("b222");
  expect((await stored(p, "whitey.board.b222")).items[0].text).toBe("Changed");
  const copy = await stored(p, "whitey.board." + list.tabs[2].id);
  expect(copy.items[0].text).toBe("People");
  // Its link still opens the Story board that was already here.
  expect(copy.items[0].jump.board).toBe("main");
});

test("a damaged board uses its previous save, and wrong or newer files explain themselves", async ({ page: p, browser }) => {
  await start(p, {
    ...story,
    "whitey.board.b333": { format: "whitey", version: 99, items: [] },
    "whitey.board.b222.prev": doc([note("old", "Save before")]),
    "whitey.tabs": { ...(story["whitey.tabs"] as object), active: "main" },
  });
  await p.evaluate(() => localStorage.setItem("whitey.board.b222", '{"format":"whitey","items":[{'));
  const file = await backUp(p);
  await expect(sheet(p)).toContainText("The latest save of “Characters” is damaged. The backup has the best copy there is.");
  await expect(sheet(p)).toContainText("1 picture or font file used on your boards or in My Stuff could not be found");

  const b = await fresh(browser);
  await open(b, "Restore all boards");
  for (const text of ["not a backup", JSON.stringify(doc([])), '{"manifest":"{}","boards":{},"files":{}}']) {
    await pick(b, { ...file, buffer: Buffer.from(text) });
    await expect(status(b)).toHaveText("This is not a Whitey backup, or the file is damaged.");
  }
  await pick(b, file);
  const rows = sheet(b).locator("label");
  await expect(rows.nth(2)).toContainText("Needs a newer Whitey");
  await expect(rows.nth(2).locator("input")).toBeDisabled();
  await button(b, "Restore 2 boards").click();
  await expect(b.getByText("Restored 2 boards. 1 picture or font file could not be brought back.")).toBeVisible();
  const list = await tabs(b);
  expect((await stored(b, "whitey.board.b222")).items[0].text).toBe("Save before");
  expect(list.closed).toEqual([]);

  // The Open command points to the right place.
  const chooser = b.waitForEvent("filechooser");
  await b.evaluate(() => void (window as any).whitey.openBoard());
  await (await chooser).setFiles(file);
  await expect(b.getByText("This file holds all your boards.")).toBeVisible();
});

test("when storage runs out, a restore stops and the boards here are unchanged", async ({ page: p, browser }) => {
  await start(p, story);
  const file = await backUp(p);
  const b = await fresh(browser, { "whitey.workspace": doc([note("mine", "Keep me")]) });
  await open(b, "Restore all boards");
  await pick(b, file);
  const before = await tabs(b);
  await b.evaluate(() => {
    const { platform } = (window as any).whitey, save = platform.saveWorkspace.bind(platform);
    let n = 0;
    platform.saveWorkspace = (json: string, id: string) => (n++ ? Promise.reject(Error("No space left on device")) : save(json, id));
  });
  await button(b, "Restore 3 boards").click();
  await expect(status(b)).toContainText("No space left on device");
  expect(await tabs(b)).toEqual(before);
  expect(await b.evaluate(() => (window as any).whitey.editor.readOnly)).toBe(false);
  await button(b, "Close").click();
  await expect(b.locator(".tab")).toHaveCount(1);
  expect((await stored(b, "whitey.workspace")).items[0].text).toBe("Keep me");
});

test("fits a small phone, keeps long lists scrolling and Back closes it", async ({ browser }) => {
  const p = await (await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true })).newPage();
  const many = Array.from({ length: 14 }, (_, i) => ({ id: "b" + String(i).padStart(4, "0"), name: "A board with quite a long name " + i }));
  await start(p, {
    "whitey.e2e.mobile": 1,
    "whitey.tabs": { version: 1, active: many[0].id, tabs: many, closed: [] },
    ...Object.fromEntries(many.map((t, i) => ["whitey.board." + t.id, doc([note("n", "Note " + i)])])),
  });
  const fits = () => sheet(p).evaluate((e) => {
    const r = e.closest("dialog")!.getBoundingClientRect(), a = e.querySelector(".actions")!.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && a.bottom <= innerHeight && e.scrollWidth <= e.clientWidth;
  });
  await open(p, "Back up all boards");
  await expect(sheet(p)).toContainText("Uninstalling Whitey deletes the boards on this device.");
  expect(await fits()).toBe(true);
  await button(p, "Close").click();
  const file = await backUp(p);
  expect(await fits()).toBe(true);
  await button(p, "Done").click();
  await p.evaluate(() => { for (let i = 0; i < 14; i++) { const k = "whitey.board.b" + String(i).padStart(4, "0"); if (i) localStorage.setItem(k, localStorage.getItem(k)!.replace("Note", "New")); } });
  await open(p, "Restore all boards");
  await pick(p, file);
  await expect(button(p, "Restore 13 boards")).toBeInViewport({ ratio: 1 });
  expect(await fits()).toBe(true);
  await p.evaluate(() => (window as any).whiteyBack());
  await expect(sheet(p)).toBeHidden();
});

test("long descriptions wrap without running into the next board, and empty boards here start unticked", async ({ browser }) => {
  const p = await (await browser.newContext({ viewport: { width: 360, height: 716 }, hasTouch: true })).newPage();
  const ids = Array.from({ length: 8 }, (_, i) => "b10" + i);
  const items = [
    note("n", "Hi"), { ...note("t", "Words"), type: "text" },
    { id: "s", type: "shape", kind: "rect", x: 0, y: 0, w: 50, h: 50, color: "#333333", width: 2 },
    { id: "p", type: "stroke", points: [0, 0, 0.5, 50, 50, 0.5], color: "#333333", width: 3 },
    { id: "i", type: "image", x: 0, y: 0, w: 50, h: 50, src: pic },
  ];
  await start(p, {
    "whitey.e2e.mobile": 1,
    "whitey.tabs": { version: 1, active: ids[0], tabs: ids.slice(0, 2).map((id) => ({ id, name: "Board " + id })), closed: ids.slice(2).map((id) => ({ id, name: "Board " + id, closedAt: Date.now() })) },
    ...Object.fromEntries(ids.map((id, i) => ["whitey.board." + id, doc(i === 7 ? [] : items)])),
  });
  const file = await backUp(p);
  await button(p, "Done").click();
  await open(p, "Restore all boards");
  await pick(p, file);
  await expect(sheet(p).locator("label:not(.archive-extra)")).toHaveCount(8);
  await expect(sheet(p).locator("input:checked")).toHaveCount(0);
  const gaps = await sheet(p).locator("label:not(.archive-extra)").evaluateAll((rows) => rows.map((row) => {
    const r = row.getBoundingClientRect(), t = row.querySelector(".archive-text")!.getBoundingClientRect();
    return { height: r.height, inside: t.top >= r.top && t.bottom <= r.bottom, next: (row.nextElementSibling?.getBoundingClientRect().top ?? Infinity) >= t.bottom };
  }));
  expect(gaps.slice(2, 7).every((g) => g.height > 60)).toBe(true);
  expect(gaps.filter((g) => !g.inside || !g.next)).toEqual([]);
});

const clip = (id: string) => JSON.stringify({ format: "whitey-clip", version: 1, items: [{ id, type: "image", x: 0, y: 0, w: 20, h: 20, src: pic }] });
const fillStuff = (p: Page, list: [string, string][], script?: [string, string]) => p.evaluate(async ({ list, script }) => {
  await new Promise<void>((done, fail) => {
    const req = indexedDB.open("whitey-comics", 1);
    req.onupgradeneeded = () => { req.result.createObjectStore("library", { keyPath: "id" }); req.result.createObjectStore("scripts"); };
    req.onerror = fail;
    req.onsuccess = () => {
      const tx = req.result.transaction(["library", "scripts"], "readwrite");
      for (const [id, clip] of list) tx.objectStore("library").put({ id, name: "Art " + id, folder: "Cats", favorite: true, clip });
      if (script) tx.objectStore("scripts").put({ source: script[1], actors: [] }, script[0]);
      tx.oncomplete = () => { req.result.close(); done(); };
    };
  });
}, { list, script });
const readStuff = (p: Page, key: string) => p.evaluate((key) => new Promise<any>((done) => {
  const req = indexedDB.open("whitey-comics", 1);
  req.onsuccess = () => {
    const tx = req.result.transaction(["library", "scripts"]), all = tx.objectStore("library").getAll(), one = tx.objectStore("scripts").get(key);
    tx.oncomplete = () => { req.result.close(); done({ stuff: all.result.map((e: any) => e.name).sort(), script: one.result?.source }); };
  };
}), key);

test("My Stuff, scripts and preferences come along, and stay out of the way on a device in use", async ({ page: a, browser }) => {
  await start(a, { ...story, "whitey.settings": {
    tourDone: true, color: "#2e7bd6", brush: { tip: pic, spacing: 0.3 }, brushes: [{ name: "Dot", brush: { tip: pic, spacing: 0.3 } }],
    fonts: [{ file: type, name: "Blocks" }], recent: [{ path: "x.whitey", name: "x", at: 1 }],
  } });
  await addFiles(a);
  await fillStuff(a, [["one", clip("i1")], ["two", clip("i2")]], ["main", "MIA: Hello"]);
  const file = await backUp(a);
  await expect.poll(async () => (await stored(a, "whitey.settings")).lastBackup).toBeGreaterThan(0);

  const b = await fresh(browser);
  await open(b, "Restore all boards");
  await pick(b, file);
  await expect(sheet(b).locator(".archive-extra")).toHaveText([/My Stuff\s*2 saved things · 2 not here yet/, /Preferences/]);
  await expect(sheet(b).locator(".archive-extra input:checked")).toHaveCount(2);
  // Restoring preferences reloads Whitey. The same message can appear on both pages.
  const reloaded = b.waitForEvent("load");
  await button(b, "Restore 3 boards").click();
  await reloaded;
  await expect(b.getByText("Added 2 to My Stuff. Your preferences are back.")).toBeVisible();
  const main = (await tabs(b)).tabs[0].id;
  expect(await readStuff(b, main)).toEqual({ stuff: ["Art one", "Art two"], script: "MIA: Hello" });
  const s = await stored(b, "whitey.settings");
  expect(s).toMatchObject({ color: "#2e7bd6", fonts: [{ file: type, name: "Blocks" }], brushes: [{ name: "Dot" }] });
  expect(s.recent ?? []).toEqual([]);
  expect(await b.evaluate(() => (window as any).whitey.editor.brush.tip)).toBe(pic);
  expect(await b.evaluate(async (n) => (await (window as any).whitey.platform.readAsset(n)).length, pic)).toBe(picture.length);

  // A device in use: only what is missing is ticked, and preferences are not.
  const c = await fresh(browser, { "whitey.workspace": doc([note("mine", "Mine")]), "whitey.settings": { tourDone: true, color: "#d9435a" } });
  await fillStuff(c, [["one", clip("mine")]]);
  await open(c, "Restore all boards");
  await pick(c, file);
  await expect(sheet(c).locator(".archive-extra")).toHaveText([/1 not here yet/, /Preferences/]);
  await expect(sheet(c).locator(".archive-extra input:checked")).toHaveCount(1);
  for (const box of await sheet(c).locator("label:not(.archive-extra) input").all()) await box.uncheck();
  await button(c, "Restore").click();
  await expect(c.getByText("Added 1 to My Stuff.")).toBeVisible();
  expect((await readStuff(c, "main")).stuff).toEqual(["Art one", "Art two"]);
  expect((await stored(c, "whitey.settings")).color).toBe("#d9435a");
  expect((await tabs(c)).tabs).toHaveLength(1);
});

test("a backup from before v0.2.7 still opens", async ({ page: a, browser }) => {
  await start(a, story);
  await addFiles(a);
  const file = await backUp(a);
  const old = JSON.parse(file.buffer.toString());
  delete old.extras;
  const b = await fresh(browser);
  await open(b, "Restore all boards");
  await pick(b, { ...file, buffer: Buffer.from(JSON.stringify(old)) });
  await expect(sheet(b).locator(".archive-extra")).toHaveCount(0);
  await button(b, "Restore 3 boards").click();
  await expect(b.getByText("Restored 3 boards.")).toBeVisible();
});

test("the backup reminder waits two weeks, offers the backup, and can be turned off", async ({ browser }) => {
  const day = 24 * 60 * 60 * 1000;
  const says = (p: Page) => p.getByText("It's been a while since all your boards were saved in one file.");
  const visit = async (settings: object) => {
    const p = await (await browser.newContext()).newPage();
    await p.clock.install();
    await start(p, { "whitey.workspace": doc([note("a", "Hi")]), "whitey.settings": { tourDone: true, ...settings } });
    // A board changed after that backup.
    await p.evaluate(() => { const ed = (window as any).whitey.editor; ed.commit([...ed.items, { ...ed.items[0], id: "b" }]); });
    await p.clock.runFor(61_000);
    return p;
  };
  const due = await visit({ lastBackup: Date.now() - 15 * day });
  await expect(says(due)).toBeVisible();
  await button(due, "Back up").click();
  await expect(sheet(due)).toContainText("Back up all boards");
  await due.clock.runFor(2000);
  expect((await stored(due, "whitey.settings")).askBackup).toBeGreaterThan(Date.now() + 6 * day);

  const early = await visit({ lastBackup: Date.now() - 5 * day });
  await expect(says(early)).toHaveCount(0);
  const off = await visit({ lastBackup: Date.now() - 50 * day, remindBackup: false });
  await expect(says(off)).toHaveCount(0);
  const first = await visit({});
  await expect(says(first)).toHaveCount(0);
  await first.clock.runFor(2000);
  expect((await stored(first, "whitey.settings")).lastBackup).toBeGreaterThan(0);
});

test("a failed update check is tried again within minutes, not hours", async ({ page: p }) => {
  await p.clock.install();
  await start(p, { "whitey.e2e.update": { version: "9.9.9", notes: "- New" } });
  await p.evaluate(() => {
    const w = window as any, real = w.whitey.platform.checkForUpdate.bind(w.whitey.platform);
    w.tries = 0;
    w.whitey.platform.checkForUpdate = () => (++w.tries < 3 ? Promise.reject(Error("offline")) : real());
  });
  const tries = () => p.evaluate(() => (window as any).tries);
  await p.clock.runFor(21_000);
  expect(await tries()).toBe(1);
  await p.clock.runFor(61_000);
  expect(await tries()).toBe(2);
  await p.clock.runFor(5 * 60_000 + 1000);
  expect(await tries()).toBe(3);
  await expect(p.getByText("Whitey 9.9.9 is ready").first()).toBeVisible();
});
