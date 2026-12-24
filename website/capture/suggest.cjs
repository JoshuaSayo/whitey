// Checks the suggestion form and its function. No email is sent.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const site = process.env.SITE_URL || "http://127.0.0.1:8080/";
const mockDownloads = require("./preview.cjs");

async function checkFunction() {
  const { GET, POST } = await import("../api/suggest.mjs");
  const realFetch = globalThis.fetch;
  const realError = console.error;
  const sent = [];
  const logs = [];
  let provider = () => Response.json({ id: "sample" });
  const says = (content) => () => Response.json({ choices: [{ message: { content } }] });
  let screening = says("ALLOW");
  let person = () => Response.json({ success: true });
  const screened = [];
  const checked = [];
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    if (url.includes("siteverify")) {
      checked.push(body);
      return person();
    }
    if (url.includes("api.cloudflare.com")) {
      screened.push({ url, ...options, body });
      return screening();
    }
    sent.push({ url, ...options, body });
    return provider();
  };
  console.error = (line) => logs.push(line);
  let visitor = 0;
  async function post(fields, headers = {}) {
    const response = await POST(new Request("https://whitey.example/api/suggest", {
      method: "POST",
      headers: { accept: "application/json", "x-real-ip": "visitor-" + ++visitor, ...headers },
      body: fields instanceof FormData ? fields : new URLSearchParams(fields),
    }));
    return { status: response.status, text: await response.text() };
  }
  const idea = "Rainbow ink\nfor titles";
  try {
    delete process.env.RESEND_API_KEY;
    delete process.env.SUGGESTIONS_TO;
    assert.equal((await post({ idea })).status, 503);
    process.env.RESEND_API_KEY = "sample-key";
    process.env.SUGGESTIONS_TO = "inbox@example.com";

    for (const [fields, status] of [
      [{}, 400], [{ idea: "  hi  " }, 400], [{ idea: "a".repeat(2001) }, 400],
      [{ idea, email: "nope" }, 400], [{ idea, email: "a@b.co, c@d.co" }, 400],
      [{ idea: "https://a.co http://b.co www.c.co" }, 400],
      [{ idea, subject: "Buy now" }, 200],
    ]) assert.equal((await post(fields)).status, status, JSON.stringify(fields).slice(0, 80));
    assert.equal((await post({ idea }, { origin: "https://elsewhere.example" })).status, 403);
    assert.equal(sent.length, 0, "Rejected ideas must not be emailed");

    const good = await post({ idea, device: "Android", email: "fan@example.com" },
      { origin: "https://whitey.example" });
    assert.equal(good.status, 200);
    assert.doesNotMatch(good.text, /inbox@|sample-key/);
    assert.equal(sent[0].headers.Authorization, "Bearer sample-key");
    assert.deepEqual(sent[0].body.to, ["inbox@example.com"]);
    assert.equal(sent[0].body.reply_to, "fan@example.com");
    assert.equal(sent[0].body.subject, "Whitey idea: Rainbow ink for titles");
    assert.match(sent[0].body.text, /Rainbow ink\nfor titles[^]*Device: Android/);
    await post({ idea, device: "<b>Toaster</b>" });
    assert.equal("reply_to" in sent[1].body, false);
    assert.match(sent[1].body.text, /Device: Not given/);

    // A drawing can stand on its own, but only as a small PNG.
    const drawn = (bytes, text = "") => {
      const form = new FormData();
      form.set("idea", text);
      form.set("sketch", new Blob([bytes]), "sketch.png");
      return form;
    };
    const png = Buffer.from("89504e470d0a1a0a00", "hex");
    assert.equal((await post(drawn(png))).status, 200);
    assert.deepEqual(sent.at(-1).body.attachments, [{ filename: "sketch.png", content: png.toString("base64") }]);
    assert.equal(sent.at(-1).body.subject, "Whitey idea: a drawing");
    const before = sent.length;
    assert.equal((await post(drawn("<script>", idea))).status, 400);
    assert.equal((await post(drawn(Buffer.concat([png, Buffer.alloc(300_000)]), idea))).status, 413);
    assert.equal(sent.length, before);

    // Without the Cloudflare keys, neither check runs.
    assert.equal(checked.length + screened.length, 0);
    assert.deepEqual(await GET().json(), { sitekey: null });

    process.env.TURNSTILE_SITE_KEY = "site-key";
    process.env.TURNSTILE_SECRET_KEY = "bot-secret";
    assert.deepEqual(await GET().json(), { sitekey: "site-key" });
    const count = sent.length;
    assert.equal((await post({ idea })).status, 403, "A note needs a bot check");
    assert.equal(checked.length, 0);
    const human = { "cf-turnstile-response": "token" };
    person = () => Response.json({ success: false });
    assert.equal((await post({ idea, ...human })).status, 403);
    person = () => { throw new TypeError("offline"); };
    assert.equal((await post({ idea, ...human })).status, 502);
    assert.equal(sent.length, count);
    person = () => Response.json({ success: true });
    assert.equal((await post({ idea, ...human })).status, 200);
    assert.deepEqual(checked.at(-1), { secret: "bot-secret", response: "token" });
    assert.equal(sent.length, count + 1);
    delete process.env.TURNSTILE_SITE_KEY;

    process.env.CLOUDFLARE_ACCOUNT_ID = "account";
    process.env.CLOUDFLARE_AI_TOKEN = "ai-secret";
    assert.equal((await post(drawn(png, idea))).status, 200);
    const [{ url, headers, body: asked }] = screened;
    assert.match(url, /accounts\/account\/ai/);
    assert.equal(headers.Authorization, "Bearer ai-secret");
    assert.match(asked.messages[1].content[0].text, /Rainbow ink/);
    assert.equal(asked.messages[1].content[1].image_url.url, "data:image/png;base64," + png.toString("base64"));
    const kept = sent.length;
    screening = says("BLOCK");
    const blocked = await post(drawn(png));
    assert.equal(blocked.status, 422);
    assert.match(blocked.text, /family-friendly/);
    assert.equal((await post({ idea })).status, 422);
    assert.equal(sent.length, kept, "A blocked note must not be emailed");
    // When the screening is down, drawings wait and words arrive marked.
    for (const down of [says("Hmm"), says(null), () => new Response("", { status: 429 }), () => { throw new TypeError("offline"); }]) {
      screening = down;
      assert.equal((await post(drawn(png, idea))).status, 503);
    }
    assert.equal(sent.length, kept);
    assert.equal((await post({ idea })).status, 200);
    assert.match(sent.at(-1).body.subject, /^\[Not screened\] Whitey idea: /);
    screening = says("allow.");

    const same = { "x-real-ip": "busy" };
    for (let n = 0; n < 3; n++) assert.equal((await post({ idea }, same)).status, 200);
    assert.equal((await post({ idea }, same)).status, 429);

    const plain = await post({ idea }, { accept: "text/html" });
    assert.match(plain.text, /<!doctype html>[^]*Thank you/);
    provider = () => new Response("inbox@example.com", { status: 422 });
    const refused = await post({ idea });
    assert.equal(refused.status, 502);
    assert.doesNotMatch(refused.text, /inbox@/);
    provider = () => { throw new TypeError("offline"); };
    assert.equal((await post({ idea })).status, 502);
    assert.doesNotMatch(logs.join(), /Rainbow|inbox@|sample-key|bot-secret|ai-secret/);
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
  }
  console.log("Suggestion function: validation, bot check, screening, delivery and failures passed");
}

async function checkForm() {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    for (const [name, viewport, theme, motion] of [
      ["desktop", { width: 1280, height: 900 }, "light", "no-preference"],
      ["phone", { width: 360, height: 780 }, "dark", "reduce"],
    ]) {
      const page = await browser.newPage({ viewport, colorScheme: theme, reducedMotion: motion });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await mockDownloads(page);
      let result = { status: 502, json: { ok: false, message: "Ideas can’t be sent right now." } };
      const posts = [];
      let blocked = false;
      // A stand-in for Cloudflare's script. The first note needs a tap.
      let scripts = 0;
      await page.route("https://challenges.cloudflare.com/**", (route) => {
        scripts++;
        return route.fulfill({ contentType: "text/javascript", body: `window.turnstile = {
          runs: 0,
          render(box, options) { this.box = box; this.options = options; this.reset(); return "one"; },
          reset() {
            const token = "token-" + ++this.runs;
            if (${blocked}) return this.options["error-callback"]("110200");
            if (this.runs > 1) return setTimeout(() => this.options.callback(token), 50);
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = "I am a person";
            button.onclick = () => { button.remove(); this.options.callback(token); };
            this.box.append(button);
          },
        };` });
      });
      await page.route("**/api/suggest", (route) => {
        if (route.request().method() === "GET") return route.fulfill({ json: { sitekey: "site-key" } });
        posts.push(route.request().postDataBuffer().toString("latin1"));
        return route.fulfill(result);
      });
      await page.goto(site + "#ideas");
      const board = page.locator(".idea-board");
      const shot = async (step) => {
        if (process.env.REVIEW_DIR) await page.locator("#ideas").screenshot({ path: `${process.env.REVIEW_DIR}/ideas-${name}-${step}.png` });
      };
      await shot("empty");
      assert.equal(scripts, 0, "The bot check must wait until someone starts a note");
      const send = page.getByRole("button", { name: "Send it flying" });
      await send.click();
      assert.equal(posts.length, 0, "An empty board must not be sent");

      // Draw, undo and draw again. A drawing alone is enough to send.
      const pad = board.locator("canvas");
      const undo = page.getByRole("button", { name: "Undo sketch line" });
      const draw = async () => {
        await pad.scrollIntoViewIfNeeded();
        const box = await pad.boundingBox();
        await page.mouse.move(box.x + box.width * .25, box.y + box.height * .6);
        await page.mouse.down();
        for (const [x, y] of [[.35, .3], [.5, .65], [.65, .3], [.78, .6]]) await page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 5 });
        await page.mouse.up();
      };
      await draw();
      assert.equal(await page.locator("#idea").evaluate((el) => el.required), false);
      await undo.click();
      assert.equal(await undo.isDisabled(), true);
      assert.equal(await page.locator("#idea").evaluate((el) => el.required), true);
      await page.getByRole("button", { name: "Purple pen" }).click();
      await draw();

      const idea = page.getByLabel("What would you like to see?");
      await idea.fill("Rainbow ink for titles, so every chapter gets its own mood");
      await page.getByRole("button", { name: "Pink note" }).click();
      await page.getByRole("radio", { name: "Android" }).check();
      await page.getByLabel(/^Want a reply/).fill("fan@example.com");
      await send.click();
      assert.equal(posts.length, 0, "The note must wait for the bot check");
      await board.getByRole("button", { name: "I am a person" }).click();
      await board.getByText("Ideas can’t be sent right now.").waitFor();
      assert.equal(await board.getByRole("link", { name: "post it on GitHub" }).isVisible(), true);
      assert.match(await idea.inputValue(), /^Rainbow ink/);
      assert.equal(await undo.isEnabled(), true, "A failed send must keep the drawing");
      await shot("problem");

      result = { status: 200, json: { ok: true, message: "" } };
      await send.click();
      if (motion === "no-preference") {
        await page.locator(".idea-sky").waitFor();
        await page.waitForTimeout(1250);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "The plane must not widen the page");
        if (process.env.REVIEW_DIR) await page.screenshot({ path: `${process.env.REVIEW_DIR}/ideas-${name}-flight.png` });
      }
      await page.getByRole("heading", { name: "Off it goes!" }).waitFor();
      assert.equal(await page.locator(".idea-sky").count(), 0);
      assert.equal(await page.evaluate(() => document.activeElement.id), "idea-thanks");
      assert.equal(scripts, 1);
      assert.ok(posts[0].includes("token-1"));
      const body = posts[1];
      for (const part of ["token-2", "Rainbow ink for titles", "Android", "fan@example.com", 'filename="sketch.png"', "\x89PNG"]) {
        assert.ok(body.includes(part), "Missing " + part);
      }
      assert.ok(body.length < 200_000, "Drawing is " + body.length + " bytes");
      await shot("thanks");
      await page.getByRole("button", { name: "Write another note" }).click();
      assert.equal(await idea.inputValue(), "");
      assert.equal(await undo.isDisabled(), true);
      assert.equal(await page.evaluate(() => document.activeElement.id), "idea");
      for (const width of [320, 700, 1024]) {
        await page.setViewportSize({ width, height: 800 });
        assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), "overflow at " + width);
      }

      // A check that fails before Send must not leave the note waiting.
      blocked = true;
      await page.reload();
      await idea.fill("Rainbow ink for titles");
      await page.waitForFunction(() => window.turnstile?.runs);
      const sentBefore = posts.length;
      await send.click();
      await board.getByRole("link", { name: "post it on GitHub" }).waitFor();
      assert.equal(posts.length, sentBefore);
      assert.equal(await send.isEnabled(), true);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
  console.log("Idea board: bot check, note, drawing, undo, failed send, flight, thanks and phone layout passed");
}

checkFunction().then(checkForm).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
