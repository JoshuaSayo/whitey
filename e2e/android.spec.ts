import { expect, test, type CDPSession, type Page } from "@playwright/test";

// The Android app's layout and touch input, checked in Chromium with touch emulation.
// "whitey.e2e.mobile" makes the browser stand-in report itself as the Android app
// (src/platform/browser.ts). Real devices, the S Pen and Android's own WebView are
// checked by hand (docs/TESTING.md).

const SIZES = {
  "phone portrait": { width: 393, height: 851 },
  "small phone portrait": { width: 360, height: 640 },
  "phone landscape": { width: 851, height: 393 },
  "small phone landscape": { width: 640, height: 360 },
  "tablet portrait": { width: 800, height: 1280 },
  "tablet landscape": { width: 1280, height: 800 },
  "foldable (square)": { width: 884, height: 1104 },
} as const;

type Pt = { x: number; y: number };

async function open(page: Page, settings: object = { tourDone: true }) {
  await page.addInitScript((s) => {
    installFakeAndroidHelper();
    if (sessionStorage.getItem("e2e-seeded")) return;
    sessionStorage.setItem("e2e-seeded", "1");
    localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify(s));

    /**
     * A stand-in for the app's native update helper (window.WhiteyAndroid, see
     * UpdateBridge.kt). The release feed it serves is window.e2eFeed (no newer
     * version unless a test sets one); startUpdate answers window.e2eInstallAnswer;
     * abis reports window.e2eAbis (a 64-bit phone unless a test sets one).
     * Every call is recorded in window.e2eAndroidCalls.
     */
    function installFakeAndroidHelper() {
      const w = window as any;
      const calls: unknown[][] = (w.e2eAndroidCalls = []);
      const jobs: Record<string, any> = {};
      let n = 0;
      w.WhiteyAndroid = {
        fetchText(url: string) {
          calls.push(["fetch", url]);
          jobs[++n] = { state: "done", got: 0, total: -1, text: JSON.stringify(w.e2eFeed ?? { version: "0.0.1", notes: "" }) };
          return String(n);
        },
        startUpdate(url: string, name: string) {
          calls.push(["download", url, name]);
          jobs[++n] = w.e2eDownloadError
            ? { state: "error", got: 0, total: -1, error: w.e2eDownloadError }
            : { state: "running", got: 0, total: 3000, name };
          return String(n);
        },
        job(id: string) {
          const j = jobs[id];
          if (j.state === "running" && (j.got += 1000) >= j.total) {
            j.state = "done";
            calls.push(["install", j.name]);
            j.text = w.e2eInstallAnswer ?? "installer";
          }
          return JSON.stringify(j);
        },
        abis() {
          return w.e2eAbis ?? "arm64-v8a,armeabi-v7a,armeabi";
        },
      };
    }
  }, settings);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/New board|Saved/);
}

const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const view = (page: Page) => page.evaluate(() => (window as any).whitey.editor.view as { x: number; y: number; zoom: number });

/** Fingers on the screen via the DevTools protocol: real touch pointer events, several at once. */
async function touch(cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", pts: Pt[]) {
  await cdp.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i, radiusX: 4, radiusY: 4, force: 1 })),
  });
}

async function fingerDrag(cdp: CDPSession, from: Pt, to: Pt, steps = 8) {
  await touch(cdp, "touchStart", [from]);
  for (let i = 1; i <= steps; i++)
    await touch(cdp, "touchMove", [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }]);
  await touch(cdp, "touchEnd", []);
}

async function penDrag(cdp: CDPSession, from: Pt, to: Pt, steps = 8) {
  const ev = (type: string, p: Pt, extra: object = {}) =>
    cdp.send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, pointerType: "pen", button: "left", buttons: 1, force: 0.6, ...extra } as any);
  await ev("mousePressed", from, { clickCount: 1 });
  for (let i = 1; i <= steps; i++)
    await ev("mouseMoved", { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
  await ev("mouseReleased", to, { clickCount: 1, buttons: 0 });
}

for (const [name, size] of Object.entries(SIZES)) {
  test.describe(name, () => {
    test.use({ viewport: size, hasTouch: true, isMobile: true });

    test("every control is on screen, reachable, and nothing overlaps", async ({ page }) => {
      await open(page);
      await expect(page.locator(".pin-btn")).toBeHidden(); // no window to pin on Android
      const boxes = await page.evaluate(() => {
        const out: { name: string; x: number; y: number; w: number; h: number }[] = [];
        for (const el of document.querySelectorAll<HTMLElement>("#toolbar button, .zoom-box button, .status-left")) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || el.offsetParent === null) continue;
          out.push({ name: el.getAttribute("aria-label") ?? el.className, x: r.left, y: r.top, w: r.width, h: r.height });
        }
        return out;
      });
      expect(boxes.length).toBeGreaterThan(12);
      for (const b of boxes) {
        expect(b.x, b.name).toBeGreaterThanOrEqual(0);
        expect(b.y, b.name).toBeGreaterThanOrEqual(0);
        expect(b.x + b.w, b.name).toBeLessThanOrEqual(size.width);
        expect(b.y + b.h, b.name).toBeLessThanOrEqual(size.height);
        expect(Math.min(b.w, b.h), `${b.name} is big enough to tap`).toBeGreaterThanOrEqual(34);
      }
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          const overlap = a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
          expect(overlap, `${a.name} overlaps ${b.name}`).toBe(false);
        }
    });

    test("the colors menu, main menu, Layers and Help fit on screen", async ({ page }) => {
      await open(page);
      const inView = async (sel: string) => {
        await page.waitForTimeout(250); // let the slide-in animation finish
        const r = (await page.locator(sel).boundingBox())!;
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(size.width + 0.5);
        expect(r.y + r.height).toBeLessThanOrEqual(size.height + 0.5);
      };
      const palette = page.locator("#palette-compact button");
      if (await palette.isVisible()) {
        await palette.tap();
        await inView(".popover");
        // The menu never covers the button that opened it.
        const pb = (await palette.boundingBox())!;
        const mb = (await page.locator(".popover").boundingBox())!;
        const covers = pb.x < mb.x + mb.width && mb.x < pb.x + pb.width && pb.y < mb.y + mb.height && mb.y < pb.y + pb.height;
        expect(covers).toBe(false);
        await page.locator(".popover .swatch").nth(4).tap();
      }
      await page.getByRole("button", { name: "Menu" }).tap();
      await inView(".popover");
      const menu = page.locator(".main-menu");
      await menu.getByText("Workspace").tap();
      await expect(menu).toContainText(/Change the dock|Customize toolbar/);
      await expect(menu).not.toContainText("Draw with finger");
      await expect(menu).not.toContainText("Windows starts");
      await menu.getByRole("button", { name: /Back to menu/ }).tap();
      await menu.getByText("Help & updates").tap();
      await expect(menu).toContainText("Check for updates");
      await expect(menu).toContainText("Release notes");
      await expect(menu).not.toContainText("Keyboard shortcuts");
      await menu.getByRole("button", { name: /Back to menu/ }).tap();
      await menu.getByText("View & layers").tap();
      await page.locator(".popover").getByText("View layers").tap();
      await inView("#layers");
      await page.locator('[data-tour="help"]').tap();
      await inView("#manual");
      await expect(page.locator("#manual")).toContainText("Pinch with two fingers");
      await expect(page.locator("#manual")).not.toContainText("Keeping Whitey on top");
      await expect(page.locator("#manual")).not.toContainText("when the computer starts");
    });
  });
}

test.describe("touch input", () => {
  test.use({ viewport: SIZES["phone portrait"], hasTouch: true, isMobile: true });

  test("tablet fingers can grab both sides of a tilted note without hitting the toolbar or turn handle", async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 800 });
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    const box = () => page.evaluate(() => (window as any).whitey.renderer.selectionScreenBox());
    await page.evaluate(() => {
      const e = (window as any).whitey.editor;
      e.commit([{ id: "n", type: "note", x: -120, y: -65, w: 240, h: 130, rot: Math.PI / 4,
        color: "#fbeb85", text: "Draft", fontSize: 18 }], "Add note");
      e.setTool("lasso");
      e.select(["n"]);
    });
    await expect(page.locator("#contextbar")).toBeVisible();
    for (const side of ["minY", "maxY"]) {
      const before = await box();
      const x = Math.round((before.minX + before.maxX) / 2);
      const y = Math.round(before[side]) + (side === "minY" ? -8 : 8);
      const opposite = side === "minY" ? "maxY" : "minY";
      await fingerDrag(cdp, { x, y }, { x, y: y + 40 });
      const after = await box();
      expect(after[side] - before[side]).toBeCloseTo(40, 1);
      expect(after[opposite]).toBeCloseTo(before[opposite], 1);
      expect((await items(page))[0].rot).toBeCloseTo(Math.PI / 4);
    }
  });

  test("one finger draws; two fingers pinch to zoom without leaving a mark", async ({ page }) => {
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    await fingerDrag(cdp, { x: 80, y: 300 }, { x: 300, y: 340 });
    let it = await items(page);
    expect(it).toHaveLength(1);
    expect(it[0].type).toBe("stroke");
    expect(it[0].pressure).toBe(false);

    const before = await view(page);
    // First finger lands (starts a stroke), then a second: the stroke is dropped and the board zooms.
    await touch(cdp, "touchStart", [{ x: 150, y: 450 }]);
    await touch(cdp, "touchMove", [{ x: 152, y: 452 }]);
    await touch(cdp, "touchStart", [{ x: 152, y: 452 }, { x: 250, y: 452 }]);
    for (let i = 1; i <= 6; i++) await touch(cdp, "touchMove", [{ x: 152 - i * 15, y: 452 }, { x: 250 + i * 15, y: 452 }]);
    await touch(cdp, "touchEnd", []);
    const after = await view(page);
    expect(after.zoom).toBeGreaterThan(before.zoom * 1.7);
    // The world point that was between the fingers is still between them.
    const mid = { x: 201, y: 452 };
    const wb = { x: before.x + mid.x / before.zoom, y: before.y + mid.y / before.zoom };
    const wa = { x: after.x + mid.x / after.zoom, y: after.y + mid.y / after.zoom };
    expect(Math.abs(wa.x - wb.x)).toBeLessThan(2);
    expect(Math.abs(wa.y - wb.y)).toBeLessThan(2);
    it = await items(page);
    expect(it).toHaveLength(1);
    await expect(page.locator(".zoom-label")).not.toHaveText("100%");
  });

  test("swipe whole tool pages both ways without moving the board or editing ink", async ({ page }) => {
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    await fingerDrag(cdp, { x: 80, y: 300 }, { x: 300, y: 340 });
    const before = await items(page);
    const camera = await view(page);
    await page.evaluate(() => {
      const ed = (window as any).whitey.editor;
      ed.setTool("lasso");
      ed.selectAll();
    });
    const row = page.locator(".dock-scroll");
    const rect = (await row.boundingBox())!;
    const left = { x: rect.x + 16, y: rect.y + rect.height / 2 };
    const right = { x: rect.x + rect.width - 16, y: left.y };
    // Chromium can coast past a tool group before snapping. Read the final
    // page once per gesture, even if it already crossed half a page on lift.
    async function swipe(from: Pt, to: Pt) {
      const motion = await row.evaluateHandle(el => {
        const start = el.scrollLeft;
        return { end: new Promise<number>(resolve => {
          const settled = () => {
            // Chromium on Windows can repeat the previous page's scrollend
            // on the next touchstart. Only accept movement from this swipe.
            if (el.scrollLeft === start) return;
            el.removeEventListener("scrollend", settled);
            resolve(el.scrollLeft / el.clientWidth);
          };
          el.addEventListener("scrollend", settled);
        }) };
      });
      await fingerDrag(cdp, from, to);
      const offset = await motion.evaluate(m => m.end);
      await motion.dispose();
      expect(Math.abs(offset - Math.round(offset))).toBeLessThan(0.01);
      return Math.round(offset);
    }
    let at = await swipe(right, left);
    expect(at).toBeGreaterThan(0);
    await expect(page.locator(".dock-done")).toBeInViewport({ ratio: 1 });
    while (at > 0) {
      const previous = at;
      at = await swipe(left, right);
      expect(at).toBeLessThan(previous);
    }
    expect(at).toBe(0);
    expect(await row.evaluate(el => el.scrollLeft)).toBeLessThan(1);
    expect(await view(page)).toEqual(camera);
    expect(await items(page)).toEqual(before);
  });

  test("two fingers moving together pan the board", async ({ page }) => {
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    const before = await view(page);
    await touch(cdp, "touchStart", [{ x: 100, y: 400 }, { x: 200, y: 400 }]);
    for (let i = 1; i <= 5; i++) await touch(cdp, "touchMove", [{ x: 100 + i * 10, y: 400 + i * 20 }, { x: 200 + i * 10, y: 400 + i * 20 }]);
    await touch(cdp, "touchEnd", []);
    const after = await view(page);
    expect(after.zoom).toBeCloseTo(before.zoom);
    expect(before.x - after.x).toBeCloseTo(50 / before.zoom, 0);
    expect(before.y - after.y).toBeCloseTo(100 / before.zoom, 0);
    expect(await items(page)).toHaveLength(0);
  });

  test("after a pen is used, a finger moves the board, and a resting palm never draws", async ({ page }) => {
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    await penDrag(cdp, { x: 80, y: 250 }, { x: 300, y: 260 });
    let it = await items(page);
    expect(it).toHaveLength(1);
    expect(it[0].pressure).toBe(true);
    await expect(page.locator("#toast")).toContainText("Pen found");
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings")!).fingerDraws)).toBe(false);

    await page.waitForTimeout(700); // past the palm window
    const before = await view(page);
    await fingerDrag(cdp, { x: 200, y: 500 }, { x: 260, y: 560 });
    expect(await items(page)).toHaveLength(1);
    const after = await view(page);
    expect(before.x - after.x).toBeCloseTo(60 / before.zoom, 0);

    // A palm already on the screen when the pen lands: the pen still draws.
    await touch(cdp, "touchStart", [{ x: 300, y: 650 }]);
    await penDrag(cdp, { x: 80, y: 400 }, { x: 250, y: 420 });
    await touch(cdp, "touchEnd", []);
    it = await items(page);
    expect(it).toHaveLength(2);

    // Preferences > General > Draw with finger turns finger drawing back on.
    await page.getByRole("button", { name: "Menu" }).tap();
    await page.locator(".main-menu").getByText("Workspace", { exact: true }).tap();
    await page.locator(".popover").getByText("Preferences").tap();
    const finger = page.locator('[data-pref="finger"]');
    await expect(finger).toHaveAttribute("aria-checked", "false");
    await finger.tap();
    await expect(finger).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "Close preferences" }).tap();
    await page.waitForTimeout(700);
    await fingerDrag(cdp, { x: 60, y: 600 }, { x: 200, y: 620 });
    expect(await items(page)).toHaveLength(3);
  });

  test("the tour speaks about fingers and has no pin step", async ({ page }) => {
    await open(page, {});
    await expect(page.locator(".tour-card")).toBeVisible();
    const ids = await page.evaluate(() => (window as any).whitey.tour.steps.map((s: any) => s.id));
    expect(ids).not.toContain("pin");
    const move = await page.evaluate(() => (window as any).whitey.tour.steps.find((s: any) => s.id === "move").body);
    expect(move).toContain("two fingers");
  });
});

test.describe("updates inside the app", () => {
  test.use({ viewport: SIZES["phone portrait"], hasTouch: true, isMobile: true });

  // The installed phone stays on the stable channel during Linux-only previews.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("whitey.e2e.androidVersion", "0.1.48"));
  });

  const calls = (page: Page) => page.evaluate(() => (window as any).e2eAndroidCalls as unknown[][]);
  const newVersion = (page: Page) =>
    page.evaluate(() => {
      (window as any).e2eFeed = { version: "9.9.9", notes: "- Update right from the app.\n- Your board stays." };
    });

  test("a new version pops up, downloads the APK and opens Android's installer without a reload", async ({ page }) => {
    await open(page);
    await newVersion(page);
    await page.evaluate(() => ((window as any).e2eNoReload = true));
    await page.evaluate(() => (window as any).whitey.checkForUpdates(false));
    const dlg = page.locator("#dialog");
    await expect(dlg).toBeVisible({ timeout: 6000 });
    await expect(dlg.locator("h2")).toHaveText(/Whitey 9\.9\.9 is ready/);
    await expect(dlg.locator(".notes li")).toHaveText(["Update right from the app.", "Your board stays."]);
    await expect(dlg.locator(".update-safe")).toContainText("tap Update");
    await expect(page.locator(".update-pill")).toHaveText("Update 9.9.9 ready");

    await dlg.getByRole("button", { name: "Update now" }).tap();
    await expect(dlg.locator(".update-status")).toContainText("Android's installer is open: tap Update there");
    await expect(dlg.getByRole("button", { name: "Open the installer again" })).toBeEnabled();
    await expect(dlg.getByRole("button", { name: "Close" })).toBeEnabled();
    expect(await calls(page)).toEqual([
      ["fetch", "https://github.com/JoshuaSayo/whitey/releases/latest/download/latest.json"],
      ["download", "https://github.com/JoshuaSayo/whitey/releases/download/v9.9.9/Whitey_9.9.9_android.apk", "Whitey_9.9.9_android.apk"],
      ["install", "Whitey_9.9.9_android.apk"],
    ]);
    // the board was saved and backed up first, and the page did not restart itself
    expect(await page.evaluate(() => localStorage.getItem("whitey.backups") ?? "")).toContain("before-update");
    expect(await page.evaluate(() => (window as any).e2eNoReload)).toBe(true);

    // she backed out of Android's installer: the button opens it again
    await dlg.getByRole("button", { name: "Open the installer again" }).tap();
    await expect.poll(async () => (await calls(page)).filter((c) => c[0] === "install").length).toBe(2);
    await dlg.getByRole("button", { name: "Close" }).tap();
    await expect(dlg).toBeHidden();
  });

  test("an older 32-bit phone downloads the 32-bit APK", async ({ page }) => {
    await open(page);
    await newVersion(page);
    await page.evaluate(() => ((window as any).e2eAbis = "armeabi-v7a,armeabi"));
    await page.evaluate(() => (window as any).whitey.checkForUpdates(true));
    const dlg = page.locator("#dialog");
    await dlg.getByRole("button", { name: "Update now" }).tap();
    await expect(dlg.locator(".update-status")).toContainText("Android's installer is open");
    expect((await calls(page)).slice(1)).toEqual([
      ["download", "https://github.com/JoshuaSayo/whitey/releases/download/v9.9.9/Whitey_9.9.9_android-32bit.apk", "Whitey_9.9.9_android-32bit.apk"],
      ["install", "Whitey_9.9.9_android-32bit.apk"],
    ]);
  });

  test("asks her to allow installs the first time, then continues", async ({ page }) => {
    await open(page);
    await newVersion(page);
    await page.evaluate(() => ((window as any).e2eInstallAnswer = "permission"));
    await page.getByRole("button", { name: "Menu" }).tap();
    await page.locator(".main-menu").getByText("Help & updates", { exact: true }).tap();
    await page.locator(".popover").getByText("Check for updates").tap();
    const dlg = page.locator("#dialog");
    await expect(dlg).toBeVisible();
    await dlg.getByRole("button", { name: "Update now" }).tap();
    await expect(dlg.locator(".update-status")).toContainText("Allow from this source");
    await expect(dlg.getByRole("button", { name: "Update now" })).toBeEnabled();

    await page.evaluate(() => ((window as any).e2eInstallAnswer = "installer"));
    await dlg.getByRole("button", { name: "Update now" }).tap();
    await expect(dlg.locator(".update-status")).toContainText("Android's installer is open");
    // backed up once, not once per tap
    const backups = await page.evaluate(() => localStorage.getItem("whitey.backups") ?? "");
    expect(backups.split("before-update").length - 1).toBe(1);
  });

  test("says so when the download isn't there, and when Whitey is up to date", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Menu" }).tap();
    await page.locator(".main-menu").getByText("Help & updates", { exact: true }).tap();
    await page.locator(".popover").getByText("Check for updates").tap();
    await expect(page.locator("#toast")).toContainText("Whitey is up to date");

    await newVersion(page);
    await page.evaluate(() => ((window as any).e2eDownloadError = "HTTP 404"));
    await page.evaluate(() => (window as any).whitey.checkForUpdates(true));
    const dlg = page.locator("#dialog");
    await dlg.getByRole("button", { name: "Update now" }).tap();
    await expect(dlg.locator(".update-status")).toContainText("isn't on the releases page yet");
    await expect(dlg.locator(".update-status")).toContainText("your board is safe");
    expect((await calls(page)).some((c) => c[0] === "install")).toBe(false);
  });

  test("a failed release checksum leaves the board open and offers a retry", async ({ page }) => {
    await open(page);
    await newVersion(page);
    await page.evaluate(() => ((window as any).e2eDownloadError = "the download didn't match the release checksum"));
    await page.evaluate(() => (window as any).whitey.checkForUpdates(true));
    const dlg = page.locator("#dialog");
    const update = dlg.getByRole("button", { name: "Update now" });
    await update.tap();
    await expect(dlg.locator(".update-status")).toContainText("release checksum");
    await expect(dlg.locator(".update-status")).toContainText("your board is safe");
    expect((await calls(page)).some((c) => c[0] === "install")).toBe(false);
    await expect(update).toBeEnabled();
  });

  test("a Linux prerelease is never offered to a stable Android installation", async ({ page }) => {
    await open(page);
    await page.evaluate(async () => {
      (window as any).e2eFeed = { version: "0.2.0-beta.1", notes: "Linux preview" };
      await (window as any).whitey.checkForUpdates(true);
    });
    await expect(page.locator("#toast")).toContainText("Whitey is up to date");
    await expect(page.locator(".update-pill")).toBeHidden();
    expect((await calls(page)).map(c => c[0])).toEqual(["fetch"]);
  });

  test("Help explains updating on Android", async ({ page }) => {
    await open(page);
    await page.locator('[data-tour="help"]').tap();
    await page.locator("#manual .manual-search").fill("update");
    await expect(page.locator("#manual")).toContainText("opens Android's installer");
    await expect(page.locator("#manual")).toContainText("Allow from this source");
  });
});
