import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function open(page: Page, phone = false) {
  await page.addInitScript(mobile => {
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    if (!localStorage.getItem("whitey.settings")) localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
  }, phone);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}

async function menu(page: Page, item = "Time-lapse") {
  await page.locator('button[aria-label="Menu"]').click();
  const group = item === "Time-lapse" ? "Comics & replay" : item === "Mini-map" ? "View & layers" : "Workspace";
  await page.locator(".main-menu").getByText(group).click();
  await page.locator(".menu-item").filter({ hasText: item }).click();
}
async function draw(page: Page, y = 300) {
  await page.mouse.move(265, y);
  await page.mouse.down();
  await page.mouse.move(620, y + 90, { steps: 14 });
  await page.mouse.up();
}
async function record(page: Page) {
  await menu(page);
  await page.locator(".replay .record").click();
  await expect(page.locator("#record-badge")).toBeVisible();
}
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("whitey.replay.main"));
const art = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items);
const view = (page: Page) => page.evaluate(() => (window as any).whitey.editor.view);

test("mini-map shows Spots, pans by drag, fits and hides in presentation and focus", async ({ page }) => {
  await open(page);
  await draw(page);
  await page.evaluate(() => (window as any).whitey.editor.setSpots([{ id: "far", name: "Chapter 5", x: 4000, y: 20, zoom: 1.5 }]));
  const before = await art(page);
  const map = page.locator("#mini-map");
  await page.keyboard.press("Shift+m");
  await expect(map).toBeVisible();
  const dot = map.getByRole("button", { name: "Go to Chapter 5" });
  await dot.click();
  await expect.poll(async () => (await view(page)).zoom).toBe(1.5);
  await expect.poll(async () => (await map.locator(".map-frame").boundingBox())!.width).toBeGreaterThan(24);
  const rect = await map.locator(".map-frame").boundingBox();
  const prev = await view(page);
  await page.mouse.move(rect!.x + rect!.width / 2 - 7, rect!.y + rect!.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect!.x - 30, rect!.y + 10, {steps: 6});
  await page.mouse.up();
  expect((await view(page)).x).toBeLessThan(prev.x);
  await map.getByRole("button", {name:"Fit entire board"}).click();
  await page.keyboard.press("F5");
  await expect(map).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(map).toBeVisible();
  await menu(page, "Hide the toolbar");
  await expect(map).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(map).toBeVisible();
  await map.getByLabel("Close mini-map").click();
  await expect(map).toBeHidden();
  expect(await art(page)).toEqual(before);
});

test("recording is opt-in, captures undo and redo, reopens paused, scrubs and clears separately", async ({page}) => {
  await open(page);
  await draw(page);
  expect(await stored(page)).toBeNull();
  await menu(page);
  await expect(page.locator(".replay small")).toContainText("Layer replay");
  await page.locator(".record").click();
  await draw(page, 390);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+y");
  await page.keyboard.press("Control+s");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await expect.poll(async () => JSON.parse((await stored(page)) ?? "{}").frames?.length).toBe(4);
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items);
  await page.reload();
  await expect(page.locator("#record-badge")).toBeHidden();
  await menu(page);
  await expect(page.locator(".replay small")).toContainText("Paused");
  const seek = page.getByLabel("Replay position");
  await seek.fill("0");
  await page.getByLabel("Playback speed").selectOption("2");
  await page.getByLabel("Play replay", {exact:true}).click();
  await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(0);
  await seek.fill("430");
  await expect(page.getByLabel("Play replay", {exact:true})).toBeVisible();
  await page.locator(".clear-replay").click();
  await page.locator(".replay .keep").click();
  expect(await stored(page)).not.toBeNull();
  await page.locator(".clear-replay").click();
  await page.locator(".replay .delete").click();
  await expect(page.locator(".replay")).toBeHidden();
  expect(await stored(page)).toBeNull();
  expect(await art(page)).toEqual(before);
});

test("tab changes pause recording and never leak the first drawing", async ({page}) => {
  await open(page);
  await record(page);
  await draw(page);
  await page.evaluate(() => (window as any).whitey.newBlankBoard());
  await expect(page.locator(".tab")).toHaveCount(2);
  await expect(page.locator("#record-badge")).toBeHidden();
  await menu(page);
  await expect(page.locator(".replay small")).toContainText("Recording off");
  await page.locator(".record").click();
  await draw(page, 260);
  await page.locator("#record-badge").click();
  await expect.poll(async () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("whitey.replay.")).length)).toBe(2);
  const id = (await art(page))[0].id;
  expect(await stored(page)).not.toContain(id);
});

test("damaged sidecar stays untouched and leaves drawing available", async ({page}) => {
  await open(page);
  await page.evaluate(() => localStorage.setItem("whitey.replay.main", "not readable"));
  await menu(page);
  await expect(page.locator("#toast")).toContainText("left untouched");
  await draw(page);
  expect(await art(page)).toHaveLength(1);
  expect(await stored(page)).toBe("not readable");
});

test("GIF has a real animation and video exports have the correct container and layout", async ({page}) => {
  test.setTimeout(60000);
  await open(page);
  await record(page);
  await draw(page);
  await draw(page, 410);
  await page.locator("#record-badge").click();
  const format = page.getByLabel("Format",{exact:true});
  await expect(format).toBeEnabled({ timeout: 15_000 });
  const supported = await format.locator("option").evaluateAll(list => list.map(o => (o as HTMLOptionElement).value));
  expect(supported).toContain("gif");
  for (const kind of supported) {
    await format.selectOption(kind);
    await page.getByLabel("Layout",{exact:true}).selectOption(kind === "gif" ? "portrait" : "square");
    const download = page.waitForEvent("download");
    await page.locator(".save-replay").click();
    await expect(page.locator(".replay-status")).toContainText("Saved",{timeout: 25000});
    const file = await download;
    const data = await readFile(await file.path());
    expect(file.suggestedFilename()).toBe("Whitey time-lapse." + kind);
    if (kind === "gif") {
      expect(data.subarray(0,6).toString()).toBe("GIF89a");
      expect(data.readUInt16LE(6)).toBe(270);
      expect(data.readUInt16LE(8)).toBe(480);
      expect(data.toString("hex").split("21f90404").length).toBeGreaterThan(4);
    } else {
      if (kind === "mp4") expect(data.subarray(4,8).toString()).toBe("ftyp");
      else expect(data.subarray(0,4).toString("hex")).toBe("1a45dfa3");
      expect(data.length).toBeGreaterThan(1500);
    }
    await expect(page.locator(".save-replay")).toBeEnabled();
  }
  await page.getByLabel("Length",{exact:true}).selectOption("60");
  await expect(page.locator(".transport output")).toContainText("1:00");
  await page.locator(".save-replay").click();
  await page.getByText("Cancel export",{ exact:true }).click();
  await expect(page.locator(".replay-status")).toContainText("cancelled");
});

test("replay can be viewed while the device checks video formats", async ({ page }) => {
  await page.addInitScript(() => {
    const probe = new Promise<void>(resolve => window.addEventListener("finish-probe", () => resolve(), { once: true }));
    VideoEncoder.isConfigSupported = async config => {
      await probe;
      return { supported: false, config };
    };
  });
  await open(page);
  await draw(page);
  await menu(page);
  const play = page.locator(".replay-play");
  const seek = page.getByLabel("Replay position");
  const save = page.locator(".save-replay");
  await expect(play).toBeEnabled();
  await seek.fill("240");
  await expect(seek).toHaveValue("240");
  await expect(page.getByLabel("Format", { exact: true })).toBeDisabled();
  await expect(save).toBeDisabled();
  await expect(save).toHaveText("Checking…");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-probe")));
  await expect(save).toHaveText("Export GIF");
  await expect(save).toBeEnabled();
  await expect(seek).toHaveValue("240");
});

test("video presets render a full HD file, keep previews small and leave GIF independent", async ({ page }) => {
  // The first hardware capability probe can take over five seconds on a cold device.
  test.setTimeout(60_000);
  await open(page);
  await draw(page);
  await menu(page);
  const format = page.getByLabel("Format", { exact: true });
  const size = page.getByLabel("Resolution");
  await expect(format).toBeEnabled({ timeout: 15_000 });
  await format.selectOption("webm");
  await size.selectOption("2160");
  await expect(page.locator(".replay-pixels")).toHaveText("3840 × 2160");
  await expect(page.locator(".replay-preview canvas")).toHaveAttribute("width", "1280");
  await page.getByLabel("Layout", { exact: true }).selectOption("portrait");
  await expect(page.locator(".replay-pixels")).toHaveText("2160 × 3840");
  await size.selectOption("1440");
  await expect(page.locator(".replay-pixels")).toHaveText("1440 × 2560");
  await format.selectOption("gif");
  await expect(size).toBeDisabled();
  await expect(page.locator(".replay-pixels")).toHaveText("270 × 480");
  await format.selectOption("webm");
  await expect(size).toHaveValue("1440");
  await size.selectOption("1080");
  const download = page.waitForEvent("download");
  await page.locator(".save-replay").click();
  const bytes = await readFile(await (await download).path());
  const dimensions = await page.evaluate(async base64 => {
    const video = document.createElement("video");
    video.muted = true;
    video.src = "data:video/webm;base64," + base64;
    await video.play();
    video.pause();
    return [video.videoWidth, video.videoHeight];
  }, bytes.toString("base64"));
  expect(dimensions).toEqual([1080, 1920]);
});

test("unsupported sizes are disabled per layout and cannot silently replace a selection", async ({ page }) => {
  await page.addInitScript(() => {
    const support = VideoEncoder.isConfigSupported.bind(VideoEncoder);
    VideoEncoder.isConfigSupported = config => config.height > 1500
      ? Promise.resolve({ supported: false, config }) : support(config);
  });
  await open(page);
  await draw(page);
  await menu(page);
  await page.getByLabel("Format", { exact: true }).selectOption("webm");
  const size = page.getByLabel("Resolution");
  await expect(size.locator('[value="2160"]')).toBeDisabled();
  await size.selectOption("1440");
  await page.getByLabel("Layout", { exact: true }).selectOption("portrait");
  await expect(size).toHaveValue("720");
  await expect(size.locator('[value="1440"]')).toBeDisabled();
  await expect(page.locator(".replay-status")).toContainText("720p");
  await page.getByLabel("Layout", { exact: true }).selectOption("landscape");
  await expect(size).toHaveValue("1440");
  await expect(page.locator(".replay-status")).toBeEmpty();
});

test.describe("touch layouts", () => {
  test.use({hasTouch:true, isMobile:true});
  for (const [width, height] of [[320,600],[640,360]]) {
    test("map, recording badge and replay controls stay reachable at " + width, async ({page}) => {
      await page.setViewportSize({width,height});
      await open(page,true);
      await menu(page,"Mini-map");
      await expect(page.locator("#mini-map")).toBeInViewport({ratio:1});
      await record(page);
      const badge = page.locator("#record-badge");
      await expect(badge).toBeInViewport({ratio:1});
      const a = (await badge.boundingBox())!, b = (await page.locator(".dock").boundingBox())!;
      expect(a.x >= b.x+b.width || a.y+a.height <= b.y).toBeTruthy();
      await page.touchscreen.tap(130,145);
      await badge.tap();
      await expect(page.locator(".save-replay")).toBeInViewport({ratio:1});
      await expect(page.locator(".replay .record")).toBeInViewport({ratio:1});
      await expect(page.locator(".replay")).toBeVisible();
      expect(await page.locator("dialog").evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
    });
  }
});
