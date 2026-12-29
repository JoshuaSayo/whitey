// Run against a locally served website. No release assets are downloaded.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const site = process.env.SITE_URL || "http://127.0.0.1:8080/";
const repo = "https://github.com/JoshuaSayo/whitey/releases/";
const direct = repo + "download/";
const mockDownloads = require("./preview.cjs");

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  const errors = [];
  async function open(options, tag = "", scenario = "published") {
    const page = await browser.newPage({ reducedMotion: "reduce", ...options });
    page.setDefaultTimeout(6000);
    page.on("console", message => {
      if (/violat(es|ed).*Content Security Policy/i.test(message.text())) errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", (r) => {
      if (r.url().startsWith(site) && r.status() >= 400) errors.push(r.url());
    });
    await mockDownloads(page, tag, scenario);
    await page.goto(site);
    return page;
  }
  try {
    const page = await open({});
    const locate = (s) => page.locator(s);
    const button = (name) => page.getByRole("button", { name, exact: true });
    // A returning visitor may have the previous unversioned square icon cached.
    const { logo, preview, practice } = require("./brand.cjs");
    for (const selector of ["header .brand img", "footer .brand img", "#tour .finale img"]) {
      assert.equal(await locate(selector).getAttribute("src"), logo, selector);
    }
    assert.equal(await locate('link[rel="icon"]').getAttribute("href"), logo);
    assert.equal(await locate('meta[property="og:image"]').getAttribute("content"),
      "https://whitey-app.vercel.app" + preview);
    assert.equal(await locate("[data-exe]").first().getAttribute("href"), repo + "latest");
    assert.equal(await locate("#digest").isVisible(), false);
    assert.deepEqual(await page.evaluate(() => Array.from(document.links)
      .filter((a) => a.hash && !document.getElementById(a.hash.slice(1))).map((a) => a.hash)), []);
    // Motion is opt-in on a device requesting reduced motion. Pause must survive reload.
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    await button("Play animations").click();
    const currentX = () => page.locator(".railway").evaluate((el) => el.getBoundingClientRect().x);
    const startX = await currentX();
    await page.waitForFunction((x) => document.querySelector(".railway").getBoundingClientRect().x < x - 8, startX);
    await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector(".pencil")).offsetDistance) > 0);
    await button("Pause animations").click();
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
    const pausedX = await currentX();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await currentX(), pausedX);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.reload();
    await button("Play animations").waitFor();
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    await button("Play animations").click();
    await page.reload();
    await button("Pause animations").waitFor();
    await page.waitForFunction(() => document.getAnimations().some((a) => a.animationName === "write"));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await button("Play animations").waitFor();
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    console.log("Train movement, animated ink, manual pause, saved choice and OS motion changes passed");
    for (const width of [320, 360, 390, 600, 660, 680, 768, 820, 860, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 940 });
      assert(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth), "overflow at " + width);
      assert(await page.evaluate(() => {
        const header = document.querySelector("header");
        const brand = header.querySelector(".brand").getBoundingClientRect();
        const motion = header.querySelector(".motion").getBoundingClientRect();
        return Math.abs(brand.y + brand.height / 2 - motion.y - motion.height / 2) < 2 &&
          motion.left > brand.right && motion.right < header.getBoundingClientRect().right;
      }), "header buttons at " + width);
      await locate("#playground").evaluate((el) => el.scrollIntoView({ block: "center" }));
      assert(await page.evaluate(() => Array.from(document.querySelectorAll(".tools button, .board-actions button"))
        .filter((b) => !b.disabled).every((b) => {
          const r = b.getBoundingClientRect();
          return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        })), "obstructed controls at " + width);
    }
    assert.equal(await locate("#release-note").isVisible(), false, "offline release summary");
    assert.equal(await locate("[data-flatpak]").isVisible(), false, "no unverified package");
    assert.equal(await locate("#linux [data-guide]").isVisible(), true);
    console.log("12 viewport widths, download fallback and anchors passed");
    await locate(".sheet").scrollIntoViewIfNeeded();
    const rect = await locate(".sheet").boundingBox();
    const drag = async (x, y, dx, dy) => {
      await page.mouse.move(rect.x + x, rect.y + y);
      await page.mouse.down();
      await page.mouse.move(rect.x + x + dx, rect.y + y + dy, { steps: 8 });
      await page.mouse.up();
    };
    await button("Blue").click();
    await drag(50, 25, 120, 8);
    const paths = locate(".drawing path");
    assert.equal(await paths.first().getAttribute("stroke"), "#3784ec");
    await button("Highlighter").click();
    await drag(100, 105, 150, 0);
    assert(await paths.last().getAttribute("opacity"));
    await button("Rectangle").click();
    await drag(350, 30, 100, 90);
    assert.match(await paths.last().getAttribute("d"), /Z$/);
    await button("Erase added marks").click();
    await drag(115, 10, 0, 55);
    assert.equal(await paths.count(), 2);
    await button("Undo").click();
    assert.equal(await paths.count(), 3);
    await button("Redo").click();
    assert.equal(await paths.count(), 2);
    for (const tool of ["Sticky note", "Text"]) {
      await button(tool).click();
      await locate(".sheet").click({ position: { x: 280, y: 111 } });
      await locate("#message").fill("Visit Kyoto");
      await button("Add to board").click();
    }
    await locate(".addition").nth(1).waitFor();
    const photo = locate(".polaroid");
    const box = await photo.boundingBox();
    await drag(box.x - rect.x + box.width / 2, box.y - rect.y + box.height / 2, -70, 20);
    assert((await photo.boundingBox()).x < box.x - 50);
    await button("Reset demo").click();
    assert.equal(await locate(".addition, .drawing path").count(), 0);
    assert(Math.abs((await photo.boundingBox()).x - box.x) < 2);
    await button("Expand board").click();
    await button("Close expanded board").waitFor();
    await page.keyboard.press("Escape");
    await button("Expand board").waitFor();
    console.log("Drawing, editing, history and expanded mode passed");
    for (const link of await locate('.categories a:not([href="#all-tools"])').all()) {
      await link.click();
      const group = await link.getAttribute("href");
      assert.equal(await locate(".feature:visible").count(), 1);
      for (const clip of await locate(group + " .clips button").all()) {
        await clip.click();
        const media = locate(group + " .screen > :visible");
        assert.equal(await media.count(), 1);
        if (await media.evaluate((el) => el.tagName === "VIDEO")) {
          assert(await media.evaluate((v) => v.paused));
          await media.evaluate(async (v) => { await v.play(); v.pause(); });
        } else {
          await media.click();
          await locate("#preview img").evaluate((img) => img.decode());
          await page.keyboard.press("Escape");
        }
      }
    }
    for (const [section, file] of [
      ["organize", "line-handles.png"],
      ["organize", "layers-phone.png?v=023"],
      ["organize", "selection-phone.png?v=021"],
      ["present", "frame-titles.jpg?v=021"],
      ["present", "frame-titles-phone.png"],
      ["present", "frame-contents.png"],
    ]) {
      await locate('.categories a[href="#' + section + '"]').click();
      const link = locate('#' + section + ' a[href="/media/' + file + '"]');
      assert.equal(await link.evaluate(el => getComputedStyle(el).textDecorationLine), "underline");
      await link.press("Enter");
      const image = locate("#preview[open] img");
      await image.evaluate(img => img.decode());
      assert.ok((await image.getAttribute("src")).endsWith("/media/" + file));
      await locate('#preview [aria-label="Close preview"]').click();
      await page.waitForFunction(() => document.activeElement?.matches('a[aria-haspopup="dialog"]'));
      assert.ok(await link.evaluate(el => document.activeElement === el));
    }
    await locate('.categories a[href="#present"]').click();
    await locate('#present [data-watch="point-demo"]').click();
    const demo = locate("#point-demo");
    await page.waitForFunction(() => document.getElementById("point-demo").readyState >= 2);
    assert.equal(await demo.isVisible(), true);
    assert.ok(await demo.evaluate(v => Math.abs(v.duration-10)<0.1 && !v.paused && v.videoWidth === 1200));
    await locate("#present .clips button").filter({hasText:"Saved Spots"}).click();
    assert.ok(await demo.evaluate(v => v.paused && v.hidden));
    // Loading metadata succeeds even for some clips that fail on the next frame.
    // Exercise each supported source without the preferred MP4 masking a broken fallback.
    for (const source of await demo.locator("source").all()) {
      await source.evaluate(async el => {
        const video = document.createElement("video");
        if (!video.canPlayType(el.type)) return;
        const response = await fetch(el.src);
        if (!response.ok) throw new Error("Missing video " + el.src);
        const url = URL.createObjectURL(await response.blob());
        try {
          video.muted = true;
          video.src = url;
          await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("Stalled " + el.src)), 12000);
            video.onerror = () => {
              clearTimeout(timer);
              reject(new Error(el.src + " " + video.error.message));
            };
            video.ontimeupdate = () => {
              if (video.currentTime > .3) {
                clearTimeout(timer);
                resolve();
              }
            };
            video.play().catch(reject);
          });
        } finally {
          video.pause();
          URL.revokeObjectURL(url);
        }
      });
    }
    await locate('.categories a[href="#all-tools"]').click();
    assert.equal(await locate(".feature:visible").count(), 7);
    for (const template of await locate(".template").all()) {
      await template.click();
      await locate("#preview img").evaluate((img) => img.decode());
      await button("Close preview").click();
    }
    console.log("Feature groups, reduced motion, recordings, screenshots and templates passed");
    const pad = locate("#practice");
    const guide = pad.locator("img");
    assert.equal(await guide.getAttribute("src"), "/media/pose-open-gesture.webp" + practice);
    for (const pose of ["open", "peace", "standing", "running"]) {
      await pad.locator('[data-pose="' + pose + '"]').click();
      for (const finish of ["gesture", "forms", "ink", "clay"]) {
        await pad.locator('[data-mode="' + finish + '"]').click();
        assert.equal(await guide.getAttribute("src"), "/media/pose-" + pose + "-" + finish + ".webp" + practice);
        await guide.evaluate((img) => img.decode());
      }
    }
    console.log("All 16 practice guides use the current artwork revision and decode successfully");
    const current = "v" + require("../../package.json").version;
    const prior = await open({}, "v0.2.27");
    await prior.locator("#stable-note").waitFor();
    assert.equal(await prior.locator("#release-note").isVisible(), false);
    assert.match(await prior.locator("[data-exe]").first().getAttribute("href"), /v0\.2\.27\/.*\.exe$/);
    assert.match(await prior.locator("[data-flatpak]").getAttribute("href"), /v0\.2\.27\/.*\.flatpak$/);
    await prior.close();

    for (const scenario of ["draft", "preview", "different", "empty", "missing hash", "foreign", "offline"]) {
      const waiting = await open({}, current, scenario);
      await waiting.waitForLoadState("networkidle");
      assert.equal(await waiting.locator("#release-note").isVisible(), false, scenario);
      assert.equal(await waiting.locator("[data-flatpak]").isVisible(), false, scenario);
      assert.equal(await waiting.locator("[data-package]").isVisible(), false, scenario);
      assert.equal(await waiting.locator("[data-guide]").isVisible(), true, scenario);
      const windows = await waiting.locator("[data-exe]").first().getAttribute("href");
      if (["draft", "preview", "foreign", "offline"].includes(scenario)) assert.equal(windows, repo + "latest");
      else assert.ok(windows.endsWith(".exe"));
      await waiting.close();
    }
    const published = await open({ viewport: { width: 320, height: 720 }, userAgent: "Linux x86_64" }, current);
    const summary = published.locator("#release-note");
    await summary.waitFor({ state: "visible" });
    assert.ok((await summary.textContent()).includes(current));
    assert.ok(await summary.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert.equal(await published.locator("#stable-note").isVisible(), false);
    const versionNumber = current.slice(1);
    for (const [key, suffix] of Object.entries({ exe: "x64-setup.exe", apk: "android.apk", apk32: "android-32bit.apk", flatpak: "x86_64.flatpak" })) {
      const links = await published.locator("[data-" + key + "]").evaluateAll(els => els.map(el => el.href));
      assert.ok(links.length > 0);
      for (const link of links) assert.equal(link, direct + current + "/Whitey_" + versionNumber + "_" + suffix);
    }
    assert.ok((await published.locator("#linux h3").innerText()).trim() === "Linux");
    assert.equal(await published.locator("[data-guide]").isVisible(), false);
    assert.equal(await published.locator(".hero [data-linux]").isVisible(), true);
    assert.equal(await published.locator(".hero [data-exe]").isVisible(), false);
    assert.equal(await published.locator(".hero [data-apk]").isVisible(), false);
    assert.equal(await published.locator(".hero .actions .primary:visible").count(), 1);
    const name = "Whitey_" + current.slice(1) + "_x86_64.flatpak";
    assert.equal(await published.locator("[data-flatpak]").getAttribute("href"), direct + current + "/" + name);
    const sample = published.locator('#linux a[href="/media/night-class-linux.png"]');
    await sample.click();
    const size = await published.locator("#preview[open] img").evaluate(async img => {
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    });
    assert.deepEqual(size, [1200, 800]);
    await published.locator('#preview [aria-label="Close preview"]').click();
    await published.waitForFunction(() => document.activeElement?.matches('#linux a[aria-haspopup="dialog"]'));
    await published.locator("#linux summary").click();
    assert.equal(await published.locator("[data-install]").textContent(), "flatpak install --user https://joshuasayo.github.io/whitey/whitey.flatpakref");
    assert.equal(await published.locator("[data-linux-digest]").textContent(), "b".repeat(64));
    assert.ok(await published.locator("#linux").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    const command = published.locator("[data-install]");
    await command.evaluate(el => scrollBy({ top: el.getBoundingClientRect().bottom - innerHeight + 24, behavior: "instant" }));
    await published.waitForFunction(() => {
      const el = document.querySelector("[data-install]");
      const box = el.getBoundingClientRect();
      return document.elementFromPoint(box.right - 12, box.bottom - 18) === el;
    });
    await published.evaluate(() => Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.copied = text; } }, configurable: true,
    }));
    await published.getByRole("button", { name: "Copy command" }).click();
    assert.equal(await published.evaluate(() => window.copied), await command.textContent());
    await published.evaluate(() => { navigator.clipboard.writeText = async () => { throw Error("denied"); }; });
    await published.locator("[data-copy-install]").click();
    assert.equal(await published.evaluate(() => getSelection().toString()), await command.textContent());
    await published.locator("#linux summary").press("Enter");
    assert.equal(await command.isVisible(), false);
    // On narrow screens the right end of the download sits under the return ride.
    // Check the actual hit target without starting either download.
    await published.evaluate(() => document.fonts.ready.then(() => true));
    for (const selector of ["#download [data-exe]", "#download [data-apk]", "#download [data-flatpak]"]) {
      const download = published.locator(selector);
      await download.evaluate(el => scrollBy({ top: el.getBoundingClientRect().bottom - innerHeight + 24, behavior: "instant" }));
      await published.waitForFunction(selector => {
        const el = document.querySelector(selector);
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.right - 14, r.top + r.height / 2));
      }, selector);
    }
    await published.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await published.getByRole("link", { name: "Back to top", exact: true }).waitFor();
    const destination = summary.locator('a[href^="#"]').first();
    if (await destination.count()) {
      const anchor = await destination.getAttribute("href");
      await destination.click();
      await published.locator(anchor).waitFor({ state: "visible" });
    }
    await published.close();

    const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: "Android" }, "v1.0.0");
    await phone.locator("#digest:not([hidden])").waitFor({ state: "attached" });
    assert.equal(await phone.locator(".hero .primary").getAttribute("href"),
      direct + "v1.0.0/Whitey_1.0.0_android.apk");
    assert.equal(await phone.locator("[data-apk32]").getAttribute("href"), direct + "v1.0.0/Whitey_1.0.0_android-32bit.apk");
    assert.equal(await phone.locator("[data-apk-sum] code").textContent(), "a".repeat(64));
    assert.equal(await phone.locator("[data-apk32-sum] code").textContent(), "c".repeat(64));
    assert.equal(await phone.locator("#digest code").textContent(), "a".repeat(64));
    assert.equal(await phone.locator("#release-note").isVisible(), false, "mismatched release summary");
    await phone.locator(".menu").tap();
    await phone.locator('#nav a[href="#features"]').tap();
    await phone.locator("#nav").waitFor({ state: "hidden" });
    await phone.locator('[data-tool="note"]').tap();
    await phone.locator(".sheet").tap();
    await phone.locator("#message").fill("Phone");
    await phone.locator('[value="add"]').tap();
    await phone.locator(".addition").waitFor();
    const basic = await open({ javaScriptEnabled: false, viewport: { width: 375, height: 812 } });
    assert.equal(await basic.locator("[data-guide]").isVisible(), true);
    assert.equal(await basic.locator("[data-flatpak]").isVisible(), false);
    assert.equal(await basic.locator(".feature:visible").count(), 7);
    assert.equal(await basic.locator("#nav a:visible").count(), 5);
    await basic.setViewportSize({width:320,height:740});
    await basic.evaluate(() => document.fonts.ready.then(() => true));
    assert.equal(await basic.evaluate(() => innerWidth), 320);
    assert.ok(await basic.evaluate(()=>document.body.scrollWidth<=innerWidth));
    assert.equal(await basic.locator(".template").count(), 7);
    assert.equal(await basic.locator(".tools").isVisible(), false);
    assert.deepEqual(errors, []);
    console.log("Android touch, mock release metadata and no-JS fallback passed");
  } finally {
    await browser.close();
  }
})();
