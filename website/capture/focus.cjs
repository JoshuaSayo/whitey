// The focus scene is a local illustration. No boards or assets get uploaded.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const site = process.env.SITE_URL || "http://127.0.0.1:8080/";

async function checkFocus(browser) {
  for (const width of [1280, 320, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 800 }, hasTouch: true,
      reducedMotion: "reduce", colorScheme: width === 390 ? "dark" : "light",
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await require("./preview.cjs")(page);
    await page.goto(site + "#frame-focus");
    const demo = page.locator("#frame-focus");
    const button = name => demo.getByRole("button", { name, exact: true });
    const sky = demo.locator(".focus-sky");
    const ink = sky.locator(".focus-ink path");
    const outside = demo.locator(".focus-neighbours");
    const shot = async (name) => {
      if (process.env.REVIEW_DIR) await demo.screenshot({ path: path.join(process.env.REVIEW_DIR, name + "-" + width + ".png") });
    };
    await demo.waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await button("Focus").isEnabled());
    assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true);
    const rest = await outside.innerHTML();
    await shot("board");
    await sky.tap();
    assert.equal(await ink.count(), 0, "Overview leaves the board untouched");
    const title = button("Draw the rings");
    if (width === 1280) await title.dblclick();
    else if (width === 320) { await title.tap(); await title.tap(); }
    else await button("Focus").tap();
    await button("Done").waitFor();
    assert.ok(await outside.evaluate(el => Number(getComputedStyle(el).opacity) < 0.5));
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    await sky.tap();
    assert.equal(await ink.count(), 1);
    await page.keyboard.press("Control+z");
    assert.equal(await ink.count(), 0);
    await page.keyboard.press("Control+Shift+z");
    assert.equal(await ink.count(), 1);
    await button("Undo drawing").click();
    const box = await sky.boundingBox();
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 12, box.y + box.height / 3, { steps: 8 });
    await page.mouse.up();
    assert.equal(await ink.count(), 1);
    await button("Undo drawing").click();
    assert.equal(await ink.count(), 0);
    await button("Redo drawing").click();
    assert.equal(await ink.count(), 1);
    await button("Undo drawing").click();
    await button("Add rings").press("Enter");
    assert.equal(await ink.count(), 1);
    assert.ok(await button("Redo drawing").isDisabled());
    await shot("rings");
    await page.keyboard.press("Escape");
    await button("Focus").waitFor();
    assert.ok(await button("Focus").evaluate(el => el === document.activeElement));
    assert.equal(await outside.evaluate(el => getComputedStyle(el).opacity), "1");
    assert.equal(await outside.innerHTML(), rest);
    assert.equal(await ink.count(), 1);
    await button("Focus").press("Enter");
    await page.mouse.move(box.x + 15, box.y + 15);
    await page.mouse.down();
    await page.keyboard.press("Escape");
    await page.mouse.up();
    assert.equal(await ink.count(), 1, "Leaving mid-stroke discards only the unfinished mark");
    await button("Focus").press("Enter");
    await button("Done").tap();
    assert.equal(await ink.count(), 1);
    await page.reload();
    await demo.waitFor();
    assert.equal(await ink.count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Frame Focus passed: double tap, drawing, undo/redo, keyboard, night and 320 px");
}

module.exports = checkFocus;
if (require.main === module) (async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try { await checkFocus(browser); } finally { await browser.close(); }
})();
