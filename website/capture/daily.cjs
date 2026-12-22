// Production editor, public board, no user profile or network. Run after npm run build.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const dir = path.resolve("dist");
const board = fs.readFileSync("website/boards/Whitey-Night-Class.whitey", "utf8");

async function captureFrameCheck(p) {
  await p.setViewportSize({ width: 1136, height: 720 });
  // In this disposable copy, two lines of the ring belong to the board. One star crosses the page edge.
  await p.evaluate(() => {
    const ed = whitey.editor;
    ed.setTool("lasso");
    ed.fitToContent();
    ed.commit(ed.items.map(item => {
      if (item.id === "sky-45" || item.id === "sky-46") return { ...item, frameId: undefined };
      if (item.id === "sky-54") return { ...item, points: item.points.map((n, i) => i % 3 ? n : n + 170) };
      return item;
    }), "Prepare the Saturn exercise", ["rings"]);
  });
  await p.locator(".save-state").filter({ hasText: /Saved/ }).waitFor();
  await p.getByRole("button", { name: "Board tools", exact: true }).click();
  await p.getByRole("button", { name: "Check frame contents", exact: true }).click();
  const review = p.locator(".frame-contents");
  await review.getByText("31 attached · 31 in PDF").waitFor();
  await review.getByText(/1 may be clipped/).waitFor();
  await review.getByText(/0 of 2 chosen/).waitFor();
  await review.getByLabel("Select all loose ink").check();
  await review.getByText("33 attached · 33 in PDF").waitFor();
  await review.getByLabel("Select all loose ink").uncheck();
  await review.getByText("31 attached · 31 in PDF").waitFor();
  await p.locator(".toast-msg").waitFor({ state: "hidden" });
  await p.mouse.move(10, 10);
  await p.screenshot({ path: "website/media/frame-contents.png", animations: "disabled" });
}

async function capture(browser, phone) {
  const p = await browser.newPage({
    viewport: phone ? { width: 360, height: 716 } : { width: 1440, height: 900 },
    deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, reducedMotion: "reduce",
  });
  await p.route("**/*", route => {
    const u = new URL(route.request().url());
    const file = path.resolve(dir, u.pathname.slice(1) || "index.html");
    if (u.host !== "whitey.test" || !file.startsWith(dir + path.sep)) return route.abort();
    return route.fulfill({ path: file });
  });
  await p.addInitScript(mobile => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
  }, phone);
  await p.goto("https://whitey.test/");
  await p.waitForFunction(() => window.whitey?.editor);
  assert.ok(await p.evaluate(json => whitey.openBoardJson({ name: "Night Class.whitey" }, json), board));
  await p.evaluate(mobile => {
    const ed = whitey.editor;
    ed.setTool("lasso");
    ed.setView(mobile ? { x: -32, y: -495, zoom: 0.285 } : { x: -305, y: -719, zoom: 0.31 });
    if (mobile) ed.select(["sky-45"]);
  }, phone);
  await p.evaluate(() => document.fonts.ready);
  await p.locator(".toast-msg").waitFor({ state: "hidden" });
  await p.locator(".save-state").filter({ hasText: /Saved/ }).waitFor();
  if (phone) {
    const tools = await p.locator(".dock-scroll").evaluate(row => {
      const r = row.getBoundingClientRect();
      return Array.from(row.querySelectorAll("button")).filter(b => {
        const rect = b.getBoundingClientRect();
        return rect.left >= r.left - 1 && rect.right <= r.right + 1;
      }).map(b => b.ariaLabel);
    });
    assert.deepEqual(tools, ["Board tools", "Make it text", "Turn into shape"]);
    await p.screenshot({ path: "website/media/selection-phone.png" });
    await p.evaluate(() => {
      const ed = whitey.editor;
      ed.clearSelection();
      ed.fitToContent();
    });
  }
  await p.waitForFunction(() => document.querySelectorAll(".semantic-titles button").length === 6);
  await p.locator(".save-state").filter({ hasText: /Saved/ }).waitFor();
  const labels = p.locator(".semantic-titles span");
  assert.ok(await labels.evaluateAll(es => es.every(e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1)));
  if (phone) await p.screenshot({ path: "website/media/frame-titles-phone.png" });
  else await p.screenshot({ path: "website/media/frame-titles.jpg", quality: 93 });
  if (phone) {
    await p.setViewportSize({ width: 360, height: 820 });
    await p.evaluate(() => {
      whitey.editor.setView({ x: -150, y: -430, zoom: 0.24 });
    });
    await p.getByRole("button", { name: "Menu", exact: true }).tap();
    await p.locator(".main-menu").getByText("View & layers").tap();
    await p.locator(".popover").getByText("View layers").tap();
    const panel = p.locator("#layers");
    await panel.getByRole("button", { name: "Find layers" }).tap();
    await panel.getByLabel("Layer frame").selectOption({ label: "Talk plan" });
    await panel.getByLabel("Layer type").selectOption({ label: "Notes" });
    await panel.getByRole("button", { name: "Select multiple" }).tap();
    for (const title of ["Note: Find a view", "Note: Draw the rings"]) {
      await panel.locator(".layer-name").filter({ hasText: title }).tap();
    }
    await panel.getByText("2 selected").waitFor();
    await panel.getByRole("button", { name: "Group", exact: true }).waitFor();
    await panel.getByRole("button", { name: "Move", exact: true }).waitFor();
    const list = panel.getByRole("listbox");
    assert.equal(await list.getByRole("option").count(), 3);
    const selected = list.getByRole("option", { selected: true });
    assert.equal(await selected.count(), 2);
    await panel.getByText("Note: Give the talk", { exact: true }).waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "website/media/layers-phone.png", animations: "disabled" });
  } else {
    await captureFrameCheck(p);
  }
  await p.close();
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
  try {
    await capture(browser, true);
    await capture(browser, false);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
