// Words with their own bold, color and highlight in the production app, on a disposable board. Run after npm run build.
const { chromium } = require("playwright");
const path = require("node:path");

const ink = "#29223e";
const text = (id, x, y, w, words, font, fontSize, styles) => ({
  id, type: "text", x, y, w, h: 50, text: words, font, fontSize, color: ink,
  marks: styles.map(([part, style]) => ({ from: words.indexOf(part), to: words.indexOf(part) + part.length, ...style })),
});
const items = [
  // Beside the open menu, not under it.
  text("plan", 470, 235, 620, "Day two: leave Tokyo at 7:10. Sit on the right side for Mt. Fuji and do not miss the last bus home.", "lora", 38, [
    ["Day two:", { bold: true }], ["7:10", { bold: true, color: "#d9435a" }], ["do not", { italic: true, color: "#d9435a" }], ["last bus home", { back: "#ffe45c" }],
  ]),
  text("note", 150, 495, 850, "Bring the blue lantern, two rolls of film and melon bread for everyone", "caveat", 52, [
    ["blue lantern", { bold: true, color: "#2e7bd6" }], ["melon bread", { back: "#b8f0a0" }],
  ]),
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
    await page.evaluate(async () => {
      const { editor: ed, renderer, fonts, ui } = window.whitey;
      for (const font of ["lora", "caveat"]) await fonts.load(font);
      await document.fonts.ready;
      ed.commit(ed.items.map(i => renderer.fitText(i)), "Fit");
      ed.setTool("lasso");
      ed.select(["plan"]);
      ui.editNote("plan");
    });
    // Select "right side", as she would with Shift and the arrows.
    await page.keyboard.press("Control+Home");
    const from = items[0].text.indexOf("right side");
    for (let i = 0; i < from; i++) await page.keyboard.press("ArrowRight");
    for (let i = 0; i < "right side".length; i++) await page.keyboard.press("Shift+ArrowRight");
    await page.locator("#contextbar").getByRole("button", { name: "Highlight" }).click();
    await page.locator("[data-text-highlight]").first().waitFor();
    await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(__dirname, "../media/styled-words.jpg"), quality: 92 });
  } finally {
    await browser.close();
  }
})();
