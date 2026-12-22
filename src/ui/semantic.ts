import type { Editor } from "../editor/editor";
import { captions, frameTitles } from "../model/connected";
import { isBoardFrame } from "../model/board-frames";
import { isConnector } from "../model/connectors";
import type { Vec } from "../model/types";
import { rotateHandle, selectionHandles, type Renderer } from "../render/renderer";

/** DOM only. The paper, capture renderer and saved scene never receive these labels. */
export function semanticZoom(
  ed: Editor, renderer: Renderer, visit: (id: string) => void,
  insets: () => { left: number; right: number; top: number; bottom: number },
) {
  const layer = document.createElement("div");
  layer.className = "semantic-titles";
  document.getElementById("app")!.append(layer);
  let frames: ReturnType<typeof frameTitles> | undefined;
  const widths = new WeakMap<object, number>();
  const ctx = document.createElement("canvas").getContext("2d")!;
  const family = getComputedStyle(layer).fontFamily;
  function measure(frame: ReturnType<typeof frameTitles>[number]): number {
    const cached = widths.get(frame);
    if (cached !== undefined) return cached;
    ctx.font = "600 14px " + family;
    const name = ctx.measureText(frame.name).width;
    ctx.font = "600 12px " + family;
    // Border, padding, gap and count chip plus rounding across WebViews.
    const width = Math.ceil(name + ctx.measureText(String(frame.count)).width) + 46;
    widths.set(frame, width);
    return width;
  }
  let scheduled = false;
  function render() {
    scheduled = false;
    if (ed.focusFrameId || ed.view.zoom >= 0.58) {
      layer.replaceChildren();
      return;
    }
    frames ??= frameTitles(ed.items);
    const labels = captions(frames, ed.view, ed.viewportW, ed.viewportH, measure, insets());
    // Keep the visible grips clear of the 40px title buttons.
    const grips: Vec[] = [];
    const box = labels.length && !ed.readOnly && !ed.editingNoteId && ed.tool === "lasso" ? renderer.selectionScreenBox() : null;
    if (box) {
      const selected = ed.selectedItems();
      if (selected.length !== 1 || !isConnector(selected[0])) {
        grips.push(...selectionHandles(box));
        if (!selected.some(isBoardFrame)) grips.push(rotateHandle(box));
      }
    }
    // Preserve focus and pointer capture while panning and zooming.
    const old = new Map(Array.from(layer.querySelectorAll("button"), (b) => [b.dataset.id, b]));
    for (const c of labels) {
      if (grips.some(({ x, y }) => x >= c.left - 8 && x <= c.left + c.width + 8 && y >= c.top - 8 && y <= c.top + 40 + 8)) continue;
      let b = old.get(c.id);
      if (!b) {
        b = document.createElement("button");
        b.type = "button";
        b.dataset.id = c.id;
        b.innerHTML = "<span></span> <small></small>";
        b.onclick = () => visit(c.id);
        layer.append(b);
      }
      old.delete(c.id);
      if (b.firstChild!.textContent !== c.name) b.firstChild!.textContent = c.name;
      if (b.lastChild!.textContent !== String(c.count)) b.lastChild!.textContent = String(c.count);
      const title = "Focus " + c.name + " · " + c.count + " item" + (c.count === 1 ? "" : "s");
      if (b.title !== title) {
        b.title = title;
        b.setAttribute("aria-label", title);
      }
      if (b.classList.contains("compact") !== c.compact) b.classList.toggle("compact", c.compact);
      if (b.style.width !== c.width + "px") b.style.width = c.width + "px";
      b.style.transform = "translate(" + Math.round(c.left) + "px," + Math.round(c.top) + "px)";
    }
    for (const b of old.values()) b.remove();
  }
  function queue() {
    if (scheduled || (ed.view.zoom >= 0.58 && !layer.childElementCount)) return;
    scheduled = true;
    requestAnimationFrame(render);
  }
  ed.onChange((kinds) => {
    if (kinds.has("items")) frames = undefined;
    if (kinds.has("items") || kinds.has("view") || kinds.has("selection") ||
      kinds.has("tool") || kinds.has("access") || kinds.has("editing")) queue();
  });
  window.addEventListener("resize", queue);
  queue();
}
