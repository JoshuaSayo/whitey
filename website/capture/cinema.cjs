// Run against a static server with byte ranges. No installers or personal boards.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const site = process.env.SITE_URL || "http://127.0.0.1:8080/";
const evidence = process.env.REVIEW_DIR;
const base = new URL(site).origin;
const movies = /\/media\/film\/[^/?]+\.(mp4|webm)(\?|$)/;

async function check(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1360, height: 800 },
    hasTouch: mobile,
    colorScheme: mobile ? "dark" : "light",
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(15000);
  const requests = [],
    issues = [];
  page.on("pageerror", (e) => issues.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.origin === base && /^\/(media\/film|boards)\//.test(url.pathname)) requests.push(url.pathname);
  });
  await page.route("https://api.github.com/**", (r) => r.abort());
  if (mobile)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "connection", { value: { saveData: true } });
    });
  const launch = page.getByRole("button", { name: /Watch Whitey come to life/ });
  const room = page.locator("#cinema");
  const video = room.locator("video");
  const button = (name) => room.getByRole("button", { name, exact: typeof name === "string" });
  const shots = async (name) => {
    if (evidence)
      await page.screenshot({
        path: path.join(evidence, "cinema-" + name + (mobile ? "-phone" : "") + ".png"),
      });
  };
  const fits = async () => {
    const report = await room.evaluate((d) => ({
      x: d.scrollWidth - d.clientWidth,
      y: d.scrollHeight - d.clientHeight,
      page: document.documentElement.scrollWidth - innerWidth,
      close: document
        .elementFromPoint(
          d.querySelector(".cinema-close").getBoundingClientRect().x + 22,
          d.querySelector(".cinema-close").getBoundingClientRect().y + 22,
        )
        ?.closest("button")?.className,
    }));
    assert.deepEqual(
      report,
      { x: 0, y: 0, page: 0, close: "cinema-close" },
      JSON.stringify(page.viewportSize()),
    );
  };
  async function loaded(key, seconds, markers, count) {
    await page.waitForFunction(() => {
      const v = document.querySelector("#cinema video");
      return (
        !v.paused &&
        v.currentTime > 0 &&
        v.videoWidth > 0 &&
        v.textTracks[0]?.cues?.length &&
        !document.querySelector("#cinema select").disabled
      );
    });
    const info = await video.evaluate((v) => {
      const cues = Array.from(v.textTracks[0].cues);
      return {
        url: new URL(v.currentSrc).pathname,
        duration: v.duration,
        valid: cues.every(
          (c, i) =>
            c.text &&
            c.endTime > c.startTime &&
            c.endTime <= v.duration + 0.02 &&
            (!i || cues[i - 1].endTime <= c.startTime),
        ),
        count: cues.length,
        native: v.controls && v.playsInline,
        mp4: v.canPlayType('video/mp4; codecs="avc1.64001f, mp4a.40.2"'),
        webm: v.canPlayType('video/webm; codecs="vp9, opus"'),
      };
    });
    const format = (mobile && info.webm) || !info.mp4 ? "webm" : "mp4";
    assert.equal(info.url, "/media/film/" + key + "." + format);
    assert.ok(Math.abs(info.duration - seconds) < 0.1);
    assert.ok(info.valid && info.native);
    assert.equal(info.count, count);
    const select = room.getByRole("combobox", { name: "Jump to a chapter" });
    assert.equal(await select.locator("option").count(), markers);
    console.log(key, format, markers, "chapters,", count, "caption cues");
  }
  async function jump(at) {
    await room.locator("select").selectOption(String(at));
    await page.waitForFunction((t) => {
      const v = document.querySelector("#cinema video");
      return !v.seeking && v.readyState >= 2 && v.currentTime >= t && v.currentTime < t + 1.9;
    }, at);
  }
  async function closed() {
    await page.waitForFunction(() => {
      const v = document.querySelector("#cinema video");
      return (
        !v.closest("dialog").open &&
        v.paused &&
        !v.hasAttribute("src") &&
        !v.textTracks.length &&
        document.activeElement === document.querySelector(".cinema-launch")
      );
    });
  }
  async function download(name) {
    const link = room.locator('a[download="' + name + '"]');
    const pending = page.waitForEvent("download");
    await link.click();
    const dl = await pending;
    assert.equal(dl.suggestedFilename(), name);
    assert.deepEqual(
      fs.readFileSync(await dl.path()),
      fs.readFileSync(path.resolve(__dirname, "../boards", name)),
    );
  }
  try {
    await page.goto(site);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(
      requests.filter((u) => u.startsWith("/media/film/")).length,
      0,
      "No film request on page load",
    );
    if (mobile) await launch.tap();
    else {
      await launch.focus();
      await page.keyboard.press("Enter");
    }
    await room.locator("#cinema-choices").waitFor();
    await room
      .locator(".cinema-art img")
      .evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
    await fits();
    await shots("choose");
    assert(!requests.some((u) => movies.test(u) || u.endsWith(".whitey") || u.endsWith(".vtt")));
    assert(await button(/Play both/).evaluate((el) => document.activeElement === el));
    if (mobile) await button(/Play Night Class/).tap();
    else await page.keyboard.press("Enter");
    if (mobile) await loaded("night-class", 34, 8, 12);
    else await loaded("two-stories", 78, 16, 26);
    assert.equal(new Set(requests.filter((u) => movies.test(u))).size, 1, "Only one chosen movie");
    const cc = button("English captions");
    await cc.click();
    await page.waitForFunction(
      () => document.querySelector("#cinema video").textTracks[0].mode === "showing",
    );
    assert.equal(await cc.getAttribute("aria-pressed"), "true");
    if (!mobile) {
      await video.dblclick({ position: { x: 90, y: 90 } });
      await page.waitForFunction(
        () => document.fullscreenElement === document.querySelector("#cinema video"),
      );
      await page.evaluate(() => document.exitFullscreen());
      for (const t of [6, 10, 12, 18, 24, 30, 38, 44, 46, 48, 54, 60, 66, 70, 74, 0]) await jump(t);
    }
    await jump(mobile ? 10 : 54);
    await fits();
    await shots("watch");
    await button("Boards").click();
    assert(await video.evaluate((v) => v.paused));
    await button("Resume film").click();
    await page.waitForFunction(() => !document.querySelector("#cinema video").paused);
    assert(await video.evaluate((v, t) => v.currentTime >= t, mobile ? 10 : 54));
    await video.evaluate((v) => {
      v.currentTime = v.duration - 0.24;
    });
    await button("Play again").waitFor();
    await room
      .locator(".cinema-board img")
      .evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
    await fits();
    await shots("projects");
    assert(!requests.some((u) => u.endsWith(".whitey")), "No unsolicited board download");
    await download("Whitey-Night-Class.whitey");
    if (!mobile) await download("Whitey-Paper-Flight.whitey");
    await button("Play again").click();
    await page.waitForFunction(() => {
      const v = document.querySelector("#cinema video");
      return !v.paused && v.currentTime < 3;
    });
    await button("Back to films").click();
    await button(/Play Paper Flight/).click();
    await loaded("paper-flight", 48, 9, 15);
    assert.equal(await video.evaluate((v) => v.textTracks[0].mode), "showing");
    await jump(44);
    if (mobile) await page.keyboard.press("Escape");
    else await button("Close film player").click();
    await closed();

    if (mobile) {
      for (const [width, height] of [
        [320, 480],
        [320, 568],
        [568, 320],
        [740, 360],
        [850, 1024],
      ]) {
        await page.setViewportSize({ width, height });
        await launch.tap();
        await fits();
        await button("Get the boards").tap();
        await fits();
        await button("Choose a film").tap();
        await button("Close film player").tap();
        await closed();
      }
    } else {
      await launch.click();
      await page.mouse.click(3, 3);
      await closed();
      await page.route(movies, (r) => r.abort());
      await launch.click();
      await button(/Play Night Class/).click();
      await button("Try again").waitFor();
      await page.unroute(movies);
      await button("Try again").click();
      await loaded("night-class", 34, 8, 12);
      await page.keyboard.press("Escape");
      await closed();
    }
    await launch.click();
    await button("Get the boards").click();
    await room.getByRole("link", { name: "Get Whitey", exact: true }).click();
    await page.waitForFunction(
      () =>
        location.hash === "#download" &&
        document.activeElement === document.querySelector("#download") &&
        !document.querySelector("#cinema").open,
    );
    await launch.click();
    await button("Close film player").click();
    await closed();
    assert.deepEqual(issues, []);
    console.log(
      mobile ? "Touch and Save-Data" : "Desktop and keyboard",
      "playback, seeking, replay, files and close passed",
    );
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    await check(browser, false);
    await check(browser, true);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
