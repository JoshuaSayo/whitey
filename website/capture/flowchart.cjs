const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const site = process.env.SITE_URL || "http://127.0.0.1:8080/";

(async () => {
  const browser = await chromium.launch({channel:process.env.PW_CHANNEL});
  try {
    for (const width of [1280, 320, 390]) {
      const page = await browser.newPage({ viewport:{ width, height:810 }, hasTouch:true, reducedMotion:"reduce" });
      page.setDefaultTimeout(5500);
      const errors = [];
      page.on("pageerror", err => errors.push(err.message));
      await require("./preview.cjs")(page);
      await page.goto(site + "#flowchart");
      const demo = page.locator("#flowchart");
      const paper = demo.locator(".flow-paper");
      const stops = demo.locator(".flow-stop");
      const plus = demo.locator(".flow-insert");
      const tool = name => demo.locator('[data-flow="' + name + '"]');
      const editor = page.locator("#flow-editor");
      const field = editor.getByLabel("Shape label");
      const submit = editor.locator('[type="submit"]');
      const lines = () => paper.locator(".flow-lines g path").evaluateAll(paths => paths.map(p => p.getAttribute("d")));
      const fits = async () => {
        assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
        assert.ok(await paper.evaluate(p => {
          const r = p.getBoundingClientRect();
          return [...p.querySelectorAll("button")].every(b => {
            const box = b.getBoundingClientRect();
            return box.width >= 44 && box.height >= 44 && box.left >= r.left && box.top >= r.top &&
              box.right <= r.right && box.bottom <= r.bottom;
          });
        }), "All shapes and arrow controls fit at " + width);
      };
      await page.locator("#release-note").waitFor();
      await stops.first().waitFor();
      await fits();
      assert.equal(await stops.count(),4);
      assert.equal(await plus.count(),3);
      const first = await lines();
      await stops.first().press("ArrowRight");
      assert.notDeepEqual(await lines(),first);
      await tool("undo").tap();
      assert.deepEqual(await lines(),first);
      const box = await stops.first().boundingBox();
      await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
      await page.mouse.down();
      await page.mouse.move(box.x+box.width/2+16,box.y+box.height/2+18,{steps:6});
      await page.mouse.up();
      assert.notDeepEqual(await lines(),first);
      assert.equal(await editor.isVisible(),false);
      await tool("tidy").click();
      assert.deepEqual(await lines(),first);
      await plus.first().tap();
      await field.fill("Weather");
      await page.keyboard.press("Escape");
      assert.equal(await stops.count(),4);
      await plus.first().press("Enter");
      await field.fill("Weather");
      await submit.click();
      assert.equal(await stops.count(),5);
      assert.equal(await plus.count(),4);
      await fits();
      const captions = await plus.locator("small").evaluateAll(items=>items.map(el=>el.getBoundingClientRect().toJSON()));
      assert.ok(captions[0].right < captions[1].left || captions[0].bottom < captions[1].top, "Yes and No stay distinct");
      await stops.last().tap();
      await field.fill("Wait <rain>");
      await submit.click();
      assert.equal(await stops.last().innerText(),"Wait <rain>");
      await tool("undo").tap();
      assert.equal(await stops.last().innerText(),"Weather");
      await tool("redo").tap();
      assert.equal(await stops.last().innerText(),"Wait <rain>");
      await tool("reset").tap();
      await tool("draw").tap();
      const pad = await editor.locator("canvas").boundingBox();
      const points = [[.5,.1],[.92,.5],[.5,.9],[.08,.5],[.5,.1]];
      for (const [i,[x,y]] of points.entries()) {
        await page.mouse.move(pad.x+pad.width*x,pad.y+pad.height*y,{steps:i ? 6 : 1});
        if (!i) await page.mouse.down();
      }
      await page.mouse.up();
      assert.equal(await editor.locator('[data-kind="diamond"][aria-pressed=true]').count(),1);
      await field.fill("Picnic?");
      await submit.click();
      await tool("connect").tap();
      await stops.last().tap();
      await stops.first().tap();
      assert.equal(await plus.count(),4);
      await fits();
      await stops.last().tap();
      await editor.locator(".remove-stop").click();
      assert.equal(await stops.count(),4);
      assert.equal(await plus.count(),3);
      await tool("undo").tap();
      assert.equal(await stops.count(),5);
      await tool("reset").tap();
      const releaseLink = page.locator("#release-note a");
      const section = await releaseLink.getAttribute("href");
      await releaseLink.click();
      await page.locator(section).waitFor();
      await page.locator('.categories a[href="#draw"]').click();
      const gestures = page.locator('#draw video[poster="/media/gestures-poster.jpg"]');
      await gestures.waitFor();
      // Offscreen media is paused by the site. Wait for the actual video, not just the heading.
      await gestures.evaluate(video => {
        video.scrollIntoView({block:"center",behavior:"instant"});
        return new Promise(resolve => {
          const visible = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            visible.disconnect();
            requestAnimationFrame(() => resolve());
          });
          visible.observe(video);
        });
      });
      await gestures.evaluate(async video => {
        await video.play();
        video.pause();
        if (video.duration < 8 || video.videoWidth !== 1040) throw Error("Invalid Pen gestures recording");
      });
      await page.locator("#draw .clips").getByText("Fill & smudge", { exact: true }).click();
      await page.locator('#draw .still:not([hidden]) img[src="/media/smudge.jpg"]').evaluate(img => img.decode());
      await page.locator('.categories a[href="#collect"]').click();
      await page.locator("#collect").waitFor();
      // On narrow phones the introduction can put this lazy image several screens below the tabs.
      const markup = page.locator('#collect .still:not([hidden]) img[src="/media/mark-pages.jpg"]');
      await markup.scrollIntoViewIfNeeded();
      await markup.evaluate(img => img.decode());
      const sample = await page.request.get(new URL("/media/fuji-study.pdf", site).href);
      assert.equal(sample.status(),200);
      assert.match((await sample.body()).toString("latin1"), /\/Kids \[3 0 R 6 0 R\] \/Count 2/);
      await page.locator("#collect .clips").getByText("PDF pages",{exact:true}).click();
      await page.locator('#collect .still:not([hidden]) img[src="/media/pdf-pages.jpg"]').evaluate(img => img.decode());
      await page.locator('#collect .clips').getByText("Edge stickers", { exact: true }).click();
      await page.locator('#collect .still:not([hidden]) img[src="/media/edge-notes.jpg"]').evaluate(img => img.decode());
      await page.locator('#collect .clips').getByText("Your handwriting", { exact: true }).click();
      await page.locator('#collect .still:not([hidden]) img[src="/media/handwriting-font.jpg"]').evaluate(img => img.decode());
      await page.locator('#collect .clips').getByText("Styled words", { exact: true }).click();
      await page.locator('#collect .still:not([hidden]) img[src="/media/styled-words.jpg"]').evaluate(img => img.decode());
      await page.locator('#collect .clips').getByText("Sums & equations", { exact: true }).click();
      await page.locator('#collect .still:not([hidden]) img[src="/media/math.jpg"]').evaluate(img => img.decode());
      await page.locator('#collect .clips').getByText("Study covers", { exact: true }).click();
      await page.locator('#collect .still:not([hidden]) img[src="/media/study.jpg"]').evaluate(img => img.decode());
      await page.locator('.categories a[href="#save"]').click();
      await page.locator("#save").waitFor();
      for (const [label,file] of [["Device handoff","handoff"],["Backup preview","backup"],["Export options","export"]]) {
        await page.locator("#save .clips").getByText(label,{exact:true}).click();
        await page.locator('#save .still:not([hidden]) img[src="/media/'+file+'.jpg"]').evaluate(img=>img.decode());
      }
      await page.locator('.categories a[href="#collect"]').click();
      await page.locator("#collect .still:not([hidden]) img").evaluate(img=>img.decode());
      await page.locator('.categories a[href="#plan"]').click();
      await page.locator("#plan").waitFor();
      assert.equal(await page.locator("#plan .still").count(),9);
      await page.locator("#plan .clips").getByText("Hand-drawn",{exact:true}).click();
      await page.locator('#plan .still:not([hidden]) img[src="/media/plan-drawn.jpg"]').evaluate(img=>img.decode());
      await page.locator("#plan .clips").getByText("Task board",{exact:true}).click();
      await page.locator('#plan .still:not([hidden]) img[src="/media/task-board.jpg"]').evaluate(img=>img.decode());
      await page.locator("#plan .clips").getByText("Join shapes",{exact:true}).click();
      await page.locator('#plan .still:not([hidden]) img[src="/media/shapes.jpg"]').evaluate(img=>img.decode());
      await page.locator("#plan .clips").getByText("Tables",{exact:true}).click();
      await page.locator('#plan .still:not([hidden]) img[src="/media/plan-table.jpg?v=0214"]').evaluate(img=>img.decode());
      await page.locator("#plan .clips").getByText("Pen numbers",{exact:true}).click();
      await page.locator('#plan .still:not([hidden]) img[src="/media/plan-pen.jpg"]').evaluate(img=>img.decode());
      await page.locator("#plan .clips").getByText("Excalidraw",{exact:true}).click();
      await page.locator('#plan .still:not([hidden]) img[src="/media/plan-excalidraw.jpg"]').evaluate(img=>img.decode());
      await page.locator("#plan .flow-jump").click();
      await demo.waitFor();
      assert.equal(await page.evaluate(()=>location.hash),"#flowchart");
      if (width < 500) {
        const picker = page.locator(".demo-picker select");
        await picker.selectOption("demo-connectors");
        await page.locator("#demo-connectors").waitFor();
        await picker.selectOption("flowchart");
      }
      await page.setViewportSize({width:740,height:360});
      await page.waitForTimeout(200);
      await fits();
      await page.setViewportSize({width,height:810});
      await page.locator("#android summary").click();
      for (const file of ["panel-layouts.jpg","balloons.jpg","lettering.png","reader.png","phone.jpg"]) {
        const link = page.locator('a[href="/media/' + file + '"]');
        await link.evaluate(a=>a.scrollIntoView({block:"center",behavior:"instant"}));
        const before = await page.evaluate(()=>[location.href,scrollY]);
        if (width === 1280) await link.click(); else await link.tap();
        await page.locator("#preview[open] img").evaluate(i=>i.decode());
        if (file === "phone.jpg") await page.setViewportSize({width:740,height:360});
        await page.locator("#preview .inspect").click();
        const close = page.getByRole("button",{name:"Close preview"});
        assert.ok(await close.evaluate(b=>b.getBoundingClientRect().bottom<=innerHeight));
        if (file === "reader.png" && width === 1280) await page.keyboard.press("Escape");
        else await close.click();
        await page.waitForFunction(()=>!document.querySelector("#preview").open);
        await page.waitForFunction(file=>document.activeElement?.getAttribute("href")==="/media/"+file,file);
        const after = await page.evaluate(()=>[location.href,scrollY]);
        assert.equal(before[0],after[0]);
        if (file !== "phone.jpg") assert.ok(Math.abs(before[1]-after[1])<3);
      }
      assert.deepEqual(errors,[]);
      console.log("Flowchart, live note, navigation and rotation passed at " + width);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode=1; });
