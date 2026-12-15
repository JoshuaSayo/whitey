import type { Editor } from "../editor/editor";
import { isConnector } from "../model/connectors";
import { itemsBBox } from "../model/geometry";
import { planTidy, type TidyMode } from "../model/tidy";
import { isHidden, type Item } from "../model/types";
import { paperColor, type Renderer } from "../render/renderer";
import { ICONS } from "./icons";
import type { WhiteyUI } from "./ui";
import "./tidy.css";

function diagram(boxes: number[][]) {
  const colors = ["#bdb2ff", "#ffdb81", "#96dfcf", "#ffabb2"];
  return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
    ${boxes.map(([x, y, w, h], i) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"
      rx="1.5" stroke="#493e57" stroke-width="1.4" fill="${colors[i]}"/>`).join("")}</svg>`;
}

const modes: [TidyMode, string, string][] = [
  ["row", "Row", diagram([[2, 6, 5, 12], [9.5, 6, 5, 12], [17, 6, 5, 12]])],
  ["column", "Column", diagram([[6, 2, 12, 5], [6, 9.5, 12, 5], [6, 17, 12, 5]])],
  ["grid", "Grid", diagram([[3, 3, 7.5, 7.5], [13.5, 3, 7.5, 7.5], [3, 13.5, 7.5, 7.5], [13.5, 13.5, 7.5, 7.5]])],
  ["left", "Align left", ICONS.alignLeft],
  ["center", "Align center", ICONS.alignCenter],
  ["right", "Align right", ICONS.alignRight],
];

// Draw on a separate surface. Neither history nor the autosave sees a preview.
function drawPreview(canvas: HTMLCanvasElement, renderer: Renderer, items: readonly Item[], ids: ReadonlySet<string>) {
  const shown = items.filter(it => !isHidden(it) && (ids.has(it.id) ||
    (isConnector(it) && it.connector.from && it.connector.to && ids.has(it.connector.from) && ids.has(it.connector.to))));
  const box = itemsBBox(shown.filter(it => !it.panelId || it.bleed));
  const w = Math.max(1, box.maxX - box.minX), h = Math.max(1, box.maxY - box.minY);
  const scale = Math.min((canvas.width - 64) / w, (canvas.height - 56) / h);
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate((canvas.width - w * scale) / 2, (canvas.height - h * scale) / 2);
  ctx.scale(scale, scale);
  ctx.translate(-box.minX, -box.minY);
  renderer.drawItemsAt(ctx, shown, scale);
  ctx.restore();
}

export function openTidy(ui: WhiteyUI, ed: Editor, renderer: Renderer): void {
  if (ed.readOnly || ed.presenting || ed.inTransient) return;
  const board = ed.items, selection = ed.selection;
  const plan = planTidy(board, selection);
  if (plan.count < 2) {
    ui.toast("Select at least two movable items. A group, panel or mind map counts as one.", 3800);
    return;
  }
  ui.openDialog((root, close) => {
    root.classList.add("tidy");
    root.innerHTML = `
      <h2>Tidy Up <span>${plan.count} items</span></h2>
      <div class="tidy-modes" role="group" aria-label="Layout">
        ${modes.map(([key, name, icon]) => `<button data-mode="${key}">${icon}${name}</button>`).join("")}
      </div>
      <div class="tidy-options">
        <label>Even gap <input type="number" inputmode="numeric" min="0" max="10000" value="24" required></label>
        <label>Columns <input type="number" inputmode="numeric" min="1" max="${plan.count}"
          value="${Math.ceil(Math.sqrt(plan.count))}" required></label>
      </div>
      <p class="tidy-hint" role="status"></p>
      <figure>
        <figcaption>Preview</figcaption>
        <canvas width="960" height="360" role="img" aria-label="Layout preview"></canvas>
      </figure>
      ${plan.skipped ? '<p class="tidy-skipped">Locked or hidden sets stay put. Include the panel or map root to move its contents.</p>' : ""}
      <div class="actions">
        <button class="secondary">Cancel</button>
        <button class="primary">Apply</button>
      </div>`;
    const buttons = root.querySelectorAll<HTMLButtonElement>("[data-mode]");
    const options = root.querySelector<HTMLElement>(".tidy-options")!;
    const [gap, columns] = root.querySelectorAll("input");
    const hint = root.querySelector<HTMLElement>(".tidy-hint")!;
    const canvas = root.querySelector("canvas")!;
    canvas.style.background = paperColor(ed.look);
    const apply = root.querySelector<HTMLButtonElement>(".primary")!;
    let mode: TidyMode = "grid";
    let preview = board;

    function refresh() {
      const spaced = mode === "row" || mode === "column" || mode === "grid";
      for (const b of buttons) b.setAttribute("aria-pressed", String(mode === b.dataset.mode));
      options.hidden = !spaced;
      columns.parentElement!.hidden = mode !== "grid";
      const error = spaced && !gap.validity.valid ? "Enter a whole gap from 0 to 10,000."
        : mode === "grid" && !columns.validity.valid ? `Choose 1 to ${plan.count} columns.` : "";
      apply.disabled = true;
      if (error) {
        hint.textContent = error;
        return;
      }
      preview = plan.arrange(mode, gap.valueAsNumber, columns.valueAsNumber);
      drawPreview(canvas, renderer, preview, plan.ids);
      apply.disabled = preview === board;
      hint.textContent = apply.disabled ? "The selection already matches this layout."
        : !spaced ? "Only horizontal positions change. Items may overlap."
        : mode === "grid" ? "Items fit into cells sized by the widest and tallest in each column and row."
        : mode === "row" ? "Keep left-to-right order with equal gaps."
        : "Keep top-to-bottom order with equal gaps.";
    }
    for (const b of buttons) b.onclick = () => { mode = b.dataset.mode as TidyMode; refresh(); };
    gap.oninput = columns.oninput = refresh;
    root.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;
    apply.onclick = () => {
      close();
      if (ed.readOnly || ed.presenting || ed.inTransient || board !== ed.items || selection !== ed.selection) {
        ui.toast("Your selection changed. Open Tidy Up again.", 3000);
        return;
      }
      ed.commit(preview, "Tidy Up");
    };
    refresh();
  });
}
