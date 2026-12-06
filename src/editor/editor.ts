import { easeInOut, fitView, glideView, visibleWorldRect, zoomAt } from "./camera";
import { moveLayer } from "../model/layers";
import { isPickable, itemsBBox, isEmptyBBox, rotateItem, visibleItems } from "../model/geometry";
import { DEFAULT_FAVORITES, type PenPreset } from "../model/pens";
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
import type { Guide } from "../model/snap";
import { DEFAULT_LOOK, type BoardLook, type Item, type NoteColor, type ShapeItem, type ShapeKind, type Spot, type StrokeItem, type Vec, type View } from "../model/types";

export type Tool = "pen" | "highlighter" | "eraser" | "lasso" | "hand" | "shape" | "note" | "text";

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
/** Highlighter widths in screen pixels: wide enough to cover a line of handwriting. */
export const HIGHLIGHTER_WIDTHS = [12, 20, 32] as const;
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

/** "board" is the board's own settings that are saved with it: the background and Spots. */
export type ChangeKind = "items" | "view" | "selection" | "tool" | "overlay" | "history" | "editing" | "board";

/** Things drawn on the overlay layer while an interaction is in progress. */
export interface LiveState {
  stroke?: StrokeItem;
  shape?: ShapeItem;
  lasso?: number[];
  eraser?: { at: Vec; radius: number };
  hover?: Vec;
  /** Items to outline while the pointer is over their row in the Layers panel. */
  highlight?: readonly string[];
  /** Alignment guides while she drags things (board units). */
  guides?: readonly Guide[];
  /** The angle shown while she turns the selection, next to the pointer (screen pixels). */
  angle?: { sx: number; sy: number; deg: number };
}

export class Editor {
  items: readonly Item[] = [];
  view: View = { x: 0, y: 0, zoom: 1 };
  selection: ReadonlySet<string> = new Set();
  readonly history = new History(200);

  tool: Tool = "pen";
  color: string = PEN_COLORS[0].value;
  widthIndex = 1;
  /** The highlighter keeps its own color and size, so switching tools doesn't mix them up. */
  hlColor: string = PEN_COLORS[3].value;
  hlWidthIndex = 1;
  /** Three saved pens (1, 2, 3). */
  favorites: PenPreset[] = DEFAULT_FAVORITES.map((p) => ({ ...p }));
  /** Hold the pen still at the end of a stroke to turn it into a clean shape. */
  straighten = true;
  /** The board's paper (saved with the board). */
  look: BoardLook = { ...DEFAULT_LOOK };
  /** Saved places on the board, in her order (saved with the board). */
  spots: readonly Spot[] = [];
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
  /** Presenting: pointers only move and zoom the board, so a tap never leaves a mark. */
  presenting = false;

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

  load(items: readonly Item[], view: View, look: BoardLook = DEFAULT_LOOK, spots: readonly Spot[] = []): void {
    this.items = items;
    this.view = view;
    this.look = { ...look };
    this.spots = spots;
    this.selection = new Set();
    this.history.clear();
    this.editingNoteId = null;
    this.emit("items", "view", "selection", "history", "board");
  }

  /** Change the board's paper pattern or color (saved with the board). */
  setLook(patch: Partial<BoardLook>): void {
    if (this.readOnly) return;
    const next = { ...this.look, ...patch };
    if (next.pattern === this.look.pattern && next.paper === this.look.paper) return;
    this.look = next;
    this.emit("board");
  }

  /** Replace the list of Spots (saved with the board). */
  setSpots(spots: readonly Spot[]): void {
    if (this.readOnly) return;
    this.spots = spots;
    this.emit("board");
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
    const expanded = this.pickable(expandToGroups(this.items, ids));
    if (additive) for (const id of this.selection) expanded.add(id);
    this.selection = expanded;
    this.emit("selection");
  }

  /** Select exactly these items, without pulling in the rest of their groups. Hidden and locked ones are left out. */
  selectExact(ids: Iterable<string>): void {
    this.selection = this.pickable(ids);
    this.emit("selection");
  }

  private pickable(ids: Iterable<string>): Set<string> {
    const want = new Set(ids);
    if (want.size === 0) return want;
    return new Set(this.items.filter((i) => want.has(i.id) && isPickable(i)).map((i) => i.id));
  }

  clearSelection(): void {
    if (this.selection.size === 0) return;
    this.selection = new Set();
    this.emit("selection");
  }

  selectAll(): void {
    this.selection = new Set(this.items.filter(isPickable).map((i) => i.id));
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

  /** Turn the selection by `angle` radians around its middle. */
  rotateSelection(angle: number): void {
    const sel = this.selectedItems();
    const b = itemsBBox(sel);
    if (isEmptyBBox(b) || angle === 0) return;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    this.commit(
      this.items.map((it) => (this.selection.has(it.id) ? rotateItem(it, cx, cy, angle) : it)),
      "Turn",
    );
  }

  /**
   * Hide or show layers (the eye in Layers). Hidden things are not drawn, picked,
   * erased or exported, and they leave the selection.
   */
  setHidden(ids: Iterable<string>, hidden: boolean): void {
    this.setFlag(ids, "hidden", hidden, hidden ? "Hide" : "Show");
  }

  /** Lock or unlock layers (the lock in Layers). Locked things stay put: no picking, moving or erasing on the board. */
  setLocked(ids: Iterable<string>, locked: boolean): void {
    this.setFlag(ids, "locked", locked, locked ? "Lock" : "Unlock");
  }

  private setFlag(ids: Iterable<string>, flag: "hidden" | "locked", on: boolean, label: string): void {
    const want = new Set(ids);
    const next = this.items.map((it) => {
      if (!want.has(it.id) || !!it[flag] === on) return it;
      if (on) return { ...it, [flag]: true as const };
      const { [flag]: _gone, ...rest } = it;
      return rest as Item;
    });
    if (!next.some((it, i) => it !== this.items[i])) return;
    const sel = on ? [...this.selection].filter((id) => !want.has(id)) : [...this.selection];
    this.commit(next, label, sel);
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
    if (this.tool === "highlighter") {
      this.hlColor = color;
      this.emit("tool");
      return;
    }
    this.color = color;
    if (this.tool === "lasso" && this.selection.size > 0) this.recolorSelection(color);
    else if (this.tool !== "pen" && this.tool !== "shape" && this.tool !== "text") this.setTool("pen");
    this.emit("tool");
  }

  setWidthIndex(i: number): void {
    const v = Math.max(0, Math.min(PEN_WIDTHS.length - 1, i));
    if (this.tool === "highlighter") this.hlWidthIndex = v;
    else this.widthIndex = v;
    this.emit("tool");
  }

  /** The color the palette shows as picked: the highlighter's own while it is the tool. */
  get activeColor(): string {
    return this.tool === "highlighter" ? this.hlColor : this.color;
  }

  get activeWidthIndex(): number {
    return this.tool === "highlighter" ? this.hlWidthIndex : this.widthIndex;
  }

  /** Pen width in world units for the current zoom. */
  penWorldWidth(): number {
    return PEN_WIDTHS[this.widthIndex] / this.view.zoom;
  }

  highlighterWorldWidth(): number {
    return HIGHLIGHTER_WIDTHS[this.hlWidthIndex] / this.view.zoom;
  }

  /** Switch to favorite pen `i` (0-2): its tool, color and size. */
  useFavorite(i: number): void {
    const p = this.favorites[i];
    if (!p) return;
    if (p.tool === "highlighter") {
      this.hlColor = p.color;
      this.hlWidthIndex = p.widthIndex;
    } else {
      this.color = p.color;
      this.widthIndex = p.widthIndex;
    }
    if (this.tool !== p.tool) this.setTool(p.tool);
    this.emit("tool");
  }

  /** Keep the pen or highlighter in hand now as favorite `i`. */
  saveFavorite(i: number): void {
    if (i < 0 || i >= this.favorites.length) return;
    const tool = this.tool === "highlighter" ? "highlighter" : "pen";
    const next = this.favorites.slice();
    next[i] =
      tool === "highlighter"
        ? { tool, color: this.hlColor, widthIndex: this.hlWidthIndex }
        : { tool, color: this.color, widthIndex: this.widthIndex };
    this.favorites = next;
    this.emit("tool");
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
    const b = itemsBBox(visibleItems(this.items));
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
