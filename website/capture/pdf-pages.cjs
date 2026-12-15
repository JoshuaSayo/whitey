// Render original field notes to PDF, choose two pages in Whitey and capture the actual board.
const { chromium } = require("playwright");
const path = require("node:path");
const art = require("./art.cjs");
const assert = require("node:assert/strict");

async function notes(browser) {
  const page = await browser.newPage();
  try {
    const scenes = [
      [
        "Morning light",
        art.dawn,
        "Look at the hills behind the train. The distant slopes are cooler than the trees.",
        ["#93d8ff", "#ffc292", "#79c3a8", "#528071"],
      ],
      ["Packing list", art.envelope, "Tickets, pencils, a little sketchbook.", ["#fff0ca", "#e79472"]],
      [
        "After sunset",
        art.dusk,
        "Follow the warm lights in the windows. Notice the violet shadows under the train.",
        ["#393663", "#8785c1", "#ffb18b", "#ffe597"],
      ],
    ];
    await page.setContent(
      `<style>@page{size:420px 530px;margin:0}body{margin:0;color:#272241;font-family:Arial}article{box-sizing:border-box;width:420px;height:530px;break-after:page;padding:28px;background:#fffdf8}header{display:flex;justify-content:space-between;font:700 12px Arial;letter-spacing:2px;color:#7357ae}h1{font:700 36px Georgia;margin:15px 0}svg{display:block;width:364px;height:218px;object-fit:cover}p{font:19px/1.4 Georgia;margin:20px 0}i{display:inline-block;width:74px;height:24px;border-radius:6px;margin-right:12px}</style>` +
        scenes
          .map(
            ([name, picture, description, palette], index) =>
              `<article><header>FUJI &nbsp; / &nbsp; COLOUR STUDY <span>0${index + 1}</span></header><h1>${name}</h1>${picture}<p>${description}</p>${palette.map((c) => `<i style="background:${c}"></i>`).join("")}</article>`,
          )
          .join(""),
    );
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await page.close();
  }
}

async function capture() {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const pdf = await notes(browser);
    const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(10000);
    await page.route("**/*", (r) => {
      const url = new URL(r.request().url());
      if (url.host !== "whitey.test") return r.abort();
      return r.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });
    await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
    await page.goto("http://whitey.test/");
    await page.waitForFunction(() => window.whitey?.editor);
    const file = page.waitForEvent("filechooser");
    await page.evaluate(() => window.whitey.insertPdf());
    await (await file).setFiles({ name: "Field notes.pdf", mimeType: "application/pdf", buffer: pdf });
    await page.locator('.pdf-import [data-page="3"]').click();
    await page.locator(".pdf-import select").selectOption("row");
    await page.locator(".pdf-import .primary").click();
    await page.waitForFunction(() => window.whitey.editor.items.length === 4);
    await page.evaluate(() => {
      const ed = window.whitey.editor;
      const [one, three] = ed.items.filter((i) => i.type === "image");
      ed.commit(
        [
          ...ed.items,
          {
            type: "note",
            id: "study",
            text: "Try the same view\nat blue hour.",
            x: three.x + three.w + 42,
            y: one.y + 96,
            w: 243,
            h: 152,
            color: "#ffe393",
            fontSize: 24,
            rot: 0.055,
          },
          {
            type: "note",
            id: "windows",
            text: "Keep a little gold\nfor the windows!",
            x: three.x + three.w + 36,
            y: one.y + 294,
            w: 244,
            h: 157,
            color: "#c5ebdf",
            fontSize: 23,
            rot: -0.047,
          },
          {
            type: "text",
            id: "caption",
            text: "One train, two palettes",
            x: one.x,
            y: one.y - 143,
            w: 920,
            h: 70,
            font: "caveat",
            fontSize: 55,
            color: "#6349ba",
            bold: true,
            align: "center",
          },
        ],
        "Add study notes",
        [],
      );
      ed.setView({ x: one.x - 120, y: one.y - 295, zoom: 0.875 });
    });
    await page.waitForFunction(() => document.querySelector(".save-state")?.textContent.trim() === "Saved");
    await page.evaluate(() => document.fonts.ready);
    const titles = await page.evaluate(() => window.whitey.editor.items.filter((i) => i.frame).map((f) => f.frame));
    assert.deepEqual(titles.sort(), ["Page 1", "Page 3"]);
    await page.getByText(/pages added\. Drag/).waitFor({ state: "hidden" });
    await page.screenshot({ path: path.resolve(__dirname, "../media/pdf-pages.jpg"), quality: 94 });
  } finally {
    await browser.close();
  }
}
if (require.main === module)
  capture().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
module.exports = { notes };
