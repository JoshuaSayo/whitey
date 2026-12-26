import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { zip } from "./fixtures/zip";

const svg = (w: number, h: number, color: string, extra = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" fill="${color}"/>${extra}</svg>`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const poses = {
  "Poses/": "",
  "Poses/bodies/body 1.svg": svg(300, 960, "#2e7bd6"),
  "Poses/arms/arm 10.svg": svg(480, 120, "#d9435a"),
  "Poses/arms/arm 2.svg": svg(480, 120, "#3b9a5e", '<script>window.hacked = 1</script><image href="https://example.com/x.png"/>'),
  "Poses/arms/broken.png": "not a picture",
  "Poses/dot.png": PNG,
  "Poses/license.txt": "Do not share",
  "__MACOSX/Poses/._dot.png": "x",
};

const items = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as any[]);
const shelf = (p: Page) => p.locator(".comic-shelf");
const library = (p: Page) => p.evaluate(() => (window as any).whitey.comics("library"));

async function start(page: Page, mobile = false) {
  await page.addInitScript((mobile) => {
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
  }, mobile);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => !!(window as any).whitey?.editor)).toBe(true);
}
async function choose(page: Page, source: string, files: any) {
  if (await page.locator("dialog[open]").count()) await page.keyboard.press("Escape");
  await library(page);
  await shelf(page).getByRole("button", { name: "Add a pack of pictures…" }).click();
  const [picker] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: source }).click()]);
  await picker.setFiles(files);
  return page.locator("dialog[open]");
}
const zipped = (name: string, files: Record<string, string | Buffer>) => ({ name, mimeType: "application/zip", buffer: zip(files) });

for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 780 }, { width: 740, height: 330 }]) {
  test(`a ZIP becomes one pack with groups (${size.width} wide)`, async ({ page }) => {
    await page.setViewportSize(size);
    await start(page, size.width < 1000);
    let dialog = await choose(page, "Choose a ZIP file", zipped("download.zip", poses));
    await expect(dialog.getByLabel("Pack name")).toHaveValue("Poses");
    await expect(dialog.locator(".pack-groups label")).toHaveText([/Not in a folder1 picture/, /arms3 pictures/, /bodies1 picture/]);
    await expect(dialog).toContainText("1 other file isn’t a picture and stays out.");
    await dialog.getByRole("button", { name: "Add 5 pictures" }).click();
    await expect(page.locator(".toast-msg").last()).toHaveText("Added 4 pictures to Poses. 1 picture could not be opened.");
    expect(await page.evaluate(() => (window as any).hacked)).toBeUndefined();

    // It opens on the pack, with its groups and the order of the names.
    const cards = shelf(page).locator(".stash .place-entry");
    await expect(cards).toHaveText(["dot", "arm 2", "arm 10", "body 1"]);
    await shelf(page).getByLabel("Group", { exact: true }).selectOption("arms");
    await expect(cards).toHaveText(["arm 2", "arm 10"]);
    await cards.first().click();
    await expect.poll(async () => (await items(page)).length).toBe(1);
    const [arm] = await items(page);
    // 480 wide next to a 960 tall body: everything is halved.
    expect(arm).toMatchObject({ type: "image", w: 240, h: 60 });

    // Among everything else it is one card.
    await library(page);
    await expect(cards).toHaveText([/Poses\s*Pack · 4/]);
    await shelf(page).getByLabel("Search My Stuff").fill("arm");
    await expect(cards).toHaveCount(2);

    // Adding it again doesn't double it.
    dialog = await choose(page, "Choose a ZIP file", zipped("download.zip", poses));
    await dialog.getByRole("button", { name: "Add 5 pictures" }).click();
    await expect(page.locator(".toast-msg").last()).toContainText("Poses already has all of these.");
  });
}

test("a pack hides, comes back, and leaves boards alone when it is removed", async ({ page }) => {
  await start(page);
  const dialog = await choose(page, "Choose a ZIP file", zipped("p.zip", poses));
  await dialog.locator(".pack-groups label").first().click();
  await dialog.getByLabel("Pack name").fill("Figures");
  await dialog.getByRole("button", { name: "Add 4 pictures" }).click();
  const cards = shelf(page).locator(".stash .place-entry");
  await cards.first().click();
  await expect.poll(async () => (await items(page)).length).toBe(1);

  await library(page);
  await shelf(page).getByRole("button", { name: "Open the pack Figures" }).click();
  await shelf(page).getByRole("button", { name: "Hide pack" }).click();
  await expect(cards).toHaveCount(0);
  await shelf(page).getByLabel("Search My Stuff").fill("arm");
  await expect(shelf(page).locator(".stash")).toHaveText("No matching items.");
  await shelf(page).getByLabel("Search My Stuff").fill("");
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await library(page);
  await expect(cards).toHaveCount(0);
  await shelf(page).getByText("Hidden packs (1)").click();
  await shelf(page).getByRole("button", { name: "Show Figures" }).click();
  await cards.first().click();
  await expect(cards).toHaveCount(3);

  await shelf(page).getByRole("button", { name: "Remove pack" }).click();
  await shelf(page).getByRole("button", { name: "Remove all 3?" }).click();
  await expect(shelf(page).locator(".stash")).toHaveText("Select artwork on the board to save it here.");
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  const [arm] = await items(page);
  expect(await page.evaluate(async (src) => {
    const { assets } = (window as any).whitey;
    await assets.whenLoaded([src]);
    return assets.isMissing(src) ? 0 : assets.bitmap(src).width;
  }, arm.src)).toBeGreaterThan(100);
});

test("a folder works too, and phones choose pictures instead", async ({ page }, info) => {
  const dir = info.outputPath("Tiny cats");
  mkdirSync(dir + "/hats", { recursive: true });
  writeFileSync(dir + "/cat.svg", svg(80, 80, "#d9a514"));
  writeFileSync(dir + "/hats/top-hat.svg", svg(60, 40, "#26262e"));
  await start(page);
  let dialog = await choose(page, "Choose a folder", dir);
  await expect(dialog.getByLabel("Pack name")).toHaveValue("Tiny cats");
  await dialog.getByRole("button", { name: "Add 2 pictures" }).click();
  await expect(shelf(page).locator(".stash .place-entry")).toHaveText(["cat", "top hat"]);
  await page.evaluate(() => localStorage.setItem("whitey.e2e.mobile", "1"));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!(window as any).whitey?.editor)).toBe(true);
  dialog = await choose(page, "Choose pictures", [dir + "/cat.svg", dir + "/hats/top-hat.svg"]);
  await expect(dialog.getByLabel("Pack name")).toHaveValue("My pack");
  await expect(dialog.getByRole("button", { name: "Add 2 pictures" })).toBeEnabled();
});

test("other files get a clear answer, and closing early adds nothing", async ({ page }) => {
  await start(page);
  let dialog = await choose(page, "Choose a ZIP file", { name: "x.zip", mimeType: "application/zip", buffer: Buffer.from("hello") });
  await expect(dialog.getByRole("alert")).toContainText("isn’t a ZIP file");
  dialog = await choose(page, "Choose a ZIP file", zipped("songs.zip", { "a.mp3": "x" }));
  await expect(dialog.getByRole("alert")).toContainText("no pictures in that");

  const many = Object.fromEntries(Array.from({ length: 1100 }, (_, i) => [`${i < 100 ? "few" : "many"}/${i}.svg`, svg(20 + i, 30, "#7b5bd5")]));
  dialog = await choose(page, "Choose a ZIP file", zipped("lots.zip", many));
  await expect(dialog.getByRole("status")).toContainText("1,000 pictures at a time");
  await expect(dialog.getByRole("button", { name: "Add 1,100 pictures" })).toBeDisabled();
  await dialog.locator(".pack-groups label").last().click();
  await dialog.getByRole("button", { name: "Add 100 pictures" }).click();
  await expect(dialog.getByRole("status")).toContainText("of 100…");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await library(page);
  await expect(shelf(page).locator(".stash .place-entry")).toHaveCount(0);

  dialog = await choose(page, "Choose a ZIP file", zipped("lots.zip", many));
  await dialog.locator(".pack-groups label").last().click();
  await dialog.getByRole("button", { name: "Add 100 pictures" }).click();
  // Sixty at a time.
  await expect(shelf(page).locator(".stash .place-entry")).toHaveCount(60, { timeout: 20_000 });
  await shelf(page).getByRole("button", { name: "Show more (40 left)" }).click();
  await expect(shelf(page).locator(".stash .place-entry")).toHaveCount(100);
});
