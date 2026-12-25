// Capture the handwriting font in the production app with a disposable board. Run after npm run build and
// `npm i --no-save hersheytext`, whose public-domain stroke letters stand in for a person's writing.
const { chromium } = require("playwright");
const hershey = require("hersheytext");
const path = require("node:path");

/** One written character for the writing window: strokes of x, y and pressure, a little different per version. */
function written(char, version) {
  const [glyph] = hershey.renderTextArray(char, { font:"futural" });
  if (!glyph?.d) return null;
  let seed = version * 97 + char.codePointAt(0);
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
  const [ax, ay, phase, slant] = [18 + 30 * random(), 18 + 30 * random(), 6 * random(), .12 + .12 * random()];
  const strokes = glyph.d.split("M").filter(Boolean).map(part => {
    const corners = part.replace(/L/g, " ").trim().split(/\s+/).map(p => p.split(",").map(Number));
    const points = [];
    corners.forEach(([x, y], i) => {
      const [fromX, fromY] = corners[Math.max(0, i - 1)];
      const steps = Math.max(1, Math.ceil(Math.hypot(x - fromX, y - fromY) / 1.5));
      for (let j = i ? 1 : steps; j <= steps; j++) {
        const px = (fromX + (x - fromX) * j / steps) * 31, py = (fromY + (y - fromY) * j / steps - 22) * 31;
        points.push([px - py * slant + ax * Math.sin(py / 170 + phase), py + ay * Math.sin(px / 150 + phase), .45 + .25 * Math.sin((i * 2 + j / steps) * .7 + phase)]);
      }
    });
    return points;
  });
  const xs = strokes.flat().map(p => p[0]), middle = (Math.min(...xs) + Math.max(...xs)) / 2;
  return strokes.map(points => ({ pen:true, points:points.flatMap(([x, y, p]) => [x - middle, y, p]) }));
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport:{ width:1152, height:720 }, reducedMotion:"reduce" });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test") return route.abort();
      return route.fulfill({ path:path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });
    const chars = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?':-&"]
      .map(char => [char, [0, 1, 2].map(version => written(char, version)).filter(Boolean)]);
    await page.addInitScript(draft => {
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone:true }));
      localStorage.setItem("whitey.handwriting.", JSON.stringify(draft));
    }, { name:"My handwriting", thick:62, chars });
    await page.goto("http://whitey.test");
    await page.waitForFunction(() => window.whitey?.editor);
    await page.evaluate(() => { window.made = window.whitey.makeHandwriting(); });
    await page.locator(".hw-save:enabled").click();
    await page.evaluate(async () => {
      const font = await window.made, { editor, renderer } = window.whitey;
      const text = (id, x, y, w, fontSize, words, messy, more) => renderer.fitText({ id, type:"text", x, y, w, h:60, text:words, color:"#26262e", fontSize, font:font.file, fontName:font.name, hand:{ seed:id.length * 7 + 3, messy }, ...more });
      const letter = { kind:"speech", tx:.22, ty:1.35, paper:"#ffffff", edge:"#26262e", padding:18, border:3, opacity:100, shadow:"#d9435a", offset:0, curve:0, stretch:100, gradient:false, rays:"none" };
      editor.commit([
        text("day", 70, 285, 380, 54, "A day at Fuji", 4, { color:"#6842bb" }),
        text("story", 74, 420, 590, 31, "We caught the 9:00 train and ate melon bread by the window. Then the clouds moved, and there it was!", 6),
        text("list", 74, 595, 590, 27, "Next time: 2 cameras, 3 rice balls & a map", 6, { color:"#287b67" }),
        text("bubble", 770, 330, 290, 34, "Look! Can you see the top?", 5, { align:"center", letter }),
      ], "Write about the trip");
      editor.setView({ x:0, y:0, zoom:1 });
      editor.setTool("lasso");
      editor.select(["day"]);
    });
    await page.locator(".toast-msg").first().waitFor({ state:"hidden" }).catch(() => {});
    await page.locator("#contextbar").getByRole("button", { name:"Handwriting", exact:true }).click();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(420);
    await page.screenshot({ path:path.join(__dirname, "../media/handwriting-font.jpg"), quality:92 });
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
