// Find on the board (Ctrl+F, or the magnifier button): a small bar at the top
// where she types a word she wrote earlier. Every matching note and text box gets
// a soft highlighter mark; the camera glides to the current one and a ring pops
// around it so her eye lands on it. Enter / Next and Shift+Enter / Previous walk
// through the matches in reading order.

import { fitView, worldToScreen } from "../editor/camera";
import type { Editor } from "../editor/editor";
import { findMatches, stepMatch, type FindMatch } from "../model/find";
import { inflate, itemBBox } from "../model/geometry";
import type { Item, View } from "../model/types";
import { ICONS } from "./icons";

/** Text smaller than this on screen is zoomed in on so it can be read. */
const READABLE_PX = 15;
/** Never zoom in further than this when showing a match. */
const MAX_FIND_ZOOM = 2.5;

export interface FindHooks {
  /** Close menus, the Layers panel and the help guide before the bar opens. */
  onOpen(): void;
  /** Top and bottom space taken by toolbars, so a match is never shown under them. */
  insets(): { top: number; bottom: number };
}

/** Where the camera should go to show `it`, or null when it is already in view and readable. */
export function viewForMatch(it: Item, view: View, w: number, h: number, insets: { top: number; bottom: number }): View | null {
  const b = itemBBox(it);
  const fontSize = it.type === "note" || it.type === "text" ? it.fontSize : 16;
  const a = worldToScreen(view, b.minX, b.minY);
  const c = worldToScreen(view, b.maxX, b.maxY);
  const inView = a.x >= 16 && a.y >= insets.top + 8 && c.x <= w - 16 && c.y <= h - insets.bottom - 8;
  const readable = fontSize * view.zoom >= READABLE_PX;
  if (inView && readable) return null;
  const usableH = Math.max(120, h - insets.top - insets.bottom);
  // Fit the item with room around it, at a zoom where its text is readable but not huge.
  const fit = fitView(inflate(b, 24), w, usableH, 40, MAX_FIND_ZOOM);
  const zoom = Math.min(fit.zoom, Math.max(view.zoom, READABLE_PX / fontSize, 0.6));
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return { zoom, x: cx - w / 2 / zoom, y: cy - (insets.top + usableH / 2) / zoom };
}

export class FindBar {
  private readonly bar: HTMLElement;
  private readonly field: HTMLInputElement;
  private readonly count: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly prevBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private matches: FindMatch[] = [];
  private current: string | null = null;
  private ping: HTMLElement | null = null;
  private pingTimer: ReturnType<typeof setTimeout> | null = null;
  private typeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly editor: Editor,
    private readonly layer: HTMLElement,
    private readonly hooks: FindHooks,
  ) {
    this.bar = document.createElement("div");
    this.bar.id = "find-bar";
    this.bar.setAttribute("role", "search");
    this.bar.hidden = true;
    this.bar.innerHTML =
      `<span class="find-icon">${ICONS.search}</span>` +
      `<input type="search" placeholder="Find words in notes and text" aria-label="Find words in notes and text boxes" enterkeyhint="search" autocomplete="off" spellcheck="false">` +
      `<span class="find-count" aria-live="polite"></span>`;
    this.field = this.bar.querySelector("input")!;
    this.count = this.bar.querySelector(".find-count")!;
    const mk = (icon: keyof typeof ICONS, label: string, key: string, on: () => void, cls = "") => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `btn ${cls}`.trim();
      b.innerHTML = ICONS[icon];
      b.dataset.tip = label;
      b.dataset.key = key;
      b.setAttribute("aria-label", label);
      // Keep the keyboard on the field (and the phone keyboard up) when a button is tapped.
      b.addEventListener("pointerdown", (e) => e.preventDefault());
      b.addEventListener("click", on);
      return b;
    };
    this.prevBtn = mk("up", "Previous match", "Shift+Enter", () => this.step(-1));
    this.nextBtn = mk("down", "Next match", "Enter", () => this.step(1));
    const close = mk("close", "Close find", "Esc", () => this.close(), "find-close");
    this.bar.append(this.prevBtn, this.nextBtn, close);
    this.hint = document.createElement("div");
    this.hint.className = "find-hint";
    this.hint.hidden = true;
    document.getElementById("app")!.append(this.bar, this.hint);

    this.field.addEventListener("input", () => {
      this.refresh();
      // Glide once she pauses, not on every letter.
      if (this.typeTimer) clearTimeout(this.typeTimer);
      this.typeTimer = setTimeout(() => this.show(this.firstFromHere()), 260);
    });
    this.field.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (this.typeTimer) {
          clearTimeout(this.typeTimer);
          this.typeTimer = null;
          if (!this.current) return this.show(this.firstFromHere());
        }
        this.step(e.shiftKey ? -1 : 1);
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.close();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        this.field.select();
      } else if (e.key === "F3") {
        e.preventDefault();
        this.step(e.shiftKey ? -1 : 1);
      }
      e.stopPropagation();
    });
    editor.onChange((kinds) => {
      if (this.bar.hidden) return;
      if (kinds.has("items")) this.refresh();
      if (kinds.has("view") || kinds.has("items")) this.placePing();
    });
    window.addEventListener("resize", () => this.placePing());
  }

  get open(): boolean {
    return !this.bar.hidden;
  }

  /** Open the bar (or, if it is open, select what she typed), and focus the field. */
  openBar(): void {
    if (!this.open) {
      this.hooks.onOpen();
      const top = this.hooks.insets().top;
      this.bar.style.top = `${top}px`;
      this.hint.style.top = `${top + 56}px`;
      this.bar.hidden = false;
      if (this.field.value) this.refresh();
    }
    this.field.focus();
    this.field.select();
  }

  close(): void {
    if (!this.open) return;
    this.bar.hidden = true;
    this.hint.hidden = true;
    this.current = null;
    this.matches = [];
    this.removePing();
    if (this.typeTimer) clearTimeout(this.typeTimer);
    this.editor.setFound(null);
    this.field.blur();
  }

  /** F3 / Shift+F3 from the board. */
  step(dir: 1 | -1): void {
    if (!this.open) return this.openBar();
    const i = stepMatch(this.matches, this.current, dir);
    if (i >= 0) this.show(this.matches[i].id);
  }

  private refresh(): void {
    const q = this.field.value;
    this.matches = findMatches(this.editor.items, q);
    if (this.current && !this.matches.some((m) => m.id === this.current)) this.current = null;
    if (this.matches.length === 0) this.current = null;
    const searching = q.trim().length > 0;
    this.bar.classList.toggle("none", searching && this.matches.length === 0);
    this.prevBtn.disabled = this.nextBtn.disabled = this.matches.length === 0;
    this.updateCount();
    this.editor.setFound(this.matches.length ? { ids: this.matches.map((m) => m.id), current: this.current } : null);
    if (searching && this.matches.length === 0) {
      const hasInk = this.editor.items.some((i) => i.type === "stroke");
      this.hint.textContent = hasInk
        ? "No notes or text boxes have these words. Handwriting can't be searched, only typed text."
        : "No notes or text boxes have these words.";
      this.hint.hidden = false;
    } else this.hint.hidden = true;
    if (!this.current) this.removePing();
  }

  private updateCount(): void {
    const n = this.matches.length;
    if (!this.field.value.trim()) this.count.textContent = "";
    else if (n === 0) this.count.textContent = "No matches";
    else {
      const i = this.matches.findIndex((m) => m.id === this.current);
      this.count.textContent = i >= 0 ? `${i + 1} of ${n}` : n === 1 ? "1 match" : `${n} matches`;
    }
  }

  /** The match she was on if it still matches, else the first in reading order. */
  private firstFromHere(): string | null {
    if (this.matches.length === 0) return null;
    return this.current ?? this.matches[0].id;
  }

  /** Make `id` the current match: glide to it if needed, then ping it. */
  private show(id: string | null): void {
    this.typeTimer = null;
    if (!id) return;
    const it = this.editor.items.find((i) => i.id === id);
    if (!it) return;
    this.current = id;
    this.updateCount();
    this.editor.setFound({ ids: this.matches.map((m) => m.id), current: id });
    this.removePing();
    const ed = this.editor;
    const target = viewForMatch(it, ed.view, ed.viewportW, ed.viewportH, this.hooks.insets());
    if (target) ed.glideTo(target, 560, () => this.startPing());
    else this.startPing();
  }

  // ----- the "found it" ring ---------------------------------------------------

  private startPing(): void {
    this.removePing();
    const p = document.createElement("div");
    p.className = "find-ping";
    p.innerHTML = `<span></span><span></span>`;
    this.layer.append(p);
    this.ping = p;
    this.placePing();
    // Restart the CSS animation for each new match.
    void p.offsetWidth;
    p.classList.add("go");
    this.pingTimer = setTimeout(() => this.removePing(), 2200);
  }

  private placePing(): void {
    if (!this.ping || !this.current) return;
    const it = this.editor.items.find((i) => i.id === this.current);
    if (!it) return this.removePing();
    const b = itemBBox(it);
    const v = this.editor.view;
    const a = worldToScreen(v, b.minX, b.minY);
    const c = worldToScreen(v, b.maxX, b.maxY);
    const pad = 8;
    Object.assign(this.ping.style, {
      left: `${a.x - pad}px`,
      top: `${a.y - pad}px`,
      width: `${c.x - a.x + pad * 2}px`,
      height: `${c.y - a.y + pad * 2}px`,
    });
  }

  private removePing(): void {
    if (this.pingTimer) clearTimeout(this.pingTimer);
    this.pingTimer = null;
    this.ping?.remove();
    this.ping = null;
  }
}
