import { canvasBlob } from "../render/canvas-blob";
import type { Editor } from "../editor/editor";
import type { AssetStore } from "../editor/assets";
import { referencedAssets } from "../model/assets";
import { isBoardFrame } from "../model/board-frames";
import { planSection } from "../model/section";
import { reviewSection } from "./section-review";
import { placeSection } from "./place-section";
import { destination, region, type Reference } from "../model/connected";
import { isEmptyBBox } from "../model/geometry";
import { newId } from "../model/ids";
import { isDark } from "../model/night";
import type { ImageItem } from "../model/types";
import { paperColor, type Renderer } from "../render/renderer";
import type { WhiteyUI } from "./ui";
import type { BoardAccess } from "./connected";

export function action(label: string, run: () => void, title = label) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.title = title;
  b.onclick = run;
  return b;
}

export class ReferenceView {
  private pin?: { root: HTMLElement; ref: Reference; well: HTMLElement; title: HTMLElement;
    clip: HTMLButtonElement; bring?: HTMLButtonElement };
  private generation = 0;
  private timer?: number;
  constructor(
    private ed: Editor,
    private ui: WhiteyUI,
    private renderer: Renderer,
    private assets: AssetStore,
    private access: BoardAccess,
    private visit: (ref: Reference) => void,
  ) {
    ed.onChange((k) => {
      if (!this.pin) return;
      if (k.has("load") || (this.pin.ref.board === access.tabs().active && (k.has("items") || k.has("board")))) {
        this.refresh(k.has("load") ? 0 : 300);
      }
    });
  }
  private name(board: string) {
    return this.access.tabs().tabs.find((t) => t.id === board)?.name;
  }
  tabsChanged(open: Set<string>) {
    if (this.pin && !open.has(this.pin.ref.board)) {
      this.dismiss();
      this.ui.toast("Reference closed with its board.");
    }
  }
  dismiss() {
    if (!this.pin) return false;
    this.pin.root.remove();
    this.pin = undefined;
    window.clearTimeout(this.timer);
    this.generation++;
    return true;
  }

  private async render(ref: Reference, valid: () => boolean) {
    const source = await this.access.load(ref.board);
    if (!valid()) throw Error();
    const area = region(source, ref.entry, this.ed.viewportW, this.ed.viewportH);
    if (!area || isEmptyBBox(area.box)) throw Error();
    const { items, box } = area;
    const w = Math.max(1, box.maxX - box.minX),
      h = Math.max(1, box.maxY - box.minY);
    const scale = Math.min(4, 1440 / Math.max(w, h));
    if (!(scale > 0)) throw Error();
    const names = referencedAssets(items);
    if (!(await this.assets.preview(names, valid)) || !valid()) throw Error();
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(w * scale));
    canvas.height = Math.max(1, Math.floor(h * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(scale, 0, 0, scale, -box.minX * scale, -box.minY * scale);
    const paper = paperColor(source.look);
    canvas.dataset.paper = canvas.style.background = paper;
    this.renderer.drawItemsAt(ctx, items, scale, undefined, paper);
    const title = ref.entry.kind === "frame" ? items.find((i) => i.id === ref.entry.id) : undefined;
    const label =
      title?.type === "shape"
        ? title.frame
        : ref.entry.kind === "spot"
          ? source.spots.find((s) => s.id === ref.entry.id)?.name
          : ref.entry.label;
    return { canvas, label: label || "Reference" };
  }

  private bring(ref: Reference, mounted: () => boolean) {
    const { ed, ui, renderer, assets, access } = this;
    const frame = destination(ref, access.tabs().active);
    if (frame?.kind !== "frame") return;
    const selection = new Set([frame.id]);
    const button = action("Bring editable copy", async () => {
      const board = access.tabs().active;
      const available = () => !access.busy() && !ed.readOnly && access.tabs().active === board &&
        access.tabs().tabs.some(tab => tab.id === ref.board);
      button.disabled = true;
      try {
        const { items } = await access.load(ref.board);
        if (!mounted()) return;
        if (!available() || !items.some(i => i.id === frame.id && isBoardFrame(i))) throw Error();
        reviewSection({ ui, editor: ed, renderer, assets, fonts: access.fonts }, items, selection, {
          title: "Bring editable copy",
          confirm: "Place on board",
          accept(plan, choices) {
            // An inactive tab is parsed afresh on every read. Check the exact reviewed
            // contents, even if a new frame with the same label has replaced this one.
            placeSection(ui, ed, renderer, plan.items, {
              label: "Bring editable copy",
              current: async () => {
                if (!available()) return false;
                if (board === ref.board) return items === ed.items;
                const fresh = await access.load(ref.board);
                const now = planSection(fresh.items, selection, choices);
                return available() && JSON.stringify(now.items) === JSON.stringify(plan.items);
              },
            });
          },
        });
      } catch {
        if (mounted()) ui.toast("The frame is unavailable. Check the source board and try again.");
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }

  peek(ref: Reference, results?: () => void) {
    this.ui.openDialog((root, close) => {
      root.classList.add("connected", "reference");
      root.innerHTML =
        '<header><h2>Preview</h2></header><div class="source"></div><div class="sample" role="status">Loading preview…</div><footer></footer>';
      const header = root.querySelector("header")!,
        footer = root.querySelector("footer")!;
      if (results) header.prepend(action("Results", results));
      header.append(action("Close", close));
      const source = root.querySelector<HTMLElement>(".source")!;
      source.textContent = this.name(ref.board) + " · " + ref.entry.label;
      const sample = root.querySelector<HTMLElement>(".sample")!;
      const current = () => root.isConnected && this.ui.dialog.open;
      const go = action("Go to place", () => {
        close();
        this.visit(ref);
      });
      footer.append(go);
      void this.render(ref, current)
        .then(({ canvas, label }) => {
          if (!current()) return;
          source.textContent = this.name(ref.board) + " · " + label;
          sample.replaceChildren(canvas);
          const jump = destination(ref, this.access.tabs().active);
          if (jump) {
            footer.prepend(
              action("Pin", () => {
                close();
                this.mount({ board: ref.board, entry: { kind: jump.kind, id: jump.id, label } });
              }),
            );
          }
          if (!this.ed.readOnly)
            footer.insertBefore(
              action("Clip a detail", () => this.crop(ref, canvas)),
              go,
            );
          const bring = this.bring(ref, current);
          if (bring && !this.ed.readOnly) footer.insertBefore(bring, go);
        })
        .catch(() => {
          if (current()) sample.textContent = "Preview unavailable. Check the source or its pictures.";
        });
    });
  }

  private mount(ref: Reference) {
    this.dismiss();
    const root = document.createElement("aside");
    root.className = "reference-pin";
    root.setAttribute("aria-label", "Pinned reference");
    root.innerHTML = '<header><strong></strong></header><div class="pin-image"></div><footer></footer>';
    const title = root.querySelector("strong")!,
      header = root.querySelector("header")!,
      footer = root.querySelector("footer")!;
    const well = root.querySelector<HTMLElement>(".pin-image")!;
    const toggle = action(
      "−",
      () => {
        const small = root.classList.toggle("folded");
        toggle.textContent = small ? "+" : "−";
        toggle.title = small ? "Expand reference" : "Collapse reference";
        toggle.setAttribute("aria-expanded", String(!small));
      },
      "Collapse reference",
    );
    toggle.setAttribute("aria-expanded", "true");
    header.append(
      toggle,
      action("×", () => this.dismiss(), "Close reference"),
    );
    let scale = 1;
    const zoom = (d: number) => {
      scale = Math.max(1, Math.min(5, scale + d));
      well.style.setProperty("--pin-scale", String(scale));
    };
    const clip = action("Clip", () => {
      const canvas = well.querySelector("canvas");
      if (canvas) this.crop(ref, canvas);
    });
    footer.append(
      action("⇆", () => root.classList.toggle("other-side"), "Switch side"),
      action("−", () => zoom(-0.5), "Zoom reference out"),
      action("+", () => zoom(0.5), "Zoom reference in"),
      clip,
      action("Go", () => this.visit(ref), "Go to source"),
    );
    document.getElementById("app")!.append(root);
    const bring = this.bring(ref, () => this.pin?.root === root);
    if (bring) {
      bring.className = "pin-bring";
      root.append(bring);
    }
    this.pin = { root, title, ref, well, clip, bring };
    this.refresh(0);
  }

  private refresh(delay: number) {
    const pin = this.pin!;
    const n = ++this.generation;
    window.clearTimeout(this.timer);
    pin.clip.disabled = true;
    if (pin.bring) pin.bring.disabled = true;
    pin.title.textContent = "Reference";
    pin.title.removeAttribute("title");
    pin.well.textContent = "Refreshing…";
    const valid = () => this.generation === n;
    this.timer = window.setTimeout(() => {
      void this.render(pin.ref, valid)
        .then(({ canvas, label }) => {
          if (!valid()) return;
          pin.title.textContent = label;
          pin.title.title = this.name(pin.ref.board) + " · " + label;
          pin.well.replaceChildren(canvas);
          pin.clip.disabled = this.ed.readOnly;
          if (pin.bring) pin.bring.disabled = this.ed.readOnly;
        })
        .catch(() => {
          if (valid()) pin.well.textContent = "Source unavailable";
        });
    }, delay);
  }

  private crop(ref: Reference, canvas: HTMLCanvasElement) {
    const ed = this.ed,
      board = this.access.tabs().active;
    // Only this new bitmap is encoded, never the source asset or a reversible crop.
    this.ui.openDialog((root, close) => {
      root.classList.add("connected", "clipping");
      root.innerHTML = `<header><h2>Clip a detail</h2></header>
        <div class="crop-area"><div class="crop-paper"><div class="crop-selection"></div></div></div>
        <div class="crop-settings"><label><input type="checkbox" aria-label="Dim for tracing" checked> Dim for tracing</label>
        <label><input type="checkbox" aria-label="Link to source"> Link to source</label></div>
        <small>Drag a box or use the arrow keys. Shift resizes it. The copy stays on this board even if the source changes.</small>
        <footer></footer>`;
      const [dim, linked] = root.querySelectorAll("input");
      const jump = destination(ref, board);
      linked.parentElement!.hidden = !jump;
      const paper = root.querySelector<HTMLElement>(".crop-paper")!;
      paper.tabIndex = 0;
      paper.setAttribute("aria-label", "Clip area");
      const copy = document.createElement("canvas");
      copy.width = canvas.width;
      copy.height = canvas.height;
      const source = canvas.dataset.paper!;
      copy.style.background = source;
      copy.getContext("2d")!.drawImage(canvas, 0, 0);
      paper.prepend(copy);
      const selection = root.querySelector<HTMLElement>(".crop-selection")!;
      let x = 0.15,
        y = 0.15,
        w = 0.7,
        h = 0.7;
      const draw = () => {
        Object.assign(selection.style, {
          left: x * 100 + "%",
          top: y * 100 + "%",
          width: w * 100 + "%",
          height: h * 100 + "%",
        });
        place.disabled = w * copy.width < 2 || h * copy.height < 2;
      };
      const point = (e: PointerEvent) => {
        const b = paper.getBoundingClientRect();
        const unit = (v: number) => Math.min(1, Math.max(0, v));
        return { x: unit((e.clientX - b.left) / b.width), y: unit((e.clientY - b.top) / b.height) };
      };
      let start: { x: number; y: number } | undefined;
      paper.onpointerdown = (e) => {
        if (!e.isPrimary || e.button !== 0) return;
        paper.setPointerCapture(e.pointerId);
        start = point(e);
      };
      paper.onpointermove = (e) => {
        if (!start || !paper.hasPointerCapture(e.pointerId)) return;
        const b = point(e);
        x = Math.min(start.x, b.x);
        y = Math.min(start.y, b.y);
        w = Math.abs(start.x - b.x);
        h = Math.abs(start.y - b.y);
        draw();
      };
      paper.onpointerup = (e) => {
        if (start) paper.onpointermove?.(e);
        start = undefined;
      };
      paper.onlostpointercapture = () => {
        start = undefined;
      };
      paper.onkeydown = (e) => {
        if (!e.key.startsWith("Arrow")) return;
        e.preventDefault();
        e.stopPropagation();
        const dx = e.key === "ArrowLeft" ? -0.025 : e.key === "ArrowRight" ? 0.025 : 0;
        const dy = e.key === "ArrowUp" ? -0.025 : e.key === "ArrowDown" ? 0.025 : 0;
        if (e.shiftKey) {
          w = Math.min(1 - x, Math.max(0.025, w + dx));
          h = Math.min(1 - y, Math.max(0.025, h + dy));
        } else {
          x = Math.max(0, Math.min(1 - w, x + dx));
          y = Math.max(0, Math.min(1 - h, y + dy));
        }
        draw();
      };
      root.querySelector("header")!.append(action("Cancel", close));
      const place = action("Place copy", async () => {
        if (place.disabled || ed.readOnly) return;
        place.disabled = true;
        const sx = Math.ceil(x * copy.width),
          sy = Math.ceil(y * copy.height);
        const crop = document.createElement("canvas");
        crop.width = Math.floor((x + w) * copy.width) - sx;
        crop.height = Math.floor((y + h) * copy.height) - sy;
        const ctx = crop.getContext("2d")!;
        // Light ink from a dark board can't be seen on light paper, or the reverse, so the clip brings its paper.
        if (isDark(source) !== isDark(ed.paper)) {
          ctx.fillStyle = source;
          ctx.fillRect(0, 0, crop.width, crop.height);
        }
        ctx.drawImage(copy, -sx, -sy);
        const current = () =>
          root.isConnected && this.ui.dialog.open && board === this.access.tabs().active && !ed.readOnly;
        try {
          const blob = await canvasBlob(crop, "image/png");
          if (!blob) throw Error();
          if (!current()) return;
          const asset = await this.assets.add(blob);
          if (!current()) return;
          const { zoom, x: ox, y: oy } = ed.view;
          const scale = Math.min((ed.viewportW * 0.54) / asset.width, (ed.viewportH * 0.43) / asset.height, 1) / zoom;
          const width = asset.width * scale,
            height = asset.height * scale;
          const pic: ImageItem = {
            type: "image",
            id: newId("clip"),
            src: asset.name,
            w: width,
            h: height,
            x: ox + ed.viewportW / 2 / zoom - width / 2,
            y: oy + ed.viewportH / 2 / zoom - height / 2,
            ...(dim.checked ? { opacity: 0.38 } : {}),
            ...(linked.checked && jump ? { jump } : {}),
          };
          ed.commit([...ed.items, pic], "Place clipping", []);
          ed.setTool("pen");
          close();
          this.ui.toast("Placed a copy. Draw over it or select it to move.");
        } catch {
          place.disabled = false;
          root.querySelector("small")!.textContent = "Couldn’t place this copy. Try a smaller area.";
        }
      });
      root.querySelector("footer")!.append(
        action("Full image", () => {
          x = y = 0;
          w = h = 1;
          draw();
        }),
        place,
      );
      draw();
    });
  }
}
