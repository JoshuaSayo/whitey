// Capture the actual New board templates from the browser build, one clean profile each.
const { chromium } = require("playwright");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    for (const id of ["story", "webtoon", "character", "mood", "timeline", "tasks", "fic"]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
      await page.addInitScript(() => {
        localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      });
      await page.goto(process.env.APP_URL || "http://localhost:4173/");
      await page.locator(".tab-new").click();
      await page.locator(`[data-template="${id}"]`).click();
      await page.locator('[role="tab"][aria-selected="true"]:not([data-tab="main"])').waitFor();
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.fonts.ready);
      await page.locator("#toast > *").first().waitFor({ state: "hidden" });
      await page.screenshot({
        path: path.join(__dirname, "../media/template-" + id + ".jpg"),
        quality: 90, animations: "disabled",
      });
      await page.close();
    }
  } finally {
    await browser.close();
  }
})();
