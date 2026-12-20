// Check reversible marker strokes and both flights against the local preview.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const site = process.env.SITE_URL || "http://127.0.0.1:8080/";

(async () => {
  const browser = await chromium.launch({channel:process.env.PW_CHANNEL});
  try {
    for (const width of [1280,390]) {
      const page = await browser.newPage({viewport:{width,height:780},hasTouch:width<500,colorScheme:"light",reducedMotion:"no-preference"});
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
        const artwork = await page.locator(sel).innerHTML();
        for (let pass=0;pass<2;pass++) {
          await move(sel,233);
          const erased = await sample();
          assert.ok(Math.abs(Number(erased.paint)-Number(color.paint))<.01,sel+" reversed color");
          const tool = page.locator(sel+" .ink-nib");
          assert.equal(await tool.getAttribute("href"),"#board-eraser");
          await move(sel,75);
          const partial = await sample();
          assert.ok(Math.abs(slow.total-partial.total)<.002,sel+" erased after completion");
          await page.waitForTimeout(120);
          assert.deepEqual(await sample(),partial,sel+" eraser moved at rest");
          await move(sel,-15);
          assert.equal(await page.locator(sel).evaluate(el=>getComputedStyle(el).opacity),"0");
          assert.equal(await page.locator(sel+" .ink-draft").count(),0);
          await move(sel,195);
          assert.equal(await tool.getAttribute("href"),"#board-marker");
          assert.ok(Math.abs(fast.total-(await sample()).total)<.002,sel+" redraw");
          await move(sel,440);
          await settled(sel);
          assert.equal(await page.locator(sel).innerHTML(),artwork,sel+" artwork changed on replay");
        }
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      for (const sel of [".interlude",".bye","#support h2 svg",".foothills"]) {
        await move(sel,550);
        await settled(sel);
        await move(sel,150);
        assert.equal(await page.locator(sel+" .ink-nib").getAttribute("href"),"#board-eraser",sel);
        await move(sel,-20);
        await move(sel,150);
        assert.equal(await page.locator(sel+" .ink-nib").getAttribute("href"),"#board-marker",sel);
      }
      const theme = page.getByRole("switch",{name:"Night mode"});
      assert.equal(await theme.isChecked(),false);
      const changeSky = async night=>{
        if (width>=500) await theme.focus();
        // Observe the actual fade before sending input. The driver may take longer
        // to return from a tap than the one-second transition on a busy runner.
        await Promise.all([
          page.waitForFunction(()=>{
            const opacity = Number(getComputedStyle(document.querySelector(".evening")).opacity);
            return document.documentElement.classList.contains("changing-sky") && opacity > .02 && opacity < .98;
          }),
          width<500 ? theme.tap() : page.keyboard.press("Space"),
        ]);
        assert.equal(await theme.isChecked(),night);
        const sky = page.locator(".evening");
        await page.waitForFunction(()=>!document.documentElement.classList.contains("changing-sky"));
        assert.equal(await sky.evaluate(el=>getComputedStyle(el).opacity),night?"1":"0");
      };
      for (const night of [false,true]) {
        if (night) await changeSky(true);
        await page.evaluate(()=>scrollTo({top:document.body.scrollHeight,behavior:"instant"}));
        await settled(".foothills");
        await back.waitFor();
        assert.equal(await page.locator(".night-ride").isVisible(),night);
        assert.equal(await page.locator(".day-ride").isVisible(),!night);
        if (width<500) await back.tap();
        else { await back.focus(); await page.keyboard.press("Enter"); }
        const effect = night?".flight-sparks":".flight-petals";
        const pose = night?".firing .ride-flame":".floating .canopy";
        await page.locator(pose).waitFor({state:"visible"});
        const sprite = page.locator(".home-flight");
        const from = await sprite.evaluate(el=>el.style.transform);
        await page.waitForTimeout(150);
        assert.notEqual(await sprite.evaluate(el=>el.style.transform),from);
        assert.equal(await page.locator(effect).count(),1);
        await page.waitForFunction(()=>scrollY===0 && document.querySelector(".back-top").hidden);
        assert.equal(await page.locator(".flight-trail,.airborne,.firing,.floating").count(),0);
        assert.equal(await page.locator(".foothills.ink-wait").count(),1);
        assert.ok(await page.locator(".trail").evaluateAll(els=>els.every(el=>el.style.getPropertyValue("--remaining")==="1")));
        assert.ok(await page.locator(".ink-swipe").evaluateAll(els=>els.every(el=>el.style.getPropertyValue("--paint")==="0")));
        assert.equal(await page.evaluate(()=>document.activeElement.id),"top");
      }
      await page.reload();
      assert.equal(await theme.isChecked(),true);
      await changeSky(false);
      await page.emulateMedia({colorScheme:"dark"});
      assert.equal(await theme.isChecked(),false,"saved daylight beats OS preference");
      await move(".bye",114);
      await page.locator(".bye .ink-nib").waitFor({state:"attached"});
      await page.emulateMedia({reducedMotion:"reduce"});
      await settled(".bye");
      assert.equal(await page.locator(".inking,.ink-draft,.ink-nib").count(),0);
      assert.ok(await page.locator(".foothills").evaluate(el=>getComputedStyle(el).opacity==="1"));
      await back.click();
      assert.equal(await page.evaluate(()=>scrollY),0);
      assert.equal(await page.locator(".flight-trail,.airborne").count(),0);
      await theme.click();
      assert.equal(await theme.isChecked(),true);
      assert.equal(await page.locator(".changing-sky").count(),0);
      assert.equal(await page.locator(".evening").evaluate(el=>getComputedStyle(el).opacity),"1");
      assert.deepEqual(errors,[]);
      await page.close();
      console.log("Distance, stillness, erasure, repeated redraw, alignment, pause, twilight, saved theme, umbrella, firecracker, focus and reduced motion passed at "+width);
    }
  } finally { await browser.close(); }
})();
