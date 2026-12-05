import { easeInOut, fitView, glideView, visibleWorldRect, zoomAt } from "./camera";
import { moveLayer } from "../model/layers";
import { itemsBBox, isEmptyBBox } from "../model/geometry";
import { History } from "../model/history";
import {
  bringToFront,
  deleteItems,
  duplicateItems,
  expandToGroups,
  groupItems,
  isOneGroup,
  sendToBack,
  ungroupItems,
} from "../model/operations";
import type { EraserMode } from "../model/erase";
import type { Item, NoteColor, ShapeItem, ShapeKind, StrokeItem, Vec, View } from "../model/types";

export type Tool = "pen" | "eraser" | "lasso" | "hand" | "shape" | "note" | "text";

export const PEN_COLORS = [
  { id: "ink", value: "#26262e", name: "Ink" },
  { id: "berry", value: "#d9435a", name: "Berry" },
  { id: "tangerine", value: "#ee8427", name: "Tangerine" },
  { id: "honey", value: "#d9a514", name: "Honey" },
  { id: "leaf", value: "#3b9a5e", name: "Leaf" },
  { id: "ocean", value: "#2e7bd6", name: "Ocean" },
  { id: "grape", value: "#7b5bd5", name: "Grape" },
  { id: "pebble", value: "#8a8f99", name: "Pebble" },
] as const;

/** Stroke widths in screen pixels; converted to world units at the zoom level you draw at. */
export const PEN_WIDTHS = [2, 4, 8] as const;
export const ERASER_SIZES = [8, 16, 32] as const;

export const NOTE_COLORS: { id: NoteColor; value: string; name: string }[] = [
  { id: "lemon", value: "#fff1a6", name: "Lemon" },
  { id: "peach", value: "#ffd8c4", name: "Peach" },
  { id: "mint", value: "#cdeedb", name: "Mint" },
  { id: "sky", value: "#cfe5fb", name: "Sky" },
  { id: "lilac", value: "#e4dafb", name: "Lilac" },
];

export interface FoundMarks {
  groups: readonly (readonly string[])[];
  current: number;
}

export type ChangeKind = "items" | "view" | "selection" | "tool" | "overlay" | "history" | "editing";

/** Things drawn on the overlay layer while an interaction is in progress. */
export interface LiveState {
  stroke?: StrokeItem;
  shape?: ShapeItem;
  lasso?: number[];
  eraser?: { at: Vec; radius: number };
  hover?: Vec;
  /** Items to outline while the pointer is over their row in the Layers panel. */
  highlight?: readonly string[];

}

export class Editor {
  items: readonly Item[] = [];
  view: View = { x: 0, y: 0, zoom: 1 };
  selection: ReadonlySet<string> = new Set();
  readonly history = new History(200);

  tool: Tool = "pen";
  color: string = PEN_COLORS[0].value;
  widthIndex = 1;
  shapeKind: ShapeKind = "rect";
  shapeFill = false;
  eraserMode: EraserMode = "precise";
  noteColor: NoteColor = "lemon";

  live: LiveState = {};
  /**
   * Find (Ctrl+F): every match (a note, a text box, or the strokes of a handwritten
   * line) gets a soft marker; `current` is the index of the one she is looking at.
   */
  found: FoundMarks | null = null;
  editingNoteId: string | null = null;
  readOnly = false;

  viewportW = 800;
  viewportH = 600;

  private listeners = new Set<(kinds: Set<ChangeKind>) => void>();
  private pending = new Set<ChangeKind>();
  private flushScheduled = false;
  private transientBase: readonly Item[] | null = null;
  private transientSelection: readonly string[] = [];

  onChange(fn: (kinds: Set<ChangeKind>) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Coalesce notifications into one per microtask. */
  emit(...kinds: ChangeKind[]): void {
    for (const k of kinds) this.pending.add(k);
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      const ks = this.pending;
      this.pending = new Set();
      for (const l of this.listeners) l(ks);
    });
  }

  // ----- document state -------------------------------------------------

  load(items: readonly Item[], view: View): void {
    this.items = items;
    this.view = view;
    this.selection = new Set();
    this.history.clear();
    this.editingNoteId = null;
    this.emit("items", "view", "selection", "history");
  }

  /** Replace the item list as one undoable step. */
  commit(next: readonly Item[], label: string, selectionAfter?: Iterable<string>): void {
    if (this.readOnly) return;
    const selBefore = [...this.selection];
    const selAfter = selectionAfter ? [...selectionAfter] : this.pruneSelection(next, this.selection);
    if (next === this.items && sameIds(selBefore, selAfter)) return;
    this.history.push({ label, before: this.items, after: next, selectionBefore: selBefore, selectionAfter: selAfter });
    this.items = next;
    this.selection = new Set(selAfter);
    this.emit("items", "selection", "history");
  }

  /** Begin a continuous edit (erasing, dragging) that becomes a single undo step. */
  beginTransient(): void {
    this.transientBase = this.items;
    this.transientSelection = [...this.selection];
  }

  updateTransient(next: readonly Item[]): void {
    if (this.transientBase === null || this.readOnly) return;
    if (next === this.items) return;
    this.items = next;
    this.emit("items");
  }

  endTransient(label: string, selectionAfter?: Iterable<string>): void {
    const base = this.transientBase;
    this.transientBase = null;
    if (base === null) return;
    const selAfter = selectionAfter ? [...selectionAfter] : this.pruneSelection(this.items, this.selection);
    if (base !== this.items) {
      this.history.push({
        label,
        before: base,
        after: this.items,
        selectionBefore: this.transientSelection,
        selectionAfter: selAfter,
      });
    }
    this.selection = new Set(selAfter);
    this.emit("items", "selection", "history");
  }

  cancelTransient(): void {
    if (this.transientBase === null) return;
    this.items = this.transientBase;
    this.transientBase = null;
    this.emit("items");
  }

  get inTransient(): boolean {
    return this.transientBase !== null;
  }

  undo(): void {
    if (this.inTransient || this.readOnly) return;
    const e = this.history.undo();
    if (!e) return;
    this.items = e.before;
    this.selection = new Set(e.selectionBefore.filter((id) => e.before.some((i) => i.id === id)));
    this.emit("items", "selection", "history");
  }

  redo(): void {
    if (this.inTransient || this.readOnly) return;
    const e = this.history.redo();
    if (!e) return;
    this.items = e.after;
    this.selection = new Set(e.selectionAfter.filter((id) => e.after.some((i) => i.id === id)));
    this.emit("items", "selection", "history");
  }

  /**
   * Take back the last step and forget it (it is not offered to Redo), but only if it
   * is the step named `label` that added `id`. Used when a new text box is closed empty,
   * so "add" and "remove" do not leave two pointless undo steps.
   */
  dropLastStep(label: string, id: string): boolean {
    if (this.inTransient || this.readOnly) return false;
    const e = this.history.peek();
    if (!e || e.label !== label || e.before.some((i) => i.id === id) || !e.after.some((i) => i.id === id)) return false;
    if (e.after !== this.items) return false;
    this.history.dropLast();
    this.items = e.before;
    this.selection = new Set(e.selectionBefore.filter((sid) => e.before.some((i) => i.id === sid)));
    this.emit("items", "selection", "history");
    return true;
  }

  private pruneSelection(items: readonly Item[], sel: ReadonlySet<string>): string[] {
    if (sel.size === 0) return [];
    const ids = new Set(items.map((i) => i.id));
    return [...sel].filter((id) => ids.has(id));
  }

  // ----- selection --------------------------------------------------------

  select(ids: Iterable<string>, additive = false): void {
    const expanded = expandToGroups(this.items, ids);
    if (additive) for (const id of this.selection) expanded.add(id);
    this.selection = expanded;
    this.emit("selection");
  }

  /** Select exactly these items, without pulling in the rest of their groups. */
  selectExact(ids: Iterable<string>): void {
    this.selection = new Set(ids);
    this.emit("selection");
  }

  clearSelection(): void {
    if (this.selection.size === 0) return;
    this.selection = new Set();
    this.emit("selection");
  }

  selectAll(): void {
    this.selection = new Set(this.items.map((i) => i.id));
    this.emit("selection");
  }

  selectedItems(): Item[] {
    return this.items.filter((i) => this.selection.has(i.id));
  }

  deleteSelection(): void {
    this.commit(deleteItems(this.items, this.selection), "Delete", []);
  }

  groupSelection(): void {
    this.commit(groupItems(this.items, this.selection), "Group");
  }

  ungroupSelection(): void {
    this.commit(ungroupItems(this.items, this.selection), "Ungroup");
  }

  /** Move a layer (item or group) to a new place in the top-first layer list. */
  moveLayer(key: string, toIndex: number): void {
    this.commit(moveLayer(this.items, key, toIndex), "Reorder layers");
  }

  /** Pan (keeping the zoom) so the given items are in view, if they are not already. */
  revealItems(ids: Iterable<string>): void {
    const set = new Set(ids);
    const b = itemsBBox(this.items.filter((i) => set.has(i.id)));
    if (isEmptyBBox(b)) return;
    const vis = visibleWorldRect(this.view, this.viewportW, this.viewportH);
    const margin = 80 / this.view.zoom;
    const inView = b.minX >= vis.minX + margin && b.maxX <= vis.maxX - margin && b.minY >= vis.minY + margin && b.maxY <= vis.maxY - margin;
    if (inView) return;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const z = this.view.zoom;
    this.setView({ zoom: z, x: cx - this.viewportW / 2 / z, y: cy - this.viewportH / 2 / z });
  }

  bringSelectionToFront(): void {
    this.commit(bringToFront(this.items, this.selection), "Bring to front");
  }

  sendSelectionToBack(): void {
    this.commit(sendToBack(this.items, this.selection), "Send to back");
  }

  duplicateSelection(): void {
    const off = 24 / this.view.zoom;
    const r = duplicateItems(this.items, this.selection, off);
    this.commit(r.items, "Duplicate", r.newIds);
  }

  /** Recolor selected strokes, shapes and text layers (notes have their own paper colors). */
  recolorSelection(color: string): void {
    const next = this.items.map((it) => {
      if (!this.selection.has(it.id)) return it;
      if (it.type === "stroke" || it.type === "shape" || it.type === "text") return it.color === color ? it : { ...it, color };
      return it;
    });
    if (next.some((it, i) => it !== this.items[i])) this.commit(next, "Recolor");
  }

  setNoteColor(color: NoteColor): void {
    this.noteColor = color;
    const next = this.items.map((it) =>
      this.selection.has(it.id) && it.type === "note" && it.color !== color ? { ...it, color } : it,
    );
    if (next.some((it, i) => it !== this.items[i])) this.commit(next, "Note color");
    this.emit("tool");
  }

  /** True when any selected item belongs to a group (so Ungroup applies). */
  get selectionIsGrouped(): boolean {
    const sel = this.selectedItems();
    return sel.length > 0 && sel.some((i) => i.groupId);
  }

  /** True when the selection is exactly one whole group (so Group would change nothing). */
  get selectionIsOneGroup(): boolean {
    return isOneGroup(this.selectedItems());
  }

  // ----- tools ------------------------------------------------------------

  setTool(tool: Tool): void {
    if (this.tool === tool) return;
    this.tool = tool;
    this.live = {};
    if (tool !== "lasso" && this.selection.size > 0) this.clearSelection();
    this.emit("tool", "overlay");
  }

  setColor(color: string): void {
    this.color = color;
    if (this.tool === "lasso" && this.selection.size > 0) this.recolorSelection(color);
    else if (this.tool !== "pen" && this.tool !== "shape" && this.tool !== "text") this.setTool("pen");
    this.emit("tool");
  }

  setWidthIndex(i: number): void {
    this.widthIndex = Math.max(0, Math.min(PEN_WIDTHS.length - 1, i));
    this.emit("tool");
  }

  /** Pen width in world units for the current zoom. */
  penWorldWidth(): number {
    return PEN_WIDTHS[this.widthIndex] / this.view.zoom;
  }

  eraserWorldRadius(): number {
    return ERASER_SIZES[this.widthIndex] / 2 / this.view.zoom;
  }

  // ----- view -------------------------------------------------------------

  setView(v: View): void {
    this.stopGlide();
    this.view = v;
    this.emit("view");
  }

  private glideFrame = 0;

  /** Is the camera gliding (Find)? */
  get gliding(): boolean {
    return this.glideFrame !== 0;
  }

  /**
   * Glide the camera to `target` over `ms` milliseconds, eased, then call `done`.
   * Any other view change (she scrolls, zooms or drags) stops the glide where it is.
   */
  glideTo(target: View, ms = 520, done?: () => void): void {
    this.stopGlide();
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (ms <= 0 || reduce || typeof requestAnimationFrame !== "function") {
      this.setView(target);
      done?.();
      return;
    }
    const from = this.view;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      this.view = glideView(from, target, easeInOut(t), this.viewportW, this.viewportH);
      this.emit("view");
      if (t < 1) this.glideFrame = requestAnimationFrame(step);
      else {
        this.glideFrame = 0;
        done?.();
      }
    };
    this.glideFrame = requestAnimationFrame(step);
  }

  stopGlide(): void {
    if (this.glideFrame) cancelAnimationFrame(this.glideFrame);
    this.glideFrame = 0;
  }

  zoomBy(factor: number, sx = this.viewportW / 2, sy = this.viewportH / 2): void {
    this.setView(zoomAt(this.view, sx, sy, factor));
  }

  fitToContent(): void {
    const b = itemsBBox(this.items);
    if (isEmptyBBox(b)) {
      this.resetView();
      return;
    }
    this.setView(fitView(b, this.viewportW, this.viewportH));
  }

  /** 100% zoom, keeping the current center. */
  resetZoom(): void {
    this.zoomBy(1 / this.view.zoom);
  }

  resetView(): void {
    this.setView({ x: -this.viewportW / 2, y: -this.viewportH / 2, zoom: 1 });
  }

  setFound(found: FoundMarks | null): void {
    this.found = found;
    this.emit("overlay");
  }

  setLive(live: LiveState): void {
    this.live = live;
    this.emit("overlay");
  }

  setEditingNote(id: string | null): void {
    this.editingNoteId = id;
    this.emit("editing", "items");
  }
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}
