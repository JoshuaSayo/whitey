import type { Editor } from "../editor/editor";
import { frameSlides, isBoardFrame, reorderFrames } from "../model/board-frames";
import { normalizeForFind } from "../model/find";
import { frameView } from "../model/framing";
import { itemsBBox } from "../model/geometry";
import { isHidden, type Item } from "../model/types";
import { paperColor, type Renderer } from "../render/renderer";
import type { WhiteyUI } from "./ui";
import { ICONS } from "./icons";
import "./frame-overview.css";

export function openFrameOverview(ui: WhiteyUI, ed: Editor, renderer: Renderer, visit: (id:string)=>void) {
  ui.closePopover();
  ui.commitNoteEdit();
  ui.openDialog((root, close) => {
    root.classList.add("frame-overview");
    root.innerHTML = `
      <header><h2>${ICONS.boardFrame} Frame overview</h2><button class="btn" aria-label="Close frame overview">${ICONS.close}</button></header>
      <label>${ICONS.search}<input type="search" placeholder="Find a frame" aria-label="Find a frame"></label>
      <div class="frame-rows"></div>
      <small role="status"></small>`;
    root.querySelector("button")!.onclick = close;
    const search = root.querySelector("input")!;
    const rows = root.querySelector<HTMLElement>(".frame-rows")!;
    const status = root.querySelector("small")!;
    const artwork = new Map<string, Item[]>();
    for (const it of ed.items) {
      if (isHidden(it)) continue;
      const id = isBoardFrame(it) ? it.id : it.frameId;
      if (!id) continue;
      if (!artwork.has(id)) artwork.set(id, []);
      artwork.get(id)!.push(it);
    }
    // Only paint visible thumbnails. The bitmap cache lives for one dialog.
    const cache = new Map<string, HTMLCanvasElement>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const canvas = entry.target as HTMLCanvasElement;
        observer.unobserve(canvas);
        const items = artwork.get(canvas.dataset.id!);
        if (!items?.length) continue;
        const { x, y, zoom } = frameView(itemsBBox(items), canvas.width, canvas.height, 8);
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = paperColor(ed.look);
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.scale(zoom, zoom);
        ctx.translate(-x, -y);
        renderer.drawItemsAt(ctx, items, zoom);
        ctx.restore();
        canvas.dataset.ready = "true";
      }
    }, { root: rows });
    // A close event from the last dialog can arrive after this one opens.
    function cleanup() {
      if (ui.dialog.open && root.isConnected) return;
      observer.disconnect();
      ui.dialog.removeEventListener("close", cleanup);
    }
    ui.dialog.addEventListener("close", cleanup);
    let snapshot = ed.items;
    function move(id:string, to:string) {
      if (!to || id === to || ed.readOnly || ed.presenting || ed.items !== snapshot) return;
      const next = reorderFrames(ed.items, id, to);
      if (next === ed.items) return;
      ed.commit(next, "Reorder frames");
      snapshot = ed.items;
      const scroll = rows.scrollTop;
      render();
      rows.scrollTop = scroll;
      const row = Array.from(rows.children).find(el => (el as HTMLElement).dataset.id === id);
      row?.scrollIntoView({ block: "nearest" });
      row?.querySelector<HTMLElement>(".frame-open")?.focus({preventScroll:true});
      status.textContent = "Presentation order saved. Layers stay in place.";
    }
    function render() {
      observer.disconnect();
      rows.replaceChildren();
      const query = normalizeForFind(search.value.trim());
      const slides = frameSlides(ed.items, ed.viewportW, ed.viewportH);
      const edit = !query && !ed.readOnly && slides.length > 1;
      status.textContent = edit ? "Drag to change presentation order, or use the arrows." :
        query ? "Clear search to see the full order." : "Select a frame to go there.";
      for (const [index, slide] of slides.entries()) {
        if (!normalizeForFind(slide.name).includes(query)) continue;
        const row = document.createElement("div");
        row.dataset.id = slide.id;
        row.className = "frame-row";
        row.innerHTML = '<button class="frame-open"><span class="frame-name"></span></button>';
        const open = row.querySelector("button")!;
        open.onclick = () => { close(); visit(slide.id); };
        const name = open.querySelector<HTMLElement>("span")!;
        name.textContent = slide.name;
        name.dataset.order = String(index + 1).padStart(2, "0");
        const canvas = cache.get(slide.id) ?? document.createElement("canvas");
        if (!cache.has(slide.id)) {
          canvas.width = 184;
          canvas.height = 120;
          canvas.dataset.id = slide.id;
          canvas.setAttribute("aria-hidden","true");
          cache.set(slide.id,canvas);
        }
        open.prepend(canvas);
        if (edit) {
          const grip = document.createElement("span");
          grip.className = "frame-grip";
          grip.setAttribute("aria-hidden","true");
          grip.innerHTML = ICONS.dragHandle;
          row.prepend(grip);
          let target: HTMLElement | undefined;
          const clear = () => {
            target?.classList.remove("frame-target");
            target = undefined;
            row.classList.remove("frame-dragging");
          };
          grip.onpointerdown = e => {
            if (e.button) return;
            e.preventDefault();
            grip.setPointerCapture(e.pointerId);
            row.classList.add("frame-dragging");
          };
          grip.onpointermove = e => {
            if (!grip.hasPointerCapture(e.pointerId)) return;
            const r = rows.getBoundingClientRect();
            if (e.clientY < r.top + 20) rows.scrollTop -= 12;
            if (e.clientY > r.bottom - 20) rows.scrollTop += 12;
            target?.classList.remove("frame-target");
            target = Array.from(rows.querySelectorAll<HTMLElement>(".frame-row")).find(other => {
              const box = other.getBoundingClientRect();
              return other !== row && e.clientY >= box.top && e.clientY <= box.bottom;
            });
            target?.classList.add("frame-target");
          };
          grip.onpointercancel = grip.onlostpointercapture = clear;
          grip.onpointerup = () => {
            const id = target?.dataset.id;
            clear();
            if (id) move(slide.id, id);
          };
          for (const direction of ["up", "down"] as const) {
            const other = slides[index + (direction === "up" ? -1 : 1)];
            const btn = document.createElement("button");
            btn.className = "btn";
            btn.disabled = !other;
            btn.setAttribute("aria-label", "Move " + slide.name + " " + direction);
            btn.innerHTML = ICONS[direction];
            btn.onclick = () => move(slide.id, other.id);
            row.append(btn);
          }
        }
        rows.append(row);
        if (!canvas.dataset.ready) observer.observe(canvas);
      }
      if (!rows.children.length) {
        rows.textContent = slides.length ? "No frames match." : "Select some work and choose Board tools → Frame selection.";
        status.textContent = "";
      }
    }
    search.oninput = render;
    render();
    // Avoid bringing up the phone keyboard until search is requested.
    if (!ui.isPhone()) search.autofocus = true;
  });
}
