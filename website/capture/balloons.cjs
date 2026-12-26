// Balloons and a repeated pattern in the production app, on a disposable board. Run after npm run build.
const { chromium } = require("playwright");
const path = require("node:path");

const VIEW = { x: -50, y: -140, zoom: 0.92 };
const ink = "#29223e";
const items = [];
const panel = (id, x1, y1, x2, y2, paint, outline) => {
  items.push({
    id, type: "shape", kind: "rect", x1, y1, x2, y2, color: ink, width: 5, fill: false,
    panel: { radius: 0, ...(outline && { outline: outline.map(([x, y]) => ({ x, y })) }) },
  });
  fill(id, "rect", x1, y1, x2, y2, paint);
};
const line = (panelId, color, width, points) => items.push({
  id: "line" + items.length, type: "stroke", color, width, pressure: false, panelId, points: points.flatMap(([x, y]) => [x, y, 0.5]),
});
const fill = (panelId, kind, x1, y1, x2, y2, paint) => items.push({
  id: "fill" + items.length, type: "shape", kind, x1, y1, x2, y2, color: paint, width: 1, fill: false, paint, panelId,
});
const say = (panelId, kind, text, x, y, w, tail, look = {}) => items.push({
  id: kind + items.length, type: "text", text, align: "center", color: ink, fontSize: 25, x, y, w, h: 60, panelId, ...look,
  letter: { kind, ...(tail && { tx: tail[0], ty: tail[1] }) },
});
const curve = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n));
const ring = (x, y, rx, ry) => curve(40, t => [x + rx * Math.cos(t * 6.4), y + ry * Math.sin(t * 6.4)]);
function cat(id, x, y, s, eyes) {
  fill(id, "ellipse", x - 88 * s, y - 76 * s, x + 88 * s, y + 90 * s, "#ffffff");
  fill(id, "rect", x - 89 * s, y, x + 89 * s, y + 92 * s, "#ffffff");
  const at = points => points.map(([a, b]) => [x + a * s, y + b * s]);
  line(id, ink, 6, at(curve(40, t => [90 * Math.cos(Math.PI * (1 + t)), 78 * Math.sin(Math.PI * (1 + t))])));
  line(id, ink, 6, at([[-86, -24], [-82, -118], [-38, -72]]));
  line(id, ink, 6, at([[38, -72], [82, -118], [86, -24]]));
  line(id, ink, 6, at([[-90, 0], [-96, 90]]));
  line(id, ink, 6, at([[90, 0], [96, 90]]));
  for (const side of [-1, 1]) {
    if (eyes === "happy") line(id, ink, 6, at(curve(12, t => [side * 38 - 15 + 30 * t, -12 - 14 * Math.sin(Math.PI * t)])));
    else line(id, ink, 9, at(ring(side * 38, -14, 4, 7)));
    line(id, "#f29bb0", 9, at([[side * 58 - 7, 12], [side * 58 + 7, 12]]));
  }
  line(id, "#d9577e", 6, at([[-6, 4], [6, 4], [0, 11], [-6, 4]]));
  line(id, ink, 4, at([[-20, 20], [-10, 27], [0, 18], [10, 27], [20, 20]]));
}

panel("one", 0, 0, 800, 290, "#272a52");
panel("two", 0, 320, 420, 700, "#fff6de", [[0, 0], [1, 0], [0.86, 1], [0, 1]]);
panel("three", 372, 320, 800, 700, "#ffeef3", [[0.14, 0], [1, 0], [1, 1], [0, 1]]);
// Night stars, then a sleepy hill with eyes in the dark.
for (const [x, y] of [[60, 50], [190, 30], [330, 70], [470, 36], [610, 60], [740, 40], [120, 130], [700, 130]]) line("one", "#ffe08a", 5, [[x, y], [x + 1, y + 1]]);
line("one", "#6f74b8", 6, curve(40, t => [-10 + 820 * t, 262 - 44 * Math.sin(Math.PI * t)]));
say("one", "system", "Quest complete!\nNap skill +1", 60, 70, 250, null, { color: "#eaf7ff" });
say("one", "dark", "Who dares wake me?", 410, 95, 340, [0.75, 1.5], { color: "#ffffff" });
cat("two", 270, 655, 0.8);
say("two", "double", "You came back!\nWith snacks?", 8, 335, 330, [0.7, 1.12]);
// Hearts in staggered rows, as Repeat draws them.
for (let row = 0; row < 7; row++)
  for (let col = 0; col < 8; col++) {
    const x = 385 + col * 62 + (row % 2) * 31, y = 345 + row * 58;
    line("three", "#f7b5c6", 4, curve(24, t => { const a = t * 2 * Math.PI; return [x + 0.75 * 16 * Math.sin(a) ** 3, y - 0.75 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))]; }));
  }
cat("three", 610, 650, 0.95, "happy");
say("three", "fluffy", "Best day ever!", 470, 370, 300, [0.5, 1.45]);

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test") return route.abort();
      return route.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });
    await page.addInitScript(doc => {
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      localStorage.setItem("whitey.workspace", JSON.stringify(doc));
    }, { format: "whitey", version: 25, items, view: VIEW, meta: {} });
    await page.goto("http://whitey.test");
    await page.waitForFunction(() => window.whitey?.editor.items.length);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(view => {
      const { editor: ed, renderer } = window.whitey;
      ed.commit(ed.items.map(i => (i.type === "text" ? renderer.fitText(i) : i)), "Fit");
      ed.setView(view);
      window.whitey.ui.actions.comics("draw");
    }, VIEW);
    await page.locator(".bubble-picks").waitFor();
    await page.mouse.move(0, 0);
    await page.locator(".save-state", { hasText: "Saved" }).waitFor();
    await page.screenshot({ path: path.join(__dirname, "../media/balloons.jpg"), quality: 92 });
  } finally {
    await browser.close();
  }
})();
