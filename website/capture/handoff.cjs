// After npm run build, run node website/capture/handoff.cjs.
// Transfer the sample mood board through the app's own file pickers.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const width = 1200,
  height = 750;
const media = path.resolve(__dirname, "../media");
const board = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../boards/mood.whitey"), "utf8"));
(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test" || !/^\/(?:assets\/[\w.\-]+)?$/.test(url.pathname)) return route.abort();
      return route.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });
    await page.addInitScript(({ assets, ...data }) => {
      const db = indexedDB.open("whitey-assets", 1);
      db.onupgradeneeded = () => {
        const store = db.result.createObjectStore("assets");
        for (const [key, b64] of Object.entries(assets))
          store.put(
            Uint8Array.from(atob(b64), (s) => s.charCodeAt(0)),
            key,
          );
      };
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      const seen = new Set();
      CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
        if (image instanceof HTMLImageElement || image instanceof ImageBitmap) seen.add(image);
        window.loadedImages = seen.size;
        return draw.call(this, image, ...args);
      };
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      localStorage.setItem("whitey.workspace", JSON.stringify(data));
    }, board);
    await page.goto("https://whitey.test/");
    await page.waitForFunction((count) => window.whitey?.editor.items.length === count, board.items.length);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction((n) => window.loadedImages >= n, Object.keys(board.assets).length);
    await page.evaluate(() => window.whitey.deviceHandoff());
    const dialog = page.locator(".handoff");
    const button = (name) => dialog.getByRole("button", { name, exact: true });
    const downloaded = page.waitForEvent("download", { timeout: 8000 });
    await button("Save a handoff").click();
    const file = await downloaded;
    const name = file.suggestedFilename(),
      bytes = fs.readFileSync(await file.path());
    const code = await dialog.locator(".handoff-receipt strong").textContent();
    assert.ok(name.includes(code));
    await button("Done").click();
    await page.evaluate(() => window.whitey.deviceHandoff());
    await button("To here").click();
    const picked = page.waitForEvent("filechooser");
    await button("Choose a file").click();
    await (
      await picked
    ).setFiles({
      name: name.replace(/^.* - Whitey /, "A summer in Japan - Whitey "),
      mimeType: "application/json",
      buffer: bytes,
    });
    assert.equal(await dialog.locator(".handoff-receipt strong").textContent(), code);
    await page.locator(".toast-msg").first().waitFor({ state: "hidden" });
    await page.mouse.move(20, 20);
    await page.screenshot({ path: path.join(media, "handoff.jpg"), quality: 94, animations: "disabled" });
    for (const [width, height] of [
      [320, 600],
      [640, 320],
      [360, 760],
    ]) {
      await page.setViewportSize({ width, height });
      const box = await button("Open in new tab").boundingBox();
      assert.ok(
        box.y >= 0 && box.y + box.height <= height && box.x + box.width <= width,
        "Open must be fully visible",
      );
      assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    }
    console.log("Handoff file, code and preview checked at four sizes.");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
