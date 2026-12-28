// Boards in tabs (v0.1.16). Wide screens get a slim strip along the top, like a
// browser: tap a tab to switch, double-click to rename, drag to reorder, × to
// close, + for a new board. Phones get a button with the board's name instead.
// Both have a Boards button for the list of all boards (boards-panel.ts). Tabs of
// boards in one folder sit together as a group, and the strip can also run down the
// left side (D124). Also:
// the "New board" picker with templates, and Recently closed.

import { recentlyClosed, type TabInfo, type TabList } from "../model/tabs";
import { groupColors } from "../model/tab-groups";
import { TEMPLATES, type TemplateId } from "../model/templates";
import { timeAgo } from "../model/recent";
import { ICONS, type IconName } from "./icons";
import type { WhiteyUI } from "./ui";

export interface TabHooks {
  tabs(): TabList;
  switchTo(id: string): void;
  /** Show or hide the list of all boards. */
  toggleBoards(): void;
  /** The + button and "New board…": the template picker. */
  newBoard(): void;
  close(id: string): void;
  rename(id: string, name: string): void;
  /** Tabs dragged into this order. `moved` is the dragged tab and the folder it landed in ("" for none). */
  arrange(order: string[], moved?: { id: string; folder: string }): void;
  /** One place left (-1) or right (1). */
  step(id: string, dir: 1 | -1): void;
  reopen(id?: string): void;
  /** Has changes that are not saved yet (she saves only when asked). */
  unsaved(id: string): boolean;
  /** A board's folder in Boards, which is also its tab group; "" for none. */
  folderOf(id: string): string;
  folders(): string[];
  setFolder(id: string, folder: string): void;
  renameFolder(from: string, to: string): void;
  isFolded(folder: string): boolean;
  setFolded(folder: string, on: boolean): void;
  closeGroup(folder: string): void;
  ungroup(folder: string): void;
  /** She wants the tabs down the left side. */
  onSide(): boolean;
  setSide(on: boolean): void;
}

/** In a narrow window, below this width per tab, the strip shows only a letter for each board. Wider windows keep the names and scroll. */
const COMPACT_TAB_PX = 100;
const COMPACT_ROOM_PX = 600;
/** What the Boards button and + take beside the tabs. Fixed, because the Boards button is itself smaller in compact mode. */
const BESIDE_TABS_PX = 140;
/** Tabs down the side need a window this big; smaller ones get the strip along the top. */
const SIDE_FITS = "(min-width: 901px) and (min-height: 501px)";
const FOLDER_MAX = 40;

/** Width of the tabs down the left side; 0 when they are along the top or hidden. */
export const sideTabsWidth = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tabs-w")) || 0;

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
  /** Wide screens: opens the Boards panel. */
  private openBtn: HTMLButtonElement;
  private scroll: HTMLElement;
  private addBtn: HTMLButtonElement;
  private renaming: string | null = null;
  /** A tab, or a whole group by its label. */
  private drag: { id?: string; group?: string; el: HTMLElement; x: number; y: number; moving: boolean; pointer: number } | null = null;
  private lastActive = "";
  private readonly sideFits = window.matchMedia(SIDE_FITS);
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
    this.addBtn.innerHTML = `${ICONS.plus}<span>New board</span>`;
    this.addBtn.setAttribute("aria-label", "New board");
    this.addBtn.dataset.tip = "New board";
    this.addBtn.dataset.kb = "newBoard";
    this.addBtn.dataset.tour = "new-board";
    this.addBtn.addEventListener("click", () => this.hooks.newBoard());
    this.openBtn = document.createElement("button");
    this.openBtn.type = "button";
    this.openBtn.className = "boards-open";
    this.openBtn.innerHTML = `${ICONS.boards}<span>Boards</span>`;
    this.openBtn.setAttribute("aria-label", "Boards");
    this.openBtn.setAttribute("aria-expanded", "false");
    this.openBtn.setAttribute("aria-controls", "boards-panel");
    this.openBtn.dataset.tip = "All your boards";
    this.openBtn.dataset.kb = "boards";
    this.openBtn.dataset.tour = "boards-panel";
    this.openBtn.addEventListener("click", () => this.hooks.toggleBoards());
    this.el.append(this.openBtn, this.scroll, this.addBtn);
    document.getElementById("app")!.append(this.el);

    this.boardsBtn = document.createElement("button");
    this.boardsBtn.type = "button";
    this.boardsBtn.className = "btn boards-btn";
    this.boardsBtn.dataset.tour = "boards";
    this.boardsBtn.dataset.popoverOwner = "boards";
    this.boardsBtn.innerHTML = `${ICONS.boards}<span class="boards-name"></span>`;
    this.boardsBtn.addEventListener("click", () => this.hooks.toggleBoards());

    this.setupDrag();
    this.scroll.addEventListener("scroll", () => this.markEdges(), { passive: true });
    // A plain mouse wheel moves the tabs sideways, so tabs past the edge can be reached.
    this.scroll.addEventListener("wheel", (e) => {
      if (this.side || e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      e.preventDefault();
      this.scroll.scrollLeft += e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 30 : e.deltaY;
    }, { passive: false });
    this.sideFits.addEventListener("change", () => this.place());
    new ResizeObserver(() => {
      this.fit();
      this.showActive();
    }).observe(this.el);
  }

  /** The tabs run down the left side now. */
  private get side(): boolean {
    return document.documentElement.dataset.tabs === "side";
  }

  /** Along the top or down the side: her choice, when the window has room for it. */
  place(): void {
    const side = this.hooks.onSide() && this.sideFits.matches && !this.ui.isPhone();
    if (side) document.documentElement.dataset.tabs = "side";
    else delete document.documentElement.dataset.tabs;
    this.scroll.setAttribute("aria-orientation", side ? "vertical" : "horizontal");
    this.fit();
    this.showActive();
  }

  /** The Boards panel opened or closed. */
  setBoardsOpen(open: boolean): void {
    this.openBtn.setAttribute("aria-expanded", String(open));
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
    const focused = this.scroll.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const focusedGroup = focused?.dataset.group;
    const { scrollLeft, scrollTop } = this.scroll;
    this.scroll.replaceChildren();
    const colors = groupColors(list.tabs.map((t) => this.hooks.folderOf(t.id)).filter(Boolean));
    let last = "";
    for (const t of list.tabs) {
      const folder = this.hooks.folderOf(t.id);
      const color = colors.get(folder);
      if (folder && folder !== last) this.scroll.append(this.groupLabel(folder, list.tabs, color!));
      last = folder;
      // A folded group keeps only the board on screen in view.
      if (folder && t.id !== list.active && this.hooks.isFolded(folder)) continue;
      const tab = document.createElement("div");
      tab.className = "tab";
      tab.dataset.tab = t.id;
      if (color) {
        tab.dataset.in = folder;
        tab.style.setProperty("--group-line", color.line);
      }
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-label", t.name);
      tab.setAttribute("aria-keyshortcuts", "Delete F2");
      tab.setAttribute("aria-description", "F2 to rename, Delete to close");
      tab.tabIndex = t.id === list.active ? 0 : -1;
      tab.setAttribute("aria-selected", String(t.id === list.active));
      tab.dataset.tip = t.name;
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
    // Drawn again after a save or a rename, the strip stays where she scrolled it.
    this.scroll.scrollLeft = scrollLeft;
    this.scroll.scrollTop = scrollTop;
    if (this.lastActive !== list.active) this.showActive();
    this.lastActive = list.active;
    if (focusedGroup) this.label(focusedGroup)?.focus({ preventScroll: true });
    else if (focused) this.scroll.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  }

  private showActive(): void {
    this.scroll.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    this.markEdges();
  }

  /** Fade the ends of the strip where more tabs wait. */
  private markEdges(): void {
    const { scrollLeft, clientWidth, scrollWidth } = this.scroll;
    this.scroll.toggleAttribute("data-more-before", scrollLeft > 1);
    this.scroll.toggleAttribute("data-more-after", scrollLeft + clientWidth < scrollWidth - 1);
  }

  private label(folder: string): HTMLElement | undefined {
    return [...this.scroll.querySelectorAll<HTMLElement>(".tab-group")].find((g) => g.dataset.group === folder);
  }

  /** The colored name before a group's tabs: click to fold them away or show them. */
  private groupLabel(folder: string, tabs: readonly TabInfo[], color: { soft: string; line: string }): HTMLElement {
    const folded = this.hooks.isFolded(folder);
    const count = tabs.filter((t) => this.hooks.folderOf(t.id) === folder).length;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tab-group";
    b.dataset.group = folder;
    b.dataset.tip = folder;
    b.style.setProperty("--group-soft", color.soft);
    b.style.setProperty("--group-line", color.line);
    b.setAttribute("aria-expanded", String(!folded));
    b.setAttribute("aria-label", `Group ${folder}, ${count === 1 ? "1 tab" : `${count} tabs`}`);
    b.innerHTML = `<i>${ICONS.chevron}</i><span></span>`;
    b.querySelector("span")!.textContent = folder;
    if (folded) {
      const n = document.createElement("small");
      n.textContent = String(count);
      b.append(n);
    }
    b.addEventListener("click", () => {
      if (!this.swallowClick) this.hooks.setFolded(folder, !folded);
    });
    b.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.groupMenu(folder, b);
    });
    return b;
  }

  /** Narrow windows (a pinned Whitey): each tab shrinks to the board's first letter. */
  private fit(): void {
    const n = Math.max(1, this.hooks.tabs().tabs.length);
    const room = this.el.clientWidth - BESIDE_TABS_PX;
    this.el.classList.toggle("compact", !this.side && !this.renaming && room > 0 && room < COMPACT_ROOM_PX && room / n < COMPACT_TAB_PX);
    this.markEdges();
  }

  private onTabKey(e: KeyboardEvent, id: string): void {
    if (this.renaming) return;
    const list = this.hooks.tabs();
    const i = list.tabs.findIndex((t) => t.id === id);
    const [back, on] = this.side ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
    if (e.key === back || e.key === on) {
      e.preventDefault();
      const dir = e.key === back ? -1 : 1;
      const next = list.tabs[(i + dir + list.tabs.length) % list.tabs.length];
      if (e.ctrlKey || e.shiftKey) this.hooks.step(id, dir);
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
    if (recentlyClosed(list).length) items.push({ icon: "recent", label: "Recently closed…", run: () => this.showClosed() });
    const folder = this.hooks.folderOf(id);
    items.push({ icon: "group", label: folder ? "Move to another group…" : "Add to a group…", run: () => this.pickGroup(id) });
    if (folder) items.push({ icon: "ungroup", label: "Take out of the group", run: () => this.hooks.setFolder(id, "") });
    items.push(this.sideItem());
    this.ui.showMenu(anchor, items);
  }

  private sideItem(): { icon: IconName; label: string; run: () => void } {
    const on = this.hooks.onSide();
    return { icon: "panels", label: on ? "Tabs along the top" : "Tabs down the side", run: () => this.hooks.setSide(!on) };
  }

  /** Her folders, or a new one. With no folder yet, straight to its name. */
  private pickGroup(id: string): void {
    const own = this.hooks.folderOf(id);
    const others = this.hooks.folders().filter((f) => f !== own);
    const make = async () => {
      const name = await this.ui.askText("New group", "Name (it is also a folder in Boards)", "", "Make group", FOLDER_MAX);
      if (name?.trim()) this.hooks.setFolder(id, name);
    };
    const anchor = this.scroll.querySelector<HTMLElement>(`[data-tab="${id}"]`);
    if (!others.length || !anchor) return void make();
    this.ui.showMenu(anchor, [
      ...others.map((f) => ({ icon: "group" as const, label: escapeHtml(f), run: () => this.hooks.setFolder(id, f) })),
      { icon: "plus" as const, label: "New group…", run: () => void make() },
    ]);
  }

  private groupMenu(folder: string, anchor: HTMLElement): void {
    const folded = this.hooks.isFolded(folder);
    this.ui.showMenu(anchor, [
      { icon: folded ? "eye" : "eyeOff", label: folded ? "Show its tabs" : "Fold its tabs", run: () => this.hooks.setFolded(folder, !folded) },
      {
        icon: "rename",
        label: "Rename group…",
        run: async () => {
          const name = await this.ui.askText("Rename this group", "Name (it is also a folder in Boards)", folder, "Rename", FOLDER_MAX);
          if (name?.trim()) this.hooks.renameFolder(folder, name);
        },
      },
      { icon: "ungroup", label: "Ungroup", run: () => this.hooks.ungroup(folder) },
      { icon: "close", label: "Close its tabs", run: () => this.hooks.closeGroup(folder) },
      this.sideItem(),
    ]);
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

  /**
   * Drag a tab along the strip to put it somewhere else; it lands when let go. Among
   * a group's tabs it joins the group, away from them it leaves. A group's label
   * takes all its tabs along.
   */
  private setupDrag(): void {
    this.scroll.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || this.renaming) return;
      const el = (e.target as HTMLElement).closest<HTMLElement>(".tab, .tab-group");
      if (!el || (e.target as HTMLElement).closest(".tab-x")) return;
      this.drag = { id: el.dataset.tab, group: el.dataset.group, el, x: e.clientX, y: e.clientY, moving: false, pointer: e.pointerId };
    });
    window.addEventListener("pointermove", (e) => {
      const d = this.drag;
      if (!d || e.pointerId !== d.pointer) return;
      const side = this.side;
      if (!d.moving) {
        if (Math.abs(side ? e.clientY - d.y : e.clientX - d.x) < 8) return;
        d.moving = true;
        d.el.classList.add("dragging");
        if (d.group) for (const t of this.parts()) if (t.dataset.in === d.group) t.hidden = true;
      }
      const others = this.parts().filter((t) => t !== d.el && !t.hidden);
      const before = others.find((t) => {
        const r = t.getBoundingClientRect();
        return side ? e.clientY < r.top + r.height / 2 : e.clientX < r.left + r.width / 2;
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
      if (e.type === "pointercancel") {
        this.render();
        return;
      }
      this.hooks.arrange(this.droppedOrder(d), d.id ? { id: d.id, folder: this.droppedFolder(d.el) } : undefined);
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  /** Tabs and group labels, as they are on the strip. */
  private parts(): HTMLElement[] {
    return [...this.scroll.children] as HTMLElement[];
  }

  /** Every open tab in the order on the strip. The label of a folded or dragged group stands for all its tabs. */
  private droppedOrder(d: { id?: string; group?: string }): string[] {
    const order = new Set<string>();
    for (const el of this.parts()) {
      const group = el.dataset.group;
      if (group === undefined) {
        if (!d.group || el.dataset.in !== d.group) order.add(el.dataset.tab!);
      } else if (group === d.group || this.hooks.isFolded(group)) {
        for (const t of this.hooks.tabs().tabs) if (t.id !== d.id && this.hooks.folderOf(t.id) === group) order.add(t.id);
      }
    }
    return [...order];
  }

  /** The group a dropped tab is in now: between a group's tabs, or still at the end of its own. */
  private droppedFolder(el: HTMLElement): string {
    const before = el.previousElementSibling as HTMLElement | null;
    const left = before?.dataset.group ?? before?.dataset.in ?? "";
    const right = (el.nextElementSibling as HTMLElement | null)?.dataset.in ?? "";
    return left && (left === right || left === el.dataset.in) ? left : "";
  }

  // ---------------------------------------------------- recently closed tabs

  /** Boards whose tab she closed in the last 30 days: open one again. */
  showClosed(): void {
    this.ui.openDialog((root, close) => {
      root.classList.add("recent-dlg", "closed-dlg");
      root.innerHTML = `<h2>${ICONS.recent} Recently closed</h2><p class="dlg-sub">Boards whose tab you closed. They stay here for 30 days. Boards always has every board.</p>`;
      const box = document.createElement("div");
      box.className = "recent-list";
      const fill = () => {
        box.replaceChildren();
        const closed = recentlyClosed(this.hooks.tabs());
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
          open.innerHTML = `${c.thumb ? `<img alt="">` : `<span class="no-thumb">${ICONS.boards}</span>`}<span class="recent-text"><b></b><small></small></span>`;
          if (c.thumb) open.querySelector("img")!.src = c.thumb;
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
