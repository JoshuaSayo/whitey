// Renders website/img/og.png (1200x630 social preview) from website assets.
// Run from the repo root with the site served at http://localhost:8080 (python3 -m http.server -d website 8080).
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await p.goto("http://localhost:8080/");
  await p.setContent(`<!doctype html><html><head><base href="http://localhost:8080/"><link rel="stylesheet" href="/styles.css">
  <style>
    body{position:relative;margin:0;width:1200px;height:630px;overflow:hidden;display:grid;grid-template-columns:520px 1fr;align-items:center;gap:20px;padding:0 0 0 70px}
    h1{font-size:64px;margin:18px 0 18px}
    .brand{font-size:34px}
    .shot{width:760px;transform:rotate(-2deg);margin-top:40px}
    .tag{font-size:30px;color:var(--orange)}
    .ogphone{position:absolute;right:46px;top:232px;width:176px;padding:12px 7px 7px;border-radius:28px;transform:rotate(5deg)}
    .ogphone::before{top:3px;width:6px;height:6px}
    .ogphone img{border-radius:22px}
  </style></head><body>
  <div>
    <div class="brand"><img src="/img/icon.svg" width="52" height="52"><span>whitey</span></div>
    <h1>The whiteboard that's <span class="scribble">always there<svg viewBox="0 0 300 24" preserveAspectRatio="none"><path d="M4 16c40-9 90-12 140-8s100 6 150-6" style="stroke-dashoffset:0;animation:none"/></svg></span></h1>
    <p class="hand tag">free &amp; open source · Windows &amp; Android</p>
  </div>
  <div class="window shot"><div class="window-bar"><span class="dots"><i></i><i></i><i></i></span><span class="window-title"><img src="/img/icon.svg" width="16" height="16"> Whitey</span><span class="pin">📌</span></div><img src="/media/board-crop.jpg"></div>
  <div class="phone ogphone"><img src="/media/phone.jpg"></div>
  </body></html>`);
  await p.waitForTimeout(800);
  await p.screenshot({ path: path.resolve(__dirname, "../img/og.png") });
  await b.close();
})();
