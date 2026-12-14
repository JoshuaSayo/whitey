/**
 * Captures the board templates for the "What will you make?" section.
 * Opens each template in a fresh browser build, fits it in view (not the webtoon strip,
 * which is shown from the top), hides the app's bars and saves a full-size screenshot.
 * Then run templates.py to crop them into website/media/use-*.jpg.
 *
 *   npx vite build && npx vite preview --port 4173 --strictPort &
 *   node website/capture/templates.cjs && python3 website/capture/templates.py
 */
const { chromium } = require("playwright");
const os = require("os");
const path = require("path");
const fs = require("fs");

const URL = process.env.WHITEY_URL || "http://localhost:4173/";
const RAW = path.join(os.tmpdir(), "whitey-templates");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// [viewport width, height, fit to view]
const plan = {
  webtoon: [900, 675, false],
  story: [1200, 900, true],
  timeline: [1200, 900, true],
  character: [1200, 900, true],
  mood: [1200, 900, true],
  fic: [1440, 900, false],
};

(async () => {
  fs.mkdirSync(RAW, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  for (const [id, [width, height, fit]] of Object.entries(plan)) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
    await page.goto(URL);
    await page.locator(".save-state").waitFor();
    await page.click(".tab-new");
    await sleep(600);
    await page.click(`[data-template="${id}"]`);
    await sleep(1200);
    if (fit) {
      await page.keyboard.press("Shift+Digit1");
      await sleep(1000);
    }
    await page.addStyleTag({ content: "#app > *:not(#stage), body > *:not(#app) { display: none !important }" });
    await page.mouse.move(width - 2, height - 2);
    await sleep(500);
    await page.screenshot({ path: path.join(RAW, `${id}.png`) });
    await ctx.close();
    console.log(`${id}: captured`);
  }
  await browser.close();
})();
