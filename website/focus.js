// Draw into the selected frame only. Its SVG doubles as the history of finished strokes.
(() => {
  const scene = document.getElementById("frame-focus");
  const board = scene.querySelector(".focus-board");
  const title = scene.querySelector(".focus-title");
  const sky = scene.querySelector(".focus-sky");
  const ink = scene.querySelector(".focus-ink");
  const [toggle, rings, undo, redo] = scene.querySelectorAll(".demo-actions button");
  const status = scene.querySelector("output");
  const future = [];
  let editing = false;
  let drawing;
  let lastTap = -Infinity;

  function update() {
    const previous = document.activeElement;
    undo.disabled = !editing || !ink.childElementCount;
    redo.disabled = !editing || !future.length;
    rings.disabled = !editing || !!ink.querySelector(".orbit");
    const n = ink.childElementCount;
    status.textContent = !editing ? "Whole board" : n ? n + (n === 1 ? " mark" : " marks") + " in focus" : "Draw on the sky";
    if (editing && previous?.disabled) toggle.focus({ preventScroll: true });
  }

  function cancel() {
    drawing?.path.remove();
    drawing = null;
  }

  function focus(active) {
    cancel();
    editing = active;
    board.classList.toggle("is-focused", editing);
    title.disabled = editing;
    toggle.textContent = editing ? "Done" : "Focus";
    update();
    toggle.focus({ preventScroll: true });
  }

  toggle.onclick = () => focus(!editing);
  title.onclick = event => {
    const now = performance.now();
    if (event.detail === 0 || now - lastTap < 450) {
      lastTap = -Infinity;
      focus(true);
    } else {
      lastTap = now;
      status.textContent = "Tap again to focus";
    }
  };
  scene.addEventListener("keydown", event => {
    if (!editing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      focus(false);
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      (event.shiftKey ? redo : undo).click();
    }
  });

  function line(d) {
    const path = document.createElementNS(sky.namespaceURI, "path");
    path.setAttribute("d", d);
    ink.append(path);
    return path;
  }

  function finish() {
    drawing = null;
    future.length = 0;
    update();
  }

  rings.onclick = () => {
    cancel();
    const path = line("M173 146C70 188 46 240 130 226S430 141 449 89Q459 61 320 97M97 224Q227 209 410 125");
    path.setAttribute("pathLength", "1");
    path.classList.add("orbit");
    finish();
  };
  undo.onclick = () => {
    cancel();
    future.push(ink.lastElementChild);
    ink.lastElementChild.remove();
    update();
  };
  redo.onclick = () => {
    cancel();
    ink.append(future.pop());
    update();
  };

  function point(e) {
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(sky.getScreenCTM().inverse());
    return Math.round(x) + " " + Math.round(y);
  }

  sky.onpointerdown = event => {
    if (!editing || drawing || event.button || !event.isPrimary) return;
    event.preventDefault();
    toggle.focus({ preventScroll: true });
    sky.setPointerCapture(event.pointerId);
    const d = "M" + point(event) + "l.1 .1";
    drawing = { path: line(d), id: event.pointerId, d };
  };
  sky.onpointermove = sky.onpointerup = event => {
    if (event.pointerId !== drawing?.id) return;
    drawing.d += "L" + point(event);
    drawing.path.setAttribute("d", drawing.d);
    if (event.type === "pointerup") finish();
  };
  sky.onlostpointercapture = event => {
    if (event.pointerId === drawing?.id) cancel();
  };
})();
