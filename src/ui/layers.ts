import { openAncestors } from "../model/mindmap";
import type { Editor } from "../editor/editor";
import { itemsBBox, isEmptyBBox, isPickable } from "../model/geometry";
import { isFolder, itemLabel, layerEntries, layerLabel, overlappingEntries, type LayerEntry } from "../model/layers";
import type { Item } from "../model/types";
import type { Renderer } from "../render/renderer";
import { ICONS } from "./icons";

const ROW_H = 52;
const THUMB_W = 46;
const THUMB_H = 36;
const DRAG_SLOP = 5;

interface Row {
  entry: LayerEntry;
  /** Set for a member row inside an open group. */
  childId?: string;
}

interface Press {
  pointerId: number;
  row: Row;
  startX: number;
  startY: number;
  additive: boolean;
  canDrag: boolean;
  dragging: boolean;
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
  private tab: "all" | "overlap" = "all";
  private expanded = new Set<string>();
  private rows: Row[] = [];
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
    editor.onChange((kinds) => {
      if (kinds.has("load")) {
        this.multiple = false;
        this.tab = "all";
        this.expanded.clear();
        this.scroller.scrollTop = 0;
        this.endPress();
      }
      if (this.open && (kinds.has("items") || kinds.has("selection") || kinds.has("access"))) this.queueRender();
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
    this.rowsBox.addEventListener("pointerleave", () => {
      if (!this.press && this.editor.live.highlight) this.editor.setLive({});
    });

    this.foot = document.createElement("div");
    this.foot.className = "layers-foot";

    this.panel.append(head, tabs, caption, this.scroller, this.foot);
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
    this.lastSelectionSig = "";
    this.render();
    this.hooks.onVisibilityChange(true);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.multiple = false;
    this.panel.hidden = true;
    this.endPress();
    if (this.editor.live.highlight) this.editor.setLive({});
    const active = document.activeElement as HTMLElement | null;
    if (active && this.panel.contains(active)) active.blur();
    this.hooks.onVisibilityChange(false);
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
    this.byId = new Map(ed.items.map((it) => [it.id, it]));
    const all = layerEntries(ed.items);
    this.entries = all;
    const hasSelection = ed.selection.size > 0;
    let shown = all;
    if (this.tab === "overlap") {
      const area = itemsBBox(ed.selectedItems());
      shown = hasSelection && !isEmptyBBox(area) ? overlappingEntries(ed.items, all, area) : [];
    }
    // forget open groups that no longer exist
    for (const k of this.expanded) if (!all.some((e) => e.key === k)) this.expanded.delete(k);

    const rows: Row[] = [];
    for (const e of shown) {
      rows.push({ entry: e });
      if (isFolder(e) && this.expanded.has(e.key)) for (const id of e.ids) rows.push({ entry: e, childId: id });
    }
    this.rows = rows;

    this.tabAll.setAttribute("aria-selected", String(this.tab === "all"));
    this.tabOverlap.setAttribute("aria-selected", String(this.tab === "overlap"));
    this.tabOverlap.disabled = !hasSelection && this.tab !== "overlap";
    this.tabOverlap.title = hasSelection ? "" : "Select something first";

    this.message.hidden = rows.length > 0;
    if (!rows.length) {
      this.message.textContent =
        this.tab === "overlap"
          ? hasSelection
            ? "Nothing else overlaps this."
            : "Select something on the board to see what overlaps it."
          : "Nothing here yet. Everything you draw shows up here, newest on top.";
    }
    this.spacer.style.height = `${rows.length * ROW_H}px`;
    this.scrollSelectionIntoView();
    this.renderRows();
    this.renderFoot();
  }

  private renderRows(): void {
    const ed = this.editor;
    const top = this.scroller.scrollTop;
    const h = this.scroller.clientHeight || 400;
    const first = Math.max(0, Math.floor(top / ROW_H) - 4);
    const last = Math.min(this.rows.length, Math.ceil((top + h) / ROW_H) + 4);
    const used = new Set<string>();
    const frag = document.createDocumentFragment();
    for (let i = first; i < last; i++) frag.append(this.rowEl(this.rows[i], i, ed, used));
    this.rowsBox.replaceChildren(frag);
    if (this.thumbs.size > 400) for (const k of this.thumbs.keys()) if (!used.has(k)) this.thumbs.delete(k);
  }

  private rowEl(row: Row, index: number, ed: Editor, used: Set<string>): HTMLElement {
    const { entry, childId } = row;
    const ids = childId ? [childId] : entry.ids;
    const selected = !childId && entry.panelId ? ed.selection.has(entry.panelId) : ids.every((id) => ed.selection.has(id));
    const el = document.createElement("div");
    el.className = "layer-row";
    if (childId) el.classList.add("child");
    if (isFolder(entry) && !childId) el.classList.add(entry.kind);
    if (selected) el.classList.add("selected");
    // Some strokes of a drawing picked on the board: show the row as partly selected.
    else if (ids.some((id) => ed.selection.has(id))) el.classList.add("partial");
    el.style.top = `${index * ROW_H}px`;
    el.setAttribute("role", "option");
    el.setAttribute("aria-selected", String(selected));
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
    el.append(name);

    // Eye and lock, like in Canva and drawing apps. A group or drawing row hides or locks all of it.
    const members = ids.map((id) => this.byId.get(id)).filter((i): i is Item => !!i);
    const hidden = members.length > 0 && members.every((i) => i.hidden);
    const locked = members.length > 0 && members.every((i) => i.locked);
    if (hidden) el.classList.add("is-hidden");
    if (locked) el.classList.add("is-locked");
    if (!ed.readOnly) {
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

    if (!childId && !ed.readOnly) {
      const handle = document.createElement("span");
      handle.className = "layer-handle";
      handle.title = "Drag to move up or down";
      handle.innerHTML = ICONS.dragHandle;
      el.append(handle);
    }

    el.addEventListener("pointerenter", () => {
      if (!this.press) ed.setLive({ highlight: ids });
    });
    el.addEventListener("pointerdown", (e) => this.onRowDown(e, row));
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

  /** Redraw previews that show this picture (called once it has loaded). */
  refreshThumbnails(src: string): void {
    let changed = false;
    for (const [k, t] of this.thumbs) {
      if (t.refs.some((r) => r.type === "image" && r.src === src)) {
        this.thumbs.delete(k);
        changed = true;
      }
    }
    if (changed && this.open) this.queueRender();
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
    if (changed && this.open) this.queueRender();
  }

  private thumb(key: string, ids: string[]): HTMLCanvasElement {
    const refs = ids.map((id) => this.byId.get(id)!).filter(Boolean);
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
    this.multiButton.disabled = ed.items.length === 0;
    if (this.multiButton.disabled) this.multiple = false;
    this.multiButton.textContent = this.multiple ? "Done" : "Select multiple";
    this.multiButton.classList.toggle("primary", this.multiple);
    this.caption.textContent = this.multiple ? "Tap to add or remove" : "Top of the board first";
    const label = this.multiple || n ? `${n} selected` : "";
    if (this.count.textContent !== label) this.count.textContent = label;
    this.foot.replaceChildren();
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
    if (n > 1 && !ed.selectionIsOneGroup) actions.append(this.footButton("group", "Group", () => ed.groupSelection()));
    if (ed.selectionIsGrouped) actions.append(this.footButton("ungroup", "Ungroup", () => ed.ungroupSelection()));
    actions.append(
      this.footButton("duplicate", "Duplicate", () => ed.duplicateSelection()),
      this.footButton("trash", "Delete", () => ed.deleteSelection(), "danger"),
    );
    this.foot.append(actions);
  }

  private footButton(icon: "group" | "ungroup" | "duplicate" | "trash", label: string, run: () => void, extra = ""): HTMLButtonElement {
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

  private onRowDown(e: PointerEvent, row: Row): void {
    if (this.press || (e.button !== 0 && e.pointerType === "mouse")) return;
    e.preventDefault();
    // A finger can scroll from anywhere on a row except its reorder grip.
    const grip = e.target instanceof Element && e.target.closest(".layer-handle");
    this.press = {
      pointerId: e.pointerId, row, startX: e.clientX, startY: e.clientY,
      additive: this.multiple || e.ctrlKey || e.metaKey || e.shiftKey,
      canDrag: !row.childId && !this.editor.readOnly && (e.pointerType !== "touch" || !!grip),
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
      p.dragging = true;
      this.panel.classList.add("dragging");
      this.editor.setLive({});
      const src = this.rowsBox.querySelector<HTMLElement>(`[data-key="${CSS.escape(p.row.entry.key)}"]`);
      if (src) {
        const ghost = src.cloneNode(true) as HTMLElement;
        const r = src.getBoundingClientRect();
        ghost.classList.add("layer-ghost");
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
    if (p.dragging) {
      const to = this.targetIndex(p.row.entry, this.slotAt(e.clientY));
      this.endPress();
      if (to !== null) this.editor.moveLayer(p.row.entry.key, to);
    } else {
      this.endPress();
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

  /** Where the dragged layer lands in the full top-first list, or null for "no move". */
  private targetIndex(moving: LayerEntry, slot: number): number | null {
    const from = this.entries.findIndex((e) => e.key === moving.key);
    if (from < 0) return null;
    const indexOf = (e: LayerEntry) => this.entries.findIndex((x) => x.key === e.key);
    // the first whole layer at or after the slot, skipping rows inside open groups
    let below: LayerEntry | null = null;
    for (let i = slot; i < this.rows.length; i++) {
      const r = this.rows[i];
      if (r.childId || r.entry.key === moving.key) continue;
      below = r.entry;
      break;
    }
    if (below) {
      const b = indexOf(below);
      return b > from ? b - 1 : b;
    }
    let lastEntry: LayerEntry | null = null;
    for (let i = this.rows.length - 1; i >= 0; i--) {
      const r = this.rows[i];
      if (!r.childId && r.entry.key !== moving.key) {
        lastEntry = r.entry;
        break;
      }
    }
    if (!lastEntry) return null;
    const l = indexOf(lastEntry);
    return l > from ? l : l + 1;
  }

  private selectRow(row: Row, additive: boolean): void {
    const ed = this.editor;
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
