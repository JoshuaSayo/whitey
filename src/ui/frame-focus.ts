import { fitView } from "../editor/camera";
import type { Editor } from "../editor/editor";
import { isBoardFrame } from "../model/board-frames";
import { itemBBox } from "../model/geometry";
import type { WhiteyUI } from "./ui";
import { ICONS } from "./icons";
import "./frame-focus.css";

export function startFrameFocus(ui: WhiteyUI, ed: Editor, id: string) {
  const frame = ed.items.find(i => i.id === id);
  if (!isBoardFrame(frame) || !ed.enterFrameFocus(id)) return;
  const bounds = itemBBox(frame);
  const bar = document.createElement("div");
  bar.className = "frame-focus";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Frame focus");
  bar.innerHTML = `<button type="button" class="focus-fit">${ICONS.boardFrame}<span></span></button>
    <button type="button" class="focus-done" aria-label="Done with frame focus">Done</button>`;
  const fit = bar.querySelector<HTMLButtonElement>(".focus-fit")!;
  fit.querySelector("span")!.textContent = frame.frame;
  fit.title = "Fit " + frame.frame + " to the screen";
  fit.setAttribute("aria-label", fit.title);
  document.getElementById("app")!.append(bar);

  function position(refit: boolean, animate = false) {
    const ins = ui.chromeInsets(false);
    const w = Math.max(1, innerWidth - ins.left - ins.right);
    bar.style.left = ins.left + w / 2 + "px";
    bar.style.maxWidth = w + "px";
    bar.style.top = ins.top + "px";
    if (!refit) return;
    const top = ins.top + bar.offsetHeight + 4;
    const h = Math.max(64, innerHeight - top - ins.bottom);
    const v = fitView(bounds, w, h, Math.min(28, w * .04), 3);
    ed.glideTo({ ...v, x: v.x - ins.left / v.zoom, y: v.y - top / v.zoom }, animate ? 230 : 0);
  }
  const finish = () => {
    ui.commitNoteEdit();
    ui.input.cancel();
    ed.leaveFrameFocus();
  };
  bar.querySelector<HTMLButtonElement>(".focus-done")!.onclick = finish;
  fit.onclick = () => position(true, true);
  const resize = () => position(!ed.editingNoteId);
  const observer = new ResizeObserver(() => position(false));
  observer.observe(document.getElementById("toolbar")!);
  window.addEventListener("resize", resize);
  // A sheet sits above this session in Android's back stack. Back from
  // that sheet should return to the frame, then a second Back leaves it.
  const phone = ui.isPhone();
  const back = () => { if (!history.state?.whiteyFrame && ed.focusFrameId === id) finish(); };
  if (phone) {
    history.pushState({ whiteyFrame: true }, "");
    window.addEventListener("popstate", back);
  }
  const stop = ed.onChange(() => {
    if (ed.focusFrameId === id) return;
    stop();
    observer.disconnect();
    window.removeEventListener("resize", resize);
    window.removeEventListener("popstate", back);
    if (phone && history.state?.whiteyFrame) history.back();
    bar.remove();
  });
  position(true, true);
}
