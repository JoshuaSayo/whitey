// Render a social preview from the current landing page, without release requests.
const { chromium } = require("playwright");
const path = require("node:path");
(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: "reduce" });
    await page.route("https://api.github.com/**", (route) => route.abort());
    await page.goto(process.env.SITE_URL || "http://127.0.0.1:8080/");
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
      node.textContent = "Free and open source for Windows and Android";
    });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.resolve(__dirname, "../img/og.png") });
  } finally {
    await browser.close();
  }
})();
