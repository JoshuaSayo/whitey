// Exercise the actual scroll, SVG pen location, pause and fallback behavior.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const site = process.env.SITE_URL || "http://127.0.0.1:8080/";

(async () => {
  const browser = await chromium.launch({channel:process.env.PW_CHANNEL});
  try {
    for (const width of [1280,390]) {
      const page = await browser.newPage({viewport:{width,height:780},reducedMotion:"no-preference"});
      const errors = [];
      page.on("pageerror", error=>errors.push(error.message));
      await page.route("https://api.github.com/**",route=>route.abort());
      page.setDefaultTimeout(6500);
      const visit = selector=>page.locator(selector).evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      const settled = selector=>page.waitForFunction(s=>{
        const el = document.querySelector(s);
        return !el.matches(".inking,.ink-wait") && !el.querySelector(".ink-draft, .ink-nib, mask[id^='brush-']") &&
          getComputedStyle(el).opacity === "1";
      }, selector);
      const drawing = selector=>page.waitForFunction(s=>document.querySelector(s)?.querySelector(".ink-nib[transform]"),selector);
      await page.goto(site,{waitUntil:"domcontentloaded"});
      await settled(".ridge");
      await settled(".railway > g");
      assert.deepEqual(errors,[]);
      for (const sel of [".pointer-cat svg",".sketch",".peeker",".retreat svg"]) {
        await visit(sel);
        await drawing(sel);
        // Compare the pen and the exposed end of the stroke in screen space.
        const drift = await page.locator(sel).evaluate(async el=>{
          const distances = [];
          for (let i=0;i<12;i++) {
            await new Promise(requestAnimationFrame);
            const nib = el.querySelector(".ink-nib");
            if (!nib || Number(nib.getAttribute("opacity")) < .25) continue;
            const stroke = [...el.querySelectorAll(".ink-draft path")].find(path=>Number(path.getAttribute("stroke-dashoffset"))>0);
            if (!stroke) continue;
            const t = 1-Number(stroke.getAttribute("stroke-dashoffset"));
            const end = stroke.getPointAtLength(t*stroke.getTotalLength()).matrixTransform(stroke.getScreenCTM());
            const pen = new DOMPoint().matrixTransform(nib.getScreenCTM());
            distances.push(Math.hypot(end.x-pen.x,end.y-pen.y));
          }
          return distances;
        });
        assert.ok(drift.length && drift.every(n=>n<1),sel+" marker drift "+drift);
        if (sel === ".sketch") {
          // Activate the header control without scrolling the illustration out of view.
          await page.evaluate(()=>document.querySelector(".motion").click());
          const position = ()=>page.locator(".sketch .ink-nib").getAttribute("transform");
          const before = await position();
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          assert.equal(await position(),before);
          await page.evaluate(()=>document.querySelector(".motion").click());
        }
        await settled(sel);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      await visit(".sketch");
      assert.equal(await page.locator(".sketch").evaluate(el=>el.matches(".ink-wait,.inking")),false);
      await visit(".bye");
      await drawing(".bye");
      await page.emulateMedia({reducedMotion:"reduce"});
      await settled(".bye");
      assert.equal(await page.locator(".inking,.ink-draft,.ink-nib").count(),0);
      assert.ok(await page.locator(".foothills").evaluate(el=>getComputedStyle(el).opacity==="1"));
      assert.deepEqual(errors,[]);
      await page.close();
      console.log("Marker alignment, scroll, pause, completion and reduced motion passed at "+width);
    }
  } finally { await browser.close(); }
})();
