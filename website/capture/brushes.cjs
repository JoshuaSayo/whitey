// After npm run build, run node website/capture/brushes.cjs with FFmpeg on PATH.
// 23 of Whitey's brushes paint a four-frame storyboard in the real app, on a disposable board.
// STILL=1 writes only the finished picture.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { COLORS, FRAME, SIZES, SCENES } = require("./brushes-scene.cjs");
const width = 1280, height = 800, fps = 30;
// Where each frame starts on the board, and where it sits on screen: beside the picker, so both can be seen.
const place = (n) => [(n % 2) * (FRAME.w + FRAME.gap), Math.floor(n / 2) * (FRAME.h + FRAME.gap)];
const SEAT = [374, 124];
const media = path.resolve(__dirname, "../media");

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL, executablePath: process.env.CHROME_PATH });
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test" || !/^\/(?:assets\/[\w.\-]+)?$/.test(url.pathname)) return route.abort();
      return route.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });
    await page.addInitScript(([colors, brushSizes]) => localStorage.setItem("whitey.settings", JSON.stringify({
      tourDone: true, straighten: false, color: colors[0], brushSizes,
      palettes: [{ id: "sunset", name: "Sunset", colors }], palette: "sunset",
    })), [COLORS, SIZES]);
    await page.goto("http://whitey.test/");
    await page.waitForFunction(() => window.whitey?.editor);
    // Close the drawing practice invitation on an empty board, as anyone can.
    const invite = page.getByRole("button", { name: "Draw with Whitey" });
    await invite.waitFor();
    await invite.locator("xpath=following-sibling::button").click();
    await invite.waitFor({ state: "hidden" });
    const frames = SCENES.map((_, n) => {
      const [x, y] = place(n);
      return { id: "frame" + n, type: "shape", kind: "rect", x1: x, y1: y, x2: x + FRAME.w, y2: y + FRAME.h, color: COLORS[0], width: 4, fill: false, panel: { radius: 0 } };
    });
    const view = (n) => ({ x: place(n)[0] - SEAT[0], y: place(n)[1] - SEAT[1], zoom: 1 });
    // The empty storyboard: four frames that keep the paint inside.
    await page.evaluate(async ([frames, view]) => {
      const ed = window.whitey.editor;
      ed.setLook({ pattern: "none" });
      ed.commit(frames, "Storyboard");
      ed.setView(view);
      await document.fonts.ready;
      // Screenshots leave the pointer out, so show where it is.
      const tip = document.createElement("div");
      tip.id = "capture-pointer";
      tip.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:24px;height:26px";
      tip.innerHTML = '<svg width="24" height="26" viewBox="0 0 24 26"><path d="M2 2 L2 20 L7 15.5 L10.6 23.4 L14 21.9 L10.5 14.2 L17.2 14 Z" fill="#26262e" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg>';
      document.body.append(tip);
    }, [frames, view(0)]);
    const cdp = await page.context().newCDPSession(page);

    // ----- camera and frames: the camera only crops, the picture is always Whitey's -----
    const FULL = [0, 0, width], PICKER = [0, 30, 860], WHOLE = [160, 118, 960];
    const ease = (t) => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, t)))) / 2;
    let cam = FULL, from = FULL, to = FULL, at = 1, span = 1;
    const look = (shot, n) => { [from, to, at, span] = [cam, shot, 0, n]; };
    const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "whitey-brushes-"));
    let count = 0;
    const frame = async (n = 1) => {
      for (let i = 0; i < n; i++) {
        const still = at >= span;
        if (!still) cam = from.map((v, k) => v + (to[k] - v) * ease((at + 1) / span));
        at++;
        const file = path.join(dir, String(count).padStart(5, "0") + ".jpg");
        if (i && still) fs.copyFileSync(path.join(dir, String(count - 1).padStart(5, "0") + ".jpg"), file);
        else {
          const [x, y, w] = cam;
          const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 95, clip: { x, y, width: w, height: w * height / width, scale: width / w } });
          fs.writeFileSync(file, Buffer.from(data, "base64"));
        }
        count++;
      }
    };

    // ----- the hand -----
    let hand = [640, 420];
    const point = (x, y) => {
      hand = [x, y];
      return page.evaluate(([x, y]) => { document.getElementById("capture-pointer").style.transform = `translate(${x - 2}px,${y - 2}px)`; }, hand);
    };
    const glide = async (x, y, n) => {
      const [ax, ay] = hand;
      for (let i = 1; i <= n; i++) {
        const t = ease(i / n);
        await point(ax + (x - ax) * t, ay + (y - ay) * t);
        await page.mouse.move(...hand);
        await frame();
      }
    };
    const press = async (target, travel, rest, down = 0.6) => {
      const box = await target.boundingBox();
      await glide(box.x + box.width / 2, box.y + box.height * down, travel);
      await target.click();
      await page.waitForTimeout(140); // Let Whitey's own menu animation finish.
      await frame(rest);
    };
    const pen = (type, [x, y], force) => cdp.send("Input.dispatchMouseEvent", {
      type, x, y, force, pointerType: "pen", button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: type === "mouseMoved" ? 0 : 1,
    });
    const paint = async ({ points, press: force, frames }) => {
      if (Math.hypot(points[0][0] - hand[0], points[0][1] - hand[1]) > 20) await glide(...points[0], frames < 8 ? 1 : 3);
      await pen("mousePressed", points[0], force(0));
      let i = 1;
      for (let f = 1; f <= frames; f++) {
        // Ease in and out of the stroke, like a hand.
        const last = Math.round((points.length - 1) * (0.6 * (f / frames) + 0.4 * ease(f / frames)));
        for (; i <= last; i++) await pen("mouseMoved", points[i], force(i / (points.length - 1)));
        await point(...points[last]);
        if (f < frames) await frame();
      }
      await pen("mouseReleased", points[points.length - 1], 0);
      await frame();
    };
    const picker = async (quick) => {
      if (!(await page.locator(".brush-menu").isVisible())) {
        await press(page.locator('[data-tour="pen"]'), quick ? 3 : 10, quick ? 1 : 6);
        await press(page.locator('[data-menu="brush"]'), quick ? 2 : 6, quick ? 1 : 6);
      }
    };

    const STILL = !!process.env.STILL;
    const seated = ([x, y]) => [x + SEAT[0], y + SEAT[1]];
    const setView = (v) => page.evaluate((v) => window.whitey.editor.setView(v), v);
    let seen = view(0);
    const travel = async (next, n) => {
      const start = seen;
      for (let i = 1; i <= n; i++) {
        const t = ease(i / n), zoom = start.zoom * (next.zoom / start.zoom) ** t;
        // Move so that the board glides evenly while it zooms.
        const k = next.zoom === start.zoom ? t : (1 / zoom - 1 / start.zoom) / (1 / next.zoom - 1 / start.zoom);
        await setView({ x: start.x + (next.x - start.x) * k, y: start.y + (next.y - start.y) * k, zoom });
        await frame();
      }
      seen = next;
    };
    // The whole storyboard, under the toolbar.
    const across = FRAME.w * 2 + FRAME.gap, down = FRAME.h * 2 + FRAME.gap, zoom = 590 / down;
    const overview = { zoom, x: across / 2 - width / 2 / zoom, y: down / 2 - 418 / zoom };
    if (!STILL) {
      await point(...hand);
      await frame(10);
      let color = COLORS[0];
      const pick = async (next) => {
        if (next !== color) await press(page.locator(`.swatches [data-color="${next}"]`), 3, 1);
        color = next;
      };
      for (const [n, scene] of SCENES.entries()) {
        if (n) await travel(view(n), 18);
        for (const step of scene) {
          const close = step === SCENES[0][0]; // Move in the first time, so the picker can be read.
          // The picker shows its samples in the pen's color, and white ones would not show.
          if (step.strokes[0].color !== "#fffdf8") await pick(step.strokes[0].color);
          if (close) look(PICKER, 14);
          await picker(!close);
          const tab = page.getByRole("tab", { name: step.tab, exact: true });
          if ((await tab.getAttribute("aria-selected")) !== "true") await press(tab, 3, 2);
          await press(page.locator(`[data-brush="${step.brush}"]`), close ? 6 : 3, close ? 12 : 6, 0.32);
          if (close) look(FULL, 14);
          await page.keyboard.press("Escape");
          for (const s of step.strokes) {
            await pick(s.color);
            await paint({ ...s, frames: Math.max(1, Math.round(s.frames * 0.85)), points: s.points.map(seated) });
          }
        }
      }
      await point(-60, -60);
      await page.mouse.move(700, 790);
      await frame(10);
      await travel(overview, 34);
      await frame(14);
      look(WHOLE, 26);
      await frame(26 + 66);
      const made = await page.evaluate(() => window.whitey.editor.items.filter((i) => i.type === "stroke").map((i) => [i.panelId, i.brush, i.color, i.pressure]));
      assert.deepEqual(made, SCENES.flatMap((scene, n) => scene.flatMap((s) => s.strokes.map((k) => ["frame" + n, s.brush, k.color, true]))), "Every stroke is in its frame, with its own brush and color");
      assert.equal(new Set(made.map((m) => m[1])).size, 23, "All the scene's brushes were used");
    } else {
      const widths = Object.fromEntries([...fs.readFileSync(path.resolve("src/model/brushes.ts"), "utf8").matchAll(/id: "([\w-]+)", name: "[^"]+", group: "\w+", size: ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]));
      await page.evaluate((strokes) => window.whitey.editor.commit([...window.whitey.editor.items, ...strokes], "Paint"), SCENES.flatMap((scene, n) => scene.flatMap((s, m) => s.strokes.map((k, i) => ({
        id: `s${n}-${m}-${i}`, panelId: "frame" + n, type: "stroke", color: k.color, pressure: true, brush: s.brush,
        width: 4 * widths[s.brush] * SIZES[s.brush],
        points: k.points.flatMap(([x, y], j) => [x + place(n)[0], y + place(n)[1], k.press(j / (k.points.length - 1))]),
      })))));
    }

    // The still for the page and the README: the whole storyboard beside the picker.
    await page.evaluate(() => document.getElementById("capture-pointer").remove());
    await setView({ zoom: 0.505, x: -354 / 0.505, y: -118 / 0.505 });
    await page.locator(`.swatches [data-color="#6277bd"]`).click();
    await page.locator('[data-tour="pen"]').click();
    await page.locator('[data-menu="brush"]').click();
    await page.getByRole("tab", { name: "Paint" }).click();
    await page.locator('[data-brush="watercolor"]').click();
    await page.mouse.move(700, 790);
    await page.waitForTimeout(1500);
    const encode = (args, input) => execFileSync(process.env.FFMPEG || "ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...args], { input });
    encode(["-f", "image2pipe", "-c:v", "png", "-i", "pipe:0", "-vf", "scale=1600:-1:flags=lanczos", "-q:v", "3", path.join(media, "brushes.jpg")], await page.screenshot({ type: "png" }));
    if (STILL) return;

    const input = ["-framerate", String(fps), "-i", path.join(dir, "%05d.jpg"), "-vf", `scale=${width}:${height}:flags=lanczos:in_range=full:out_range=tv,format=yuv420p`, "-color_range", "tv", "-an"];
    encode([...input, "-c:v", "libx264", "-crf", "25", "-preset", "slow", "-movflags", "+faststart", path.join(media, "brushes.mp4")]);
    encode([...input, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "38", "-g", "90", "-threads", "4", "-row-mt", "1", "-cpu-used", "3", path.join(media, "brushes.webm")]);
    if (process.env.KEEP_FRAMES) console.log(dir);
    else fs.rmSync(dir, { recursive: true });
    console.log((count / fps).toFixed(1), "seconds at", fps, "fps. Verified every stroke, brush and color.");
  } finally {
    await browser.close();
  }
})().catch((err) => { console.error(err); process.exitCode = 1; });
