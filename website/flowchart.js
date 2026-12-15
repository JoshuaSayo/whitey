// A local, disposable board. Only authored sticker templates are cloned into it.
(() => {
  const demo = document.getElementById("flowchart");
  const paper = demo.querySelector(".flow-paper");
  const nodes = demo.querySelector(".flow-steps");
  const edges = demo.querySelector(".flow-links");
  const paths = demo.querySelector(".flow-lines g");
  const status = demo.querySelector("output");
  const help = status.textContent;
  const tools = Object.fromEntries(Array.from(demo.querySelectorAll("[data-flow]"), b => [b.dataset.flow, b]));
  const dialog = document.getElementById("flow-editor");
  const form = dialog.querySelector("form");
  const field = form.querySelector("input");
  const pad = form.querySelector("canvas");
  const ctx = pad.getContext("2d");
  const prompt = form.querySelector("#flow-prompt");
  const kinds = Array.from(form.querySelectorAll("[data-kind]"));
  const remove = form.querySelector(".remove-stop");
  const svg = tag => document.createElementNS("http://www.w3.org/2000/svg", tag);
  const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
  const limit = 7;
  const colors = ["#ffe493", "#e2d5ff", "#b9ead5", "#ffcbd1", "#c5e5ff"];
  const original = {
    steps: [
      { id: 0, label: "Leave Tokyo", kind: "box", art: "train" },
      { id: 1, label: "Clear skies?", kind: "diamond", art: "cat" },
      { id: 2, label: "See Fuji", kind: "ellipse", art: "fuji" },
      { id: 3, label: "Try ramen", kind: "box", art: "ramen" },
    ],
    links: [{ a: 0, b: 1 }, { a: 1, b: 2, label: "Yes" }, { a: 1, b: 3, label: "No" }],
  };
  let board = original, next = 4, linking = false, source = null;
  let layout = new Map(), drag = null, editing = null, inserting = null, kind;
  const undo = [], redo = [];
  const step = id => board.steps.find(s => s.id === id);
  const button = id => nodes.querySelector('[data-step="' + id + '"]');
  const outlines = {
    box: "M15 3 Q71 1 167 3 Q178 3 177 16 L178 94 Q178 107 165 107 Q76 109 15 107 Q2 107 3 95 L2 16 Q2 4 15 3Z",
    ellipse: "M92 3 C201 4 210 106 90 107 C-26 108 -28 2 92 3Z",
    diamond: "M90 2 Q128 27 178 55 Q139 81 90 108 Q45 83 2 55 Q39 31 90 2Z",
    triangle: "M90 3 Q139 58 177 106 Q91 108 3 106 Q51 51 90 3Z",
  };
  function face(item) {
    const el = document.createElement("div");
    el.className = "flow-step";
    el.dataset.kind = item.kind;
    const silhouette = svg("svg"), line = svg("path");
    silhouette.setAttribute("class", "flow-silhouette");
    silhouette.setAttribute("viewBox", "0 0 180 110");
    silhouette.setAttribute("preserveAspectRatio", "none");
    line.setAttribute("d", outlines[item.kind]);
    line.setAttribute("fill", colors[item.id % colors.length]);
    line.setAttribute("vector-effect", "non-scaling-stroke");
    silhouette.append(line);
    el.append(silhouette);
    if (item.art && item.kind === original.steps[item.id]?.kind && item.label.length <= 12) {
      el.append(document.getElementById("flow-stickers").content.querySelector('[data-art="' + item.art + '"]').cloneNode(true));
    }
    const label = document.createElement("span");
    label.textContent = item.label;
    el.append(label);
    return el;
  }

  // Keep the main route in columns on wide paper and in rows on a phone.
  // Cross-links may loop back, so only the original route and its splits set depth.
  function tidy() {
    const levels = [];
    function place(id, depth) {
      if (!step(id)) return;
      (levels[depth] ??= []).push(id);
      for (const link of board.links) if (!link.extra && link.a === id) place(link.b, depth + 1);
    }
    for (const item of board.steps) {
      if (board.links.some(link => !link.extra && link.b === item.id)) continue;
      const slot = levels.findIndex(row => row.length < 2);
      place(item.id, slot < 0 ? levels.length : slot);
    }
    const width = paper.clientWidth;
    const vertical = width < Math.max(550, levels.length * 168);
    paper.toggleAttribute("data-vertical", vertical);
    const count = Math.max(1, levels.length);
    const height = vertical ? Math.max(376, count * 154) : clamp(width * .49, 338, 426);
    paper.style.height = height + "px";
    layout = new Map();
    levels.forEach((row, i) => row.forEach((id, j) => {
      const item = step(id);
      const diamond = item.kind === "diamond";
      const w = vertical ? Math.min(width / 2 - 23, diamond ? 152 : 138)
        : Math.min(width / count - 65, diamond ? 228 : 186);
      const h = vertical ? (diamond ? 101 : 82) : Math.min(height * .4, w * (diamond ? .79 : .69));
      const along = (i + .5) / count, across = (j + .5) / row.length;
      const pos = item.pos?.vertical === vertical ? item.pos : null;
      const x = (pos?.x ?? (vertical ? across : along)) * width;
      const y = (pos?.y ?? (vertical ? along : across)) * height;
      const box = { x: clamp(x, w/2+7, width-w/2-7), y: clamp(y, h/2+8, height-h/2-8), w, h };
      layout.set(id, box);
      const el = button(id);
      const length = item.label.length;
      const scale = length > 18 ? .68 : length > 12 ? .8 : 1;
      const ratio = item.kind === "triangle" ? .115 : diamond ? .14 : .165;
      el.style.setProperty("--letter", clamp(w * ratio * scale, 13, 30) + "px");
      Object.assign(el.style, { width:w+"px", height:h+"px" });
      position(el, box);
    }));
    route();
  }
  function position(el, point) {
    el.style.left = point.x + "px";
    el.style.top = point.y + "px";
  }
  function boundary(id, target, pad) {
    const { x, y, w, h } = layout.get(id);
    const dx = target.x - x, dy = target.y - y;
    const u = Math.abs(dx) * 2 / w, v = dy * 2 / h;
    const shape = step(id).kind;
    const extent = shape === "diamond" ? u + Math.abs(v) : shape === "ellipse" ? Math.hypot(u, v) :
      shape === "triangle" ? Math.max(v, 2*u - v) : Math.max(u, Math.abs(v));
    const ratio = 1 / Math.max(.001, extent) + pad / Math.max(1, Math.hypot(dx, dy));
    return { x:x + dx*ratio, y:y + dy*ratio };
  }
  function route() {
    const width = paper.clientWidth, height = paper.clientHeight;
    const occupied = [];
    board.links.forEach(({a,b}, i) => {
      const p = layout.get(a), q = layout.get(b);
      const dx = q.x-p.x, dy = q.y-p.y, d = Math.hypot(dx,dy) || 1;
      const mid = { x:(p.x+q.x)/2, y:(p.y+q.y)/2 };
      // Bend around intervening stops. The insertion button follows the curve.
      let path, point, best = Infinity;
      for (const bend of [0, 64, -64, 135, -135, 210, -210, 305, -305]) {
        const c = { x:mid.x-dy*bend/d, y:mid.y+dx*bend/d };
        const start = boundary(a,c,4), end = boundary(b,c,7);
        const at = t => ({ x:(1-t)**2*start.x+2*(1-t)*t*c.x+t*t*end.x,
          y:(1-t)**2*start.y+2*(1-t)*t*c.y+t*t*end.y });
        const m = at(.5);
        let cost = 0;
        if (m.x < 22 || m.x > width-22 || m.y < 22 || m.y > height-22) cost += 100;
        for (const other of occupied) if (Math.hypot(m.x-other.x,m.y-other.y)<45) cost += 40;
        for (const [id,r] of layout) {
          if (id === a || id === b) continue;
          for (let n = 1; n < 10; n++) {
            const v = at(n/10);
            if (Math.abs(v.x-r.x) < r.w/2+10 && Math.abs(v.y-r.y) < r.h/2+10) cost++;
          }
        }
        if (cost < best) {
          best = cost;
          path = "M"+start.x+" "+start.y+" Q"+c.x+" "+c.y+" "+end.x+" "+end.y;
          point = m;
        }
        if (!cost) break;
      }
      paths.children[i].setAttribute("d", path);
      edges.children[i].dataset.side = dx < 0 ? "left" : "right";
      position(edges.children[i], point);
      occupied.push(point);
    });
  }
  function connectMode(on, id = null) {
    linking = on;
    source = id;
    paper.toggleAttribute("data-linking", on);
    tools.connect.setAttribute("aria-pressed", String(on));
    for (const el of nodes.children) el.toggleAttribute("data-source", Number(el.dataset.step) === id);
    status.textContent = !on ? help : id === null ? "Choose where the arrow starts. Press Escape to cancel." :
      "From " + step(id).label + " — choose another shape to finish the arrow.";
  }
  function render(message, focus) {
    nodes.replaceChildren();
    edges.replaceChildren();
    paths.replaceChildren();
    for (const item of board.steps) {
      const el = document.createElement("button");
      el.dataset.step = item.id;
      el.className = "flow-stop";
      el.setAttribute("aria-describedby", "flow-help");
      el.append(face(item));
      nodes.append(el);
      bindStop(el, item.id);
    }
    for (const link of board.links) {
      paths.append(svg("path"));
      const insert = document.createElement("button");
      insert.className = "flow-insert";
      insert.setAttribute("aria-label", "Insert step between " + step(link.a).label + " and " + step(link.b).label);
      insert.innerHTML = "<span>+</span>";
      if (link.label) {
        const caption = document.createElement("small");
        caption.textContent = link.label;
        insert.append(caption);
      }
      insert.onclick = () => edit(null, link);
      edges.append(insert);
    }
    drag = null;
    connectMode(false);
    tools.undo.disabled = !undo.length;
    tools.redo.disabled = !redo.length;
    tools.connect.disabled = board.steps.length < 2;
    if (paper.clientWidth) tidy();
    status.textContent = message || help;
    if (focus !== undefined) button(focus)?.focus({preventScroll:true});
    demo.dispatchEvent(new Event("boardlayout"));
  }
  function save(value, message, focus) {
    undo.push(board);
    if (undo.length > 50) undo.shift();
    redo.length = 0;
    board = value;
    render(message, focus);
  }
  function travel(from, to, message) {
    if (!from.length) return;
    to.push(board);
    board = from.pop();
    render(message);
  }
  tools.undo.onclick = () => travel(undo, redo, "Undone.");
  tools.redo.onclick = () => travel(redo, undo, "Redone.");
  tools.reset.onclick = () => save(original, help);
  const aligned = steps => steps.map(({pos, ...item}) => item);
  tools.tidy.onclick = () => save({ ...board, steps:aligned(board.steps) }, "Stops lined up. Drag a shape to move it again.");
  tools.draw.onclick = () => edit();
  tools.connect.onclick = () => connectMode(!linking);
  demo.onkeydown = e => {
    if (e.key === "Escape") connectMode(false);
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
    e.preventDefault();
    (e.shiftKey ? tools.redo : tools.undo).click();
  };

  function activate(id) {
    if (!linking) return edit(step(id));
    if (source === null) return connectMode(true, id);
    if (source === id) return connectMode(true);
    if (board.links.some(e => (e.a === source && e.b === id) || (e.a === id && e.b === source))) {
      status.textContent = "Already connected. Pick another stop or cancel Connect.";
      return;
    }
    save({ ...board, links:[...board.links, {a:source,b:id,extra:true}] }, "Connected. Drag either shape to follow the arrow.", id);
  }

  function move(id, x, y, snap) {
    const box = layout.get(id);
    const others = [...layout].filter(([key]) => key !== id).map(([,b]) => b);
    if (snap) {
      for (const b of others) {
        if (Math.abs(x-b.x)<6) x=b.x;
        if (Math.abs(y-b.y)<6) y=b.y;
      }
      for (const a of others) for (const b of others) {
        if (a === b) continue;
        const midX = (a.x+a.w/2+b.x-b.w/2)/2, midY = (a.y+a.h/2+b.y-b.h/2)/2;
        if (a.x < b.x && Math.abs(x-midX)<6 && Math.abs(a.y-b.y)<8 && Math.abs(y-a.y)<8) x=midX;
        if (a.y < b.y && Math.abs(y-midY)<6 && Math.abs(a.x-b.x)<8 && Math.abs(x-a.x)<8) y=midY;
      }
    }
    x = clamp(x, box.w/2+7, paper.clientWidth-box.w/2-7);
    y = clamp(y, box.h/2+8, paper.clientHeight-box.h/2-8);
    if (others.some(b => Math.abs(b.x-x)<(b.w+box.w)/2+5 && Math.abs(b.y-y)<(b.h+box.h)/2+5)) return;
    box.x=x; box.y=y;
    position(button(id), box);
    route();
  }
  function moved(id) {
    const {x,y} = layout.get(id);
    const pos = { x:x/paper.clientWidth, y:y/paper.clientHeight, vertical:paper.hasAttribute("data-vertical") };
    save({ ...board, steps:board.steps.map(item => item.id === id ? {...item,pos} : item) },
      "Arrows follow as you move. Choose Tidy up to align the stops.", id);
  }
  function bindStop(el, id) {
    el.onclick = () => activate(id);
    el.onpointerdown = e => {
      if (linking || drag || !e.isPrimary || e.button !== 0) return;
      drag = { id, pointer:e.pointerId, x:e.clientX, y:e.clientY, base:{...layout.get(id)} };
      el.setPointerCapture(e.pointerId);
    };
    el.onpointermove = e => {
      if (drag?.pointer !== e.pointerId || drag.id !== id) return;
      const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
      if (!drag.moving && Math.hypot(dx,dy)<5) return;
      drag.moving = true;
      move(id,drag.base.x+dx,drag.base.y+dy,!e.altKey);
    };
    el.onpointerup = e => {
      if (drag?.pointer !== e.pointerId) return;
      const changed = drag.moving;
      drag = null;
      if (changed) moved(id);
    };
    el.onlostpointercapture = e => {
      if (drag?.pointer !== e.pointerId) return;
      drag = null;
      tidy();
    };
    el.onkeydown = e => {
      const delta = { ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1] }[e.key];
      if (!delta || linking) return;
      e.preventDefault();
      const {x,y} = layout.get(id);
      move(id,x+delta[0]*12,y+delta[1]*12,false);
      moved(id);
    };
  }

  function choose(value) {
    kind = value;
    for (const b of kinds) b.setAttribute("aria-pressed", String(kind === b.dataset.kind));
    const sample = { ...(editing || { id:next }), kind, label:field.value.trim() || "Your stop" };
    form.querySelector(".flow-preview").replaceChildren(face(sample));
  }
  function edit(item = null, link = null) {
    if (!item && board.steps.length >= limit) {
      status.textContent = "This sample holds seven stops. Tap one to delete it, or reset the board.";
      return;
    }
    connectMode(false);
    editing=item; inserting=link;
    ctx.clearRect(0,0,pad.width,pad.height);
    field.value = item?.label || "";
    field.setCustomValidity("");
    form.querySelector("h3").textContent = item ? "Edit shape" : link ? "Insert step" : "Draw a shape";
    form.querySelector("[type=submit]").textContent = item ? "Save label" : link ? "Insert step" : "Add shape";
    remove.hidden = !item;
    prompt.textContent = link ? "Name a stop. The sample makes room and reconnects both arrows." :
      "Draw one outline on the left or choose a shape below.";
    choose(item?.kind || "box");
    dialog.showModal();
    if (item) field.select();
  }
  for (const b of kinds) b.onclick = () => choose(b.dataset.kind);
  field.oninput = () => { field.setCustomValidity(""); choose(kind); };
  form.querySelector(".outline").onclick = () => dialog.close();
  remove.onclick = () => {
    dialog.close();
    save({ steps:aligned(board.steps.filter(s => s !== editing)),
      links:board.links.filter(l => l.a !== editing.id && l.b !== editing.id) }, "Shape and its arrows removed. Undo brings them back.");
    tools.undo.focus({preventScroll:true});
  };
  form.onsubmit = e => {
    e.preventDefault();
    const label = field.value.trim();
    if (!label) {
      field.setCustomValidity("Give this stop a name.");
      field.reportValidity();
      return;
    }
    const item = { ...(editing || { id:next++ }), kind, label };
    const steps = editing ? board.steps.map(s => s === editing ? item : s) : aligned([...board.steps,item]);
    const links = board.links.flatMap(l => l === inserting ? [
      {...l,b:item.id}, {a:item.id,b:l.b,extra:l.extra},
    ] : [l]);
    dialog.close();
    save({steps,links}, editing ? "Shape updated." : inserting ? "Step inserted. Both arrows are attached." :
      "New stop added. Choose Connect, then pick two shapes.", item.id);
  };

  // Fit a single loop against four normalized outlines. An open stroke
  // never commits a guess, and the user always confirms the preview.
  function recognize(points) {
    const xs = points.map(p=>p.x), ys = points.map(p=>p.y);
    const left=Math.min(...xs), top=Math.min(...ys);
    const w=Math.max(...xs)-left, h=Math.max(...ys)-top;
    const gap=Math.hypot(points[0].x-points.at(-1).x,points[0].y-points.at(-1).y);
    if (w < 32 || h < 32 || gap > .32*Math.max(w,h)) return;
    const error = { box:0, ellipse:0, diamond:0, triangle:0 };
    let count = 0;
    for (let i=1;i<points.length;i++) {
      const a=points[i-1], b=points[i];
      const samples=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/6);
      for(let j=0;j<samples;j++) {
        const x=Math.abs(2*(a.x+(b.x-a.x)*j/samples-left)/w-1);
        const y=2*(a.y+(b.y-a.y)*j/samples-top)/h-1;
        error.box += Math.abs(Math.max(x,Math.abs(y))-1);
        error.ellipse += Math.abs(Math.hypot(x,y)-1);
        error.diamond += Math.abs(x+Math.abs(y)-1);
        error.triangle += Math.min(1-y,Math.abs(2*x-y-1)/2);
        count++;
      }
    }
    const [best,second] = Object.keys(error).sort((a,b)=>error[a]-error[b]);
    if (error[best]/count < .14 && (error[second]-error[best])/count > .014) return best;
  }
  let ink = null;
  function point(e) {
    const r = pad.getBoundingClientRect();
    return { x:clamp((e.clientX-r.left)/r.width,0,1)*pad.width, y:clamp((e.clientY-r.top)/r.height,0,1)*pad.height };
  }
  pad.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    pad.setPointerCapture(e.pointerId);
    ink = [point(e)];
    ctx.clearRect(0,0,pad.width,pad.height);
    ctx.lineWidth=8;
    ctx.lineCap=ctx.lineJoin="round";
    ctx.strokeStyle="#54389b";
    ctx.beginPath();
    ctx.moveTo(ink[0].x,ink[0].y);
  };
  pad.onpointermove = e => {
    if (!ink || !pad.hasPointerCapture(e.pointerId)) return;
    const p=point(e);
    ink.push(p);
    ctx.lineTo(p.x,p.y);
    ctx.stroke();
  };
  pad.onpointerup = e => {
    if (!ink || !pad.hasPointerCapture(e.pointerId)) return;
    pad.onpointermove(e); // Include the lift point when fitting short strokes.
    const match = recognize(ink);
    ink = null;
    if (match) choose(match);
    prompt.textContent = match ? "Looks like " + (match === "ellipse" ? "an " : "a ") + match + ". Choose a different shape if needed." :
      "Choose a shape below or draw another closed outline.";
  };
  pad.onlostpointercapture = () => { ink=null; };
  render();
  let previousWidth = 0;
  new ResizeObserver(() => {
    if (paper.clientWidth === previousWidth) return;
    previousWidth = paper.clientWidth;
    if (previousWidth) tidy();
  }).observe(paper);
})();
