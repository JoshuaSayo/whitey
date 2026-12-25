import { screenToWorld, worldToScreen, zoomAt } from "../editor/camera";
import type { Editor } from "../editor/editor";
import { frameMembers } from "../model/board-frames";
import { bboxIntersects, isEmptyBBox, itemBBox, itemsBBox } from "../model/geometry";
import { insidePanel, isPanel, withContents } from "../model/masks";
import { mostCopies, planRepeat, repeatItems, type RepeatLayout, type RepeatPlan } from "../model/repeat";
import { isHidden, type BBox, type Panel, type Vec } from "../model/types";
import { clipPanel } from "../render/masks";
import type { Renderer } from "../render/renderer";
import type { WhiteyUI } from "./ui";
import "./place-section.css";
import "./repeat.css";

/** Repeat: drag across an area to fill it with copies of the selection. The board changes only on Add. */
export function openRepeat(ui: WhiteyUI, ed: Editor, renderer: Renderer): void {
  const board = ed.items, original = ed.view;
  const writable = () => !ed.readOnly && !ed.presenting && !ed.inTransient && ed.items === board;
  if (!writable()) return;
  const ids = withContents(board, frameMembers(board, ed.selection));
  const drawing = board.filter((it) => ids.has(it.id));
  // What sticks out of a panel is hidden, so its size counts and its contents don't.
  const box = itemsBBox(drawing.filter((it) => !isHidden(it) && (!it.panelId || !ids.has(it.panelId))));
  if (isEmptyBBox(box)) return;
  const w = box.maxX - box.minX, h = box.maxY - box.minY, size = Math.max(w, h);
  const most = mostCopies(drawing);
  const panels = drawing.some(isPanel) ? [] : board.filter(isPanel).filter((p) => !isHidden(p) && !p.locked).reverse();
  const home = panels.find((p) => p.id === drawing[0].panelId);

  ui.openDialog((root, close) => {
    root.classList.add("place-section", "repeat");
    root.innerHTML = `
      <div class="placement-stage" tabindex="0" autofocus role="group" aria-label="Area to fill" aria-describedby="repeat-hint">
        <canvas aria-hidden="true"></canvas>
      </div>
      <div class="placement-controls">
        <div><strong>Repeat</strong><span id="repeat-hint" role="status"></span></div>
        <div class="repeat-options">
          <div class="repeat-layouts" role="group" aria-label="Pattern">
            <button data-layout="grid"><svg viewBox="0 0 24 18" aria-hidden="true"><path d="M4 4h.01M12 4h.01M20 4h.01M4 14h.01M12 14h.01M20 14h.01"/></svg>Rows</button>
            <button data-layout="brick"><svg viewBox="0 0 24 18" aria-hidden="true"><path d="M4 4h.01M12 4h.01M20 4h.01M8 14h.01M16 14h.01"/></svg>Staggered</button>
          </div>
          <label>Gap <input type="range" min="0" max="200" step="5" value="25"></label>
        </div>
        <button class="secondary">Cancel</button>
        <button class="primary">Add</button>
      </div>`;
    const find = <T extends Element>(q: string) => root.querySelector<T>(q)!;
    const stage = find<HTMLElement>(".placement-stage"), canvas = find<HTMLCanvasElement>("canvas");
    const hint = find<HTMLElement>("#repeat-hint"), gap = find<HTMLInputElement>("input"), add = find<HTMLButtonElement>(".primary");
    const layouts = root.querySelectorAll<HTMLButtonElement>("[data-layout]");
    const open = () => root.isConnected && ui.dialog.open;
    let layout: RepeatLayout = "grid";
    let panel: Panel | undefined = home;
    let area: BBox = home ? itemBBox(home) : { minX: box.minX - 1.2 * w - 0.3 * size, minY: box.minY - 1.2 * h - 0.3 * size, maxX: box.maxX + 1.2 * w + 0.3 * size, maxY: box.maxY + 1.2 * h + 0.3 * size };
    let plan: RepeatPlan | null = null;
    let drag: { id: number; from: Vec; area: BBox; panel?: Panel } | undefined;
    let accepted = false, frame = 0;
    const step = () => (Number(gap.value) / 100) * size;

    // The drawing is painted once. Every copy in the preview is that picture.
    const stamp = document.createElement("canvas");
    const pad = size * 0.1 + 4;
    let stampScale = 0;
    function drawStamp(scale: number) {
      const s = Math.min(scale, 2048 / (size + 2 * pad));
      if (s === stampScale) return;
      stampScale = s;
      stamp.width = Math.ceil((w + 2 * pad) * s);
      stamp.height = Math.ceil((h + 2 * pad) * s);
      const ctx = stamp.getContext("2d")!;
      ctx.scale(s, s);
      ctx.translate(pad - box.minX, pad - box.minY);
      renderer.drawItemsAt(ctx, drawing, s);
    }

    function paint() {
      frame = 0;
      if (!open()) return;
      const { x, y, zoom } = ed.view, ratio = Math.min(devicePixelRatio, 2);
      const width = Math.round(stage.clientWidth * ratio), height = Math.round(stage.clientHeight * ratio);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const ctx = canvas.getContext("2d")!, k = zoom * ratio;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.setTransform(k, 0, 0, k, -x * k, -y * k);
      if (plan) {
        drawStamp(k);
        ctx.save();
        if (panel) clipPanel(ctx, panel);
        const seen: BBox = { minX: x, minY: y, maxX: x + width / k, maxY: y + height / k };
        for (const o of plan.offsets) {
          const at = { minX: box.minX + o.x - pad, minY: box.minY + o.y - pad, maxX: box.maxX + o.x + pad, maxY: box.maxY + o.y + pad };
          if (bboxIntersects(at, seen)) ctx.drawImage(stamp, at.minX, at.minY, stamp.width / stampScale, stamp.height / stampScale);
        }
        ctx.restore();
      }
      ctx.lineWidth = 2 / zoom;
      ctx.setLineDash([8 / zoom, 6 / zoom]);
      ctx.strokeStyle = plan ? "#6450dc" : "#bf530c";
      ctx.strokeRect(area.minX, area.minY, area.maxX - area.minX, area.maxY - area.minY);
    }

    function refresh() {
      plan = planRepeat(box, area, layout, step(), most, panel);
      for (const b of layouts) b.setAttribute("aria-pressed", String(b.dataset.layout === layout));
      const n = plan?.offsets.length ?? 0;
      add.disabled = !n;
      const text = !plan ? "Too many copies. Drag a smaller area or widen the gap."
        : !n ? "Drag across a bigger area."
        : `${n} ${n === 1 ? "copy" : "copies"}. Drag across the area to fill.`;
      if (hint.textContent !== text) hint.textContent = text;
      frame ||= requestAnimationFrame(paint);
    }

    for (const b of layouts) b.onclick = () => { layout = b.dataset.layout as RepeatLayout; refresh(); };
    gap.oninput = refresh;

    const worldAt = (e: PointerEvent) => screenToWorld(ed.view, e.clientX, e.clientY);
    stage.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary || drag || !writable()) return;
      e.preventDefault();
      stage.focus({ preventScroll: true });
      stage.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, from: worldAt(e), area, panel };
    };
    stage.onpointermove = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const a = drag.from, b = worldAt(e);
      // A tap or a small slip keeps the area.
      if (area === drag.area && Math.hypot(b.x - a.x, b.y - a.y) * ed.view.zoom < 8) return;
      // As with ink, a drag that starts in a panel stays in it.
      panel = panels.find((p) => insidePanel(p, a));
      area = { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
      if (panel) {
        const p = itemBBox(panel);
        area = { minX: Math.max(area.minX, p.minX), minY: Math.max(area.minY, p.minY), maxX: Math.min(area.maxX, p.maxX), maxY: Math.min(area.maxY, p.maxY) };
      }
      refresh();
    };
    stage.onpointerup = () => (drag = undefined);
    stage.onpointercancel = stage.onlostpointercapture = () => {
      if (!drag) return;
      ({ area, panel } = drag);
      drag = undefined;
      refresh();
    };
    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (!drag) ed.setView(zoomAt(ed.view, e.clientX, e.clientY, Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 300)));
    }, { passive: false });

    root.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); return close(); }
      if (e.target !== stage || drag) return;
      if (e.key === "Enter") { e.preventDefault(); return add.click(); }
      // Right and down add a column or a row, left and up take one away.
      const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
      const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
      if (!dx && !dy) return;
      e.preventDefault();
      area = {
        ...area,
        maxX: Math.max(area.minX + w, area.maxX + dx * (w + step())),
        maxY: Math.max(area.minY + h, area.maxY + dy * (h + step())),
      };
      refresh();
    };

    /** Room to see the first copies around the drawing, above the controls. */
    function showArea() {
      const inset = ui.chromeInsets(), bottom = find<HTMLElement>(".placement-controls").getBoundingClientRect().top - 12;
      const from = worldToScreen(ed.view, area.minX, area.minY), to = worldToScreen(ed.view, area.maxX, area.maxY);
      if (from.x >= 0 && from.y >= 0 && to.x <= stage.clientWidth && to.y <= bottom) return;
      const roomW = stage.clientWidth - 32, top = Math.min(inset.top, bottom / 4), roomH = bottom - top;
      const zoom = Math.min(ed.view.zoom, roomW / (area.maxX - area.minX), roomH / (area.maxY - area.minY));
      ed.setView({ zoom, x: (area.minX + area.maxX) / 2 - stage.clientWidth / 2 / zoom, y: (area.minY + area.maxY) / 2 - (top + roomH / 2) / zoom });
    }
    let placed = false;
    const observer = new ResizeObserver(() => {
      // The first size arrives once the dialog is on screen.
      if (!placed && stage.clientWidth) {
        placed = true;
        showArea();
      }
      frame ||= requestAnimationFrame(paint);
    });
    observer.observe(stage);
    const off = ed.onChange((kinds) => {
      if (!open()) return;
      if (kinds.has("load") || !writable()) {
        close();
        ui.toast("The board changed. Please repeat it again.");
      } else if (kinds.has("view")) frame ||= requestAnimationFrame(paint);
    });
    function finished() {
      // A previous dialog can dispatch its close event after this one opens.
      if (open()) return;
      off();
      observer.disconnect();
      ui.dialog.removeEventListener("close", finished);
      if (!accepted && ed.items === board) ed.setView(original);
      canvas.width = canvas.height = stamp.width = stamp.height = 0;
    }
    ui.dialog.addEventListener("close", finished);
    find<HTMLButtonElement>(".secondary").onclick = close;
    add.onclick = () => {
      if (!plan?.offsets.length || drag || !writable()) return;
      const next = repeatItems(board, ids, plan, panel);
      accepted = true;
      close();
      ed.commit(next.items, "Repeat", next.pattern);
    };

    refresh();
  });
}
