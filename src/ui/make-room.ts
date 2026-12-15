import type { Editor } from "../editor/editor";
import { isBoardFrame } from "../model/board-frames";
import { isEmptyBBox } from "../model/geometry";
import { planMakeRoom, type RoomAxis } from "../model/make-room";
import { isHidden, type BBox } from "../model/types";
import { paperColor, type Renderer } from "../render/renderer";
import type { WhiteyUI } from "./ui";
import "./make-room.css";

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

function fit(box: BBox, axis: RoomAxis, gap: number, w: number, h: number) {
  const width = Math.max(1, box.maxX - box.minX + (axis === "x" ? gap : 0));
  const height = Math.max(1, box.maxY - box.minY + (axis === "y" ? gap : 0));
  const scale = Math.min((w - 42) / width, (h - 42) / height);
  return { scale, x: (w - width * scale) / 2 - box.minX * scale, y: (h - height * scale) / 2 - box.minY * scale };
}

export function openMakeRoom(ui: WhiteyUI, ed: Editor, renderer: Renderer) {
  if (ed.readOnly || ed.presenting || ed.inTransient) return;
  const board = ed.items, selection = ed.selection;
  if (!board.some(it => !isHidden(it))) {
    ui.toast("Add something to the board first.");
    return;
  }
  const frames = board.filter(isBoardFrame).filter(f => !isHidden(f));
  const targets = new Set(ed.selectedItems().map(it => isBoardFrame(it) ? it.id : it.frameId));
  const selected = targets.size === 1 ? frames.find(f => targets.has(f.id)) : undefined;
  ui.openDialog((root, close) => {
    root.classList.add("make-room");
    root.innerHTML = `
      <header><h2>Make Room</h2><select aria-label="Scope"><option value="">Whole board</option></select></header>
      <div class="room-view">
        <div class="room-stage">
          <canvas role="img" aria-label="Make Room preview"></canvas>
          <div class="room-grip" aria-hidden="true"></div>
        </div>
        <p class="room-help">Tap to place the divider. Drag the handle to adjust the gap.</p>
      </div>
      <div class="room-controls">
        <div class="room-direction" role="group" aria-label="Open space">
          <button data-axis="y" title="Horizontal divider">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 5h18M12 9v11m-5-5 5 5 5-5"/></svg>Below
          </button>
          <button data-axis="x" title="Vertical divider">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 3v18M9 12h11m-5-5 5 5-5 5"/></svg>Right
          </button>
        </div>
        <label>Divider position<input type="number" step="any" required aria-label="Divider position"></label>
        <div class="room-gap">
          <label for="room-gap-size">Gap size</label>
          <div><button aria-label="Decrease gap">−</button>
            <input id="room-gap-size" type="number" inputmode="numeric" min="1" max="10000" value="100" required>
            <button aria-label="Increase gap">+</button></div>
        </div>
      </div>
      <footer><p role="status"></p>
        <div class="actions"><button class="secondary">Cancel</button><button class="primary">Apply</button></div>
      </footer>`;
    const scope = root.querySelector("select")!;
    const buttons = root.querySelectorAll<HTMLButtonElement>("[data-axis]");
    const [at, gap] = root.querySelectorAll("input");
    const [less, more] = root.querySelectorAll<HTMLButtonElement>(".room-gap button");
    const status = root.querySelector<HTMLElement>("[role=status]")!;
    const apply = root.querySelector<HTMLButtonElement>(".primary")!;
    const stage = root.querySelector<HTMLElement>(".room-stage")!;
    const grip = root.querySelector<HTMLElement>(".room-grip")!;
    const canvas = root.querySelector("canvas")!;
    stage.style.backgroundColor = paperColor(ed.look);
    frames.forEach((f, i) => scope.add(new Option(`Frame ${i + 1} · ${f.frame}${f.locked ? " (locked)" : ""}`, f.id)));
    scope.hidden = !frames.length;
    scope.value = selected?.id ?? "";
    let axis: RoomAxis = "y";
    let plan = planMakeRoom(board, scope.value || undefined);
    let next = board;
    let view = { x: 0, y: 0, scale: 1 };
    let drag: { id: number; start: number; gap: number; at: number; resize: boolean } | undefined;
    let tick = 0;

    // Keep the scale fixed under the pointer. Refitting on every move would
    // make the grip slide away from the user's finger as the board widens.
    function draw(conflict?: BBox) {
      const w = stage.clientWidth, h = stage.clientHeight;
      if (w < 48 || h < 48 || isEmptyBBox(plan.bounds)) return;
      const amount = gap.valueAsNumber, pos = at.valueAsNumber;
      if (!drag) view = fit(plan.bounds, axis, amount, w, h);
      const { x, y, scale } = view;
      const dpr = Math.min(2, window.devicePixelRatio);
      const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const vertical = axis === "x";
      const start = view[axis] + pos * scale;
      const size = amount * scale;
      const end = start + size;
      ctx.fillStyle = conflict ? "#e850671f" : "#7964ec22";
      if (vertical) ctx.fillRect(start, 0, size, h);
      else ctx.fillRect(0, start, w, size);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      renderer.drawItemsAt(ctx, next, dpr * scale, board);
      ctx.restore();
      ctx.strokeStyle = conflict ? "#c8374d" : "#6651c9";
      ctx.lineWidth = 1.7;
      if (conflict) {
        ctx.strokeRect(x + conflict.minX * scale - 3, y + conflict.minY * scale - 3,
          (conflict.maxX - conflict.minX) * scale + 6, (conflict.maxY - conflict.minY) * scale + 6);
      }
      for (const offset of [start, end]) {
        ctx.setLineDash(offset === start ? [5, 4] : []);
        ctx.beginPath();
        if (vertical) { ctx.moveTo(offset, 0); ctx.lineTo(offset, h); }
        else { ctx.moveTo(0, offset); ctx.lineTo(w, offset); }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      grip.style.left = vertical ? clamp(end, 15, w - 15) + "px" : "50%";
      grip.style.top = vertical ? "50%" : clamp(end, 15, h - 15) + "px";
      stage.classList.toggle("room-conflict", !!conflict);
    }

    function refresh() {
      cancelAnimationFrame(tick);
      tick = 0;
      const result = plan.preview(axis, at.valueAsNumber, gap.valueAsNumber);
      next = result.items;
      apply.disabled = next === board;
      const action = axis === "x" ? "right" : "down";
      const move = result.moved === 1 ? "1 item moves" : result.moved + " items move";
      status.textContent = result.error || `${move} ${action}.` +
        (scope.value ? " The frame expands." : "") + (plan.pinned ? " Locked or hidden items stay put." : "");
      status.classList.toggle("room-error", !!result.error);
      if (gap.validity.valid && at.validity.valid) draw(result.conflict);
    }
    function resetDivider() {
      stage.dataset.direction = axis;
      for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.axis === axis));
      at.valueAsNumber = plan.suggest(axis);
      refresh();
    }
    for (const b of buttons) b.onclick = () => { axis = b.dataset.axis as RoomAxis; resetDivider(); };
    scope.onchange = () => { plan = planMakeRoom(board, scope.value || undefined); resetDivider(); };
    at.oninput = gap.oninput = refresh;
    for (const b of [less, more]) b.onclick = () => {
      gap.valueAsNumber = clamp(Math.round(gap.valueAsNumber || 0) + (b === less ? -10 : 10), 1, 10000);
      refresh();
    };

    function position(e: PointerEvent) {
      const box = canvas.getBoundingClientRect();
      return axis === "x" ? e.clientX - box.left : e.clientY - box.top;
    }
    function update(e: PointerEvent) {
      if (drag?.id !== e.pointerId) return;
      const p = position(e);
      if (drag.resize) gap.valueAsNumber = clamp(Math.round(drag.gap + (p - drag.start) / view.scale), 1, 10000);
      else at.valueAsNumber = Math.round((p - view[axis]) / view.scale);
      if (!tick) tick = requestAnimationFrame(refresh);
    }
    stage.onpointerdown = e => {
      if (drag || e.button !== 0 || !gap.validity.valid) return;
      e.preventDefault();
      stage.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, start: position(e), gap: gap.valueAsNumber, at: at.valueAsNumber,
        resize: grip.contains(e.target as Node) };
      update(e);
    };
    stage.onpointermove = update;
    stage.onpointerup = e => {
      if (drag?.id !== e.pointerId) return;
      update(e);
      drag = undefined;
      refresh();
    };
    stage.onpointercancel = stage.onlostpointercapture = e => {
      if (drag?.id !== e.pointerId) return;
      gap.valueAsNumber = drag.gap;
      at.valueAsNumber = drag.at;
      drag = undefined;
      refresh();
    };

    root.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;
    apply.onclick = () => {
      if (drag || next === board) return;
      close();
      if (ed.readOnly || ed.presenting || ed.inTransient || board !== ed.items || selection !== ed.selection) {
        ui.toast("Your board or selection changed. Open Make Room again.", 3200);
        return;
      }
      ed.commit(next, "Make Room");
    };
    resetDivider();
    // openDialog attaches the root after the builder returns.
    const observer = new ResizeObserver(() => { if (stage.clientWidth) refresh(); });
    observer.observe(stage);
    queueMicrotask(() => {
      const dialog = root.closest("dialog");
      if (!dialog) return observer.disconnect();
      const cleanup = () => {
        if (dialog.open && root.isConnected) return;
        observer.disconnect();
        cancelAnimationFrame(tick);
        dialog.removeEventListener("close", cleanup);
      };
      dialog.addEventListener("close", cleanup);
    });
  });
}
