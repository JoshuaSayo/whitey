import { visibleWorldRect } from "../editor/camera";
import type { Editor } from "../editor/editor";
import { isBoardFrame } from "../model/board-frames";
import { similarItems, similarKind } from "../model/similar";
import type { Item } from "../model/types";
import type { Renderer } from "../render/renderer";
import type { WhiteyUI } from "./ui";

export function selectSimilar(ui: WhiteyUI, ed: Editor, renderer: Renderer, seed: Item) {
  const board = ed.items;
  const focused = ed.focusFrameId;
  const frame = seed.frameId && board.find(i => i.id === seed.frameId);
  const view = visibleWorldRect(ed.view, ed.viewportW, ed.viewportH);
  ui.openDialog((root, close) => {
    root.classList.add("similar");
    root.innerHTML = `<h2>Select similar</h2>
      <div class="similar-sample"><strong></strong><label><input type="checkbox" checked>Same color <i></i></label></div>
      <label class="similar-scope">Look in <select><option value="here">Current view</option></select></label>
      <p class="dlg-sub" role="status"></p>
      <div class="actions"><button class="secondary">Cancel</button><button class="primary"></button></div>`;
    root.querySelector("strong")!.textContent = similarKind(seed)!;
    const match = root.querySelector("input")!;
    if ("color" in seed) root.querySelector("i")!.style.backgroundColor = seed.color;
    else match.parentElement!.hidden = true;
    const scope = root.querySelector("select")!;
    if (frame && isBoardFrame(frame)) scope.add(new Option("Frame · " + frame.frame, "frame"));
    if (focused) scope.value = "frame";
    if (focused || scope.length === 1) {
      scope.parentElement!.replaceChildren(focused && frame && isBoardFrame(frame) ? "In frame · " + frame.frame : "In the current view");
    }
    const status = root.querySelector("p")!;
    const apply = root.querySelector<HTMLButtonElement>(".primary")!;
    let ids: string[] = [];
    function preview() {
      ids = similarItems(renderer.screenItems(ed.interactionItems), seed, scope.value === "frame" ? seed.frameId! : view, match.checked);
      apply.disabled = !ids.some(id => id !== seed.id);
      status.textContent = apply.disabled
        ? "No other matches here. Locked, hidden and mixed groups stay out."
        : "Locked and hidden items stay out. Groups must match in full.";
      apply.textContent = "Select " + ids.length;
    }
    match.onchange = scope.onchange = preview;
    root.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;
    apply.onclick = () => {
      close();
      if (ed.items !== board || ed.focusFrameId !== focused || ed.readOnly || ed.inTransient) return;
      ed.selectExact(ids);
    };
    preview();
  });
}
