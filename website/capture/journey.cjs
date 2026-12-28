// Exercise the guided trip, illustrated interactions, and board downloads against a local site.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const site = process.env.SITE_URL || "http://127.0.0.1:8080/";
const evidence = process.env.REVIEW_DIR;

(async () => {
  const browser = await chromium.launch({channel:process.env.PW_CHANNEL});
  try {
    const errors = [];
    const page = await browser.newPage({viewport:{width:1280,height:900},reducedMotion:"reduce",hasTouch:true});
    page.setDefaultTimeout(12000);
    const locate = s=>page.locator(s);
    const button = (name,scope=page)=>scope.getByRole("button",{name,exact:true});
    const sample = locate(".scenes article:visible");
    const action = name=>button(name,sample).click();
    const shot = async (name,el=page)=>{
      if (evidence) await el.screenshot({path:path.join(evidence,name+".png")});
    };
    page.on("pageerror",err=>errors.push(err.message));
    page.on("response",res=>{ if (res.url().startsWith(site) && res.status()>=400) errors.push(res.url()); });
    await page.route("https://api.github.com/**",r=>r.abort());
    await page.goto(site);
    await page.evaluate(()=>document.fonts.ready);
    await page.locator(".map img").evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
    assert.deepEqual(await page.locator("svg use").evaluateAll(uses=>uses.map(u=>u.getAttribute("href"))
      .filter(href=>!href || !document.getElementById(href.slice(1)))), [], "Missing SVG definitions");
    await button("Present with Spots",locate(".experiments")).click();
    const watch = button("Watch the 24-second tour");
    const dialog = page.getByRole("dialog",{name:"Whitey · Illustrated tour"});
    await watch.focus();
    await page.keyboard.press("Enter");
    await button("Play",dialog).waitFor();
    assert.equal(await dialog.locator("input").inputValue(),"0");
    // Capture a settled frame of each chapter, even when motion is disabled.
    for (const [i,still] of [7.2,10.6,13.4,20.5,22.5].entries()) {
      await button("Next",dialog).click();
      assert.equal(await dialog.locator("input").inputValue(),String(still));
      await shot("chapter-"+(i+1),dialog);
    }
    await button("Previous",dialog).click();
    assert.match(await dialog.locator("p").innerText(),/Spots/);
    await page.keyboard.press("Escape");
    assert.ok(await watch.evaluate(el=>document.activeElement===el));
    await page.getByRole("link",{name:"Try the whiteboard"}).click();
    assert.ok(await locate(".tools button:focus").count());
    for (const width of [320,375,390,600,660,661,768,850,851,966,1024,1120,1121,1280,1440]) {
      await page.setViewportSize({width,height:900});
      assert.ok(await page.evaluate(()=>{
        const box = sel=>document.querySelector(sel).getBoundingClientRect();
        const nav=box("#nav");
        return document.body.scrollWidth <= innerWidth && (!nav.width ||
          (nav.left>box(".brand").right && nav.right<box(".nav-actions").left)) &&
          box(".word").bottom < box(".hero p").top+10;
      }),"Header collision at "+width);
      assert.ok(await page.evaluate(()=>{
        const box = sel=>document.querySelector(sel).getBoundingClientRect();
        return box("#support .actions").bottom <= box(".foothills").top + 1 &&
          ["#features","#templates"].every(s=>box(s+" .seam").bottom < box(s+" h2").top &&
            box(s+" .seam.lower").top > box(s+" .intro").bottom);
      }),"Section artwork overlaps content at "+width);
    }
    console.log("Keyboard tour steps and dismissal, drawing focus and 15 header widths passed");
    for (const width of [1280,375]) {
      await page.setViewportSize({width,height:900});
      const pick = async name=>{
        if (await locate(".demo-picker select").isVisible()) await locate(".demo-picker select").selectOption({label:name});
        else await button(name,locate(".experiments")).tap();
        assert.equal(await sample.getAttribute("aria-label"),name+" sample");
      };
      const status = ()=>sample.locator("output").innerText();
      const detail = ()=>sample.locator(".postcard").boundingBox();
      await pick("Sticky connectors");
      const cat = button("Move Whitey",sample), pathD = () => sample.locator(".map-ink > g > path").first().getAttribute("d");
      const startD = await pathD();
      assert.match(startD,/ Q/);
      await cat.press("ArrowUp");
      assert.notEqual(await pathD(),startD);
      await action("Straight");
      assert.doesNotMatch(await pathD(),/ Q/);
      await action("Elbow");
      assert.match(await pathD(),/ H/);
      const beforeDrag = await pathD();
      const rect = await cat.boundingBox();
      await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
      await page.mouse.down();
      await page.mouse.move(rect.x+rect.width*.9,rect.y+rect.height*.85,{steps:6});
      await page.mouse.up();
      assert.notEqual(await pathD(),beforeDrag);
      await action("Reset");
      assert.equal(await pathD(),startD);
      await shot("connectors-"+width,sample);
      await pick("Pictures & links");
      const slider = sample.getByRole("slider");
      await slider.press("Home");
      assert.equal(await status(),"10%");
      assert.equal(await sample.locator(".photo img").evaluate(el=>getComputedStyle(el).opacity),"0.1");
      await slider.press("ArrowRight");
      assert.equal(await status(),"15%");
      await shot("tracing-"+width,sample);
      await slider.press("End");
      assert.equal(await status(),"100%");
      await sample.getByRole("link",{name:"See the app screenshot"}).tap();
      await locate("#preview img").evaluate(img=>img.decode());
      assert.equal(await locate("#preview img").getAttribute("src"),site+"media/links.jpg");
      await page.keyboard.press("Escape");
      for (const [axis,name] of [["x","Flip left/right"],["y","Flip up/down"]]) {
        await action(name);
        assert.equal(await button(name,sample).getAttribute("aria-pressed"),"true");
        assert.equal(await sample.locator(".photo").evaluate((el,a)=>{
          const matrix = new DOMMatrix(getComputedStyle(el).transform);
          return a==="x" ? matrix.m11 : matrix.m22;
        },axis),-1);
        await action(name);
      }
      for (const board of ["comic","travel","character","mood"]) {
        await action("Paste sample link");
        const link = sample.locator(".link-card");
        await link.tap();
        const preview = locate("#preview img");
        await preview.evaluate(img=>img.decode());
        assert.equal(await preview.getAttribute("src"),site+"boards/"+board+".webp");
        await page.keyboard.press("Escape");
      }
      for (const [name,files] of [
        ["Get things done",["tasks"]], ["Storyboard a webtoon",["webtoon"]], ["Plan a story",["story","timeline"]],
        ["Write a fic",["fic"]], ["Design a character",["character"]], ["Make a mood board",["mood"]]
      ]) {
        await button(name,locate(".projects")).tap();
        assert.deepEqual(await locate(".template:visible").evaluateAll(items=>items.map(a=>a.getAttribute("href"))),
          files.map(id=>"/media/template-"+id+".jpg"));
        const line = locate(".prompt p");
        const first = await line.innerText();
        await button("Another idea").tap();
        assert.notEqual(await line.innerText(),first);
        assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
      }
      await button("All seven").tap();
      assert.equal(await locate(".template:visible").count(),7);
      assert.equal(await locate(".prompt").isVisible(),false);
      await pick("Infinite canvas");
      const before = await detail();
      await action("Zoom out");
      assert.ok((await detail()).width < before.width*.65);
      await shot("overview-"+width,sample);
      await action("Zoom in");
      await pick("Handwriting search");
      const field = sample.getByRole("searchbox");
      await field.fill("TRAIN");
      assert.match(await status(),/Train to Fuji/);
      assert.equal(await sample.locator(".hit").count(),1);
      await shot("search-"+width,sample);
      await field.fill("xyz");
      assert.match(await status(),/No match/);
      await field.clear();
      await pick("Shape recognition");
      await action("Make it straight");
      assert.equal(await sample.locator(".rough").evaluate(el=>getComputedStyle(el).opacity),"0");
      await action("Sketch again");
      await pick("Present with Spots");
      for (const place of ["Mt. Fuji","Kyoto","Osaka","Tokyo"]) {
        await action(place==="Tokyo"?"Start again":"Next stop");
        assert.ok((await status()).includes(place));
      }
      await pick("Layers");
      // Shared SVG drawings must fit their frame and respond to the right checkbox.
      assert.ok(await sample.locator(".stack").evaluate(stack=>["sun","local-train"].every(id=>{
        const drawing = stack.querySelector('use[href="#'+id+'"]');
        const layer = drawing.ownerSVGElement.getBoundingClientRect();
        const art = drawing.getBoundingClientRect();
        return art.width > 0 && art.height > 0 && art.left >= layer.left && art.top >= layer.top &&
          art.right <= layer.right && art.bottom <= layer.bottom;
      })), "Clipped illustration at "+width);
      await action("Separate layers");
      await shot("layers-"+width,sample);
      const stack = sample.locator(".stack svg");
      assert.equal(await stack.count(),3);
      for (const [index,label] of ["Sky","Mountain","Train"].entries()) {
        const box = sample.getByLabel(label,{exact:true});
        await box.uncheck();
        assert.equal(await stack.nth(index).isVisible(),false);
        assert.equal(await sample.locator(".stack svg:visible").count(),2);
        await box.check();
        assert.ok(await stack.nth(index).isVisible());
      }
      await action("Stack layers");
      await pick("Always on top");
      await action("Open timetable");
      const topWindow = ()=>sample.locator(".frame").evaluate(el=>{
        const r=el.getBoundingClientRect();
        return document.elementFromPoint(r.x+r.width*.56,r.y+r.height*.55).closest(".window").querySelector("b").textContent;
      });
      await sample.locator(".frame").scrollIntoViewIfNeeded();
      assert.equal(await topWindow(),"Lake Line");
      await action("Pin Whitey");
      assert.equal(await topWindow(),"Whitey");
      await action("Unpin Whitey");
      await action("Return to note");
      await pick("Autosave & recovery");
      await action("Preview backup");
      await action("Restore");
      assert.equal(await status(),"Restored");
      await shot("restore-"+width,sample);
      await action("Undo restore");
      assert.match(await status(),/Latest/);
      assert.equal(await sample.locator(".saved img").evaluate(el=>getComputedStyle(el).opacity),"0");
      assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
      console.log("9 classic interactive scenes and 5 creative projects passed at",width);
    }
    for (const example of await locate(".picker a").all()) {
      await example.tap();
      const id=await example.getAttribute("data-board");
      for(const done of [false,true]){
        const file=id+(done?"":"-start");
        await button(done?"Finished board":"Starter layout").tap();
        await locate(".album-view img").evaluate(el=>el.decode());
        assert.ok((await locate(".album-view").getAttribute("href")).endsWith(file+".webp"));
        await locate(".album-view").tap();
        await locate("#preview[open]").waitFor();
        if (id==="character") {
          await button("Zoom in",locate("#preview")).tap();
          assert.ok(await locate("#preview figure").evaluate(el=>el.scrollWidth>el.clientWidth));
          await button("Fit image",locate("#preview")).tap();
          assert.ok(await locate("#preview figure").evaluate(el=>el.scrollWidth<=el.clientWidth));
        }
        await page.keyboard.press("Escape");
        const pending=page.waitForEvent("download");
        await locate(".album-note a").tap();
        const download = await pending;
        assert.equal(download.suggestedFilename(),file+".whitey");
        assert.deepEqual(fs.readFileSync(await download.path()),fs.readFileSync(path.resolve(__dirname,"../boards",file+".whitey")));
      }
    }
    console.log("14 example views, dialogs and downloads match the local board files");
    await page.emulateMedia({reducedMotion:"no-preference"});
    await locate(".demo-picker select").selectOption({label:"Present with Spots"});
    await watch.click();
    await page.waitForFunction(()=>Number(document.querySelector("#tour input").value)>0.5);
    await button("Pause",dialog).click();
    const time=await dialog.locator("input").inputValue();
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    assert.equal(await dialog.locator("input").inputValue(),time);
    // The screenshot was taken at about 125% scale. Include the equivalent CSS size
    // as well as the unscaled window and several short landscape screens.
    const seek = time=>dialog.locator("input").evaluate((slider,time)=>{
      slider.value = time;
      slider.dispatchEvent(new Event("input",{bubbles:true}));
    },time);
    const cases = [[1245,726],[1556,907],[1366,768],[320,568],[390,844],[844,390],[667,375],[568,320]];
    for (const [width,height] of cases) {
      await page.setViewportSize({width,height});
      await seek(10);
      const result = await dialog.evaluate(el=>{
        const board = el.querySelector(".film").getBoundingClientRect();
        const cards = Array.from(el.querySelectorAll(".film .map-note, .film .postcard, .film .ramen-stop"),
          node=>node.getBoundingClientRect());
        const arrows = Array.from(el.querySelectorAll(".film .routes path"));
        const within = r=>r.left>=board.left && r.right<=board.right && r.top>=board.top && r.bottom<=board.bottom;
        const apart = (a,b)=>a.right<b.left || a.left>b.right || a.bottom<b.top || a.top>b.bottom;
        return {
          overflow:el.scrollHeight>el.clientHeight || el.scrollWidth>el.clientWidth,
          arrows:arrows.filter(path=>{
            const style=getComputedStyle(path);
            const rect=path.getBoundingClientRect();
            return Number(style.opacity)===1 && parseFloat(style.strokeDashoffset)===0 && within(rect)
              && cards.every(card=>apart(rect,card));
          }).length,
          framed:cards.every(within),
        };
      });
      assert.deepEqual(result,{overflow:false,arrows:3,framed:true},"Route at 10s, "+width+" x "+height+" "+JSON.stringify(result));
      await seek(18.5);
      assert.ok(await dialog.evaluate(el=>el.scrollHeight<=el.clientHeight),"Spot caption overflow at "+width);
    }
    await page.setViewportSize({width:1245,height:726});
    await seek(10);
    await shot("tour-at-ten",dialog);
    await seek(12);
    await page.keyboard.press("Escape");
    // A restored header can restart the handwriting. Check actual nib coordinates
    // against the visible underline, independently of the tour clock.
    await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.emulateMedia({reducedMotion:"no-preference"});
    const distances = await page.locator(".word").evaluate(word=>{
      const nib = word.querySelector(".title-pencil");
      const line = word.querySelector(".swash");
      const animations = word.getAnimations({subtree:true});
      const timing=animations.find(a=>a.animationName==="underline-travel").effect.getTiming();
      return [.15,.35,.5,.7,.85].map(t=>{
        for(const animation of animations) {
          animation.pause();
          animation.currentTime=timing.delay+timing.duration*t;
        }
        const ink = 1-parseFloat(getComputedStyle(line).strokeDashoffset);
        const point=line.getPointAtLength(line.getTotalLength()*ink).matrixTransform(line.getScreenCTM());
        const tip=new DOMPoint(0,0).matrixTransform(nib.getScreenCTM());
        return Math.hypot(point.x-tip.x,point.y-tip.y);
      });
    });
    assert.ok(distances.every(distance=>distance<1),"Pen drift in pixels "+distances);
    console.log("Three visible arrows at 10s, eight dialog sizes and five pencil samples passed");
    await watch.click();
    await dialog.locator("input").focus();
    await page.keyboard.press("End");
    await button("Replay",dialog).click();
    await button("Pause",dialog).waitFor();
    await page.emulateMedia({reducedMotion:"reduce"});
    await button("Play",dialog).waitFor();
    await button("Close tour",dialog).click();
    assert.deepEqual(errors,[]);
    console.log("Tour playback, pause, seeking, replay and reduced motion passed");
    await require("./focus.cjs")(browser);
  } finally { await browser.close(); }
})();
