// Emails an idea from the website's form to Josh. Nothing is stored or logged here.
// Set RESEND_API_KEY and SUGGESTIONS_TO in the Vercel project. This repository is
// public, so the address must never be written in the code.
const devices = ["Windows", "Android", "Linux", "Not using it yet"];
const perVisitor = 3;
const wait = 10 * 60 * 1000;
const recent = new Map();
const maxSketch = 300_000;
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// Each server instance keeps its own count, so this only slows down a flood.
// Resend's daily limit is the hard stop.
function tooMany(visitor, now) {
  for (const [key, times] of recent) {
    if (now - times.at(-1) > wait) recent.delete(key);
  }
  const times = (recent.get(visitor) || []).filter((time) => now - time < wait);
  if (times.length >= perVisitor) return true;
  recent.set(visitor, [...times, now]);
  return false;
}

// The form still works without JavaScript, so a plain submission gets a small page.
function answer(request, status, message) {
  const headers = { "Cache-Control": "no-store" };
  if (request.headers.get("accept")?.includes("application/json")) {
    return Response.json({ ok: status === 200, message }, { status, headers });
  }
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Whitey</title>
<body style="font:18px/1.6 system-ui,sans-serif;max-width:34em;margin:15vh auto;padding:0 24px">
<p>${message}</p><p><a href="/#ideas">Back to Whitey</a></p>`,
  { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}

function fromThisSite(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === (request.headers.get("host") || new URL(request.url).host);
  } catch {
    return false;
  }
}

export async function POST(request) {
  const reply = (status, message) => answer(request, status, message);
  if (!fromThisSite(request)) return reply(403, "Please send your idea from the Whitey website.");
  if (Number(request.headers.get("content-length")) > maxSketch + 20_000) return reply(413, "That’s a little too long to send.");

  let form;
  try {
    form = await request.formData();
  } catch {
    return reply(400, "That didn’t come through. Please try again.");
  }
  const field = (name) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const thanks = "Thank you! Your idea is on its way to Josh.";
  // People never see this field. Let the bot think it worked.
  if (field("subject")) return reply(200, thanks);

  const idea = field("idea");
  const email = field("email");
  const device = devices.includes(field("device")) ? field("device") : "Not given";
  const drawing = form.get("sketch");
  let sketch;
  if (typeof drawing === "object" && drawing?.size) {
    if (drawing.size > maxSketch) return reply(413, "That drawing is a little too big to send.");
    sketch = Buffer.from(await drawing.arrayBuffer());
    if (!png.every((byte, n) => sketch[n] === byte)) return reply(400, "That drawing didn’t come through. Please try again.");
  }
  if (idea.length < 5 && !sketch) return reply(400, "Write a few words about your idea first.");
  if (idea.length > 2000) return reply(400, "Please keep your idea under 2,000 characters.");
  if ((idea.match(/https?:\/\/|www\./gi) || []).length > 2) return reply(400, "Please include no more than two links.");
  if (email && (email.length > 254 || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email))) {
    return reply(400, "Check your email address, or leave it empty.");
  }

  const { RESEND_API_KEY: key, SUGGESTIONS_TO: to } = process.env;
  if (!key || !to) {
    console.error("Suggestion form: RESEND_API_KEY or SUGGESTIONS_TO is missing");
    return reply(503, "Ideas can’t be sent right now.");
  }
  if (tooMany(request.headers.get("x-real-ip") || "unknown", Date.now())) {
    return reply(429, "That’s a few ideas in a row. Please try again in 10 minutes.");
  }

  const title = idea.replace(/\s+/g, " ") || "a drawing";
  try {
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Whitey website <onboarding@resend.dev>",
        to: [to],
        subject: "Whitey idea: " + (title.length > 60 ? title.slice(0, 60) + "…" : title),
        text: `${idea || "(Just a drawing)"}\n\n--\nDevice: ${device}\nReply to: ${email || "No email given"}`,
        ...(email && { reply_to: email }),
        ...(sketch && { attachments: [{ filename: "sketch.png", content: sketch.toString("base64") }] }),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (sent.ok) return reply(200, thanks);
    console.error("Suggestion form: Resend answered " + sent.status);
  } catch (error) {
    console.error("Suggestion form: " + error.name);
  }
  return reply(502, "Ideas can’t be sent right now.");
}
