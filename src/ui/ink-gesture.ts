import { inkIntent } from "../model/ink-gesture";
import { itemBBox } from "../model/geometry";
import { deleteItems } from "../model/operations";
import type { Editor } from "../editor/editor";
import type { WhiteyUI } from "./ui";
import { ICONS } from "./icons";
import "./ink-gesture.css";

// Draw normally first. Walking away, saving, changing tools or beginning
// another stroke always keeps the ink. Only the button can change an item.
export function offerInkGesture(ui: WhiteyUI, ed: Editor, id: string) {
  const snapshot = ed.items,
    view = ed.view,
    mark = snapshot.at(-1);
  if (
    mark?.type !== "stroke" ||
    mark.id !== id ||
    ed.tool !== "pen" ||
    ed.readOnly ||
    ed.presenting ||
    ed.ruler ||
    ed.annotationFrame ||
    ui.dialog.open
  )
    return;
  const intent = inkIntent(mark, ed.interactionItems, view.zoom);
  if (!intent) return;
  const erase = intent.kind === "erase",
    ids = new Set(intent.ids);
  const box = itemBBox(mark),
    root = document.createElement("div");
  root.className = "ink-suggestion" + (erase ? " scratch" : "");
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "Pen gesture");
  const accept = document.createElement("button"),
    keep = document.createElement("button");
  accept.type = keep.type = "button";
  accept.innerHTML = ICONS[erase ? "eraser" : "lasso"];
  accept.append((erase ? "Erase " : "Select ") + ids.size + (ids.size === 1 ? " stroke" : " strokes"));
  keep.textContent = "Keep ink";
  root.append(accept, keep);
  document.getElementById("app")!.append(root);
  const { top, left, right, bottom } = ui.chromeInsets();
  const h = root.offsetHeight,
    w = root.offsetWidth;
  const above = (box.minY - view.y) * view.zoom - h - 14,
    below = (box.maxY - view.y) * view.zoom + 14;
  const x = ((box.minX + box.maxX) / 2 - view.x) * view.zoom - w / 2;
  root.style.top = Math.max(top, Math.min(innerHeight - bottom - h, above >= top ? above : below)) + "px";
  root.style.left = Math.max(left, Math.min(innerWidth - right - w, x)) + "px";

  const abort = new AbortController(),
    opts = { capture: true, signal: abort.signal };
  const current = () =>
    ed.items === snapshot &&
    ed.view === view &&
    ed.tool === "pen" &&
    !ed.readOnly &&
    !ed.presenting &&
    !ed.inTransient &&
    !ed.live.stroke &&
    ed.penControls.gestures !== "off" &&
    !ui.dialog.open;
  const stop = ed.onChange((kinds) => {
    if (!current() || kinds.has("load")) close();
  });
  function close() {
    abort.abort();
    stop();
    root.remove();
  }
  window.addEventListener("resize", close, opts);
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (!root.contains(e.target as Node)) close();
    },
    opts,
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        close();
        e.stopPropagation();
      }
    },
    opts,
  );
  keep.onclick = close;
  accept.onclick = () => {
    if (!root.isConnected) return;
    close();
    if (!current() || !ed.dropLastStep("Draw", id)) return;
    if (erase) {
      ed.commit(deleteItems(ed.items, ids), "Scratch out ink", []);
      ui.toast(ids.size === 1 ? "Erased one stroke" : "Erased " + ids.size + " strokes", 1900);
    } else {
      ed.setTool("lasso");
      ed.selectExact(ids);
    }
  };
}
