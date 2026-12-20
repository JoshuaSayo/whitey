// Boards in tabs (v0.1.16). Wide screens get a slim strip along the top, like a
// browser: tap a tab to switch, double-click to rename, drag to reorder, × to
// close, + for a new board. Phones get a Boards button with the board's name
// that opens a sheet of thumbnails instead. Also: the "New board" picker with
// templates, and Recently closed.

import type { TabList } from "../model/tabs";
import { TEMPLATES, type TemplateId } from "../model/templates";
import { timeAgo } from "../model/recent";
import { ICONS, type IconName } from "./icons";
import type { WhiteyUI } from "./ui";

export interface TabHooks {
  tabs(): TabList;
  switchTo(id: string): void;
  /** The + button and "New board…": the template picker. */
  newBoard(): void;
  close(id: string): void;
  rename(id: string, name: string): void;
  move(id: string, to: number): void;
  reopen(id?: string): void;
  /** Has changes that are not saved yet (she saves only when asked). */
  unsaved(id: string): boolean;
  /** A small picture of the board: fresh for the one on screen, the stored one for the others. */
  thumb(id: string): string | undefined;
}

/** Below this width per tab, the strip shows only a letter for each board. */
const COMPACT_TAB_PX = 100;
const LONG_PRESS_MS = 550;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** The first letter (or emoji) of a name, for the narrow strip. */
function initial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? "?";
}

/** A soft color per board, the same every time for the same id. */
function tintOf(id: string): string {
  const tints = ["#e6defc", "#ffd8c4", "#cdeedb", "#cfe5fb", "#fff1a6", "#fbe0e6"];
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return tints[h % tints.length];
}

export class TabStrip {
  readonly el: HTMLElement;
  /** Phones: the Boards button in the bar at the top. */
  readonly boardsBtn: HTMLButtonElement;
  private scroll: HTMLElement;
  private addBtn: HTMLButtonElement;
  private renaming: string | null = null;
  private drag: { id: string; el: HTMLElement; x: number; moving: boolean; pointer: number } | null = null;
  private swallowClick = false;

  constructor(
    private readonly ui: WhiteyUI,
    private readonly hooks: TabHooks,
  ) {
    this.el = document.createElement("div");
    this.el.id = "tabstrip";
    this.scroll = document.createElement("div");
    this.scroll.className = "tabs-scroll";
    this.scroll.setAttribute("role", "tablist");
    this.scroll.setAttribute("aria-label", "Your boards");
    this.addBtn = document.createElement("button");
    this.addBtn.type = "button";
    this.addBtn.className = "tab-new";
    this.addBtn.innerHTML = ICONS.plus;
    this.addBtn.setAttribute("aria-label", "New board");
    this.addBtn.dataset.tip = "New board";
    this.addBtn.dataset.kb = "newBoard";
    this.addBtn.dataset.tour = "new-board";
    this.addBtn.addEventListener("click", () => this.hooks.newBoard());
    this.el.append(this.scroll, this.addBtn);
    document.getElementById("app")!.append(this.el);

    this.boardsBtn = document.createElement("button");
    this.boardsBtn.type = "button";
    this.boardsBtn.className = "btn boards-btn";
    this.boardsBtn.dataset.tour = "boards";
    this.boardsBtn.dataset.popoverOwner = "boards";
    this.boardsBtn.innerHTML = `${ICONS.boards}<span class="boards-name"></span>`;
    this.boardsBtn.addEventListener("click", () => this.showSheet());

    this.setupDrag();
    new ResizeObserver(() => this.fit()).observe(this.el);
  }

  /** Draw the tabs again (after any change to the list, a rename or a save). */
  render(): void {
    const list = this.hooks.tabs();
    const active = list.tabs.find((t) => t.id === list.active);
    this.boardsBtn.querySelector(".boards-name")!.textContent = active?.name ?? "Board";
    this.boardsBtn.setAttribute("aria-label", `Boards: ${active?.name ?? ""} (${list.tabs.length} open)`);
    this.boardsBtn.dataset.count = String(list.tabs.length);
    this.boardsBtn.toggleAttribute("data-unsaved", list.tabs.some((t) => this.hooks.unsaved(t.id)));
    if (this.drag?.moving || this.renaming) return;
    const hadFocus = this.scroll.contains(document.activeElement);
    this.scroll.replaceChildren();
    for (const t of list.tabs) {
      const tab = document.createElement("div");
      tab.className = "tab";
      tab.dataset.tab = t.id;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-label", t.name);
      tab.setAttribute("aria-keyshortcuts", "Delete F2");
      tab.setAttribute("aria-description", "F2 to rename, Delete to close");
      tab.tabIndex = t.id === list.active ? 0 : -1;
      tab.setAttribute("aria-selected", String(t.id === list.active));
      tab.dataset.tip = escapeHtml(t.name);
      tab.style.setProperty("--tab-tint", tintOf(t.id));
      if (this.hooks.unsaved(t.id)) tab.dataset.unsaved = "true";
      const letter = document.createElement("span");
      letter.className = "tab-letter";
      letter.textContent = initial(t.name);
      letter.setAttribute("aria-hidden", "true");
      const name = document.createElement("span");
      name.className = "tab-name";
      name.textContent = t.name;
      // A tab is one stop. Delete and the tab menu expose the same close
      // action to the keyboard without a second button inside the tab name.
      const x = document.createElement("span");
      x.className = "tab-x";
      x.innerHTML = ICONS.close;
      x.setAttribute("aria-hidden", "true");
      x.addEventListener("click", (e) => {
        e.stopPropagation();
        this.hooks.close(t.id);
      });
      tab.append(letter, name, x);
      tab.addEventListener("click", () => {
        if (this.swallowClick || this.renaming === t.id) return;
        this.hooks.switchTo(t.id);
      });
      tab.addEventListener("dblclick", (e) => {
        if ((e.target as HTMLElement).closest(".tab-x")) return;
        this.startRename(t.id);
      });
      tab.addEventListener("auxclick", (e) => {
        if (e.button === 1) {
          e.preventDefault();
          this.hooks.close(t.id);
        }
      });
      tab.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        this.tabMenu(t.id, tab);
      });
      tab.addEventListener("keydown", (e) => this.onTabKey(e, t.id));
      this.scroll.append(tab);
    }
    this.fit();
    const current = this.scroll.querySelector<HTMLElement>('[aria-selected="true"]');
    current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (hadFocus) current?.focus({ preventScroll: true });
  }

  /** Narrow windows (a pinned Whitey): each tab shrinks to the board's first letter. */
  private fit(): void {
    const n = Math.max(1, this.hooks.tabs().tabs.length);
    const room = this.el.clientWidth - 48;
    this.el.classList.toggle("compact", room > 0 && room / n < COMPACT_TAB_PX);
  }

  private onTabKey(e: KeyboardEvent, id: string): void {
    if (this.renaming) return;
    const list = this.hooks.tabs();
    const i = list.tabs.findIndex((t) => t.id === id);
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const next = list.tabs[(i + (e.key === "ArrowLeft" ? -1 : 1) + list.tabs.length) % list.tabs.length];
      if (e.ctrlKey || e.shiftKey) this.hooks.move(id, i + (e.key === "ArrowLeft" ? -1 : 1));
      else this.hooks.switchTo(next.id);
      // render() follows the active board once the save and switch finish.
    } else if (e.key === "F2" || e.key === "Enter") {
      e.preventDefault();
      this.startRename(id);
    } else if (e.key === "Delete") {
      e.preventDefault();
      this.hooks.close(id);
    }
  }

  private tabMenu(id: string, anchor: HTMLElement): void {
    const list = this.hooks.tabs();
    const items: { icon: IconName; label: string; run: () => void; key?: string }[] = [
      { icon: "rename", label: "Rename…", run: () => this.startRename(id) },
      { icon: "newBoard", label: "New board…", run: () => this.hooks.newBoard(), key: "kb:newBoard" },
    ];
    if (list.tabs.length > 1) items.push({ icon: "close", label: "Close tab", run: () => this.hooks.close(id), key: "kb:closeTab" });
    if (list.closed.length) items.push({ icon: "recent", label: "Recently closed…", run: () => this.showClosed() });
    this.ui.showMenu(anchor, items);
  }

  /** Double-click (or F2): type a new name right on the tab. Enter keeps it, Esc goes back. */
  startRename(id: string): void {
    if (this.ui.isPhone()) {
      void this.renameDialog(id);
      return;
    }
    const tab = this.scroll.querySelector<HTMLElement>(`[data-tab="${id}"]`);
    const t = this.hooks.tabs().tabs.find((x) => x.id === id);
    if (!tab || !t) return;
    this.renaming = id;
    this.el.classList.remove("compact");
    tab.classList.add("renaming");
    tab.removeAttribute("role");
    tab.removeAttribute("aria-selected");
    tab.removeAttribute("aria-keyshortcuts");
    tab.removeAttribute("aria-description");
    tab.removeAttribute("tabindex");
    const input = document.createElement("input");
    input.type = "text";
    input.className = "tab-rename";
    input.value = t.name;
    input.maxLength = 60;
    input.setAttribute("aria-label", "Board name");
    tab.querySelector(".tab-name")!.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (keep: boolean) => {
      if (done) return;
      done = true;
      this.renaming = null;
      if (keep && input.value.trim() && input.value.trim() !== t.name) this.hooks.rename(id, input.value);
      else this.render();
    };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") finish(true);
      else if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener("blur", () => finish(true));
    input.addEventListener("pointerdown", (e) => e.stopPropagation());
    input.addEventListener("click", (e) => e.stopPropagation());
    input.addEventListener("dblclick", (e) => e.stopPropagation());
  }

  private async renameDialog(id: string): Promise<void> {
    const t = this.hooks.tabs().tabs.find((x) => x.id === id);
    if (!t) return;
    const name = await this.ui.askText("Rename this board", "Name", t.name, "Rename");
    if (name) this.hooks.rename(id, name);
  }

  /** Drag a tab sideways to put it somewhere else; it lands when let go. */
  private setupDrag(): void {
    this.scroll.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || this.renaming) return;
      const tab = (e.target as HTMLElement).closest<HTMLElement>(".tab");
      if (!tab || (e.target as HTMLElement).closest(".tab-x")) return;
      this.drag = { id: tab.dataset.tab!, el: tab, x: e.clientX, moving: false, pointer: e.pointerId };
    });
    window.addEventListener("pointermove", (e) => {
      const d = this.drag;
      if (!d || e.pointerId !== d.pointer) return;
      if (!d.moving) {
        if (Math.abs(e.clientX - d.x) < 8) return;
        d.moving = true;
        d.el.classList.add("dragging");
      }
      const others = [...this.scroll.querySelectorAll<HTMLElement>(".tab")].filter((t) => t !== d.el);
      const before = others.find((t) => {
        const r = t.getBoundingClientRect();
        return e.clientX < r.left + r.width / 2;
      });
      if (before) {
        if (d.el.nextElementSibling !== before) this.scroll.insertBefore(d.el, before);
      } else if (this.scroll.lastElementChild !== d.el) this.scroll.append(d.el);
    });
    const end = (e: PointerEvent) => {
      const d = this.drag;
      if (!d || e.pointerId !== d.pointer) return;
      this.drag = null;
      if (!d.moving) return;
      d.el.classList.remove("dragging");
      this.swallowClick = true;
      setTimeout(() => (this.swallowClick = false), 0);
      const to = [...this.scroll.querySelectorAll<HTMLElement>(".tab")].indexOf(d.el);
      this.hooks.move(d.id, to);
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  // ------------------------------------------------------------------ phones

  /** Phones: every open board as a thumbnail, two to a row, and + New board. Long-press one to rename or close it. */
  showSheet(): void {
    const list = this.hooks.tabs();
    this.ui.sheet("boards", "Your boards", (p) => {
      p.classList.add("boards-sheet");
      const grid = document.createElement("div");
      grid.className = "board-cards";
      const add = document.createElement("button");
      add.type = "button";
      add.className = "board-card board-new";
      add.innerHTML = `<span class="board-thumb">${ICONS.newBoard}</span><span class="board-name">New board</span>`;
      add.addEventListener("click", () => {
        this.ui.closePopover();
        this.hooks.newBoard();
      });
      grid.append(add);
      for (const t of list.tabs) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "board-card";
        card.dataset.tab = t.id;
        card.setAttribute("aria-pressed", String(t.id === list.active));
        const thumb = this.hooks.thumb(t.id);
        card.innerHTML = `<span class="board-thumb">${thumb ? `<img alt="" src="${thumb}">` : ""}</span><span class="board-name"></span>`;
        card.querySelector(".board-name")!.textContent = t.name;
        if (this.hooks.unsaved(t.id)) card.dataset.unsaved = "true";
        let timer: ReturnType<typeof setTimeout> | null = null;
        let long = false;
        card.addEventListener("pointerdown", () => {
          long = false;
          timer = setTimeout(() => {
            long = true;
            this.cardMenu(t.id, card);
          }, LONG_PRESS_MS);
        });
        const cancel = () => {
          if (timer) clearTimeout(timer);
          timer = null;
        };
        card.addEventListener("pointerup", cancel);
        card.addEventListener("pointerleave", cancel);
        card.addEventListener("pointercancel", cancel);
        card.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          if (!long) {
            cancel();
            long = true;
            this.cardMenu(t.id, card);
          }
        });
        card.addEventListener("click", () => {
          if (long) return;
          this.ui.closePopover();
          this.hooks.switchTo(t.id);
        });
        grid.append(card);
      }
      const hint = document.createElement("p");
      hint.className = "sheet-hint";
      hint.textContent = "Press and hold a board to rename or close it.";
      p.append(grid, hint);
      if (list.closed.length) {
        const closed = document.createElement("button");
        closed.type = "button";
        closed.className = "pref-ghost boards-closed";
        closed.innerHTML = `${ICONS.recent}<span>Recently closed (${list.closed.length})</span>`;
        closed.addEventListener("click", () => {
          this.ui.closePopover();
          this.showClosed();
        });
        p.append(closed);
      }
    });
  }

  /** Long-press on a board card: rename or close it, in a row of big buttons on the card. */
  private cardMenu(id: string, card: HTMLElement): void {
    card.parentElement?.querySelector(".card-actions")?.remove();
    const row = document.createElement("div");
    row.className = "card-actions";
    const rename = document.createElement("button");
    rename.type = "button";
    rename.innerHTML = `${ICONS.rename}<span>Rename</span>`;
    rename.addEventListener("click", (e) => {
      e.stopPropagation();
      this.ui.closePopover();
      void this.renameDialog(id);
    });
    row.append(rename);
    if (this.hooks.tabs().tabs.length > 1) {
      const close = document.createElement("button");
      close.type = "button";
      close.innerHTML = `${ICONS.close}<span>Close</span>`;
      close.addEventListener("click", (e) => {
        e.stopPropagation();
        this.ui.closePopover();
        this.hooks.close(id);
      });
      row.append(close);
    }
    card.append(row);
    navigator.vibrate?.(12);
  }

  // ---------------------------------------------------- recently closed tabs

  /** Boards whose tab she closed in the last 30 days: open one again. */
  showClosed(): void {
    this.ui.openDialog((root, close) => {
      root.classList.add("recent-dlg", "closed-dlg");
      root.innerHTML = `<h2>${ICONS.recent} Recently closed</h2><p class="dlg-sub">Boards whose tab you closed. They stay here for 30 days; the board itself is never deleted.</p>`;
      const box = document.createElement("div");
      box.className = "recent-list";
      const fill = () => {
        box.replaceChildren();
        const closed = this.hooks.tabs().closed;
        if (closed.length === 0) {
          const empty = document.createElement("p");
          empty.className = "empty";
          empty.textContent = "Nothing here. Boards appear here when you close their tab.";
          box.append(empty);
        }
        for (const c of closed) {
          const row = document.createElement("div");
          row.className = "recent-row";
          const open = document.createElement("button");
          open.type = "button";
          open.className = "recent-open";
          open.dataset.closed = c.id;
          open.innerHTML = `${c.thumb ? `<img src="${c.thumb}" alt="">` : `<span class="no-thumb">${ICONS.boards}</span>`}<span class="recent-text"><b></b><small></small></span>`;
          open.querySelector("b")!.textContent = c.name;
          open.querySelector("small")!.textContent = `Closed ${timeAgo(c.closedAt)} · tap to open it again`;
          open.addEventListener("click", () => {
            close();
            this.hooks.reopen(c.id);
          });
          row.append(open);
          box.append(row);
        }
      };
      fill();
      const actions = document.createElement("div");
      actions.className = "actions";
      const done = document.createElement("button");
      done.className = "primary";
      done.textContent = "Close";
      done.onclick = close;
      actions.append(done);
      root.append(box, actions);
    });
  }
}

/**
 * "New board": pick a blank board or one of the templates. The previews are
 * drawn by the caller (they need the renderer).
 */
export function openTemplatePicker(ui: WhiteyUI, preview: (id: TemplateId) => HTMLElement, choose: (id: TemplateId) => void): void {
  ui.openDialog((root, close) => {
    root.classList.add("template-dlg");
    root.innerHTML = `<h2>${ICONS.newBoard} New board</h2><p class="dlg-sub">It opens in a new tab. Your other boards stay just as they are.</p>`;
    const grid = document.createElement("div");
    grid.className = "template-grid";
    for (const t of TEMPLATES) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "template-card";
      b.dataset.template = t.id;
      const pic = document.createElement("span");
      pic.className = "template-pic";
      pic.append(preview(t.id));
      const text = document.createElement("span");
      text.className = "template-text";
      text.innerHTML = "<b></b><small></small>";
      text.querySelector("b")!.textContent = t.name;
      text.querySelector("small")!.textContent = t.blurb;
      b.append(pic, text);
      b.addEventListener("click", () => {
        close();
        choose(t.id);
      });
      grid.append(b);
    }
    const actions = document.createElement("div");
    actions.className = "actions";
    const cancel = document.createElement("button");
    cancel.className = "secondary";
    cancel.textContent = "Cancel";
    cancel.onclick = close;
    actions.append(cancel);
    root.append(grid, actions);
    setTimeout(() => grid.querySelector<HTMLElement>("button")?.focus(), 0);
  });
}
