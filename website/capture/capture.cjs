// Records the real Whitey editor (browser build) for the website: screenshots and short clips.
//
// Usage (from the repo root):
//   npx vite build && npx vite preview --port 4173 --strictPort &
//   npm i --no-save hersheytext
//   node website/capture/capture.cjs          (ONLY=tidy re-records just the neat-shapes clip,
//                                             ONLY=keys just the keyboard shortcuts clip,
//                                             ONLY=colors just the palettes, dashes and eyedropper clip,
//                                             ONLY=toolbar just the customize-toolbar clip,
//                                             ONLY=tabs just the boards-in-tabs clip,
//                                             ONLY=fonts just the fonts clip,
//                                             ONLY=phone just the Android phone still;
//                                             PHONE_ADD=<png>, PHONE_FONTS=<png>, PHONE_BOARDS=<png> and PHONE_STEADY=<png>
//                                             also save the + Add sheet, the Font list, the Boards sheet and the
//                                             pen's strip with Steady lines for the README;
//                                             ONLY=steady just the Steady lines clip)
//
// Ink is drawn with pen pointer events (with pressure) through the Chrome DevTools protocol,
// handwriting comes from the public-domain Hershey "cursive" stroke font, and clips are
// recorded from screencast frames and encoded with ffmpeg into website/media/.
const { chromium } = require("playwright");
const hershey = require("hersheytext");
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");

const OUT = path.resolve(__dirname, "../media");
const URL = process.env.WHITEY_URL || "http://localhost:4173/";
const W = 1440;
const H = 900;
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Polylines (screen px) for a line of cursive text. */
function cursive(text, x0, y0, scale, slant = 0) {
  const chars = hershey.renderTextArray(text, { font: "cursive" });
  const lines = [];
  let cx = 0;
  for (const ch of chars) {
    if (!ch) {
      cx += 10;
      continue;
    }
    for (const part of ch.d.split("M").filter(Boolean)) {
      const nums = part.replace("L", " ").trim().split(/[\s]+/).map((p) => p.split(",").map(Number));
      lines.push(nums.map(([x, y]) => [x0 + (cx + x - y * slant) * scale, y0 + y * scale]));
    }
    cx += ch.width * 1.68;
  }
  return lines;
}

/** Densify a polyline so the pen moves smoothly (and the clip looks hand-drawn). */
function densify(pts, step = 5) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

class Pen {
  constructor(cdp, speed = 6) {
    this.cdp = cdp;
    this.speed = speed; // ms between samples
  }
  ev(type, x, y, force, buttons) {
    return this.cdp.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      buttons,
      clickCount: type === "mouseMoved" ? 0 : 1,
      pointerType: "pen",
      force,
    });
  }
  async stroke(pts, { step = 5, base = 0.55, hold = 0 } = {}) {
    const d = densify(pts, step);
    const n = d.length;
    const pressure = (i) => {
      const t = i / Math.max(1, n - 1);
      const taper = Math.min(1, t * 6, (1 - t) * 6);
      return Math.max(0.12, Math.min(1, (base + 0.25 * Math.sin(t * Math.PI * 3)) * (0.45 + 0.55 * taper)));
    };
    await this.ev("mouseMoved", d[0][0], d[0][1], 0, 0);
    await this.ev("mousePressed", d[0][0], d[0][1], pressure(0), 1);
    for (let i = 1; i < n; i++) {
      await this.ev("mouseMoved", d[i][0], d[i][1], pressure(i), 1);
      if (this.speed) await sleep(this.speed);
    }
    // Keeping the pen still at the end straightens the stroke (hold to straighten).
    if (hold) await sleep(hold);
    await this.ev("mouseReleased", d[n - 1][0], d[n - 1][1], 0, 0);
  }
  async write(lines, opts) {
    for (const l of lines) await this.stroke(l, { step: 3, ...opts });
  }
}

/** Screencast recorder: keeps timestamped JPEG frames, then encodes an mp4 + webm. */
class Recorder {
  constructor(cdp) {
    this.cdp = cdp;
    this.frames = [];
    cdp.on("Page.screencastFrame", async (f) => {
      if (this.on) this.frames.push({ t: f.metadata.timestamp, data: f.data });
      await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    });
  }
  async start() {
    this.frames = [];
    this.on = true;
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W * 2, maxHeight: H * 2, everyNthFrame: 1 });
  }
  async stop(name, { holdEnd = 1.2, crop = null, speed = 1 } = {}) {
    await sleep(300);
    this.on = false;
    await this.cdp.send("Page.stopScreencast");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whitey-frames-"));
    const list = [];
    this.frames.forEach((f, i) => {
      const file = path.join(dir, `f${String(i).padStart(5, "0")}.jpg`);
      fs.writeFileSync(file, Buffer.from(f.data, "base64"));
      const next = this.frames[i + 1];
      const dur = next ? Math.max(0.001, next.t - f.t) : holdEnd;
      list.push(`file '${file}'\nduration ${dur.toFixed(4)}`);
    });
    list.push(`file '${path.join(dir, `f${String(this.frames.length - 1).padStart(5, "0")}.jpg`)}'`);
    const concat = path.join(dir, "list.txt");
    fs.writeFileSync(concat, list.join("\n"));
    // crop is in CSS px [x, y, w, h] (screencast frames come at CSS size)
    const c = crop ? `crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]},` : "";
    const vf = `setpts=PTS/${speed},fps=30,${c}scale=${crop ? crop[2] : 1440}:-2:flags=lanczos,format=yuv420p`;
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", concat, "-vf", vf, "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-movflags", "+faststart", "-an", path.join(OUT, `${name}.mp4`)]);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(OUT, `${name}.mp4`), "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "36", "-row-mt", "1", "-an", path.join(OUT, `${name}.webm`)]);
    // poster = last frame of the encoded clip
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-sseof", "-0.1", "-i", path.join(OUT, `${name}.mp4`), "-frames:v", "1", "-q:v", "3", "-update", "1", path.join(OUT, `${name}-poster.jpg`)]);
    fs.rmSync(dir, { recursive: true, force: true });
    console.log(`${name}: ${this.frames.length} frames`);
  }
}

async function boot(browser) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
  });
  await page.goto(URL);
  await page.locator(".save-state").waitFor();
  const cdp = await ctx.newCDPSession(page);
  return { ctx, page, cdp, pen: new Pen(cdp), rec: new Recorder(cdp) };
}

const tool = (page, name) => page.locator(`[data-tour="${name}"]`).click();
const color = (page, hex) => page.click(`[data-color="${hex}"]`);

/** A soft illustrated "photo" to paste, drawn on a canvas in the page. */
async function pasteIllustration(page, w, h) {
  await page.evaluate(
    async ([w, h]) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d");
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#ffd9b8");
      sky.addColorStop(0.55, "#ffb7a6");
      sky.addColorStop(1, "#c9b8ff");
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#fff4d6";
      g.beginPath();
      g.arc(w * 0.68, h * 0.42, h * 0.13, 0, Math.PI * 2);
      g.fill();
      const hill = (y, amp, col, ph) => {
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(0, h);
        for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / (w / 3) + ph) * amp + Math.sin(x / 37 + ph) * amp * 0.08);
        g.lineTo(w, h);
        g.fill();
      };
      hill(h * 0.6, h * 0.06, "#a593e8", 0.4);
      hill(h * 0.7, h * 0.05, "#8573d9", 2.1);
      hill(h * 0.82, h * 0.04, "#6a5bdc", 4.0);
      g.strokeStyle = "rgba(80,60,120,.55)";
      g.lineWidth = Math.max(2, w / 260);
      g.lineCap = "round";
      for (const [bx, by, s] of [[0.25, 0.25, 1], [0.32, 0.2, 0.7], [0.38, 0.3, 0.8]]) {
        const x = bx * w, y = by * h, r = s * w * 0.02;
        g.beginPath();
        g.moveTo(x - r, y);
        g.quadraticCurveTo(x - r / 2, y - r * 0.7, x, y);
        g.quadraticCurveTo(x + r / 2, y - r * 0.7, x + r, y);
        g.stroke();
      }
      const blob = await new Promise((r) => c.toBlob((b) => r(b), "image/png"));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], "sunset.png", { type: "image/png" }));
      document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    },
    [w, h],
  );
}

async function typeSlow(page, text, delay = 45) {
  await page.keyboard.type(text, { delay });
}

async function dragMouse(page, from, to, steps = 25) {
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    await page.mouse.move(from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e);
    await sleep(14);
  }
  await page.mouse.up();
}

const circle = (cx, cy, rx, ry, turns = 1.08, wob = 0.04) => {
  const pts = [];
  for (let a = 0; a <= Math.PI * 2 * turns; a += 0.12) {
    const k = 1 + Math.sin(a * 3) * wob;
    pts.push([cx + Math.cos(a - 2) * rx * k, cy + Math.sin(a - 2) * ry * k]);
  }
  return pts;
};
const wave = (x0, x1, y, amp = 4) => {
  const pts = [];
  for (let x = x0; x <= x1; x += 6) pts.push([x, y + Math.sin((x - x0) / 14) * amp]);
  return pts;
};
const heart = (cx, cy, s) => {
  const pts = [];
  for (let t = 0; t <= Math.PI * 2 + 0.1; t += 0.12) {
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([cx + x * s, cy - y * s]);
  }
  return pts;
};

/** A hand-drawn version of a polyline: every point nudged a little, the same way each run. */
const rough = (pts, amt = 5, step = 8) =>
  densify(pts, step).map(([x, y], i) => [x + Math.sin(i * 1.7) * amt * 0.6, y + Math.cos(i * 2.3) * amt * 0.6]);

/** Clip: rough shapes become neat ones, a highlighter underline, and pink guides while moving. */
async function tidyClip(browser, swatches) {
  const { ctx, page, pen, rec } = await boot(browser);
  pen.speed = 8;
  await rec.start();
  await sleep(300);
  await page.click(`[data-color="${swatches[6]}"]`);
  await pen.write(cursive("Chapter 3", 262, 150, 3.1, 0), { base: 0.6 });
  await page.click(`[data-color="${swatches[0]}"]`);
  // a wobbly box, held at the end
  await pen.stroke(rough([[250, 300], [620, 302], [618, 520], [252, 518], [254, 306]], 6), { base: 0.5, step: 6, hold: 1500 });
  await sleep(500);
  // a wobbly circle, held
  await page.click(`[data-color="${swatches[2]}"]`);
  await pen.stroke(circle(940, 452, 150, 104, 1.04, 0.05), { base: 0.5, step: 6, hold: 1500 });
  await sleep(500);
  // an arrow drawn in one go: shaft, then a barb back from the tip, held
  await page.click(`[data-color="${swatches[5]}"]`);
  await pen.stroke(rough([[634, 410], [770, 412], [744, 392], [770, 412], [746, 432]], 3, 6), { base: 0.5, step: 5, hold: 1500 });
  await sleep(500);
  // the highlighter: a quick underline under the title, held straight
  await page.keyboard.press("m");
  await sleep(200);
  await pen.stroke(rough([[262, 214], [560, 218]], 4, 10), { base: 0.6, step: 6, hold: 1500 });
  await sleep(400);
  // pink guides: drag the circle until its middle lines up with the box
  await page.keyboard.press("l");
  await page.mouse.click(1090, 452);
  await sleep(700);
  // drag from inside the selection (the right edge is a resize handle)
  await page.mouse.move(960, 470);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) {
    await page.mouse.move(960 + i * 0.3, 470 - i * 1.45);
    await sleep(30);
  }
  await sleep(1800);
  await page.mouse.up();
  await sleep(300);
  await page.keyboard.press("Escape");
  await sleep(600);
  await rec.stop("tidy", { holdEnd: 2, crop: [160, 84, 1080, 675], speed: 1.8 });
  await ctx.close();
}

/** Clip: Preferences > Keyboard shortcuts. Pen takes E (swap with the eraser), then sticky notes get a second key. */
async function keysClip(browser) {
  const { ctx, page, rec } = await boot(browser);
  await page.keyboard.press("Control+,");
  await sleep(400);
  await page.click('.prefs-nav [data-section="keys"]');
  await page.mouse.move(1300, 860);
  await sleep(400);
  await rec.start();
  await sleep(900);
  await page.locator('.key-row[data-action="pen"] .keycap').first().click();
  await page.mouse.move(1300, 860);
  await sleep(1600);
  await page.keyboard.press("e");
  await sleep(1900);
  await page.click('[data-pref="swap"]');
  await page.mouse.move(1300, 860);
  await sleep(1500);
  await page.locator('.key-row[data-action="note"] .key-add').click();
  await page.mouse.move(1300, 860);
  await sleep(1300);
  await page.keyboard.press("k");
  await sleep(1600);
  // 16:10 like the other clips (the site frames them at 16:10); the dialog sits in the middle
  await rec.stop("keys", { holdEnd: 1.5, crop: [208, 130, 1024, 640] });
  await ctx.close();
}

/** Clip: a Pastel palette made in Preferences > Colors, a color tuned on the wheel, then dashed and see-through ink and the eyedropper. */
async function colorsClip(browser) {
  const { ctx, page, pen, rec } = await boot(browser);
  // Before recording: a title in Berry and a sticky note, so there is something to pick from.
  await color(page, "#d9435a");
  await pen.write(cursive("Chapter 5", 200, 210, 2.4, 0), { base: 0.55 });
  await page.keyboard.press("n");
  await page.mouse.click(980, 200);
  await typeSlow(page, "Night market\n- lanterns\n- rain", 0);
  await page.keyboard.press("Escape");
  await page.mouse.move(1300, 860);
  await sleep(300);
  await rec.start();
  await sleep(800);
  await page.keyboard.press("Control+,");
  await sleep(500);
  await page.click('.prefs-nav [data-section="colors"]');
  await sleep(900);
  await page.click('[data-pref="addPalette"]');
  await sleep(900);
  await page.click('.pal-choice[data-start="pastel"]');
  await sleep(900);
  await page.click('.pal-slot[data-slot="6"]');
  await sleep(600);
  const wb = await page.locator(".cw-wheel").boundingBox();
  const cx = wb.x + wb.width / 2;
  const cy = wb.y + wb.height / 2;
  const r = wb.width * 0.36;
  await page.mouse.move(cx + r * Math.sin(3.6), cy - r * Math.cos(3.6));
  await page.mouse.down();
  for (let a = 3.6; a <= 4.6; a += 0.04) {
    await page.mouse.move(cx + r * Math.sin(a), cy - r * Math.cos(a));
    await sleep(16);
  }
  await page.mouse.up();
  await sleep(900);
  await page.keyboard.press("Escape");
  await sleep(700);
  // Dashed lines in the new colors, then a see-through bold line.
  const pastel = await page.$$eval("#palette-inline .swatches [data-color]", (els) => els.map((e) => e.getAttribute("data-color")));
  await page.keyboard.press("p");
  await sleep(300);
  await page.click(`#palette-inline [data-color="${pastel[1]}"]`);
  await page.keyboard.press("d");
  await sleep(400);
  await pen.stroke(wave(200, 720, 420, 12), { base: 0.6, step: 6 });
  await page.click(`#palette-inline [data-color="${pastel[6]}"]`);
  await page.click('#palette-inline [data-width="2"]');
  await page.keyboard.press("d");
  await page.click("#palette-inline .opacity-btn");
  await sleep(500);
  await page.click('.opacity-step[data-opacity="0.5"]');
  await sleep(400);
  await page.keyboard.press("Escape");
  await pen.stroke(wave(200, 720, 520, 10), { base: 0.7, step: 6 });
  await sleep(400);
  // The eyedropper picks up the title's Berry, and the pen draws with it.
  await page.click("#palette-inline .opacity-btn");
  await page.click('.opacity-step[data-opacity="1"]');
  await page.keyboard.press("Escape");
  await page.click('#palette-inline [data-width="1"]');
  await page.keyboard.press("k");
  await sleep(700);
  const at = await page.evaluate(() => {
    const ed = window.whitey.editor;
    const s = ed.items.find((i) => i.type === "stroke" && i.color === "#d9435a");
    const k = Math.floor(s.points.length / 6) * 3; // a point halfway along the first letter
    return { x: (s.points[k] - ed.view.x) * ed.view.zoom, y: (s.points[k + 1] - ed.view.y) * ed.view.zoom };
  });
  await page.mouse.click(at.x, at.y);
  await sleep(1200);
  await pen.stroke(circle(318, 222, 172, 64), { base: 0.55, step: 6 });
  await page.mouse.move(1150, 640);
  await sleep(1400);
  await rec.stop("colors", { holdEnd: 1.5 });
  await ctx.close();
}

/**
 * Clip: the Background button turns the paper to a grid, rectangle select drags a box
 * around the note, then Customize toolbar: buttons wiggle, two are hidden, the sticky
 * note moves to the front, the toolbar goes to the left, then Hide the toolbar.
 */
async function toolbarClip(browser) {
  const { ctx, page, pen, rec } = await boot(browser);
  await color(page, page.__purple ?? "#7b5bd5");
  await pen.write(cursive("Chapter 7", 470, 400, 2.6, 0), { base: 0.55 });
  await page.keyboard.press("n");
  await page.mouse.click(560, 540);
  await typeSlow(page, "Rooftop scene\n- first snow\n- she finally says it", 0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("p");
  await page.mouse.move(1010, 760);
  await sleep(300);
  await rec.start();
  await sleep(700);
  // v0.1.17: the Background button, first on the toolbar
  await page.click('#toolbar [data-tb-item="background"]');
  await sleep(900);
  await page.click('.bg-menu [data-pattern="grid"]');
  await sleep(900);
  await page.click('.bg-menu [data-paper="white"]');
  await sleep(900);
  await page.keyboard.press("Escape");
  await page.mouse.move(1010, 760);
  await sleep(500);
  // rectangle select: a second click on the lasso, then drag a box
  await page.click('#toolbar [data-tb-item="lasso"]');
  await sleep(400);
  await page.click('#toolbar [data-tb-item="lasso"]');
  await sleep(900);
  await page.click('.popover [data-select="rect"]');
  await sleep(500);
  await dragMouse(page, [420, 330], [900, 730], 30);
  await sleep(1200);
  await page.keyboard.press("Escape");
  await page.keyboard.press("p");
  await page.mouse.move(1010, 760);
  await sleep(600);
  await page.click('button[aria-label="Menu"]');
  await sleep(700);
  await page.click('.menu-item:has-text("Customize toolbar")');
  await page.mouse.move(1010, 760);
  await sleep(1500);
  // The buttons wiggle (never "stable" to Playwright), so tap them where they are.
  const tapAt = async (sel) => {
    const r = await page.locator(sel).boundingBox();
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  };
  for (const id of ["pin", "spots"]) {
    await tapAt(`#toolbar [data-tb-item="${id}"]`);
    await sleep(700);
  }
  // drag the sticky note button to the front
  const from = await page.locator('#toolbar [data-tb-item="note"]').boundingBox();
  const to = await page.locator('#toolbar [data-tb-item="pen"]').boundingBox();
  const fx = from.x + from.width / 2;
  const fy = from.y + from.height / 2;
  await page.mouse.move(fx, fy);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) {
    await page.mouse.move(fx + (to.x + 4 - fx) * (i / 30), fy + Math.sin((i / 30) * Math.PI) * 14);
    await sleep(24);
  }
  await page.mouse.up();
  await page.mouse.move(1010, 760);
  await sleep(1000);
  await page.click('#tb-customize [data-pos="left"]');
  await page.mouse.move(1010, 760);
  await sleep(1400);
  await page.click('#tb-customize [data-tbc="done"]');
  await page.mouse.move(1010, 760);
  await sleep(1300);
  await page.keyboard.press("Control+\\");
  await sleep(1800);
  await page.keyboard.press("Control+\\");
  await sleep(1400);
  await rec.stop("toolbar", { holdEnd: 1.5 });
  await ctx.close();
}

/** Boards in tabs: a template in a new tab, renaming it, another template, and back to her board. */
async function tabsClip(browser) {
  const { ctx, page, pen, rec } = await boot(browser);
  await color(page, page.__purple ?? "#7b5bd5");
  await pen.write(cursive("Chapter 7", 470, 360, 2.6, 0), { base: 0.55 });
  await page.keyboard.press("n");
  await page.mouse.click(560, 520);
  await typeSlow(page, "Rooftop scene\n- first snow\n- she finally says it", 0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("p");
  await page.mouse.move(1300, 820);
  await sleep(300);
  await rec.start();
  await sleep(800);
  await page.hover(".tab-new");
  await sleep(700);
  await page.click(".tab-new");
  await sleep(900);
  for (const id of ["story", "webtoon"]) {
    await page.hover(`[data-template="${id}"]`);
    await sleep(500);
  }
  await page.click('[data-template="webtoon"]');
  await page.mouse.move(1300, 820);
  await sleep(1300);
  await color(page, page.__ink ?? "#26262e");
  await pen.write(cursive("Hi!", 600, 330, 2.2, 0), { base: 0.55 });
  await sleep(500);
  await page.locator('.tab[aria-selected="true"] .tab-name').dblclick();
  await sleep(300);
  await page.keyboard.press("Control+a");
  await typeSlow(page, "Episode 12", 70);
  await sleep(300);
  await page.keyboard.press("Enter");
  await page.mouse.move(1300, 820);
  await sleep(900);
  await page.click(".tab-new");
  await sleep(700);
  await page.click('[data-template="character"]');
  await page.mouse.move(1300, 820);
  await sleep(1500);
  await page.locator(".tab").first().click();
  await page.mouse.move(1300, 820);
  await sleep(1600);
  await rec.stop("tabs", { holdEnd: 1.5 });
  await ctx.close();
}

/** Fonts: a chapter title goes from Classic to Lora, a line of dialogue to Caveat, then Preferences > Fonts. */
async function fontsClip(browser) {
  const { ctx, page, pen, rec } = await boot(browser);
  const addText = async (x, y, words) => {
    await page.keyboard.press("t");
    await page.mouse.click(x, y);
    await typeSlow(page, words, 0);
    await page.keyboard.press("Escape");
  };
  await color(page, page.__ink ?? "#26262e");
  await addText(430, 300, "Chapter 8: The Lantern Festival");
  await page.evaluate(() => {
    const ed = window.whitey.editor;
    const t = ed.items.find((i) => i.type === "text");
    ed.commit(ed.items.map((i) => (i === t ? { ...i, fontSize: 44, w: i.w * (44 / i.fontSize), h: i.h * (44 / i.fontSize) } : i)), "Bigger");
  });
  await color(page, page.__purple ?? "#7b5bd5");
  await addText(470, 440, "Hana: \"Wait for me!\"");
  await page.keyboard.press("n");
  await page.mouse.click(1090, 560);
  await typeSlow(page, "lanterns = wishes\nshe never says hers", 0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("p");
  await color(page, page.__orange ?? "#ee8427");
  await pen.write(cursive("glow", 470, 600, 2.2, 0), { base: 0.55 });
  await page.keyboard.press("l");
  await page.evaluate(() => window.whitey.editor.select([]));
  await page.mouse.move(1300, 840);
  await page.evaluate(() => window.whitey.fonts.preloadAll());
  await sleep(500);
  const textBox = async (n) => {
    const box = await page.evaluate((k) => {
      const ed = window.whitey.editor;
      const t = ed.items.filter((i) => i.type === "text")[k];
      const v = ed.view;
      return { x: (t.x + t.w / 2 - v.x) * v.zoom, y: (t.y + t.h / 2 - v.y) * v.zoom };
    }, n);
    return box;
  };
  await rec.start();
  await sleep(700);
  let at = await textBox(0);
  await page.mouse.click(at.x, at.y);
  await sleep(700);
  await page.hover("#contextbar .font-pick");
  await sleep(400);
  await page.click("#contextbar .font-pick");
  await sleep(700);
  for (const id of ["lora", "inter", "jetbrains-mono", "caveat", "lora"]) {
    await page.hover(`.font-menu .font-item[data-font="${id}"]`);
    await sleep(380);
  }
  await page.click('.font-menu .font-item[data-font="lora"]');
  await page.mouse.move(1300, 840);
  await sleep(1200);
  at = await textBox(1);
  await page.mouse.click(at.x, at.y);
  await sleep(600);
  await page.click("#contextbar .font-pick");
  await sleep(600);
  await page.hover('.font-menu .font-item[data-font="caveat"]');
  await sleep(400);
  await page.click('.font-menu .font-item[data-font="caveat"]');
  await page.mouse.move(1300, 840);
  await sleep(700);
  await page.click("#contextbar .size-stepper [aria-label='Bigger text']").catch(() => {});
  await sleep(250);
  await page.click("#contextbar .size-stepper [aria-label='Bigger text']").catch(() => {});
  await sleep(900);
  await page.mouse.click(1300, 820);
  await sleep(800);
  await page.keyboard.press("Control+,");
  await sleep(600);
  await page.click('.prefs-nav [data-section="fonts"]');
  await sleep(1200);
  await page.locator(".prefs-pane").evaluate((el) => el.scrollTo({ top: 260, behavior: "smooth" }));
  await sleep(1100);
  await page.hover('.font-row[data-font="lora"] [data-pref="defaultFont"]').catch(() => {});
  await sleep(500);
  await page.click('.font-row[data-font="lora"] [data-pref="defaultFont"]').catch(() => {});
  await sleep(900);
  await page.locator(".prefs-pane").evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }));
  await sleep(1300);
  await page.click(".prefs-close");
  await page.mouse.move(1300, 840);
  await sleep(1400);
  await rec.stop("fonts", { holdEnd: 1.5 });
  await ctx.close();
}

/** Lines with a shaky hand: every sample nudged by a tremor of about `amp` pixels. */
function shaky(lines, amp, seed = 3) {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32 - 0.5) * 2;
  let i = 0;
  return lines.map((l) =>
    densify(l, 4).map(([x, y]) => {
      i++;
      return [x + amp * (0.35 * Math.sin(i * 0.9) + 0.65 * rnd()), y + amp * (0.35 * Math.cos(i * 0.7) + 0.65 * rnd())];
    }),
  );
}

/** Feature 11: Steady lines. The same shaky word at Off and at 8, the slider in My pens, then the try pad in Preferences. */
async function steadyClip(browser) {
  const { ctx, page, cdp, rec } = await boot(browser);
  const pen = new Pen(cdp, 5);
  const label = async (x, y, words) => {
    await page.keyboard.press("t");
    await page.mouse.click(x, y);
    await typeSlow(page, words, 0);
    await page.keyboard.press("Escape");
  };
  await label(170, 300, "Off");
  await label(170, 520, "Steady 8");
  await page.keyboard.press("p");
  await color(page, page.__purple ?? "#7b5bd5");
  await page.evaluate(() => window.whitey.editor.select([]));
  await page.mouse.move(1300, 840);
  await sleep(400);
  const word = (y) => shaky(cursive("Chapter 9", 380, y, 2.6, 0), 4);

  await rec.start();
  await sleep(600);
  await pen.write(word(250), { base: 0.55, step: 3 });
  await sleep(700);
  // Second tap on the pen: My pens, with Steady lines at the top.
  await page.locator('[data-tour="pen"]').click();
  await sleep(700);
  const slider = page.locator('.pens-menu input[data-steady="pen"]');
  const box = await slider.boundingBox();
  const at = (v) => box.x + 10 + ((box.width - 20) * v) / 10;
  await page.mouse.move(at(0), box.y + box.height / 2);
  await page.mouse.down();
  for (let v = 0; v <= 8; v += 0.25) {
    await page.mouse.move(at(v), box.y + box.height / 2);
    await sleep(40);
  }
  await page.mouse.up();
  await sleep(800);
  await page.keyboard.press("Escape");
  await page.mouse.move(1300, 840);
  await sleep(400);
  await pen.write(word(470), { base: 0.55, step: 3 });
  await sleep(1200);
  // Preferences > General: both sliders and the try pad.
  await page.keyboard.press("Control+,");
  await sleep(900);
  const pad = await page.locator("canvas[data-steady-pad]").boundingBox();
  const swirl = [...Array(30)].map((_, k) => [pad.x + 60 + k * 18, pad.y + 70 + 22 * Math.sin(k / 3)]);
  await pen.write(shaky([swirl], 4), { base: 0.5, step: 3 });
  await sleep(1400);
  await page.click(".prefs-close");
  await page.mouse.move(1300, 840);
  await sleep(1200);
  await rec.stop("steady", { holdEnd: 1.5, speed: 2 });
  await ctx.close();
}

/** Still: the Spots list open on the finished board, cropped around the top right. */
async function spotsShot(page) {
  await page.evaluate(() => {
    // spots centered on real things on the board, so the list's little pictures show them
    const ed = window.whitey.editor;
    const center = (it) => ({ x: it.x + it.w / 2, y: it.y + it.h / 2 });
    const note = ed.items.find((i) => i.type === "note" && i.text.startsWith("Café"));
    const pic = ed.items.find((i) => i.type === "image");
    const text = ed.items.find((i) => i.type === "text");
    const spots = [];
    if (note) spots.push({ id: "s1", name: "Café moodboard", ...center(note), zoom: 2.2 });
    if (pic) spots.push({ id: "s2", name: "Sunset picture", ...center(pic), zoom: 1.6 });
    if (text) spots.push({ id: "s3", name: "Sunset walk, 6 pm?", ...center(text), zoom: 2.4 });
    ed.setSpots(spots);
  });
  await page.locator('[data-tour="spots"]').click();
  await sleep(500);
  await page.screenshot({ path: path.join(OUT, "spots.png") });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(OUT, "spots.png"), "-vf", "crop=1600:1000:1280:0,scale=800:-2:flags=lanczos", "-q:v", "3", path.join(OUT, "spots.jpg")]);
  fs.rmSync(path.join(OUT, "spots.png"));
  await page.keyboard.press("Escape");
  await sleep(200);
}

/** The main board: a weekend moodboard, built step by step. */
async function buildBoard(page, pen, rec) {
  const P = "#7b5ce6"; // purple swatch? picked at runtime below
  // 1. a big handwritten title with pressure
  await tool(page, "pen");
  await color(page, page.__purple);
  await pen.write(cursive("Weekend ideas", 120, 140, 2.6, 0), { base: 0.55 });
  await color(page, page.__orange);
  await pen.stroke(wave(130, 560, 232, 5), { base: 0.5, step: 6 });

  // 2. sticky notes
  await page.keyboard.press("n");
  await page.mouse.click(140, 300);
  await typeSlow(page, "Café moodboard\n- warm lights\n- lots of plants");
  await page.keyboard.press("Escape");
  await page.keyboard.press("n");
  await page.mouse.click(400, 330);
  await typeSlow(page, "Ask Mia about\nthe pottery class");
  await page.keyboard.press("Escape");
  await page.keyboard.press("l");
  await page.mouse.click(560, 440);
  await sleep(250);
  await page.locator('#contextbar button:has-text("Color")').click().catch(() => {});
  await sleep(200);
  await page.locator('.popover [data-tip="Mint paper"]').click().catch(() => {});
  await sleep(250);
  await page.keyboard.press("Escape");

  // 3. paste a picture and put it on the right
  await pasteIllustration(page, 640, 440);
  await sleep(500);
  await dragMouse(page, [W / 2, H / 2], [W / 2 + 330, H / 2 - 40], 30);
  await page.keyboard.press("Escape");

  // 4. text box beside it
  await page.keyboard.press("t");
  await page.mouse.click(860, 640);
  await typeSlow(page, "Sunset walk, 6 pm?", 40);
  await page.mouse.click(700, 840);
  await page.keyboard.press("Escape");

  // 5. an arrow and doodles to tie it together
  await tool(page, "pen");
  await color(page, page.__ink);
  await pen.stroke(
    [
      [615, 430],
      [690, 452],
      [780, 448],
      [862, 418],
    ],
    { base: 0.5, step: 4 },
  );
  await pen.stroke([[838, 404], [864, 417], [846, 440]], { base: 0.5, step: 3 });
  await color(page, page.__red);
  await pen.stroke(heart(1110, 175, 2.1), { base: 0.55, step: 3 });
  await color(page, page.__orange);
  await pen.stroke(circle(972, 640, 150, 34), { base: 0.45, step: 5 });
  await page.keyboard.press("Escape");
}

/** A board on the Android phone layout, saved as a crisp still (screencast frames are CSS-sized). */
async function phoneShot(browser) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 851 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
  });
  await page.goto(URL);
  await page.locator(".save-state").waitFor();
  const cdp = await ctx.newCDPSession(page);
  const pen = new Pen(cdp, 0);
  const pick = async (hex) => {
    await page.locator(".dock #palette-compact button").click(); // the color dot in the dock
    await page.locator(`[data-color="${hex}"]:visible`).first().click();
    await page.keyboard.press("Escape");
  };
  await pick("#7b5bd5");
  await pen.write(cursive("Chapter 3", 34, 120, 2.3, 0), { base: 0.6 });
  await pick("#ee8427");
  await pen.stroke(wave(40, 300, 186, 4), { base: 0.5, step: 6 });
  // Sticky notes are under More in the phone dock.
  await page.locator(".more-btn").click();
  await page.locator('.sheet-tile:has-text("Sticky note")').click();
  await page.mouse.click(40, 240);
  await page.keyboard.type("Night market scene\n- lanterns in the rain\n- the fox mask!");
  await page.keyboard.press("Escape");
  await page.locator("[data-tour='pen']").click();
  await pick("#d9435a");
  await pen.stroke(heart(330, 300, 1.3), { base: 0.55, step: 3 });
  await pick("#26262e");
  // a paper lantern: body, two ribs, caps, the string and a tassel
  await pen.stroke(circle(110, 572, 52, 38, 1.02, 0.02), { base: 0.5, step: 4 });
  const rib = (k) => Array.from({ length: 13 }, (_, i) => { const t = -Math.PI / 2 + (i / 12) * Math.PI; return [110 + k * 52 * Math.cos(t), 572 + 38 * Math.sin(t)]; });
  await pen.stroke(rib(0.42), { base: 0.35, step: 3 });
  await pen.stroke(rib(-0.42), { base: 0.35, step: 3 });
  for (const [x0, y0, x1, y1] of [[90, 532, 130, 532], [90, 612, 130, 612], [110, 532, 110, 492], [110, 612, 104, 644], [110, 612, 110, 648], [110, 612, 116, 644]]) await pen.stroke([[x0, y0], [x1, y1]], { base: 0.5, step: 3 });
  await pick("#2e7bd6");
  await pen.write(cursive("lantern", 190, 540, 1.5, 0), { base: 0.5 });
  await page.keyboard.press("Escape");
  await page.locator(".save-state", { hasText: "Saved" }).waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "phone.png") });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(OUT, "phone.png"), "-vf", "scale=720:-2:flags=lanczos", "-q:v", "3", path.join(OUT, "phone.jpg")]);
  fs.rmSync(path.join(OUT, "phone.png"));
  if (process.env.PHONE_ADD) {
    // For the README: the same board with the + Add sheet open (framed in a phone like .github/assets/android.png).
    await page.locator(".add-btn").click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: process.env.PHONE_ADD });
    await page.keyboard.press("Escape");
  }
  if (process.env.PHONE_FONTS) {
    // For the README: a text box added from + Add, in Caveat, with the Font list open over the dock.
    await page.locator(".add-btn").click();
    await page.locator('.sheet-tile:has-text("Text")').click();
    await page.keyboard.type("Rain on the lanterns");
    await page.keyboard.press("Escape");
    // The tile puts text in the middle of the screen: move it under the lantern.
    await page.evaluate(() => {
      const ed = window.whitey.editor;
      const v = ed.view;
      const t = ed.items.find((i) => i.type === "text");
      ed.commit(ed.items.map((i) => (i === t ? { ...i, x: v.x + 30 / v.zoom, y: v.y + 668 / v.zoom } : i)), "Move");
      ed.setTool("lasso");
      ed.select([t.id]);
    });
    await page.waitForTimeout(300);
    await page.locator("#contextbar .font-pick").click();
    await page.locator('.font-menu .font-item[data-font="caveat"]').click();
    await page.waitForTimeout(400);
    await page.locator("#contextbar .size-stepper [aria-label='Bigger text']").click();
    await page.locator("#contextbar .size-stepper [aria-label='Bigger text']").click();
    await page.locator("#contextbar .font-pick").click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: process.env.PHONE_FONTS });
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      const ed = window.whitey.editor;
      ed.commit(ed.items.filter((i) => i.type !== "text"), "Tidy up");
      ed.select([]);
    });
  }
  if (process.env.PHONE_STEADY) {
    // For the README: the pen's options strip with the Steady lines slider at 6.
    await page.evaluate(() => {
      const ed = window.whitey.editor;
      ed.select([]);
      ed.setTool("pen");
      ed.setSteady("pen", 6);
    });
    await page.waitForTimeout(200);
    await page.locator('#toolbar [data-tb-item="pen"]').click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: process.env.PHONE_STEADY });
    await page.keyboard.press("Escape");
  }
  if (process.env.PHONE_BOARDS) {
    // For the README: a few more boards from templates, then the Boards sheet with their pictures.
    const btn = page.locator(".boards-btn");
    for (const t of ["story", "webtoon", "mood"]) {
      await btn.click();
      await page.locator(".boards-sheet .board-new").click();
      await page.locator(`[data-template="${t}"]`).click();
      await page.waitForTimeout(400);
    }
    await page.locator(".boards-btn").click();
    await page.locator('.boards-sheet .board-card[data-tab="main"]').click();
    await page.waitForTimeout(300);
    await page.evaluate(() => { document.querySelector("#toast").innerHTML = ""; }); // the "New board" notes
    await btn.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: process.env.PHONE_BOARDS });
  }
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  let { ctx, page, pen, rec } = await boot(browser);
  const swatches = await page.$$eval("[data-color]", (els) => els.map((e) => e.getAttribute("data-color")));
  console.log("swatches", swatches);
  [page.__ink, page.__red, page.__orange, , , page.__blue, page.__purple] = swatches;
  if (process.env.ONLY === "fonts") {
    await ctx.close();
    await fontsClip(browser);
    return browser.close();
  }
  if (process.env.ONLY === "steady") {
    await ctx.close();
    await steadyClip(browser);
    return browser.close();
  }
  if (process.env.ONLY === "tabs") {
    await ctx.close();
    await tabsClip(browser);
    return browser.close();
  }
  if (process.env.ONLY === "toolbar") {
    await ctx.close();
    await toolbarClip(browser);
    return browser.close();
  }
  if (process.env.ONLY === "phone") {
    await ctx.close();
    await phoneShot(browser);
    return browser.close();
  }
  if (process.env.ONLY === "colors") {
    await ctx.close();
    await colorsClip(browser);
    return browser.close();
  }
  if (process.env.ONLY === "keys") {
    await ctx.close();
    await keysClip(browser);
    return browser.close();
  }
  if (process.env.ONLY === "tidy") {
    // re-record just the neat-shapes clip: ONLY=tidy node website/capture/capture.cjs
    await ctx.close();
    await tidyClip(browser, swatches);
    return browser.close();
  }

  // Clip 1: the whole board coming together (hero)
  await rec.start();
  await sleep(400);
  await buildBoard(page, pen, rec);
  await sleep(800);
  await rec.stop("hero", { holdEnd: 5, crop: [100, 0, 1152, 720], speed: 2 });
  await page.screenshot({ path: path.join(OUT, "board.png") });
  // the board inside the small pinned window of the "Pin on top" illustration
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(OUT, "board.png"), "-vf", "crop=2280:1520:200:0,scale=900:-2:flags=lanczos", "-q:v", "3", path.join(OUT, "board-crop.jpg")]);

  await spotsShot(page);

  // Layers panel open with the picture selected, for the next clip
  await tool(page, "layers");
  await sleep(300);
  await page.locator("#layers .layer-row").filter({ hasText: "Image" }).first().click().catch(() => {});
  await sleep(300);

  // Clip 2: restack with the Layers panel and group a selection
  await rec.start();
  await sleep(300);
  const rows = page.locator("#layers .layer-row");
  const n = await rows.count();
  for (let i = 0; i < Math.min(n, 4); i++) {
    await rows.nth(i).hover();
    await sleep(220);
  }
  await rows.filter({ hasText: "Text" }).first().click().catch(() => {});
  await sleep(500);
  await rows.filter({ hasText: "Image" }).first().click({ modifiers: ["Control"] }).catch(() => {});
  await sleep(500);
  await page.locator("#layers .layers-foot").getByRole("button", { name: "Group", exact: true }).click().catch(() => {});
  await sleep(900);
  await page.keyboard.press("Escape");
  await sleep(400);
  await rec.stop("layers", { holdEnd: 1.5, crop: [360, 40, 1080, 675] });
  await tool(page, "layers");
  await page.keyboard.press("Escape");

  // Clip 3: infinite canvas: zoom in on handwriting, then out to fit
  await rec.start();
  await sleep(300);
  await page.mouse.move(300, 160);
  for (let i = 0; i < 14; i++) {
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -60);
    await page.keyboard.up("Control");
    await sleep(40);
  }
  await sleep(700);
  for (let i = 0; i < 26; i++) {
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, 60);
    await page.keyboard.up("Control");
    await sleep(40);
  }
  await sleep(500);
  await page.keyboard.press("Shift+!");
  await sleep(900);
  await rec.stop("zoom", { holdEnd: 1 });

  await ctx.close();

  // Clip 4: pen pressure close-up on a fresh board
  ({ ctx, page, pen, rec } = await boot(browser));
  pen.speed = 9;
  await rec.start();
  await sleep(300);
  await page.keyboard.press("]");
  await page.click(`[data-color="${swatches[6]}"]`);
  await pen.write(cursive("hello, ideas", 220, 290, 4.2, 0), { base: 0.65 });
  await page.click(`[data-color="${swatches[2]}"]`);
  await pen.stroke(wave(240, 1180, 470, 7), { base: 0.6, step: 6 });
  await sleep(600);
  await rec.stop("pen", { holdEnd: 1.5, crop: [160, 120, 1080, 675] });
  await ctx.close();

  // Clip 5: neat shapes, highlighter and guides
  await tidyClip(browser, swatches);
  await keysClip(browser);
  await colorsClip(browser);
  await toolbarClip(browser);
  await tabsClip(browser);
  await fontsClip(browser);
  await steadyClip(browser);

  // Still: the Android phone layout (the browser stand-in reports itself as the Android app)
  await phoneShot(browser);

  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
