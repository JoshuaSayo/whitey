// A story plan and a night sketch in dark mode on Night paper, in the production app. Run after npm run build.
const { chromium } = require("playwright");
const path = require("node:path");

const CHALK = "#f1ede4", GOLD = "#f3d77a", BLUE = "#9dbdf0", ROSE = "#f19bb0";
let n = 0;
const line = (points, color = CHALK, width = 4) => ({ id: "line" + n++, type: "stroke", color, width, pressure: false, points: points.flatMap(([x, y]) => [x, y, 0.5]) });
const curve = (from, to, at, steps = 60) => Array.from({ length: steps + 1 }, (_, i) => at(from + ((to - from) * i) / steps));
const dense = points => points.flatMap(([x, y], i) => (i ? curve(0, 1, t => [points[i - 1][0] + (x - points[i - 1][0]) * t, points[i - 1][1] + (y - points[i - 1][1]) * t], 12) : [[x, y]]));
const text = (x, y, w, words, fontSize, color = CHALK) => ({ id: "text" + n++, type: "text", x, y, w, h: fontSize * 1.3, text: words, color, fontSize, font: "caveat" });
const note = (x, y, words, color) => ({ id: "note" + n++, type: "note", x, y, w: 164, h: 112, text: words, color, fontSize: 24, font: "caveat" });
// The cat of the Smudge picture, on a roof under the moon.
const cat = [
  [700, 452], [690, 420], [694, 385], [712, 362], [704, 342], [703, 312], [706, 280], [724, 298],
  [742, 293], [760, 298], [778, 280], [781, 312], [780, 342], [772, 362], [790, 385], [794, 420], [784, 452], [700, 452],
].map(([x, y]) => [x + 120, y + 92]);
const star = (x, y, r = 7) => [line([[x - r, y], [x + r, y]], GOLD, 2.5), line([[x, y - r], [x, y + r]], GOLD, 2.5)];
const shape = (id, x1, y1, x2, y2, label, color) => ({ id, type: "shape", kind: "rect", x1, y1, x2, y2, color, width: 3, fill: false, label });
const items = [
  text(104, 150, 420, "Episode 7: the night train", 40),
  line(curve(104, 470, x => [x, 208 + 3 * Math.sin(x / 26)]), ROSE),
  note(104, 246, "Who left the lantern on?", "#fff1a6"),
  note(300, 246, "The cat knows", "#e4dafb"),
  shape("a", 104, 414, 248, 486, "Station", CHALK),
  shape("b", 340, 414, 484, 486, "Rooftop", BLUE),
  { id: "go", type: "shape", kind: "arrow", x1: 256, y1: 450, x2: 332, y2: 450, color: CHALK, width: 3, fill: false },
  text(104, 534, 420, "Draw the moon bigger on page 2", 28, GOLD),
  line(curve(0, 2 * Math.PI, a => [952 + 58 * Math.cos(a), 258 + 58 * Math.sin(a)]), GOLD),
  line(curve(-0.6, 1.7, a => [934 + 44 * Math.cos(a), 250 + 44 * Math.sin(a)]), GOLD, 2.5),
  ...star(640, 210), ...star(760, 180, 5), ...star(1050, 190, 5), ...star(700, 330, 5), ...star(1064, 360),
  line(dense([[590, 640], [660, 545], [1010, 545], [1080, 640]]), BLUE),
  ...[0, 1, 2, 3].map(i => line(dense([[720 + i * 72, 545], [712 + i * 82, 640]]), BLUE, 2)),
  line(dense(cat)),
  line([[906, 538], [942, 532], [956, 506], [942, 488], [932, 500]], CHALK, 6),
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
      localStorage.setItem("whitey.theme", "dark");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, theme: "dark" }));
      localStorage.setItem("whitey.workspace", JSON.stringify(doc));
    }, { format: "whitey", version: 29, items, look: { pattern: "dots", paper: "night" }, view: { x: 0, y: 0, zoom: 1 }, meta: {} });
    await page.goto("http://whitey.test");
    await page.waitForFunction(() => window.whitey?.editor.items.length);
    await page.waitForTimeout(500);
    await page.screenshot({ path: "website/media/dark.jpg", type: "jpeg", quality: 88 });
  } finally {
    await browser.close();
  }
})();
