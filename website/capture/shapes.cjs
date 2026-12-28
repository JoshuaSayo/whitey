// Joined and cut shapes, round corners, shadows and placed arrow labels, in the production app. Run after npm run build.
const { chromium } = require("playwright");
const path = require("node:path");

const INK = "#26262e";
const shape = (id, kind, x, y, w, h, more = {}) => ({ id, type: "shape", kind, x1: x, y1: y, x2: x + w, y2: y + h, color: INK, width: 3, fill: false, ...more });
const step = (id, x, label, paint) => shape(id, "rect", x, 500, 176, 84, { label, paint, round: 0.6, shadow: true });
const arrow = (id, from, to, x1, x2, label, at) => ({ ...shape(id, "arrow", x1, 542, 0, 0), x2, y2: 542, connector: { from, to, heads: "end", ...(label ? { label, at } : {}) } });
const text = (id, x, y, words) => ({ id, type: "text", x, y, w: 260, h: 34, text: words, color: "#6742bf", fontSize: 26, font: "caveat" });
const SKY = { paint: "#dbeafe", shadow: true }, MOON = { paint: "#ffe08a", shadow: true }, CAT = { paint: "#fff4e0", shadow: true };
// What is combined from what, the lowest shape first.
const parts = {
  cloud: ["join", [["ellipse", 120, 262, 120, 96], ["ellipse", 184, 206, 140, 140], ["ellipse", 276, 246, 122, 112], ["rect", 172, 290, 170, 68]].map(p => [...p, SKY])],
  moon: ["cut", [["ellipse", 500, 196, 164, 164, MOON], ["ellipse", 560, 172, 150, 150, MOON]]],
  cat: ["join", [["triangle", 826, 190, 62, 84], ["triangle", 932, 190, 62, 84], ["ellipse", 820, 222, 180, 142]].map(p => [...p, CAT])],
};
const items = [
  text("t1", 176, 154, "Join four into a cloud"),
  text("t2", 500, 154, "Cut out a moon"),
  text("t3", 826, 154, "Or make a cat"),
  ...Object.entries(parts).flatMap(([name, [, list]]) => list.map(([kind, x, y, w, h, look], i) => shape(name + i, kind, x, y, w, h, look))),
  step("pack", 120, "Pack snacks", "#ffd9e2"), step("look", 484, "Check the sky", "#fff1a6"), step("go", 848, "Moon picnic", "#d9f2df"),
  arrow("a1", "pack", "look", 296, 484), arrow("a2", "look", "go", 660, 848, "clear", 0.3),
];
const face = [
  ...[882, 938].map((x, i) => shape("eye" + i, "ellipse", x - 6, 280, 12, 16, { paint: INK })),
  shape("nose", "ellipse", 904, 304, 12, 8, { paint: "#f19bb0", width: 2 }),
];

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width: 1152, height: 720 }, reducedMotion: "reduce" });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test") return route.abort();
      return route.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });
    await page.addInitScript(doc => {
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      localStorage.setItem("whitey.workspace", JSON.stringify(doc));
    }, { format: "whitey", version: 30, items: [...items, ...face], view: { x: 0, y: 0, zoom: 1 }, meta: {} });
    await page.goto("http://whitey.test");
    await page.waitForFunction(() => window.whitey?.editor.items.length);
    for (const [name, [how, list]] of Object.entries(parts)) {
      await page.evaluate(([ids, how]) => {
        const { editor } = window.whitey;
        editor.select(ids);
        editor.combineSelection(how);
      }, [list.map((_, i) => name + i), how]);
    }
    await page.evaluate(() => window.whitey.editor.select([]));
    await page.waitForTimeout(2500);
    await page.screenshot({ path: "website/media/shapes.jpg", type: "jpeg", quality: 88 });
  } finally {
    await browser.close();
  }
})();
