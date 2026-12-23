// Use the built app with the site's own disposable board examples.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { chromium } = require("playwright");
const width = 1160,
  height = 780;
const media = path.resolve(__dirname, "../media");
const board = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../boards/mood.whitey"), "utf8"));
(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test" || !/^\/(?:assets\/[\w.\-]+)?$/.test(url.pathname)) return route.abort();
      return route.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });

    const references = ["novel", "character", "travel", "comic"].map((k, i) => ({
      id: k,
      name: ["Last train home", "Nami’s character sheet", "Two days in Tokyo", "Chapter 3"][i],
      image: fs.readFileSync(path.resolve(__dirname, "../boards/" + k + ".webp")).toString("base64"),
    }));
    await page.addInitScript(
      async ({ board, refs }) => {
        const save = (k, v) => localStorage.setItem("whitey." + k, JSON.stringify(v));
        const tabs = [{ id: "main", name: "Fuji · colour studies" }];
        const { assets, ...doc } = board;
        const db = indexedDB.open("whitey-assets", 1);
        db.onupgradeneeded = () => {
          const store = db.result.createObjectStore("assets");
          for (const [key, b64] of Object.entries(assets))
            store.put(
              Uint8Array.from(atob(b64), (s) => s.charCodeAt(0)),
              key,
            );
        };
        const labels = {
          main: { collection: "Research" },
          novel: { star: true, collection: "Last train" },
          character: { star: true, collection: "Last train" },
          comic: { collection: "Last train" },
        };
        save("settings", {
          tourDone: true,
          boardLabels: labels,
          boardsPanel: { open: true, expanded: ["/Last train", "/Research"] },
        });
        doc.version = 18;
        doc.spots[0].name = "Mt. Fuji at dusk";
        doc.spots[1].name = "Morning train";
        save("workspace", doc);
        refs.forEach(({ id, name }, i) => {
          tabs.push({ id, name });
          const note = {
            id: "ns" + i,
            type: "note",
            x: 236,
            y: 255,
            w: 220,
            h: 145,
            color: "#ffeaa8",
            fontSize: 17,
            text: [
              "The station at sunset",
              "Match the scarf to the sky",
              "First train to the lake",
              "Check the light in panel three",
            ][i],
            jump: { kind: "spot", id: doc.spots[i < 2 ? 0 : 1].id, board: "main" },
          };
          save("board." + id, { format: "whitey", version: 19, items: [note], view: { x: 0, y: 0, zoom: 1 } });
        });
        save("tabs", { version: 1, tabs, active: "main", closed: [] });
      },
      { board, refs: references },
    );
    await page.goto("http://whitey.test/");
    await page.waitForFunction(() => window.whitey?.editor?.items.length === 15);
    await page.evaluate(async (refs) => {
      const a = window.whitey;
      for (const t of refs) {
        const im = new Image();
        im.src = "data:image/webp;base64," + t.image;
        await im.decode();
        const canvas = document.createElement("canvas");
        canvas.width = 192;
        canvas.height = 128;
        canvas.getContext("2d").drawImage(im, 0, 0, 192, 128);
        a.tabs = {
          ...a.tabs,
          tabs: a.tabs.tabs.map((v) => (v.id === t.id ? { ...v, thumb: canvas.toDataURL("image/jpeg", 0.85) } : v)),
        };
      }
      await document.fonts.ready;
    }, references);
    await page.waitForTimeout(1200);
    // The sample board is in an older format, so the app says it was upgraded.
    await page.addStyleTag({ content: "#toast { display: none !important; }" });
    await page.evaluate(() => window.whitey.boardsPanel.refresh());
    assert.equal(await page.locator("#boards-panel .bp-board:not(.star)").count(), 5);
    const capture = async (name) => {
      await page.waitForTimeout(320);
      await page.screenshot({ type: "jpeg", path: path.join(media, name + ".jpg"), quality: 93 });
    };
    await capture("library");
    await page.evaluate(() => {
      window.whitey.toggleBoards();
      window.whitey.backlinks();
    });
    await page.waitForFunction(() => document.querySelectorAll(".backlinks .scope-hit").length === 4);
    await capture("backlinks");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
