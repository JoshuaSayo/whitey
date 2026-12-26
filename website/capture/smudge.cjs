// A sunset colored with the fill bucket and blended with Smudge in the production app, on a disposable board. Run after npm run build.
const { chromium } = require("playwright");
const path = require("node:path");

const INK = "#2d2640";
let n = 0;
const line = (points, width = 5) => ({ id: "line" + n++, type: "stroke", color: INK, width, pressure: false, locked: true, points: points.flatMap(([x, y]) => [x, y, 0.5]) });
const curve = (from, to, at, steps = 60) => Array.from({ length: steps + 1 }, (_, i) => at(from + ((to - from) * i) / steps));
const oval = (cx, cy, rx, ry, from = 0, to = 2 * Math.PI) => curve(from, to, a => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
const L = 126, R = 1026, T = 130, B = 640;
const hill = x => 500 - 62 * Math.exp(-(((x - 760) / 230) ** 2)) + 14 * Math.sin(x / 120);
// A cat on the hill, seen from behind.
const dense = points => points.flatMap(([x, y], i) => (i ? curve(0, 1, t => [points[i - 1][0] + (x - points[i - 1][0]) * t, points[i - 1][1] + (y - points[i - 1][1]) * t], 12) : [[x, y]]));
const cat = [
  [700, 452], [690, 420], [694, 385], [712, 362], [704, 342], [703, 312], [706, 280], [724, 298],
  [742, 293], [760, 298], [778, 280], [781, 312], [780, 342], [772, 362], [790, 385], [794, 420], [784, 452],
];
const items = [
  line(dense([[L, T], [R, T], [R, B], [L, B], [L, T]])),
  line(curve(L, R, x => [x, hill(x)])),
  line(oval(390, 372, 62, 62)),
  line(dense([...cat, [760, 456], [720, 456], [700, 452]])),
  line([[786, 446], [822, 440], [836, 414], [822, 396], [812, 408]], 7),
];
// Edges between the sky's colors, outside the sun and the cat. They go away once the bucket has used them.
const bands = [[228, L, R], [320, L, 356], [320, 424, 703], [320, 781, R], [412, L, 343], [412, 437, 691], [412, 793, R]]
  .map(([y, from, to], i) => ({ ...line([[from, y], [to, y]], 1), id: "band" + i, locked: undefined }));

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
    }, { format: "whitey", version: 28, items: [...items, ...bands], look: { pattern: "dots", paper: "cream" }, view: { x: 0, y: 0, zoom: 1 }, meta: {} });
    await page.goto("http://whitey.test");
    await page.waitForFunction(() => window.whitey?.editor.items.length);
    const fill = async (color, x, y) => {
      await page.evaluate(color => { const ed = window.whitey.editor; ed.setTool("fill"); ed.setColor(color); }, color);
      await page.mouse.click(x, y);
    };
    await fill("#5a63c9", 300, 170);
    await fill("#b06cc4", 300, 275);
    for (const x of [200, 600, 900]) await fill("#f0839b", x, 370);
    for (const x of [200, 600, 900]) await fill("#ffb46b", x, 430);
    await fill("#ffe08a", 390, 372);
    await fill("#3f8a76", 300, 590);
    await fill("#fffdf8", 742, 400);
    await fill("#fffdf8", 812, 430);
    await page.evaluate(() => {
      const ed = window.whitey.editor;
      ed.commit(ed.items.filter(i => !i.id.startsWith("band")), "Tidy");
    });
    const smudge = async (size, points) => {
      await page.evaluate(size => { const ed = window.whitey.editor; ed.setTool("smudge"); ed.setWidthIndex(size); }, size);
      await page.mouse.move(...points[0]);
      await page.mouse.down();
      for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 4 });
      await page.mouse.up();
      await page.waitForFunction(() => !window.whitey.editor.inTransient);
    };
    // Small circles along each edge, there and back, with a smaller tip near the lines.
    const blend = async (size, r, y, from, to) => {
      const along = curve(0, 1, t => [from + (to - from) * t + r * Math.cos((t * (to - from)) / 9), y + r * Math.sin((t * (to - from)) / 9)], Math.round((to - from) / 5));
      await smudge(size, along);
      await smudge(size, along.reverse());
    };
    for (const [y, from, to] of [[228, 178, 974], [320, 178, 310], [320, 475, 650], [320, 832, 974], [412, 178, 292], [412, 490, 590], [412, 878, 974]]) await blend(2, 20, y, from, to);
    for (const [y, from, to] of [[228, 152, 190], [228, 960, 1000], [320, 152, 190], [320, 960, 1000], [320, 640, 678], [412, 152, 190], [412, 960, 1000], [412, 580, 662]]) await blend(1, 8, y, from, to);
    await page.mouse.move(560, 228);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(__dirname, "../media/smudge.jpg"), quality: 92 });
  } finally {
    await browser.close();
  }
})();
