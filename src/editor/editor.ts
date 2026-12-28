import { canLabel } from "../model/shape-label";
import { combineShapes, type CombineHow } from "../model/combine";
import { nextInPattern } from "../model/continue-pattern";
import { canRound, canShade } from "../model/outline-shape";
import { canSketch, withSketch } from "../model/sketch";
import type { CellAt } from "../model/table";
import { brushKey, brushWidth, cleanBrushSizes, type MyBrush, type StrokeBrush } from "../model/brushes";
import { frameProtection, focusedEdit } from "../model/frame-focus";
import { captureNew, frameMembers, isBoardFrame } from "../model/board-frames";
import type { Ruler } from "../model/aids";
import { withContents } from "../model/masks";
import { flipWithInk, withCellInk } from "../model/pen-cells";
import { branchIds } from "../model/mindmap";
import { easeInOut, fitView, glideView, visibleWorldRect, zoomAt } from "./camera";
import { moveLayer } from "../model/layers";
import { canFlip, isPickable, itemsBBox, isEmptyBBox, rotateItem, visibleItems, type FlipAxis } from "../model/geometry";
import { matchesFilter, penControls, type LassoFilter } from "../model/pen-controls";
import { DEFAULT_FAVORITES, type PenPreset } from "../model/pens";
import { sanitizeSteady } from "../model/steady";
import { History, type HistoryEntry, type HistoryState } from "../model/history";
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
import { styleTextItem } from "../model/text";
import { DEFAULT_HIGHLIGHTER_COLOR, DEFAULT_NOTE_COLOR, WHITEY_COLORS, noteTint } from "../model/palettes";
import { followTargets, isLine, pinned } from "../model/connectors";
import { inkPoint, isDark, PAPER_VALUES, penColor, under } from "../model/night";
import { DEFAULT_LOOK, type BBox, type BoardLook, type ImageItem, type Item, type ShapeItem, type ShapeKind, type Spot, type StrokeItem, type TableItem, type Vec, type View, type WhiteyDocument } from "../model/types";

export type Tool = "pen" | "highlighter" | "eraser" | "lasso" | "hand" | "shape" | "note" | "text" | "picture" | "fill" | "smudge";

/** Whitey's own eight colors (the built-in "Whitey" palette). */
export const PEN_COLORS = WHITEY_COLORS;

/** Stroke widths in screen pixels; converted to world units at the zoom level you draw at. */
export const PEN_WIDTHS = [2, 4, 8] as const;
/** Highlighter widths in screen pixels: wide enough to cover a line of handwriting. */
export const HIGHLIGHTER_WIDTHS = [12, 20, 32] as const;
export const ERASER_SIZES = [8, 16, 32] as const;
export const SMUDGE_SIZES = [14, 30, 60] as const;

/** Opacity choices she can tap; the slider allows any step of 5% from 10% up. */
export const OPACITY_STEPS = [0.25, 0.5, 0.75, 1] as const;

/** Ink that can be dashed or see-through: pen strokes (not the highlighter) and shapes. */
export function isInk(it: Item): it is StrokeItem | ShapeItem {
  return (it.type === "stroke" && !it.highlight) || it.type === "shape";
}

/** Things the See-through slider changes: pen ink, shapes and pictures. */
export function isSeeThrough(it: Item): it is StrokeItem | ShapeItem | ImageItem {
  return isInk(it) || it.type === "image";
}

/** Set or clear an item's dashes or opacity, leaving the field out when it is off. Pictures take only opacity. */
function withInkStyle<T extends StrokeItem | ShapeItem | ImageItem>(it: T, patch: { dash?: boolean; opacity?: number }): T {
  let out: T = it;
  if (it.type !== "image" && !(it.type === "stroke" && it.brush) && patch.dash !== undefined && !!it.dash !== patch.dash) {
    if (patch.dash) out = { ...out, dash: true as const };
    else {
      const { dash: _d, ...rest } = out as StrokeItem | ShapeItem;
      out = rest as T;
    }
  }
  if (patch.opacity !== undefined) {
    const o = patch.opacity >= 0.995 ? undefined : Math.round(Math.max(0.1, patch.opacity) * 100) / 100;
    if (o !== out.opacity) {
      if (o === undefined) {
        const { opacity: _o, ...rest } = out;
        out = rest as T;
      } else out = { ...out, opacity: o };
    }
  }
  return out;
}

export interface FoundMarks {
  groups: readonly (readonly string[])[];
  /** Where a match is, when that is only part of its item: a table's cell. */
  boxes?: readonly (BBox | undefined)[];
  current: number;
}

/** "board" is the board's own settings that are saved with it: the background and Spots. */
/** "load": a whole board was put on screen (start, another tab); nothing she changed. */
export type ChangeKind = "items" | "view" | "selection" | "tool" | "overlay" | "history" | "editing" | "board" | "load" | "access";

/** Things drawn on the overlay layer while an interaction is in progress. */
export interface LiveState {
  stroke?: StrokeItem;
  twin?: StrokeItem;
  shape?: ShapeItem;
  lasso?: number[];
  /** The ring around the eraser or the smudge tool. */
  eraser?: { at: Vec; radius: number };
  /** Drawn over the board while she smudges, as long as the view stays the same. */
  picture?: { image: HTMLCanvasElement; view: View };
  tip?: { x: number; y: number; width: number; color: string };
  /** Items to outline while the pointer is over their row in the Layers panel. */
  highlight?: readonly string[];
  /** Alignment guides while she drags things (board units). */
  guides?: readonly Guide[];
  /** The angle shown while she turns the selection, next to the pointer (screen pixels). */
  angle?: { sx: number; sy: number; deg: number };
  /** Steady lines: the pull line from the ink's end to the pointer while she draws (board units). */
  pull?: { from: Vec; to: Vec };
}

export class Editor {
  items: readonly Item[] = [];
  view: View = { x: 0, y: 0, zoom: 1 };
  selection: ReadonlySet<string> = new Set();
  readonly history = new History(200);

  tool: Tool = "pen";
  /** Temporary preference for capturing new marks when two frames overlap. */
  annotationFrame?: string;
  private focus?: {
    id: string;
    view: View;
    tool: Tool;
    previous: Tool;
    shape: Editor["shapeKind"];
    protectedIds: Set<string>;
    steps: WeakSet<HistoryEntry>;
    cache?: { source: readonly Item[]; members: readonly Item[] };
  };
  onFocusBlocked?: () => void;

  get focusFrameId() { return this.focus?.id; }
  get focusProtection(): ReadonlySet<string> | undefined { return this.focus?.protectedIds; }
  get documentView(): View { return this.focus?.view ?? this.view; }

  /** The document always contains every layer. Only picking and input use this list. */
  get interactionItems(): readonly Item[] {
    const f = this.focus;
    if (!f) return this.items;
    if (f.cache?.source !== this.items) {
      f.cache = { source: this.items, members: this.items.filter(it => !f.protectedIds.has(it.id)) };
    }
    return f.cache.members;
  }

  enterFrameFocus(id: string): boolean {
    const frame = this.items.find(it => it.id === id);
    if (this.focus || this.readOnly || this.presenting || this.inTransient ||
        !isBoardFrame(frame) || !isPickable(frame)) return false;
    this.stopGlide();
    this.focus = { id, view: this.view, tool: this.tool, previous: this.previousTool,
      shape: this.shapeKind, protectedIds: frameProtection(this.items, id), steps: new WeakSet() };
    // A frame cannot nest inside itself. Offer an ordinary rectangle until Done.
    if (this.shapeKind === "boardFrame") this.shapeKind = "rect";
    this.selection = new Set();
    this.live = {};
    this.emit("selection", "view", "overlay");
    return true;
  }

  leaveFrameFocus(): boolean {
    const f = this.focus;
    if (!f) return false;
    this.cancelTransient();
    this.focus = undefined;
    this.shapeKind = f.shape;
    this.selection = new Set();
    this.live = {};
    this.setTool(f.tool);
    this.previousTool = f.previous;
    this.setView(f.view);
    this.emit("selection", "overlay");
    return true;
  }

  private record(entry: HistoryEntry) {
    this.focus?.steps.add(entry);
    this.history.push(entry);
  }

  /** The step Undo would take back next. */
  get lastStep(): HistoryEntry | undefined {
    return this.history.peek();
  }

  get canUndo() {
    const step = this.history.peek();
    return !!step && (!this.focus || this.focus.steps.has(step));
  }

  get canRedo() {
    const step = this.history.peekRedo();
    return !!step && (!this.focus || this.focus.steps.has(step));
  }

  private scopeEdit(next: readonly Item[]) {
    const f = this.focus;
    if (!f) return next;
    const result = focusedEdit(this.items, next, f.id, f.protectedIds);
    if (!result) this.onFocusBlocked?.();
    return result;
  }

  previousTool: Tool = "eraser";
  penControls = penControls();
  lassoFilter: LassoFilter = "all";
  /** The colors as she picked them, which is how they are saved. `color` and `hlColor` are what they draw with here. */
  picked: string = PEN_COLORS[0].value;
  pickedHl: string = DEFAULT_HIGHLIGHTER_COLOR;
  /** The paper `picked` was taken for as it is, with the eyedropper: there it may be dark on dark. */
  private exactOn?: string;
  widthIndex = 1;
  /** The Pen tool's brush (left out: the plain pen). */
  brush?: StrokeBrush;
  /** Her size choice per brush, times its usual size (see brushKey). */
  brushSizes: Record<string, number> = {};
  /** Brushes she added from files. */
  brushes: readonly MyBrush[] = [];
  /** The highlighter keeps its own color and size, so switching tools doesn't mix them up. */
  hlWidthIndex = 1;
  /** Three saved pens (1, 2, 3). */
  favorites: PenPreset[] = DEFAULT_FAVORITES.map((p) => ({ ...p }));
  /** Hold the pen still at the end of a stroke to turn it into a clean shape. */
  straighten = true;
  connectOnHold = false;
  alignmentGuides = true;
  /** Steady lines (0 to 10) for the pen and for the highlighter, each its own. */
  steady = 0;
  hlSteady = 0;
  /** The board's paper (saved with the board). */
  look: BoardLook = { ...DEFAULT_LOOK };
  /** Saved places on the board, in her order (saved with the board). */
  spots: readonly Spot[] = [];
  shapeKind: ShapeKind | "connector" | "boardFrame" = "rect";
  shapeFill = false;
  /** New shapes and connectors look hand-drawn. */
  sketchy = false;
  /** The select tool drags a rectangle instead of drawing a freeform lasso. */
  lassoRect = false;
  eraserMode: EraserMode = "precise";
  /** The paper color for new sticky notes (Preferences > Colors, or a color tapped while the Note tool is out). */
  noteColor: string = DEFAULT_NOTE_COLOR;
  /** New pen strokes and shapes are dashed (D). */
  dash = false;
  /** How solid new pen strokes and shapes are (1 = fully). */
  opacity = 1;

  live: LiveState = {};
  ruler?: Ruler;
  fade?: { id: string; initial: Set<string> };

  fadeReference(id?: string): void {
    this.fade = id ? { id, initial: new Set(this.items.filter(i => i.type === "stroke").map(i => i.id)) } : undefined;
    this.emit("editing");
  }
  /**
   * Find (Ctrl+F): every match (a note, a text box, or the strokes of a handwritten
   * line) gets a soft marker; `current` is the index of the one she is looking at.
   */
  found: FoundMarks | null = null;
  editingNoteId: string | null = null;
  /** The table cell she tapped or types in. Only counts while that table is the one thing selected. */
  tableCell: (CellAt & { id: string }) | null = null;
  /** Rows as tall as their words again after an edit. The renderer knows how tall words are. */
  refitTable: (next: TableItem, before: TableItem) => TableItem = (next) => next;
  private lockedForEditing = false;
  get readOnly(): boolean {
    return this.lockedForEditing;
  }
  set readOnly(locked: boolean) {
    if (locked === this.lockedForEditing) return;
    if (locked) this.leaveFrameFocus();
    this.lockedForEditing = locked;
    // A safety copy can finish after the loaded items have already painted.
    this.emit("access");
  }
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

  /** Record completed steps before the UI combines changes in the same turn. */
  onHistoryStep?: (loading: boolean) => void;

  /** Coalesce notifications into one per microtask. */
  emit(...kinds: ChangeKind[]): void {
    if (kinds.includes("history")) this.onHistoryStep?.(kinds.includes("load"));
    for (const k of kinds) this.pending.add(k);
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    const batch = this.pending;
    queueMicrotask(() => {
      if (this.pending === batch) this.flushChanges();
    });
  }

  /** Deliver the current batch before a save reads the board's dirty state. */
  flushChanges(): void {
    if (!this.flushScheduled) return;
    this.flushScheduled = false;
    const kinds = this.pending;
    this.pending = new Set();
    for (const listen of this.listeners) listen(kinds);
  }

  // ----- ink for the paper (D137) -----------------------------------------

  /** The color the board is painted with. */
  get paper(): string {
    return PAPER_VALUES[this.look.paper];
  }

  get color(): string {
    return this.exactOn === this.paper ? this.picked : this.onPaper(this.picked);
  }
  set color(hex: string) {
    this.picked = hex;
    this.exactOn = undefined;
  }
  get hlColor(): string {
    return this.onPaper(this.pickedHl);
  }
  set hlColor(hex: string) {
    this.pickedHl = hex;
  }

  /** What a palette color draws with on this board: on Night paper, Ink is Chalk. */
  onPaper(color: string): string {
    return penColor(color, this.paper);
  }

  /**
   * What a picked color draws with at `p`. On Night paper that is dark again over a note, a page or
   * anything else light, so the default ink can be read there too.
   */
  inkAt(p: Vec, color = this.picked, end = this.items.length): string {
    if (!isDark(this.paper)) return color === this.picked ? this.color : color;
    const on = under(this.items, p, end);
    if (on === null) return color === this.picked ? this.color : this.onPaper(color);
    return penColor(color, typeof on === "string" ? on : (this.toneOf?.(on) ?? this.paper));
  }

  /** The usual color of a picture, or undefined when it is mostly see-through. The app sets this. */
  toneOf?: (picture: ImageItem) => string | undefined;

  // ----- document state -------------------------------------------------

  /** Put a board on screen. `history` brings back its Undo steps (another tab she returns to). */
  load(items: readonly Item[], view: View, look: BoardLook = DEFAULT_LOOK, spots: readonly Spot[] = [], history?: HistoryState): void {
    this.leaveFrameFocus();
    this.stopGlide();
    this.ruler = undefined;
    this.fade = undefined;
    this.items = followTargets(items);
    this.view = view;
    this.look = { ...look };
    this.spots = spots;
    this.selection = new Set();
    if (history) this.history.restore(history);
    else this.history.clear();
    this.editingNoteId = null;
    this.tableCell = null;
    this.found = null;
    this.emit("items", "view", "selection", "history", "board", "load", "overlay");
  }

  /** Change the board's paper pattern or color (saved with the board), and its ink with it when `items` is given. */
  setLook(patch: Partial<BoardLook>, items = this.items): void {
    if (this.readOnly) return;
    const next = { ...this.look, ...patch };
    if (next.pattern === this.look.pattern && next.paper === this.look.paper) return;
    this.recordSettings("Board background", { look: { before: this.look, after: next } }, items);
    this.look = next;
    if (items !== this.items) {
      this.items = items;
      this.emit("items");
    }
    this.emit("board", "history");
  }

  /** Replace the list of Spots (saved with the board). `naming` a Spot just added is part of adding it. */
  setSpots(spots: readonly Spot[], naming = false): void {
    if (this.readOnly) return;
    if (spots.length === this.spots.length && spots.every((s, i) => s === this.spots[i])) return;
    let before = this.spots;
    const last = this.history.peek()?.restore?.spots;
    if (naming && this.canUndo && last?.after === before) {
      before = last.before;
      this.history.dropLast();
    }
    this.recordSettings("Spots", { spots: { before, after: spots } });
    this.spots = spots;
    this.emit("board", "history");
  }

  private recordSettings(label: string, restore: HistoryEntry["restore"], after = this.items): void {
    if (this.inTransient) this.endTransient("Edit");
    const selection = [...this.selection];
    this.record({ label, before: this.items, after, selectionBefore: selection, selectionAfter: selection, restore });
  }

  /** Replace the item list as one undoable step. */
  commit(next: readonly Item[], label: string, selectionAfter?: Iterable<string>): void {
    if (this.readOnly) return;
    // A shortcut or a finished paste during a drag: the drag ends here as its own step.
    if (this.inTransient) this.endTransient("Edit");
    const scoped = this.scopeEdit(next);
    if (!scoped) return;
    next = followTargets(this.focus ? scoped : captureNew(this.items, scoped, this.annotationFrame));
    // A new array of the same items is no edit. Recording it would clear Redo.
    if (sameItems(next, this.items)) next = this.items;
    const selBefore = [...this.selection];
    const selAfter = selectionAfter ? [...selectionAfter].filter(id => !this.focusProtection?.has(id)) : this.pruneSelection(next, this.selection);
    if (next === this.items && sameIds(selBefore, selAfter)) return;
    this.record({ label, before: this.items, after: next, selectionBefore: selBefore, selectionAfter: selAfter });
    this.items = next;
    this.selection = new Set(selAfter);
    this.emit("items", "selection", "history");
  }

  /** Begin a continuous edit (erasing, dragging) that becomes a single undo step. */
  beginTransient(): void {
    this.transientBase = this.items;
    this.transientSelection = [...this.selection];
  }

  /** Take up the last step again, so more of the same edit stays one undo step. False when it isn't the last anymore. */
  reopenStep(entry: HistoryEntry): boolean {
    if (this.inTransient || this.readOnly || !this.canUndo || this.history.peek() !== entry || entry.after !== this.items) return false;
    this.history.dropLast();
    this.transientBase = entry.before;
    this.transientSelection = entry.selectionBefore;
    return true;
  }

  updateTransient(next: readonly Item[]): void {
    if (this.transientBase === null || this.readOnly) return;
    if (next === this.items) return;
    const scoped = this.scopeEdit(next);
    if (!scoped) return;
    this.items = followTargets(scoped);
    this.emit("items");
  }

  endTransient(label: string, selectionAfter?: Iterable<string>): void {
    const base = this.transientBase;
    this.transientBase = null;
    if (base === null) return;
    const selAfter = selectionAfter ? [...selectionAfter].filter(id => !this.focusProtection?.has(id)) : this.pruneSelection(this.items, this.selection);
    if (base !== this.items) {
      this.record({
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

  /** Replace the whole board. Frames on the outgoing board must not capture incoming items. */
  restoreBackup(doc: WhiteyDocument): void {
    if (this.inTransient || this.readOnly) return;
    this.leaveFrameFocus();
    const entry: HistoryEntry = {
      label: "Restore backup",
      before: this.items, after: followTargets(doc.items),
      selectionBefore: [...this.selection], selectionAfter: [],
      restore: {
        view: { before: this.view, after: doc.view },
        look: { before: this.look, after: doc.look ?? DEFAULT_LOOK },
        spots: { before: this.spots, after: doc.spots ?? [] },
      },
    };
    this.history.push(entry);
    this.applyStep(entry, "after");
  }

  private applyStep(entry: HistoryEntry, side: "before" | "after"): void {
    const selected = side === "before" ? entry.selectionBefore : entry.selectionAfter;
    this.items = entry[side];
    this.selection = new Set(selected.filter(id => this.items.some(i => i.id === id)));
    if (entry.restore) {
      const { view, look, spots } = entry.restore;
      if (view) this.setView(view[side]);
      if (look) this.look = look[side];
      if (spots) this.spots = spots[side];
      this.emit("board");
    }
    this.emit("items", "selection", "history");
  }

  undo(): void {
    if (this.inTransient || this.readOnly) return;
    if (!this.canUndo) return;
    const entry = this.history.undo();
    if (entry) this.applyStep(entry, "before");
  }

  redo(): void {
    if (this.inTransient || this.readOnly) return;
    if (!this.canRedo) return;
    const entry = this.history.redo();
    if (entry) this.applyStep(entry, "after");
  }

  /**
   * Take back the last step and forget it (it is not offered to Redo), but only if it
   * is the step named `label` that added `id`. Used when a new text box is closed empty,
   * so "add" and "remove" do not leave two pointless undo steps.
   */
  dropLastStep(label: string, id: string): boolean {
    if (this.inTransient || this.readOnly) return false;
    const e = this.history.peek();
    if (!this.canUndo || !e || e.label !== label || e.before.some((i) => i.id === id) || !e.after.some((i) => i.id === id)) return false;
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
    const expanded = this.pickable(expandToGroups(this.interactionItems, ids));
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
    return new Set(this.interactionItems.filter((i) => want.has(i.id) && isPickable(i)).map((i) => i.id));
  }

  clearSelection(): void {
    if (this.selection.size === 0) return;
    this.selection = new Set();
    this.emit("selection");
  }

  /** A filter selects individual layers, even inside a mixed drawing and picture group. */
  selectWithLasso(ids: string[], additive = false): void {
    if (this.lassoFilter === "all") return this.select(ids, additive);
    const want = new Set(additive ? [...this.selection, ...ids] : ids);
    this.selectExact(this.items.filter(i => want.has(i.id) && matchesFilter(i, this.lassoFilter)).map(i => i.id));
  }

  selectAll(): void {
    this.selection = new Set(this.interactionItems.filter(isPickable).map((i) => i.id));
    this.emit("selection");
  }

  selectedItems(): Item[] {
    return this.items.filter((i) => this.selection.has(i.id));
  }

  deleteSelection(): void {
    this.commit(deleteItems(this.items, withContents(this.items, branchIds(this.items, this.selection))), "Delete", []);
  }

  groupSelection(): void {
    if (this.selectedItems().some(isBoardFrame)) return;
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
    this.commit(bringToFront(this.items, withCellInk(this.items, this.selection)), "Bring to front");
  }

  sendSelectionToBack(): void {
    this.commit(sendToBack(this.items, this.selection), "Send to back");
  }

  /** The last Duplicate: the copies, and where the original was. */
  private lastCopy?: { ids: ReadonlySet<string>; from: BBox };

  /** Copies the selection. A copy that was moved and is duplicated again repeats that move. */
  duplicateSelection(): void {
    const from = itemsBBox(this.selectedItems()), last = this.lastCopy;
    let dx = 24 / this.view.zoom, dy = dx;
    if (last && last.ids.size === this.selection.size && [...last.ids].every((id) => this.selection.has(id))) {
      const same = (a: number, b: number) => Math.abs(a - b) < 0.05;
      const x = from.minX - last.from.minX, y = from.minY - last.from.minY;
      // Only when it was moved, not turned or made larger, and not put back on the original.
      if (same(from.maxX - last.from.maxX, x) && same(from.maxY - last.from.maxY, y) && Math.hypot(x, y) * this.view.zoom > 4) [dx, dy] = [x, y];
    }
    const r = duplicateItems(this.items, frameMembers(this.items, this.selection), dx, dy);
    const copies = r.items.slice(this.items.length).filter(isPickable).map(i => i.id);
    this.lastCopy = { ids: new Set(copies), from };
    this.commit(r.items, "Duplicate", copies);
  }

  /** Adds the next piece of a row and keeps the whole row selected, so it can go on. */
  continuePattern(): boolean {
    const next = nextInPattern(this.items, this.selection);
    if (!next) return false;
    this.commit([...this.items, ...next], "Continue pattern", [...this.selection, ...next.map((it) => it.id)]);
    return true;
  }

  /** Turn the selection by `angle` radians around its middle. */
  rotateSelection(angle: number): void {
    const sel = this.selectedItems();
    const b = itemsBBox(sel);
    if (sel.some(isBoardFrame) || isEmptyBBox(b) || angle === 0) return;
    const line = sel.length === 1 && isLine(sel[0]) ? sel[0] : undefined;
    if (line && pinned(line)) return;
    const cx = line ? (line.x1 + line.x2) / 2 : (b.minX + b.maxX) / 2;
    const cy = line ? (line.y1 + line.y2) / 2 : (b.minY + b.maxY) / 2;
    const ids = withContents(this.items, this.selection);
    this.commit(
      this.items.map((it) => (ids.has(it.id) ? rotateItem(it, cx, cy, angle) : it)),
      "Turn",
    );
  }

  /**
   * Flip the selection left to right (axis "x") or upside down ("y") as one piece.
   * Pictures, drawings and shapes mirror; notes, text and link cards keep their words
   * readable and only move to the mirrored place. Returns false when nothing could change.
   */
  flipSelection(axis: FlipAxis): boolean {
    if (this.selectedItems().some(isBoardFrame)) return false;
    const sel = this.selectedItems();
    if (!canFlip(sel)) return false;
    const next = flipWithInk(this.items, withContents(this.items, this.selection), axis);
    if (next === this.items) return false;
    this.commit(next, axis === "x" ? "Flip left to right" : "Flip upside down");
    return true;
  }

  /**
   * Put a web link on items (notes, text, pictures and shapes), or take it off with
   * null. A link card's own address changes too. Drawings never carry links.
   */
  setLink(ids: Iterable<string>, url: string | null): void {
    const want = new Set(ids);
    const next = this.items.map((it) => {
      if (!want.has(it.id) || it.type === "stroke" || it.type === "pose") return it;
      if (it.type === "link") return url && url !== it.url ? { ...it, url } : it;
      if (!it.jump && (it.link ?? null) === url) return it;
      const { link: _gone, jump: _jump, ...rest } = it;
      if (url) return { ...rest, link: url };
      return rest as Item;
    });
    if (next.some((it, i) => it !== this.items[i])) this.commit(next, url ? "Add link" : "Remove link");
  }

  /**
   * Change one item in place of the old one. When the last undo step is `foldInto`
   * and it added this very item (a link card whose title and picture just arrived),
   * the change joins that step, so one Undo takes the whole card away.
   */
  patchItem(id: string, patch: (it: Item) => Item, label: string, foldInto?: string): boolean {
    if (this.readOnly || this.inTransient) return false;
    if (this.focusProtection?.has(id)) return false;
    const at = this.items.findIndex((i) => i.id === id);
    if (at < 0) return false;
    const changed = patch(this.items[at]);
    if (changed === this.items[at]) return false;
    const next = this.items.slice();
    next[at] = changed;
    const last = this.history.peek();
    if (foldInto && this.canUndo && last && last.label === foldInto && last.after === this.items && !last.before.some((i) => i.id === id)) {
      const scoped = this.scopeEdit(next);
      if (!scoped) return false;
      this.history.dropLast();
      this.items = followTargets(scoped);
      this.record({ ...last, after: this.items });
      this.emit("items", "history");
      return true;
    }
    this.commit(next, label);
    return true;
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
      if (flag === "hidden" && (it.type === "note" || it.type === "image") && it.edge) {
        const { edge: _edge, hidden: _hidden, ...layer } = it;
        return layer;
      }
      const { [flag]: _gone, ...rest } = it;
      return rest as Item;
    });
    if (!next.some((it, i) => it !== this.items[i])) return;
    const sel = on ? [...this.selection].filter((id) => !want.has(id)) : [...this.selection];
    this.commit(next, label, sel);
  }

  /**
   * Recolor the selection: ink, shapes and text take `color`; sticky notes take
   * `noteColor`, a soft light version of it unless a paper color is given. On Night paper, ink takes the
   * color this one has there, unless it is `exact`.
   */
  recolorSelection(color: string, noteColor: string = noteTint(color), exact = false): void {
    const picked = color, night = !exact && isDark(this.paper);
    const next = this.items.map((it, i) => {
      if (!this.selection.has(it.id)) return it;
      const color = night && it.type !== "table" ? this.inkAt(inkPoint(it), picked, i) : picked;
      if (it.type === "note") return it.color === noteColor ? it : { ...it, color: noteColor };
      if (it.type === "text") return styleTextItem(it, { color });
      // Without a line, the fill is all there is to see.
      if (it.type === "shape" && it.paint && !it.width) return it.paint === color ? it : { ...it, paint: color };
      if (it.type === "stroke" || it.type === "shape" || it.type === "table") return it.color === color ? it : { ...it, color };
      return it;
    });
    if (next.some((it, i) => it !== this.items[i])) this.commit(next, "Recolor");
  }

  /** Selected shapes with an inside to fill. */
  selectedFillable(): ShapeItem[] {
    return this.items.filter((it): it is ShapeItem => this.selection.has(it.id) && canLabel(it));
  }

  /** Fill the selected shapes with a color, or empty them with null. */
  paintSelection(color: string | null): void {
    const next = this.items.map((it) => {
      if (!this.selection.has(it.id) || !canLabel(it)) return it;
      if (color) return it.paint === color ? it : { ...it, paint: color };
      if (!it.paint && !it.fill) return it;
      const { paint: _paint, ...rest } = it;
      // An empty shape with no line would be invisible.
      return { ...rest, fill: false, width: it.width || 2, ...(it.width || !it.paint ? {} : { color: it.paint }) };
    });
    if (next.some((it, i) => it !== this.items[i])) this.commit(next, color ? "Fill" : "No fill");
  }

  /** The paper color for new sticky notes. Notes already on the board keep theirs. */
  setNoteColor(color: string): void {
    if (this.noteColor === color) return;
    this.noteColor = color;
    this.emit("tool");
  }

  /** Selected ink and shapes that can be dashed or see-through. */
  selectedInk(): (StrokeItem | ShapeItem)[] {
    return this.items.filter((it): it is StrokeItem | ShapeItem => this.selection.has(it.id) && isInk(it) && !(it.type === "stroke" && it.brush));
  }

  /** Selected ink, shapes and pictures: what the See-through slider changes. */
  selectedSeeThrough(): (StrokeItem | ShapeItem | ImageItem)[] {
    return this.items.filter((it): it is StrokeItem | ShapeItem | ImageItem => this.selection.has(it.id) && isSeeThrough(it));
  }

  private styleSelectedInk(patch: { dash?: boolean; opacity?: number }, label: string): boolean {
    const next = this.items.map((it) => (this.selection.has(it.id) && isSeeThrough(it) ? withInkStyle(it, patch) : it));
    if (!next.some((it, i) => it !== this.items[i])) return false;
    this.commit(next, label);
    return true;
  }

  /**
   * Dashed lines (D). With ink or shapes selected, their dashes go on (or off when
   * they are all dashed already), like Bold for text. Otherwise new lines are dashed or not.
   */
  toggleDash(): boolean {
    const ink = this.tool === "lasso" ? this.selectedInk() : [];
    if (ink.length) {
      const on = !ink.every((it) => it.dash);
      this.styleSelectedInk({ dash: on }, on ? "Dashed lines" : "Solid lines");
      return on;
    }
    this.dash = !this.dash;
    this.emit("tool");
    return this.dash;
  }

  /** A shape made from her own pen line follows the Hand-drawn switch too. */
  inHand(shape: ShapeItem): ShapeItem {
    return this.sketchy ? withSketch(shape, true) : shape;
  }

  /** The table that is selected on its own. */
  selectedTable(): TableItem | undefined {
    const one = this.selection.size === 1 ? this.selectedItems()[0] : undefined;
    return one?.type === "table" ? one : undefined;
  }

  /** The cell in hand in the selected table. */
  activeCell(): CellAt | null {
    const t = this.selectedTable(), at = this.tableCell;
    return t && at && at.id === t.id && at.row < t.rows.length && at.col < t.cols.length ? at : null;
  }

  setTableCell(cell: (CellAt & { id: string }) | null): void {
    this.tableCell = cell;
    this.emit("overlay");
  }

  /** Selected shapes, connectors and tables that can be clean or hand-drawn. */
  selectedShapes(): (ShapeItem | TableItem)[] {
    return this.items.filter((it): it is ShapeItem | TableItem => this.selection.has(it.id) && canSketch(it));
  }

  /** Make the selected shapes clean, or hand-drawn. Shapes that are hand-drawn already get a new wobble with `again`. */
  sketchSelection(on: boolean, again = false): void {
    const sketched = (it: ShapeItem | TableItem) => {
      const next = withSketch(it, on);
      return next.type === "table" ? this.refitTable(next, it as TableItem) : next;
    };
    const next = this.items.map((it) =>
      this.selection.has(it.id) && canSketch(it) && (on ? again || !it.sketch : !!it.sketch) ? sketched(it) : it);
    if (next.some((it, i) => it !== this.items[i])) this.commit(next, on ? (again ? "Draw again" : "Hand-drawn") : "Clean shapes");
  }

  /** Selected closed shapes that can have a shadow. Those with corners can also be rounded. */
  selectedClosed(): ShapeItem[] {
    return this.items.filter((it): it is ShapeItem => this.selection.has(it.id) && it.type === "shape" && canShade(it));
  }

  /** The selected shapes with corners this round, 0 to 1. For a slider, so it doesn't make an undo step. */
  roundedSelection(round: number, items = this.items): readonly Item[] {
    return items.map((it) => (this.selection.has(it.id) && it.type === "shape" && canRound(it) ? { ...it, round } : it));
  }

  shadeSelection(on: boolean): void {
    const next = this.items.map((it): Item => {
      if (!this.selection.has(it.id) || it.type !== "shape" || !canShade(it) || !!it.shadow === on) return it;
      const { shadow: _shadow, ...rest } = it;
      return on ? { ...rest, shadow: true } : rest;
    });
    if (next.some((it, i) => it !== this.items[i])) this.commit(next, on ? "Shadow" : "No shadow");
  }

  /** Join the selected shapes, or cut the upper ones out of the lowest. Returns what stands in the way, if anything. */
  combineSelection(how: CombineHow): string | null {
    if (this.readOnly) return null;
    const made = combineShapes(this.items, this.selection, how);
    if ("problem" in made) return made.problem;
    this.commit(made.items, how === "join" ? "Join shapes" : "Cut out", made.selected);
    return null;
  }

  /** Opacity of the selected ink, shapes and pictures, or of new ink and shapes when nothing is selected. */
  setOpacity(value: number): void {
    const v = Math.max(0.1, Math.min(1, value));
    if (this.tool === "lasso" && this.selectedSeeThrough().length) {
      this.styleSelectedInk({ opacity: v }, "Opacity");
      return;
    }
    this.opacity = Math.round(v * 100) / 100;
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
    this.previousTool = this.tool;
    this.tool = tool;
    this.live = {};
    if (tool !== "lasso" && this.selection.size > 0) this.clearSelection();
    this.emit("tool", "overlay");
  }

  /** Pick a color. `exact`: draw with just this one, even if it can hardly be seen on this paper. */
  setColor(color: string, exact = false): void {
    if (this.tool === "highlighter") {
      this.hlColor = color;
      this.emit("tool");
      return;
    }
    // With the Note tool out, a color picks the paper for new notes (a soft version of it).
    if (this.tool === "note") {
      this.setNoteColor(noteTint(color));
      return;
    }
    this.color = color;
    if (exact) this.exactOn = this.paper;
    if (this.tool === "lasso" && this.selection.size > 0) this.recolorSelection(color, noteTint(color), exact);
    else if (this.tool !== "pen" && this.tool !== "shape" && this.tool !== "text" && this.tool !== "fill") this.setTool("pen");
    this.emit("tool");
  }

  setWidthIndex(i: number): void {
    const v = Math.max(0, Math.min(PEN_WIDTHS.length - 1, i));
    if (this.tool === "highlighter") this.hlWidthIndex = v;
    else this.widthIndex = v;
    this.emit("tool");
  }

  /** The color the palette shows as picked: the highlighter's own while it is the tool, the paper for new notes with the Note tool. */
  get activeColor(): string {
    return this.tool === "highlighter" ? this.hlColor : this.tool === "note" ? this.noteColor : this.color;
  }

  get activeWidthIndex(): number {
    return this.tool === "highlighter" ? this.hlWidthIndex : this.widthIndex;
  }

  /** Steady lines for the tool in hand: the highlighter's own, otherwise the pen's. */
  get activeSteady(): number {
    return this.tool === "highlighter" ? this.hlSteady : this.steady;
  }

  /** Set Steady lines (0 to 10) for the pen or the highlighter. */
  setSteady(tool: "pen" | "highlighter", level: number): void {
    const v = sanitizeSteady(level);
    if (tool === "highlighter") {
      if (v === this.hlSteady) return;
      this.hlSteady = v;
    } else {
      if (v === this.steady) return;
      this.steady = v;
    }
    this.emit("tool");
  }

  /** Pen width in world units for the current zoom. */
  penWorldWidth(): number {
    return PEN_WIDTHS[this.widthIndex] / this.view.zoom;
  }

  /** Width of new Pen strokes, with the brush's size counted in. */
  brushWorldWidth(): number {
    return this.penWorldWidth() * brushWidth(this.brush) * (this.brushSizes[brushKey(this.brush)] ?? 1);
  }

  /** Paint with a brush, or with the plain pen when it is left out. */
  setBrush(brush: StrokeBrush | undefined): void {
    this.brush = brush;
    if (this.tool !== "pen") this.setTool("pen");
    this.emit("tool");
  }

  /** Make the brush in hand bigger or smaller, 1 being its usual size. */
  setBrushSize(size: number): void {
    this.brushSizes = cleanBrushSizes({ ...this.brushSizes, [brushKey(this.brush)]: size });
    this.emit("tool");
  }

  highlighterWorldWidth(): number {
    return HIGHLIGHTER_WIDTHS[this.hlWidthIndex] / this.view.zoom;
  }

  /** Switch to favorite pen `i` (0-2): its tool, color and size (and a pen's dashes and opacity). */
  useFavorite(i: number): void {
    const p = this.favorites[i];
    if (!p) return;
    if (p.tool === "highlighter") {
      this.hlColor = p.color;
      this.hlWidthIndex = p.widthIndex;
      this.hlSteady = p.steady ?? 0;
    } else {
      this.color = p.color;
      this.widthIndex = p.widthIndex;
      this.brush = p.brush;
      this.dash = !!p.dash;
      this.opacity = p.opacity ?? 1;
      this.steady = p.steady ?? 0;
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
        ? { tool, color: this.pickedHl, widthIndex: this.hlWidthIndex, ...(this.hlSteady > 0 ? { steady: this.hlSteady } : {}) }
        : {
            tool,
            color: this.picked,
            widthIndex: this.widthIndex,
            ...(this.brush ? { brush: this.brush } : {}),
            ...(this.dash ? { dash: true } : {}),
            ...(this.opacity < 1 ? { opacity: this.opacity } : {}),
            ...(this.steady > 0 ? { steady: this.steady } : {}),
          };
    this.favorites = next;
    this.emit("tool");
  }

  eraserWorldRadius(): number {
    return ERASER_SIZES[this.widthIndex] / 2 / this.view.zoom;
  }

  smudgeWorldRadius(): number {
    return SMUDGE_SIZES[this.widthIndex] / 2 / this.view.zoom;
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

function sameItems(a: readonly Item[], b: readonly Item[]): boolean {
  return a === b || (a.length === b.length && a.every((it, i) => it === b[i]));
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}
