// A tiny scratch pad. Every pose keeps its own marks for the lifetime of the page.
(() => {
  const root = document.querySelector("#practice");
  const paper = root.querySelector("canvas");
  const ctx = paper.getContext("2d");
  // Keep the floating mascot clear of the paper and its touch controls.
  new IntersectionObserver(([entry]) => {
    document.body.classList.toggle("practicing", entry.isIntersecting);
  }).observe(root.querySelector(".practice-book"));
  const image = root.querySelector("img");
  const revision = new URL(image.src).search;
  const undo = root.querySelector('[data-edit="undo"]');
  const redo = root.querySelector('[data-edit="redo"]');
  const prompt = root.querySelector(".practice-tip");
  const tips = {
    open: "Make a soft box for the palm. Draw one line for each finger. Try just the thumb first.",
    peace: "Draw a V for the two long fingers. Add the palm underneath and fold the other fingers across it.",
    standing: "Draw a line from the head to the hips. Add a short line for each shoulder and two long ones for legs.",
    running: "Lean a line forward from the hips to the head. Draw one bent knee high and the other leg trailing behind.",
    forms: "Turn your lines into tubes and ovals. It’s fine to draw through the joins while you work out the shapes.",
    ink: "Pick one outside edge. Trace it slowly, then try drawing the next curve without looking at the guide.",
    clay: "Look for the darker side of a shape. Try a few short lines close together to suggest a shadow.",
    hidden: "These are your lines. Find one curve you like. Tap Lines to compare, or keep going on your own."
  };
  const sheets = new Map();
  let pose = "open", mode = "gesture", pen;
  function sheet() {
    if (!sheets.has(pose)) sheets.set(pose, { marks: [], undone: [] });
    return sheets.get(pose);
  }
  function refresh() {
    root.querySelectorAll("[data-pose]").forEach(b => b.setAttribute("aria-pressed", b.dataset.pose === pose));
    root.querySelectorAll("[data-mode]").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === mode));
    image.hidden = mode === "hidden";
    if (!image.hidden) {
      image.src = "/media/pose-" + pose + "-" + mode + ".webp" + revision;
      image.dataset.style = mode;
      image.alt = root.querySelector('[data-pose][aria-pressed=true]').textContent + " drawing guide";
    }
    prompt.textContent = tips[mode === "gesture" ? pose : mode];
    redraw();
  }
  function redraw() {
    ctx.clearRect(0, 0, paper.width, paper.height);
    for (const line of sheet().marks) {
      for (let i = 0; i < line.length; i++) draw(line[i - 1] || line[i], line[i]);
    }
    undo.disabled = !sheet().marks.length;
    redo.disabled = !sheet().undone.length;
  }
  function draw(a, b) {
    ctx.strokeStyle = "#492692";
    ctx.lineCap = "round";
    ctx.lineWidth = b.weight;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  function mark(e) {
    const area = paper.getBoundingClientRect();
    const p = {
      x: (e.clientX - area.left) * paper.width / area.width,
      y: (e.clientY - area.top) * paper.height / area.height,
      weight: e.pointerType === "pen" ? 2 + 10 * e.pressure : 6
    };
    const line = sheet().marks.at(-1);
    draw(line.at(-1) || p, p);
    line.push(p);
  }
  paper.addEventListener("pointerdown", e => {
    if (pen !== undefined || e.button !== 0) return;
    pen = e.pointerId;
    paper.setPointerCapture(pen);
    sheet().marks.push([]);
    sheet().undone.length = 0;
    undo.disabled = false;
    redo.disabled = true;
    mark(e);
  });
  paper.addEventListener("pointermove", e => {
    if (e.pointerId === pen) mark(e);
  });
  paper.addEventListener("lostpointercapture", e => {
    if (e.pointerId === pen) pen = undefined;
  });
  root.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b || pen !== undefined) return;
    const {marks, undone} = sheet();
    if (b === undo && marks.length) undone.push(marks.pop());
    if (b === redo && undone.length) marks.push(undone.pop());
    if (b.dataset.pose) {
      pose = b.dataset.pose;
      mode = "gesture";
    }
    if (b.dataset.mode) mode = b.dataset.mode;
    refresh();
  });
})();
