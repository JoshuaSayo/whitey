import type { ChangeKind, Editor } from "../editor/editor";
import { deleteItems } from "../model/operations";
import { Spotlight } from "./spotlight";

interface TourContext {
  editor: Editor;
  kinds: Set<ChangeKind>;
  /** Ids of items that existed when the tour started. */
  before: ReadonlySet<string>;
}

export interface TourStep {
  id: string;
  /** Element to highlight; omitted for centered cards. */
  target?: () => Element | null;
  title: string;
  body: string;
  /** Something to try. When `done` becomes true the tour moves on by itself. */
  task?: { hint: string; done: (ctx: TourContext) => boolean };
  dim?: boolean;
  onEnter?: (editor: Editor) => void;
}

const q = (sel: string) => () => document.querySelector(sel);
const visible = (...sels: string[]) => () => {
  for (const s of sels) {
    const el = document.querySelector<HTMLElement>(s);
    if (el && el.offsetParent !== null) return el;
  }
  return null;
};
/**
 * A tool's button, or where it went: the phone dock keeps only the tools she
 * picked, so notes, text and shapes may be under + Add, and others under More.
 */
const tool = (name: string, canAdd = false) =>
  visible(`[data-tour="${name}"]`, ...(canAdd ? ['[data-tour="add"]'] : []), '[data-tour="more"]');

/** Words for a step whose tool sits under + Add or More on her phone. */
const VIA_ADD: Record<string, string> = {
  note: "Tap + Add, then Sticky note: it lands in the middle of the screen, ready to type. Double-tap a note with the lasso to edit it later.",
  text: "Tap + Add, then Text, and type. The bar under your text makes it bigger or smaller, bold, lined up in the middle, or another color, like in Canva.",
  shapes: "Tap + Add for boxes, circles, lines and arrows, then drag on the board to draw one. They help group and connect ideas.",
};
const VIA_MORE = " On your phone it's under More, the three dots.";

const added = (ctx: TourContext, type: string) =>
  ctx.editor.items.some((i) => i.type === type && !ctx.before.has(i.id));

export const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Hi! This is Whitey 🌷",
    body: "Your own whiteboard that never runs out of room. This short tour lets you try the basics. You can replay it anytime from the Help button.",
  },
  {
    id: "pen",
    target: tool("pen"),
    title: "Your pen",
    body: "Draw anywhere with your tablet pen or the mouse. With the pen, pressing harder makes thicker lines.",
    task: {
      hint: "Try it: draw a little squiggle on the board.",
      // Holding the pen still can finish the same gesture as a straightened shape.
      done: (c) => c.kinds.has("items") && (added(c, "stroke") || (c.editor.tool === "pen" && added(c, "shape"))),
    },
    onEnter: (e) => e.setTool("pen"),
  },
  {
    id: "colors",
    target: visible("#palette-inline", "#palette-compact"),
    title: "Colors and sizes",
    body: "Pick an ink color and a fine, medium or bold line here.",
    task: { hint: "Try it: tap another color, then draw again.", done: (c) => c.editor.picked !== "#26262e" && c.kinds.has("items") },
    dim: true,
  },
  {
    id: "eraser",
    target: tool("eraser"),
    title: "The eraser",
    body: "It rubs out exactly the ink it touches, like a real eraser. If your pen has an eraser end, just flip the pen over.",
    task: {
      hint: "Try it: pick the eraser and rub across part of your squiggle.",
      done: (c) => c.editor.tool === "eraser" && c.kinds.has("items"),
    },
  },
  {
    id: "undo",
    target: visible('[data-tour="undo"]'),
    title: "Oops? Undo",
    body: "Undo takes back the last thing you did, and Redo brings it back. Ctrl+Z and Ctrl+Y do the same.",
    dim: true,
  },
  {
    id: "lasso",
    target: tool("lasso"),
    title: "Select and move",
    body: "With the lasso, draw a loop around things to select them. Then drag to move them, pull a corner to resize, or use the little bar that appears to group, copy or delete.",
    task: { hint: "Try it: pick the lasso and draw a loop around your drawing.", done: (c) => c.editor.selection.size > 0 },
  },
  {
    id: "layers",
    target: visible('[data-tour="layers"]', '[data-tour="menu"]'),
    title: "Layers, like in Canva",
    body: "This shows everything on your board as a list, top first. Tap a layer to select it, drag it up or down to move it in front or behind, and group things from there too.",
    dim: true,
  },
  {
    id: "note",
    target: tool("note", true),
    title: "Sticky notes",
    body: "Pick the sticky note, then click where you want it and type. Double-tap a note with the lasso to edit it later.",
    task: { hint: "Try it: add a note, write something, then tap outside it.", done: (c) => added(c, "note") && !c.editor.editingNoteId },
  },
  {
    id: "text",
    target: tool("text", true),
    title: "Text boxes",
    body: "Pick Text, then tap where you want to type. The bar above your text makes it bigger or smaller, bold, lined up in the middle, or another color, like in Canva.",
    task: { hint: "Try it: add a text box, type a word, then tap outside it.", done: (c) => added(c, "text") && !c.editor.editingNoteId },
  },
  {
    id: "shapes",
    target: tool("shape", true),
    title: "Shapes for organizing",
    body: "Boxes, circles, lines and arrows help group and connect ideas. Click this button again to choose another shape, or to give boxes a soft fill.",
    dim: true,
  },
  {
    id: "move",
    target: q(".zoom-box"),
    title: "Moving around",
    body: "Scroll with the mouse wheel, or hold Space and drag, to move across the board. Hold Ctrl and scroll to zoom. The corners button fits everything back into view.",
    dim: true,
  },
  {
    id: "spots",
    target: visible('[data-tour="spots"]'),
    title: "Spots: saved places",
    body: "Save places on your board, like a chapter or a character page, and fly back to them in one tap. They're the slides when you present, too.",
    dim: true,
  },
  {
    id: "pin",
    target: q(".pin-btn"),
    title: "Keep it on top",
    body: "The pin keeps Whitey above your other windows, so your notes stay in sight while you work in other apps. Click it again to unpin.",
    dim: true,
  },
  {
    id: "help",
    target: visible('[data-tour="help"]', '[data-tour="menu"]'),
    title: "Forgot something?",
    body: "The Help guide explains everything in short steps, and can show you where each button is. Everything you draw is saved by itself.",
    dim: true,
  },
  {
    id: "done",
    title: "You're all set! ✨",
    body: "Enjoy your whiteboard.",
  },
];

/** Touch wording for the Android app, which has no window to pin. */
const TOUCH_BODY: Record<string, string> = {
  pen: "Draw anywhere with your finger or a stylus. With a pen like the S Pen, pressing harder makes thicker lines.",
  undo: "Undo takes back the last thing you did, and Redo brings it back.",
  note: "Pick the sticky note, then tap where you want it and type. Double-tap a note with the lasso to edit it later.",
  shapes: "Boxes, circles, lines and arrows help group and connect ideas. Tap this button again to choose another shape, or to give boxes a soft fill.",
  move: "Pinch with two fingers to zoom, and drag with two fingers to move across the board. The corners button fits everything back into view.",
};

export function tourStepsFor(mobile: boolean): TourStep[] {
  if (!mobile) return TOUR_STEPS;
  return TOUR_STEPS.filter((s) => s.id !== "pin").map((s) => (TOUCH_BODY[s.id] ? { ...s, body: TOUCH_BODY[s.id] } : s));
}

/** Space between a highlighted control and the card, so the pulsing ring never touches it. */
const RING_GAP = 24;

/** First-run guided tour with try-it steps. */
export class Tour {
  private card: HTMLDivElement;
  private spotlight: Spotlight;
  private index = 0;
  private before: Set<string> = new Set();
  private unsubscribe: (() => void) | null = null;
  private advanceTimer: ReturnType<typeof setTimeout> | null = null;
  active = false;

  constructor(
    private readonly editor: Editor,
    layer: HTMLElement,
    private readonly onFinish: (completed: boolean) => void,
    private readonly steps: TourStep[] = TOUR_STEPS,
  ) {
    this.spotlight = new Spotlight(layer);
    this.card = document.createElement("div");
    this.card.className = "tour-card";
    this.card.setAttribute("role", "dialog");
    this.card.setAttribute("aria-label", "Welcome tour");
    this.card.hidden = true;
    layer.append(this.card);
    window.addEventListener("resize", () => this.active && this.position(true));
  }

  start(): void {
    this.active = true;
    this.index = 0;
    this.before = new Set(this.editor.items.map((i) => i.id));
    this.unsubscribe?.();
    this.unsubscribe = this.editor.onChange((kinds) => this.check(kinds));
    this.render();
  }

  /** Close the tour. `completed` is false when she skipped it. */
  end(completed: boolean): void {
    if (!this.active) return;
    this.active = false;
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.advanceTimer) clearTimeout(this.advanceTimer);
    this.card.hidden = true;
    this.spotlight.hide();
    this.onFinish(completed);
  }

  next(): void {
    if (this.index >= this.steps.length - 1) {
      this.end(true);
      return;
    }
    this.index++;
    this.render();
  }

  back(): void {
    if (this.index === 0) return;
    this.index--;
    this.render();
  }

  get stepId(): string {
    return this.steps[this.index]?.id ?? "";
  }

  private practiceIds(): Set<string> {
    return new Set(this.editor.items.filter((i) => !this.before.has(i.id)).map((i) => i.id));
  }

  private check(kinds: Set<ChangeKind>): void {
    const step = this.steps[this.index];
    if (!this.active || !step.task || this.advanceTimer) return;
    if (!step.task.done({ editor: this.editor, kinds, before: this.before })) return;
    const hint = this.card.querySelector(".tour-task");
    hint?.classList.add("done");
    if (hint) hint.textContent = "Nice! ✓";
    this.advanceTimer = setTimeout(() => {
      this.advanceTimer = null;
      if (this.active && this.steps[this.index] === step) this.next();
    }, 900);
  }

  private render(): void {
    const step = this.steps[this.index];
    if (this.advanceTimer) clearTimeout(this.advanceTimer);
    this.advanceTimer = null;
    step.onEnter?.(this.editor);
    const first = this.index === 0;
    const last = this.index === this.steps.length - 1;
    const c = this.card;
    c.replaceChildren();
    c.dataset.step = step.id;
    c.classList.toggle("centered", !step.target);

    const h = document.createElement("h3");
    h.textContent = step.title;
    const p = document.createElement("p");
    const via = (step.target?.() as HTMLElement | null)?.dataset?.tour;
    p.textContent = via === "add" && VIA_ADD[step.id] ? VIA_ADD[step.id] : via === "more" ? step.body + VIA_MORE : step.body;
    c.append(h, p);
    if (step.task) {
      const t = document.createElement("div");
      t.className = "tour-task";
      t.textContent = step.task.hint;
      c.append(t);
    }

    const practice = last ? this.practiceIds() : new Set<string>();
    if (last && practice.size > 0) {
      const keep = document.createElement("p");
      keep.className = "tour-small";
      keep.textContent = "Keep your practice drawings, or clear them for a fresh start? (You can undo this.)";
      c.append(keep);
    }

    const foot = document.createElement("div");
    foot.className = "tour-foot";
    const dots = document.createElement("div");
    dots.className = "tour-dots";
    dots.setAttribute("aria-label", `Step ${this.index + 1} of ${this.steps.length}`);
    for (let i = 0; i < this.steps.length; i++) {
      const d = document.createElement("span");
      if (i === this.index) d.className = "on";
      dots.append(d);
    }
    const btns = document.createElement("div");
    btns.className = "tour-btns";
    const mk = (label: string, cls: string, fn: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = cls;
      b.textContent = label;
      b.addEventListener("click", fn);
      btns.append(b);
      return b;
    };
    if (first) {
      mk("Skip", "tour-link", () => this.end(false));
      mk("Show me around", "tour-primary", () => this.next());
    } else if (last) {
      if (practice.size > 0) {
        mk("Clear them", "tour-secondary", () => {
          this.editor.commit(deleteItems(this.editor.items, practice), "Clear practice", []);
          this.end(true);
        });
        mk("Keep them", "tour-primary", () => this.end(true));
      } else mk("Start drawing", "tour-primary", () => this.end(true));
    } else {
      mk("Skip tour", "tour-link", () => this.end(false));
      mk("Back", "tour-secondary", () => this.back());
      mk(step.task ? "Next" : "Next", "tour-primary", () => this.next());
    }
    // Dots get their own row so the buttons always fit inside the card,
    // whatever the number of steps or the font width.
    foot.append(btns);
    c.append(dots, foot);
    c.hidden = false;

    this.position();
    // Keep keyboard focus where it was (the board); the card is reachable with Tab.
  }

  private position(resized = false): void {
    const c = this.card;
    const step = this.steps[this.index];
    const target = step.target?.() ?? null;
    // A resize can switch a button to its compact counterpart. Move the ring with the card.
    this.spotlight.show(target, { dim: step.dim, snap: resized });
    const cw = c.offsetWidth;
    const ch = c.offsetHeight;
    if (!target) {
      c.style.left = `${Math.max(12, (window.innerWidth - cw) / 2)}px`;
      c.style.top = `${Math.max(80, (window.innerHeight - ch) / 2 - 40)}px`;
      return;
    }
    const r = target.getBoundingClientRect();
    // Clear the highlight ring (6px padding, 3px border, up to 12px pulse) and,
    // for toolbar buttons, the whole toolbar, which wraps to two rows in a narrow window.
    const tb = target.closest("#toolbar");
    const bar = tb && getComputedStyle(tb).display !== "contents" ? tb.getBoundingClientRect() : undefined;
    const pos = document.documentElement.dataset.toolbarPos;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = Math.min(Math.max(12, r.left + r.width / 2 - cw / 2), vw - cw - 12);
    let top: number;
    if (bar && (pos === "left" || pos === "right")) {
      // A toolbar down the side: the card sits beside it, level with the button.
      left = pos === "left" ? Math.min(bar.right + RING_GAP, vw - cw - 12) : Math.max(12, bar.left - RING_GAP - cw);
      top = Math.min(Math.max(12, r.top + r.height / 2 - ch / 2), vh - ch - 12);
    } else if (bar && pos === "bottom") {
      top = Math.max(12, Math.min(r.top - RING_GAP, bar.top - 12) - ch);
    } else {
      top = Math.max(r.bottom + RING_GAP, bar ? bar.bottom + 12 : 0);
      if (top + ch > vh - 12) top = Math.max(12, r.top - ch - RING_GAP);
    }
    c.style.left = `${left}px`;
    c.style.top = `${top}px`;
  }
}
