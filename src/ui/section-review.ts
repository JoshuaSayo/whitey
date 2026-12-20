import { screenToWorld } from "../editor/camera";
import { referencedAssets } from "../model/assets";
import { isBoardFrame } from "../model/board-frames";
import { hitTest, itemBBox, itemsBBox } from "../model/geometry";
import { planSection, type SectionChoices, type SectionPlan } from "../model/section";
import type { Item, View } from "../model/types";
import { paperColor } from "../render/renderer";
import type { StudioDeps } from "./export";
import { ICONS } from "./icons";
import "./section-review.css";

type Review = {
  title: string;
  confirm: string;
  accept(plan: SectionPlan, choices: SectionChoices): void;
  handoff?(plan: SectionPlan): void;
  cancel?(): void;
  quick?: boolean;
};

function count(n: number, label: string) {
  return n + " " + label + (n === 1 ? "" : "s");
}

/** Every route shows the same immutable copy. Never change selection or membership on the live board. */
export function reviewSection(
  d: Pick<StudioDeps, "editor" | "renderer" | "ui" | "assets" | "fonts">,
  source: readonly Item[],
  selection: ReadonlySet<string>,
  options: Review,
) {
  const { editor: ed, ui } = d;
  const board = ed.items;
  const frames = new Set<string>(), loose = new Set<string>();
  const choices = { frames, loose };
  let plan = planSection(source, selection, choices);
  if (!plan.items.length) {
    ui.toast("Select visible artwork to copy.");
    return;
  }
  if (options.quick && !plan.items.some(isBoardFrame) && !plan.droppedLinks && !plan.hidden && !plan.cropped) {
    options.accept(plan, choices);
    return;
  }

  ui.openDialog((root, close) => {
    root.classList.add("section-review");
    root.innerHTML = `<h2>${ICONS.duplicate}<span></span></h2>
      <div class="section-layout">
        <div class="section-paper"><canvas aria-label="Preview of the editable copy"></canvas></div>
        <div class="section-options">
          <strong role="status" aria-atomic="true"></strong>
          <small class="section-privacy" hidden>Crops and panels can include artwork beyond their edges. Share a PNG for visible pixels only.</small>
          <div class="section-links"></div>
          <div class="section-ink"></div>
          <div class="section-notes"></div>
          <small role="alert"></small>
        </div>
      </div>
      <div class="actions"><button class="secondary">Cancel</button><button class="primary"></button></div>`;
    root.querySelector("h2 span")!.textContent = options.title;
    const paper = root.querySelector<HTMLElement>(".section-paper")!;
    const canvas = root.querySelector("canvas")!;
    const links = root.querySelector<HTMLElement>(".section-links")!;
    const ink = root.querySelector<HTMLElement>(".section-ink")!;
    const notes = root.querySelector<HTMLElement>(".section-notes")!;
    const status = root.querySelector<HTMLElement>("[role=status]")!;
    const warning = root.querySelector<HTMLElement>("[role=alert]")!;
    const [cancel, confirm] = root.querySelectorAll("button");
    const send = document.createElement("button");
    const mounted = () => root.isConnected && ui.dialog.open;
    const unchanged = () => ed.items === board && !ed.readOnly && !ed.presenting && !ed.inTransient;
    let view: View = { x: 0, y: 0, zoom: 1 };
    let revision = 0, markIndex = 0;
    paper.style.background = paperColor(ed.look);
    confirm.textContent = options.confirm;
    send.className = "secondary left";
    send.textContent = "Hand off";
    if (options.handoff) cancel.before(send);

    function draw() {
      if (!mounted()) return;
      const w = paper.clientWidth, h = paper.clientHeight;
      if (w < 40 || h < 40) return;
      const b = itemsBBox(plan.items);
      // A very wide section must fit even below the editor's usual minimum zoom.
      const zoom = Math.min(3, (w - 32) / Math.max(1, b.maxX - b.minX), (h - 32) / Math.max(1, b.maxY - b.minY));
      const dpr = Math.min(2, devicePixelRatio);
      const k = dpr * zoom;
      view = { x: (b.minX + b.maxX - w / zoom) / 2, y: (b.minY + b.maxY - h / zoom) / 2, zoom };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
      d.renderer.drawItemsAt(ctx, plan.items, k);
      // Only the review paints loose marks in amber. Included marks use their real ink.
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = "#e18a09";
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.setLineDash([4 / zoom, 3 / zoom]);
      for (const s of plan.loose) {
        if (loose.has(s.id)) continue;
        ctx.lineWidth = Math.max(s.width, 2.5 / zoom);
        ctx.beginPath();
        ctx.moveTo(s.points[0], s.points[1]);
        for (let i = 0; i < s.points.length; i += 3) ctx.lineTo(s.points[i], s.points[i + 1]);
        ctx.stroke();
      }
      if (canvas === document.activeElement && plan.loose[markIndex]) {
        const box = itemBBox(plan.loose[markIndex]);
        ctx.strokeStyle = "#6551c8";
        ctx.lineWidth = 2 / zoom;
        ctx.setLineDash([]);
        ctx.strokeRect(box.minX - 4 / zoom, box.minY - 4 / zoom,
          box.maxX - box.minX + 8 / zoom, box.maxY - box.minY + 8 / zoom);
      }
    }

    function line(parent: HTMLElement, text: string) {
      const el = document.createElement("div");
      el.textContent = text;
      parent.append(el);
    }
    function choice(parent: HTMLElement, label: string, onChange: (checked: boolean) => void) {
      const row = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.onchange = () => { onChange(box.checked); update(); };
      const text = document.createElement("span");
      text.textContent = label;
      row.append(box, text);
      parent.append(row);
      return box;
    }
    if (plan.targets.length) {
      line(links, "Bring linked frames");
      for (const t of plan.targets) {
        const box = choice(links, t.name, checked => checked ? frames.add(t.id) : frames.delete(t.id));
        const extra = document.createElement("span");
        extra.textContent = "+" + t.count;
        box.parentElement!.append(extra);
      }
    }
    const all = choice(ink, "Include loose ink", checked => {
      for (const s of plan.loose) checked ? loose.add(s.id) : loose.delete(s.id);
    });
    const detail = document.createElement("small");
    ink.append(detail);
    function toggleMark() {
      const mark = plan.loose[markIndex];
      if (!mark) return;
      if (loose.has(mark.id)) loose.delete(mark.id);
      else loose.add(mark.id);
      update();
    }
    function describeMark() {
      const mark = plan.loose[markIndex];
      canvas.setAttribute("aria-label", mark
        ? "Loose stroke " + (markIndex + 1) + " of " + plan.loose.length +
          (loose.has(mark.id) ? ", included." : ", left out.") + " Use arrows to choose and Space to switch."
        : "Preview of the editable copy");
    }
    canvas.onfocus = canvas.onblur = draw;
    canvas.onkeydown = e => {
      const n = plan.loose.length;
      if (!n || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "Enter"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === " " || e.key === "Enter") return toggleMark();
      markIndex = (markIndex + n + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1)) % n;
      describeMark();
      draw();
    };
    canvas.onclick = e => {
      const box = canvas.getBoundingClientRect();
      const point = screenToWorld(view, e.clientX - box.left, e.clientY - box.top);
      const i = plan.loose.findIndex(s => hitTest(s, point, 5 / view.zoom));
      if (i < 0) return;
      markIndex = i;
      toggleMark();
    };

    function update() {
      const token = ++revision;
      const valid = () => token === revision && mounted();
      if (token > 1) plan = planSection(source, selection, choices);
      const included = plan.loose.filter(s => loose.has(s.id)).length;
      all.indeterminate = included > 0 && included < plan.loose.length;
      all.checked = !!included && included === plan.loose.length;
      ink.hidden = !plan.loose.length;
      markIndex = Math.max(0, Math.min(markIndex, plan.loose.length - 1));
      canvas.tabIndex = ink.hidden ? -1 : 0;
      describeMark();
      canvas.classList.toggle("has-loose", !ink.hidden);
      detail.textContent = included + " of " + plan.loose.length + " included. Tap a stroke to switch it. Amber dashes stay behind.";
      status.textContent = [
        count(plan.items.length, "item"),
        plan.keptLinks ? count(plan.keptLinks, "link") + " kept" : "",
        plan.droppedLinks ? count(plan.droppedLinks, "link") + " removed" : "",
      ].filter(Boolean).join(" · ");
      notes.replaceChildren();
      if (plan.outside) line(notes, count(plan.outside, "attached item") + " outside the frame included.");
      if (plan.hidden) line(notes, count(plan.hidden, "hidden item") + " left out.");
      if (plan.droppedLinks) line(notes, "Notes stay editable even when you leave their destinations behind.");
      root.querySelector<HTMLElement>(".section-privacy")!.hidden = !plan.cropped;
      if (!notes.childElementCount) line(notes, "This copy is independent. Your original stays as it is.");
      warning.textContent = "";
      send.disabled = confirm.disabled = true;
      draw();
      void Promise.all([d.assets.preview(referencedAssets(plan.items), valid), d.fonts?.missingIn(plan.items)])
        .then(([ok, missing]) => {
          if (!valid()) return;
          if (!ok) warning.textContent = "Restore missing pictures before copying.";
          else if (missing?.length) warning.textContent = "Restore missing fonts before copying.";
          else if (!unchanged()) warning.textContent = "The board changed. Review the section again.";
          else send.disabled = confirm.disabled = false;
          draw();
        }).catch(() => {
          if (valid()) warning.textContent = "Couldn’t load this preview. Check the pictures and fonts.";
        });
    }
    function finish(next?: () => void) {
      if (!mounted()) return;
      if (next && !unchanged()) {
        warning.textContent = "The board changed. Review the section again.";
        return;
      }
      close();
      if (next) next();
      else options.cancel?.();
    }
    confirm.onclick = () => finish(() => options.accept(plan, choices));
    send.onclick = () => finish(() => options.handoff?.(plan));
    cancel.onclick = () => finish();
    const escape = (event: Event) => {
      if (!mounted() || !options.cancel) return;
      event.preventDefault();
      finish();
    };
    ui.dialog.addEventListener("cancel", escape);
    const observer = new ResizeObserver(draw);
    const cleanup = () => {
      if (mounted()) return; // a close event queued by the previous dialog
      observer.disconnect();
      ui.dialog.removeEventListener("cancel", escape);
      ui.dialog.removeEventListener("close", cleanup);
    };
    ui.dialog.addEventListener("close", cleanup);
    queueMicrotask(() => {
      if (!mounted()) return;
      observer.observe(paper);
      update();
    });
  });
}
