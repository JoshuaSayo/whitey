// After npm run build, run node website/capture/edge.cjs to refresh the actual app screenshot.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const width = 1152, height = 720;
const media = path.resolve(__dirname, "../media");
const board = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../boards/mood.whitey"), "utf8"));
(async () => {
  const browser = await chromium.launch({ channel:process.env.PW_CHANNEL });
  try {
    const page = await browser.newPage({viewport:{width,height}});
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.host !== "whitey.test" || !/^\/(?:assets\/[\w.\-]+)?$/.test(url.pathname)) return route.abort();
      return route.fulfill({ path: path.resolve("dist", url.pathname.slice(1) || "index.html") });
    });
    const [night, day] = board.items.filter(i=>i.type==="image");
    const text=(id,x,y,w,s,fontSize=32,color="#443350")=>({
      id,type:"text",x,y,w,h:fontSize*1.4,text:s,fontSize,color,font:"caveat",bold:true,align:"center"
    });
    const note=(id,x,y,w,h,color,s,rot=0)=>({id,type:"note",x,y,w,h,color,text:s,fontSize:21,rot});
    board.version=17;
    board.items=[
      {type:"stroke",id:"marker",width:25,color:"#ffcf44",pressure:false,highlight:true,points:[78,201,1,235,200,1,410,195,1]},
      text("title",40,133,410,"A day at Fuji",49),
      {...note("pack",61,260,302,217,"#ffeb9f","Before the train\n☑ Buy tickets\n☑ Charge camera\n☐ Bring a snack\n☐ Pack a sketchbook",-.044),sticker:"cat"},
      {...note("plan",435,186,298,340,"#ffc9c4","Peach light on the snow.\nViolet shadows.\nSketch the first train!",.048),photo:day.src},
      text("caption",70,535,338,"next stop, the lake!",33,"#6744b8"),
      ...["#fea475","#ffcf63","#9ad8ec","#8787cf","#3b645d"].map((color,i)=>({
        type:"stroke",id:"tone"+i,width:30,color,pressure:false,points:[469+i*52,577,1,485+i*52,575,1]
      })),
      {...note("aside",90,870,250,175,"#e4dafb","Try drawing the sky in indigo.",0),edge:"right",hidden:true,sticker:"cat"},
      {...night,x:480,y:780,edge:"right",hidden:true,sticker:"fuji"},
    ];
    await page.addInitScript(({assets,...data}) => {
      const db = indexedDB.open("whitey-assets",1);
      db.onupgradeneeded = () => {
        const store = db.result.createObjectStore("assets");
        for (const [key,b64] of Object.entries(assets)) store.put(Uint8Array.from(atob(b64),s=>s.charCodeAt(0)),key);
      };
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      const seen = new Set();
      CanvasRenderingContext2D.prototype.drawImage = function(image,...args) {
        if (image instanceof HTMLImageElement || image instanceof ImageBitmap) seen.add(image);
        window.loadedImages = seen.size;
        return draw.call(this,image,...args);
      };
      localStorage.setItem("whitey.settings", JSON.stringify({tourDone:true}));
      localStorage.setItem("whitey.workspace", JSON.stringify(data));
    },board);
    await page.goto("http://whitey.test/");
    await page.waitForFunction(count => window.whitey?.editor.items.length === count, board.items.length);
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.edge-tab[data-mark="fuji"]').click();
    await page.getByRole("button",{name:"Keep open"}).click();
    await page.locator(".edge-peek canvas").waitFor();
    await page.waitForFunction(()=>window.loadedImages>=2);
    await page.mouse.move(0,0);
    await page.waitForTimeout(600);
    assert.equal(await page.locator(".edge-tab").count(),2);
    await page.screenshot({path:path.join(media,"edge-notes.jpg"),quality:94});
  } finally { await browser.close(); }
})().catch(err=>{ console.error(err); process.exitCode=1; });
