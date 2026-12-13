// Check distance-based pen travel and the paper-plane link against the local preview.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const site = process.env.SITE_URL || "http://127.0.0.1:8080/";

(async () => {
  const browser = await chromium.launch({channel:process.env.PW_CHANNEL});
  try {
    for (const width of [1280,390]) {
      const page = await browser.newPage({viewport:{width,height:780},hasTouch:width<500,reducedMotion:"no-preference"});
      const errors = [];
      page.on("pageerror", error=>errors.push(error.message));
      await page.route("https://api.github.com/**",route=>route.abort());
      page.setDefaultTimeout(6500);
      const settled = selector=>page.waitForFunction(s=>{
        const el = document.querySelector(s);
        return !el.matches(".inking,.ink-wait") && !el.querySelector(".ink-draft, .ink-nib, mask[id^='brush-']") &&
          getComputedStyle(el).opacity === "1";
      }, selector);
      const move = (selector,distance)=>page.locator(selector).evaluate(async (el,d)=>{
        scrollBy({top:el.getBoundingClientRect().top-innerHeight+d,behavior:"instant"});
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      },distance);
      await page.goto(site,{waitUntil:"domcontentloaded"});
      const back = page.getByRole("link",{name:"Back to top",exact:true});
      assert.equal(await back.isVisible(),false);
      await settled(".ridge");
      await settled(".railway > g");
      await page.evaluate(()=>document.fonts.ready);
      for (const sel of [".pointer-cat svg",".sketch",".peeker",".retreat svg"]) {
        // The same scroll position must give the same line, including after reversal.
        const sample = ()=>page.locator(sel).evaluate(el=>{
          const nib = el.querySelector(".ink-nib");
          const paths = [...el.querySelectorAll(".ink-draft path")];
          const fractions = paths.map(path=>1-Number(path.getAttribute("stroke-dashoffset")));
          const sizes = paths.map(path=>path.getTotalLength());
          const i = fractions.findIndex(t=>t>0 && t<1);
          const end = paths[i].getPointAtLength(fractions[i]*sizes[i]).matrixTransform(paths[i].getScreenCTM());
          const pen = new DOMPoint().matrixTransform(nib.getScreenCTM());
          return {
            total:sizes.reduce((sum,n,j)=>sum+n*fractions[j],0)/sizes.reduce((a,b)=>a+b),
            drift:Math.hypot(end.x-pen.x,end.y-pen.y),
            transform:nib.getAttribute("transform"),
            paint:el.querySelector("mask path").getAttribute("stroke-dashoffset")
          };
        });
        await move(sel,45);
        await page.locator(sel+" .ink-nib[transform]").waitFor({state:"attached"});
        const start = await sample();
        await page.waitForTimeout(260);
        assert.deepEqual(await sample(),start,sel+" moved at rest");
        await move(sel,75);
        const slow = await sample();
        await move(sel,195);
        const fast = await sample();
        assert.ok(slow.total > start.total);
        const ratio = (fast.total-slow.total)/(slow.total-start.total);
        assert.ok(Math.abs(ratio-4)<.1,sel+" distance ratio "+ratio);
        await move(sel,75);
        const reversed = await sample();
        assert.ok(Math.abs(slow.total-reversed.total)<.002,sel+" reversal");
        for (const point of [start,slow,fast,reversed]) assert.ok(point.drift<1,sel+" pen drift "+point.drift);
        if (sel === ".sketch") {
          await page.evaluate(()=>document.querySelector(".motion").click());
          await move(sel,115);
          assert.deepEqual(await sample(),reversed);
          await page.evaluate(()=>document.querySelector(".motion").click());
        }
        await move(sel,233);
        await page.waitForFunction(s=>Number(document.querySelector(s+" mask path")?.getAttribute("stroke-dashoffset"))<1,sel);
        const color = await sample();
        assert.ok(Number(color.paint)<1 && Number(color.paint)>0);
        await page.waitForTimeout(90);
        assert.deepEqual(await sample(),color,sel+" paint moved at rest");
        await move(sel,440);
        await settled(sel);
        await move(sel,70);
        assert.equal(await page.locator(sel+" .ink-draft").count(),0);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      await page.evaluate(()=>scrollTo({top:document.body.scrollHeight,behavior:"instant"}));
      await settled(".foothills");
      await back.waitFor();
      if (width<500) await back.tap();
      else { await back.focus(); await page.keyboard.press("Enter"); }
      await page.waitForFunction(()=>document.querySelector(".back-top").classList.contains("airborne"));
      await page.waitForFunction(()=>scrollY===0 && document.querySelector(".back-top").hidden);
      assert.equal(await page.evaluate(()=>document.activeElement.id),"top");
      await page.reload();
      await move(".bye",114);
      await page.locator(".bye .ink-nib").waitFor({state:"attached"});
      await page.emulateMedia({reducedMotion:"reduce"});
      await settled(".bye");
      assert.equal(await page.locator(".inking,.ink-draft,.ink-nib").count(),0);
      assert.ok(await page.locator(".foothills").evaluate(el=>getComputedStyle(el).opacity==="1"));
      await back.click();
      assert.equal(await page.evaluate(()=>scrollY),0);
      assert.equal(await page.locator(".airborne").count(),0);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log("Distance, stillness, reversal, alignment, pause, flight, focus and reduced motion passed at "+width);
    }
  } finally { await browser.close(); }
})();
