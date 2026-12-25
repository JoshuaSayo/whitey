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
      localStorage.setItem("whitey.e2e.ink", JSON.stringify({ texts: {} }));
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
    // Three prices written with the pen. Browsers have no handwriting reader, so the app's test stand-in gives the answers.
    await page.evaluate(() => { const ed = window.whitey.editor; ed.commit([], "Start on the pen numbers"); ed.setTool("lasso"); });
    await paste([["Train snacks","Cost in ¥"],["Rice balls",""],["Green tea",""],["Melon bread",""],["Total","=SUM(B2:B4)"]]);
    await style(316, 170, "#7551c3", [270, 250], { "1,0":"#ffe398", "2,0":"#aee8d1", "3,0":"#cfe4ff" });
    await page.evaluate(() => { const ed = window.whitey.editor, t = ed.selectedTable();
      ed.commit([{ ...t, rows:t.rows.map(() => 72), h:360, cells:t.cells.map(r => r.map(({ align, ...c }) => c)) }], "Room to write", []);
      ed.setTool("pen"); });
    const digits = {
      0:[[[.34,.02],[.1,.2],[.03,.6],[.2,.97],[.47,.88],[.6,.45],[.48,.08],[.3,.03]]],
      1:[[[.32,.02],[.27,.5],[.22,1]]],
      2:[[[.05,.22],[.2,.03],[.46,.05],[.54,.27],[.34,.6],[.03,.96],[.3,.92],[.62,.97]]],
      3:[[[.08,.1],[.34,.01],[.53,.18],[.42,.4],[.22,.46],[.47,.52],[.56,.75],[.36,.98],[.03,.9]]],
      4:[[[.36,.02],[.2,.32],[.04,.6],[.3,.6],[.66,.56]],[[.5,.32],[.46,.65],[.42,1.02]]],
      5:[[[.17,.05],[.1,.42],[.36,.37],[.57,.6],[.44,.92],[.05,.93]],[[.17,.05],[.36,.05],[.58,.01]]],
      8:[[[.5,.12],[.25,.02],[.1,.2],[.3,.44],[.5,.72],[.3,.98],[.07,.78],[.3,.47],[.52,.2],[.45,.08]]],
    };
    const texts = {};
    for (const [row, number] of ["340", "150", "280"].entries()) {
      let x = 612;
      for (const [n, digit] of [...number].entries()) {
        for (const [part, points] of digits[digit].entries()) {
          const at = i => points[Math.max(0, Math.min(points.length - 1, i))];
          for (let i = 0; i < points.length - 1; i++) for (let k = i ? 1 : 0; k <= 8; k++) {
            // A smooth curve through the points.
            const u = k / 8, [p, q, r, s] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
            const c = d => (2*q[d] + (r[d]-p[d])*u + (2*p[d]-5*q[d]+4*r[d]-s[d])*u*u + (3*q[d]-p[d]-3*r[d]+s[d])*u*u*u) / 2;
            await page.mouse.move(x + c(0) * 42, 170 + 72 * (row + 1) + 15 + c(1) * 42);
            if (!i && !k) await page.mouse.down();
          }
          await page.mouse.up();
          texts[await page.evaluate(() => window.whitey.editor.items.at(-1).id)] = n || part ? "" : number;
        }
        x += 38;
      }
    }
    await page.evaluate(texts => localStorage.setItem("whitey.e2e.ink", JSON.stringify({ texts })), texts);
    await page.getByRole("button", { name:"Put 340 · 150 · 280 in table" }).waitFor({ timeout:5000 });
    await shot("pen");
    // An original drawing in Excalidraw's file format, opened the way a visitor would.
    const base = { angle:0, strokeColor:"#1e1e1e", backgroundColor:"transparent", fillStyle:"solid", strokeWidth:2, strokeStyle:"solid", roughness:1, opacity:100, groupIds:[], roundness:null };
    const elements = [];
    const add = (type, x, y, width, height, more = {}) => elements.push({ ...base, type, id:"e" + elements.length, seed:elements.length * 97 + 11, x, y, width, height, ...more });
    const outline = (x, y, points, color, more = {}) => add("line", x, y, 0, 0, { points:[...points, points[0]], backgroundColor:color, roundness:{ type:2 }, ...more });
    const box = (x, y, w, h, color, text, more = {}) => {
      const id = "e" + elements.length;
      add("rectangle", x, y, w, h, { backgroundColor:color, roundness:{ type:3 }, ...more });
      add("text", x + 20, y + h / 2 - 12, w - 40, 25, { text, originalText:text, fontSize:24, fontFamily:5, textAlign:"center", verticalAlign:"middle", containerId:id });
      return id;
    };
    const arrow = (x, y, w, from, to) => add("arrow", x, y, w, 0, { points:[[0,0],[w,0]], endArrowhead:"arrow", startBinding:{ elementId:from }, endBinding:{ elementId:to } });
    add("ellipse", 800, 10, 110, 110, { backgroundColor:"#ffc9c9", strokeColor:"#e03131" });
    outline(230, 330, [[0,0],[130,-90],[230,-230],[290,-280],[360,-275],[420,-220],[530,-85],[680,0]], "#a5d8ff", { roundness:null });
    outline(460, 100, [[0,0],[60,-50],[130,-45],[190,10],[150,45],[120,20],[85,60],[55,22],[20,45]], "#ffffff", { roundness:null });
    outline(70, 120, [[0,30],[30,0],[70,5],[105,-15],[140,10],[180,30],[140,50],[40,50]], "#e7f5ff");
    outline(900, 190, [[0,30],[30,0],[70,5],[105,-15],[140,10],[180,30],[140,50],[40,50]], "#e7f5ff");
    add("rectangle", 90, 330, 900, 14, { backgroundColor:"#b2f2bb", strokeColor:"#2f9e44" });
    for (const [n, x] of [170, 390, 610].entries()) {
      add("rectangle", x, 252, 205, 66, { backgroundColor:n === 2 ? "#ffd43b" : "#ffec99", roundness:{ type:3 } });
      for (let i = 0; i < 4; i++) add("rectangle", x + 16 + i * 46, 266, 32, 24, { backgroundColor:"#d0ebff", strokeWidth:1 });
      for (const w of [30, 150]) add("ellipse", x + w, 308, 24, 24, { backgroundColor:"#495057" });
    }
    const a = box(110, 400, 220, 84, "#d0bfff", "Catch the 9:00");
    const b = box(430, 400, 220, 84, "#ffd8a8", "Lunch by the lake", { fillStyle:"hachure" });
    const c = box(750, 400, 220, 84, "#b2f2bb", "Home by dinner");
    arrow(330, 442, 100, a, b);
    arrow(650, 442, 100, b, c);
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), page.evaluate(() => void window.whitey.openBoard())]);
    await picker.setFiles({ name:"Day at Mount Fuji.excalidraw", mimeType:"application/json", buffer:Buffer.from(JSON.stringify({ type:"excalidraw", version:2, elements, appState:{ viewBackgroundColor:"#ffffff" }, files:{} })) });
    await page.getByRole("tab", { name:"Day at Mount Fuji" }).waitFor();
    await page.locator(".toast-msg").first().waitFor({ state:"hidden" }).catch(() => {});
    await shot("excalidraw");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
