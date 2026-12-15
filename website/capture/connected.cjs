const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    for (const width of [1280, 768, 390, 320]) {
      const p = await b.newPage({ viewport: { width, height: 850 }, hasTouch: true, reducedMotion: "reduce" });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(6500);
      await p.route("https://api.github.com/**", (r) => r.abort());
      await p.goto((process.env.SITE_URL || "http://127.0.0.1:8080/") + "#connected");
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
      assert.deepEqual(errors, []);
      console.log(width, "search, pin, clip, ink, source, Back, zoom, Escape, undo and focus passed");
      await p.close();
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
