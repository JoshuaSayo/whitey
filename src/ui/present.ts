import { frameSlides } from "../model/board-frames";
import type { Spot } from "../model/types";
// Present (F5): the toolbar, status bar and panels go away, the window fills the
// screen, and if the board has Spots they become the slides: arrow keys or the
// small bar at the bottom glide from one spot to the next. Esc ends it and puts
// the view back where it was. Pointing effects are temporary screen overlays.

import { PointerEffects } from "./pointer-effects";
import type { Editor } from "../editor/editor";
import { comboFromEvent } from "../model/keybinds";
import { keymap } from "./keymap";
import { currentSpotIndex, viewForSpot } from "../model/spots";
import type { View } from "../model/types";
import { ICONS } from "./icons";

export interface PresentHooks {
  /** Close the tour, help, find, Layers and menus before presenting. */
  clearPanels(): void;
  cancelInput(): void;
  setFullscreen(on: boolean): void;
}

const IDLE_MS = 2500;

export class Presenter {
  active = false;
  readonly effects = new PointerEffects();
  private bar: HTMLElement;
  private label: HTMLElement;
  private prevBtn: HTMLButtonElement;
  private nextBtn: HTMLButtonElement;
  private before: View | null = null;
  private index = -1;
  private slides: readonly Spot[] = [];
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private startTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly editor: Editor,
    private readonly hooks: PresentHooks,
  ) {
    this.bar = document.createElement("div");
    this.bar.id = "present-bar";
    this.bar.hidden = true;
    this.bar.setAttribute("role", "toolbar");
    this.bar.setAttribute("aria-label", "Presenting");
    const mk = (cls: string, html: string, label: string, run: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `present-btn ${cls}`;
      b.innerHTML = html;
      b.setAttribute("aria-label", label);
      b.addEventListener("click", run);
      return b;
    };
    this.prevBtn = mk("prev", `${ICONS.left}<span>Back</span>`, "Previous spot", () => this.step(-1));
    this.nextBtn = mk("next", `<span>Next</span>${ICONS.right}`, "Next spot", () => this.step(1));
    this.label = document.createElement("span");
    this.label.className = "present-label";
    const exit = mk("exit", `${ICONS.close}<span>Exit</span>`, "Stop presenting (Esc)", () => this.stop());
    this.bar.append(this.prevBtn, this.label, this.nextBtn, this.effects.select, exit);
    this.effects.select.addEventListener("change", () => {
      this.effects.select.blur();
      this.wake();
    });
    this.bar.addEventListener("focusin", () => this.wake());
    this.bar.addEventListener("pointerdown", (e) => e.stopPropagation());
    document.body.append(this.bar);

    // Keys while presenting come first, before the normal shortcuts.
    window.addEventListener(
      "keydown",
      (e) => {
        if (!this.active) return;
        const k = e.key;
        if (e.target === this.effects.select && k !== "Escape" && k !== "F5") return;
        if (e.target instanceof HTMLButtonElement && (k === " " || k === "Enter")) return;
        let handled = true;
        if (k === "Escape") this.stop();
        else if (k === "ArrowRight" || k === "ArrowDown" || k === "PageDown" || k === "Enter") this.step(1);
        else if (k === "ArrowLeft" || k === "ArrowUp" || k === "PageUp") this.step(-1);
        else if (k === "Home") this.go(0);
        else if (k === "End") this.go(this.slides.length - 1);
        else if (keymap.current.present?.includes(comboFromEvent(e) ?? "")) this.stop();
        else handled = false;
        if (handled) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.wake();
        }
      },
      true,
    );
    window.addEventListener("pointermove", () => this.active && this.wake(), true);
    window.addEventListener("pointerdown", () => this.active && this.wake(), true);
    editor.onChange((kinds) => {
      if (this.active && (kinds.has("view") || kinds.has("board"))) this.refresh();
    });
  }

  toggle(): void {
    if (this.active) this.stop();
    else this.start();
  }

  start(frameId?: string): void {
    if (this.active) return;
    const ed = this.editor;
    this.hooks.clearPanels();
    ed.clearSelection();
    ed.setLive({});
    this.effects.set("pan");
    this.before = ed.view;
    this.index = -1;
    const useFrames = !!frameId || !ed.spots.length;
    this.slides = useFrames ? frameSlides(ed.items,ed.viewportW,ed.viewportH) : ed.spots;
    this.active = true;
    ed.presenting = true;
    document.documentElement.dataset.presenting = "true";
    this.bar.hidden = false;
    this.hooks.setFullscreen(true);
    // Full screen changes the window size; go to the first spot once it has settled.
    this.startTimer = setTimeout(() => {
      this.startTimer = null;
      if (!this.active) return;
      if (useFrames) this.slides = frameSlides(ed.items,ed.viewportW,ed.viewportH);
      if (this.slides.length) this.go(Math.max(0,this.slides.findIndex(s=>s.id===frameId)));
      else ed.fitToContent();
    }, 80);
    this.refresh();
    this.wake();
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.editor.presenting = false;
    this.effects.stop();
    this.hooks.cancelInput();
    if (this.startTimer) clearTimeout(this.startTimer);
    this.startTimer = null;
    delete document.documentElement.dataset.presenting;
    this.bar.hidden = true;
    this.bar.classList.remove("idle");
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.hooks.setFullscreen(false);
    const back = this.before;
    this.before = null;
    if (back) setTimeout(() => this.editor.setView(back), 80);
  }

  /** Next (+1) or previous (-1) spot. Without spots, the arrows do nothing. */
  step(dir: 1 | -1): void {
    const n = this.slides.length;
    if (!n) return;
    const from = this.index >= 0 ? this.index : dir === 1 ? -1 : n;
    this.go(Math.max(0, Math.min(n - 1, from + dir)));
  }

  go(i: number): void {
    const ed = this.editor;
    if (this.startTimer) clearTimeout(this.startTimer);
    this.startTimer = null;
    const spot = this.slides[i];
    if (!spot) return;
    this.effects.clear();
    this.index = i;
    ed.glideTo(viewForSpot(spot, ed.viewportW, ed.viewportH), 650);
    this.refresh();
  }

  private refresh(): void {
    const ed = this.editor;
    const n = this.slides.length;
    if (!ed.gliding) {
      const at = currentSpotIndex(this.slides, ed.view, ed.viewportW, ed.viewportH);
      if (at >= 0) this.index = at;
    }
    this.prevBtn.hidden = this.nextBtn.hidden = n === 0;
    if (n === 0) this.label.textContent = "Presenting · Esc to stop";
    else {
      const i = Math.max(0, this.index);
      this.label.textContent = `${i + 1} / ${n} · ${this.slides[i].name}`;
      this.prevBtn.disabled = i <= 0;
      this.nextBtn.disabled = i >= n - 1;
    }
  }

  /** Show the bar, then fade it out when the mouse rests. */
  private wake(): void {
    this.bar.classList.remove("idle");
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (document.activeElement !== this.effects.select) this.bar.classList.add("idle");
    }, IDLE_MS);
  }
}
