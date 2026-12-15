// After npm run build, run node website/capture/point.cjs with FFmpeg on PATH.
// All footage comes from the app's presentation overlay and a disposable board.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const width = 1200, height = 750;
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
    await page.waitForFunction(n=>window.loadedImages >= n,Object.keys(board.assets).length);
    await page.waitForTimeout(3900);
    await page.keyboard.press("F5");
    const mode = page.getByLabel("Presentation pointer");
    await mode.waitFor();
    await page.waitForTimeout(400);
    const scene = () => page.evaluate(() => JSON.stringify(window.whitey.editor.items));
    const before = await scene();
    // Use a fixed 30 fps timeline even on a slow capture machine. Pointer
    // movement, spotlight falloff and fading are handled entirely by Whitey.
    const fps = 30, frames = [];
    const start = Date.now();
    await page.clock.install({ time:start });
    await page.clock.pauseAt(start+500);
    const ease = t => (1 - Math.cos(Math.PI*Math.max(0,Math.min(1,t))))/2;
    let elapsed = 0;
    for (let n=0; n<fps*10; n++) {
      if (n === 0 || n === 96 || n === 181) {
        await mode.selectOption(n === 0 ? "laser" : n === 96 ? "spot" : "ink");
        await mode.focus();
      }
      if (n < 96) {
        const a = ease((n-5)/32), b = ease((n-37)/21), theta = Math.PI*2*ease((n-58)/35);
        await page.mouse.move(147+308*a-7*b+66*Math.sin(theta),
          429-17*a-73*b-13*Math.sin(a*Math.PI)+66*(Math.cos(theta)-1));
      } else if (n < 181) {
        const t = ease((n-107)/54);
        await page.mouse.move(448+568*t,274+6*t+75*Math.sin(t*Math.PI));
      } else if (n <= 213) {
        const t = ease((n-190)/23);
        await page.mouse.move(740+131*t,586-2*t-4*Math.sin(t*Math.PI));
        if (n === 190) await page.mouse.down();
      } else if (n === 214) {
        await page.mouse.up();
        await mode.focus();
      }
      const next = Math.round((n+1)*1000/fps);
      await page.clock.runFor(next-elapsed);
      elapsed=next;
      if ([4,120,237,272,278].includes(n)) {
        assert.equal(await page.locator("#present-effects").count(), n === 278 ? 0 : 1);
      }
      const frame = await page.screenshot({type:"jpeg",quality:96});
      frames.push(frame);
      if (n === 156) fs.writeFileSync(path.join(media,"point-poster.jpg"),frame);
    }
    assert.equal(await scene(),before,"Presentation changed the original items");
    const encode = (args, input) => execFileSync(process.env.FFMPEG || "ffmpeg",
      ["-nostdin","-hide_banner","-loglevel","error","-y",...args], {input});
    const mp4 = path.join(media,"point.mp4");
    encode(["-f","image2pipe","-framerate",String(fps),"-vcodec","mjpeg","-i","pipe:0",
      "-pix_fmt","yuv420p","-c:v","libx264","-crf","18","-preset","slow","-movflags","+faststart","-an",mp4], Buffer.concat(frames));
    encode(["-i",mp4,
      "-vf","scale=in_range=full:out_range=tv,format=yuv420p","-color_range","tv",
      "-c:v","libvpx-vp9","-b:v","0","-crf","24","-g","60","-threads","2","-cpu-used","3","-an",path.join(media,"point.webm")]);
    console.log("10 seconds at 30 fps. Verified overlay removal and unchanged board items.");
  } finally { await browser.close(); }
})().catch(err=>{ console.error(err); process.exitCode=1; });
