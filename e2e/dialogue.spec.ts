import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { buildTemplate } from "../src/model/templates";

const items = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as any[]);
const btn = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
async function start(p: Page, data: object[] = [], version = 10, phone = false) {
  await p.addInitScript(
    ({ data, version, phone }) => {
      if (sessionStorage.getItem("seed30")) return;
      sessionStorage.setItem("seed30", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
      localStorage.setItem(
        "whitey.workspace",
        JSON.stringify({ format: "whitey", version, items: data, view: { x: -640, y: -400, zoom: 1 }, meta: {} }),
      );
    },
    { data, version, phone },
  );
  await p.goto("/");
  await expect(p.locator(".save-state")).toHaveText(/Saved|New board/);
}
async function select(p: Page, ids: string[]) {
  await p.evaluate((ids) => {
    const e = (window as any).whitey.editor;
    e.setTool("lasso");
    e.select(ids);
  }, ids);
}
async function reader(p: Page) {
  await btn(p, "Menu").click();
  await p.locator(".main-menu").getByText("Comics & replay", { exact: true }).click();
  await p.locator(".menu-item").filter({ hasText: "Panels & reader" }).click();
  await expect(p.locator("dialog .reader")).toBeVisible();
}
async function draw(p: Page, x: number, y: number, xx: number, yy: number) {
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(xx, yy, { steps: 16 });
  await p.mouse.up();
}
async function save(p: Page, selector: string) {
  const wait = p.waitForEvent("download");
  await p.locator(selector).click();
  const file = await wait;
  return readFile(await file.path());
}

async function tools(p: Page) {
  await btn(p, "Menu").click();
  await p.locator(".main-menu").getByText("Comics & replay", { exact: true }).click();
  await p.locator(".menu-item").filter({ hasText: "Lettering, script" }).click();
  await expect(p.locator(".comic-shelf")).toBeVisible();
}
async function write(p: Page, style: string, line: string) {
  await tools(p);
  await btn(p, style).click();
  await p.getByLabel("Words", { exact: true }).fill(line);
}
test("balloon fit, tail drag, editing, linked speech and save", async ({ page: p }) => {
  await start(p);
  await write(p, "Dialogue", "Wait.");
  await expect(p.locator(".letter-dialog .fx")).toBeHidden();
  await btn(p, "Place on board").click();
  const [first] = await items(p);
  expect(first.letter.kind).toBe("speech");
  const knob = await btn(p, "Move balloon tail").boundingBox();
  expect(knob).toBeTruthy();
  await draw(p, knob!.x + knob!.width / 2, knob!.y + knob!.height / 2, 735, 565);
  const [moved] = await items(p);
  expect(moved.letter.ty).toBeGreaterThan(first.letter.ty);
  await p.locator("#contextbar").getByText("Lettering", { exact: true }).click();
  await p.getByLabel("Words", { exact: true }).fill("Wait.\nI remember now.");
  await btn(p, "Apply lettering").click();
  expect((await items(p))[0].h).toBeGreaterThan(first.h);
  await write(p, "Whisper", "Look up!");
  await p.getByLabel("Connect tail to").selectOption(first.id);
  await btn(p, "Place on board").click();
  await expect
    .poll(async () => p.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items.length))
    .toBe(2);
  await p.reload();
  await expect(p.locator(".save-state")).toHaveText(/Saved/);
  const pair = await items(p);
  expect(pair[1].letter).toMatchObject({ join: first.id, kind: "whisper" });
  expect(pair[1].y).not.toBe(pair[0].y);
  await select(p, [pair[0].id]);
  await btn(p, "Move balloon tail").press("ArrowDown");
  const y = (await items(p))[0].letter.ty;
  expect(y).toBeGreaterThan(pair[0].letter.ty);
  await p.keyboard.press("Control+z");
  await expect.poll(async () => (await items(p))[0].letter.ty).toBe(pair[0].letter.ty);
});
test("script styles, drag into panel, duplicate protection and private draft", async ({ page: p }) => {
  const box = {
    id: "box",
    type: "shape",
    kind: "rect",
    x1: -300,
    y1: -300,
    x2: 260,
    y2: 260,
    panel: { radius: 0, name: "Station" },
    color: "#392855",
    width: 4,
    fill: false,
  };
  await start(p, [box], 11);
  await tools(p);
  await btn(p, "Script").click();
  const script = "Yuna (thought): He remembered.\nSFX: BA-DUMP\nYuna: Never publish this.";
  await p.getByLabel("Episode script").fill(script);
  await p.getByText("Character styles").click();
  await p.getByLabel("Yuna ink").fill("#994455");
  await p.getByLabel("Yuna font").selectOption({ index: 1 });
  await p.getByText("Character styles").click();
  const c = p.locator(".cues button");
  await expect(c).toHaveCount(3);
  await c.first().scrollIntoViewIfNeeded();
  const b = await c.first().boundingBox();
  await draw(p, b!.x + 30, b!.y + 15, 521, 300);
  await expect(p.locator(".cue-count")).toContainText("1 of 3");
  expect((await items(p))[1]).toMatchObject({ panelId: "box", color: "#994455", letter: { kind: "thought" } });
  await c.first().click();
  expect(await items(p)).toHaveLength(2);
  await c.nth(1).click();
  expect((await items(p))[2].letter.kind).toBe("effect");
  await expect
    .poll(async () => p.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items.length))
    .toBe(3);
  expect(await p.evaluate(() => localStorage.getItem("whitey.workspace"))).not.toContain("Never publish this");
  await p.reload();
  await tools(p);
  await btn(p, "Script").click();
  await expect(p.getByLabel("Episode script")).toHaveValue(script);
  await expect(p.locator(".cue-count")).toContainText("2 of 3");
});
test("effect controls, library copies, favorites, filters and SVG", async ({ page: p }) => {
  await start(p);
  await write(p, "Sound effect", "WHOOSH!");
  const motion = p.getByLabel("Motion", { exact: true });
  await expect(motion).toHaveValue("wind");
  await expect(p.getByLabel("Lettering font")).toHaveValue("caveat");
  await btn(p, "Heartbeat").click();
  await expect(motion).toHaveValue("pulse");
  await btn(p, "Strike").click();
  await expect(motion).toHaveValue("slash");
  await btn(p, "Breeze").click();
  await expect(motion).toHaveValue("wind");
  await expect(p.getByLabel("Words", { exact: true })).toHaveValue("WHOOSH!");
  await motion.selectOption("speed");
  await p.locator(".letter-dialog .curve").fill("33");
  await p.locator(".letter-dialog .stretch").fill("125");
  await btn(p, "Place on board").click();
  const [a] = await items(p);
  expect(a.letter).toMatchObject({ kind: "effect", gradient: true, rays: "speed", curve: 33, stretch: 125 });
  await p.locator("#contextbar").getByText("My Stuff", { exact: true }).click();
  await p.getByLabel("Item name").fill("Train rush");
  await p.getByLabel("Folder", { exact: true }).fill("Sounds");
  await btn(p, "Save selection").click();
  await btn(p, "Favorite Train rush").click();
  await expect(btn(p, "Favorite Train rush")).toHaveAttribute("aria-pressed", "true");
  await p.reload();
  await expect(p.locator(".save-state")).toHaveText(/Saved/);
  await p.evaluate(async () => (window as any).whitey.newBlankBoard());
  expect(await items(p)).toHaveLength(0);
  await tools(p);
  await p.locator(".comic-shelf nav").getByText("My Stuff").click();
  await btn(p, "Favorites only").click();
  await p.getByLabel("Filter by folder").selectOption("Sounds");
  await p.getByLabel("Search My Stuff").fill("quiet");
  await expect(btn(p, "Place Train rush")).toHaveCount(0);
  await p.getByLabel("Search My Stuff").fill("rain");
  await btn(p, "Place Train rush").click();
  await btn(p, "Place Train rush").click();
  const both = await items(p);
  expect(both).toHaveLength(2);
  expect(both[1].id).not.toEqual(a.id);
  expect(both[1].letter).toEqual(a.letter);
  await btn(p, "Close comic tools").click();
  await select(p, [both[1].id]);
  await btn(p, "Menu").click();
  await p.locator(".menu-item").filter({ hasText: "Export" }).click();
  await p.locator('[data-value="svg"]').click();
  const svg = (await save(p, '[data-action="export"]')).toString("utf8");
  expect(svg).toContain("data:image/png;base64");
  expect(svg).not.toContain("Train rush");
});
test("reader thumbnails, cut preview, manual first PNG height and reset", async ({ page: p }) => {
  await start(p, buildTemplate("webtoon").items, 11);
  await reader(p);
  await p.locator(".panel-jumps summary").click();
  const thumbs = p.locator(".panel-jumps button");
  await expect(thumbs.first().locator("img")).toHaveAttribute("src", /^data:image/);
  await thumbs.last().click();
  expect(await p.locator(".reader-paper").evaluate((s) => s.scrollTop)).toBeGreaterThan(0);
  await p.getByLabel("Slice height", { exact: true }).selectOption("1280");
  await p.locator(".cut-tools summary").click();
  await expect(p.locator(".cut-preview")).toHaveAttribute("src", /^data:image/);
  const row = p.getByLabel("Cut at row");
  const before = await row.inputValue();
  await row.fill("610");
  await expect(row).toHaveValue("610");
  await btn(p, "Next slice").click();
  await btn(p, "Previous slice").click();
  await expect(row).toHaveValue("610");
  await btn(p, "Reset automatic cuts").click();
  await expect(row).toHaveValue(before);
  await row.fill("610");
  const zip = await save(p, ".reader .primary");
  expect(zip.readUInt32BE(30 + zip.readUInt16LE(26) + 20)).toBe(610);
});
test("phone controls fit the screen and comic tools stay reachable", async ({ page: p }) => {
  await p.setViewportSize({ width: 360, height: 720 });
  await start(p, [], 10, true);
  await write(p, "Impact", "Crash!");
  expect(await p.locator(".letter-dialog").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThan(3);
  await btn(p, "Place on board").click();
  expect((await items(p))[0].letter.kind).toBe("impact");
  await tools(p);
  await btn(p, "Script").click();
  await p.getByLabel("Episode script").fill("Uma: Hello");
  await p.locator(".cues button").click();
  expect((await items(p))[1].text).toBe("Hello");
});

test("panel name follows its contents into Layers, the navigator and the export list", async ({ page: p }) => {
  const data = buildTemplate("webtoon").items;
  await start(p, data, 11);
  const parent = data.find((i) => i.type === "shape" && i.panel)!;
  await select(p, [parent.id]);
  await p.locator("#contextbar").getByText("Panel", { exact: true }).click();
  await p.getByLabel("Panel name").fill("Yuna at the station");
  await btn(p, "Apply changes").click();
  await btn(p, "Layers: see everything as a list").click();
  await expect(p.locator("#layers")).toContainText("Yuna at the station");
  await p.getByRole("button", { name: "Show what's in this panel" }).first().click();
  await btn(p, "Close layers").click();
  await reader(p);
  await p.locator(".panel-jumps summary").click();
  await expect(p.locator(".panel-jumps")).toContainText("Yuna at the station");
  await expect(p.getByLabel("Export artwork")).toContainText("Yuna at the station");
});
