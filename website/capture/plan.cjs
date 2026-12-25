// Capture only the production app with disposable boards. Run after npm run build.
const { chromium } = require("playwright");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({ viewport: { width: 1152, height: 720 }, reducedMotion: "reduce" });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test") return route.abort();
      return route.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });
    await page.addInitScript(() => {
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      const shape = (id, kind, x, y, w, h, color, label) => ({
        type: "shape", id, kind, x1: x, x2: x+w, y1: y, y2: y+h, color, label, width: 3, fill: true,
      });
      const frame = (id, title, x, w, order) => ({
        ...shape(id, "rect", x, 180, w, 390, "#7551c3"), fill: false, frame:title, frameOrder:order,
      });
      const step = (...args) => ({ ...shape(...args), frameId: "trip" });
      const arrow = (from, to, label) => ({
        ...step(from+to, "arrow", 190, 300, 110, 0, "#7454c3"), fill: false,
        connector: { from, to, label, route: "straight", heads: "end" },
      });
      const note = (id, text, y, color) => ({
        type:"note", frameId:"todo", id, text, x:829, y, w:232, h:145, fontSize:20, color,
      });
      localStorage.setItem("whitey.workspace", JSON.stringify({format:"whitey", version:22, view:{x:0,y:0,zoom:1}, items:[
        frame("trip", "A day in Japan", 49, 723, 1),
        frame("todo", "Travel checklist", 799, 294, 2),
        step("train", "rect", 78, 326, 144, 98, "#9b5118", "Leave Tokyo"),
        step("sky", "diamond", 315, 284, 185, 182, "#6842bb", "Clear skies?"),
        step("lake", "ellipse", 579, 215, 164, 109, "#287b67", "See Fuji"),
        step("food", "rect", 579, 429, 164, 99, "#b54064", "Try ramen"),
        arrow("train", "sky"), arrow("sky", "lake", "Yes"), arrow("sky", "food", "No"),
        note("pack", "Before the train\n☑ Buy tickets\n☐ Pack camera", 210, "#ffe398"),
        note("post", "On the way home\n☐ Send postcards\n☑ Call Yuki", 389, "#aee8d1"),
      ]}));
    });
    await page.goto("http://whitey.test");
    await page.waitForFunction(() => window.whitey?.editor.items.length === 11);
    await page.evaluate(() => { window.whitey.editor.setTool("lasso"); });
    const shot = async name => {
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(0, 0);
      await page.locator(".save-state").waitFor({state:"attached"});
      await page.waitForTimeout(420);
      await page.screenshot({ path:path.join(__dirname, "../media/plan-"+name+".jpg"), quality:92 });
    };
    await shot("frames");
    await page.keyboard.press("Control+f");
    await page.locator(".find-unchecked:not(.find-boards)").click();
    await page.locator(".find-task-list button").first().waitFor();
    await shot("tasks");
    await page.locator(".find-close").click();
    await page.evaluate(() => {
      const ed = window.whitey.editor;
      ed.setTool("lasso");
      ed.commit(ed.items.filter(it => it.id !== "todo" && it.frameId !== "todo"), "Focus on the trip");
      ed.selectExact(["trainsky"]);
    });
    await page.getByRole("button", {name:"Insert step",exact:true}).click();
    await page.getByLabel("Step text").fill("Check weather");
    await page.locator(".step-room input").check();
    await page.locator(".insert-step .primary:enabled").waitFor({ timeout: 3000 });
    await shot("insert");
    // The same trip, turned hand-drawn with the button she would use. Reloading brings the sample board back.
    await page.reload();
    await page.waitForFunction(() => window.whitey?.editor.items.length === 11);
    await page.evaluate(() => {
      const ed = window.whitey.editor;
      ed.setTool("lasso");
      ed.selectExact(ed.items.filter(it => it.frameId === "trip").map(it => it.id));
    });
    await page.locator("#contextbar").getByRole("button", { name:"Hand-drawn", exact:true }).click();
    await page.evaluate(() => window.whitey.editor.selectExact(["lake"]));
    await page.waitForFunction(() => window.whitey.editor.items.filter(it => it.sketch).length === 7);
    await shot("drawn");
    // Two tables pasted the way she would from Excel, then styled: one clean, one hand-drawn.
    await page.evaluate(() => {
      const ed = window.whitey.editor;
      ed.commit([], "Start on the tables");
      ed.setTool("lasso");
    });
    const paste = async rows => {
      await page.evaluate(text => {
        const data = new DataTransfer();
        data.setData("text/plain", text);
        document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData:data, bubbles:true, cancelable:true }));
      }, rows.map(row => row.join("\t")).join("\n"));
      await page.waitForFunction(() => window.whitey.editor.selectedTable());
    };
    const style = (x, y, color, cols, fills) => page.evaluate(({ x, y, color, cols, fills }) => {
      const ed = window.whitey.editor, t = ed.selectedTable();
      const next = { ...t, color, fontSize:22, cols, w:cols.reduce((a, b) => a + b), header:true, cells:t.cells.map((cells, row) => cells.map((c, col) => {
        const fill = fills[row + "," + col];
        return { ...c, ...(fill ? { fill } : {}), ...(col === cols.length - 1 ? { align:"right" } : {}) };
      })) };
      const fitted = ed.refitTable(next, t);
      ed.patchItem(t.id, () => ({ ...fitted, x, y }), "Style the table");
    }, { x, y, color, cols, fills });
    await paste([["Day","Plan","Bring","Cost in ¥"],["Friday","Night train to Kyoto","Tickets, neck pillow","13,900"],["Saturday","Temples in the morning, then tea by the river","Comfortable shoes","2,400"],["Sunday","Sketch at the market and take the train home","Sketchbook, pens","14,600"]]);
    await style(96, 160, "#7551c3", [140, 440, 240, 140], { "1,0":"#ffe398", "2,0":"#aee8d1", "3,0":"#cfe4ff" });
    // The Table menu adds up the costs.
    await page.evaluate(() => { const ed = window.whitey.editor; ed.setTableCell({ id:ed.selectedTable().id, row:1, col:3 }); });
    await page.locator("#contextbar").getByRole("button", { name:"Table", exact:true }).click();
    await page.getByRole("group", { name:"Math for this column" }).getByRole("button", { name:"Total", exact:true }).click();
    await paste([["Pack","Who","Done"],["Camera and charger","Yuki","Yes"],["Snacks for the train","Ren","Not yet"]]);
    await style(276, 505, "#287b67", [320, 130, 150], { "1,2":"#aee8d1", "2,2":"#ffd6bf" });
    await page.locator("#contextbar").getByRole("button", { name:"Hand-drawn", exact:true }).click();
    await page.evaluate(() => { const ed = window.whitey.editor; ed.selectExact([]); ed.setTool("pen"); });
    await shot("table");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
