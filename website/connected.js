// A small, disposable workspace using the two studies from the downloadable mood board.
(() => {
  const root = document.getElementById("connected");
  const $ = (q) => root.querySelector(q),
    button = (id) => $('[data-do="' + id + '"]');
  const card = $(".rail-card"),
    paper = $(".rail-paper"),
    picture = $(".rail-photo"),
    image = $(".rail-photo img");
  const search = $("input"),
    map = $(".rail-map"),
    source = $(".rail-source");
  const ink = $(".rail-ink"),
    copy = $(".rail-copy"),
    ctx = ink.getContext("2d");
  const say = (text) => ($("output").textContent = text);
  const studies = [
    { name: "Midnight train", src: "/img/train-night.png", board: "Colour study" },
    { name: "First train", src: "/img/train-dawn.png", board: "Travel notes" },
  ];
  let current,
    linked,
    clip,
    start,
    pinned = false,
    point,
    history = [];
  function display(row) {
    current = row;
    picture.hidden = $(".rail-options").hidden = !row;
    if (!row) return;
    image.src = row.src;
    image.alt = row.name + " · " + row.board;
    for (const b of $(".rail-results").children) b.setAttribute("aria-pressed", String(b.textContent === row.name));
  }
  function showResults() {
    pinned = false;
    card.hidden = button("pin").hidden = false;
    button("reopen").hidden = true;
    $(".rail-results").hidden = false;
    $(".rail-row strong").textContent = "Open boards";
    const matches = studies.filter((r) =>
      (r.name + " " + r.board).toLowerCase().includes(search.value.trim().toLowerCase()),
    );
    $(".rail-results").replaceChildren(
      ...matches.map((row) => {
        const b = document.createElement("button");
        b.textContent = row.name;
        b.onclick = () => {
          display(row);
          say(row.board + " · " + row.name);
        };
        return b;
      }),
    );
    display(matches[0]);
    say(
      matches.length
        ? "Pick a train, pin it and clip the glowing windows."
        : "No matches. Try “train” or “midnight”.",
    );
  }
  function drawBox() {
    const box = $(".rail-photo div");
    box.hidden = !clip;
    if (clip)
      Object.assign(box.style, {
        left: clip.x * 100 + "%",
        top: clip.y * 100 + "%",
        width: clip.w * 100 + "%",
        height: clip.h * 100 + "%",
      });
  }
  function cutting(on) {
    clip = on ? { x: 0.126, y: 0.613, w: 0.747, h: 0.147 } : null;
    start = null;
    drawBox();
    picture.classList.toggle("cutting", on);
    button("pin").hidden = pinned || on;
    button("clip").hidden = on;
    $(".rail-results").hidden = pinned || on;
    button("cancel").hidden = button("place").hidden = !on;
    if (on) button("cancel").focus({ preventScroll: true });
    if (on) say("Drag a different box or place the selected windows.");
  }
  function pin() {
    pinned = true;
    $(".rail-row strong").textContent = current.name;
    cutting(false);
    say("Pinned beside your sketch. Clip the windows or draw on the paper.");
  }
  function close() {
    cutting(false);
    card.hidden = true;
    button("reopen").hidden = false;
    button("reopen").focus({ preventScroll: true });
    say("The paper is yours. Draw a reflection with a pen, mouse or finger.");
  }
  function at(e, el) {
    const b = el.getBoundingClientRect(),
      u = (n) => Math.min(1, Math.max(0, n));
    return { x: u((e.clientX - b.left) / b.width), y: u((e.clientY - b.top) / b.height) };
  }
  picture.onpointerdown = (e) => {
    if (!clip || !e.isPrimary) return;
    picture.setPointerCapture(e.pointerId);
    start = at(e, picture);
  };
  picture.onpointermove = (e) => {
    if (!start || !clip || !picture.hasPointerCapture(e.pointerId)) return;
    const p = at(e, picture),
      w = Math.abs(start.x - p.x),
      h = Math.abs(start.y - p.y);
    if (w < 0.04 || h < 0.04) return;
    clip = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w, h };
    drawBox();
  };
  picture.onlostpointercapture = () => (start = null);
  function redraw() {
    ctx.clearRect(0, 0, ink.width, ink.height);
    for (const stroke of history) {
      if (stroke.source) continue;
      ctx.beginPath();
      for (const p of stroke) ctx.lineTo(p.x * ink.width, p.y * ink.height);
      ctx.lineWidth = 6;
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.strokeStyle = "#6851d7";
      ctx.stroke();
    }
    if (history.length > 100) history.shift();
    button("undo").disabled = !history.length;
    linked = history.findLast((r) => r.source);
    if (!linked) copy.selection = null;
    copy.hidden = $(".rail-links").hidden = !linked;
    if (!linked || linked === copy.selection) return;
    copy.selection = linked;
    const { img, box } = linked,
      w = img.width,
      h = img.height;
    copy.width = Math.floor(box.w * w);
    copy.height = Math.floor(box.h * h);
    copy.getContext("2d").drawImage(img, -Math.round(box.x * w), -Math.round(box.y * h));
  }
  ink.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    ink.setPointerCapture(e.pointerId);
    point = [at(e, ink)];
    history.push(point);
  };
  ink.onpointermove = (e) => {
    if (!point || !ink.hasPointerCapture(e.pointerId)) return;
    point.push(at(e, ink));
    redraw();
  };
  ink.onlostpointercapture = () => {
    point = null;
    redraw();
  };
  function overview(on) {
    map.hidden = !on;
    paper.classList.toggle("overview", on);
    button("zoom").textContent = on ? "Zoom in" : "Zoom out";
    if (on) say("Choose a frame to focus on it.");
  }
  function visit(row) {
    overview(false);
    source.hidden = false;
    $(".rail-source img").src = row.src;
    button("back").focus({ preventScroll: true });
    say(row.board + " · " + row.name);
  }
  function back() {
    source.hidden = true;
    (linked ? button("source") : button("zoom")).focus({ preventScroll: true });
    say("Back to your sketch. Your marks are still here.");
  }
  for (const row of [null, ...studies]) {
    const frame = document.createElement("button");
    frame.textContent = row?.name || "Reflections";
    if (row) frame.style.backgroundImage = "url(" + row.src + ")";
    frame.onclick = () => (row ? visit(row) : (overview(false), say("Draw on your sketch.")));
    map.append(frame);
  }
  function dim(on) {
    copy.style.opacity = on ? ".46" : "1";
    button("dim").textContent = on ? "Show copy" : "Dim copy";
    button("dim").setAttribute("aria-pressed", String(on));
  }
  const actions = {
    pin,
    close,
    back,
    reopen: showResults,
    zoom: () => {
      source.hidden = true;
      overview(map.hidden);
    },
    clip: () => cutting(true),
    cancel: () => {
      cutting(false);
      button("clip").focus({ preventScroll: true });
      say("Your sketch is unchanged.");
    },
    place: () => {
      if (!clip || !image.naturalWidth) return;
      const box = clip,
        row = current;
      // Freeze an independent bitmap before a new search changes the preview.
      const snapshot = document.createElement("canvas");
      snapshot.width = image.naturalWidth;
      snapshot.height = image.naturalHeight;
      snapshot.getContext("2d").drawImage(image, 0, 0);
      history.push({ source: row, img: snapshot, box });
      cutting(false);
      dim(true);
      close();
      redraw();
      say("Sketch below the windows. Try Go to source and Back.");
    },
    dim: () => dim(button("dim").getAttribute("aria-pressed") !== "true"),
    source: () => visit(linked.source),
    undo: () => {
      history.pop();
      redraw();
    },
    reset: () => {
      history = [];
      redraw();
      source.hidden = true;
      overview(false);
      cutting(false);
      search.value = "train";
      showResults();
    },
  };
  for (const [id, run] of Object.entries(actions)) button(id).onclick = run;
  search.oninput = () => {
    source.hidden = true;
    overview(false);
    cutting(false);
    showResults();
  };
  root.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!source.hidden) back();
    else if (!map.hidden) overview(false);
    else if (clip) actions.cancel();
    else if (!card.hidden) close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  showResults();
})();

// This example cuts a fresh file from the public Night Class board only on request.
(() => {
  const demo = document.getElementById("sections");
  const paper = demo.querySelector("fieldset"),
    count = demo.querySelector("output"),
    download = demo.querySelector("button"),
    error = demo.querySelector('[role="alert"]');
  const selected = () => [...paper.querySelectorAll("input:checked")];

  function update() {
    const links = selected();
    const size = links.reduce((n, input) => n + Number(input.dataset.items), 13);
    count.textContent = size + " of 136 items · " + (links.length + 1) + (links.length ? " frames" : " frame");
  }
  paper.addEventListener("change", update);
  update();

  function talkPlan(board) {
    const frames = new Set(["plan", ...selected().map((input) => input.value)]);
    const items = board.items
      .filter((item) => frames.has(item.frameId || item.id))
      .map((item) => {
        if (item.jump && !frames.has(item.jump.id)) return { ...item, jump: undefined };
        if (item.id === "sky-13") {
          const text = frames.size === 1 ? "Edit a sticky to plan your own talk." : "Select a linked sticky, then choose Go to place.";
          return { ...item, text };
        }
        // The source credit lives on the omitted answer frame. Keep it on the photo.
        if (item.id === "sky-15") return { ...item, link: board.items.find((i) => i.id === "sky-136").link };
        return item;
      });
    const media = new Set(items.map((item) => item.photo || item.src));
    const assets = Object.fromEntries(Object.entries(board.assets).filter(([key]) => media.has(key)));
    const spots = board.spots.filter((spot) => frames.has(spot.id.slice("view-".length)));
    // Fit the 1200 × 694 Talk plan below the toolbar, including on a narrow phone.
    const zoom = Math.min(0.9, innerWidth / 1320, innerHeight / 900);
    const view = { x: -60, y: -100 / zoom, zoom };
    return { ...board, items, spots, assets, view };
  }

  download.onclick = async () => {
    if (paper.disabled) return;
    error.hidden = true;
    paper.disabled = true;
    download.setAttribute("aria-disabled", "true");
    count.textContent = "Preparing your copy…";
    try {
      const response = await fetch("/boards/Whitey-Night-Class.whitey");
      if (!response.ok) throw new Error("Night Class unavailable");
      const board = await response.json();
      if (demo.hidden) return;
      const file = new Blob([JSON.stringify(talkPlan(board))], { type: "application/octet-stream" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = "Whitey-Talk-plan.whitey";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      error.hidden = false;
    } finally {
      paper.disabled = false;
      download.removeAttribute("aria-disabled");
      update();
    }
  };
})();
