import { openAncestors } from "../model/mindmap";
// Find on the board (Ctrl+F, or the magnifier button): a small bar at the top
// where she types a word she wrote earlier. Every matching note, text box and
// handwritten line gets a soft highlighter mark; the camera glides to the current
// one and a ring pops around it so her eye lands on it. Enter / Next and
// Shift+Enter / Previous walk through the matches in reading order.

import { clampZoom, fitView, worldToScreen } from "../editor/camera";
import { actionForCombo, comboFromEvent } from "../model/keybinds";
import { keymap } from "./keymap";
import type { Editor, Tool } from "../editor/editor";
import type { InkIndex } from "../editor/ink-index";
import { noteLayout } from "../render/renderer";
import "./unchecked.css";
import { findMatches, stepMatch, uncheckedMatches, type FindMatch, type UncheckedMatch } from "../model/find";
import { boardDates, startOfDay, type DateMatch } from "../model/dates";
import { inflate } from "../model/geometry";
import { normalizeForFind } from "../model/find";
import { reminderFor, type Reminder } from "../model/reminders";
import type { BBox, Item, View } from "../model/types";
import { dayFirst, momentName, whenIs } from "./date-words";
import { ICONS } from "./icons";
import type { Reminders } from "./reminders";

/** Text smaller than this on screen is zoomed in on so it can be read. */
const READABLE_PX = 15;
/** Never zoom in further than this when showing a match. */
const MAX_FIND_ZOOM = 2.5;

export interface FindHooks {
  openBoards(query: string, tasks: boolean): void;
  /** Close menus, the Layers panel and the help guide before the bar opens. */
  onOpen(): void;
  /** Top and bottom space taken by toolbars, so a match is never shown under them. */
  insets(): { top: number; bottom: number };
}

/** How big the letters of a match are, in board units, to judge whether it can be read. */
export function matchLetterSize(m: FindMatch, items: readonly Item[]): number {
  if (m.kind === "ink") return Math.max(8, (m.bbox.maxY - m.bbox.minY) * 0.6);
  const it = items.find((i) => i.id === (m.kind === "table" ? m.ids[0] : m.id));
  return it && (it.type === "note" || it.type === "table" || it.type === "text") ? it.fontSize : 16;
}

/** Where the camera should go to show box `b`, or null when it is already in view and readable. */
export function viewForMatch(b: BBox, fontSize: number, view: View, w: number, h: number, insets: { top: number; bottom: number }): View | null {
  const a = worldToScreen(view, b.minX, b.minY);
  const c = worldToScreen(view, b.maxX, b.maxY);
  const inView = a.x >= 16 && a.y >= insets.top + 8 && c.x <= w - 16 && c.y <= h - insets.bottom - 8;
  const readable = fontSize * view.zoom >= READABLE_PX;
  if (inView && readable) return null;
  const usableH = Math.max(1, h - insets.top - insets.bottom);
  // On a phone the keyboard can leave less space than the usual margins.
  const padding = usableH / 16;
  const fit = fitView(inflate(b, Math.min(24, padding)), w, usableH, Math.min(40, padding), MAX_FIND_ZOOM);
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
  private readonly filter: HTMLButtonElement;
  private readonly panel = document.createElement("div");
  private readonly tip = document.createElement("span");
  private readonly list = document.createElement("div");
  private readonly back = document.createElement("button");
  private readonly measure = document.createElement("canvas").getContext("2d")!;
  private readonly dateFilter: HTMLButtonElement;
  private tasks: UncheckedMatch[] | null = null;
  private dates: DateMatch[] | null = null;
  private previousTool?: Tool;
  private previousView?: View;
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
    private readonly ink: InkIndex | null,
    private readonly reminders: Reminders,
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
    const mkList = (label: string, on: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn find-unchecked";
      b.textContent = label;
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("pointerdown", e => e.preventDefault());
      b.addEventListener("click", on);
      return b;
    };
    this.filter = mkList("Unchecked", () => this.setList(this.listed === "unchecked" ? null : "unchecked"));
    this.dateFilter = mkList("Dates", () => {
      if (this.listed === "dates") return this.setList(null);
      this.field.value = ""; // The words she looked for before rarely stand beside a date.
      this.setList("dates");
    });
    this.panel.className = "find-tasks";
    this.panel.hidden = true;
    const header = document.createElement("header");
    this.tip.setAttribute("aria-live", "polite");
    this.back.type = "button";
    this.back.textContent = "Back to last view";
    this.back.hidden = true;
    this.back.addEventListener("click", () => this.goBack());
    header.append(this.tip, this.back);
    this.list.className = "find-task-list";
    this.panel.append(header, this.list);
    const scope = document.createElement("button");
    scope.type = "button";
    scope.className = "btn find-unchecked find-boards";
    scope.textContent = "Open boards";
    scope.title = "Find across open boards";
    scope.onclick = () => {
      const query = this.field.value, tasks = this.listed === "unchecked";
      this.close();
      this.hooks.openBoards(query, tasks);
    };
    const lists = document.createElement("div");
    lists.className = "find-lists";
    lists.append(this.filter, this.dateFilter, scope);
    this.bar.append(lists, this.prevBtn, this.nextBtn, close, this.panel);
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
      if (this.listed) return; // Filter the list without moving the board until she chooses a line.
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
      if (kinds.has("load") && this.listed) return this.close();
      if (kinds.has("tool") && this.editor.tool !== "hand") this.previousTool = undefined;
      if (kinds.has("items")) this.refresh();
      if (kinds.has("view") || kinds.has("items")) this.placePing();
    });
    window.addEventListener("resize", () => {
      if (this.open) this.position();
      this.placePing();
      // Android resizes the board after the tapped result blurs its keyboard.
      // Re-aim only while visiting a line. A later pan or Back wins.
      const id = this.current;
      if (!id || (!this.editor.gliding && !this.ping)) return;
      requestAnimationFrame(() => {
        if (id !== this.current || !this.open || (!this.editor.gliding && !this.ping)) return;
        if (!this.tasks) {
          const match = this.matches.find(m => m.id === id);
          if (match) this.aimAtMatch(match, 120);
          return;
        }
        const task = this.tasks.find(t => t.id === id);
        if (task && this.editor.tool === "hand") this.aimAtTask(task, 120);
      });
    });
    document.getElementById("stage")!.addEventListener("pointerdown", () => {
      if (this.listed) this.field.blur(); // Hand Undo back to the board when checking a box.
    });
    ink?.onChange(() => {
      if (this.bar.hidden || this.tasks) return;
      if (this.dates) return this.refresh();
      // New handwriting was read: if she was waiting on "No matches", jump to the first one.
      const hadNone = this.matches.length === 0;
      this.refresh();
      if (hadNone && this.matches.length && !this.typeTimer && !this.editor.gliding) this.show(this.firstFromHere());
    });
  }

  get open(): boolean {
    return !this.bar.hidden;
  }

  /** Which list is under the bar instead of matches for the words. */
  private get listed(): "unchecked" | "dates" | null {
    return this.panel.hidden ? null : this.dateFilter.getAttribute("aria-pressed") === "true" ? "dates" : "unchecked";
  }

  /** A reminder was set, changed or removed. */
  remindersChanged(): void {
    if (this.open && this.dates) this.refresh();
  }

  /** Open the bar (or, if it is open, select what she typed), and focus the field. */
  openBar(): void {
    if (!this.open) {
      this.hooks.onOpen();
      this.bar.hidden = false;
      this.position();
      this.refresh();
    }
    this.field.focus();
    this.field.select();
  }

  close(): void {
    if (!this.open) return;
    this.bar.hidden = true;
    if (this.listed) this.setList(null);
    this.hint.hidden = true;
    this.current = null;
    this.matches = [];
    this.removePing();
    if (this.typeTimer) clearTimeout(this.typeTimer);
    this.typeTimer = null;
    this.editor.setFound(null);
    this.field.blur();
  }

  /** F3 / Shift+F3 from the board. */
  step(dir: 1 | -1): void {
    if (!this.open) return this.openBar();
    const i = stepMatch(this.matches, this.current, dir);
    if (i >= 0) this.show(this.matches[i].id);
  }

  private position(): void {
    const { top } = this.hooks.insets();
    this.bar.style.top = `${top}px`;
    this.hint.style.top = `${top + this.bar.offsetHeight + 10}px`;
  }

  private setList(kind: "unchecked" | "dates" | null): void {
    if (this.typeTimer) clearTimeout(this.typeTimer);
    this.typeTimer = null;
    this.current = null;
    this.removePing();
    this.filter.setAttribute("aria-pressed", String(kind === "unchecked"));
    this.dateFilter.setAttribute("aria-pressed", String(kind === "dates"));
    this.panel.hidden = !kind;
    this.panel.classList.toggle("find-dates", kind === "dates");
    this.field.placeholder = kind ? (kind === "dates" ? "Filter dates" : "Filter unchecked lines") : "Find words on the board";
    this.field.setAttribute("aria-label", kind ? this.field.placeholder : "Find words in notes, text boxes and handwriting");
    this.hint.hidden = true;
    if (kind !== "unchecked") this.restoreTool();
    if (!kind) {
      this.back.hidden = true;
      this.previousView = undefined;
      this.list.replaceChildren();
      this.tasks = this.dates = null;
    }
    if (this.open) this.refresh();
  }

  private restoreTool(): void {
    if (this.previousTool && this.editor.tool === "hand") this.editor.setTool(this.previousTool);
    this.previousTool = undefined;
  }

  private showTasks(tasks: UncheckedMatch[]): void {
    const rows = document.createDocumentFragment();
    let group: HTMLElement | undefined;
    let frameId: string | undefined;
    for (const task of tasks) {
      if (!group || frameId !== task.frame?.id) {
        frameId = task.frame?.id;
        group = document.createElement("section");
        const heading = document.createElement("h3");
        heading.textContent = task.frame?.frame ?? "Unframed";
        group.append(heading);
        rows.append(group);
      }
      const button = document.createElement("button");
      button.type = "button";
      button.innerHTML = "<span></span><small></small>";
      button.querySelector("span")!.textContent = task.snippet || "Untitled task";
      button.querySelector("small")!.textContent = `Line ${task.line + 1}${task.note.locked ? " · Locked" : ""}`;
      button.addEventListener("click", () => {
        this.field.blur();
        this.show(task.id);
      });
      group.append(button);
    }
    this.list.replaceChildren(rows);
    this.list.hidden = !tasks.length;
    this.markTask();
  }

  private showDates(dates: DateMatch[]): void {
    const today = startOfDay(Date.now()), all = this.reminders.all(), board = this.reminders.board();
    const listed = new Set<Reminder>();
    const rows = document.createDocumentFragment();
    let group: HTMLElement | undefined, title = "";
    const row = (heading: string, words: string, when: string, go: () => void, bell?: { on: boolean; label: string; run: () => void }) => {
      if (!group || title !== heading) {
        group = document.createElement("section");
        const h = document.createElement("h3");
        h.textContent = title = heading;
        group.append(h);
        rows.append(group);
      }
      const line = document.createElement("div");
      line.className = "find-date";
      const visit = document.createElement("button");
      visit.type = "button";
      visit.className = "find-date-line";
      visit.innerHTML = "<span></span><small></small>";
      visit.querySelector("span")!.textContent = words;
      visit.querySelector("small")!.textContent = when;
      visit.addEventListener("click", go);
      line.append(visit);
      if (bell) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "find-bell";
        b.innerHTML = ICONS.bell;
        b.setAttribute("aria-pressed", String(bell.on));
        b.setAttribute("aria-label", `${bell.label}: ${words}`);
        b.title = bell.label;
        b.addEventListener("click", bell.run);
        line.append(b);
      }
      group.append(line);
    };
    for (const m of dates) {
      const reminder = reminderFor(all, board, m);
      if (reminder) listed.add(reminder);
      const heading = m.day < today ? "Passed" : m.day.getTime() === today.getTime() ? "Today" : "Coming up";
      row(heading, m.snippet, whenIs(m.day, m.minutes), () => { this.field.blur(); this.show(m.id); }, {
        on: !!reminder,
        label: reminder ? `Reminder ${momentName(reminder.at)}` : "Remind me",
        run: () => this.reminders.edit(m),
      });
    }
    // The line was changed or is on another board, but its reminder still comes.
    const q = normalizeForFind(this.field.value).trim();
    const others = all.filter((r) => !listed.has(r) && normalizeForFind(r.text).includes(q)).sort((a, b) => a.at - b.at);
    for (const r of others) {
      row("Other reminders", r.text, [momentName(r.at), r.board === board ? "" : this.reminders.boardName(r.board)].filter(Boolean).join(" · "), () => this.reminders.visit(r), {
        on: true, label: "Change reminder", run: () => this.reminders.change(r),
      });
    }
    const scroll = this.list.scrollTop;
    this.list.replaceChildren(rows);
    this.list.scrollTop = scroll;
    this.list.hidden = !dates.length && !others.length;
    this.markDate();
  }

  private markDate(): void {
    if (!this.dates) return;
    this.list.querySelector("[aria-current]")?.removeAttribute("aria-current");
    const row = this.list.querySelectorAll(".find-date-line")[this.dates.findIndex((m) => m.id === this.current)];
    if (this.current && row) {
      row.setAttribute("aria-current", "true");
      row.scrollIntoView({ block: "nearest" });
    }
    const reading = this.ink?.state === "reading" ? " Still reading your handwriting." : "";
    this.tip.textContent = (this.dates.length ? "Tap a line to go there, or the bell for a reminder."
      : this.field.value.trim() ? "No dates match." : "No dates yet. Write one like Jan 5 or 2027-01-05.") + reading;
  }

  private markTask(): void {
    if (!this.tasks) return;
    this.list.querySelector("[aria-current]")?.removeAttribute("aria-current");
    const index = this.tasks.findIndex(m => m.id === this.current);
    const active = this.tasks[index];
    if (active) {
      const row = this.list.querySelectorAll("button")[index];
      row.setAttribute("aria-current", "true");
      row.scrollIntoView({ block: "nearest" });
    }
    let message = active ? "Tap the box on the sticky." : "Pick a line to visit its sticky.";
    if (!this.tasks.length) {
      message = this.field.value.trim() ? "No unchecked lines match." : "No unchecked lines on this board.";
    } else if (this.editor.readOnly) message = "Read-only board";
    else if (active?.note.locked) message = "Sticky is locked";
    this.tip.textContent = message;
  }

  private visitTask(task: UncheckedMatch): void {
    const ed = this.editor;
    this.previousView ??= ed.view;
    this.back.hidden = false;
    if (ed.tool !== "hand") {
      this.previousTool = ed.tool;
      ed.setTool("hand");
    }
    this.markTask();
    this.aimAtTask(task, 400);
  }

  private aimAtTask(task: UncheckedMatch, duration: number): void {
    const ed = this.editor;
    // Aim at the checkbox itself, below the results, even on a very tall sticky.
    const { top, bottom } = this.hooks.insets();
    const start = top + this.bar.offsetHeight + this.panel.offsetHeight + 6;
    const { minX, maxX, minY, maxY } = task.bbox;
    const zoom = clampZoom(24 / task.note.fontSize);
    const x = (minX + maxX) / 2 - ed.viewportW / 2 / zoom;
    const y = (minY + maxY) / 2 - (start + ed.viewportH - bottom) / 2 / zoom;
    ed.glideTo({ x, y, zoom }, duration, () => this.startPing());
  }

  private goBack(): void {
    if (!this.previousView) return;
    this.editor.glideTo(this.previousView, 300);
    this.previousView = undefined;
    this.back.hidden = true;
    this.restoreTool();
    this.current = null;
    this.removePing();
    this.updateCount();
    this.markMatches();
    this.markTask();
    this.markDate();
  }

  private refresh(): void {
    const q = this.field.value;
    const old = this.tasks?.find(m => m.id === this.current);
    this.tasks = this.listed !== "unchecked" ? null : uncheckedMatches(this.editor.items, q, n => noteLayout(this.measure, n));
    this.dates = this.listed !== "dates" ? null : boardDates(this.editor.items, q, this.ink?.readings() ?? [], new Date(), dayFirst());
    this.matches = this.tasks ?? this.dates ?? findMatches(this.editor.items, q, this.ink?.readings() ?? []);
    if (old && this.tasks?.find(m => m.id === old.id)?.note.text !== old.note.text) this.current = null;
    if (this.current && !this.matches.some((m) => m.id === this.current)) this.current = null;
    const searching = q.trim().length > 0;
    this.bar.classList.toggle("none", searching && this.matches.length === 0);
    this.prevBtn.disabled = this.nextBtn.disabled = this.matches.length === 0;
    this.updateCount();
    this.markMatches();
    if (this.tasks) this.showTasks(this.tasks);
    else if (this.dates) this.showDates(this.dates);
    else this.updateHint(searching);
    if (!this.current) this.removePing();
  }

  private markMatches(): void {
    if (this.matches.length === 0) return this.editor.setFound(null);
    if (this.tasks) {
      // Several lines of the same sticky share a single highlight on the board.
      const ids = [...new Set(this.tasks.map(m => m.note.id))];
      const active = this.tasks.find(m => m.id === this.current);
      this.editor.setFound({ groups: ids.map(id => [id]), current: active ? ids.indexOf(active.note.id) : -1 });
      return;
    }
    if (this.dates) {
      const groups = new Map(this.dates.map((m) => [m.item, m.ids]));
      const active = this.dates.find((m) => m.id === this.current);
      this.editor.setFound({ groups: [...groups.values()], current: active ? [...groups.keys()].indexOf(active.item) : -1 });
      return;
    }
    const current = this.matches.findIndex((m) => m.id === this.current);
    // In a table, the ring goes around the cell instead of the whole table.
    const cells = this.matches.some((m) => m.kind === "table") ? { boxes: this.matches.map((m) => (m.kind === "table" ? m.bbox : undefined)) } : {};
    this.editor.setFound({ groups: this.matches.map((m) => m.ids), ...cells, current });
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
              : `Search handwriting offline with a one-time ${(ink.status?.downloadSize ?? "20 MB").replace(" ", "\u00a0")} download from Google.`;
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
    if (!this.listed && !this.field.value.trim()) this.count.textContent = "";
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
    const task = this.tasks?.find(t => t.id === id);
    if (!task) {
      const revealed = openAncestors(this.editor.items, id);
      if (revealed !== this.editor.items) this.editor.commit(revealed, "Reveal topic");
    }
    this.current = id;
    this.updateCount();
    this.markMatches();
    this.removePing();
    if (task) return this.visitTask(task);
    if (this.dates) {
      this.previousView ??= this.editor.view;
      this.back.hidden = false;
      this.markDate();
    }
    this.aimAtMatch(m, 560);
  }

  private aimAtMatch(m: FindMatch, duration: number): void {
    const ed = this.editor;
    const last = this.hint.hidden ? this.bar : this.hint;
    const top = last.offsetTop + last.offsetHeight + (this.panel.hidden ? 0 : this.panel.offsetHeight + 6);
    const { bottom } = this.hooks.insets();
    const target = viewForMatch(m.bbox, matchLetterSize(m, ed.items), ed.view, ed.viewportW, ed.viewportH, { top, bottom });
    if (target) ed.glideTo(target, duration, () => this.startPing());
    else this.startPing();
  }

  // ----- the "found it" ring ---------------------------------------------------

  private startPing(): void {
    if (!this.current) return;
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
