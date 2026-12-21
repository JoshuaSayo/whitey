// Run with --readme to refresh only the two GitHub banners.
const { chromium } = require("playwright");
const { writeFileSync } = require("node:fs");
const path = require("node:path");

async function landingPage(browser, viewport, colorScheme) {
  const page = await browser.newPage({ viewport, colorScheme, reducedMotion: "reduce" });
  await page.route("https://api.github.com/**", (route) => route.abort());
  await page.goto(process.env.SITE_URL || "http://127.0.0.1:8080/");
  return page;
}

async function socialPreview(browser) {
  const page = await landingPage(browser, { width: 1200, height: 630 }, "light");
  await page.addStyleTag({ content: `
    header { justify-content: center; height: 76px }
    header nav, .nav-actions, .hero .actions, .watch, .promises, .hint, .board-actions, .tools, .caption { display: none }
    .hero { padding: 6px 0 96px }
    .ridge { width: 100%; left: 0; height: 192px }
    .opening { background: linear-gradient(#fffefa 20%, #fff1e4) }
    .hero p { margin: 25px 0 0; font-size: 24px }
    .plane { top: 1%; left: -3%; width: 13% }
    .stars { top: 3%; right: -2%; width: 11% }
    .playground { width: 710px }
    .sheet { margin: 10px 0 }
  ` });
  await page.locator(".hero p").evaluate((node) => {
    node.textContent = "Free and open source for Windows, Android and Linux";
  });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.resolve(__dirname, "../img/og.png") });
}

async function readmeBanner(browser, colorScheme) {
  const page = await landingPage(browser, { width: 1440, height: 374 }, colorScheme);
  await page.addStyleTag({ content: `
    header, .hero > :not(.plane, .stars, h1) { display: none }
    .hero { width: 100%; max-width: none; height: 374px; padding: 0 }
    .ridge { height: 239px }
    .plane { left: 11.5%; top: 3.5%; width: 214px; z-index: 1 }
    .stars { right: 11%; top: 6%; width: 177px }
    #headline { font: 800 168px/1.14 Inter; letter-spacing: -.035em; padding-top: 28px; padding-right: .12em }
    #headline svg { position: absolute; width: 760px; left: 50%; transform: translateX(-50%); top: 0; overflow: visible }
  ` });
  await page.locator("#headline").evaluate((title) => {
    title.innerHTML = `Whitey<svg viewBox="0 0 760 300">
      <path d="M115 249 C207 225 372 213 497 220 Q525 222 465 229 L296 257 Q473 232 639 249"
        stroke="var(--accent)" stroke-width="9"/>
      <use href="#board-marker" transform="translate(639 249) scale(1.72)"/>
    </svg>`;
  });
  await page.evaluate(() => document.fonts.ready);
  const name = colorScheme === "dark" ? "banner-night.webp" : "banner.webp";
  // Chromium can capture WebP directly, without an image conversion step.
  const session = await page.context().newCDPSession(page);
  const { data } = await session.send("Page.captureScreenshot", { format: "webp", quality: 94 });
  writeFileSync(path.resolve(__dirname, "../../.github/assets", name), data, "base64");
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    if (!process.argv.includes("--readme")) await socialPreview(browser);
    await readmeBanner(browser, "light");
    await readmeBanner(browser, "dark");
  } finally {
    await browser.close();
  }
})();
