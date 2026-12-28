import { newSketch } from "../model/sketch";
import { canLabel } from "../model/shape-label";
import { frameItems, frameMembers, isBoardFrame, makeFrame } from "../model/board-frames";
import { aidProjector, mirrorInk, type Ruler } from "../model/aids";
import { bindPanel, captureInPanel, withContents } from "../model/masks";
import { matchesFilter, penButton, pressure, type QuickAction } from "../model/pen-controls";
import { fillAt, fillInside } from "../render/fill";
import { SmudgeDrag, SmudgeEraser } from "../render/smudge";
import { panBy, pinchView, screenToWorld, visibleWorldRect, zoomAt } from "./camera";
import type { Editor } from "./editor";
import { toggleCheck } from "../model/checklist";
import { coverAt, coverKey } from "../model/covers";
import { aimEnd, connectShape, dragEnd, isConnector, isLine, type Connected } from "../model/connectors";
import { eraseAlong } from "../model/erase";
import {
  hitTest,
  isPickable,
  wordsAt,
  itemInLasso,
  itemRotation,
  itemsBBox,
  linkBadgeAt,
  linkOf,
  minimumGroupScale,
  normalizeAngle,
  resizeBounds,
  resizeNoteSide,
  rotateItem,
  scaleItem,
  topItemAt,
  translateItem,
  bboxContainsPoint,
} from "../model/geometry";
import { connectorPath, slideLabel } from "../model/connector-path";
import { canTuck, dropSide } from "../model/edge";
import type { EdgeSide } from "../model/types";
import { newId } from "../model/ids";
import { DEFAULT_WHEEL, wheelAction, type WheelMode } from "../model/prefs";
import { snapArea, snapBox, snapTargets } from "../model/snap";
import { Steadier, type SteadyPoint } from "../model/steady";
import { straighten, straightenedItem, type Straightened } from "../model/straighten";
import { followCells, penCells, type PenCell } from "../model/pen-cells";
import { alongLine, cellAt, dragLine, tableLineAt, type TableLine } from "../model/table";
import type { BBox, Item, NoteItem, ShapeItem, StrokeItem, TableItem, Vec, View } from "../model/types";
import { LINK_BADGE_INSET, LINK_BADGE_PX, lineHandles, rotateHandle, selectionHandles, type HandleId, type Renderer } from "../render/renderer";

/** Holding the pen still this long at the end of a stroke straightens it. */
export const HOLD_MS = 600;
/** Moving less than this (screen px) still counts as holding still. */
const HOLD_SLOP = 5;
/** Strokes smaller than this on screen are never straightened. */
const STRAIGHTEN_MIN_PX = 24;
/** Edges this close on screen snap together while dragging. */
const SNAP_PX = 7;

interface Hold {
  sx: number;
  sy: number;
  timer: ReturnType<typeof setTimeout> | null;
}

type Gesture =
  | { kind: "pan"; lastX: number; lastY: number; inert?: boolean; quick?: boolean }
  | { kind: "blockedMove"; start: Vec; lockedFrame: boolean }
  | { kind: "check"; note: NoteItem; line: number; sx: number; sy: number; moved: boolean }
  | { kind: "cover"; key: string; down: PointerEvent; sx: number; sy: number }
  | { kind: "point" }
  | { kind: "pinch"; ids: [number, number]; start: View; a0: Vec; b0: Vec }
  | {
      kind: "draw";
      stroke: StrokeItem;
      project?: (p: Vec) => Vec;
      mirror?: Ruler;
      twinBase?: StrokeItem;
      lastSX: number;
      lastSY: number;
      lastPressure: number;
      hold: Hold;
      /** Set once she held still and the stroke became a clean shape. */
      snapped?: { res: Straightened; item: Item };
      /** Steady lines (level 1-10): smooths the ink as it is drawn; `frame` keeps it easing while the pen rests. */
      steady?: Steadier;
      frame?: number;
    }
  | EraseGesture
  | { kind: "lasso"; points: number[]; additive: boolean; startSX: number; startSY: number; rect: boolean; type: boolean }
  | { kind: "move"; start: Vec; last?: Vec; base: Map<string, Item>; moved: boolean; box: BBox; targets: BBox[] }
  | { kind: "tableLine"; base: TableItem; ink: PenCell[]; line: TableLine; start: Vec; moved: boolean }
  | {
      kind: "rotate";
      pivot: Vec;
      start: Vec;
      last?: Vec;
      startAngle: number;
      base: Map<string, Item>;
      /** Original angle of a single box or vector, for absolute angle snapping. */
      baseRot: number | null;
    }
  | {
      kind: "resize";
      handle: HandleId;
      start: Vec;
      last?: Vec;
      anchor: Vec;
      /** Actual opposite grip and the smallest scale all boxes can share. */
      fixed?: Vec & { minScale: number };
      box: BBox;
      base: Map<string, Item>;
      /** A table resized from its side: its ink stays in its cells and keeps its size. */
      ink?: PenCell[];
      /** Keep font sizes: a single note, or a single text layer resized from its side. */
      reflow: boolean;
      /** Keep proportions for pictures, turned groups and text that is not rewrapping. */
      keepRatio: boolean;
    }
  | { kind: "endpoint"; base: ShapeItem; end: "from" | "to"; start: Vec; last?: Vec }
  | { kind: "label"; base: Connected; start: Vec; grab: Vec; moved: boolean }
  | { kind: "shape"; start: Vec; shape: ShapeItem }
  | { kind: "note"; start: Vec }
  | { kind: "text"; start: Vec }
  | { kind: "picture"; start: Vec }
  | { kind: "fill"; points: number[] }
  | SmudgeGesture;

/** Wider and higher than a tap that slipped: she drew around something with the bucket. */
function isLoop(points: readonly number[], zoom: number): boolean {
  const size = (from: number) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = from; i < points.length; i += 2) { lo = Math.min(lo, points[i]); hi = Math.max(hi, points[i]); }
    return (hi - lo) * zoom;
  };
  return points.length >= 6 && Math.min(size(0), size(1)) >= 16;
}

/** Eraser steps wait the same way. */
type EraseGesture = { kind: "erase"; last: Vec; smudges?: SmudgeEraser; steps: { a: Vec; b: Vec }[]; radius: number };
/** Points wait here while the picture of the smudge before is still being stored. */
type SmudgeGesture = { kind: "smudge"; drag?: SmudgeDrag; points: { p: Vec; strength: number }[]; last: Vec };

export interface InputCallbacks {
  quick(x: number, y: number): void;
  penAction(action: QuickAction): void;
  point(phase: "start" | "move" | "end" | "leave" | "cancel", x: number, y: number): boolean;
  /** A pen or mouse stroke was added to the board. */
  drew?(id: string): void;
  /** Open the inline editor for a sticky note or a text layer. */
  offerInkGesture?(id: string): void;
  offerContinuation?(id: string): void;
  /** For a table, `at` is the board point of the cell to type in. */
  editNote(id: string, at?: Vec): void;
  /** While typing in a table: move on to the cell under this point. False when there is none. */
  editCellAt?(at: Vec): boolean;
  /** Commit the open note editor (called before most other interactions). */
  commitNoteEdit(): void;
  /** Add a new text box at this world point and start typing in it. */
  addText(at: Vec): void;
  /** The Picture tool was tapped on the board: pick picture files and put them here. */
  placePicture(at: Vec): void;
  /** A pen (stylus) touched or hovered the board for the first time in this session. */
  penSeen?(): void;
  /** Alt+click with the pen, highlighter or a shape tool: pick up the color there (board and screen points). */
  pickColor?(at: Vec, sx: number, sy: number): void;
  /** The round link button on a card, note, text, picture or shape was tapped. */
  editPose?(id:string):void;
  editShape?(shape:ShapeItem):void;
  openLink?(url: string): void;
  edgeHint?(side?: EdgeSide): void;
  tuck?(item: Item, side: EdgeSide): void;
  toast?(message: string): void;
  jumpTo?(id: string): void;
  focusFrame?(id: string): void;
}

/** Dashes and opacity for new pen ink and shapes, left out when they are off. */
function inkStyle(ed: Editor): { dash?: true; opacity?: number } {
  return { ...(ed.dash ? { dash: true as const } : {}), ...(ed.opacity < 1 ? { opacity: ed.opacity } : {}) };
}

function oppositeHandle(box: BBox, handle: HandleId): Vec {
  return {
    x: handle.includes("w") ? box.maxX : handle.includes("e") ? box.minX : (box.minX + box.maxX) / 2,
    y: handle.includes("n") ? box.maxY : handle.includes("s") ? box.minY : (box.minY + box.maxY) / 2,
  };
}

const TAP_SLOP = 4; // screen px
const HANDLE_HIT = 14; // screen px, generous for a stylus
/** How close to a table's line a drag resizes the column or row. */
const LINE_HIT = 4;
const LINE_HIT_TOUCH = 10;
/** Rows and columns smaller than this on screen have no lines to drag. */
const LINE_CELL = 14;
const LINE_CELL_TOUCH = 24;
const HANDLE_HIT_TOUCH = 24; // screen px, a fingertip is wider
/** A finger landing this soon after the pen was near the screen is a resting palm. */
const PALM_MS = 600;

/**
 * Translates pointer, wheel and keyboard-modifier input into editor operations.
 * Exactly one pointer drives a gesture at a time; extra pointers are ignored,
 * which prevents duplicate strokes when a pen also generates mouse/touch input.
 *
 * Touch screens (Android phones and tablets): two fingers always pinch-zoom and pan.
 * One finger uses the current tool when `fingerDraws` is on, otherwise it pans.
 * A pen always wins over fingers: a palm resting on the screen while the pen is
 * near is ignored, and a pen landing during a finger gesture cancels that gesture.
 */
export class InputController {
  private active: { id: number; gesture: Gesture; temporaryEraser: boolean; touch: boolean } | null = null;
  spaceHeld = false;
  /** One finger draws with the current tool (true) or moves the board (false). */
  fingerDraws = true;
  /** What the mouse wheel does: scroll the board or zoom (Preferences > Keyboard shortcuts). */
  wheelMode: WheelMode = DEFAULT_WHEEL;
  private titleTap?: { id: string; time: number; x: number; y: number };
  private lastTap = { time: -Infinity, x: 0, y: 0 };
  /** Fingers on the board, in board-local screen pixels. */
  private touches = new Map<number, Vec>();
  /** Fingers that do nothing until they lift (the one left over after a pinch, a palm). */
  private inertTouches = new Set<number>();
  private lastPenAt = -Infinity;
  private penSeen = false;
  private chord: { time: number; starts: Map<number, Vec> } | null = null;
  /**
   * The eyedropper: while set, the next tap on the board picks a color there
   * instead of using the tool (board and screen points). Set with `pickNext`.
   */
  private picker: ((at: Vec, sx: number, sy: number) => void) | null = null;

  constructor(
    private readonly editor: Editor,
    private readonly renderer: Renderer,
    private readonly el: HTMLElement,
    private readonly cb: InputCallbacks,
  ) {
    editor.onChange(kinds => {
      if (kinds.has("tool") || kinds.has("load")) {
        this.hideTip();
        this.titleTap = undefined;
      }
      // Choosing Focus from the menu also consumes the title tap that selected it.
      if (editor.focusFrameId) this.titleTap = undefined;
    });
    // Opening a menu between two canvas taps breaks a double-tap, even
    // when a quick user dismisses the dialog within the gesture interval.
    window.addEventListener("pointerdown", e => {
      if (e.composedPath().includes(el)) return;
      this.titleTap = undefined;
      this.lastTap.time = -Infinity;
    }, true);
    el.addEventListener("pointerdown", this.onDown);
    el.addEventListener("pointermove", this.onMove);
    el.addEventListener("pointerup", this.onUp);
    el.addEventListener("pointercancel", this.onCancel);
    el.addEventListener("lostpointercapture", this.onLostCapture);
    el.addEventListener("pointerleave", this.onLeave);
    el.addEventListener("wheel", this.onWheel, { passive: false });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("dblclick", (e) => e.preventDefault());
  }

  get busy(): boolean {
    return this.active !== null || this.settling !== null;
  }

  /** Let the next tap on the board pick a color (the eyedropper). Null stops waiting. */
  pickNext(fn: ((at: Vec, sx: number, sy: number) => void) | null): void {
    this.picker = fn;
    if (fn) this.el.dataset.picking = "true";
    else delete this.el.dataset.picking;
  }

  get picking(): boolean {
    return this.picker !== null;
  }

  private local(e: PointerEvent | WheelEvent): { sx: number; sy: number } {
    const r = this.el.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  }

  private world(e: PointerEvent): Vec {
    const { sx, sy } = this.local(e);
    return screenToWorld(this.editor.view, sx, sy);
  }

  private pressureOf(e: PointerEvent): number {
    if (e.pointerType !== "pen") return 0.5;
    // Some drivers report 0 on the first contact sample; never store zero-width ink.
    return pressure(e.pressure, this.editor.penControls.feel);
  }

  private notePen(e: PointerEvent): void {
    if (e.pointerType !== "pen") return;
    this.lastPenAt = performance.now();
    this.chord = null;
    if (!this.penSeen) {
      this.penSeen = true;
      this.cb.penSeen?.();
    }
  }

  private onDown = (e: PointerEvent) => {
    const { sx, sy } = this.local(e);
    const isTouch = e.pointerType === "touch";
    this.notePen(e);
    this.hideTip();
    if (isTouch) {
      this.touches.set(e.pointerId, { x: sx, y: sy });
      e.preventDefault();
      if (this.active && !this.active.touch) {
        // The pen is drawing: any finger now is a palm or a stray touch.
        this.inertTouches.add(e.pointerId);
        return;
      }
      const live = [...this.touches.keys()].filter((id) => !this.inertTouches.has(id));
      if (performance.now() - this.lastPenAt < PALM_MS) {
        this.inertTouches.add(e.pointerId);
        return;
      }
      if (live.length === 1 && this.editor.penControls.touchMenu && !this.editor.presenting && !this.editor.editingNoteId) {
        this.chord = { time: performance.now(), starts: new Map() };
      }
      if (this.chord) {
        this.chord.starts.set(e.pointerId, { x: sx, y: sy });
        if (live.length > 3 || live.length !== this.chord.starts.size) this.chord = null;
      }
      if (live.length >= 2) {
        if (live.length === 2) this.startPinch(live[0], live[1]);
        return;
      }
    } else if (e.pointerType === "pen" && this.active?.touch) {
      // A palm got there first: the pen takes over until every resting finger lifts.
      this.finish(true, null);
      for (const id of this.touches.keys()) this.inertTouches.add(id);
    }
    if (this.active) return; // ignore extra pointers mid-gesture
    const ed = this.editor;
    // The mouse's side buttons (back and forward) are shortcuts (src/ui/shortcuts.ts), never a pan.
    if (e.pointerType === "mouse" && (e.button === 3 || e.button === 4)) return;
    const key = e.pointerType === "pen" ? penButton(e.button, e.buttons) : undefined;
    const mapping = key && !ed.presenting && !ed.readOnly ? ed.penControls[key] : undefined;
    if (mapping && mapping !== "pan" && mapping !== "auto" && mapping !== "erase") {
      e.preventDefault();
      if (mapping === "none") return;
      this.cb.commitNoteEdit();
      if (mapping === "quick") this.cb.quick(sx, sy);
      else this.cb.penAction(mapping);
      return;
    }
    const isPenEraser = mapping === "erase";
    const quick = !ed.presenting && !ed.readOnly && !ed.editingNoteId &&
      (mapping === "auto" || (e.pointerType === "mouse" && e.button === 2));
    let wantsPan =
      mapping === "pan" || mapping === "auto" ||
      e.button === 1 ||
      e.button === 2 ||
      this.spaceHeld ||
      ed.tool === "hand" ||
      ed.presenting ||
      (isTouch && !this.fingerDraws);
    if (e.button !== 0 && !wantsPan && !isPenEraser) return;
    e.preventDefault();

    // Pointer capture suppresses the usual focus transfer. Hand keyboard shortcuts
    // back to the canvas after using a slider or a tracing checkbox.
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement && (focused.type === "checkbox" || focused.type === "range")) focused.blur();

    // The eyedropper takes the next tap (a pan with the middle button or Space still pans).
    const pick = this.picker ?? (e.altKey && ["pen", "highlighter", "shape", "fill"].includes(ed.tool) ? this.cb.pickColor : null);
    if (pick && e.button === 0 && !this.spaceHeld && !isPenEraser && !ed.presenting && !ed.editingNoteId) {
      this.pickNext(null);
      pick(this.world(e), sx, sy);
      return;
    }

    const first = this.titleTap;
    this.titleTap = undefined;
    // A selected line's actual grips win over the note, link or frame title under them.
    let check: Gesture | null = ed.tool === "lasso" && !wantsPan && !isPenEraser &&
      !ed.readOnly && !ed.editingNoteId && ed.selection.size === 1 ? this.lineGesture(e, sx, sy) : null;
    if (!check && !ed.focusFrameId && !ed.readOnly && !ed.presenting && !ed.editingNoteId && !ed.annotationFrame &&
        this.cb.focusFrame && e.button === 0 && !key && !this.spaceHeld && !e.shiftKey &&
        (ed.tool === "lasso" || ed.tool === "hand" || ed.tool === "pen" || ed.tool === "highlighter" || wantsPan)) {
      const p = this.world(e);
      // Only reserve a visible title, never a note or ink lying over it.
      if (ed.items.some(it => isBoardFrame(it) && p.y >= it.y1 && p.y < Math.min(it.y2, it.y1 + 32) &&
          p.x >= it.x1 && p.x <= it.x2)) {
        const title = topItemAt(ed.items, p, 0);
        if (isBoardFrame(title)) {
          const time = performance.now();
          if (first?.id === title.id && time - first.time < 400 && Math.hypot(first.x - sx, first.y - sy) < 12) {
            this.lastTap.time = -Infinity;
            this.cb.focusFrame(title.id);
            return;
          }
          this.titleTap = { id: title.id, x: sx, y: sy, time };
          // A title tap with the pen must not leave a dot before the second tap.
          if (ed.tool !== "lasso") wantsPan = true;
        }
      }
    }

    // The round link button opens the link (with Select, the hand, or while presenting).
    if (!check && e.button === 0 && !isPenEraser && !this.spaceHeld && !ed.editingNoteId && (ed.tool === "lasso" || ed.tool === "hand" || ed.presenting)) {
      const reach = (e.pointerType === "touch" ? LINK_BADGE_PX + 8 : LINK_BADGE_PX + 3) / ed.view.zoom;
      // The selection's resize and turn handles come first.
      const vector = ed.selection.size === 1 && isLine(ed.selectedItems()[0]);
      const box = ed.tool === "lasso" && !vector ? this.renderer.selectionScreenBox() : null;
      const handleReach = e.pointerType === "touch" ? HANDLE_HIT_TOUCH : HANDLE_HIT;
      const onHandle = !!box && [...selectionHandles(box), rotateHandle(box)].some((h) => Math.hypot(h.x - sx, h.y - sy) <= handleReach);
      const pool = ed.tool === "lasso" && !ed.presenting && ed.lassoFilter !== "all"
        ? ed.interactionItems.filter(i => matchesFilter(i, ed.lassoFilter)) : ed.interactionItems;
      const linked = onHandle ? undefined : linkBadgeAt(pool, this.world(e), reach, LINK_BADGE_INSET / ed.view.zoom);
      if (linked?.jump && this.cb.jumpTo) { this.cb.jumpTo(linked.id); return; }
      if (!onHandle && !linked && !ed.presenting && !ed.readOnly && (ed.tool === "lasso" || ed.tool === "hand")) {
        const p = this.world(e);
        const note = topItemAt(pool, p, 0);
        if (note?.type === "note" && !note.locked && !note.topic) {
          const line = this.renderer.checklistLineAt(note, p);
          if (line !== undefined) check = { kind: "check", note, line, sx, sy, moved: false };
        }
      }
      // A tap opens or closes a study cover. A drag does what it always does there.
      if (!check && !onHandle && !linked && !e.shiftKey) {
        const cover = coverAt(pool, this.world(e));
        if (cover) check = { kind: "cover", key: coverKey(cover.id, cover.index), down: e, sx, sy };
      }
      const url = linked && linkOf(linked);
      if (url && this.cb.openLink) {
        this.cb.openLink(url);
        return;
      }
    }

    if (ed.editingNoteId && !wantsPan) {
      // The first tap outside an open note just closes it, so it never
      // accidentally creates a new note or a stray mark. In a table it moves to that cell.
      if (e.button === 0 && this.cb.editCellAt?.(this.world(e))) return;
      this.cb.commitNoteEdit();
      return;
    }

    let gesture: Gesture | null = null;
    if (check) gesture = check;
    else if (ed.presenting && e.button === 0 && !key && !this.spaceHeld && this.cb.point("start", sx, sy)) {
      gesture = { kind: "point" };
    } else if (wantsPan && !isPenEraser) {
      gesture = { kind: "pan", lastX: sx, lastY: sy, quick };
      this.el.dataset.panning = "true";
    } else if (isPenEraser || ed.tool === "eraser") {
      if (ed.readOnly) return;
      const at = this.world(e);
      gesture = { kind: "erase", last: at, steps: [{ a: at, b: at }], radius: ed.eraserWorldRadius() };
      this.erase(gesture);
      ed.setLive({ eraser: { at, radius: gesture.radius } });
    } else if (ed.readOnly) {
      gesture = { kind: "pan", lastX: sx, lastY: sy };
      this.el.dataset.panning = "true";
    } else {
      // The smudge before is still being stored: only more of the same can join it.
      if (this.settling && ed.tool !== "smudge") return;
      gesture = this.toolGesture(e, sx, sy);
    }
    if (!gesture) return;
    this.active = { id: e.pointerId, gesture, temporaryEraser: isPenEraser, touch: isTouch };
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* capture can fail for synthetic events; the gesture still works */
    }
  };

  /** Two fingers: whatever one finger was doing is undone, and the board follows both. */
  private startPinch(a: number, b: number): void {
    this.titleTap = undefined;
    if (this.active) this.finish(true, null);
    this.cb.commitNoteEdit();
    const pa = this.touches.get(a)!;
    const pb = this.touches.get(b)!;
    this.active = {
      id: a,
      gesture: { kind: "pinch", ids: [a, b], start: this.editor.view, a0: { ...pa }, b0: { ...pb } },
      temporaryEraser: false,
      touch: true,
    };
    this.el.dataset.panning = "true";
  }

  private toolGesture(e: PointerEvent, sx: number, sy: number): Gesture | null {
    const ed = this.editor;
    const p = this.world(e);
    switch (ed.tool) {
      case "pen":
      case "highlighter": {
        const hl = ed.tool === "highlighter";
        const project = ed.ruler && aidProjector(ed.ruler, p, ed.view.zoom);
        const start = project ? project(p) : p;
        const rawStroke: StrokeItem = {
          id: newId("s"),
          type: "stroke",
          color: hl ? ed.hlColor : ed.inkAt(start),
          width: hl ? ed.highlighterWorldWidth() : ed.brushWorldWidth(),
          pressure: !hl && e.pointerType === "pen",
          points: [start.x, start.y, hl ? 0.5 : this.pressureOf(e)],
          ...(hl ? { highlight: true as const } : ed.brush ? { brush: ed.brush, ...(ed.opacity < 1 ? { opacity: ed.opacity } : {}) } : inkStyle(ed)),
        };
        const stroke = captureInPanel(ed.interactionItems, rawStroke, start);
        const g: Gesture & { kind: "draw" } = { kind: "draw", stroke, lastSX: sx, lastSY: sy, lastPressure: stroke.points[2], hold: { sx, sy, timer: null } };
        g.project = project;
        if (ed.ruler?.kind === "symmetry") {
          g.mirror = ed.ruler;
        }
        ed.setLive({ stroke, twin: this.twin(g, stroke) });
        const level = hl ? ed.hlSteady : ed.steady;
        if (level > 0) {
          g.steady = new Steadier(level, sx, sy, stroke.points[2], e.timeStamp);
          this.easeSteady(g);
        }
        this.armHold(g, sx, sy);
        return g;
      }
      case "shape": {
        const shape: ShapeItem = {
          id: newId("h"),
          type: "shape",
          kind: ed.shapeKind === "boardFrame" ? "rect" : ed.shapeKind === "connector" ? "arrow" : ed.shapeKind,
          x1: p.x,
          y1: p.y,
          x2: p.x,
          y2: p.y,
          color: ed.inkAt(p),
          width: ed.penWorldWidth(),
          fill: ed.shapeFill,
          ...(ed.sketchy && ed.shapeKind !== "boardFrame" ? { sketch: newSketch() } : {}),
          ...inkStyle(ed),
        };
        return { kind: "shape", start: p, shape: ed.shapeKind === "boardFrame" ? { ...shape, frame: "Frame", fill: false, color: "#7153be", width: 2 } : captureInPanel(ed.interactionItems, shape, p) };
      }
      case "note":
        return { kind: "note", start: p };
      case "text":
        return { kind: "text", start: p };
      case "picture":
        return { kind: "picture", start: p };
      case "fill":
        return { kind: "fill", points: [p.x, p.y] };
      case "smudge": {
        const g: SmudgeGesture = { kind: "smudge", points: [{ p, strength: this.grip(e) }], last: p };
        this.smudge(g);
        return g;
      }
      case "lasso":
        return this.selectGesture(e, p, sx, sy);
      default:
        return null;
    }
  }

  private lineGesture(e: PointerEvent, sx: number, sy: number): Gesture | null {
    const ed = this.editor;
    const line = ed.selectedItems()[0];
    if (!isLine(line)) return null;
    const { from, to, turn } = lineHandles(line, ed.view);
    const reach = e.pointerType === "touch" ? HANDLE_HIT_TOUCH : HANDLE_HIT;
    const distance = (p: Vec) => Math.hypot(p.x - sx, p.y - sy);
    const a = distance(from), b = distance(to);
    if (turn && distance(turn) <= Math.min(reach, a, b)) return this.startRotate(this.world(e));
    if (Math.min(a, b) > reach) return null;
    ed.beginTransient();
    return { kind: "endpoint", base: line, end: a < b ? "from" : "to", start: this.world(e) };
  }

  /** Dragging a connector's label slides it along the line. */
  private labelGesture(it: Item, p: Vec): Gesture | null {
    const box = isConnector(it) && !this.editor.readOnly ? connectorPath(it).label : undefined;
    if (!isConnector(it) || !box || !bboxContainsPoint(box, p)) return null;
    this.editor.beginTransient();
    return { kind: "label", base: it, start: p, grab: { x: (box.minX + box.maxX) / 2 - p.x, y: (box.minY + box.maxY) / 2 - p.y }, moved: false };
  }

  private selectGesture(e: PointerEvent, p: Vec, sx: number, sy: number): Gesture {
    const ed = this.editor;
    const tol = 6 / ed.view.zoom;
    const displayed = this.renderer.screenItems(ed.interactionItems);
    const candidates = ed.lassoFilter === "all" ? displayed : displayed.filter(i => matchesFilter(i, ed.lassoFilter));
    const box = this.renderer.selectionScreenBox();

    const single = ed.selection.size === 1 ? ed.selectedItems()[0] : undefined;
    if (isLine(single) && !e.shiftKey && hitTest(single, p, tol)) return this.labelGesture(single, p) ?? this.startMove(p);

    // double-tap on a note opens the editor
    const now = performance.now();
    const isDouble = now - this.lastTap.time < 400 && Math.hypot(sx - this.lastTap.x, sy - this.lastTap.y) < 10;
    this.lastTap = { time: now, x: sx, y: sy };
    if (isDouble) {
      const hit = topItemAt(candidates, p, tol);
      if (hit && (hit.type === "note" || hit.type === "text" || hit.type === "table")) {
        this.lastTap.time = -Infinity;
        ed.selectWithLasso([hit.id]);
        this.cb.editNote(hit.id, p);
        return { kind: "pan", lastX: sx, lastY: sy, inert: true }; // nothing until release
      }
      // Hollow shapes allow lassoing through the center on single taps.
      // Only use their interior as a fallback on a deliberate double-tap.
      if (this.cb.editShape && !ed.readOnly) {
        let shape = hit;
        for (let i = candidates.length - 1; !shape && i >= 0; i--) {
          const candidate = candidates[i];
          if (isPickable(candidate) && canLabel(candidate) && hitTest({ ...candidate, fill: true }, p, tol)) shape = candidate;
        }
        if (canLabel(shape) && !shape.groupId) {
          this.lastTap.time=-Infinity;
          ed.selectWithLasso([shape.id]);
          this.cb.editShape(shape);
          return { kind:"pan",lastX:sx,lastY:sy,inert:true };
        }
      }
      if(hit?.type==="pose"&&this.cb.editPose){
        this.lastTap.time=-Infinity;
        this.cb.editPose(hit.id);
        return {kind:"pan",lastX:sx,lastY:sy,inert:true};
      }
      // Double-tap a link card to open it.
      if (hit && hit.type === "link" && this.cb.openLink) {
        this.lastTap.time = -Infinity;
        this.cb.openLink(hit.url);
        return { kind: "pan", lastX: sx, lastY: sy, inert: true };
      }
    }

    if (box && !isLine(single)) {
      const reach = e.pointerType === "touch" ? HANDLE_HIT_TOUCH : HANDLE_HIT;
      // Touch targets overlap below a selection. Follow the nearest handle.
      const handles: { id: HandleId | "rotate"; x: number; y: number }[] = selectionHandles(box);
      if (!ed.selectedItems().some(isBoardFrame)) handles.push({ id: "rotate", ...rotateHandle(box) });
      let nearest: HandleId | "rotate" | undefined;
      let distance = reach;
      for (const h of handles) {
        const d = Math.hypot(h.x - sx, h.y - sy);
        if (d <= distance) {
          nearest = h.id;
          distance = d;
        }
      }
      if (nearest === "rotate") return this.startRotate(p);
      if (nearest) return this.startResize(nearest, p);
      const table = ed.selectedTable();
      if (table && !e.shiftKey) {
        const shown = this.renderer.measuredTable(table), touch = e.pointerType === "touch";
        const line = tableLineAt(shown, p, (touch ? LINE_HIT_TOUCH : LINE_HIT) / ed.view.zoom, (touch ? LINE_CELL_TOUCH : LINE_CELL) / ed.view.zoom);
        // Something on top of the table is picked first, as anywhere else.
        if (line && topItemAt(candidates, p, 0)?.id === table.id) {
          ed.beginTransient();
          return { kind: "tableLine", base: shown, ink: penCells(ed.interactionItems, table), line, start: p, moved: false };
        }
      }
      if (!isBoardFrame(single) && sx >= box.minX && sx <= box.maxX && sy >= box.minY && sy <= box.maxY && !e.shiftKey) {
        return this.startMove(p);
      }
    }
    const hit = topItemAt(candidates, p, tol);
    if (hit) {
      if (e.shiftKey) ed.selectWithLasso([hit.id], true);
      else if (!ed.selection.has(hit.id)) ed.selectWithLasso([hit.id]);
      return (ed.selection.size === 1 && !e.shiftKey && this.labelGesture(hit, p)) || this.startMove(p);
    }
    if (!e.shiftKey) ed.clearSelection();
    // Double-tapping an empty spot types there, once the second tap lifts without a drag.
    // The filter may be leaving something out, and locked words were meant to be edited.
    const type = isDouble && !e.shiftKey && !topItemAt(displayed, p, tol) && !wordsAt(displayed, p);
    return { kind: "lasso", points: [p.x, p.y], additive: e.shiftKey, startSX: sx, startSY: sy, rect: ed.lassoRect, type };
  }

  private edgeDrop(g: Extract<Gesture,{kind:"move"}>, e: PointerEvent) {
    if (!g.moved || g.base.size!==1 || e.altKey || !this.cb.tuck) return;
    const card = g.base.values().next().value;
    if (!card || !canTuck(card)) return;
    const {view,viewportW,viewportH} = this.editor;
    const {sx,sy}=this.local(e);
    if (sy<0 || sy>viewportH) return;
    const side = dropSide((g.start.x-view.x)*view.zoom, sx, viewportW);
    if (side) return {side,card};
  }

  /** A tap on the selected table: its buttons act on this cell. */
  private pickCell(p: Vec): void {
    const table = this.editor.selectedTable();
    const cell = table && cellAt(this.renderer.measuredTable(table), p);
    if (cell) this.editor.setTableCell({ id: table.id, ...cell });
  }

  private startMove(p: Vec): Gesture {
    const ed = this.editor;
    const base = new Map<string, Item>();
    const sel = ed.selectedItems().map(it => this.renderer.screenItem(it));
    // A line pinned at both ends only moves with its targets or by its handles.
    if (sel.length === 1 && isConnector(sel[0]) && sel[0].connector.from && sel[0].connector.to) {
      return { kind: "blockedMove", start: p, lockedFrame: false };
    }
    const moving = frameMembers(ed.items, ed.selection);
    if (sel.some(isBoardFrame) && ed.items.some(it => it.locked && moving.has(it.id))) {
      return { kind: "blockedMove", start: p, lockedFrame: true };
    }
    for (const it of ed.items) if (moving.has(it.id)) base.set(it.id, it);
    ed.beginTransient();
    const area = snapArea(visibleWorldRect(ed.view, ed.viewportW, ed.viewportH), 200 / ed.view.zoom);
    const aligned = sel.filter(it => !isLine(it) && (it.type !== "stroke" || it.groupId));
    return { kind: "move", start: p, base, moved: false, box: itemsBBox(aligned.length ? aligned : sel),
      targets: ed.alignmentGuides && aligned.length ? snapTargets(this.renderer.screenItems(ed.interactionItems), moving, area) : [] };
  }

  /** Turn the selection around its middle with the round handle under the selection box. */
  private startRotate(p: Vec): Gesture {
    const ed = this.editor;
    const sel = ed.selectedItems().map(it => this.renderer.screenItem(it));
    const one = sel.length === 1 ? sel[0] : undefined;
    const b = itemsBBox(sel);
    const pivot = isLine(one) ? { x: (one.x1 + one.x2) / 2, y: (one.y1 + one.y2) / 2 }
      : { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    const base = new Map<string, Item>();
    const ids = withContents(ed.items, ed.selection);
    for (const it of ed.items) if (ids.has(it.id)) base.set(it.id, this.renderer.screenItem(it));
    ed.beginTransient();

    return {
      kind: "rotate",
      pivot,
      start: p,
      startAngle: Math.atan2(p.y - pivot.y, p.x - pivot.x),
      base,
      baseRot: isLine(one) ? Math.atan2(one.y2 - one.y1, one.x2 - one.x1)
        : one && one.type !== "stroke" ? itemRotation(one) : null,
    };
  }

  /** (Re)start the hold-to-straighten timer from this spot. */
  private twin(g: Gesture & { kind: "draw" }, ink: StrokeItem): StrokeItem | undefined {
    if (!g.mirror) return;
    const points = mirrorInk(g.mirror, ink.points, this.editor.view.zoom);
    if (!points) return;
    // The reflected stroke may start in a different panel, or outside all panels.
    if (!g.twinBase) {
      const other = bindPanel({ ...ink, id: newId("s"), points });
      g.twinBase = captureInPanel(this.editor.interactionItems, other, { x: points[0], y: points[1] });
    }
    return { ...g.twinBase, points };
  }

  private armHold(g: Gesture & { kind: "draw" }, sx: number, sy: number): void {
    if (g.project || g.mirror) return;
    if (g.hold.timer) clearTimeout(g.hold.timer);
    g.hold.sx = sx;
    g.hold.sy = sy;
    g.hold.timer = this.editor.straighten ? setTimeout(() => this.onHold(g), HOLD_MS) : null;
  }

  /** Add ink points (screen pixels) to the stroke being drawn and show it, with the pull line for Steady lines. */
  private addInk(g: Gesture & { kind: "draw" }, add: readonly SteadyPoint[]): void {
    const ed = this.editor;
    if (add.length > 0) {
      const pts = g.stroke.points.slice();
      for (const a of add) {
        const raw = screenToWorld(ed.view, a.x, a.y);
        const w = g.project ? g.project(raw) : raw;
        pts.push(w.x, w.y, a.p);
      }
      g.stroke = { ...g.stroke, points: pts };
    }
    if (g.snapped) return;
    const pull = g.project ? undefined : this.pullLine(g);
    if (add.length > 0 || !!pull !== !!ed.live.pull || pull) ed.setLive({ stroke: g.stroke, twin: this.twin(g, g.stroke), pull });
  }

  /** The line from the ink's end to the pointer, once the ink trails by more than a few pixels. */
  private pullLine(g: Gesture & { kind: "draw" }): { from: Vec; to: Vec } | undefined {
    if (!g.steady) return undefined;
    const tip = g.steady.tip;
    const at = g.steady.pointer;
    if (Math.hypot(at.x - tip.x, at.y - tip.y) < 3) return undefined;
    const v = this.editor.view;
    return { from: screenToWorld(v, tip.x, tip.y), to: screenToWorld(v, at.x, at.y) };
  }

  /** Steady lines: keep the ink easing toward the pen while it rests, once a frame. */
  private easeSteady(g: Gesture & { kind: "draw" }): void {
    g.frame = requestAnimationFrame(() => {
      if (this.active?.gesture !== g || !g.steady) return;
      this.addInk(g, g.steady.tick(performance.now()));
      this.easeSteady(g);
    });
  }

  /** The stroke's points with the rest of the way to the pen drawn in (Steady lines), without changing the gesture. */
  private finishedPoints(g: Gesture & { kind: "draw" }): number[] {
    if (!g.steady) return g.stroke.points;
    const pts = g.stroke.points.slice();
    for (const a of g.steady.clone().finish()) {
      const raw = screenToWorld(this.editor.view, a.x, a.y);
      const w = g.project ? g.project(raw) : raw;
      pts.push(w.x, w.y, a.p);
    }
    return pts;
  }

  /** She held the pen still: if the stroke looks like a shape, show the clean shape instead. */
  private onHold(g: Gesture & { kind: "draw" }): void {
    g.hold.timer = null;
    if (this.active?.gesture !== g || g.snapped) return;
    const ed = this.editor;
    const res = straighten(this.finishedPoints(g), STRAIGHTEN_MIN_PX / ed.view.zoom);
    if (!res) return;
    const neat = straightenedItem(res, g.stroke, newId("h"));
    if (!neat) return;
    const item = neat.type === "shape" ? ed.inHand(neat) : neat;
    g.snapped = { res, item };
    ed.setLive(item.type === "shape" ? { shape: this.heldShape(item) } : { stroke: item as StrokeItem });
  }

  private heldShape(item: ShapeItem): ShapeItem {
    const ed = this.editor;
    return ed.connectOnHold ? connectShape(item, ed.interactionItems, 14 / ed.view.zoom) : item;
  }

  private startResize(handle: HandleId, start: Vec): Gesture {
    const ed = this.editor;
    const sel = ed.selectedItems().map(it => this.renderer.screenItem(it));
    const base = new Map<string, Item>();
    const ids = withContents(ed.items, ed.selection);
    for (const it of ed.items) if (ids.has(it.id)) base.set(it.id, this.renderer.screenItem(it));
    const turnedSide = handle.length === 1 && [...base.values()].some(it => itemRotation(it) !== 0);
    const box = itemsBBox(sel, turnedSide ? resizeBounds : undefined);
    const one = sel.length === 1 ? sel[0] : null;
    const wrapText = !turnedSide && (handle === "e" || handle === "w") && !(one?.type === "text" && one.tex);
    const keepRatio = (one?.type === "table" && turnedSide) || one?.type === "image" || one?.type === "pose" || one?.type === "link" ||
      (one?.type === "text" && !wrapText) || (turnedSide && base.size > 1);
    const reflow = one?.type === "note" || (one?.type === "text" && wrapText) || (one?.type === "table" && handle.length === 1 && !turnedSide);
    const table = reflow ? ed.selectedTable() : undefined;
    const ink = table && penCells(ed.interactionItems, table);
    for (const cell of ink ?? []) for (const s of cell.ink) base.delete(s.id);
    ed.beginTransient();
    return {
      kind: "resize",
      handle,
      start,
      anchor: oppositeHandle(box, handle),
      fixed: turnedSide && keepRatio
        ? { ...oppositeHandle(itemsBBox(sel), handle), minScale: minimumGroupScale(base.values()) }
        : undefined,
      box,
      base,
      ink,
      reflow,
      keepRatio,
    };
  }

  /** Wider columns can make rows shorter. The side opposite the handle stays put. */
  private resizedTable(t: TableItem, base: TableItem, g: Extract<Gesture, { kind: "resize" }>): TableItem {
    const side = g.reflow && (g.handle === "e" || g.handle === "w");
    const next = side ? this.editor.refitTable(t, base) : this.renderer.measuredTable(t);
    if (!g.reflow) return next;
    return {
      ...next,
      ...(g.handle === "w" ? { x: g.anchor.x - next.w } : {}),
      ...(g.handle === "n" ? { y: g.anchor.y - next.h } : {}),
    };
  }

  /** The pointer shows where a drag would resize a column or row of the selected table. */
  private hoverTable(e: PointerEvent): void {
    const ed = this.editor;
    const table = ed.tool === "lasso" && !ed.readOnly && !ed.editingNoteId && e.pointerType !== "touch" ? ed.selectedTable() : undefined;
    const line = table && tableLineAt(this.renderer.measuredTable(table), this.world(e), LINE_HIT / ed.view.zoom, LINE_CELL / ed.view.zoom);
    // Turned a quarter, a column's line runs across.
    const across = !!table && Math.abs(Math.sin(table.rot ?? 0)) > 0.7;
    if (line) this.el.dataset.line = (line.axis === "col") !== across ? "col" : "row";
    else delete this.el.dataset.line;
  }

  private onMove = (e: PointerEvent): void => {
    const ed = this.editor;
    this.notePen(e);
    if (e.pointerType === "touch" && this.touches.has(e.pointerId)) {
      const { sx: tx, sy: ty } = this.local(e);
      const first = this.chord?.starts.get(e.pointerId);
      if (first && Math.hypot(first.x - tx, first.y - ty) > 10) this.chord = null;
      this.touches.set(e.pointerId, { x: tx, y: ty });
      const g = this.active?.gesture;
      if (g?.kind === "pinch" && g.ids.includes(e.pointerId)) {
        const a1 = this.touches.get(g.ids[0]);
        const b1 = this.touches.get(g.ids[1]);
        if (a1 && b1) ed.setView(pinchView(g.start, g.a0, g.b0, a1, b1));
        return;
      }
    }
    if (!this.active) {
      this.hoverTable(e);
      if (ed.presenting) {
        if (e.pointerType !== "touch") this.cb.point("move", e.clientX, e.clientY);
        return;
      }
      const key = e.pointerType === "pen" ? penButton(e.button, e.buttons) : undefined;
      if (ed.tool === "smudge") {
        ed.setLive({ ...(ed.live.picture ? { picture: ed.live.picture } : {}), eraser: { at: this.world(e), radius: ed.smudgeWorldRadius() } });
      } else if (ed.tool === "eraser" || (key && ed.penControls[key] === "erase")) {
        ed.setLive({ eraser: { at: this.world(e), radius: ed.eraserWorldRadius() } });
      } else if (e.pointerType === "pen" && !e.buttons && ed.penControls.hover && !this.picker &&
                 !ed.readOnly && (ed.tool === "pen" || ed.tool === "highlighter")) {
        const width = ed.tool === "pen" ? ed.brushWorldWidth() : ed.highlighterWorldWidth();
        this.el.dataset.tip = "true";
        ed.setLive({ tip: { x: e.clientX, y: e.clientY, width: width * ed.view.zoom, color: ed.activeColor } });
      } else this.hideTip();
      return;
    }
    if (e.pointerId !== this.active.id) return;
    if (this.titleTap && Math.hypot(this.titleTap.x - e.clientX, this.titleTap.y - e.clientY) > TAP_SLOP)
      this.titleTap = undefined;
    const g = this.active.gesture;
    const { sx, sy } = this.local(e);
    switch (g.kind) {
      case "check":
        if (Math.hypot(sx - g.sx, sy - g.sy) > 8) {
          g.moved = true;
          if (ed.tool === "hand" || (e.pointerType === "touch" && !this.fingerDraws)) {
            ed.setView(panBy(ed.view, sx - g.sx, sy - g.sy));
            this.active.gesture = {kind:"pan",lastX:sx,lastY:sy};
          }
        }
        break;
      case "cover": {
        if (Math.hypot(sx - g.sx, sy - g.sy) <= (e.pointerType === "touch" ? 8 : TAP_SLOP)) break;
        const pans = ed.tool !== "lasso" || ed.presenting || ed.readOnly || (this.active.touch && !this.fingerDraws);
        this.active.gesture = (pans ? null : this.toolGesture(g.down, g.sx, g.sy)) ?? { kind: "pan", lastX: g.sx, lastY: g.sy };
        this.onMove(e);
        break;
      }
      case "point":
        this.cb.point("move", sx, sy);
        break;
      case "pan": {
        if (g.quick && Math.hypot(sx - g.lastX, sy - g.lastY) <= TAP_SLOP) break;
        g.quick = false;
        if (!g.inert) {
          ed.setView(panBy(ed.view, sx - g.lastX, sy - g.lastY));
          g.lastX = sx;
          g.lastY = sy;
        }
        break;
      }
      case "draw": {
        if (g.snapped) {
          // A straightened line or arrow keeps following the pen, so she can still aim its end.
          const { res, item } = g.snapped;
          if (res.kind !== "line" && res.kind !== "arrow") break;
          const w = screenToWorld(ed.view, sx, sy);
          if (item.type === "shape") g.snapped.item = { ...item, x2: w.x, y2: w.y };
          else if (item.type === "stroke") g.snapped.item = { ...item, points: [item.points[0], item.points[1], 0.5, w.x, w.y, 0.5] };
          const it = g.snapped.item;
          g.lastSX = sx;
          g.lastSY = sy;
          ed.setLive(it.type === "shape" ? { shape: this.heldShape(it) } : { stroke: it as StrokeItem });
          break;
        }
        // Coalesced events give every sample the digitizer reported, for smooth ink.
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        const samples = events.length > 0 ? events : [e];
        const r = this.el.getBoundingClientRect();
        const add: SteadyPoint[] = [];
        for (const ce of samples) {
          const csx = ce.clientX - r.left;
          const csy = ce.clientY - r.top;
          if (Math.hypot(csx - g.lastSX, csy - g.lastSY) < 0.75) continue;
          // Drivers can momentarily drop force during contact. Carry the last
          // pressure through that gap, even within a coalesced batch.
          if (g.stroke.pressure && ce.pressure > 0) g.lastPressure = this.pressureOf(ce);
          const p = g.lastPressure;
          if (g.steady) add.push(...g.steady.push(csx, csy, p, ce.timeStamp));
          else add.push({ x: csx, y: csy, p });
          g.lastSX = csx;
          g.lastSY = csy;
        }
        this.addInk(g, add);
        if (Math.hypot(sx - g.hold.sx, sy - g.hold.sy) > HOLD_SLOP) this.armHold(g, sx, sy);
        break;
      }
      case "erase": {
        const at = this.world(e);
        g.steps.push({ a: g.last, b: at });
        g.last = at;
        this.erase(g);
        ed.setLive({ eraser: { at, radius: g.radius } });
        break;
      }
      case "smudge": {
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        for (const ce of events.length ? events : [e]) g.points.push({ p: this.world(ce), strength: this.grip(ce) });
        g.last = this.world(e);
        this.smudge(g);
        break;
      }
      case "fill": {
        const p = this.world(e);
        g.points.push(p.x, p.y);
        // The line shows once it can't be a tap any more.
        if (isLoop(g.points, ed.view.zoom)) ed.setLive({ lasso: g.points });
        break;
      }
      case "lasso": {
        const p = this.world(e);
        if (g.rect) {
          // Rectangle select: the box from where she pressed to where the pointer is now.
          const x0 = g.points[0];
          const y0 = g.points[1];
          g.points = [x0, y0, p.x, y0, p.x, p.y, x0, p.y];
        } else g.points.push(p.x, p.y);
        ed.setLive({ lasso: g.points });
        break;
      }
      case "endpoint": {
        const p = this.world(e);
        if (!g.last && Math.hypot(p.x - g.start.x, p.y - g.start.y) * ed.view.zoom < TAP_SLOP) break;
        g.last = p;
        const s = g.base;
        const next = isConnector(s)
          ? dragEnd(s, g.end, p, ed.interactionItems, 14 / ed.view.zoom)
          : aimEnd(s, g.end, {
              x: (g.end === "from" ? s.x1 : s.x2) + (p.x - g.start.x),
              y: (g.end === "from" ? s.y1 : s.y2) + (p.y - g.start.y),
            }, e.shiftKey);
        ed.updateTransient(ed.items.map(it => it.id === g.base.id ? next : it));
        break;
      }
      case "label": {
        const p = this.world(e), zoom = ed.view.zoom;
        if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) * zoom < TAP_SLOP) break;
        g.moved = true;
        const next = slideLabel(g.base, { x: p.x + g.grab.x, y: p.y + g.grab.y }, SNAP_PX / zoom);
        ed.updateTransient(ed.items.map((it) => (it.id === g.base.id ? next : it)));
        break;
      }
      case "tableLine": {
        const p = this.world(e);
        if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) * ed.view.zoom < TAP_SLOP) break;
        this.lastTap.time = -Infinity;
        const by = alongLine(g.base, g.line, g.start, p);
        if (!g.moved && Math.abs(by) < Math.hypot(p.x - g.start.x, p.y - g.start.y) / 2) {
          // Dragged along the line, not across it: she is moving the table.
          ed.cancelTransient();
          this.active!.gesture = this.startMove(g.start);
          return this.onMove(e);
        }
        g.moved = true;
        const dragged = dragLine(g.base, g.line, by);
        const next = g.line.axis === "col" ? ed.refitTable(dragged, g.base) : this.renderer.measuredTable(dragged);
        ed.updateTransient(followCells(ed.items, g.ink, g.base, next));
        break;
      }
      case "move": {
        const p = this.world(e);
        let dx = p.x - g.start.x;
        let dy = p.y - g.start.y;
        if (!g.moved && Math.hypot(dx, dy) * ed.view.zoom < TAP_SLOP) break;
        this.lastTap.time = -Infinity; // A completed drag is never the first tap of an edit.
        g.moved = true;
        g.last = p;
        this.cb.edgeHint?.(this.edgeDrop(g,e)?.side);
        // Alignment guides: edges and middles snap to things nearby. Alt moves freely.
        if (!e.altKey && g.targets.length) {
          const b = g.box;
          const r = snapBox({ minX: b.minX + dx, minY: b.minY + dy, maxX: b.maxX + dx, maxY: b.maxY + dy }, g.targets, SNAP_PX / ed.view.zoom);
          dx += r.dx;
          dy += r.dy;
          if (r.guides.length || ed.live.guides) ed.setLive(r.guides.length ? { guides: r.guides } : {});
        } else if (ed.live.guides) ed.setLive({});
        ed.updateTransient(ed.items.map((it) => (g.base.has(it.id) ? translateItem(g.base.get(it.id)!, dx, dy) : it)));
        break;
      }
      case "rotate": {
        const p = this.world(e);
        g.last = p;
        let delta = normalizeAngle(Math.atan2(p.y - g.pivot.y, p.x - g.pivot.x) - g.startAngle);
        const deg = Math.PI / 180;
        if (e.shiftKey) {
          // Shift: steps of 15°.
          const total = (g.baseRot ?? 0) + delta;
          delta = Math.round(total / (15 * deg)) * 15 * deg - (g.baseRot ?? 0);
        } else {
          // Upright and every 45° (one item), or every quarter turn (several) pull a little.
          const stepDeg = g.baseRot !== null ? 45 : 90;
          const total = (g.baseRot ?? 0) + delta;
          const nearest = Math.round(total / (stepDeg * deg)) * stepDeg * deg;
          if (Math.abs(total - nearest) < 4 * deg) delta = nearest - (g.baseRot ?? 0);
        }
        ed.updateTransient(ed.items.map((it) => (g.base.has(it.id) ? rotateItem(g.base.get(it.id)!, g.pivot.x, g.pivot.y, delta) : it)));
        const shown = Math.round(normalizeAngle((g.baseRot ?? 0) + delta) / deg);
        ed.setLive({ angle: { sx, sy, deg: shown === -180 ? 180 : shown } });
        break;
      }
      case "resize": {
        const p = this.world(e);
        g.last = p;
        const { box, anchor, handle } = g;
        const bw = Math.max(1e-6, box.maxX - box.minX);
        const bh = Math.max(1e-6, box.maxY - box.minY);
        // Use pointer travel. The handle sits outside the artwork and can be
        // grabbed off-centre, especially with a fingertip.
        const dx = (p.x - g.start.x) / bw, dy = (p.y - g.start.y) / bh;
        let sxScale = 1 + (handle.includes("e") ? dx : handle.includes("w") ? -dx : 0);
        let syScale = 1 + (handle.includes("s") ? dy : handle.includes("n") ? -dy : 0);
        // Minimum size and no mirroring keep resize predictable.
        const minS = 8 / ed.view.zoom;
        sxScale = Math.max(minS / bw, sxScale);
        syScale = Math.max(minS / bh, syScale);
        const corner = handle.length === 2;
        if (corner && (e.shiftKey || !g.reflow)) {
          // Corners keep proportions (Shift does the same for a single note).
          const s = Math.max(sxScale, syScale);
          sxScale = syScale = s;
        } else if (g.keepRatio) {
          // Uniform scaling keeps a turned group together without shearing its contents.
          const s = handle === "e" || handle === "w" ? sxScale : syScale;
          sxScale = syScale = Math.max(s, g.fixed?.minScale ?? 0);
        }
        const selected: Item[] = [];
        let resized = ed.items.map((it) => {
          const base = g.base.get(it.id);
          if (!base) return it;
          if (g.reflow && g.base.size === 1 && base.type === "note" && (handle === "e" || handle === "w" || handle === "s" || handle === "n")) {
            const distance = handle === "e" || handle === "w" ? (sxScale - 1) * bw : (syScale - 1) * bh;
            return this.renderer.fitList(resizeNoteSide(base, handle, distance));
          }
          const scaled = scaleItem(base, anchor.x, anchor.y, sxScale, syScale, g.reflow);
          const item = scaled.type === "table" ? this.resizedTable(scaled, base as TableItem, g) : scaled.type === "text" ? this.renderer.fitText(scaled) :
            scaled.type === "note" && g.reflow ? this.renderer.fitList(scaled) : scaled;
          if (g.fixed && ed.selection.has(item.id)) selected.push(item);
          return item;
        });
        if (g.fixed && selected.length) {
          // Text layout and minimum stroke widths can shift visible bounds.
          // Compensate as a unit, including any art inside a selected panel.
          const now = oppositeHandle(itemsBBox(selected), handle);
          const tx = g.fixed.x - now.x, ty = g.fixed.y - now.y;
          if (Math.abs(tx) > 1e-6 || Math.abs(ty) > 1e-6)
            resized = resized.map(it => g.base.has(it.id) ? translateItem(it, tx, ty) : it);
        }
        if (g.ink?.length) {
          const [before] = g.base.values(), next = resized.find((it) => it.id === before.id);
          if (before.type === "table" && next?.type === "table") resized = [...followCells(resized, g.ink, before, next)];
        }
        ed.updateTransient(resized);
        break;
      }
      case "shape": {
        const p = this.world(e);
        const s = g.shape;
        if (isLine(s)) {
          g.shape = aimEnd(s, "to", p, e.shiftKey);
        } else {
          let { x, y } = p;
          if (e.shiftKey) {
            const dx = x - g.start.x, dy = y - g.start.y;
            const m = Math.max(Math.abs(dx), Math.abs(dy));
            x = g.start.x + Math.sign(dx || 1) * m;
            y = g.start.y + Math.sign(dy || 1) * m;
          }
          g.shape = { ...s, x2: x, y2: y };
        }
        ed.setLive({ shape: ed.shapeKind === "connector" ? connectShape(g.shape, ed.interactionItems, 14 / ed.view.zoom, true) : g.shape });
        break;
      }
      case "note":
      case "text":
      case "picture":
      case "pinch":
        break;
    }
  };

  /** A finger lifted. Ending a pinch leaves the other finger inert until it lifts too. */
  private releaseTouch(e: PointerEvent): boolean {
    if (e.pointerType !== "touch") return false;
    this.touches.delete(e.pointerId);
    this.inertTouches.delete(e.pointerId);
    if (e.type === "pointercancel") this.chord = null;
    if (!this.touches.size && this.chord) {
      const { starts, time } = this.chord;
      this.chord = null;
      if (starts.size === 3 && performance.now() - time <= 350 && !this.active) {
        const points = [...starts.values()];
        this.cb.quick(points.reduce((x, p) => x + p.x, 0) / 3, points.reduce((y, p) => y + p.y, 0) / 3);
        return true;
      }
    }
    const g = this.active?.gesture;
    if (g?.kind === "pinch" && g.ids.includes(e.pointerId)) {
      this.finish(false, null);
      for (const id of this.touches.keys()) this.inertTouches.add(id);
      return true;
    }
    return false;
  }

  private onUp = (e: PointerEvent) => {
    if (this.releaseTouch(e)) return;
    if (!this.active || e.pointerId !== this.active.id) return;
    // A fast lift can land beyond the last movement sample. Keep it in the same edit.
    const g = this.active.gesture;
    if (g.kind === "shape" && isLine(g.shape)) this.onMove(e);
    if (g.kind === "draw" && g.snapped) {
      const { sx, sy } = this.local(e);
      if (sx !== g.lastSX || sy !== g.lastSY) this.onMove(e);
    }
    if (g.kind === "resize" || g.kind === "endpoint" || g.kind === "rotate" ||
        (g.kind === "move" && g.base.size === 1 && isLine(g.base.values().next().value))) {
      const p = this.world(e), last = g.last ?? g.start;
      const gap = Math.hypot(p.x - last.x, p.y - last.y) * this.editor.view.zoom;
      if (g.last ? gap > 0 : gap >= TAP_SLOP) this.onMove(e);
    }
    this.finish(false, e);
  };

  private onCancel = (e: PointerEvent) => {
    if (this.releaseTouch(e)) return;
    if (!this.active || e.pointerId !== this.active.id) return;
    // System interruption should keep the pen path so far. Escape, touch
    // rejection and the beginning of a pinch deliberately discard the gesture.
    const preserve = e.pointerType === "pen" && this.active.gesture.kind === "draw";
    this.finish(!preserve, null);
  };

  private onLostCapture = (e: PointerEvent) => {
    if (this.active?.gesture.kind === "pinch") return; // pinch ends when a finger lifts
    if (!this.active || e.pointerId !== this.active.id) return;
    // Treat a lost capture like a release so no gesture can get stuck.
    this.finish(false, null);
  };

  private hideTip(): void {
    delete this.el.dataset.tip;
    if (this.editor.live.tip) this.editor.setLive({});
  }

  private onLeave = () => {
    this.hideTip();
    if (!this.active && this.editor.presenting) this.cb.point("leave", 0, 0);
    const { picture, eraser } = this.editor.live;
    if (!this.active && eraser) this.editor.setLive(picture ? { picture } : {});
  };

  /** How strongly the smudge tool takes the color along. */
  private grip(e: PointerEvent): number {
    return e.pointerType === "pen" ? 0.3 + 0.45 * this.pressureOf(e) : 0.55;
  }

  private smudge(g: SmudgeGesture): void {
    const ed = this.editor;
    if (!this.settling || this.finishing) {
      if (!g.drag) {
        ed.beginTransient();
        g.drag = new SmudgeDrag(this.renderer, ed, ed.smudgeWorldRadius());
      }
      for (const { p, strength } of g.points.splice(0)) g.drag.add(p, strength);
      ed.setLive({ eraser: { at: g.last, radius: ed.smudgeWorldRadius() }, picture: g.drag.picture });
    } else ed.setLive({ ...ed.live, eraser: { at: g.last, radius: ed.smudgeWorldRadius() } });
  }

  private erase(g: EraseGesture): void {
    const ed = this.editor;
    if (this.settling && !this.finishing) return;
    if (!g.smudges) {
      ed.beginTransient();
      g.smudges = new SmudgeEraser(this.renderer, this.renderer.pictures, g.radius, ed.eraserMode === "whole");
    }
    for (const { a, b } of g.steps.splice(0)) {
      const items = g.smudges.along(ed.items, a, b, ed.focusProtection);
      ed.updateTransient(eraseAlong(items, a, b, g.radius, ed.eraserMode, ed.focusProtection));
    }
  }

  /** Smudges are pictures, and storing one takes a moment. What she does with the same tools meanwhile follows after. */
  private settling: Promise<void> | null = null;
  private finishing = false;
  private round = 0;
  private settle(work: (current: () => boolean) => Promise<void>): void {
    const round = this.round, current = () => round === this.round;
    const next: Promise<void> = (this.settling ?? Promise.resolve()).then(async () => {
      if (!current()) return;
      this.finishing = true;
      try {
        // `work` takes up the waiting points before its first pause.
        const done = work(current);
        this.finishing = false;
        await done;
      } catch (err) {
        this.finishing = false;
        console.warn("smudge not stored", err);
        if (!current()) return;
        this.editor.cancelTransient();
        this.cb.toast?.("That couldn’t be saved, so it was undone. Check that there is free space.");
      }
    }).then(() => {
      if (this.settling !== next) return;
      this.settling = null;
      const g = this.active?.gesture;
      if (g?.kind === "smudge") this.smudge(g);
      else if (g?.kind === "erase") this.erase(g);
    });
    this.settling = next;
  }

  /** Resolves when the last smudge is on the board. */
  async settled(): Promise<void> {
    while (this.settling) await this.settling;
  }

  /** Abort the current gesture (used by Escape). */
  cancel(): void {
    if (this.settling) {
      this.round++;
      this.settling = null;
      this.editor.cancelTransient();
      this.editor.setLive({});
    }
    this.chord = null;
    this.hideTip();
    if (this.active) this.finish(true, null);
  }

  private finish(cancelled: boolean, e: PointerEvent | null) {
    const ed = this.editor;
    const act = this.active!;
    this.active = null;
    delete this.el.dataset.panning;
    const g = act.gesture;
    switch (g.kind) {
      case "draw":
        if (g.hold.timer) clearTimeout(g.hold.timer);
        if (g.frame !== undefined) cancelAnimationFrame(g.frame);
        if (!cancelled) {
          // Pointerup can be several pixels past the final move sample. A lifted
          // pen normally reports zero force, so preserve the last contact pressure.
          if (!g.snapped && e?.type === "pointerup") {
            const { sx, sy } = this.local(e);
            if (sx !== g.lastSX || sy !== g.lastSY) {
              const p = g.lastPressure;
              if (g.steady) this.addInk(g, g.steady.push(sx, sy, p, e.timeStamp));
              else this.addInk(g, [{ x: sx, y: sy, p }]);
            }
          }
          if (g.snapped) {
            const it = g.snapped.item;
            const result = it.type === "shape" ? this.heldShape(it) : it;
            ed.commit([...ed.items, captureInPanel(ed.interactionItems, result, { x: g.stroke.points[0], y: g.stroke.points[1] })], isConnector(result) ? "Connect" : "Straighten");
          } else {
            const stroke = { ...g.stroke, points: this.finishedPoints(g) };
            const twin = this.twin(g, stroke);
            ed.commit(twin ? [...ed.items, stroke, twin] : [...ed.items, stroke], twin ? "Draw with symmetry" : "Draw");
            if (!stroke.highlight) this.cb.drew?.(stroke.id);
            const mode = ed.penControls.gestures;
            if (!twin && !stroke.highlight && !ed.ruler && e?.type === "pointerup" &&
                (mode === "all" || (mode === "stylus" && e.pointerType === "pen"))) {
              this.cb.offerInkGesture?.(stroke.id);
            }
          }
        }
        ed.setLive({});
        break;
      case "erase":
        if (cancelled) {
          g.smudges?.free();
          if (g.smudges) ed.cancelTransient();
        } else if (g.smudges && !this.settling && !g.smudges.touched) ed.endTransient("Erase");
        else this.settle(async (current) => {
          this.erase(g);
          try {
            const next = await g.smudges!.finish(ed.items);
            if (!current()) return;
            ed.updateTransient(next);
            ed.endTransient("Erase");
          } finally { g.smudges!.free(); }
        });
        ed.setLive(ed.tool === "eraser" ? { eraser: { at: g.last, radius: ed.eraserWorldRadius() } } : {});
        break;
      case "smudge":
        if (cancelled) {
          g.drag?.free();
          if (g.drag) ed.cancelTransient();
          ed.setLive({});
        } else this.settle(async (current) => {
          this.smudge(g);
          try {
            const next = await g.drag!.finish(this.renderer.pictures);
            if (!current()) return;
            if (next) ed.updateTransient(next);
            ed.endTransient("Smudge");
            // The board must show the smudge before the picture over it goes away.
            ed.flushChanges();
            this.renderer.renderNow();
          } finally {
            g.drag!.free();
            if (ed.live.picture) ed.setLive({ eraser: ed.live.eraser });
          }
        });
        break;
      case "lasso": {
        ed.setLive({});
        if (cancelled) break;
        const sx = e ? this.local(e).sx : g.startSX;
        const sy = e ? this.local(e).sy : g.startSY;
        const isTap = (g.rect || g.points.length <= 6) && Math.hypot(sx - g.startSX, sy - g.startSY) < TAP_SLOP;
        if (isTap) {
          if (g.type) this.cb.addText({ x: g.points[0], y: g.points[1] });
          break;
        }
        this.lastTap.time = -Infinity; // A quick loop is never the first tap of a double-tap.
        const hits = this.renderer.screenItems(ed.interactionItems).filter(it => isPickable(it) && matchesFilter(it, ed.lassoFilter) && itemInLasso(it, g.points)).map(it => it.id);
        ed.selectWithLasso(hits, g.additive);
        break;
      }
      case "label": {
        if (cancelled || !g.moved) ed.cancelTransient();
        else ed.endTransient("Move label");
        break;
      }
      case "endpoint": {
        const current = ed.items.find(it => it.id === g.base.id);
        const collapsed = isLine(current) && !current.connector &&
          Math.hypot(current.x2 - current.x1, current.y2 - current.y1) * ed.view.zoom < 1;
        if (cancelled || collapsed || (g.last?.x === g.start.x && g.last.y === g.start.y)) ed.cancelTransient();
        else ed.endTransient(isConnector(g.base) ? "Move connector end" : "Move line end");
        break;
      }
      case "move": {
        if (ed.live.guides) ed.setLive({});
        this.cb.edgeHint?.();
        const drop = !cancelled && e && this.edgeDrop(g,e);
        if (drop) {
          // Remember the original location, not the last snapped drag position.
          ed.cancelTransient();
          this.cb.tuck?.(drop.card,drop.side);
        } else if (cancelled) ed.cancelTransient();
        else {
          ed.endTransient("Move");
          if (!g.moved) this.pickCell(g.start);
        }
        break;
      }
      case "tableLine":
        if (cancelled || !g.moved) ed.cancelTransient();
        else ed.endTransient(g.line.axis === "col" ? "Resize column" : "Resize row");
        if (!cancelled && !g.moved) this.pickCell(g.start);
        break;
      case "rotate":
        ed.setLive({});
        if (cancelled) ed.cancelTransient();
        else ed.endTransient("Turn");
        break;
      case "resize":
        if (cancelled) ed.cancelTransient();
        else ed.endTransient("Resize");
        break;
      case "shape": {
        ed.setLive({});
        if (cancelled) break;
        const s = g.shape;
        const sizePx = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) * ed.view.zoom;
        if (sizePx < 6) break;
        if (s.frame) {
          if (ed.focusFrameId) {
            this.cb.toast?.("Tap Done before adding another frame.");
            break;
          }
          const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2);
          const box = { minX: x, minY: y, maxX: Math.max(x + 120, s.x1, s.x2), maxY: Math.max(y + 80, s.y1, s.y2) };
          const frame = makeFrame(box, "Frame " + (ed.items.filter(isBoardFrame).length + 1), 0);
          ed.setTool("lasso");
          ed.commit(frameItems(ed.items, frame), "Draw frame", [frame.id]);
          break;
        }
        if (ed.shapeKind === "connector") {
          const result = connectShape(s, ed.interactionItems, 14 / ed.view.zoom, true);
          ed.setTool("lasso");
          ed.commit([...ed.items, result], "Connect", [result.id]);
          if (result.connector?.from && !result.connector.to) {
            queueMicrotask(() => this.cb.offerContinuation?.(result.id));
          }
        } else ed.commit([...ed.items, s], "Shape");
        break;
      }
      case "check": {
        if (!cancelled && !g.moved && e && ed.items.includes(g.note)) {
          const {sx, sy} = this.local(e);
          if (Math.hypot(sx-g.sx, sy-g.sy) <= 8) {
            ed.patchItem(g.note.id, () => ({ ...g.note, text: toggleCheck(g.note.text, g.line) }), "Check item");
          }
        }
        break;
      }
      case "note": {
        if (cancelled) break;
        const hit = topItemAt(this.renderer.screenItems(ed.interactionItems), g.start, 2 / ed.view.zoom);
        if (hit && hit.type === "note") {
          ed.select([hit.id]);
          this.cb.editNote(hit.id);
          break;
        }
        const w = 220 / ed.view.zoom;
        const h = 160 / ed.view.zoom;
        const note: NoteItem = {
          id: newId("n"),
          type: "note",
          x: g.start.x - 20 / ed.view.zoom,
          y: g.start.y - 20 / ed.view.zoom,
          w,
          h,
          text: "",
          color: ed.noteColor,
          fontSize: 20 / ed.view.zoom,
        };
        ed.commit([...ed.items, captureInPanel(ed.interactionItems, note, g.start)], "Add note");
        this.cb.editNote(note.id);
        break;
      }
      case "text": {
        if (cancelled) break;
        // Tapping text that is already there edits it instead of starting a new box.
        const hit = topItemAt(this.renderer.screenItems(ed.interactionItems), g.start, 4 / ed.view.zoom);
        if (hit && (hit.type === "text" || hit.type === "note" || hit.type === "table")) {
          ed.setTool("lasso");
          ed.select([hit.id]);
          this.cb.editNote(hit.id, g.start);
          break;
        }
        this.cb.addText(g.start);
        break;
      }
      case "picture":
        if (!cancelled) this.cb.placePicture(g.start);
        break;
      case "fill": {
        ed.setLive({});
        if (cancelled) break;
        const res = isLoop(g.points, ed.view.zoom)
          ? fillInside(this.renderer, ed.items, ed.interactionItems, ed.view.zoom, g.points, ed.color)
          : fillAt(this.renderer, ed.items, ed.interactionItems, ed.view, ed.viewportW, ed.viewportH, { x: g.points[0], y: g.points[1] }, ed.color);
        if ("problem" in res) this.cb.toast?.(res.problem);
        else {
          ed.commit(res.items, "Fill");
          if (res.note) this.cb.toast?.(res.note);
        }
        break;
      }
      case "cover":
        if (!cancelled) this.renderer.toggleCover(g.key);
        break;
      case "point":
        this.cb.point(cancelled ? "cancel" : "end", e?.clientX ?? 0, e?.clientY ?? 0);
        break;
      case "blockedMove":
        // Picking a protected frame or pinned line is still a valid selection.
        // Wait for a drag before explaining why it cannot move.
        if (!cancelled && e) {
          const p = this.world(e);
          if (Math.hypot(p.x - g.start.x, p.y - g.start.y) * ed.view.zoom > TAP_SLOP)
            this.cb.toast?.(g.lockedFrame ? "Unlock the contents before moving this frame." : "Choose Detach to move or rotate this connector.");
        }
        ed.emit("selection");
        break;
      case "pan":
        if (g.quick && !cancelled && e && Math.hypot(e.clientX - g.lastX, e.clientY - g.lastY) <= TAP_SLOP) {
          this.cb.quick(g.lastX, g.lastY);
        }
        // The double-tap that opened a box or cell is over: its buttons can show.
        if (g.inert && ed.editingNoteId) ed.emit("selection");
        break;
      case "pinch":
        break;
    }
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const ed = this.editor;
    const { sx, sy } = this.local(e);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? ed.viewportH : 1;
    if (wheelAction(this.wheelMode, e) === "zoom") {
      // The wheel (or Ctrl+wheel, or a touchpad pinch) zooms around the cursor.
      const factor = Math.exp(-e.deltaY * unit * 0.0025);
      ed.setView(zoomAt(ed.view, sx, sy, factor));
    } else {
      const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
      const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
      ed.setView(panBy(ed.view, -dx * unit, -dy * unit));
    }
  };
}
