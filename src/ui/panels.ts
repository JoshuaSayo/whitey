import { newId } from "../model/ids";
import { asPanel, canClip, centeredIn, divide, episode, type Division, type Cut } from "../model/panels";
import { bindPanel, isPanel, panelBox, resolvePanels } from "../model/masks";
import type { Item, Panel, ShapeItem } from "../model/types";
import { itemsBBox, translateItem } from "../model/geometry";
import { editCovers } from "./covers";
import { cropPicture } from "./crop";
import { openReader } from "./reader";
import { previewCanvas } from "./preview";
import { ICONS } from "./icons";
import type { StudioDeps } from "./export";
import "./studio.css";

export type StudioMode = "crop" | "covers" | "panel" | "reader";

export function studio(d: StudioDeps, mode: StudioMode) {
  const { editor: ed } = d;
  const sel = ed.selectedItems();
  if (mode === "crop") {
    if (sel[0]?.type === "image") void cropPicture(d, sel[0]);
    return;
  }
  if (mode === "covers") {
    if (sel[0]?.type === "image") void editCovers(d, sel[0]);
    return;
  }
  if (mode === "reader") return reader(d);
  const frame = sel.find(isPanel);
  if (!frame && sel.every((i) => i.panelId)) return membership(d, sel);
  const container =
    frame ?? sel.find((i) => i.type === "shape" && !i.panelId && !i.label && (i.kind === "rect" || i.kind === "ellipse"));
  if (container?.type === "shape") return editPanel(d, container, sel);
  d.ui.toast("Select a panel border, rectangle or ellipse with the artwork to clip.");
}

function reader(d: StudioDeps, id?: string) {
  openReader(
    d,
    id,
    () => editPanel(d),
    (p) => editPanel(d, p),
  );
}

function membership(d: StudioDeps, art: Item[]) {
  const { editor: ed, ui } = d;
  const ids = new Set(art.map((i) => i.id));
  const out = !art.every((i) => i.bleed);
  ui.openDialog((root, close) => {
    root.classList.add("art-dialog", "membership");
    root.innerHTML = `<header><h2>${ICONS.panels} Panel artwork</h2><button aria-label="Close">${ICONS.close}</button></header>
      <p>Let a detail cross the border while keeping it attached, or remove it from the panel entirely.</p>
      <button class="primary">${out ? "Allow overflow" : "Clip to panel"}</button>
      <button class="secondary">Detach artwork</button><button class="parent secondary">Edit panel</button>`;
    root.querySelector("button")!.onclick = close;
    const parent = ed.items.find((i) => i.id === art[0].panelId);
    const edit = root.querySelector<HTMLButtonElement>(".parent")!;
    edit.hidden = !isPanel(parent) || !!parent.locked;
    edit.onclick = () => {
      close();
      if (isPanel(parent)) editPanel(d, parent);
    };
    root.querySelector<HTMLButtonElement>(".primary")!.onclick = () => {
      ed.commit(
        ed.items.map((i) => (ids.has(i.id) ? { ...i, bleed: out ? true : undefined } : i)),
        "Panel overflow",
      );
      close();
    };
    root.querySelector<HTMLButtonElement>(".secondary")!.onclick = () => {
      ed.commit(
        ed.items.map((i) => (ids.has(i.id) ? bindPanel(i) : i)),
        "Detach artwork",
      );
      close();
    };
  });
}

function editPanel(d: StudioDeps, shape?: ShapeItem, selection: Item[] = []) {
  const { editor: ed, ui } = d;
  if (ed.readOnly || shape?.locked) return;
  const source = ed.items;
  const zoom = ed.view.zoom;
  const cx = ed.view.x + ed.viewportW / 2 / zoom,
    cy = ed.view.y + ed.viewportH / 2 / zoom;
  const previous = episode(source).panels;
  const prev = previous.at(-1);
  const region = prev ? itemsBBox(previous) : null;
  const width = region
    ? Math.max(...previous.map((p) => Math.max(p.x1, p.x2))) - Math.min(...previous.map((p) => Math.min(p.x1, p.x2)))
    : Math.min(800, (ed.viewportW * 0.72) / zoom);
  const height = region ? width * 0.56 : Math.min(width * 0.62, (ed.viewportH * 0.6) / zoom);
  const x = region ? (region.minX + region.maxX - width) / 2 : cx - width / 2,
    y = region ? region.maxY + 160 : cy - height / 2;
  const base = asPanel(
    shape ?? {
      type: "shape",
      kind: "rect",
      id: newId("h"),
      color: "#302940",
      fill: false,
      width: 3,
      x1: x,
      y1: y,
      x2: x + width,
      y2: y + height,
    },
  );
  const candidates = selection.filter((i) => i.id !== base.id && canClip(i));
  const selected = new Set(candidates.map((i) => i.id));
  const isNew = !shape?.panel;
  const { w, h } = panelBox(base);
  const canSplit = base.kind === "rect" && !base.rot && Math.min(w, h) >= 16;
  const rowY = panelBox(base).y;
  const above = previous.filter((p) => panelBox(p).y < rowY);
  const rowGap = above.length ? rowY - Math.max(...above.map((p) => Math.max(p.y1, p.y2))) : -1;
  const later = new Set(previous.filter((p) => panelBox(p).y >= rowY).map((p) => p.id));
  const canSpace =
    (!shape || !isNew) && rowGap >= 0 && !source.some((i) => (later.has(i.id) || later.has(i.panelId ?? "")) && i.locked);
  ui.openDialog((root, close) => {
    root.classList.add("art-dialog", "panel-editor");
    root.innerHTML = `<header><h2>${ICONS.panels} ${isNew ? "Create panel" : "Edit panel"}</h2><button aria-label="Cancel panel changes">${ICONS.close}</button></header>
      <div class="art-stage"></div>
      <div class="art-fields">
        <label>Border<input aria-label="Border width" type="range" min="0" max="${Math.max(24, base.width)}" value="${base.width}"></label>
        <label>Color<input type="color" aria-label="Border color"></label>
        <label>Round corners<input aria-label="Round corners" type="range" min="0" max="${Math.max(1, Math.min(w, h) / 2)}" value="${base.panel.radius}"></label>
      </div>
      <div class="art-fields divide-controls">
        <label>Split panel<select aria-label="Split panel"><option value="none">No split</option><option value="horizontal">Horizontal</option><option value="vertical">Vertical</option><option value="diagonal">Diagonal</option><option value="custom">Draw a cut</option></select></label>
        <label>Gap <output></output><input type="range" aria-label="Panel gap" min="0" max="${Math.min(200, Math.floor(Math.min(w, h) * 0.65))}" value="${Math.round(Math.min(w, h) * 0.07)}"></label>
      </div>
      <label class="art-include"><input type="checkbox"> Include artwork centered inside</label>
      <label class="art-zoom row-space">Space above row <input aria-label="Space above row" type="range" min="0" max="${Math.max(1000, Math.ceil(rowGap))}" value="${Math.max(0, Math.round(rowGap))}"><output></output></label>
      <input class="frame-name" maxlength="64" aria-label="Panel name" placeholder="Panel name (optional)">
      <small role="status"></small><footer><button class="release secondary">Release mask</button><button class="read secondary">Reader</button><button class="primary">Apply</button></footer>`;
    const name=root.querySelector<HTMLInputElement>(".frame-name")!;
    name.value=base.panel.name??"";
    const [border, color, radius, gap, include] = root.querySelectorAll<HTMLInputElement>("input");
    if (/^#[a-f0-9]{6}$/i.test(base.color)) color.value = base.color;
    else color.value = "#302940";
    const split = root.querySelector("select")!;
    const button = (s: string) => root.querySelector<HTMLButtonElement>(s)!;
    const apply = button(".primary");
    include.checked = !!shape && isNew && !selected.size;
    root.querySelector<HTMLElement>(".divide-controls")!.hidden = !canSplit;
    root.querySelector<HTMLElement>(".art-include")!.hidden = !!selected.size;
    const space = root.querySelector<HTMLInputElement>(".row-space input")!;
    space.parentElement!.hidden = !canSpace;
    const stage = root.querySelector<HTMLElement>(".art-stage")!;
    stage.classList.toggle("cuttable", canSplit);
    let line: Cut | undefined;
    let mapPointer: (e: PointerEvent) => Cut["from"];
    const hint = root.querySelector("small")!;
    let next: readonly Item[] = source,
      panels: Panel[] = [];
    function preview() {
      const panel: Panel = {
        ...base,
        color: color.value,
        width: +border.value,
        panel: { ...base.panel, radius: +radius.value, name:name.value.trim()||undefined },
      };
      gap.disabled = split.value === "none";
      radius.disabled =
        base.kind === "ellipse" || !!base.panel.outline || split.value === "diagonal" || split.value === "custom";
      space.nextElementSibling!.textContent = space.value;
      root.querySelector("output")!.textContent = gap.disabled ? "" : gap.value;
      const draft = source.map((i) => {
        if (i.id === panel.id) return panel;
        if (selected.has(i.id) || (include.checked && !i.panelId && canClip(i) && centeredIn(i, panel)))
          return bindPanel(i, panel);
        return i;
      });
      if (!shape) draft.push(panel);
      let result,
        issue = "";
      try {
        result = divide(draft, panel, split.value as Division, +gap.value, line);
      } catch (e) {
        issue = (e as Error).message;
        result = { panels: [panel], items: draft };
      }
      apply.disabled = !!issue;
      panels = result.panels;
      next = resolvePanels(result.items);
      const art = next.filter((i) => panels.some((p) => p.id === i.id || p.id === i.panelId));
      const bounds = itemsBBox([panel]);
      const pad = Math.max(w, h) * 0.04;
      const box = { minX: bounds.minX - pad, minY: bounds.minY - pad, maxX: bounds.maxX + pad, maxY: bounds.maxY + pad };
      const canvas = previewCanvas(d.renderer, art, 550, 235, d.editor.paper, box);
      stage.replaceChildren(canvas);
      mapPointer = (e) => {
        const rect = canvas.getBoundingClientRect();
        const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
        return {
          x:
            (box.minX + box.maxX) / 2 +
            ((e.clientX - rect.left - rect.width / 2) * (box.maxX - box.minX)) / (canvas.width * scale),
          y:
            (box.minY + box.maxY) / 2 +
            ((e.clientY - rect.top - rect.height / 2) * (box.maxY - box.minY)) / (canvas.height * scale),
        };
      };
      if (split.value === "custom" && line) {
        const ctx = canvas.getContext("2d")!;
        ctx.save();
        ctx.resetTransform();
        ctx.strokeStyle = issue ? "#b11a42" : "#6c49e7";
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        for (const v of [line.from, line.to])
          ctx.lineTo(
            ((v.x - box.minX) * canvas.width) / (box.maxX - box.minX),
            ((v.y - box.minY) * canvas.height) / (box.maxY - box.minY),
          );
        ctx.stroke();
        ctx.restore();
      }
      apply.textContent =
        panels.length > 1 ? "Split panel" : selected.size ? "Clip artwork" : isNew ? "Create panel" : "Apply changes";
      hint.textContent =
        issue ||
        (panels.length > 1
          ? "Each side moves independently. Drag again to change the cut."
          : canSplit
            ? "Drag across the preview to cut at any angle. Shift snaps to 45° steps."
            : "Draw inside the border to clip new strokes. Drag the edge to move the panel and its artwork.");
    }
    if (canSplit) {
      let drag: { id: number; start: Cut["from"]; old?: Cut; mode: string } | undefined;
      let pending = 0;
      stage.onpointerdown = (e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        stage.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, start: mapPointer(e), old: line, mode: split.value };
      };
      stage.onpointermove = (e) => {
        if (drag?.id !== e.pointerId) return;
        const from = drag.start,
          to = mapPointer(e);
        const dx = to.x - from.x,
          dy = to.y - from.y,
          len = Math.hypot(dx, dy);
        if (len < Math.min(w, h) * 0.035) return;
        if (e.shiftKey) {
          const angle = (Math.round((Math.atan2(dy, dx) * 4) / Math.PI) * Math.PI) / 4;
          to.x = from.x + len * Math.cos(angle);
          to.y = from.y + len * Math.sin(angle);
        }
        line = { from, to };
        split.value = "custom";
        if (!pending)
          pending = requestAnimationFrame(() => {
            pending = 0;
            if (stage.isConnected) preview();
          });
      };
      stage.onpointerup =
        stage.onpointercancel =
        stage.onlostpointercapture =
          (e) => {
            if (drag?.id !== e.pointerId) return;
            if (e.type === "pointercancel") {
              line = drag.old;
              split.value = drag.mode;
            }
            drag = undefined;
            cancelAnimationFrame(pending);
            pending = 0;
            preview();
          };
    }
    root.oninput = preview;
    button("header button").onclick = close;
    button(".release").hidden = isNew;
    button(".release").onclick = () => {
      ed.commit(
        source.map((i) => (i.id === base.id ? { ...base, panel: undefined } : i.panelId === base.id ? bindPanel(i) : i)),
        "Release mask",
        [base.id],
      );
      close();
    };
    button(".read").hidden = isNew;
    button(".read").onclick = () => {
      close();
      reader(d, base.id);
    };
    apply.onclick = () => {
      if (ed.items !== source) return close();
      const shift = canSpace && space.value !== space.defaultValue ? Number(space.value) - rowGap : 0;
      if (shift) {
        panels.forEach((p) => later.add(p.id));
        next = resolvePanels(
          next.map((i) => (later.has(i.id) || later.has(i.panelId ?? "") ? translateItem(i, 0, shift) : i)),
        );
      }
      ed.setTool("lasso");
      ed.commit(
        next,
        apply.textContent!,
        panels.map((p) => p.id),
      );
      close();
      if (!shape || shift) ed.revealItems([base.id]);
    };
    preview();
  });
}
