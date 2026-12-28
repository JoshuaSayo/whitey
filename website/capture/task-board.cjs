// A Task board with Dates open beside it, in the production app. Run after npm run build.
const { chromium } = require("playwright");
const path = require("node:path");

const CARDS = [
  [0, "Finish chapter 3 by Jan 9", "#fff1a6"], [0, "Call Bea on Dec 30", "#fff1a6"], [0, "Dentist Jan 5, 3pm", "#fff1a6"],
  [1, "Color the train scene", "#ffd9c7"], [2, "New shoes for the red outfit", "#d0efdd"],
];

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width: 1152, height: 720 }, reducedMotion: "reduce", locale: "en-US" });
    await page.clock.setFixedTime(new Date("2026-12-28T10:00:00"));
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test") return route.abort();
      return route.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });
    await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, sketchy: true })));
    await page.goto("http://whitey.test");
    await page.waitForFunction(() => window.whitey && !window.whitey.editor.readOnly);
    await page.evaluate(() => void window.whitey.newBoard());
    await page.locator('[data-template="tasks"]').click();
    await page.locator('[role="tab"][aria-selected="true"]:not([data-tab="main"])').waitFor();
    await page.evaluate(cards => {
      const ed = window.whitey.editor;
      const columns = ed.items.filter(it => it.type === "shape");
      const notes = cards.map(([col, text, color], i) => ({
        id: "card" + i, type: "note", x: columns[col].x1 + 20, w: 260, h: 90, text, color, fontSize: 20,
        y: columns[col].y1 + 76 + 104 * cards.slice(0, i).filter(([c]) => c === col).length,
      }));
      ed.commit([...ed.items.filter(it => it.type !== "note"), ...notes], "Cards", []);
      ed.setTool("lasso");
      ed.select([]);
      ed.setView({ x: -886, y: -822, zoom: 0.65 });
      window.whitey.openFind();
    }, CARDS);
    await page.getByRole("button", { name: "Dates", exact: true }).click();
    await page.locator(".find-bell").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.locator("#toast > *").first().waitFor({ state: "hidden", timeout: 15000 });
    await page.mouse.move(700, 700);
    await page.screenshot({ path: "website/media/task-board.jpg", type: "jpeg", quality: 88 });
  } finally {
    await browser.close();
  }
})();
