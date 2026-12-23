import { openAncestors } from "../model/mindmap";
import type { Editor } from "../editor/editor";
import { itemsBBox, isEmptyBBox, isPickable } from "../model/geometry";
import { isBoardFrame } from "../model/board-frames";
import {
  isFolder, itemLabel, layerEntries, layerLabel, layerRows, layerTypes, movableLayers, overlappingEntries, placeLayers,
  type LayerEntry, type LayerRow as Row,
} from "../model/layers";
import { isHidden, type Item } from "../model/types";
import type { Renderer } from "../render/renderer";
import { ICONS } from "./icons";
import "./layer-tools.css";

const ROW_H = 52;
const THUMB_W = 46;
const THUMB_H = 36;
const DRAG_SLOP = 5;

type Side = "above" | "below";

interface Press {
  pointerId: number;
  row: Row;
  rowIndex: number;
  startX: number;
  startY: number;
  additive: boolean;
  canDrag: boolean;
  dragging: boolean;
  moving?: ReadonlySet<string>;
  ghost?: HTMLElement;
}

export interface LayersHooks {
  /** Called when the panel opens, so other side panels can close. */
  onShow(): void;
  onVisibilityChange(open: boolean): void;
  /** A short message at the bottom of the window. */
  toast(text: string): void;
}

/**
 * Canva-style Layers panel: every layer as a row with a preview, top of the
 * stack first. Tap to select, drag to restack, groups fold open.
 * The list is virtualized because a handwriting board can have thousands of strokes.
 */
export class LayersPanel {
  open = false;
  private panel: HTMLElement;
  private multiple = false;
  private multiButton!: HTMLButtonElement;
  private caption!: HTMLElement;
  private count!: HTMLElement;
  private tabAll!: HTMLButtonElement;
  private tabOverlap!: HTMLButtonElement;
  private scroller!: HTMLElement;
  private spacer!: HTMLElement;
  private rowsBox!: HTMLElement;
  private indicator!: HTMLElement;
  private message!: HTMLElement;
  private foot!: HTMLElement;
  private findButton!: HTMLButtonElement;
  private filters!: HTMLElement;
  private query!: HTMLInputElement;
  private frame!: HTMLSelectElement;
  private type!: HTMLSelectElement;
  private state!: HTMLSelectElement;
  private clearFilters!: HTMLButtonElement;
  private scene?: readonly Item[];
  private allRows?: Row[];
  private placing: Side | null = null;
  private focusId?: string;
  private phone = matchMedia("(max-width: 600px), (max-height: 500px)");
  private tab: "all" | "overlap" = "all";
  private expanded = new Set<string>();
  private rows: Row[] = [];
  private painted?: { rows: Row[]; first: number; placing: boolean; readOnly: boolean };
  private entries: LayerEntry[] = [];
  private byId = new Map<string, Item>();
  private thumbs = new Map<string, { refs: Item[]; canvas: HTMLCanvasElement }>();
  private press: Press | null = null;
  private queued = false;
  private lastSelectionSig = "";

  constructor(
    private readonly editor: Editor,
    private readonly renderer: Renderer,
    private readonly hooks: LayersHooks,
  ) {
    this.panel = document.createElement("aside");
    this.panel.id = "layers";
    this.panel.setAttribute("aria-label", "Layers");
    this.panel.hidden = true;
    this.build();
    document.body.append(this.panel);
    this.panel.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.phone.addEventListener("change", () => this.syncDock());
    this.panel.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && (this.placing || !this.filters.hidden || this.press)) {
        e.preventDefault();
        if (this.press) this.endPress();
        else if (this.placing) this.setPlacement(null);
        else this.toggleFind(false);
      }
    });
    editor.onChange((kinds) => {
      if (kinds.has("load") || editor.focusFrameId !== this.focusId) {
        if (this.open && this.focusId && !editor.focusFrameId) this.close();
        this.focusId = editor.focusFrameId;
        this.resetList();
        this.multiple = false;
        this.tab = "all";
        this.expanded.clear();
        this.scroller.scrollTop = 0;
        this.endPress();
      }
      if (!this.open && this.scene && kinds.has("items")) this.resetList();
      if (this.open && (kinds.has("items") || kinds.has("selection") || kinds.has("access"))) {
        this.endPress();
        this.placing = null;
        this.queueRender();
      }
    });
  }

  // ------------------------------------------------------------------ build

  private build(): void {
    const head = document.createElement("div");
    head.className = "layers-head";
    head.innerHTML = `<h2>${ICONS.layers}<span>Layers</span></h2>`;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "btn";
    close.setAttribute("aria-label", "Close layers");
    close.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20"><path d="M6 6l12 12M18 6L6 18" stroke="#3b3833" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    close.addEventListener("click", () => this.close());
    this.multiButton = document.createElement("button");
    this.multiButton.type = "button";
    this.multiButton.className = "btn wide labeled layers-multiple";
    this.multiButton.addEventListener("click", () => {
      this.multiple = !this.multiple;
      this.renderFoot();
    });
    head.append(this.multiButton, close);

    const tabs = document.createElement("div");
    tabs.className = "layers-tabs";
    tabs.setAttribute("role", "tablist");
    this.tabAll = this.tabButton("All", "all");
    this.tabOverlap = this.tabButton("Overlapping", "overlap");
    tabs.append(this.tabAll, this.tabOverlap);

    const tools = document.createElement("div");
    tools.className = "layer-tools";
    this.findButton = document.createElement("button");
    this.findButton.type = "button";
    this.findButton.className = "btn";
    this.findButton.innerHTML = ICONS.search;
    this.findButton.title = "Find layers";
    this.findButton.setAttribute("aria-label", "Find layers");
    this.findButton.setAttribute("aria-controls", "layer-filters");
    this.findButton.setAttribute("aria-expanded", "false");
    this.findButton.onclick = () => this.toggleFind(this.filters.hidden);
    tools.append(tabs, this.findButton);
    this.buildFilters();

    const caption = document.createElement("div");
    caption.className = "layers-caption";
    this.caption = document.createElement("span");
    this.count = document.createElement("span");
    this.count.className = "layers-count";
    this.count.setAttribute("role", "status");
    caption.append(this.caption, this.count);

    this.scroller = document.createElement("div");
    this.scroller.className = "layers-scroll";
    this.scroller.setAttribute("role", "listbox");
    this.scroller.setAttribute("aria-label", "Board layers");
    this.scroller.setAttribute("aria-multiselectable", "true");
    this.spacer = document.createElement("div");
    this.spacer.className = "layers-spacer";
    this.rowsBox = document.createElement("div");
    this.rowsBox.className = "layers-rows";
    this.indicator = document.createElement("div");
    this.indicator.className = "layers-drop";
    this.indicator.hidden = true;
    this.message = document.createElement("p");
    this.message.className = "layers-empty";
    this.message.hidden = true;
    this.spacer.append(this.rowsBox, this.indicator);
    this.scroller.append(this.spacer, this.message);
    this.scroller.addEventListener("scroll", () => this.renderRows());
    // Rotation and the soft keyboard can change the visible rows without a scroll.
    new ResizeObserver(() => {
      if (this.open) this.renderRows();
    }).observe(this.scroller);
    this.rowsBox.addEventListener("pointerleave", () => {
      if (!this.press && this.editor.live.highlight) this.editor.setLive({});
    });

    this.foot = document.createElement("div");
    this.foot.className = "layers-foot";

    this.panel.append(head, tools, this.filters, caption, this.scroller, this.foot);
  }

  private buildFilters(): void {
    this.filters = document.createElement("div");
    this.filters.id = "layer-filters";
    this.filters.hidden = true;
    this.query = document.createElement("input");
    this.query.type = "search";
    this.query.placeholder = "Search layers";
    this.query.setAttribute("aria-label", "Search layers");
    this.query.autocomplete = "off";
    this.query.oninput = () => this.filterChanged();
    this.query.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) this.rowsBox.querySelector<HTMLElement>(".layer-row")?.focus();
    };
    this.clearFilters = document.createElement("button");
    this.clearFilters.type = "button";
    this.clearFilters.className = "btn wide";
    this.clearFilters.setAttribute("aria-label", "Clear layer filters");
    this.clearFilters.textContent = "Reset";
    this.clearFilters.onclick = () => {
      this.resetFilters();
      this.filterChanged();
    };
    const choices = (label: string, options: Record<string, string>) => {
      const select = document.createElement("select");
      select.setAttribute("aria-label", label);
      for (const [value, text] of Object.entries(options)) select.add(new Option(text, value));
      select.onkeydown = (e) => e.stopPropagation();
      select.onchange = () => this.filterChanged();
      return select;
    };
    this.frame = choices("Layer frame", { "": "All frames" });
    this.type = choices("Layer type", { "": "All types", ...layerTypes });
    this.state = choices("Layer state", { "": "All states", locked: "Locked", unlocked: "Unlocked", hidden: "Hidden", visible: "Visible" });
    const picks = document.createElement("div");
    picks.append(this.frame, this.type, this.state);
    this.filters.append(this.query, this.clearFilters, picks);
  }

  /** A closed panel can reuse the active board's index until the first edit or switch. */
  private resetList(keepIndex = false): void {
    this.resetFilters();
    this.filters.hidden = true;
    this.findButton.setAttribute("aria-expanded", "false");
    this.rows = [];
    this.painted = undefined;
    this.rowsBox.replaceChildren();
    if (keepIndex) return;
    this.scene = this.allRows = undefined;
    this.entries = [];
    this.byId.clear();
    this.thumbs.clear();
    this.frame.replaceChildren();
  }

  private resetFilters(): void {
    this.query.value = this.frame.value = this.type.value = this.state.value = "";
  }

  private filterChanged(): void {
    this.scroller.scrollTop = 0;
    this.render();
  }

  private toggleFind(open: boolean): void {
    this.filters.hidden = !open;
    this.findButton.setAttribute("aria-expanded", String(open));
    if (open) this.query.focus();
    else {
      this.resetFilters();
      this.findButton.focus();
    }
    this.filterChanged();
  }

  private tabButton(label: string, tab: "all" | "overlap"): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "layers-tab";
    b.setAttribute("role", "tab");
    b.textContent = label;
    b.addEventListener("click", () => {
      this.tab = tab;
      this.scroller.scrollTop = 0;
      this.render();
    });
    return b;
  }

  // ----------------------------------------------------------------- state

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  show(): void {
    this.hooks.onShow();
    this.open = true;
    this.panel.hidden = false;
    this.syncDock();
    this.lastSelectionSig = "";
    this.render();
    this.hooks.onVisibilityChange(true);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.syncDock();
    this.multiple = false;
    this.placing = null;
    this.resetList(this.scene === this.editor.interactionItems);
    this.panel.hidden = true;
    this.endPress();
    if (this.editor.live.highlight) this.editor.setLive({});
    const active = document.activeElement as HTMLElement | null;
    if (active && this.panel.contains(active)) active.blur();
    this.hooks.onVisibilityChange(false);
  }

  // On a phone, the sheet covers the selection dock (including Group and Done).
  private syncDock(): void {
    const bar = document.getElementById("contextbar");
    if (bar) bar.inert = this.open && this.phone.matches;
  }

  private queueRender(): void {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      if (this.open) this.render();
    });
  }

  // ---------------------------------------------------------------- render

  render(): void {
    const ed = this.editor;
    const scene = ed.interactionItems;
    if (scene !== this.scene) {
      this.scene = scene;
      this.allRows = undefined;
      this.byId.clear();
      for (const it of scene) this.byId.set(it.id, it);
      this.entries = layerEntries(scene);
      if (this.expanded.size) {
        const keys = new Set(this.entries.map(e => e.key));
        for (const k of this.expanded) if (!keys.has(k)) this.expanded.delete(k);
      }
      const frame = this.frame.value;
      const pages = scene.filter(isBoardFrame).filter(it => !isHidden(it));
      this.frame.replaceChildren(new Option("All frames", ""), ...pages.map(p => new Option(p.frame, p.id)));
      this.frame.value = pages.some(p => p.id === frame) ? frame : "";
      this.frame.hidden = !pages.length || !!ed.focusFrameId;
    }
    const hasSelection = ed.selection.size > 0;
    let shown = this.entries;
    if (this.tab === "overlap") {
      const area = itemsBBox(ed.selectedItems());
      shown = hasSelection && !isEmptyBBox(area) ? overlappingEntries(scene, shown, area) : [];
    }
    const filter = { query: this.query.value, frame: this.frame.value, type: this.type.value, state: this.state.value };
    const filtering = !!(filter.query.trim() || filter.frame || filter.type || filter.state);
    this.panel.classList.toggle("finding", !this.filters.hidden);
    this.clearFilters.disabled = !filtering;
    // A selection only changes row highlighting. Reuse the index of the common All view.
    const unfiltered = !filtering && !this.expanded.size && this.tab === "all";
    const rows = (unfiltered && this.allRows) || layerRows(shown, this.byId, this.expanded, filter);
    if (unfiltered) this.allRows = rows;
    this.rows = rows;

    this.tabAll.setAttribute("aria-selected", String(this.tab === "all"));
    this.tabOverlap.setAttribute("aria-selected", String(this.tab === "overlap"));
    this.tabOverlap.disabled = !hasSelection && this.tab !== "overlap";
    this.tabOverlap.title = hasSelection ? "" : "Select something first";

    this.message.hidden = rows.length > 0;
    if (!rows.length) {
      this.message.textContent =
        filtering ? "No matching layers. Try another name or reset the filters." : this.tab === "overlap"
          ? hasSelection
            ? "Nothing else overlaps this."
            : "Select something on the board to see what overlaps it."
          : "Nothing here yet. Everything you draw shows up here, newest on top.";
    }
    this.spacer.style.height = `${rows.length * ROW_H}px`;
    this.renderFoot();
    this.scrollSelectionIntoView();
    this.renderRows();
  }

  private renderRows(): void {
    const ed = this.editor;
    const top = this.scroller.scrollTop;
    const h = this.scroller.clientHeight || 400;
    const first = Math.max(0, Math.floor(top / ROW_H) - 4);
    const last = Math.min(this.rows.length, Math.ceil((top + h) / ROW_H) + 4);
    // Selection and ResizeObserver notifications can arrive between pointerdown
    // and a drag. Keep the handles and keyboard focus on the same DOM nodes.
    const visible = this.painted;
    const windowRows = this.rows.slice(first, last);
    // A filter may return new Row wrappers for the same immutable layer entries.
    if (visible && visible.first === first && visible.rows.length === windowRows.length &&
        visible.placing === !!this.placing && visible.readOnly === ed.readOnly &&
        visible.rows.every(({ entry, childId }, i) => entry === windowRows[i].entry && childId === windowRows[i].childId)) {
      for (let i = first; i < last; i++) this.markSelected(this.rowsBox.children[i - first], this.rows[i]);
      return;
    }
    this.painted = { rows: windowRows, first, placing: !!this.placing, readOnly: ed.readOnly };
    const used = new Set<string>();
    const frag = document.createDocumentFragment();
    for (let i = first; i < last; i++) frag.append(this.rowEl(this.rows[i], i, ed, used));
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && active.matches(".layer-row:focus-visible") ? active.dataset.key : undefined;
    this.rowsBox.replaceChildren(frag);
    if (focused) this.rowsBox.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    if (this.thumbs.size > 400) for (const k of this.thumbs.keys()) if (!used.has(k)) this.thumbs.delete(k);
  }

  private markSelected(el: Element, { entry, childId }: Row): void {
    const selection = this.editor.selection;
    const ids = childId ? [childId] : entry.ids;
    const selected = !childId && entry.panelId ? selection.has(entry.panelId) : ids.every(id => selection.has(id));
    el.classList.toggle("selected", selected);
    el.classList.toggle("partial", !selected && ids.some(id => selection.has(id)));
    el.setAttribute("aria-selected", String(selected));
  }

  private rowEl(row: Row, index: number, ed: Editor, used: Set<string>): HTMLElement {
    const { entry, childId } = row;
    const ids = childId ? [childId] : entry.ids;
    const el = document.createElement("div");
    el.className = "layer-row";
    if (childId) el.classList.add("child");
    if (isFolder(entry) && !childId) el.classList.add(entry.kind);
    el.style.top = `${index * ROW_H}px`;
    el.setAttribute("role", "option");
    this.markSelected(el, row);
    el.tabIndex = 0;
    el.addEventListener("keydown", (e) => {
      if (e.target !== el) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.selectRow(row, this.multiple || e.ctrlKey || e.metaKey || e.shiftKey);
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const next = e.key === "ArrowUp" ? el.previousElementSibling : el.nextElementSibling;
        if (next instanceof HTMLElement) next.focus();
      }
    });
    el.addEventListener("click", (e) => {
      // Accessibility services can activate a row without sending a pointer sequence.
      if (e.detail === 0) this.selectRow(row, this.multiple);
    });
    el.dataset.key = childId ?? entry.key;

    if (isFolder(entry) && !childId) {
      const caret = document.createElement("button");
      caret.type = "button";
      caret.className = "layer-caret";
      const open = this.expanded.has(entry.key);
      const what = entry.kind === "panel" ? "panel" : entry.kind === "drawing" ? "drawing" : "group";
      caret.setAttribute("aria-label", open ? `Hide what's in this ${what}` : `Show what's in this ${what}`);
      caret.setAttribute("aria-expanded", String(open));
      caret.innerHTML = ICONS.chevron;
      caret.addEventListener("pointerdown", (e) => e.stopPropagation());
      caret.addEventListener("click", (e) => {
        e.stopPropagation();
        if (open) this.expanded.delete(entry.key);
        else this.expanded.add(entry.key);
        this.painted = undefined; // The caret changes even if the children are offscreen.
        this.render();
      });
      el.append(caret);
    } else {
      const pad = document.createElement("span");
      pad.className = "layer-indent";
      el.append(pad);
    }

    const thumbKey = childId ?? entry.key;
    used.add(thumbKey);
    el.append(this.thumb(thumbKey, ids));

    const name = document.createElement("span");
    name.className = "layer-name";
    name.textContent = childId ? itemLabel(this.byId.get(childId)!) : layerLabel(entry, this.byId);
    name.title = name.textContent;
    el.append(name);

    // Eye and lock, like in Canva and drawing apps. A group or drawing row hides or locks all of it.
    const members = ids.map((id) => this.byId.get(id)).filter((i): i is Item => !!i);
    const hidden = members.length > 0 && members.every((i) => i.hidden);
    const locked = members.length > 0 && members.every((i) => i.locked);
    if (hidden) el.classList.add("is-hidden");
    if (locked) el.classList.add("is-locked");
    if (!ed.readOnly && !this.placing) {
      const eye = this.rowToggle(hidden ? "eyeOff" : "eye", hidden ? "Show on the board" : "Hide from the board", hidden, () =>
        ed.setHidden(ids, !hidden),
      );
      eye.classList.add("layer-eye");
      const lock = this.rowToggle(locked ? "lock" : "unlock", locked ? "Unlock so it can be moved" : "Lock so it stays put", locked, () =>
        ed.setLocked(ids, !locked),
      );
      lock.classList.add("layer-lock");
      el.append(eye, lock);
    }

    if ((!childId || entry.kind === "drawing") && !ed.readOnly && !this.placing && members.every(isPickable)) {
      const handle = document.createElement("span");
      handle.className = "layer-handle";
      handle.title = "Drag to move up or down";
      handle.innerHTML = ICONS.dragHandle;
      el.append(handle);
    }

    el.addEventListener("pointerenter", () => {
      if (!this.press) ed.setLive({ highlight: ids.filter(id => !isHidden(this.byId.get(id)!)) });
    });
    el.addEventListener("pointerdown", (e) => this.onRowDown(e, row, index));
    return el;
  }

  private rowToggle(icon: "eye" | "eyeOff" | "lock" | "unlock", label: string, on: boolean, run: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "layer-toggle";
    b.innerHTML = ICONS[icon];
    b.title = label;
    b.setAttribute("aria-label", label);
    b.setAttribute("aria-pressed", String(on));
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      run();
    });
    return b;
  }

  /** Redraw every preview: the graphics process lost them. */
  refreshAllThumbnails(): void {
    this.thumbs.clear();
    if (!this.open) return;
    this.painted = undefined;
    this.queueRender();
  }

  /** Redraw previews that show this picture (called once it has loaded). */
  refreshThumbnails(src: string): void {
    let changed = false;
    for (const [k, t] of this.thumbs) {
      if (t.refs.some((r) => r.type === "image" && r.src === src)) {
        this.thumbs.delete(k);
        changed = true;
      }
    }
    if (changed && this.open) {
      this.painted = undefined;
      this.queueRender();
    }
  }

  /** A font finished loading: text previews ("Aa" in the text's font) are drawn again. */
  refreshTextThumbnails(): void {
    let changed = false;
    for (const [k, t] of this.thumbs) {
      if (t.refs.some((r) => r.type === "text")) {
        this.thumbs.delete(k);
        changed = true;
      }
    }
    if (changed && this.open) {
      this.painted = undefined;
      this.queueRender();
    }
  }

  private thumb(key: string, ids: string[]): HTMLCanvasElement {
    const refs = ids.map(id => this.byId.get(id)!).filter(it => it && !isHidden(it));
    const cached = this.thumbs.get(key);
    if (cached && cached.refs.length === refs.length && cached.refs.every((r, i) => r === refs[i])) return cached.canvas;
    const canvas = cached?.canvas ?? document.createElement("canvas");
    canvas.className = "layer-thumb";
    canvas.style.width = `${THUMB_W}px`;
    canvas.style.height = `${THUMB_H}px`;
    // draw bottom-up so the preview stacks like the board
    this.renderer.drawThumbnail(canvas, refs.slice().reverse(), THUMB_W, THUMB_H);
    this.thumbs.set(key, { refs, canvas });
    return canvas;
  }

  private renderFoot(): void {
    const ed = this.editor;
    const n = ed.selection.size;
    this.panel.classList.toggle("placing", !!this.placing);
    this.multiButton.disabled = ed.interactionItems.length === 0 || !!this.placing;
    if (!ed.interactionItems.length) this.multiple = false;
    this.multiButton.textContent = this.multiple ? "Done" : "Select multiple";
    this.multiButton.classList.toggle("primary", this.multiple);
    this.caption.textContent = this.placing ? "Tap a destination layer" :
      !this.clearFilters.disabled ? `${this.rows.length} matching ${this.rows.length === 1 ? "row" : "rows"}` :
      this.multiple ? "Tap to add or remove" : "Top of the board first";
    const label = this.multiple || n ? `${n} selected` : "";
    if (this.count.textContent !== label) this.count.textContent = label;
    this.foot.replaceChildren();
    if (this.placing) {
      const buttons = document.createElement("div");
      buttons.className = "layer-placement";
      for (const side of ["above", "below", null] as const) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn wide";
        b.textContent = side === "above" ? "Above" : side === "below" ? "Below" : "Cancel";
        if (side) b.setAttribute("aria-pressed", String(side === this.placing));
        b.onclick = () => this.setPlacement(side);
        buttons.append(b);
      }
      this.foot.append(buttons);
      return;
    }
    if (n === 0) {
      const hint = document.createElement("p");
      hint.className = "layers-hint";
      hint.textContent = ed.readOnly ? "Tap a layer to select it." : "Tap a layer to select it. Drag the dots to reorder.";
      this.foot.append(hint);
      return;
    }
    if (ed.readOnly) return;
    const actions = document.createElement("div");
    actions.className = "layers-actions";
    const moving = movableLayers(ed.interactionItems, ed.selection);
    if (moving && moving.size < ed.interactionItems.length)
      actions.append(this.footButton("layers", "Move", () => this.setPlacement("above")));
    if (n > 1 && !ed.selectionIsOneGroup) actions.append(this.footButton("group", "Group", () => ed.groupSelection()));
    if (ed.selectionIsGrouped) actions.append(this.footButton("ungroup", "Ungroup", () => ed.ungroupSelection()));
    actions.append(
      this.footButton("duplicate", "Duplicate", () => ed.duplicateSelection()),
      this.footButton("trash", "Delete", () => ed.deleteSelection(), "danger"),
    );
    actions.classList.toggle("compact", actions.childElementCount > 3);
    this.foot.append(actions);
  }

  private setPlacement(side: Side | null): void {
    this.placing = side;
    this.render();
    if (side) this.foot.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  }

  private footButton(icon: "layers" | "group" | "ungroup" | "duplicate" | "trash", label: string, run: () => void, extra = ""): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `btn wide labeled ${extra}`.trim();
    b.innerHTML = ICONS[icon];
    const t = document.createElement("span");
    t.textContent = label;
    b.append(t);
    b.addEventListener("click", run);
    return b;
  }

  /** When the selection changes on the board, bring its row into view (like Canva). */
  private scrollSelectionIntoView(): void {
    const sig = [...this.editor.selection].sort().join(",");
    if (sig === this.lastSelectionSig) return;
    this.lastSelectionSig = sig;
    if (!sig) return;
    const i = this.rows.findIndex((r) => (r.childId ? [r.childId] : r.entry.ids).some((id) => this.editor.selection.has(id)));
    if (i < 0) return;
    const top = i * ROW_H;
    const view = this.scroller.clientHeight;
    if (top < this.scroller.scrollTop || top + ROW_H > this.scroller.scrollTop + view) {
      this.scroller.scrollTop = Math.max(0, top - view / 2 + ROW_H / 2);
    }
  }

  // --------------------------------------------------------------- gestures

  private onRowDown(e: PointerEvent, row: Row, rowIndex: number): void {
    if (this.press || (e.button !== 0 && e.pointerType === "mouse")) return;
    e.preventDefault();
    // A finger can scroll from anywhere on a row except its reorder grip.
    const grip = e.target instanceof Element && e.target.closest(".layer-handle");
    this.press = {
      pointerId: e.pointerId, row, rowIndex, startX: e.clientX, startY: e.clientY,
      additive: this.multiple || e.ctrlKey || e.metaKey || e.shiftKey,
      canDrag: !this.placing && (!row.childId || row.entry.kind === "drawing") &&
        !this.editor.readOnly && (e.pointerType !== "touch" || !!grip),
      dragging: false,
    };
    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onCancel);
  }

  private onMove = (e: PointerEvent): void => {
    const p = this.press;
    if (!p || e.pointerId !== p.pointerId) return;
    if (!p.dragging) {
      if (!p.canDrag) {
        if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) >= DRAG_SLOP) this.endPress();
        return;
      }
      if (Math.abs(e.clientY - p.startY) < DRAG_SLOP) return;
      const { entry, childId } = p.row;
      const ids = childId ? [childId] : entry.panelId ? [entry.panelId] : entry.ids;
      const selected = this.editor.selection;
      const picked = ids.every(id => selected.has(id)) ? selected : new Set(ids);
      const moving = movableLayers(this.editor.interactionItems, picked);
      if (!moving) {
        this.endPress();
        this.hooks.toast("Choose an unlocked, visible layer or a whole group.");
        return;
      }
      p.moving = moving;
      p.dragging = true;
      this.panel.classList.add("dragging");
      this.editor.setLive({});
      const src = this.rowsBox.querySelector<HTMLElement>(`[data-key="${CSS.escape(childId ?? entry.key)}"]`);
      if (src) {
        const ghost = src.cloneNode(true) as HTMLElement;
        const r = src.getBoundingClientRect();
        ghost.classList.add("layer-ghost");
        ghost.inert = true;
        const name = ghost.querySelector(".layer-name");
        if (name && moving.size > ids.length) name.textContent = moving.size + " items";
        ghost.style.width = `${r.width}px`;
        ghost.style.left = `${r.left}px`;
        ghost.style.top = `${r.top}px`;
        // canvases do not copy their pixels when cloned
        const from = src.querySelector("canvas");
        const to = ghost.querySelector("canvas");
        if (from && to) {
          to.width = from.width;
          to.height = from.height;
          to.getContext("2d")!.drawImage(from, 0, 0);
        }
        document.body.append(ghost);
        p.ghost = ghost;
        src.classList.add("drag-source");
      }
    }
    if (p.ghost) p.ghost.style.transform = `translateY(${e.clientY - p.startY}px)`;
    this.autoScroll(e.clientY);
    const slot = this.slotAt(e.clientY);
    this.indicator.hidden = false;
    this.indicator.style.top = `${slot * ROW_H - 1}px`;
  };

  private onUp = (e: PointerEvent): void => {
    const p = this.press;
    if (!p || e.pointerId !== p.pointerId) return;
    if (p.dragging && p.moving) {
      const slot = this.slotAt(e.clientY);
      const above = slot <= p.rowIndex;
      const target = this.rows[above ? slot : slot - 1];
      this.endPress();
      if (target && target !== p.row) this.place(p.moving, target, above ? "above" : "below");
    } else {
      this.endPress();
      ignoreNextClick();
      this.selectRow(p.row, p.additive);
    }
  };

  private onCancel = (e: PointerEvent): void => {
    if (this.press && e.pointerId === this.press.pointerId) this.endPress();
  };

  private endPress(): void {
    const p = this.press;
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onCancel);
    this.press = null;
    if (!p) return;
    p.ghost?.remove();
    this.indicator.hidden = true;
    this.panel.classList.remove("dragging");
    this.rowsBox.querySelector(".drag-source")?.classList.remove("drag-source");
  }

  private autoScroll(clientY: number): void {
    const r = this.scroller.getBoundingClientRect();
    if (clientY < r.top + 36) this.scroller.scrollTop -= 12;
    else if (clientY > r.bottom - 36) this.scroller.scrollTop += 12;
  }

  /** Insertion slot (0..rows.length) under the pointer. */
  private slotAt(clientY: number): number {
    const r = this.scroller.getBoundingClientRect();
    const y = clientY - r.top + this.scroller.scrollTop;
    return Math.max(0, Math.min(this.rows.length, Math.round(y / ROW_H)));
  }

  private place(ids: ReadonlySet<string>, target: Row, side: Side): void {
    const ed = this.editor;
    const anchor = target.childId && target.entry.kind === "drawing" ? [target.childId] : target.entry.ids;
    if (anchor.every(id => ids.has(id))) {
      if (this.placing) this.hooks.toast("Choose a layer outside the selection.");
      return;
    }
    const next = placeLayers(ed.items, ids, anchor, side, ed.interactionItems);
    if (next === ed.items) {
      if (this.placing) this.hooks.toast("The layers are already there.");
      return;
    }
    this.lastSelectionSig = "";
    ed.commit(next, "Reorder layers");
  }

  private selectRow(row: Row, additive: boolean): void {
    const ed = this.editor;
    if (document.activeElement === this.query) this.query.blur();
    if (this.placing) return this.place(ed.selection, row, this.placing);
    const ids = row.childId ? [row.childId] : row.entry.panelId ? [row.entry.panelId] : row.entry.ids;
    const members = ids.map((id) => this.byId.get(id)).filter((i): i is Item => !!i);
    if (members.length && members.every((i) => i.hidden || i.locked)) {
      this.hooks.toast(members.every((i) => i.locked) ? "This layer is locked. Tap its lock to move it again." : "This layer is hidden. Tap its eye to show it.");
      if (members.every((i) => i.hidden)) return;
      ed.revealItems(ids);
      return;
    }
    if (ids.length === 1 && members[0]?.type === "note" && members[0].topic) {
      const revealed = openAncestors(ed.items, ids[0]);
      if (revealed !== ed.items) ed.commit(revealed, "Reveal topic");
    }
    if (ed.tool !== "lasso") ed.setTool("lasso");
    if (additive) {
      // A locked or hidden member must not prevent toggling the rest of its group off.
      const all = members.some(isPickable) && members.every((it) => !isPickable(it) || ed.selection.has(it.id));
      const next = new Set(ed.selection);
      for (const id of ids) {
        if (all) next.delete(id);
        else next.add(id);
      }
      ed.selectExact(next);
    } else {
      ed.selectExact(ids);
      ed.revealItems(ids);
    }
    // The row she tapped is already in view, so the list should not jump.
    this.lastSelectionSig = [...ed.selection].sort().join(",");
  }
}

/** The click of a tap comes after its pointerup. By then the rows may be drawn again, with an eye under the finger. */
function ignoreNextClick(): void {
  const stop = (e: Event) => {
    if (e.type === "click" && (e as MouseEvent).detail === 0) return;
    if (e.type === "click") {
      e.stopPropagation();
      e.preventDefault();
    }
    done();
  };
  const done = () => {
    clearTimeout(late);
    window.removeEventListener("click", stop, true);
    window.removeEventListener("pointerdown", stop, true);
  };
  const late = setTimeout(done, 400);
  window.addEventListener("click", stop, true);
  window.addEventListener("pointerdown", stop, true);
}
