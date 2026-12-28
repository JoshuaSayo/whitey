import { countCommand, oftenUsed } from "../model/habits";
import { habits } from "../platform/habits";
import { ICONS, LOGO, type IconName } from "./icons";
import { keymap } from "./keymap";
import type { AppActions } from "./ui";
import "./mainMenu.css";

interface Command {
  icon: IconName;
  label: string;
  run: () => void;
  key?: string;
  terms?: string;
  id?: string;
  count?: number;
}

interface Category {
  icon: IconName;
  label: string;
  commands: Command[];
}

interface MenuOptions {
  readOnly: boolean;
  phone: boolean;
  updated: boolean;
  close(): void;
  customize(): void;
  hideToolbar(): void;
  background(): void;
  spots(): void;
}

const updateLabel = (ready: boolean) => ready ? "Update available" : "Check for updates";

/** A background check may finish while a category or search result already has focus. */
export function showMenuUpdate(menu: HTMLElement, ready: boolean): void {
  menu.classList.toggle("has-update", ready);
  const label = menu.querySelector('[data-menu="update"] > span');
  if (label) label.textContent = updateLabel(ready);
}

export function buildMainMenu(menu: HTMLElement, a: AppActions, options: MenuOptions): void {
  const mobile = a.isMobile();
  const quick: Command[] = [
    { icon: "newBoard", label: "New", key: "newBoard", terms: "new board templates", id: "new-board", run: () => a.newBoard() },
    { icon: "open", label: "Open", key: "open", terms: "open board file", run: () => a.openBoard() },
    { icon: "save", label: "Save", key: "save", terms: "save board", run: () => a.saveNow() },
    { icon: "exportImage", label: "Export", key: "export", terms: "export as png jpg jpeg pdf svg", run: () => a.exportBoard() },
  ];
  const drawing: Command[] = options.readOnly ? [] : [
    { icon: "pose", label: "Draw with Whitey", terms: "3D mannequin poses hands figure sketch anatomy", run: () => a.poses() },
    { icon: "tour", label: "Drawing Academy", terms: "learn lessons practice tutorials", run: () => a.academy() },
    { icon: "straighten", label: "Drawing aids", terms: "guides ruler perspective grid symmetry ellipse oval curve steady stabilizer stabiliser mirror", run: () => a.guides() },
  ];
  const boards: Category = {
    icon: "boards", label: "Boards & backups",
    commands: [{ icon: "boards", label: "All boards", key: "boards", terms: "organize folder directory collection project star starred favorites favourites sidebar panel", run: () => a.toggleBoards() },
      { icon: "link", label: "Backlinks", terms: "incoming links", run: () => a.backlinks() },
      { icon: "recent", label: "Recent boards", id: "recent", count: a.recentFiles().length, run: () => a.showRecent() }],
  };
  const count = a.recentlyClosedCount();
  if (count) boards.commands.push({
    icon: "boards", label: "Recently closed tabs", key: "reopenTab", terms: "reopen tab", id: "closed", count, run: () => a.showRecentlyClosed(),
  });
  boards.commands.push(
    { icon: "duplicate", label: "Save a copy", key: "saveCopy", terms: "save as", run: () => a.saveCopy() },
    { icon: "boards", label: "Device handoff", terms: "move transfer receive computer android phone copy check", run: () => a.deviceHandoff() },
    { icon: "backup", label: "Restore a backup", terms: "restore from a backup", run: () => a.showBackups() },
    { icon: "save", label: "Back up all boards", terms: "backup everything export one file uninstall new phone", run: () => a.backupAll() },
    { icon: "open", label: "Restore all boards", terms: "import backup everything from a file reinstall new phone", run: () => a.restoreAll() },
  );
  if (!options.readOnly) boards.commands.push({
    icon: "pdf", label: "Add PDF pages", terms: "import document scan reference", run: () => a.insertPdf(),
  });
  boards.commands.push({
    icon: "boardFrame", label: "Frames to PDF", terms: "mark up annotate export pages order", run: () => a.reviewPages(),
  });
  const view: Category = {
    icon: "layers", label: "View & layers",
    commands: [
      { icon: "search", label: "Find on board", key: "find", terms: "search handwriting", run: () => a.openFind() },
      { icon: "minimap", label: "Mini-map", key: "minimap", terms: "minimap overview", run: () => a.toggleMiniMap() },
      { icon: "spot", label: "Saved places", terms: "view spots", run: options.spots },
      { icon: "layers", label: "View layers", run: () => a.toggleLayers() },
      { icon: "present", label: "Present", key: "present", terms: "slides presentation", run: () => a.togglePresent() },
    ],
  };
  const comics: Category = {
    icon: "panels", label: "Comics & replay",
    commands: [
      { icon: "panels", label: "Panels & reader", terms: "comics webtoon", run: () => a.studio("reader") },
      { icon: "movie", label: "Time-lapse", terms: "timelapse video replay recording", run: () => a.openReplay() },
    ],
  };
  const workspace: Category = {
    icon: "toolbar", label: "Workspace",
    commands: [
      { icon: "toolbar", label: options.phone ? "Change the dock" : "Customize toolbar", terms: "customize toolbar change the dock", run: options.customize },
      { icon: "focus", label: "Hide the toolbar", key: "focus", terms: "focus", run: options.hideToolbar },
      { icon: "background", label: "Board background", terms: "change paper color pattern", run: options.background },
      { icon: "settings", label: "Preferences", key: mobile ? undefined : "preferences", terms: "settings shortcuts", run: () => a.openPreferences() },
    ],
  };
  if (!options.readOnly) {
    comics.commands.unshift({
      icon: "dialogue", label: "Lettering, script & My Stuff", terms: "speech bubbles balloons comics", run: () => a.comics("draw"),
    }, {
      icon: "panels", label: "Panel layouts", terms: "comics webtoon rows ready-made page grid", run: () => a.comics("panels"),
    });
    workspace.commands.unshift({
      icon: "palette", label: "QuickMenu", terms: "quick pen menu", run: () => a.quick.open(innerWidth / 2, innerHeight / 2),
    });
  }
  const help: Category = {
    icon: "help", label: "Help & updates",
    commands: [
      { icon: "help", label: "How to use Whitey", key: "help", terms: "help manual", run: () => a.openManual() },
      { icon: "tour", label: "Replay the welcome tour", run: () => a.startTour() },
    ],
  };
  const canUpdate = a.canCheckForUpdates();
  if (canUpdate) help.commands.push({
    icon: "update", id: "update", get label() { return updateLabel(menu.classList.contains("has-update")); },
    terms: "check for updates", run: () => a.checkForUpdates(true),
  });
  help.commands.push(
    { icon: "releaseNotes", label: "Release notes", terms: "changelog what's new", run: () => a.showReleaseNotes() },
    { icon: "info", label: "About Whitey", terms: "version", run: () => a.showAbout() },
  );
  const categories = [boards, view, comics, workspace, help];
  const commands = [...quick, ...drawing, ...categories.flatMap((group) => group.commands)];

  menu.classList.add("main-menu");
  menu.classList.toggle("has-update", options.updated);
  menu.tabIndex = -1;
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-label", "Whitey menu");
  menu.innerHTML = `<label class="command-search">${ICONS.search}
    <input type="search" aria-label="Search commands" placeholder="Search commands" autocomplete="off" spellcheck="false">
    <kbd aria-hidden="true">/</kbd></label>`;
  const search = menu.querySelector("input")!;
  const list = document.createElement("div");
  list.className = "command-list";
  menu.append(list);

  function row(icon: string, label: string, run: () => void, key?: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "menu-item";
    button.innerHTML = icon;
    const text = document.createElement("span");
    text.textContent = label;
    button.append(text);
    if (key) {
      const hint = document.createElement("kbd");
      hint.textContent = key;
      hint.setAttribute("aria-hidden", "true");
      button.append(hint);
    }
    button.onclick = run;
    return button;
  }

  const buried = categories.flatMap((group) => group.commands);
  function command(item: Command): HTMLButtonElement {
    const key = item.key ? keymap.label(item.key) : "";
    const button = row(ICONS[item.icon], item.label, () => {
      options.close();
      if (buried.includes(item)) habits.change((h) => countCommand(h, item.label));
      item.run();
    }, item.count ? undefined : key);
    if (item.id) button.dataset.menu = item.id;
    if (item.count) {
      const badge = document.createElement("span");
      badge.className = "menu-count";
      badge.textContent = String(item.count);
      button.append(badge);
    }
    if (key) button.title = item.label + " (" + key + ")";
    return button;
  }

  function chevron(button: HTMLButtonElement): void {
    button.insertAdjacentHTML("beforeend", ICONS.right);
    button.lastElementChild!.classList.add("command-next");
  }

  const home = document.createElement("div");
  home.className = "command-home";
  const shortcuts = document.createElement("div");
  shortcuts.className = "command-quick";
  shortcuts.append(...quick.map(command));
  home.append(shortcuts);
  if (drawing.length) {
    const draw = command(drawing[0]);
    draw.classList.add("command-draw");
    draw.querySelector("svg")!.outerHTML = LOGO;
    chevron(draw);
    const aids = document.createElement("div");
    aids.className = "command-aids";
    aids.append(...drawing.slice(1).map(command));
    home.append(draw, aids);
  }
  // Only an extra row: the menu itself keeps its order, so nothing she knows moves.
  const often = oftenUsed(habits.load(), buried.map((c) => c.label));
  if (often.length) {
    const row = document.createElement("div");
    row.className = "command-often";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "You use often");
    const title = document.createElement("p");
    title.textContent = "You use often";
    row.append(title, ...often.map((label) => command(buried.find((c) => c.label === label)!)));
    home.append(row);
  }
  const groups = document.createElement("div");
  groups.className = "command-groups";
  home.append(groups);
  list.append(home);

  let anchor: HTMLButtonElement | null = null;
  function reset(): void {
    search.value = "";
    list.replaceChildren(home);
    (anchor ?? search).focus();
    anchor = null;
  }
  function enter(group: Category, button: HTMLButtonElement): void {
    anchor = button;
    const back = row(ICONS.left, group.label, reset, "Esc");
    back.classList.add("command-back");
    back.setAttribute("aria-label", "Back to menu from " + group.label);
    list.replaceChildren(back, ...group.commands.map(command));
    list.scrollTop = 0;
    back.focus({ preventScroll: true });
  }
  for (const group of categories) {
    const button = row(ICONS[group.icon], group.label, () => enter(group, button));
    if (group === help && canUpdate) {
      const badge = document.createElement("span");
      badge.textContent = "Update";
      badge.className = "command-update";
      badge.setAttribute("role", "status");
      button.setAttribute("aria-label", group.label);
      button.append(badge);
    }
    chevron(button);
    groups.append(button);
  }

  search.oninput = () => {
    anchor = null;
    list.scrollTop = 0;
    const query = search.value.trim().toLowerCase();
    if (!query) {
      list.replaceChildren(home);
      return;
    }
    // Match the earlier captions too, including “View spots (saved places)…”.
    const plain = query.replace(/[()…]|\.{3}/g, " ").trim();
    const terms = (plain || query).split(/\s+/);
    const matches = commands.filter((item) => {
      const words = [item.label, item.terms, item.key && keymap.label(item.key)].join(" ").toLowerCase();
      return terms.every((term) => words.includes(term));
    });
    list.replaceChildren(...matches.map(command));
    if (!matches.length) {
      const empty = document.createElement("p");
      empty.setAttribute("role", "status");
      empty.textContent = "No matching command. Try “layers” or “export”.";
      list.append(empty);
    }
  };

  menu.onkeydown = (event) => {
    if (event.isComposing) { event.stopPropagation(); return; }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    if (/^F\d+$/.test(key)) return;
    // Space activates a button here. It must not also start panning the board.
    event.stopPropagation();
    if (key === "Escape") {
      if (anchor || search.value) reset();
      else options.close();
    } else if (key === "/" && event.target !== search) search.focus();
    else if (key === "Enter" && event.target === search && search.value.trim()) list.querySelector("button")?.click();
    else if (key === "ArrowDown" || key === "ArrowUp" || key === "Tab") {
      const rows: HTMLElement[] = Array.from(list.querySelectorAll("button"));
      if (key === "Tab") rows.unshift(search);
      const index = rows.indexOf(document.activeElement as HTMLElement);
      const down = key === "ArrowDown" || (key === "Tab" && !event.shiftKey);
      if (index < 0) (down ? rows[0] : rows.at(-1))?.focus();
      else rows[(index + (down ? 1 : -1) + rows.length) % rows.length].focus();
    } else return;
    event.preventDefault();
  };
}
