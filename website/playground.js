// A short-lived sample board. No app data or storage is used.
(() => {
  const pad = document.querySelector("#playground");
  const sheet = pad.querySelector(".sheet");
  const drawing = sheet.querySelector(".drawing");
  const hint = pad.querySelector(".instruction");
  const compose = document.querySelector("#compose");
  const field = compose.querySelector("textarea");
  const undo = pad.querySelector("[data-undo]");
  const redo = pad.querySelector("[data-redo]");
  const reset = pad.querySelector("[data-reset]");
  const expand = pad.querySelector("[data-expand]");
  const tips = {
    pen: "Draw anywhere on the board. Reloading clears your changes.",
    marker: "Drag to highlight part of the board.",
    eraser: "Drag across your marks to erase them. Sample artwork stays in place.",
    shape: "Drag from one corner to the other to draw a rectangle.",
    text: "Tap the board to add text.",
    note: "Tap the board to add a sticky note.",
    hand: "Drag a note, drawing, or photo to move it.",
  };
  const back = [];
  const forward = [];
  let ink = pad.querySelector('[data-ink][aria-pressed="true"]').dataset.ink;
  let gesture = null;
  let composeAt;

  function selectTool(name) {
    sheet.dataset.tool = name;
    for (const button of pad.querySelectorAll("button[data-tool]")) {
      button.setAttribute("aria-pressed", String(button.dataset.tool === name));
    }
    hint.textContent = tips[name];
  }
  function sync() {
    undo.disabled = !back.length;
    redo.disabled = !forward.length;
    reset.disabled = !back.length && !forward.length;
  }
  function commit(action) {
    back.push(action);
    forward.length = 0;
    sync();
  }
  function travel(from, to, method) {
    if (!from.length || gesture) return;
    const action = from.pop();
    action[method]();
    to.push(action);
    sync();
  }
  function added(node, parent) {
    commit({ undo: () => node.remove(), redo: () => parent.append(node) });
  }
  undo.onclick = () => travel(back, forward, "undo");
  redo.onclick = () => travel(forward, back, "redo");
  reset.onclick = () => {
    if (gesture) return;
    while (back.length) back.pop().undo();
    forward.length = 0;
    sync();
    selectTool("pen");
  };

  // Expand in the page, including browsers without fullscreen support.
  function toggleBoard() {
    const active = pad.classList.toggle("expanded");
    const label = active ? "Close expanded board" : "Expand board";
    expand.title = label;
    expand.setAttribute("aria-label", label);
    expand.querySelector("use").setAttribute("href", active ? "#i-close" : "#i-expand");
    for (const el of document.querySelectorAll("header, footer, main > section:not(#playground)")) {
      el.inert = active;
    }
    expand.focus({ preventScroll: true });
  }
  expand.onclick = toggleBoard;
  document.addEventListener("keydown", (event) => {
    if (compose.open) return;
    if (event.key === "Escape" && pad.classList.contains("expanded")) toggleBoard();
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && pad.contains(document.activeElement)) {
      event.preventDefault();
      (event.shiftKey ? redo : undo).click();
    }
  });
  for (const tool of pad.querySelectorAll("button[data-tool]")) {
    tool.onclick = () => selectTool(tool.dataset.tool);
  }
  const colors = pad.querySelectorAll("[data-ink]");
  for (const color of colors) {
    color.onclick = () => {
      ink = color.dataset.ink;
      for (const other of colors) other.setAttribute("aria-pressed", String(color === other));
      if (["eraser", "hand"].includes(sheet.dataset.tool)) selectTool("pen");
    };
  }

  const width = 1120;
  const height = 440;
  function point(event) {
    const rect = sheet.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * width / rect.width,
      y: (event.clientY - rect.top) * height / rect.height,
    };
  }
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  function addText(start, tool) {
    composeAt = { ...start, tool };
    compose.querySelector("label").textContent = tool === "note" ? "Add a sticky note" : "Add text";
    compose.returnValue = "";
    field.value = "";
    field.setCustomValidity("");
    compose.showModal();
    field.focus();
  }
  field.oninput = () => field.setCustomValidity(field.value.trim() ? "" : "Enter some text.");
  compose.addEventListener("close", () => {
    if (compose.returnValue !== "add" || !field.value.trim()) return;
    const { x, y, tool } = composeAt;
    const node = document.createElement("div");
    node.className = "addition " + tool;
    node.textContent = field.value.trim();
    node.style.setProperty("--writing-color",ink);
    node.dataset.ink = ink;
    sheet.append(node);
    node.style.left = 100 * clamp(x / width, 0, 1 - node.offsetWidth / sheet.clientWidth) + "%";
    node.style.top = 100 * clamp(y / height, 0, 1 - node.offsetHeight / sheet.clientHeight) + "%";
    added(node, sheet);
    selectTool("hand");
  });

  function erase(event) {
    const node = document.elementFromPoint(event.clientX, event.clientY)?.closest(".addition, .drawing path");
    if (!node || !sheet.contains(node)) return;
    const parent = node.parentNode;
    const next = node.nextSibling;
    node.remove();
    gesture.removed.push({ undo: () => parent.insertBefore(node, next), redo: () => node.remove() });
  }
  function move(event) {
    if (!gesture || gesture.id !== event.pointerId) return;
    const { tool, node, start } = gesture;
    const { x, y } = point(event);
    if (tool === "eraser") {
      erase(event);
    } else if (tool === "hand") {
      const { left, top, right, bottom } = gesture.bounds;
      const dx = clamp(x - start.x, -left, width - right);
      const dy = clamp(y - start.y, -top, height - bottom);
      if (node.parentNode === drawing) {
        node.setAttribute("transform", `translate(${gesture.tx + dx} ${gesture.ty + dy})`);
      } else {
        node.style.left = 100 * (gesture.tx + dx) / width + "%";
        node.style.top = 100 * (gesture.ty + dy) / height + "%";
      }
    } else if (tool === "shape") {
      node.setAttribute("d", `M${start.x} ${start.y} H${x} V${y} H${start.x} Z`);
    } else {
      gesture.line += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
      node.setAttribute("d", gesture.line);
    }
  }

  function startMove(node) {
    const rect = sheet.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const sx = width / rect.width;
    const sy = height / rect.height;
    const svg = node.parentNode === drawing;
    const matrix = svg && node.transform.baseVal.consolidate()?.matrix;
    const attribute = svg ? "transform" : "style";
    return {
      node, attribute, before: node.getAttribute(attribute) || "",
      tx: svg ? matrix?.e || 0 : node.offsetLeft * sx,
      ty: svg ? matrix?.f || 0 : node.offsetTop * sy,
      bounds: {
        left: (box.left - rect.left) * sx, right: (box.right - rect.left) * sx,
        top: (box.top - rect.top) * sy, bottom: (box.bottom - rect.top) * sy,
      },
    };
  }

  sheet.addEventListener("pointerdown", (event) => {
    if (gesture || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    const start = point(event);
    const tool = sheet.dataset.tool;
    const id = event.pointerId;
    if (tool === "note" || tool === "text") {
      addText(start, tool);
      return;
    }
    if (tool === "hand") {
      const item = event.target.closest(".piece, .addition, .drawing path");
      if (!item) return;
      gesture = { tool, start, id, ...startMove(item) };
    } else if (tool === "eraser") {
      gesture = { tool, id, removed: [] };
      erase(event);
    } else {
      const node = document.createElementNS("http://www.w3.org/2000/svg", "path");
      node.setAttribute("stroke", ink);
      node.setAttribute("stroke-width", tool === "marker" ? 24 : 4);
      if (tool === "marker") node.setAttribute("opacity", ".38");
      drawing.append(node);
      gesture = { tool, start, node, id, line: `M${start.x} ${start.y}` };
      move(event);
    }
    sheet.setPointerCapture(id);
  });

  function finish(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    const { tool, removed, node, before, attribute } = gesture;
    if (tool === "eraser") {
      if (removed.length) commit({
        undo: () => [...removed].reverse().forEach((item) => item.undo()),
        redo: () => removed.forEach((item) => item.redo()),
      });
    } else if (tool === "hand") {
      const after = node.getAttribute(attribute) || "";
      if (after !== before) commit({
        undo: () => node.setAttribute(attribute, before),
        redo: () => node.setAttribute(attribute, after),
      });
    } else {
      added(node, drawing);
    }
    gesture = null;
  }
  sheet.addEventListener("pointermove", move);
  sheet.addEventListener("pointerup", finish);
  sheet.addEventListener("pointercancel", finish);
  sheet.addEventListener("lostpointercapture", finish);

  selectTool("pen");
  pad.querySelector(".hint").hidden = false;
  pad.querySelector(".tools").hidden = false;
  pad.querySelector(".board-actions").hidden = false;
})();
