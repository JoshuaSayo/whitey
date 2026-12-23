import type { Editor } from "../editor/editor";
import { isConnector } from "../model/connectors";
import { bboxIntersects, inflate, itemBBox, itemsBBox } from "../model/geometry";
import { newId } from "../model/ids";
import { planInsertStep } from "../model/insert-step";
import { newSketch } from "../model/sketch";
import { fitShapeLabel } from "../model/shape-label";
import { isHidden, type NoteItem, type ShapeItem } from "../model/types";
import { noteLayout, paperColor, type Renderer } from "../render/renderer";
import { ICONS } from "./icons";
import type { WhiteyUI } from "./ui";
import "./insert-step.css";

export function openInsertStep(ui: WhiteyUI, ed: Editor, renderer: Renderer, item: ShapeItem) {
  if (ed.readOnly || ed.presenting || ed.inTransient || !isConnector(item)) return;
  const board = ed.items, selection = ed.selection;
  if (!board.includes(item) || !selection.has(item.id)) return;
  const { from, to } = item.connector;
  const stepId = newId();
  // The new box matches the arrow it goes into.
  const look = item.sketch ? { sketch: newSketch() } : {};
  ui.openDialog((root, close) => {
    root.classList.add("insert-step");
    root.innerHTML = `
      <header><h2>Insert step</h2><button type="button" class="step-zoom" hidden>See layout</button></header>
      <div class="step-stage"><canvas role="img" aria-label="Step preview"></canvas></div>
      <div class="step-fields">
        <div role="group" aria-label="Step type">
          <button data-kind="box">${ICONS.rect}Box</button>
          <button data-kind="note">${ICONS.note}Sticky note</button>
        </div>
        <label class="step-text">Step text<input type="text" maxlength="80" value="New step"></label>
        <label class="step-room" hidden><input type="checkbox">Make Room</label>
        <p role="status"></p>
      </div>
      <div class="actions"><button class="secondary">Cancel</button><button class="primary">Insert</button></div>`;
    const canvas = root.querySelector("canvas")!;
    const ctx = canvas.getContext("2d")!;
    const buttons = root.querySelectorAll<HTMLButtonElement>("[data-kind]");
    const [field, room] = root.querySelectorAll("input");
    const status = root.querySelector<HTMLElement>("[role=status]")!;
    const apply = root.querySelector<HTMLButtonElement>(".primary")!;
    const zoom = root.querySelector<HTMLButtonElement>(".step-zoom")!;
    canvas.style.backgroundColor = paperColor(ed.look);
    let preview: ReturnType<typeof planInsertStep>;
    let kind = "box", overview = false;

    function draw() {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(2, window.devicePixelRatio);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const items = preview.items;
      const focus = new Set([from, to, item.id, stepId]);
      const shown = items.filter(it => !isHidden(it) && (overview || focus.has(it.id) ||
        (isConnector(it) && it.connector.from === stepId)));
      const box = itemsBBox(shown);
      const w = Math.max(1, box.maxX - box.minX), h = Math.max(1, box.maxY - box.minY);
      const scale = Math.min((canvas.width - 28 * dpr) / w, (canvas.height - 28 * dpr) / h);
      const area = inflate(box, 16 * dpr / scale);
      ctx.setTransform(scale, 0, 0, scale, (canvas.width - w * scale) / 2 - box.minX * scale,
        (canvas.height - h * scale) / 2 - box.minY * scale);
      renderer.drawItemsAt(ctx, items.filter(it => bboxIntersects(area, itemBBox(it))), scale);
    }

    function refresh() {
      const text = field.value.trim();
      const note: NoteItem = { id: stepId, type: "note", x: 0, y: 0, w: 180, h: 104,
        text, color: ed.noteColor, fontSize: 18 };
      const target = kind === "note" ? { ...note, h: Math.max(note.h, noteLayout(ctx, note).height) } :
        fitShapeLabel({ id: stepId, type: "shape", kind: "rect", x1: 0, y1: 0, x2: 148, y2: 76,
          fill: true, width: 2, color: item.color, ...look }, text);
      preview = planInsertStep(board, item.id, target, room.checked);
      for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.kind === kind));
      room.parentElement!.hidden = !preview.needsRoom;
      if (!preview.needsRoom) room.checked = false;
      zoom.hidden = !preview.moved;
      if (zoom.hidden) overview = false;
      zoom.textContent = overview ? "See step" : "See layout";
      apply.disabled = !preview.step || !text;
      const { moved, axis, gap } = preview;
      const movement = (moved === 1 ? "1 item moves " : moved + " items move ") +
        (axis === "x" ? "right" : "down") + " by " + gap + " units." + (preview.step?.frameId ? " The frame expands." : "");
      status.textContent = !text ? "Enter the step text." : preview.error ||
        (moved ? movement : "The other items stay in place.");
      status.classList.toggle("step-error", !!preview.error && (!preview.needsRoom || room.checked));
      draw();
    }

    for (const b of buttons) b.onclick = () => { kind = b.dataset.kind!; refresh(); };
    zoom.onclick = () => {
      overview = !overview;
      zoom.textContent = overview ? "See step" : "See layout";
      draw();
    };
    room.onchange = field.oninput = refresh;
    field.autofocus = !ui.isPhone();
    field.onfocus = () => { if (field.value === "New step") field.select(); };
    field.onkeydown = e => {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); apply.click(); }
    };
    root.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;
    apply.onclick = () => {
      if (!preview.step || apply.disabled) return;
      close();
      if (ed.readOnly || ed.presenting || ed.inTransient || board !== ed.items || selection !== ed.selection) {
        ui.toast("Your board or selection changed. Open Insert step again.", 3200);
        return;
      }
      ed.commit(preview.items, "Insert step", [stepId]);
      ed.revealItems([stepId]);
    };
    refresh();

    // On phones the keyboard can shrink the visible area without resizing
    // the page. Keep the shared dialog inside that area while editing.
    const dialog = ui.dialog, viewport = window.visualViewport;
    const fit = () => {
      const top = viewport?.offsetTop ?? 0, h = viewport?.height ?? innerHeight;
      root.classList.toggle("step-compact", h < 440);
      dialog.style.setProperty("--step-top", top + "px");
      dialog.style.setProperty("--step-bottom", Math.max(0, innerHeight - top - h) + "px");
    };
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    const cleanup = () => {
      if (dialog.open && root.isConnected) return;
      observer.disconnect();
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      dialog.removeEventListener("close", cleanup);
      if (!dialog.open) {
        dialog.style.removeProperty("--step-top");
        dialog.style.removeProperty("--step-bottom");
      }
    };
    dialog.addEventListener("close", cleanup);
  });
}
