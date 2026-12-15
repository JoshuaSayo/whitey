// Record the real drawing tool and confirmation buttons from the built app.
// All artwork below is editable ink on a disposable board.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const width = 1040,
  height = 686;
const media = path.resolve(__dirname, "../media");

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test" || !/^\/(?:assets\/[\w.\-]+)?$/.test(url.pathname)) return route.abort();
      return route.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });

    await page.addInitScript(() =>
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, penControls: { gestures: "all" } })),
    );
    await page.goto("http://whitey.test/");
    await page.waitForFunction(() => window.whitey?.editor);
    const count = await page.evaluate(() => {
      const ed = window.whitey.editor;
      ed.setView({ x: 0, y: 0, zoom: 1 });
      ed.setTool("pen");
      ed.steady = 0;
      ed.setColor("#7153be");
      const items = [],
        ink = "#3a3349",
        peach = "#ff9076",
        gold = "#efaa31",
        sky = "#549ca7";
      const path = (d, color = ink, width = 6) => {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "path");
        svg.setAttribute("d", d);
        const n = svg.getTotalLength(),
          pts = [];
        for (let s = 0; s <= n; s += 2) {
          const p = svg.getPointAtLength(s);
          pts.push(p.x + 0.56 * Math.sin(s * 0.14), p.y + 0.6 * Math.sin(s * 0.19), 0.75 + 0.15 * Math.sin(s * 0.06));
        }
        items.push({ type: "stroke", id: "mark" + items.length, color, width, pressure: true, points: pts });
      };
      // A quick study of Whitey. Leave space on the left to move the sketch.
      path(
        "M325 385 Q320 337 335 315 Q332 279 343 245 L395 282 Q425 272 461 282 L506 246 Q520 286 514 316 Q555 403 460 410 Q338 426 325 385Z",
        ink,
        8,
      );
      path("M347 294 L349 266 L374 289", peach, 8);
      path("M474 290 L499 267 L504 303 L480 292 L494 280 L495 290", ink, 11);
      path("M378 334 L377 343", ink, 13);
      path("M463 333 L462 342", ink, 13);
      path("M413 344 Q422 351 427 344", ink, 6);
      path("M399 355 Q407 374 420 357 Q432 373 440 355", ink, 6);
      path("M353 361 L371 364", peach, 10);
      path("M472 361 L487 359", peach, 10);
      for (const d of ["M338 343 l-37 -10", "M338 359 l-37 7", "M505 342 l36 -11", "M507 358 l35 7"]) path(d);
      path("M375 416 Q412 450 471 414", peach, 10);
      path("M414 433 C394 443 423 465 432 445 Q435 431 414 433", gold, 7);
      const cat = items.length;
      path("M655 286 Q700 243 749 284 Q762 309 741 326 Q691 374 646 323 Q635 303 655 286", gold, 9);
      for (let j = 0; j < 9; j++) {
        const a = j * 0.698;
        path(
          "M" +
            (697 + 77 * Math.cos(a)) +
            " " +
            (301 + 70 * Math.sin(a)) +
            " l" +
            24 * Math.cos(a) +
            " " +
            24 * Math.sin(a),
          gold,
          7,
        );
      }
      path("M682 308 q4 -9 10 0");
      path("M712 307 q4 -9 10 0");
      path("M695 317 q7 12 15 0", ink, 4);
      path(
        "M583 487 Q637 428 680 463 C675 408 795 414 812 458 Q858 423 897 472 Q922 524 815 515 Q543 536 583 487",
        sky,
        7,
      );
      path("M628 543 L803 540", sky, 4);
      for (let i = 0; i < 3; i++) path("M" + (830 + i * 26) + " 300 q-18 38 -4 80", ink, 5);
      ed.commit(items, "Sketch");
      return [items.length, cat];
    });
    await page.waitForTimeout(1800);
    const fps = 30,
      frames = [];
    const frame = async (n = 1, poster = false) => {
      const f = await page.screenshot({ type: "jpeg", quality: 96 });
      for (let i = 0; i < n; i++) frames.push(f);
      if (poster) fs.writeFileSync(path.join(media, "gestures-poster.jpg"), f);
    };
    const gesture = async (points) => {
      await page.mouse.move(...points[0]);
      await page.mouse.down();
      for (const xy of points.slice(1)) {
        await page.mouse.move(...xy);
        await frame();
      }
      await page.mouse.up();
    };
    const choose = async (label, poster = false) => {
      const action = page.getByRole("button", { name: label, exact: true });
      await action.waitFor({ timeout: 3000 });
      await frame(42, poster);
      await action.hover();
      await frame(10);
      await action.click();
      await frame(22);
    };
    await frame(18);
    await gesture(
      Array.from({ length: 38 }, (_, n) => {
        const t = (n / 37) * Math.PI * 2;
        return [422 + 160 * Math.cos(t) + 5 * Math.sin(3 * t), 350 + 144 * Math.sin(t) + 4 * Math.sin(5 * t)];
      }),
    );
    await choose("Select " + count[1] + " strokes", true);
    assert.equal(await page.evaluate(() => window.whitey.editor.selection.size), count[1]);
    await page.mouse.move(420, 345);
    await page.mouse.down();
    for (let n = 1; n <= 24; n++) {
      const t = (1 - Math.cos((n * Math.PI) / 24)) / 2;
      await page.mouse.move(420 - 138 * t, 345 + 58 * t);
      await frame();
    }
    await page.mouse.up();
    await frame(20);
    await page.keyboard.press("p");
    await frame(12);
    assert.equal(await page.evaluate(() => window.whitey.editor.tool), "pen");
    await gesture([
      [806, 300],
      [838, 304],
      [874, 309],
      [912, 314],
      [880, 320],
      [838, 325],
      [805, 330],
      [844, 336],
      [885, 342],
      [915, 348],
      [884, 354],
      [843, 360],
      [804, 366],
    ]);
    await choose("Erase 3 strokes");
    assert.equal(await page.evaluate(() => window.whitey.editor.items.length), count[0] - 3);
    await frame(12);
    const encode = (args, input) =>
      execFileSync(
        process.env.FFMPEG || "ffmpeg",
        ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...args],
        { input },
      );
    const mp4 = path.join(media, "gestures.mp4");
    encode(
      [
        "-f",
        "image2pipe",
        "-framerate",
        String(fps),
        "-vcodec",
        "mjpeg",
        "-i",
        "pipe:0",
        "-pix_fmt",
        "yuv420p",
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "slow",
        "-movflags",
        "+faststart",
        "-an",
        mp4,
      ],
      Buffer.concat(frames),
    );
    encode([
      "-i",
      mp4,
      "-vf",
      "scale=in_range=full:out_range=tv,format=yuv420p",
      "-color_range",
      "tv",
      "-c:v",
      "libvpx-vp9",
      "-b:v",
      "0",
      "-crf",
      "24",
      "-g",
      "60",
      "-threads",
      "2",
      "-cpu-used",
      "3",
      "-an",
      path.join(media, "gestures.webm"),
    ]);
    console.log(frames.length, "frames at 30 fps. Verified selection and erasure.");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
