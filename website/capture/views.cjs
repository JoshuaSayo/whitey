// Additional views from a disposable browser board, using Whitey's real menus.
const { chromium } = require("playwright");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width: 1152, height: 720 }, reducedMotion: "reduce" });
    await page.addInitScript(() => {
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    });
    await page.goto(process.env.APP_URL || "http://localhost:4173/");
    const capture = async (name) => {
      await page.mouse.move(0, 0);
      await page.locator("#toast > *").first().waitFor({ state: "hidden" });
      await page.screenshot({ path: path.join(__dirname, "../media/" + name + ".jpg"), quality: 91, animations: "disabled" });
    };
    await page.locator(".tab-new").click();
    await page.locator('[data-template="story"]').click();
    await page.locator('[role="tab"][aria-selected="true"]:not([data-tab="main"])').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.press("Control+s");
    await page.locator("#toast > *").first().waitFor({ state: "hidden" });
    await page.keyboard.press("Control+f");
    await page.locator("#find-bar input").fill("chapter");
    await page.locator(".find-ping").waitFor();
    await capture("find");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+Shift+E");
    await page.locator("dialog .board-preview").waitFor();
    await capture("export");
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.whitey.showBackups());
    await page.locator(".backup-list button").first().click();
    await page.locator("dialog .board-preview").waitFor();
    await capture("backup");
  } finally {
    await browser.close();
  }
})();
