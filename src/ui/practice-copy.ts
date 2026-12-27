import { SHEET } from "../model/academy";
import { itemsBBox } from "../model/geometry";
import { canPracticeCopy, practiceInk, practiceView } from "../model/practice-copy";
import { practicePad, type PracticeDraft } from "./academy";
import type { StudioDeps } from "./export";
import { ICONS, LOGO } from "./icons";
import "./practice-copy.css";

export function openPracticeCopy(deps: StudioDeps): void {
  const { editor, ui, assets, renderer } = deps;
  if (editor.readOnly || editor.inTransient || editor.presenting) return;
  const reference = editor.selectedItems();
  if (!canPracticeCopy(reference)) {
    ui.toast("Select one picture or a sketch to practice.");
    return;
  }
  const source = reference[0];
  if (source.type === "image" && !assets.bitmap(source.src)) {
    const selection = editor.selection;
    void assets.whenLoaded([source.src]).then(() => {
      if (editor.selection !== selection || ui.dialog.open) return;
      if (assets.bitmap(source.src)) openPracticeCopy(deps);
      else ui.toast("This picture is unavailable. Try another reference.");
    });
    return;
  }

  const box = itemsBBox(reference);
  ui.openDialog((root, close) => {
    root.classList.add("academy", "practice-copy");
    root.innerHTML = `<header>
      <h2>${LOGO} Practice from this</h2>
      <div class="practice-modes" role="group" aria-label="Drawing mode">
        <button class="practice-trace">Trace</button>
        <button class="practice-second">Second try</button>
      </div>
      <button class="academy-close" aria-label="Close practice">${ICONS.close}</button>
    </header>
    <section class="practice-content">
      <p>Trace the faded ${source.type === "image" ? "picture" : "sketch"}. Hide the guide to check your lines.</p>
      <div class="practice-sheets">
        <div class="practice-source">
          <div class="practice-caption">
            <div class="practice-modes" role="group" aria-label="Compare with">
              <button class="practice-original">Original</button>
              <button class="practice-first">First try</button>
            </div>
          </div>
          <div class="academy-paper">
            <canvas aria-label="Practice reference" role="img"></canvas>
          </div>
        </div>
        <div class="practice-live">
          <div class="practice-caption">${ICONS.pen} Draw here</div>
          <div class="academy-paper">
            <canvas class="academy-ink" aria-label="Practice pad"></canvas>
          </div>
        </div>
      </div>
      <footer class="academy-tools">
        <button class="academy-undo" title="Undo (Ctrl+Z)" aria-label="Undo">${ICONS.undo}<span>Undo</span></button>
        <button class="academy-retry" title="Clear this try" aria-label="Retry">${ICONS.trash}<span>Retry</span></button>
        <button class="practice-hide"></button>
        <label>Guide <input type="range" min="0" max="100" step="5" value="35" aria-label="Guide opacity"><output></output></label>
        <button class="academy-add" title="Keep this try as editable ink">${ICONS.pen}Add to board</button>
      </footer>
      <small class="academy-note">Add to board keeps only the current try. Closing discards both drafts.</small>
    </section>`;

    const find = <T extends Element = HTMLButtonElement>(selector: string) => root.querySelector<T>(selector)!;
    const guide = find<HTMLCanvasElement>(".practice-source canvas");
    const canvas = find<HTMLCanvasElement>(".academy-ink");
    const slider = find<HTMLInputElement>("input");
    const hide = find(".practice-hide");
    const first = find(".practice-first");
    const original = find(".practice-original");
    const trace = find(".practice-trace");
    const second = find(".practice-second");
    const traceDraft: PracticeDraft = { ink: [] };
    const secondDraft: PracticeDraft = { ink: [] };
    let draft = traceDraft;
    let compareFirst = false;
    let lastOpacity = slider.value;
    const pad = practicePad(root, deps, () => draft, editor.paper);
    guide.width = canvas.width;
    guide.height = canvas.height;
    const scale = guide.width / SHEET.width;

    // The guide never shares a drawing surface or undo history with the learner's ink.
    function paintGuide() {
      const ctx = guide.getContext("2d")!;
      ctx.clearRect(0, 0, guide.width, guide.height);
      const previous = draft === secondDraft && compareFirst;
      const view = previous ? { x: 0, y: 0, zoom: 1 } : practiceView(box);
      const k = scale * view.zoom;
      ctx.save();
      ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
      renderer.drawItemsAt(ctx, previous ? traceDraft.ink : reference, k);
      ctx.restore();
      first.setAttribute("aria-pressed", String(previous));
      original.setAttribute("aria-pressed", String(!previous));
    }
    function opacity() {
      const hidden = slider.value === "0";
      if (!hidden) lastOpacity = slider.value;
      guide.style.opacity = draft === traceDraft ? String(Number(slider.value) / 100) : "1";
      slider.setAttribute("aria-valuetext", slider.value + "%");
      find("output").textContent = slider.value + "%";
      const text = hidden ? "Show guide" : "Hide guide";
      if (hide.title === text) return;
      hide.innerHTML = (hidden ? ICONS.eye : ICONS.eyeOff) + `<span>${text}</span>`;
      hide.title = text;
      hide.setAttribute("aria-label", text);
    }
    function choose(next: PracticeDraft) {
      draft = next;
      const comparing = draft === secondDraft;
      root.classList.toggle("comparing", comparing);
      trace.setAttribute("aria-pressed", String(!comparing));
      second.setAttribute("aria-pressed", String(comparing));
      first.disabled = !traceDraft.ink.length;
      if (first.disabled) compareFirst = false;
      pad.refresh();
      paintGuide();
      opacity();
    }

    trace.onclick = () => choose(traceDraft);
    second.onclick = () => choose(secondDraft);
    original.onclick = () => { compareFirst = false; paintGuide(); };
    first.onclick = () => { compareFirst = true; paintGuide(); };
    slider.oninput = opacity;
    hide.onclick = () => {
      slider.value = slider.value === "0" ? lastOpacity : "0";
      opacity();
    };
    find(".academy-close").onclick = close;
    find(".academy-add").onclick = () => {
      if (!draft.ink.length || editor.readOnly || editor.inTransient || editor.presenting || !root.isConnected || !ui.dialog.open) return;
      const ink = practiceInk(draft.ink, box, editor.view.zoom, editor.viewportW, editor.viewportH);
      const ids = ink.map((s) => s.id);
      editor.setTool("lasso");
      editor.commit([...editor.items, ...ink], "Add practice drawing", ids);
      editor.revealItems(ids);
      close();
    };
    function cleanup() {
      if (root.isConnected && ui.dialog.open) return;
      ui.dialog.removeEventListener("close", cleanup);
      pad.dispose();
      guide.width = 0;
      root.replaceChildren();
    }
    ui.dialog.addEventListener("close", cleanup);
    choose(traceDraft);
  });
}
