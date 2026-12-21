import { screenToWorld, worldToScreen, zoomAt } from "../editor/camera";
import type { Editor } from "../editor/editor";
import { copySectionItems } from "../model/section";
import { bboxContainsPoint, bboxIntersects, isEmptyBBox, isPickable, itemBBox, itemsBBox } from "../model/geometry";
import { translateAll } from "../model/paste";
import { suggestPlacement } from "../model/placement";
import { isHidden, type BBox, type Item, type Vec } from "../model/types";
import type { Renderer } from "../render/renderer";
import type { WhiteyUI } from "./ui";
import "./place-section.css";

const hints = {
  oversized: "Too big to fit. Tap or use arrows.",
  blocked: "No clear space. Tap or use arrows.",
  overlap: "This overlaps existing work.",
  ready: "Tap, drag or use the arrow keys.",
  checking: "Checking the source board…",
};

interface PlaceOptions {
  at?: Vec;
  current?: () => boolean | Promise<boolean>;
  label?: string;
}

export function placeSection(ui: WhiteyUI, ed: Editor, renderer: Renderer, items: readonly Item[], options: PlaceOptions = {}): void {
  const board = ed.items, original = ed.view;
  const writable = () => !ed.readOnly && !ed.presenting && !ed.inTransient && ed.items === board;
  if (!writable()) return;
  const copy = copySectionItems(items, board);
  const bounds = itemsBBox(copy);
  if (isEmptyBBox(bounds)) return;
  const w = (bounds.maxX - bounds.minX) / 2, h = (bounds.maxY - bounds.minY) / 2;
  const occupied = board.filter(it => !isHidden(it)).map(itemBBox);

  ui.openDialog((root, close) => {
    root.classList.add("place-section");
    root.innerHTML = `
      <div class="placement-stage" tabindex="0" autofocus role="group"
           aria-label="Position copy" aria-describedby="placement-hint">
        <canvas aria-hidden="true"></canvas>
      </div>
      <div class="placement-controls">
        <div><strong>Position copy</strong><span id="placement-hint" role="status"><span></span></span></div>
        <button class="secondary">Cancel</button>
        <button class="primary" disabled>Place copy</button>
      </div>`;
    const stage = root.querySelector<HTMLElement>(".placement-stage")!;
    const ghost = stage.querySelector("canvas")!;
    const controls = root.querySelector<HTMLElement>(".placement-controls")!;
    const hint = controls.querySelector("#placement-hint > span")!;
    // Size the grid for every hint before positioning the copy. Only the
    // active message contributes text to the live region.
    for (const message of Object.values(hints)) {
      const sample = document.createElement("span");
      sample.setAttribute("aria-hidden", "true");
      sample.dataset.sample = message;
      hint.after(sample);
    }
    const place = controls.querySelector<HTMLButtonElement>(".primary")!;
    const open = () => root.isConnected && ui.dialog.open;
    let preview = original, visible: BBox, center: Vec | undefined = options.at;
    let manual = !!center, busy = false, accepted = false;
    let drag: { id: number; offset: Vec; from: Vec; manual: boolean } | undefined;

    function footprint(p: Vec): BBox {
      return { minX: p.x - w, minY: p.y - h, maxX: p.x + w, maxY: p.y + h };
    }

    function move(p: Vec, deliberate = true) {
      const clamp = (x: number, a: number, b: number, half: number) => {
        // If even minimum zoom cannot show the whole copy, move its center freely in the view.
        const inset = b - a >= 2 * half ? half : 0;
        return Math.min(b - inset, Math.max(a + inset, x));
      };
      center = {
        x: clamp(p.x, visible.minX, visible.maxX, w),
        y: clamp(p.y, visible.minY, visible.maxY, h),
      };
      const point = worldToScreen(preview, center.x, center.y);
      ghost.style.transform = `translate(${point.x}px,${point.y}px) translate(-50%,-50%)`;
      const box = footprint(center);
      const overlaps = occupied.some(b => bboxIntersects(b, box));
      const oversized = visible.maxX - visible.minX < 2 * w || visible.maxY - visible.minY < 2 * h;
      ghost.classList.toggle("overlaps", overlaps);
      manual = deliberate;
      place.disabled = busy || (!manual && (overlaps || oversized));
      const msg = oversized ? hints.oversized : place.disabled ? hints.blocked : overlaps ? hints.overlap : hints.ready;
      if (hint.textContent !== msg) hint.textContent = msg;
    }

    function layout() {
      if (!open() || !writable() || busy) return;
      const insets = ui.chromeInsets(), width = stage.clientWidth, height = stage.clientHeight;
      const left = Math.max(14, insets.left), right = width - Math.max(14, insets.right);
      const top = Math.min(height / 4, insets.top);
      const bottom = Math.min(controls.getBoundingClientRect().top - 14, height - Math.min(height / 4, insets.bottom));
      const zoom = Math.min(original.zoom, (right - left) * .42 / w, (bottom - top) * .42 / h);
      preview = zoom < original.zoom ? zoomAt(original, width / 2, height / 2, zoom / original.zoom) : original;
      if (ed.view !== preview || ed.gliding) ed.setView(preview);
      const a = screenToWorld(preview, left, top), b = screenToWorld(preview, right, bottom);
      visible = { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y };

      // Paint the actual artwork once at board scale. Dragging only translates the canvas.
      const sw = 2 * w * preview.zoom + 12, sh = 2 * h * preview.zoom + 12;
      const ratio = Math.min(devicePixelRatio, 2, 4096 / Math.max(sw, sh));
      ghost.width = Math.ceil(sw * ratio);
      ghost.height = Math.ceil(sh * ratio);
      ghost.style.width = sw + "px";
      ghost.style.height = sh + "px";
      const ctx = ghost.getContext("2d")!;
      ctx.scale(preview.zoom * ratio, preview.zoom * ratio);
      ctx.translate(6 / preview.zoom - bounds.minX, 6 / preview.zoom - bounds.minY);
      renderer.drawItemsAt(ctx, copy, preview.zoom * ratio);
      const initial = manual ? center : suggestPlacement(bounds, occupied, visible);
      move(initial ?? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, manual);
    }

    const observer = new ResizeObserver(layout);
    observer.observe(stage);
    observer.observe(controls);
    const off = ed.onChange(kinds => {
      if (open() && (kinds.has("load") || !writable())) {
        close();
        ui.toast("The destination changed. Please place the copy again.");
      }
    });
    function finished() {
      // A previous dialog can dispatch its close event after this one opens.
      if (open()) return;
      off();
      observer.disconnect();
      ui.dialog.removeEventListener("close", finished);
      if (!accepted && ed.items === board && ed.view === preview && preview !== original) ed.setView(original);
      ghost.width = ghost.height = 0;
    }
    ui.dialog.addEventListener("close", finished);
    controls.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;

    async function confirm() {
      if (!center || place.disabled || drag || !open()) return;
      busy = place.disabled = true;
      let current = true;
      if (options.current) {
        hint.textContent = hints.checking;
        try { current = await options.current(); }
        catch { current = false; }
      }
      if (!open()) return;
      if (!current || !writable()) {
        close();
        ui.toast("The board changed. Please choose the section again.");
        return;
      }
      const added = translateAll(copy, center.x - bounds.minX - w, center.y - bounds.minY - h);
      accepted = true;
      close();
      ed.setTool("lasso");
      ed.lassoFilter = "all";
      ed.commit([...board, ...added], options.label ?? "Place copy", added.filter(isPickable).map(it => it.id));
    }
    place.onclick = confirm;
    function readyForInput() {
      if (busy || drag || !open() || !writable()) return false;
      // A fast key or tap can arrive before the first ResizeObserver notification.
      if (!visible) layout();
      return !!visible;
    }
    root.onkeydown = e => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (!readyForInput() || !center) return;
      if (e.key === "Enter" && e.target === stage) { e.preventDefault(); void confirm(); return; }
      const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
      const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
      if (!dx && !dy) return;
      e.preventDefault();
      const step = (e.shiftKey ? 1 : 8) / preview.zoom;
      move({ x: center.x + dx * step, y: center.y + dy * step });
    };

    stage.onpointerdown = e => {
      if (e.button !== 0 || !e.isPrimary || !readyForInput() || !center) return;
      e.preventDefault();
      stage.focus({ preventScroll: true });
      stage.setPointerCapture(e.pointerId);
      const p = screenToWorld(preview, e.clientX, e.clientY);
      const inside = bboxContainsPoint(footprint(center), p);
      const offset = inside ? { x: center.x - p.x, y: center.y - p.y } : { x: 0, y: 0 };
      drag = { id: e.pointerId, offset, from: center, manual };
      move(inside ? center : p);
    };
    stage.onpointermove = stage.onpointerup = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const p = screenToWorld(preview, e.clientX, e.clientY);
      move({ x: p.x + drag.offset.x, y: p.y + drag.offset.y });
      if (e.type === "pointerup") drag = undefined;
    };
    stage.onpointercancel = stage.onlostpointercapture = e => {
      if (!drag || e.pointerId !== drag.id) return;
      move(drag.from, drag.manual);
      drag = undefined;
    };
  });
}
