import { frameSlides } from "../model/board-frames";
import { screenToWorld, visibleWorldRect, worldToScreen } from "../editor/camera";
import type { Editor } from "../editor/editor";
import { frameView } from "../model/framing";
import { itemsBBox, unionBBox } from "../model/geometry";
import { viewForSpot } from "../model/spots";
import { isHidden, type Vec, type View } from "../model/types";
import { paperColor, type Renderer } from "../render/renderer";
import { ICONS } from "./icons";

export class MiniMap {
  readonly root = document.createElement("aside");
  private overview = document.createElement("button");
  private canvas = document.createElement("canvas");
  private mark = document.createElement("div");
  private dots = document.createElement("div");
  private map?: View;
  private timer?: ReturnType<typeof setTimeout>;
  private drag?: { id: number; start: Vec; offset: Vec; moved: boolean };

  constructor(private ed: Editor, private renderer: Renderer, showFrames: () => void, private visitFrame: (id: string) => void) {
    const root = this.root;
    root.id = "mini-map";
    root.hidden = true;
    root.setAttribute("aria-label", "Mini-map");
    root.innerHTML = '<header><strong>Mini-map</strong><button aria-label="Fit entire board">' + ICONS.fit +
      '</button><button aria-label="Close mini-map">' + ICONS.close + '</button></header>';
    const [fit, close] = root.querySelectorAll("button");
    fit.onclick = () => ed.fitToContent();
    close.onclick = () => this.toggle();
    const area = document.createElement("div");
    area.className = "map-area";
    this.mark.className = "map-frame";
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute("aria-label", "Move around the board with arrow keys or drag the view");
    this.canvas.onkeydown = e => {
      const dir: Record<string, Vec> = { ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
        ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 } };
      const d = dir[e.key];
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      const { x, y, zoom } = ed.view;
      ed.setView({ x: x + d.x * ed.viewportW / zoom / 3, y: y + d.y * ed.viewportH / zoom / 3, zoom });
    };
    area.onpointerdown = e => {
      if (e.button || this.drag || !this.map) return;
      e.preventDefault();
      area.setPointerCapture(e.pointerId);
      const start = this.local(e);
      const p = screenToWorld(this.map, start.x, start.y);
      const box = this.mark.getBoundingClientRect();
      const onFrame = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
      const offset = onFrame ? { x: p.x - ed.view.x, y: p.y - ed.view.y } : this.half();
      this.drag = { id: e.pointerId, start, offset, moved: false };
    };
    area.onpointermove = e => {
      const d = this.drag;
      if (!d || !this.map || e.pointerId !== d.id) return;
      const at = this.local(e);
      if (!d.moved && Math.hypot(at.x - d.start.x, at.y - d.start.y) < 3) return;
      d.moved = true;
      const p = screenToWorld(this.map, at.x, at.y);
      ed.setView({ x: p.x - d.offset.x, y: p.y - d.offset.y, zoom: ed.view.zoom });
    };
    area.onpointerup = e => {
      if (!this.drag || !this.map || this.drag.id !== e.pointerId) return;
      if (!this.drag.moved) {
        const pos = this.drag.start;
        const hit = [...this.dots.querySelectorAll("button")].reverse().find(dot =>
          Math.abs(dot.offsetLeft - pos.x) <= 11 && Math.abs(dot.offsetTop - pos.y) <= 11);
        if (hit) hit.click();
        else {
          const p = screenToWorld(this.map, pos.x, pos.y);
          ed.glideTo({ x: p.x - this.half().x, y: p.y - this.half().y, zoom: ed.view.zoom }, 320);
        }
      }
      this.drag = undefined;
      this.refresh();
    };
    area.onlostpointercapture = area.onpointercancel = () => { this.drag = undefined; this.refresh(); };
    area.append(this.canvas, this.mark, this.dots);
    this.overview.className = "frame-overview-btn";
    this.overview.onclick = () => {
      this.toggle();
      showFrames();
    };
    root.append(area, this.overview);
    document.body.append(root);
    new ResizeObserver(() => this.refresh()).observe(area);
    this.canvas.addEventListener("contextrestored", () => this.refresh());
    ed.onChange(kinds => {
      if (root.hidden) return;
      if (kinds.has("view")) this.viewport();
      if (kinds.has("items") || kinds.has("board") || kinds.has("view")) this.refresh();
    });
  }

  toggle() {
    this.root.hidden = !this.root.hidden;
    document.querySelector("[data-tb-item=minimap]")?.setAttribute("aria-pressed", String(!this.root.hidden));
    if (!this.root.hidden) this.draw();
  }

  refresh() {
    if (this.root.hidden || this.drag) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.draw(), 170);
  }

  private local(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private half() {
    return { x: this.ed.viewportW / this.ed.view.zoom / 2, y: this.ed.viewportH / this.ed.view.zoom / 2 };
  }

  private viewport() {
    if (!this.map) return;
    const { view, viewportW, viewportH } = this.ed;
    const p = worldToScreen(this.map, view.x, view.y);
    const k = this.map.zoom / view.zoom;
    Object.assign(this.mark.style, { left: p.x + "px", top: p.y + "px", width: Math.max(3, viewportW * k) + "px",
      height: Math.max(3, viewportH * k) + "px" });
  }

  private draw() {
    const { canvas, ed } = this;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w < 30 || h < 30 || this.drag) return;
    const items = ed.items.filter(i => !isHidden(i));
    let b = unionBBox(itemsBBox(items), visibleWorldRect(ed.view, ed.viewportW, ed.viewportH));
    for (const s of ed.spots) b = unionBBox(b, { minX: s.x, minY: s.y, maxX: s.x, maxY: s.y });
    this.map = frameView(b, w, h, 12);
    const { x, y, zoom } = this.map;
    canvas.width = w * 2;
    canvas.height = h * 2;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = paperColor(ed.look);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(zoom * 2, zoom * 2);
    ctx.translate(-x, -y);
    this.renderer.drawItemsAt(ctx, items, zoom * 2);
    this.viewport();
    this.dots.replaceChildren();
    const frames = frameSlides(items, ed.viewportW, ed.viewportH);
    this.overview.hidden = frames.length === 0;
    if (frames.length) {
      this.overview.innerHTML = ICONS.boardFrame + "Frames (" + frames.length + ")";
      this.overview.setAttribute("aria-label","Frame overview (" + frames.length + ")");
    }
    for (const [index, spot] of [...frames, ...ed.spots].entries()) {
      const p = worldToScreen(this.map, spot.x, spot.y);
      const dot = document.createElement("button");
      dot.className = index < frames.length ? "map-spot frame-dot" : "map-spot";
      dot.title = spot.name;
      dot.setAttribute("aria-label", "Go to " + spot.name);
      dot.style.left = p.x + "px";
      dot.style.top = p.y + "px";
      dot.onclick = () => index < frames.length ? this.visitFrame(spot.id) : ed.glideTo(viewForSpot(spot, ed.viewportW, ed.viewportH), 480);
      this.dots.append(dot);
    }
  }
}
