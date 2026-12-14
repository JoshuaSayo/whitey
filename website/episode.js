// A small, local sample. The photo and the drawn-on layer move independently.
(() => {
  const root = document.querySelector("#episode");
  const find = s => root.querySelector(s);
  const scene = find(".ep-scene"), reel = find(".ep-reel");
  const image = find("image"), zoom = find("input[type=range]"), overflow = find(".ep-over input");
  const read = find(".ep-read"), frames = root.querySelectorAll("[data-frame]");
  const shapes = {
    box: "M20 64H540V394H20Z",
    circle: "M442 229a162 162 0 1 1-324 0a162 162 0 1 1 324 0",
    split: "M20 64H385L193 394H20Z",
  };
  const balloon = find(".ep-voice"), line = find(".ep-letter input"), words = find(".ep-voice text");
  const voices = root.querySelectorAll("[data-voice]");
  const samples = {speech:"Is that our train?",thought:"Did I pack snacks?",shout:"Wait for me!",effect:"whoosh"};
  let custom = false;
  function letter(tone) {
    const fx = tone === "effect";
    balloon.dataset.tone = tone;
    voices.forEach(b => b.setAttribute("aria-pressed",String(b.dataset.voice === tone)));
    if (!custom) line.value = samples[tone];
    const body = line.value.trim() || samples[tone];
    words.setAttribute("transform",fx?"rotate(-14 151 86) skewX(-7) translate(10 0)":"rotate(-4 151 86)");
    words.textContent = tone === "shout" ? body.toUpperCase() : body;
    words.style.fontSize = (fx ? 71 : 39) + "px";
    const width = words.getComputedTextLength();
    if (width > 208) words.style.fontSize = (fx ? 71 : 39) * 208 / width + "px";
    scene.setAttribute("aria-label", "Whitey at Mount Fuji. " + tone + ". " + body);
  }
  voices.forEach(b => b.addEventListener("click", () => {
    letter(b.dataset.voice);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      balloon.animate([{transform:"scale(.78)"},{transform:"scale(1.07)"},{transform:"scale(1)"}],{duration:290,easing:"ease-out"});
    }
  }));
  line.addEventListener("input", () => {custom = !!line.value.trim(); if(custom)letter(balloon.dataset.tone);else words.textContent="";});
  line.addEventListener("blur", () => letter(balloon.dataset.tone));
  document.fonts.ready.then(() => letter(balloon.dataset.tone));
  let x = 0, y = 0, drag, reading = false;
  const clamp = (n, max) => Math.max(-max, Math.min(max, n));
  function place() {
    const w = 520 * zoom.value / 100, h = 330 * zoom.value / 100;
    x = clamp(x, (w - 520) / 2);
    y = clamp(y, (h - 330) / 2);
    image.setAttribute("x", 280 - w / 2 + x);
    image.setAttribute("y", 229 - h / 2 + y);
    image.setAttribute("width", w);
    image.setAttribute("height", h);
    find(".ep-traveler").setAttribute("transform",overflow.checked ? "translate(0 0)" : "translate(0 54)");
    find(".ep-cat").setAttribute("clip-path", overflow.checked ? "none" : "url(#ep-edge)");
  }
  function frame(key) {
    frames.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.frame === key)));
    find("#ep-matte path").setAttribute("d", shapes[key]);
    find(".ep-outline").setAttribute("d", shapes[key] + (key === "split" ? "M406 64L214 394" : ""));
  }
  frames.forEach(b => b.addEventListener("click", () => frame(b.dataset.frame)));
  zoom.addEventListener("input", place);
  overflow.addEventListener("change", place);
  scene.addEventListener("pointerdown", e => {
    if (reading || !e.isPrimary || e.button !== 0) return;
    scene.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x, y, left: e.clientX, top: e.clientY };
  });
  scene.addEventListener("pointermove", e => {
    if (drag?.id !== e.pointerId) return;
    const scale = 560 / scene.getBoundingClientRect().width;
    x = drag.x + (e.clientX - drag.left) * scale;
    y = drag.y + (e.clientY - drag.top) * scale;
    place();
  });
  scene.addEventListener("lostpointercapture", () => { drag = null; });
  reel.addEventListener("keydown", e => {
    if (reading || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    x += e.key === "ArrowLeft" ? -12 : e.key === "ArrowRight" ? 12 : 0;
    y += e.key === "ArrowUp" ? -12 : e.key === "ArrowDown" ? 12 : 0;
    place();
  });
  function reader(on) {
    reading = on;
    root.classList.toggle("ep-reading", on);
    find(".ep-ending").hidden = !on;
    reel.scrollTop = 0;
    read.textContent = on ? "Edit the scene" : "Read the strip";
    read.setAttribute("aria-pressed", String(on));
    const hint = on ? "Scroll inside the phone for the ending" : "Drag or use the arrow keys";
    find(".ep-hint").textContent = hint;
    reel.setAttribute("aria-label", "Whitey’s trip. " + hint);
    if (on) reel.focus();
  }
  read.addEventListener("click", () => reader(!reading));
  find(".ep-reset").addEventListener("click", () => {
    reader(false);
    custom = false;
    letter("speech");
    zoom.value = "124";
    x = y = 0;
    overflow.checked = true;
    frame("box");
    place();
  });
  place();
})();
