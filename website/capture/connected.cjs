const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");

const site = process.env.SITE_URL || "http://127.0.0.1:8080/";
const lesson = JSON.parse(fs.readFileSync(path.join(__dirname, "../boards/Whitey-Night-Class.whitey"), "utf8"));
const destinations = ["source", "rings", "angle"];
assert.equal(lesson.items.length, 136);

async function checkCopy(download, frames) {
  assert.equal(download.suggestedFilename(), "Whitey-Talk-plan.whitey");
  const board = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  assert.equal(board.format, "whitey");
  assert.equal(board.version, lesson.version);
  const expected = lesson.items.filter((item) => frames.includes(item.frameId || item.id));
  assert.deepEqual(board.items.map((i) => i.id), expected.map((i) => i.id));
  assert.deepEqual(board.items.filter((i) => i.jump).map((i) => i.jump.id), frames.slice(1));
  assert.deepEqual(board.spots, lesson.spots.filter((spot) => frames.includes(spot.id.slice(5))));
  const assets = {};
  for (const original of expected) {
    const copy = board.items.find((i) => i.id === original.id);
    if (original.jump) {
      assert.equal(copy.text, original.text);
      assert.deepEqual(copy.jump, frames.includes(original.jump.id) ? original.jump : undefined);
    }
    if (original.type === "stroke") assert.deepEqual(copy, original);
    if (original.type === "image") assert.equal(copy.link, lesson.items.find((i) => i.id === "sky-136").link);
    if (original.photo || original.src) {
      const key = original.photo || original.src;
      assert.equal(copy.photo || copy.src, key);
      assets[key] = lesson.assets[key];
    }
  }
  assert.deepEqual(board.assets, assets);
}

async function sections(p, width) {
  const demo = p.locator("#sections");
  if (width === 1280) await p.getByRole("button", { name: "Reuse a section" }).click();
  else if (width === 768) await p.getByRole("combobox", { name: "Interactive demos" }).selectOption("sections");
  else await p.goto(site + "#sections");
  await demo.waitFor();
  const choices = demo.getByRole("checkbox");
  assert.equal(await choices.count(), 3);
  if (width === 390) assert.ok(await choices.first().evaluate((el) => el === document.activeElement));
  const button = demo.getByRole("button", { name: /Download/ });
  assert.equal(await p.evaluate(() => performance.getEntriesByType("resource").some((r) => r.name.endsWith(".whitey"))), false);
  for (const mask of width === 1280 ? [0, 1, 3, 2, 6, 7, 5, 4] : [0, 7]) {
    const frames = ["plan", ...destinations.filter((_, i) => mask & (1 << i))];
    for (let i = 0; i < 3; i++) {
      const check = choices.nth(i);
      if ((await check.isChecked()) !== frames.includes(destinations[i])) {
        if (width === 1280) await check.press("Space");
        else await demo.locator("label").nth(i).tap();
      }
    }
    const items = lesson.items.filter((it) => frames.includes(it.frameId || it.id)).length;
    assert.ok((await demo.locator("output").textContent()).includes(items + " of 136 items"));
    assert.ok(await demo.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    if (process.env.REVIEW_DIR && (mask === 0 || mask === 7)) {
      await demo.screenshot({ path: path.join(process.env.REVIEW_DIR, "section-" + width + "-" + mask + ".png") });
    }
    if (width === 1280 && mask === 0) {
      await p.route("**/boards/Whitey-Night-Class.whitey", (r) => r.abort(), { times: 1 });
      await button.click();
      await demo.getByRole("alert").waitFor();
      assert.ok(await button.isEnabled());
      assert.ok(await button.evaluate((el) => el === document.activeElement));
    }
    const [download] = await Promise.all([p.waitForEvent("download"), button.click()]);
    await checkCopy(download, frames);
    assert.equal(await demo.getByRole("alert").isVisible(), false);
  }
}

(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    for (const width of [1280, 768, 390, 320]) {
      const colorScheme = width === 320 || width === 768 ? "dark" : "light";
      const p = await b.newPage({ viewport: { width, height: 850 }, hasTouch: true, reducedMotion: "reduce", colorScheme });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(6500);
      await p.route("https://api.github.com/**", (r) => r.abort());
      await p.goto(site + "#connected");
      const demo = p.locator("#connected"),
        act = (id) => demo.locator('[data-do="' + id + '"]');
      await demo.waitFor();
      const find = demo.locator("input");
      await find.fill("unknown");
      assert.equal(await demo.locator(".rail-results button").count(), 0);
      await find.fill("train");
      await demo.getByRole("button", { name: "Midnight train", exact: true }).tap();
      await act("pin").tap();
      await demo.locator(".rail-photo img").evaluate((i) => i.decode());
      await act("clip").tap();
      await p.keyboard.press("Escape");
      assert.equal(await act("place").isVisible(), false);
      await act("clip").tap();
      await act("place").tap();
      const copy = demo.locator(".rail-copy");
      assert.ok((await copy.isVisible()) && (await copy.evaluate((el) => el.width > el.height * 4)));
      await act("dim").tap();
      const paper = demo.locator(".rail-ink");
      await paper.scrollIntoViewIfNeeded();
      const r = await paper.boundingBox();
      await p.mouse.move(r.x + r.width * 0.24, r.y + r.height * 0.7);
      await p.mouse.down();
      await p.mouse.move(r.x + r.width * 0.8, r.y + r.height * 0.72, { steps: 8 });
      await p.mouse.up();
      const marked = () =>
        paper.evaluate((c) =>
          c
            .getContext("2d")
            .getImageData(0, 0, c.width, c.height)
            .data.some((v) => v > 0),
        );
      assert.ok(await marked());
      await act("source").tap();
      await act("back").tap();
      assert.ok(await marked());
      await act("zoom").tap();
      await demo.locator(".rail-map button").last().tap();
      await p.keyboard.press("Escape");
      assert.ok(await marked());
      await act("undo").tap();
      assert.ok(!(await marked()));
      await act("undo").tap();
      assert.ok(!(await copy.isVisible()));
      await act("reset").tap();
      await act("close").tap();
      assert.equal(await act("reopen").evaluate((el) => el === document.activeElement), true);
      assert.ok(await demo.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      await sections(p, width);
      assert.deepEqual(errors, []);
      console.log(width, "connected boards, focus, editable sections and downloaded files passed");
      await p.close();
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
