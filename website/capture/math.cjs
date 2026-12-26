// A handwritten sum with its answer and two equations in the production app, on a disposable board. Run after npm run build.
const { chromium } = require("playwright");
const path = require("node:path");

// Numbers and signs drawn by hand on a 10 by 16 grid.
const signs = {
  1: [[2, 3, 5, 0, 5, 16]],
  2: [[1, 3, 3, 0, 7, 0, 9, 3, 8, 7, 4, 12, 0, 16, 10, 16]],
  3: [[1, 1, 5, 0, 8, 2, 8, 5, 4, 8, 8, 9, 9, 12, 7, 15, 3, 16, 0, 14]],
  4: [[6, 0, 0, 11, 10, 11], [7, 6, 7, 16]],
  5: [[2, 0, 1, 7, 5, 6, 9, 8, 9, 13, 6, 16, 1, 15], [2, 0, 9, 0]],
  6: [[8, 0, 4, 3, 1, 8, 1, 13, 4, 16, 8, 14, 9, 11, 6, 8, 2, 10]],
  "+": [[0, 8, 8, 8], [4, 4, 4, 12]],
  "×": [[0, 4, 7, 12], [7, 4, 0, 12]],
  "=": [[0, 6, 8, 6], [0, 10, 8, 10]],
};
const equation = (id, x, y, text, fontSize, color) => ({ id, type: "text", tex: true, text, x, y, w: 300, h: 90, color, fontSize });
const items = [
  equation("roots", 660, 190, "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}", 46, "#29223e"),
  equation("sum", 690, 400, "\\sum_{i=1}^{n} i=\\frac{n(n+1)}{2}", 46, "#6a4fc3"),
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
    }, { format: "whitey", version: 27, items, view: { x: 0, y: 0, zoom: 1 }, meta: {} });
    await page.goto("http://whitey.test");
    await page.waitForFunction(() => window.whitey?.editor.items.length);
    await page.evaluate(() => window.whitey.editor.setTool("pen"));
    const write = async (sum, x, y, k) => {
      for (const sign of sum) {
        const paths = signs[sign];
        for (const p of paths) {
          await page.mouse.move(x + p[0] * k, y + p[1] * k);
          await page.mouse.down();
          for (let i = 2; i < p.length; i += 2) await page.mouse.move(x + p[i] * k, y + p[i + 1] * k, { steps: 4 });
          await page.mouse.up();
        }
        x += (Math.max(...paths.flatMap(p => p.filter((_v, i) => i % 2 === 0))) + 4) * k;
      }
    };
    const answer = page.getByRole("group", { name: "Answer" }).getByRole("button").first();
    await write("12+5=", 150, 210, 4.4);
    await answer.click();
    await write("36×4=", 150, 420, 4.4);
    await answer.waitFor();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(__dirname, "../media/math.jpg"), quality: 92 });
  } finally {
    await browser.close();
  }
})();
