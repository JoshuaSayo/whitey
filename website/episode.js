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
    zoom.value = "124";
    x = y = 0;
    overflow.checked = true;
    frame("box");
    place();
  });
  place();
})();
