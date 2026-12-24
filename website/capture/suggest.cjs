// Checks the suggestion form and its function. No email is sent.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const site = process.env.SITE_URL || "http://127.0.0.1:8080/";
const mockDownloads = require("./preview.cjs");

async function checkFunction() {
  const { POST } = await import("../api/suggest.mjs");
  const realFetch = globalThis.fetch;
  const realError = console.error;
  const sent = [];
  const logs = [];
  let provider = () => Response.json({ id: "sample" });
  globalThis.fetch = async (url, options) => {
    sent.push({ url, ...options, body: JSON.parse(options.body) });
    return provider();
  };
  console.error = (line) => logs.push(line);
  let visitor = 0;
  async function post(fields, headers = {}) {
    const response = await POST(new Request("https://whitey.example/api/suggest", {
      method: "POST",
      headers: { accept: "application/json", "x-real-ip": "visitor-" + ++visitor, ...headers },
      body: new URLSearchParams(fields),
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
    assert.doesNotMatch(logs.join(), /Rainbow|inbox@|sample-key/);
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
  }
  console.log("Suggestion function: validation, spam checks, delivery and failures passed");
}

async function checkForm() {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  try {
    for (const [name, viewport, theme] of [
      ["desktop", { width: 1280, height: 900 }, "light"], ["phone", { width: 360, height: 780 }, "dark"],
    ]) {
      const page = await browser.newPage({ viewport, colorScheme: theme, reducedMotion: "reduce" });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await mockDownloads(page);
      let result = { status: 502, json: { ok: false, message: "Ideas can’t be sent right now." } };
      const posts = [];
      await page.route("**/api/suggest", (route) => {
        posts.push(new URLSearchParams(route.request().postData()));
        return route.fulfill(result);
      });
      await page.goto(site + "#ideas");
      const form = page.locator("#idea-form");
      const shot = async (step) => {
        if (process.env.REVIEW_DIR) await page.locator("#ideas").screenshot({ path: `${process.env.REVIEW_DIR}/ideas-${name}-${step}.png` });
      };
      await shot("empty");
      const send = form.getByRole("button", { name: "Send idea" });
      await send.click();
      assert.equal(posts.length, 0, "An empty form must not be sent");
      const idea = page.getByLabel("What would you like to see?");
      await idea.fill("Rainbow ink for titles");
      await page.getByLabel("Android").check();
      await page.getByLabel(/^Your email/).fill("fan@example.com");
      await send.click();
      await form.getByText("Ideas can’t be sent right now.").waitFor();
      assert.equal(await form.getByRole("link", { name: "post it on GitHub" }).isVisible(), true);
      assert.equal(await idea.inputValue(), "Rainbow ink for titles");
      await shot("problem");
      result = { status: 200, json: { ok: true, message: "" } };
      await send.click();
      await page.getByRole("heading", { name: "Thank you!" }).waitFor();
      assert.equal(await page.evaluate(() => document.activeElement.id), "idea-thanks");
      assert.deepEqual(Object.fromEntries(posts[1]),
        { idea: "Rainbow ink for titles", device: "Android", email: "fan@example.com", subject: "" });
      await shot("thanks");
      await page.getByRole("button", { name: "Send another idea" }).click();
      assert.equal(await idea.inputValue(), "");
      assert.equal(await page.evaluate(() => document.activeElement.id), "idea");
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), "overflow on " + name);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
  console.log("Suggestion form: required idea, failed send, thanks and phone layout passed");
}

checkFunction().then(checkForm).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
