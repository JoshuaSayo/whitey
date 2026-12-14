import { openAncestors } from "../model/mindmap";
// Find on the board (Ctrl+F, or the magnifier button): a small bar at the top
// where she types a word she wrote earlier. Every matching note, text box and
// handwritten line gets a soft highlighter mark; the camera glides to the current
// one and a ring pops around it so her eye lands on it. Enter / Next and
// Shift+Enter / Previous walk through the matches in reading order.

import { fitView, worldToScreen } from "../editor/camera";
import { actionForCombo, comboFromEvent } from "../model/keybinds";
import { keymap } from "./keymap";
import type { Editor } from "../editor/editor";
import type { InkIndex } from "../editor/ink-index";
import { findMatches, stepMatch, type FindMatch } from "../model/find";
import { inflate } from "../model/geometry";
import type { BBox, Item, View } from "../model/types";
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

/** How big the letters of a match are, in board units, to judge whether it can be read. */
export function matchLetterSize(m: FindMatch, items: readonly Item[]): number {
  if (m.kind === "ink") return Math.max(8, (m.bbox.maxY - m.bbox.minY) * 0.6);
  const it = items.find((i) => i.id === m.id);
  return it && (it.type === "note" || it.type === "text") ? it.fontSize : 16;
}

/** Where the camera should go to show box `b`, or null when it is already in view and readable. */
export function viewForMatch(b: BBox, fontSize: number, view: View, w: number, h: number, insets: { top: number; bottom: number }): View | null {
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
  private readonly hintText: HTMLElement;
  private readonly hintActions: HTMLElement;
  private matches: FindMatch[] = [];
  private current: string | null = null;
  /** "Not now" on the handwriting download offer hides it until Whitey restarts. */
  private offerHidden = false;
  private ping: HTMLElement | null = null;
  private pingTimer: ReturnType<typeof setTimeout> | null = null;
  private typeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly editor: Editor,
    private readonly layer: HTMLElement,
    private readonly hooks: FindHooks,
    private readonly ink: InkIndex | null = null,
  ) {
    this.bar = document.createElement("div");
    this.bar.id = "find-bar";
    this.bar.setAttribute("role", "search");
    this.bar.hidden = true;
    this.bar.innerHTML =
      `<span class="find-icon">${ICONS.search}</span>` +
      `<input type="search" placeholder="Find words on the board" aria-label="Find words in notes, text boxes and handwriting" enterkeyhint="search" autocomplete="off" spellcheck="false">` +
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
    this.hint.setAttribute("aria-live", "polite");
    this.hintText = document.createElement("span");
    this.hintActions = document.createElement("span");
    this.hintActions.className = "find-hint-actions";
    this.hint.append(this.hintText, this.hintActions);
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
      } else {
        // Her keys for Find / Next match / Previous match (Preferences > Keyboard shortcuts).
        const action = actionForCombo(keymap.current, comboFromEvent(e) ?? "");
        const typesText = !(e.ctrlKey || e.metaKey || e.altKey) && e.key.length === 1;
        if (action === "find" && !typesText) {
          e.preventDefault();
          this.field.select();
        } else if ((action === "findNext" || action === "findPrev") && !typesText) {
          e.preventDefault();
          this.step(action === "findPrev" ? -1 : 1);
        }
      }
      e.stopPropagation();
    });
    editor.onChange((kinds) => {
      if (this.bar.hidden) return;
      if (kinds.has("items")) this.refresh();
      if (kinds.has("view") || kinds.has("items")) this.placePing();
    });
    window.addEventListener("resize", () => this.placePing());
    ink?.onChange(() => {
      if (this.bar.hidden) return;
      // New handwriting was read: if she was waiting on "No matches", jump to the first one.
      const hadNone = this.matches.length === 0;
      this.refresh();
      if (hadNone && this.matches.length && !this.typeTimer && !this.editor.gliding) this.show(this.firstFromHere());
    });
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
    this.matches = findMatches(this.editor.items, q, this.ink?.readings() ?? []);
    if (this.current && !this.matches.some((m) => m.id === this.current)) this.current = null;
    if (this.matches.length === 0) this.current = null;
    const searching = q.trim().length > 0;
    this.bar.classList.toggle("none", searching && this.matches.length === 0);
    this.prevBtn.disabled = this.nextBtn.disabled = this.matches.length === 0;
    this.updateCount();
    this.markMatches();
    this.updateHint(searching);
    if (!this.current) this.removePing();
  }

  private markMatches(): void {
    if (this.matches.length === 0) return this.editor.setFound(null);
    const current = this.matches.findIndex((m) => m.id === this.current);
    this.editor.setFound({ groups: this.matches.map((m) => m.ids), current });
  }

  /** The line under the bar: why nothing was found, handwriting reading progress, or the download offer. */
  private updateHint(searching: boolean): void {
    const none = searching && this.matches.length === 0;
    const hasInk = this.editor.items.some((i) => i.type === "stroke");
    let text = "";
    const actions: [string, () => void, string?][] = [];
    const ink = this.ink;
    if (!hasInk || !ink) {
      if (none) text = "No notes or text boxes have these words.";
    } else {
      switch (ink.state) {
        case "checking":
          if (none) text = "No typed words match. Checking whether handwriting can be read…";
          break;
        case "reading":
          if (searching) text = `Reading your handwriting… ${ink.done} of ${ink.total} lines. More matches may appear.`;
          break;
        case "ready":
          if (none) text = "No notes, text boxes or handwriting have these words. Messy or joined-up writing may be read wrong, so try part of the word.";
          break;
        case "needs-download":
          if (searching && !this.offerHidden) {
            text = ink.error
              ? "The handwriting download didn't finish. Check the internet and try again."
              : `Find can read handwriting too. It needs a one-time ${(ink.status?.downloadSize ?? "20 MB").replace(" ", "\u00a0")} download from Google, then works offline.`;
            actions.push(["Download", () => void this.download(), "primary"], ["Not now", () => this.hideOffer()]);
          } else if (none) text = "No notes or text boxes have these words.";
          break;
        case "downloading":
          if (searching) text = "Downloading the handwriting reader… Find will search handwriting when it's done.";
          break;
        case "unavailable":
          if (none)
            text =
              ink.status?.reason === "no-recognizer"
                ? "No typed words match. To search handwriting, add Handwriting for English in Windows Settings > Time & language > Language & region (Language options)."
                : "No notes or text boxes have these words. Handwriting can't be searched on this device, only typed text.";
          break;
        case "error":
          if (none) text = "No typed words match. Whitey couldn't read the handwriting just now, so only typed text was searched.";
          break;
      }
    }
    this.hintText.textContent = text;
    this.hintActions.replaceChildren(
      ...actions.map(([label, on, cls]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `btn text ${cls ?? ""}`.trim();
        b.textContent = label;
        b.addEventListener("pointerdown", (e) => e.preventDefault());
        b.addEventListener("click", on);
        return b;
      }),
    );
    this.hint.classList.toggle("has-actions", actions.length > 0);
    this.hint.hidden = !text;
  }

  private async download(): Promise<void> {
    if (!this.ink) return;
    const p = this.ink.download();
    this.updateHint(this.field.value.trim().length > 0);
    try {
      await p;
    } catch {
      /* the hint shows "didn't finish" */
    }
    if (this.open) this.refresh();
  }

  private hideOffer(): void {
    this.offerHidden = true;
    this.refresh();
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
    const m = this.matches.find((x) => x.id === id);
    if (!m) return;
    const revealed = openAncestors(this.editor.items, id);
    if (revealed !== this.editor.items) this.editor.commit(revealed, "Reveal topic");
    this.current = id;
    this.updateCount();
    this.markMatches();
    this.removePing();
    const ed = this.editor;
    const target = viewForMatch(m.bbox, matchLetterSize(m, ed.items), ed.view, ed.viewportW, ed.viewportH, this.hooks.insets());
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
    const m = this.matches.find((x) => x.id === this.current);
    if (!m) return this.removePing();
    const b = m.bbox;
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
