import { screenToWorld } from "../editor/camera";
import type { Editor } from "../editor/editor";
import { referencedAssets } from "../model/assets";
import { frameContents } from "../model/frame-contents";
import { hitTest, itemBBox, itemsBBox } from "../model/geometry";
import type { Item, View } from "../model/types";
import { outputBounds } from "../render/export";
import { inkFor, isDark } from "../model/night";
import { paperColor, type Renderer } from "../render/renderer";
import { ICONS } from "./icons";
import type { WhiteyUI } from "./ui";
import "./frame-contents.css";

export function openFrameContents(
  ui: WhiteyUI, ed: Editor, renderer: Renderer, id: string, backToPages?: () => void,
) {
  const snapshot = ed.items;
  const chosen = new Set<string>();
  const bounds = (i: Item) => outputBounds(renderer, i);
  const initial = frameContents(snapshot, id, chosen, bounds);
  if (!initial) {
    ui.toast("Choose a visible frame to check.");
    return;
  }
  ui.openDialog((root, close) => {
    root.classList.add("frame-contents");
    root.innerHTML = `<h2>${ICONS.boardFrame} Frame contents <span></span></h2>
      <div class="contents-layout">
        <div class="contents-preview">
          <div class="seg" role="group" aria-label="Preview">
            <button>With frame</button><button>PDF page</button>
          </div>
          <div class="contents-paper"><canvas></canvas></div>
        </div>
        <div class="contents-details">
          <div role="status" aria-atomic="true"><strong></strong><small></small></div>
          <div class="contents-key">PDF page edge</div>
          <div class="contents-ink">
            <label><input type="checkbox">Select all loose ink</label>
            <small></small>
          </div>
          <div class="contents-hints"></div>
          <div role="alert"></div>
        </div>
      </div>
      <div class="actions"><button class="secondary">Cancel</button><button class="primary">Attach ink</button></div>`;
    const { frame, loose, looseText, blocked } = initial;
    const name = root.querySelector("h2 span")!;
    name.textContent = frame.frame;
    name.setAttribute("title", frame.frame);
    const [withFrame, pdf, cancel, attach] = root.querySelectorAll("button");
    const canvas = root.querySelector("canvas")!;
    const paper = root.querySelector<HTMLElement>(".contents-paper")!;
    const legend = root.querySelector<HTMLElement>(".contents-key")!;
    const summary = root.querySelector("[role=status] strong")!;
    const clipping = root.querySelector("[role=status] small")!;
    const warning = root.querySelector<HTMLElement>("[role=alert]")!;
    const ink = root.querySelector<HTMLElement>(".contents-ink")!;
    const all = ink.querySelector("input")!;
    const detail = ink.querySelector("small")!;
    const hints = root.querySelector(".contents-hints")!;
    const mounted = () => root.isConnected && ui.dialog.open;
    const canEdit = () => !frame.locked && !ed.readOnly && !ed.presenting && !ed.focusFrameId && !ed.inTransient;
    const editable = !!loose.length && canEdit();
    let plan = initial, page = false, index = 0, expected = snapshot;
    let preview: "loading" | "ready" | "missing" = "loading";
    let view: View = {x: 0, y: 0, zoom: 1};

    const hint = (text: string) => {
      const div = document.createElement("div");
      div.textContent = text;
      hints.append(div);
    };
    if (looseText) hint((looseText === 1 ? "1 loose note or text box stays" : looseText + " loose notes or text boxes stay")
      + " behind. Use Move to frame to include " + (looseText === 1 ? "it." : "them."));
    if (blocked) hint("Unlock the frame and its contents before moving it.");
    if (loose.length && !editable) hint(ed.focusFrameId ? "Leave Frame Focus to attach ink." : "Review only. Loose ink stays behind.");
    if (!editable) {
      attach.hidden = true;
      all.parentElement!.hidden = true;
      cancel.textContent = backToPages ? "Back to pages" : "Done";
    }
    ink.hidden = !loose.length;
    function draw() {
      const w = paper.clientWidth, h = paper.clientHeight;
      if (preview === "loading" || !mounted() || w < 24 || h < 24) return;
      const { moving, printing, box } = plan;
      const b = page ? box : itemsBBox([frame, ...moving, ...loose], bounds);
      const zoom = Math.min((w - 20) / Math.max(1, b.maxX - b.minX), (h - 20) / Math.max(1, b.maxY - b.minY));
      const dpr = Math.min(2, devicePixelRatio), k = dpr * zoom;
      view = { x: (b.minX + b.maxX - w / zoom) / 2, y: (b.minY + b.maxY - h / zoom) / 2, zoom };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
      const bw = box.maxX - box.minX, bh = box.maxY - box.minY;
      if (page) {
        ctx.beginPath();
        ctx.rect(box.minX, box.minY, bw, bh);
        ctx.clip();
        ctx.fillStyle = "#fff";
        ctx.fillRect(box.minX, box.minY, bw, bh);
        renderer.drawItemsAt(ctx, isDark(ed.paper) ? inkFor(printing, "#ffffff") : printing, k, undefined, "#ffffff");
        return;
      }
      renderer.drawItemsAt(ctx, [frame, ...moving], k);
      ctx.strokeStyle = "#6650b5";
      ctx.lineWidth = 1.5 / zoom;
      ctx.strokeRect(box.minX, box.minY, bw, bh);
      ctx.strokeStyle = "#b55c00";
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.setLineDash([4 / zoom, 4 / zoom]);
      for (const mark of loose) {
        if (chosen.has(mark.id)) continue;
        ctx.beginPath();
        ctx.lineWidth = 2.5 / zoom;
        for (let i = 0; i < mark.points.length; i += 3) ctx.lineTo(mark.points[i], mark.points[i + 1]);
        if (mark.points.length === 3) ctx.lineTo(mark.points[0], mark.points[1]);
        ctx.stroke();
      }
      if (canvas === document.activeElement && loose[index]) {
        const b = itemBBox(loose[index]);
        ctx.setLineDash([]);
        ctx.strokeStyle = "#6551c8";
        ctx.lineWidth = 2 / zoom;
        ctx.strokeRect(b.minX - 4 / zoom, b.minY - 4 / zoom, b.maxX - b.minX + 8 / zoom, b.maxY - b.minY + 8 / zoom);
      }
    }

    function validate() {
      if (!mounted()) return;
      if (ed.items !== snapshot) warning.textContent = "The board changed. Check this frame again.";
      attach.disabled = preview !== "ready" || !chosen.size || ed.items !== snapshot || !canEdit();
    }
    function update() {
      const { moving, printing, clipped } = plan;
      const omitted = moving.length - printing.length;
      summary.textContent = preview === "loading" ? "Loading preview…" : moving.length + " attached · " + printing.length + " in PDF";
      clipping.textContent = [
        !printing.length ? "No PDF page yet." : omitted ? omitted + " left off the page." : "",
        clipped ? clipped + " may be clipped at the edge." : "",
      ].filter(Boolean).join(" ");
      legend.hidden = page;
      ink.classList.toggle("paper-only", page);
      withFrame.setAttribute("aria-pressed", String(!page));
      pdf.setAttribute("aria-pressed", String(page));
      all.checked = chosen.size === loose.length;
      all.indeterminate = chosen.size > 0 && !all.checked;
      detail.textContent = chosen.size + " of " + loose.length + " chosen. " +
        (page ? "Switch to With frame to see loose marks." : "Amber dashes stay behind." + (editable ? " Tap a mark to switch it." : ""));
      paper.style.background = page ? "var(--surface-2)" : paperColor(ed.look);
      const pick = !page && editable;
      canvas.tabIndex = pick ? 0 : -1;
      canvas.setAttribute("aria-label", pick ? "Loose stroke " + (index + 1) + " of " + loose.length +
        (chosen.has(loose[index].id) ? ", chosen." : ", left out.") + " Use arrows to choose and Space to switch."
        : page ? "PDF preview" : "Frame preview");
      validate();
      draw();
    }
    function toggle(mark?: string) {
      if (!editable) return;
      if (mark) chosen.has(mark) ? chosen.delete(mark) : chosen.add(mark);
      else for (const s of loose) all.checked ? chosen.add(s.id) : chosen.delete(s.id);
      plan = frameContents(snapshot, id, chosen, bounds)!;
      update();
    }
    withFrame.onclick = () => { page = false; update(); };
    pdf.onclick = () => { page = true; update(); };
    all.onchange = () => toggle();
    canvas.onfocus = canvas.onblur = draw;
    canvas.onclick = e => {
      if (page || !editable) return;
      const r = canvas.getBoundingClientRect();
      const point = screenToWorld(view, e.clientX - r.left, e.clientY - r.top);
      const i = loose.findIndex(s => hitTest(s, point, 6 / view.zoom));
      if (i < 0) return;
      index = i;
      toggle(loose[index].id);
    };
    canvas.onkeydown = e => {
      if (!editable || page || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "Enter"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === " " || e.key === "Enter") return toggle(loose[index].id);
      index = (index + loose.length + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1)) % loose.length;
      update();
    };
    cancel.onclick = close;
    attach.onclick = () => {
      validate();
      if (!mounted() || attach.disabled || plan.next === snapshot) return;
      close();
      ed.commit(plan.next, "Attach ink to frame");
      // Connector routing can produce a fresh snapshot during commit.
      expected = ed.items;
    };
    const stop = ed.onChange(validate);
    const observer = new ResizeObserver(draw);
    function cleanup() {
      if (mounted()) return;
      stop();
      observer.disconnect();
      ui.dialog.removeEventListener("close", cleanup);
      if (root.isConnected && ed.items === expected) backToPages?.();
    }
    ui.dialog.addEventListener("close", cleanup);
    attach.disabled = true;
    update();
    queueMicrotask(async () => {
      if (!mounted()) return;
      observer.observe(paper);
      try {
        const ok = await ui.assets.preview(referencedAssets(initial.moving), mounted);
        await document.fonts.ready;
        if (!mounted()) return;
        if (!ok) throw new Error();
        preview = "ready";
        plan = frameContents(snapshot, id, chosen, bounds)!;
      } catch {
        if (!mounted()) return;
        preview = "missing";
        warning.textContent = "A picture could not load. Restore it before attaching ink.";
      }
      update();
    });
  });
}
