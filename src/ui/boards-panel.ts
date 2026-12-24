// The Boards list (D115): every board, open or closed, in folders. On wide screens
// the Boards button beside the tabs opens it as a panel on the left; phones get it as
// the sheet behind the Boards button. Only boards are listed, never the pictures on
// them. Each row's ⋯ opens labeled actions right under it.

import { directory, matchFolder, type BoardRow } from "../model/directory";
import type { Labels } from "../model/library";
import type { TabList } from "../model/tabs";
import { ICONS, type IconName } from "./icons";
import type { WhiteyUI } from "./ui";
import "./boards-panel.css";

export interface BoardsHooks {
  tabs(): TabList;
  labels(): Labels;
  folders(): string[];
  /** Folders and sections she left open. */
  expanded(): string[];
  setExpanded(names: string[]): void;
  /** Show a board: its tab, or a closed one in a new tab. */
  show(id: string): void;
  newBoard(): void;
  close(id: string): void;
  rename(id: string, name: string): void;
  star(id: string, on: boolean): void;
  /** Put a board in a folder; "" takes it out. */
  move(id: string, folder: string): void;
  addFolder(name: string): void;
  /** Rename a folder; "" removes it and keeps its boards. */
  changeFolder(from: string, to: string): void;
  putAway(id: string, away: boolean): void;
  unsaved(id: string): boolean;
  thumb(id: string): string | undefined;
  /** Draw a picture of a board that has none yet, from its file. Null when there is nothing to show, undefined to try again later. */
  drawThumb(id: string): Promise<string | null | undefined>;
  onVisibilityChange(open: boolean): void;
}

/** The search box appears once there are more boards than fit at a glance. */
const FIND_FROM = 9;
const DRAG_PX = 6;
/** How close to the top or bottom of the list a dragged board makes it scroll. */
const EDGE_PX = 30;
const NAME_MAX = 60;
const FOLDER_MAX = 40;
/** Names of the foldable parts that are not folders. A folder is saved as "/" + its name. */
const AWAY = "away";
const folderKey = (name: string) => "/" + name;

const STAR =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3 6.4 7 1-5.1 5 1.2 7-6.1-3.3-6.1 3.3 1.2-7L2 9.4l7-1z" fill="#ffcf53" stroke="#956418" stroke-width="1.7" stroke-linejoin="round"/></svg>';
const FOLDER =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="#ffe08a" stroke="#3b3833" stroke-width="1.7" stroke-linejoin="round"/></svg>';

/** What is open under a row: its actions, the folder choice or a name box. */
type Editing = { key: string; mode: "actions" | "rename" | "move" | "newFolder" };

function button(className: string, label: string, run: () => void, icon = ""): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = className;
  b.innerHTML = `${icon}<span></span>`;
  b.lastElementChild!.textContent = label;
  b.addEventListener("click", run);
  return b;
}

export class BoardsPanel {
  readonly panel = document.createElement("aside");
  private body: HTMLElement | null = null;
  private sheetBody: HTMLElement | null = null;
  private query = "";
  private editing: Editing | null = null;
  private pictures = new Map<string, string | undefined>();
  private scrolledAt = -Infinity;
  /** Pictures drawn from board files; null when there is nothing to show. */
  private drawn = new Map<string, string | null>();
  private toDraw: string[] = [];
  private drawing = false;
  /** Boards without a picture get one once they are scrolled into view. */
  private readonly seen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const id = (e.target as HTMLElement).dataset.board!;
      const at = this.toDraw.indexOf(id);
      if (e.isIntersecting && at < 0) this.toDraw.push(id);
      else if (!e.isIntersecting && at >= 0) this.toDraw.splice(at, 1);
    }
    void this.drawNext();
  });
  private drag: { id: string; row: HTMLElement; x: number; y: number; pointer: number; moving: boolean; over: HTMLElement | null; atX: number; atY: number } | null = null;
  private swallowClick = false;

  constructor(
    private readonly ui: WhiteyUI,
    private readonly hooks: BoardsHooks,
  ) {
    this.panel.id = "boards-panel";
    this.panel.setAttribute("aria-label", "Boards");
    this.panel.hidden = true;
    const head = document.createElement("header");
    head.innerHTML = "<h2>Boards</h2>";
    const close = button("btn", "", () => this.close(), ICONS.close);
    close.setAttribute("aria-label", "Close Boards");
    head.append(close);
    this.body = document.createElement("div");
    this.body.className = "bp";
    this.panel.append(head, this.body);
    this.panel.addEventListener("pointerdown", (e) => e.stopPropagation());
    document.body.append(this.panel);
    window.addEventListener("pointermove", (e) => this.dragTo(e));
    window.addEventListener("pointerup", (e) => this.drop(e, true));
    window.addEventListener("pointercancel", (e) => this.drop(e, false));
    // The on-screen keyboard makes the list shorter: keep the name being typed in view.
    window.addEventListener("resize", () =>
      requestAnimationFrame(() => this.target()?.querySelector(".bp-name")?.scrollIntoView({ block: "nearest" })));
  }

  get open(): boolean {
    return !this.panel.hidden;
  }

  /** The list is on screen, as the panel or as the phone's sheet. */
  get showing(): boolean {
    return this.target() !== null;
  }

  /** The list moved a moment ago. Drawing pictures waits, so it moves smoothly. */
  get scrolling(): boolean {
    return performance.now() - this.scrolledAt < 150;
  }

  /** The Boards button and its shortcut. */
  toggle(): void {
    if (this.ui.isPhone()) this.showSheet();
    else if (this.open) this.close();
    else this.show();
  }

  show(): void {
    if (this.open) return;
    this.reset();
    this.panel.hidden = false;
    this.render();
    this.hooks.onVisibilityChange(true);
  }

  close(): void {
    if (!this.open) return;
    const focused = this.panel.contains(document.activeElement);
    this.panel.hidden = true;
    this.hooks.onVisibilityChange(false);
    if (focused) document.querySelector<HTMLElement>("#tabstrip .boards-open")?.focus();
  }

  /** Phones: the same list in a sheet. */
  showSheet(): void {
    this.reset();
    this.ui.sheet("boards", "Your boards", (p) => {
      p.classList.add("boards-sheet");
      this.sheetBody = document.createElement("div");
      this.sheetBody.className = "bp";
      p.append(this.sheetBody);
      this.fill(this.sheetBody);
    });
  }

  /** The boards changed: names, tabs or pictures. Someone typing a name keeps the box. */
  refresh(): void {
    this.pictures.clear();
    if (this.editing && this.editing.mode !== "actions" && this.target()?.contains(document.activeElement)) return;
    this.render();
  }

  /** Only this board's picture changed. */
  refreshPicture(id: string): void {
    this.pictures.delete(id);
    const thumb = this.picture(id);
    for (const row of this.target()?.querySelectorAll<HTMLElement>(".bp-board") ?? [])
      if (row.dataset.board === id) this.showPicture(row, thumb);
  }

  private reset(): void {
    this.query = "";
    this.editing = null;
    this.pictures.clear();
  }

  /** Where the list is on screen now. */
  private target(): HTMLElement | null {
    if (this.sheetBody?.isConnected) return this.sheetBody;
    return this.open ? this.body : null;
  }

  private render(): void {
    const box = this.target();
    if (!box) return;
    // Rows are drawn again, so keep the place and the focus.
    const top = box.querySelector(".bp-list")?.scrollTop ?? 0;
    const focus = box.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.focus : undefined;
    this.fill(box);
    box.querySelector(".bp-list")!.scrollTop = top;
    const typing = box.querySelector<HTMLInputElement>(".bp-name");
    if (typing) {
      typing.focus({ preventScroll: true });
      typing.select();
      typing.scrollIntoView({ block: "nearest" });
    } else if (focus) [...box.querySelectorAll<HTMLElement>("[data-focus]")].find((e) => e.dataset.focus === focus)?.focus({ preventScroll: true });
    const actions = box.querySelector(".bp-actions");
    actions?.scrollIntoView({ block: "nearest" });
    // The name of the board they belong to stays in view above them.
    actions?.previousElementSibling?.scrollIntoView({ block: "nearest" });
  }

  private edit(key: string, mode: Editing["mode"] | null): void {
    this.editing = mode && { key, mode };
    this.render();
  }

  private isExpanded(key: string): boolean {
    return !!this.query.trim() || this.hooks.expanded().includes(key);
  }

  private expand(key: string, on: boolean): void {
    const rest = this.hooks.expanded().filter((k) => k !== key);
    this.hooks.setExpanded(on ? [...rest, key] : rest);
  }

  // ------------------------------------------------------------------- list

  private fill(box: HTMLElement): void {
    const tabs = this.hooks.tabs();
    const total = tabs.tabs.length + tabs.closed.filter((c) => !c.away).length;
    let find = box.querySelector<HTMLInputElement>(".bp-find input");
    if (!find) {
      const label = document.createElement("label");
      label.className = "bp-find";
      label.innerHTML = `${ICONS.search}<input type="search" placeholder="Find a board" aria-label="Find a board" autocomplete="off">`;
      find = label.querySelector("input")!;
      find.value = this.query;
      find.addEventListener("input", () => {
        this.query = find!.value;
        this.editing = null;
        this.render();
        this.target()!.querySelector(".bp-list")!.scrollTop = 0;
      });
      find.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || !this.query) return;
        e.preventDefault();
        e.stopPropagation();
        this.query = find!.value = "";
        this.render();
      });
      const list = document.createElement("div");
      list.className = "bp-list";
      list.addEventListener("scroll", () => (this.scrolledAt = performance.now()), { passive: true });
      const foot = document.createElement("div");
      foot.className = "bp-foot";
      foot.append(
        button("bp-new", "New board", () => {
          this.ui.closePopover();
          this.hooks.newBoard();
        }, ICONS.plus),
        button("bp-new-folder", "New folder", () => this.edit("", "newFolder")),
      );
      box.append(label, list, foot);
    }
    find.parentElement!.hidden = total < FIND_FROM && !this.query;

    const list = box.querySelector<HTMLElement>(".bp-list")!;
    list.replaceChildren();
    this.seen.disconnect();
    this.toDraw = [];
    const d = directory(tabs, this.hooks.labels(), this.hooks.folders(), this.query);
    const typingFolder = this.editing?.mode === "newFolder" && !this.editing.key;
    if (d.starred.length) {
      list.append(this.heading("Starred"));
      for (const r of d.starred) list.append(...this.row(r, "star"));
    }
    if (d.folders.length || typingFolder) {
      list.append(this.heading("Folders"));
      if (typingFolder) list.append(this.nameBox("Folder name", "", FOLDER_MAX, (name) => this.createFolder(name)));
      for (const f of d.folders) list.append(...this.folder(f.name, f.rows));
    }
    if (d.loose.length) {
      // The heading only helps when something else comes before these.
      if (list.childElementCount) list.append(this.heading(d.folders.length ? "Not in a folder" : "Boards", d.folders.length ? "" : undefined));
      for (const r of d.loose) list.append(...this.row(r, "loose"));
    }
    if (d.away.length) {
      const shown = this.isExpanded(AWAY);
      const head = this.fold(AWAY, "Put away", d.away.length, shown);
      head.classList.add("bp-away");
      list.append(head);
      if (shown) for (const r of d.away) list.append(...this.row(r, "away"));
    }
    if (!list.childElementCount) {
      const none = document.createElement("p");
      none.className = "bp-empty";
      none.textContent = "No board or folder has that name.";
      list.append(none);
    }
  }

  /** `drop` names the folder a board dragged here goes to. */
  private heading(text: string, drop?: string): HTMLElement {
    const h = document.createElement("h3");
    h.textContent = text;
    if (drop !== undefined) h.dataset.drop = drop;
    return h;
  }

  private fold(key: string, name: string, count: number, shown: boolean, icon = ""): HTMLElement {
    const row = document.createElement("div");
    row.className = "bp-row";
    const go = button("bp-go", name, () => {
      if (this.swallowClick || this.query.trim()) return;
      this.expand(key, !shown);
      this.editing = null;
      this.render();
    }, `<i class="bp-caret">${ICONS.chevron}</i>${icon}`);
    go.setAttribute("aria-expanded", String(shown));
    go.dataset.focus = key;
    const n = document.createElement("small");
    n.textContent = String(count);
    n.setAttribute("aria-label", count === 1 ? "1 board" : `${count} boards`);
    go.append(n);
    row.append(go);
    return row;
  }

  private folder(name: string, rows: BoardRow[]): HTMLElement[] {
    const key = folderKey(name);
    const shown = this.isExpanded(key);
    const editing = this.editing?.key === key ? this.editing.mode : null;
    if (editing === "rename")
      return [
        this.nameBox("Folder name", name, FOLDER_MAX, (to) => {
          const next = matchFolder(this.hooks.labels(), this.hooks.folders(), to);
          // Changing only the capitals is a rename too.
          const same = next.toLocaleLowerCase() === name.toLocaleLowerCase();
          this.expand(key, false);
          if (shown) this.expand(folderKey(same ? to : next), true);
          this.hooks.changeFolder(name, same ? to : next);
        }),
        ...(shown ? this.contents(rows) : []),
      ];
    const row = this.fold(key, name, rows.length, shown, FOLDER);
    row.classList.add("bp-folder");
    row.classList.toggle("has-current", !shown && rows.some((r) => r.id === this.hooks.tabs().active));
    row.dataset.drop = name;
    this.withActions(row, key, name);
    return [
      row,
      ...(editing === "actions"
        ? [
            this.actions([
              ["rename", "Rename", () => this.edit(key, "rename")],
              ["trash", "Remove folder", () => {
                this.editing = null;
                this.expand(key, false);
                this.hooks.changeFolder(name, "");
                if (rows.length) this.ui.toast(`Removed the folder “${name}”. Its boards are still in the list.`, 4000);
              }],
            ]),
          ]
        : []),
      ...(shown ? this.contents(rows) : []),
    ];
  }

  private contents(rows: BoardRow[]): HTMLElement[] {
    if (rows.length) return rows.flatMap((r) => this.row(r, "in"));
    const none = document.createElement("p");
    none.className = "bp-empty in";
    none.textContent = this.ui.isPhone() ? "Empty. Tap ⋯ on a board to move it here." : "Empty. Drag a board here.";
    return [none];
  }

  private row(r: BoardRow, where: "star" | "in" | "loose" | "away"): HTMLElement[] {
    const key = `${where}:${r.id}`;
    const editing = this.editing?.key === key ? this.editing.mode : null;
    const done = () => (this.editing = null);
    if (editing === "rename")
      return [this.nameBox("Board name", r.name, NAME_MAX, (name) => this.hooks.rename(r.id, name))];
    const active = r.id === this.hooks.tabs().active;
    const row = document.createElement("div");
    row.className = `bp-row bp-board ${where}`;
    row.dataset.board = r.id;
    if (where === "in" || where === "loose") row.dataset.drop = r.folder;
    if (this.hooks.unsaved(r.id)) row.dataset.unsaved = "true";
    const go = button("bp-go", r.name, () => {
      if (this.swallowClick) return;
      this.ui.closePopover();
      if (!active) this.hooks.show(r.id);
    }, '<i class="bp-pic"></i>');
    go.dataset.focus = key;
    if (active) go.setAttribute("aria-current", "true");
    row.append(go);
    const thumb = this.picture(r.id);
    this.showPicture(row, thumb);
    // An open board makes its own picture, and its file may be older than what is on screen.
    if (r.open) this.drawn.delete(r.id);
    else if (!thumb && !this.drawn.has(r.id)) this.seen.observe(row);
    if (r.star && where !== "star") go.insertAdjacentHTML("beforeend", `<i class="bp-star">${STAR}</i>`);
    this.withActions(row, key, r.name);
    if (where !== "away") this.draggable(go, row, r.id);
    if (editing === "move") return [row, this.moveBox(r)];
    if (editing === "newFolder")
      return [row, this.nameBox("Folder name", "", FOLDER_MAX, (name) => this.moveTo(r.id, this.createFolder(name)))];
    if (editing !== "actions") return [row];
    if (where === "away")
      return [
        row,
        this.actions([
          ["eye", "Back to the list", () => {
            done();
            this.hooks.putAway(r.id, false);
          }],
          ["rename", "Rename", () => this.edit(key, "rename")],
        ]),
      ];
    return [
      row,
      this.actions([
        ["rename", "Rename", () => this.edit(key, "rename")],
        ["open", "Move to folder", () => this.edit(key, "move")],
        [STAR, r.star ? "Remove star" : "Star", () => {
          done();
          this.hooks.star(r.id, !r.star);
        }],
        // A board is closed first and put away after, so nothing on screen disappears.
        ...(r.open
          ? this.hooks.tabs().tabs.length > 1
            ? [["close", "Close tab", () => {
                done();
                this.ui.closePopover();
                this.hooks.close(r.id);
              }] as const]
            : []
          : [["eyeOff", "Put away", () => {
              done();
              this.hooks.putAway(r.id, true);
              this.ui.toast(`“${r.name}” is under Put away, at the end of the list.`, 3500);
            }] as const]),
      ]),
    ];
  }

  private picture(id: string): string | undefined {
    if (!this.pictures.has(id)) this.pictures.set(id, this.hooks.thumb(id));
    return this.pictures.get(id) ?? this.drawn.get(id) ?? undefined;
  }

  private showPicture(row: HTMLElement, thumb: string | undefined): void {
    const pic = row.querySelector(".bp-pic")!;
    if (!thumb) {
      pic.innerHTML = ICONS.boards;
      return;
    }
    const img = document.createElement("img");
    img.alt = "";
    img.draggable = false;
    img.src = thumb;
    pic.replaceChildren(img);
  }

  /** One board at a time, and only while the list stands still. */
  private async drawNext(): Promise<void> {
    if (this.drawing) return;
    this.drawing = true;
    try {
      while (this.toDraw.length && this.target()) {
        await new Promise((next) => setTimeout(next, 60));
        if (this.scrolling) continue;
        const id = this.toDraw.shift();
        if (!id || this.drawn.has(id)) continue;
        const thumb = await this.hooks.drawThumb(id);
        if (thumb === undefined) continue;
        this.drawn.set(id, thumb);
        this.refreshPicture(id);
      }
    } finally {
      this.drawing = false;
    }
  }

  // ---------------------------------------------------------------- actions

  private withActions(row: HTMLElement, key: string, name: string): void {
    const more = button("bp-more", "", () => this.edit(key, this.editing?.key === key ? null : "actions"), ICONS.more);
    more.setAttribute("aria-label", `More for ${name}`);
    more.setAttribute("aria-expanded", String(this.editing?.key === key));
    more.dataset.focus = `more:${key}`;
    row.append(more);
    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      // A long press sends this before the finger lifts; its click must not open the board.
      this.swallowNextClick();
      if (this.editing?.key !== key) this.edit(key, "actions");
    });
  }

  private actions(items: readonly (readonly [icon: IconName | typeof STAR, label: string, run: () => void])[]): HTMLElement {
    const box = document.createElement("div");
    box.className = "bp-actions";
    for (const [icon, label, run] of items) box.append(button("", label, run, icon === STAR ? STAR : ICONS[icon as IconName]));
    return box;
  }

  private moveBox(r: BoardRow): HTMLElement {
    const box = document.createElement("div");
    box.className = "bp-actions bp-move";
    const all = directory(this.hooks.tabs(), this.hooks.labels(), this.hooks.folders()).folders;
    for (const f of all) if (f.name !== r.folder) box.append(button("", f.name, () => this.moveTo(r.id, f.name), FOLDER));
    if (r.folder) box.append(button("", "No folder", () => this.moveTo(r.id, ""), ICONS.boards));
    box.append(button("", "New folder…", () => this.edit(this.editing!.key, "newFolder"), ICONS.plus));
    return box;
  }

  private moveTo(id: string, folder: string): void {
    this.editing = null;
    if (folder) this.expand(folderKey(folder), true);
    this.hooks.move(id, folder);
  }

  /** Returns the folder's name: an existing one when she typed that. */
  private createFolder(typed: string): string {
    const name = matchFolder(this.hooks.labels(), this.hooks.folders(), typed);
    this.expand(folderKey(name), true);
    this.hooks.addFolder(name);
    return name;
  }

  /** Enter or Done keeps the name, Esc goes back. */
  private nameBox(label: string, value: string, max: number, save: (name: string) => void): HTMLElement {
    const form = document.createElement("form");
    form.className = "bp-form";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "bp-name";
    input.value = value;
    input.maxLength = max;
    input.placeholder = label;
    input.setAttribute("aria-label", label);
    const ok = document.createElement("button");
    ok.type = "submit";
    ok.textContent = "Done";
    form.append(input, ok);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = input.value.trim();
      this.editing = null;
      if (name && name !== value) save(name);
      this.render();
    });
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key !== "Escape") return;
      e.preventDefault();
      this.editing = null;
      this.render();
    });
    return form;
  }

  // ------------------------------------------------------------------- drag

  /** With a mouse or pen a board can be dragged onto a folder. Fingers scroll, and use Move to folder. */
  private draggable(go: HTMLElement, row: HTMLElement, id: string): void {
    go.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.pointerType === "touch") return;
      this.drag = { id, row, x: e.clientX, y: e.clientY, pointer: e.pointerId, moving: false, over: null, atX: e.clientX, atY: e.clientY };
    });
  }

  private dragTo(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    d.atX = e.clientX;
    d.atY = e.clientY;
    if (!d.moving) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_PX) return;
      d.moving = true;
      d.row.classList.add("dragging");
      requestAnimationFrame(() => this.scrollAtEdge());
    }
    this.dragOver();
  }

  /** A board held near the top or bottom of the list scrolls it, faster closer to the edge. */
  private scrollAtEdge(): void {
    const d = this.drag;
    const list = this.target()?.querySelector(".bp-list");
    if (!d?.moving || !list) return;
    const box = list.getBoundingClientRect();
    if (d.atX >= box.left && d.atX <= box.right) {
      const up = box.top + EDGE_PX - d.atY;
      const down = d.atY - (box.bottom - EDGE_PX);
      const by = up > 0 ? -up : Math.max(0, down);
      if (by) {
        list.scrollTop += Math.sign(by) * Math.ceil((Math.min(Math.abs(by), EDGE_PX) / EDGE_PX) * 14);
        this.dragOver();
      }
    }
    requestAnimationFrame(() => this.scrollAtEdge());
  }

  private dragOver(): void {
    const d = this.drag;
    if (!d) return;
    const over = (document.elementFromPoint(d.atX, d.atY)?.closest("[data-drop]") ?? null) as HTMLElement | null;
    if (over === d.over) return;
    d.over?.classList.remove("drop");
    over?.classList.add("drop");
    d.over = over;
  }

  private drop(e: PointerEvent, keep: boolean): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    this.drag = null;
    if (!d.moving) return;
    d.row.classList.remove("dragging");
    d.over?.classList.remove("drop");
    this.swallowNextClick();
    const folder = d.over?.dataset.drop;
    if (keep && folder !== undefined && folder !== (this.hooks.labels()[d.id]?.collection ?? "")) this.moveTo(d.id, folder);
  }

  private swallowNextClick(): void {
    this.swallowClick = true;
    window.addEventListener("pointerdown", () => (this.swallowClick = false), { capture: true, once: true });
    setTimeout(() => (this.swallowClick = false), 700);
  }
}
