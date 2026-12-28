// A drawing with study covers, two of them open, in the production app. Run after npm run build.
const { chromium } = require("playwright");
const path = require("node:path");

const INK = "#26262e";
const petals = [...Array(8)].map((_, i) => `<ellipse cx="300" cy="105" rx="30" ry="58" fill="#f7a6c1" stroke="${INK}" stroke-width="2.5" transform="rotate(${i * 45} 300 165)"/>`).join("");
const label = (x, y, word, tx, ty) => `<path d="M${x > 300 ? x - 6 : x + 92} ${y}L${tx} ${ty}" stroke="${INK}" stroke-width="2"/><text x="${x}" y="${y + 8}" font-family="sans-serif" font-size="24" fill="${INK}">${word}</text>`;
const flower = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="480"><rect width="600" height="480" rx="14" fill="#fffdf8"/>
<path d="M300 200C290 300 306 360 300 430" fill="none" stroke="#4d8b57" stroke-width="11"/><path d="M300 330q70-70 120-32q-40 62-120 32Z" fill="#8cc796" stroke="${INK}" stroke-width="2.5"/>
<path d="M300 430l-46 34M300 430l4 42M300 430l48 30" stroke="#9a7351" stroke-width="6"/>${petals}<circle cx="300" cy="165" r="32" fill="#ffd45e" stroke="${INK}" stroke-width="2.5"/>
${label(40, 90, "Petal", 238, 118)}${label(440, 170, "Pistil", 326, 168)}${label(40, 300, "Stem", 292, 300)}${label(450, 300, "Leaf", 410, 304)}${label(40, 440, "Roots", 258, 455)}</svg>`;
const covers = [[40, 90], [440, 170], [40, 300], [450, 300], [40, 440]].map(([x, y]) => ({ x: (x - 10) / 600, y: (y - 21) / 480, w: 98 / 600, h: 42 / 480 }));
const at = { x: 110, y: 140, w: 600, h: 480 };
const text = (id, x, y, w, words, fontSize, color) => ({ id, type: "text", x, y, w, h: 40, text: words, color, fontSize, font: "caveat" });
const note = (id, y, words, color) => ({ id, type: "note", x: 790, y, w: 230, h: 120, text: words, color, fontSize: 20 });

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width: 1152, height: 720 }, reducedMotion: "reduce" });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test") return route.abort();
      return route.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });
    await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
    await page.goto("http://whitey.test");
    await page.waitForFunction(() => window.whitey && !window.whitey.editor.readOnly);
    await page.evaluate(async ([svg, at, covers, rest]) => {
      const { assets, editor } = window.whitey;
      const { name } = await assets.add(new Blob([svg], { type: "image/svg+xml" }));
      editor.setView({ x: 0, y: 0, zoom: 1 });
      editor.commit([{ id: "flower", type: "image", ...at, src: name, covers }, ...rest], "Add", []);
      editor.setTool("lasso");
      editor.select([]);
    }, [flower, at, covers, [
      text("title", 790, 150, 300, "Parts of a flower", 34, "#6742bf"),
      note("n1", 230, "Say the name first, then tap the cover.", "#fff1a6"),
      note("n2", 380, "Missed one? Tap it closed and try again.", "#d9f2df"),
    ]]);
    // Tap two covers open, as she would.
    for (const i of [0, 3]) await page.mouse.click(at.x + (covers[i].x + covers[i].w / 2) * at.w, at.y + (covers[i].y + covers[i].h / 2) * at.h);
    await page.mouse.move(700, 690);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: "website/media/study.jpg", type: "jpeg", quality: 88 });
  } finally {
    await browser.close();
  }
})();
