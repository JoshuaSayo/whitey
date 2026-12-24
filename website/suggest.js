// Whitey's idea board.
(() => {
  const board = document.querySelector(".idea-board");
  const form = board.querySelector("#idea-form");
  const idea = form.elements.idea;
  const status = form.querySelector("[role=status]");
  const fallback = form.querySelector(".idea-fallback");
  const send = form.querySelector("[data-send]");
  const thanks = board.querySelector("#idea-thanks");
  const group = (selector) => Array.from(form.querySelectorAll(selector));
  const press = (buttons, chosen) => buttons.forEach((button) => button.setAttribute("aria-pressed", String(button === chosen)));

  // The bulb warms up as the idea grows.
  function light() {
    const amount = Math.min(1, idea.value.trim().length / 60 + (strokes.length ? .5 : 0));
    board.style.setProperty("--lit", amount.toFixed(2));
    idea.required = !strokes.length;
  }
  idea.addEventListener("input", light);

  const papers = group("[data-paper]");
  form.querySelector("[data-papers]").hidden = false;
  for (const button of papers) button.onclick = () => {
    press(papers, button);
    board.dataset.paper = button.dataset.paper;
  };

  // The sketch pad keeps strokes so the last one can be undone.
  const canvas = form.querySelector("canvas");
  const pen = canvas.getContext("2d");
  const undo = form.querySelector(".idea-undo");
  const inks = group("[data-ink]");
  let strokes = [];
  let stroke;
  let ink = inks[0].dataset.ink;
  function paint() {
    pen.fillStyle = "#fffefa";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.lineCap = pen.lineJoin = "round";
    pen.lineWidth = 6;
    for (const { color, points } of strokes) {
      pen.strokeStyle = color;
      pen.beginPath();
      pen.moveTo(...points[0]);
      for (let n = 1; n < points.length - 1; n++) {
        const [x, y] = points[n];
        const [nextX, nextY] = points[n + 1];
        pen.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
      }
      pen.lineTo(...points.at(-1));
      pen.stroke();
    }
    undo.disabled = !strokes.length;
    canvas.classList.toggle("drawn", strokes.length > 0);
    light();
  }
  function point(event) {
    // Offsets follow the tilted paper, so ink stays under the pen.
    return [event.offsetX / canvas.clientWidth * canvas.width, event.offsetY / canvas.clientHeight * canvas.height];
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (stroke || event.button) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    stroke = { id: event.pointerId, color: ink, points: [point(event)] };
    strokes.push(stroke);
    paint();
  });
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== stroke?.id) return;
    stroke.points.push(point(event));
    paint();
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(type, (event) => { if (event.pointerId === stroke?.id) stroke = null; });
  }
  for (const button of inks) button.onclick = () => {
    press(inks, button);
    ink = button.dataset.ink;
  };
  undo.onclick = () => {
    strokes.pop();
    paint();
    if (undo.disabled) inks[0].focus();
  };
  form.querySelector(".idea-sketch").hidden = false;
  paint();

  // Cloudflare's bot check loads when someone starts a note, so other visitors never
  // contact it. It stays out of sight unless it needs a tap.
  let guard;
  function protect() {
    guard ||= startCheck().catch((error) => {
      guard = null;
      throw error;
    });
    return guard;
  }
  async function startCheck() {
    const { sitekey } = await (await fetch(form.action)).json();
    if (!sitekey) return null;
    if (!window.turnstile) await new Promise((done, failed) => {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.onload = done;
      script.onerror = failed;
      document.head.append(script);
    });
    let token = "";
    let waiting;
    let failure;
    // A check can fail before anyone presses Send, so remember it until the next try.
    function fail(reason) {
      failure = new Error(reason);
      waiting?.failed(failure);
    }
    const id = window.turnstile.render(form.querySelector(".idea-human"), {
      sitekey,
      theme: "light",
      size: "flexible",
      appearance: "interaction-only",
      "response-field": false,
      callback(value) {
        token = value;
        failure = null;
        waiting?.done(value);
      },
      "expired-callback"() { token = ""; },
      "before-interactive-callback"() {
        if (waiting) status.textContent = "Tap the box above so Whitey knows you’re a person.";
      },
      "timeout-callback"() { fail("Bot check timed out"); },
      "error-callback"(code) {
        fail("Bot check error " + code);
        return true;
      },
    });
    return {
      token: () => token || new Promise((done, failed) => {
        waiting = { done, failed };
        if (failure) failed(failure);
      }),
      // Each token works once.
      reset() {
        token = "";
        waiting = failure = null;
        window.turnstile.reset(id);
      },
    };
  }
  for (const type of ["focusin", "pointerdown"]) {
    form.addEventListener(type, () => protect().catch(() => {}), { once: true });
  }

  // The plane leaves from the button, so it is in view on any screen.
  function fly() {
    if (document.documentElement.dataset.motion !== "on") return Promise.resolve();
    const area = board.getBoundingClientRect();
    const from = send.querySelector("svg").getBoundingClientRect();
    const x = from.x + from.width / 2 - area.x;
    const y = from.y + from.height / 2 - area.y;
    const w = area.width;
    const top = Math.max(30, 30 - area.y);
    const rise = y - top;
    const loop = Math.min(w * .13, 90);
    const middle = top + rise * .5;
    const route = `M${x} ${y}C${x + w * .14} ${y + 26} ${w * .62} ${y - rise * .1} ${w * .64} ${middle}` +
      `C${w * .64} ${middle - loop * 1.5} ${w * .64 - loop * 2} ${middle - loop * 1.5} ${w * .64 - loop * 2} ${middle}` +
      `C${w * .64 - loop * 2} ${middle + loop} ${w * .75} ${middle + loop * .5} ${w + 70} ${top}`;
    const sky = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    sky.setAttribute("class", "idea-sky");
    sky.setAttribute("aria-hidden", "true");
    sky.innerHTML = `<mask id="idea-trail" maskUnits="userSpaceOnUse" x="0" y="-200" width="${w + 100}" height="${area.height + 400}">
      <path d="${route}" stroke="#fff" stroke-width="12"/></mask>
      <path d="${route}" mask="url(#idea-trail)" stroke="#9970dc" stroke-width="3.5" stroke-dasharray="1 12"/>
      <g><path class="wing" d="m-24-18 54 18-54 18 9-18Z"/><path d="M-15 0h45"/></g>`;
    board.append(sky);
    const path = sky.querySelector("mask path");
    const plane = sky.querySelector("g");
    const length = path.getTotalLength();
    path.style.strokeDasharray = length;
    board.classList.add("flying");
    return new Promise((done) => {
      const start = performance.now();
      const finish = () => {
        clearTimeout(limit);
        sky.remove();
        board.classList.remove("flying");
        done();
      };
      // A hidden tab stops drawing frames. Don't leave the visitor waiting there.
      const limit = setTimeout(finish, 3200);
      requestAnimationFrame(function step(now) {
        if (!sky.isConnected) return;
        const time = Math.min(1, Math.max(0, now - start) / 2300);
        const along = length * (time < .5 ? 2 * time * time : 1 - (2 - 2 * time) ** 2 / 2);
        const here = path.getPointAtLength(along);
        const ahead = path.getPointAtLength(Math.min(length, along + 3));
        const back = path.getPointAtLength(Math.max(0, along - 3));
        const turn = Math.atan2(ahead.y - back.y, ahead.x - back.x) * 180 / Math.PI;
        path.style.strokeDashoffset = length - Math.max(0, along - 20);
        plane.setAttribute("transform", `translate(${here.x} ${here.y}) rotate(${turn}) scale(${.5 + Math.min(.6, time * 3)})`);
        if (time < 1) requestAnimationFrame(step);
        else finish();
      });
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (send.disabled) return;
    send.disabled = true;
    fallback.hidden = true;
    status.textContent = "Folding your note…";
    let problem = "Your note didn’t send. Check your connection and try again.";
    let broken = true;
    let check;
    try {
      const body = new FormData(form);
      check = await protect();
      if (check) body.set("cf-turnstile-response", await check.token());
      status.textContent = "Folding your note…";
      if (strokes.length) {
        const picture = await new Promise((done) => canvas.toBlob(done, "image/png"));
        if (picture) body.set("sketch", picture, "sketch.png");
      }
      const response = await fetch(form.action, { method: "POST", headers: { Accept: "application/json" }, body });
      const result = await response.json();
      if (result.ok) {
        status.textContent = "";
        await fly();
        form.reset();
        strokes = [];
        paint();
        form.hidden = true;
        thanks.hidden = false;
        thanks.focus({ preventScroll: true });
        board.scrollIntoView({ block: "center", behavior: "instant" });
        return;
      }
      problem = result.message;
      broken = response.status >= 500;
    } catch {
      // What they made stays on the board.
    } finally {
      check?.reset();
      send.disabled = false;
    }
    status.textContent = problem;
    fallback.hidden = !broken;
  });

  thanks.querySelector("button").addEventListener("click", () => {
    thanks.hidden = true;
    form.hidden = false;
    idea.focus();
  });
})();
