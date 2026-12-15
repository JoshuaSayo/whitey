// Capture and download the actual exported file. Run after npm run build.
const { chromium } = require("playwright");
const { notes } = require("./pdf-pages.cjs");
const path = require("node:path");
const assert = require("node:assert/strict");
async function study(browser, width = 1280, height = 820) {
  const bytes = await notes(browser);
  const p = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce", hasTouch: width <= 640 });
  p.setDefaultTimeout(10000);
  await p.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.host !== "whitey.test") return r.abort();
    return r.fulfill({ path: path.resolve("dist", u.pathname.slice(1) || "index.html") });
  });
  await p.addInitScript(() => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    if (innerWidth <= 640) localStorage.setItem("whitey.e2e.mobile", "1");
  });
  await p.goto("http://whitey.test/");
  await p.waitForFunction(() => window.whitey?.editor);
  const fc = p.waitForEvent("filechooser");
  await p.evaluate(() => window.whitey.insertPdf());
  await (await fc).setFiles({ name: "Field notes.pdf", mimeType: "application/pdf", buffer: bytes });
  const d = p.locator(".pdf-import");
  await d.locator('[data-page="3"]').click();
  await d.locator(".primary").click();
  await p.waitForFunction(() => window.whitey.editor.items.length === 4);
  await p.evaluate(() => window.whitey.reviewPages());
  await p.locator(".page-pdf").getByText("Select all").click();
  await p.locator(".page-pdf .page-thumb canvas").last().waitFor();
  return p;
}

async function trace(p, points) {
  const [x, y, z] = await p.evaluate(() => {
    const ed = window.whitey.editor,
      im = ed.items.find((i) => i.frameId === ed.annotationFrame && i.type === "image");
    return [(im.x - ed.view.x) * ed.view.zoom, (im.y - ed.view.y) * ed.view.zoom, ed.view.zoom];
  });
  for (const [i, [u, v]] of points.entries()) {
    await p.mouse.move(x + u * z, y + v * z, { steps: i === 0 ? 1 : 4 });
    if (!i) await p.mouse.down();
  }
  await p.mouse.up();
}

async function capture() {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const p = await study(browser);
    await p.getByLabel("Mark up Page 1", { exact: true }).click();
    const circle = (x, y, w, h) =>
      Array.from({ length: 17 }, (_, i) => [
        x + w * Math.cos((i * Math.PI) / 8),
        y + h * Math.sin((i * Math.PI) / 8),
      ]);
    await trace(p, [
      [176, 389],
      [232, 389],
      [286, 389],
      [340, 388],
    ]);
    await p.keyboard.press("p");
    await p.evaluate(() => window.whitey.editor.setColor("#d33c67"));
    await p.waitForFunction(
      () =>
        document.querySelector("#toolbar").getBoundingClientRect().bottom <
        document.querySelector(".page-review").getBoundingClientRect().top,
    );
    await trace(p, circle(302, 170, 40, 39));
    await p.locator(".page-review").getByLabel("Next page").click();
    await trace(p, circle(150, 266, 64, 20));
    await trace(p, [
      [237, 214],
      [219, 223],
      [202, 241],
      [200, 248],
    ]);
    await trace(p, [
      [199, 235],
      [199, 249],
      [212, 245],
    ]);
    await p.evaluate(() => window.whitey.editor.setTool("highlighter"));
    await trace(p, [
      [126, 354],
      [164, 355],
      [191, 354],
      [208, 355],
    ]);
    await p.mouse.move(26, 370);
    await p.getByText(/pages added\. Drag/).waitFor({ state: "hidden" });
    await p.waitForFunction(() => document.querySelector(".save-state")?.textContent.trim() === "Saved");
    const dest = (name) => path.resolve(__dirname, "../media/" + name);
    await p.screenshot({ path: dest("mark-pages.jpg"), quality: 94 });
    await p.getByLabel("Choose PDF pages", { exact: true }).click();
    await p.getByLabel("Move Page 3 earlier").click();
    assert.equal(await p.locator(".page-pdf input:checked").count(), 2);
    const download = p.waitForEvent("download");
    await p.locator(".page-pdf .primary").click();
    await (await download).saveAs(dest("fuji-study.pdf"));
  } finally {
    await browser.close();
  }
}
if (require.main === module)
  capture().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
module.exports = { study };
