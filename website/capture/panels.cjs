// Panel layouts in the production app, on a disposable board. Run after npm run build.
const { chromium } = require("playwright");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test") return route.abort();
      return route.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });
    await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
    await page.goto("http://whitey.test");
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.locator(".main-menu").getByText("Comics & replay", { exact: true }).click();
    await page.locator(".menu-item").filter({ hasText: "Panel layouts" }).click();
    for (const name of ["Wide", "Slanted", "Big right"])
      await page.locator(".row-picks").getByRole("button", { name, exact: true }).click();
    // A little sketch in the first two rows, clipped by their panels. The last row is still empty.
    await page.evaluate(() => {
      const ed = window.whitey.editor;
      const [wide, left, right] = ed.items;
      const lines = [];
      const line = (panel, color, width, points) => lines.push({
        type: "stroke", id: "sketch" + lines.length, color, width, pressure: false, panelId: panel.id,
        points: points.flatMap(([x, y]) => [panel.x1 + x, panel.y1 + y, 0.5]),
      });
      const curve = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n));
      const ring = (x, y, rx, ry) => curve(40, t => [x + rx * Math.cos(t * 6.4), y + ry * Math.sin(t * 6.4)]);
      const ink = "#29223e";
      // Fuji, the evening sun and a lake.
      line(wide, "#e9833a", 9, ring(610, 130, 56, 56));
      line(wide, ink, 6, curve(60, t => [60 + 560 * t, 340 - 250 * Math.exp(-(((t - 0.5) / 0.2) ** 2))]));
      line(wide, "#5b7fd1", 5, [[268, 160], [296, 184], [318, 162], [342, 190], [366, 164], [388, 184], [412, 160]]);
      line(wide, ink, 5, curve(30, t => [-20 + 840 * t, 346 + 4 * Math.sin(t * 20)]));
      for (const [x, y, w] of [[90, 380, 150], [330, 400, 220], [560, 376, 170]])
        line(wide, "#5b7fd1", 5, curve(20, t => [x + w * t, y + 5 * Math.sin(t * 12)]));
      // A cat looks up.
      line(left, ink, 7, [...curve(30, t => [50 + 290 * t, 470 - 260 * Math.sin(Math.PI * t) ** 0.6])]);
      line(left, ink, 7, [[88, 270], [92, 150], [160, 218]]);
      line(left, ink, 7, [[232, 216], [304, 150], [308, 270]]);
      for (const x of [140, 250]) { line(left, ink, 7, ring(x, 312, 20, 27)); line(left, ink, 10, ring(x + 4, 303, 6, 8)); }
      line(left, "#d9577e", 8, [[186, 348], [206, 348], [196, 360], [186, 348]]);
      line(left, ink, 5, [[160, 380], [178, 390], [196, 374], [214, 390], [232, 380]]);
      // And then it runs.
      const from = [170, 230];
      for (let a = 0; a < 6.28; a += 0.26) {
        const r = 95 + 28 * Math.sin(a * 5);
        line(right, a % 0.52 < 0.26 ? ink : "#7551c3", 6, [[from[0] + r * Math.cos(a), from[1] + r * Math.sin(a)], [from[0] + 420 * Math.cos(a), from[1] + 420 * Math.sin(a)]]);
      }
      line(right, "#e9833a", 12, [[165, 170], [164, 250]]);
      line(right, "#e9833a", 14, [[163, 284], [165, 286]]);
      ed.commit([...ed.items, ...lines], "Sketch");
      const zoom = 0.43;
      ed.setView({ zoom, x: wide.x1 - 230 / zoom, y: wide.y1 - 118 / zoom });
    });
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await page.locator(".save-state", { hasText: "Saved" }).waitFor();
    await page.screenshot({ path: path.join(__dirname, "../media/panel-layouts.jpg"), quality: 92 });
  } finally {
    await browser.close();
  }
})();
