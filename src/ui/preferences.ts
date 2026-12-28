import {
  KEY_ACTIONS,
  KEY_GROUPS,
  FIXED_KEYS,
  MAX_KEYS,
  assignKey,
  changedCount,
  comboFromEvent,
  comboFromMouse,
  comboLabel,
  isChanged,
  keyAction,
  removeKey,
  resetAction,
  resolveBindings,
  type KeyGroup,
  type KeyOverrides,
} from "../model/keybinds";
import { AUTOSAVE_CHOICES, BACKUP_CHOICES, DEFAULT_AUTOSAVE, DEFAULT_BACKUP_MINUTES, THEME_CHOICES, WHEEL_CHOICES, type AutosaveMode, type BackupMinutes, type ThemeMode, type WheelMode } from "../model/prefs";
import {
  DEFAULT_HIGHLIGHTER_COLOR,
  DEFAULT_NOTE_COLOR,
  MAX_COLORS,
  NOTE_PAPERS,
  STARTER_THEMES,
  WHITEY_PALETTE,
  addColor,
  addPalette,
  deletePalette,
  describeColor,
  removeColorAt,
  samePalette,
  setColorAt,
  shiftColors,
  updatePalette,
  type Palette,
} from "../model/palettes";
import {
  DOCK_CHOICES,
  DOCK_MAX,
  TOOLBAR_POSITIONS,
  defaultToolbar,
  isDefaultToolbar,
  itemInfo,
  nudgeItem,
  setHidden,
  setInDock,
  type ToolbarLayout,
} from "../model/toolbar";
import { BUILTIN_FONTS, CLASSIC, FONT_SAMPLE } from "../model/fonts";
import type { FontEntry } from "../model/fonts";
import type { FontStore } from "../editor/fonts";
import { colorWheel } from "./color-wheel";
import { ICONS, type IconName } from "./icons";
import { keymap } from "./keymap";
import type { PenControls } from "../model/pen-controls";
import { penPage } from "./pen-settings";
import { STEADY_HINT, steadyPad, steadySlider, type SteadyTool } from "./steady";

import { isFontFile } from "../model/fonts";
import type { FileCandidate } from "../platform/platform";

export type PrefsSection = "pen" | "general" | "colors" | "fonts" | "toolbar" | "saving" | "keys";

/** What the Preferences page reads and changes; the app keeps and saves the values. */
export interface PrefsHooks {
  penControls(): PenControls;
  changePenControls(value: PenControls): void;
  mobile: boolean;
  fingerDraws(): boolean;
  setFingerDraws(on: boolean): void;
  alignmentGuides(): boolean;
  setAlignmentGuides(on: boolean): void;
  connectOnHold(): boolean;
  setConnectOnHold(on: boolean): void;
  straighten(): boolean;
  setStraighten(on: boolean): void;
  /** Steady lines (0 to 10) for the pen and the highlighter. */
  steady(tool: SteadyTool): number;
  setSteady(tool: SteadyTool, level: number): void;
  /** Whether Whitey remembers corrected words or how she writes numbers. */
  hasLearned(): boolean;
  forgetLearned(): void;
  /** Board tabs down the left side instead of along the top. */
  sideTabs(): boolean;
  setSideTabs(on: boolean): void;
  canAutoUpdate(): boolean;
  autoUpdate(): boolean;
  setAutoUpdate(on: boolean): void;
  canAutostart(): boolean;
  autostartOn(): boolean;
  /** Keep Whitey on top of other windows (the same as the pin button and Ctrl+T). */
  pinned(): boolean;
  setPinned(on: boolean): Promise<void>;
  setAutostart(on: boolean): Promise<void>;
  autosave(): AutosaveMode;
  setAutosave(m: AutosaveMode): void;
  reviewFiles(reviewed?: FileCandidate[]): Promise<FileCandidate[]>;
  backupMinutes(): BackupMinutes;
  remindBackup(): boolean;
  setRemindBackup(on: boolean): void;
  setBackupMinutes(n: BackupMinutes): void;
  /** Show "Save your progress first?" before every new board, not only when something is unsaved. */
  askNewBoard(): boolean;
  setAskNewBoard(on: boolean): void;
  /** Light, dark, or the same as the device. */
  theme(): ThemeMode;
  setTheme(m: ThemeMode): void;
  /** What the mouse wheel does on the board (Ctrl+wheel does the other). */
  wheel(): WheelMode;
  setWheel(m: WheelMode): void;
  keyOverrides(): KeyOverrides;
  setKeyOverrides(o: KeyOverrides): void;
  palettes(): Palette[];
  activePalette(): string;
  setPalettes(list: Palette[], active: string): void;
  /** Paper for new sticky notes. */
  noteColor(): string;
  setNoteColor(hex: string): void;
  /** The highlighter's color. */
  hlColor(): string;
  setHlColor(hex: string): void;
  /** Her toolbar: order, hidden buttons, where it sits, the phone dock. */
  toolbar(): ToolbarLayout;
  setToolbar(t: ToolbarLayout): void;
  /** True while the phone layout (dock along the bottom) is showing. */
  isPhone(): boolean;
  /** Close Preferences and let the toolbar buttons wiggle (Customize toolbar). */
  customizeToolbar(): void;
  /** Every preference on this page back to how Whitey came. */
  resetEverything(): Promise<void>;
  /** Whitey's fonts, hers, and the one new text boxes start with. */
  fonts: FontStore;
  /** Choose font files and add them to her fonts. */
  addFonts(): Promise<FontEntry[]>;
  /** Open the writing window for a new handwriting font or the one in `file`, then come back here. */
  makeHandwriting(file?: string): void;
  /** Save the handwriting font in `file` for other apps. */
  exportHandwriting(file: string): void;
  /** Where her font files are kept, to tell her (empty on Android). */
  fontsFolder(): Promise<string>;
}

const SECTIONS: { id: PrefsSection; label: string; icon: IconName; desktopOnly?: true }[] = [
  { id: "general", label: "General", icon: "settings" },
  { id: "pen", label: "Pen and buttons", icon: "pen" },
  { id: "colors", label: "Colors", icon: "palette" },
  { id: "fonts", label: "Fonts", icon: "text" },
  { id: "toolbar", label: "Toolbar", icon: "toolbar" },
  { id: "saving", label: "Saving", icon: "saveClock" },
  { id: "keys", label: "Keyboard shortcuts", icon: "keyboard", desktopOnly: true },
];

/** A soft color per group of shortcuts, from the sticky-note colors. */
const GROUP_TINT: Record<KeyGroup, string> = {
  tools: "#e6defc",
  drawing: "#ffe0cc",
  edit: "#d6f2e0",
  view: "#d7ebfb",
  boards: "#fbe0e6",
  file: "#fff1b8",
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function switchRow(
  label: string, hint: string, on: boolean, change: (on: boolean) => void | Promise<void>, id: string,
  readBack?: () => boolean,
): HTMLElement {
  const row = el("div", "pref-row");
  const words = el("div", "pref-words");
  words.append(el("div", "pref-label", label));
  if (hint) words.append(el("div", "pref-hint", hint));
  const sw = el("button", "pref-switch");
  sw.type = "button";
  sw.setAttribute("role", "switch");
  sw.setAttribute("aria-checked", String(on));
  sw.setAttribute("aria-label", label);
  sw.dataset.pref = id;
  sw.innerHTML = "<span></span>";
  sw.addEventListener("click", async () => {
    if (sw.ariaBusy === "true") return;
    const next = sw.getAttribute("aria-checked") !== "true";
    if (!readBack) {
      sw.setAttribute("aria-checked", String(next));
      return change(next);
    }
    // Keep focus while Windows confirms the change. It can refuse a write.
    sw.ariaBusy = "true";
    try {
      await change(next);
    } finally {
      sw.setAttribute("aria-checked", String(readBack()));
      sw.ariaBusy = "false";
    }
  });
  row.append(words, sw);
  return row;
}

/**
 * Menu > Workspace > Preferences: General switches, Saving (how often it saves and backs up)
 * and, on the desktop, the keyboard shortcuts editor.
 */
export function buildPreferences(root: HTMLElement, close: () => void, hooks: PrefsHooks, start: PrefsSection = "general"): void {
  root.classList.add("prefs-dlg");
  const sections = SECTIONS.filter((s) => !(s.desktopOnly && hooks.mobile));
  let current: PrefsSection = sections.some((s) => s.id === start) ? start : "general";

  const head = el("div", "prefs-head");
  head.innerHTML = `<h2>${ICONS.settings}<span>Preferences</span></h2>`;
  const x = el("button", "prefs-close");
  x.type = "button";
  x.setAttribute("aria-label", "Close preferences");
  x.innerHTML = ICONS.close;
  x.addEventListener("click", close);
  head.append(x);

  const nav = el("nav", "prefs-nav");
  nav.setAttribute("role", "tablist");
  const pane = el("section", "prefs-pane");
  pane.setAttribute("role", "tabpanel");
  const body = el("div", "prefs-body");
  body.append(nav, pane);
  root.append(head, body);

  // The shortcuts editor listens for keys while a key cap is waiting.
  let stopKeys: (() => void) | null = null;

  const show = (id: PrefsSection) => {
    stopKeys?.();
    stopKeys = null;
    current = id;
    for (const b of nav.querySelectorAll<HTMLButtonElement>("button")) {
      b.setAttribute("aria-selected", String(b.dataset.section === id));
    }
    pane.replaceChildren();
    pane.scrollTop = 0;
    pane.dataset.section = id;
    if (id === "general") general(pane, hooks, show);
    else if (id === "pen") penPage(pane, hooks);
    else if (id === "colors") colorsPane(pane, hooks);
    else if (id === "fonts") fontsPane(pane, hooks);
    else if (id === "toolbar") toolbarPane(pane, hooks, close);
    else if (id === "saving") saving(pane, hooks);
    else stopKeys = shortcuts(pane, hooks, root);
  };

  for (const s of sections) {
    const b = el("button");
    b.type = "button";
    b.dataset.section = s.id;
    b.setAttribute("role", "tab");
    b.innerHTML = `${ICONS[s.icon]}<span>${s.label}</span>`;
    b.addEventListener("click", () => show(s.id));
    nav.append(b);
  }
  show(current);
  // Start with the keyboard on the section list, not the close button.
  nav.querySelector<HTMLButtonElement>(`[data-section="${current}"]`)?.setAttribute("autofocus", "");
  root.closest("dialog")?.addEventListener("close", () => stopKeys?.(), { once: true });
}

// ------------------------------------------------------------------ general

function general(pane: HTMLElement, hooks: PrefsHooks, reopen: (id: PrefsSection) => void): void {
  pane.append(el("h3", "", "General"), themeCard(hooks));
  // Drawing: how the pen feels.
  const draw = el("div", "pref-card");
  draw.dataset.prefCard = "drawing";
  draw.append(el("div", "pref-label", "Drawing"));
  if (hooks.mobile) {
    draw.append(
      switchRow(
        "Draw with finger",
        "Off: one finger moves the board and you draw with a pen.",
        hooks.fingerDraws(),
        (on) => hooks.setFingerDraws(on),
        "finger",
      ),
    );
  }
  draw.append(
    switchRow(
      "Hold to straighten",
      "Hold the pen still at the end of a line or shape to make it neat.",
      hooks.straighten(),
      (on) => hooks.setStraighten(on),
      "straighten",
    ),
    switchRow(
      "Connect on hold",
      "When you hold to straighten a pen line or arrow between two items, attach its ends to them.",
      hooks.connectOnHold(),
      (on) => hooks.setConnectOnHold(on),
      "connect-on-hold",
    ),
    switchRow(
      "Alignment guides",
      "Snap items to nearby edges, centers and equal gaps as you move them.",
      hooks.alignmentGuides(),
      (on) => hooks.setAlignmentGuides(on),
      "alignment-guides",
    ),
  );
  // Steady lines: one level for the pen, one for the highlighter, and a pad to try the last one moved.
  let trying: SteadyTool = "pen";
  const steadyBox = el("div", "steady-prefs");
  steadyBox.append(el("div", "pref-hint", STEADY_HINT));
  for (const tool of ["pen", "highlighter"] as const) {
    const row = steadySlider(tool, hooks.steady(tool), (level) => {
      trying = tool;
      hooks.setSteady(tool, level);
    });
    row.addEventListener("pointerdown", () => (trying = tool));
    steadyBox.append(row);
  }
  steadyBox.append(
    steadyPad(
      () => hooks.steady(trying),
      () => trying,
    ),
  );
  draw.append(steadyBox);
  pane.append(draw, learnedCard(hooks));

  const card = el("div", "pref-card");
  if (hooks.canAutoUpdate()) {
    card.append(
      switchRow(
        "Look for updates by itself",
        "Whitey only asks; nothing installs without you.",
        hooks.autoUpdate(),
        (on) => hooks.setAutoUpdate(on),
        "autoUpdate",
      ),
    );
  }
  if (card.childElementCount > 0) pane.append(card);
  // The window: on top of others, and opening by itself (Windows only).
  if (!hooks.mobile) {
    const win = el("div", "pref-card");
    win.dataset.prefCard = "window";
    win.append(el("div", "pref-label", "Window"));
    win.append(
      switchRow(
        "Keep Whitey on top of other windows",
        "The same as the pin button on the toolbar, or Ctrl+T.",
        hooks.pinned(),
        (on) => hooks.setPinned(on),
        "pin",
      ),
    );
    if (hooks.canAutostart()) {
      win.append(
        switchRow(
          "Open Whitey when Windows starts",
          "Whitey opens by itself, just as you left it.",
          hooks.autostartOn(),
          (on) => hooks.setAutostart(on),
          "autostart",
          hooks.autostartOn,
        ),
      );
    }
    pane.append(win);
  }

  if (!hooks.isPhone()) {
    const tabs = el("div", "pref-card");
    tabs.dataset.prefCard = "tabs";
    tabs.append(
      el("div", "pref-label", "Board tabs"),
      switchRow(
        "Tabs down the side",
        "A list on the left with room for longer names. A narrow window keeps the tabs along the top.",
        hooks.sideTabs(),
        (on) => hooks.setSideTabs(on),
        "side-tabs",
        hooks.sideTabs,
      ),
    );
    pane.append(tabs);
  }

  // Two taps, so a stray click can't undo all her choices.
  const reset = el("div", "pref-reset-all");
  const btn = el("button", "pref-ghost", "Reset all preferences");
  btn.type = "button";
  btn.dataset.pref = "resetAll";
  let armed = false;
  btn.addEventListener("click", async () => {
    if (!armed) {
      armed = true;
      btn.textContent = "Sure? Tap again to reset everything";
      btn.classList.add("armed");
      setTimeout(() => {
        armed = false;
        btn.textContent = "Reset all preferences";
        btn.classList.remove("armed");
      }, 4000);
      return;
    }
    await hooks.resetEverything();
    reopen("general");
  });
  reset.append(btn, el("span", "pref-hint", "Shortcuts, colors, the toolbar, saving, pen controls, Steady lines and these switches go back to how Whitey came. Your boards stay as they are."));
  pane.append(reset);
}

function learnedCard(hooks: PrefsHooks): HTMLElement {
  const card = el("div", "pref-card");
  card.dataset.prefCard = "learned";
  const hint = el("div", "pref-hint", "Whitey remembers words you correct in Make it text, Ideas to sticky notes and Brain dump, how you write numbers in tables and sums, the menu commands you use often and when you like to be reminded. This stays on this device, not in your boards or backups.");
  const status = el("div", "pref-hint");
  status.setAttribute("role", "status");
  const forget = twoTap("Forget what it learned", "Sure? Tap again to forget", "trash", () => {
    hooks.forgetLearned();
    paint("Forgotten. Whitey starts learning again.");
  });
  const paint = (empty: string) => {
    forget.hidden = !hooks.hasLearned();
    status.textContent = forget.hidden ? empty : "";
  };
  paint("Nothing learned yet.");
  card.append(el("div", "pref-label", "What Whitey learned"), hint, status, forget);
  return card;
}

// ------------------------------------------------------------------ fonts

/**
 * Every font with a sample line: Whitey's five, then hers (add OTF/TTF files,
 * remove her own), and which one new text boxes start with.
 */
function fontsPane(pane: HTMLElement, hooks: PrefsHooks): void {
  const fonts = hooks.fonts;
  fonts.preloadAll();
  const redraw = () => {
    const top = pane.scrollTop;
    pane.replaceChildren();
    fontsPane(pane, hooks);
    pane.scrollTop = top;
  };
  pane.append(el("h3", "", "Fonts"));
  pane.append(
    el("p", "pref-hint pref-lead", "Select a text box on the board, then pick its font from the Font list above it. New text boxes start in the font marked “New text”."),
  );

  const row = (ref: string, name: string, kind: string, mine: boolean, written = false): HTMLElement => {
    const r = el("div", "pref-row font-row");
    r.dataset.font = ref;
    const words = el("div", "pref-words");
    // The name stays in Whitey's own letters (a decorative font can be hard to read); the sample shows the font.
    const label = el("div", "pref-label font-label", name);
    const family = fonts.stackFor({ font: ref === CLASSIC ? undefined : ref });
    const sample = el("div", "font-sample", FONT_SAMPLE);
    sample.style.fontFamily = family;
    words.append(label, el("div", "pref-hint", kind), sample);
    r.append(words);
    const isDefault = fonts.defaultFont === ref;
    const use = el("button", isDefault ? "pref-chip on" : "pref-chip", isDefault ? "New text" : "Use for new text");
    use.type = "button";
    use.dataset.pref = "defaultFont";
    use.setAttribute("aria-pressed", String(isDefault));
    use.setAttribute("aria-label", isDefault ? `New text boxes start in ${name}` : `Start new text boxes in ${name}`);
    use.addEventListener("click", () => {
      if (isDefault) return;
      fonts.setDefault(ref);
      redraw();
    });
    r.append(use);
    if (written) {
      const out = el("button", "pref-chip", "Export");
      out.type = "button";
      out.dataset.tip = "Save as a font file for other apps";
      out.setAttribute("aria-label", `Export ${name} for other apps`);
      out.addEventListener("click", () => hooks.exportHandwriting(ref));
      r.append(out);
      const edit = el("button", "pref-icon-btn");
      edit.type = "button";
      edit.innerHTML = ICONS.pen;
      edit.dataset.tip = "Add or rewrite letters";
      edit.setAttribute("aria-label", `Edit ${name}`);
      edit.addEventListener("click", () => hooks.makeHandwriting(ref));
      r.append(edit);
    }
    if (mine) {
      // Two taps, so a stray click can't take a font away.
      const del = el("button", "pref-icon-btn font-remove");
      del.type = "button";
      del.innerHTML = ICONS.trash;
      del.dataset.tip = "Remove from your fonts (text that already uses it keeps it)";
      del.setAttribute("aria-label", `Remove ${name} from your fonts`);
      let armed = false;
      del.addEventListener("click", () => {
        if (!armed) {
          armed = true;
          del.classList.add("armed");
          del.textContent = "Sure? Tap again";
          setTimeout(() => {
            if (!del.isConnected) return;
            armed = false;
            del.classList.remove("armed");
            del.innerHTML = ICONS.trash;
          }, 4000);
          return;
        }
        fonts.remove(ref);
        redraw();
      });
      r.append(del);
    }
    return r;
  };

  const builtins = el("div", "pref-card");
  builtins.dataset.prefCard = "builtin-fonts";
  builtins.append(el("div", "pref-label", "Whitey's fonts"));
  for (const f of BUILTIN_FONTS) builtins.append(row(f.id, f.name, f.id === CLASSIC ? "The font Whitey always used (Segoe UI on Windows)" : f.kind, false));
  pane.append(builtins);

  const own = el("div", "pref-card");
  own.dataset.prefCard = "my-fonts";
  const head = el("div", "font-own-head");
  head.append(el("div", "pref-label", "Your fonts"));
  const add = el("button", "pref-primary");
  add.type = "button";
  add.dataset.pref = "addFont";
  add.innerHTML = `${ICONS.plus}<span>Add a font file…</span>`;
  add.addEventListener("click", async () => {
    const added = await hooks.addFonts();
    if (added.length && pane.isConnected) redraw();
  });
  const write = el("button", "pref-chip font-write");
  write.type = "button";
  write.innerHTML = `${ICONS.handwriting}<span>Make a handwriting font…</span>`;
  write.addEventListener("click", () => hooks.makeHandwriting());
  head.append(write, add);
  own.append(head);
  if (!fonts.library.length) {
    const empty = el("div", "pref-hint font-empty", "No fonts of your own yet. Write one in your own hand, or add OTF or TTF files (you can also drop them on the board).");
    own.append(empty);
  }
  for (const f of fonts.library) own.append(row(f.file, f.name, f.hand ? "Your handwriting" : "Your font", true, f.hand));
  const where = el("div", "pref-hint font-where");
  where.textContent = hooks.mobile
    ? "Whitey keeps a copy of each font inside the app, so it still works if the original file moves. Fonts you add are yours to use; check a font's license before sharing work made with it."
    : "Whitey keeps a copy of each font, so it still works if the original file moves. Fonts you add are yours to use; check a font's license before sharing work made with it.";
  void hooks.fontsFolder().then((dir) => {
    if (dir && where.isConnected) where.textContent = where.textContent!.replace("keeps a copy of each font,", `keeps a copy of each font in ${dir},`);
  });
  own.append(where);
  pane.append(own);
}

// ------------------------------------------------------------------ toolbar

const ITEM_ICON: Record<string, IconName> = {
  pen: "pen",
  highlighter: "highlighter",
  eraser: "eraser",
  fill: "bucket",
  smudge: "smudge",
  lasso: "lasso",
  hand: "hand",
  shape: "rect",
  note: "note",
  text: "text",
  colors: "palette",
  undo: "undo",
  redo: "redo",
  fit: "fit",
  pin: "pinOff",
  find: "search",
  minimap: "minimap",
  spots: "spot",
  layers: "layers",
  help: "help",
  menu: "menu",
  add: "add",
};

/** Up and down arrows for a row in a list she can reorder. */
function nudgeButtons(label: string, first: boolean, last: boolean, move: (step: -1 | 1) => void): HTMLElement {
  const box = el("span", "tb-nudge");
  for (const [step, icon, word] of [
    [-1, "up", "earlier"],
    [1, "down", "later"],
  ] as const) {
    const b = el("button", "pref-icon-btn");
    b.type = "button";
    b.innerHTML = ICONS[icon];
    b.dataset.nudge = String(step);
    b.setAttribute("aria-label", `Move ${label} ${word}`);
    b.disabled = step < 0 ? first : last;
    b.addEventListener("click", () => move(step));
    box.append(b);
  }
  return box;
}

/**
 * Preferences > Toolbar: where the toolbar sits, which buttons show and in what
 * order, and the phone dock (up to 5 tools; the rest are under More).
 */
function toolbarPane(pane: HTMLElement, hooks: PrefsHooks, close: () => void): void {
  const paint = () => {
    const keepScroll = pane.scrollTop;
    pane.replaceChildren();
    build();
    pane.scrollTop = keepScroll;
  };
  const set = (t: ToolbarLayout) => {
    hooks.setToolbar(t);
    paint();
  };
  const build = () => {
    const t = hooks.toolbar();
    pane.append(el("h3", "", "Toolbar"));
    if (!hooks.isPhone()) {
      const intro = el("div", "pref-card tb-arrange");
      const words = el("div", "pref-words");
      words.append(el("div", "pref-label", "Arrange it on the toolbar itself"), el("div", "pref-hint", "The buttons wiggle: drag them where you like, and tap one to hide it."));
      const go = el("button", "pref-primary");
      go.type = "button";
      go.dataset.pref = "arrange";
      go.innerHTML = `${ICONS.toolbar}<span>Customize toolbar</span>`;
      go.addEventListener("click", () => {
        close();
        hooks.customizeToolbar();
      });
      intro.append(words, go);
      pane.append(intro);
    }

    const where = el("div", "pref-card");
    where.append(el("div", "pref-label", "Where the toolbar sits"));
    where.append(el("div", "pref-hint", hooks.mobile ? "On tablets. Phones keep their tools along the bottom." : "In small windows the tools move to the bottom, like on a phone."));
    const seg = el("div", "pref-seg");
    seg.setAttribute("role", "radiogroup");
    seg.setAttribute("aria-label", "Where the toolbar sits");
    for (const p of TOOLBAR_POSITIONS) {
      const b = el("button", "", p.label);
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(t.pos === p.id));
      b.dataset.pref = `pos-${p.id}`;
      b.addEventListener("click", () => set({ ...t, pos: p.id }));
      seg.append(b);
    }
    where.append(seg);
    pane.append(where);

    const list = el("div", "pref-card");
    list.append(el("div", "pref-label", "Buttons"));
    list.append(el("div", "pref-hint", "Hidden buttons still work with their keys. The Menu always stays."));
    const rows = el("div", "tb-rows");
    const ids = t.order.filter((id) => !(hooks.mobile && id === "pin"));
    ids.forEach((id, i) => {
      const info = itemInfo(id)!;
      const shown = !t.hidden.includes(id);
      const row = el("div", "tb-row");
      row.dataset.item = id;
      row.classList.toggle("off", !shown);
      const name = el("span", "tb-name");
      name.innerHTML = ICONS[ITEM_ICON[id] ?? "menu"];
      name.append(el("span", "", info.label));
      row.append(name, nudgeButtons(info.label, i === 0, i === ids.length - 1, (step) => set({ ...t, order: nudgeItem(t.order, id, step) })));
      const sw = el("button", "pref-switch");
      sw.type = "button";
      sw.setAttribute("role", "switch");
      sw.setAttribute("aria-checked", String(shown));
      sw.setAttribute("aria-label", `Show ${info.label}`);
      sw.dataset.pref = `show-${id}`;
      sw.innerHTML = "<span></span>";
      if (!info.hideable) {
        sw.disabled = true;
        sw.dataset.tip = "The Menu always stays, so Preferences is one tap away";
      }
      sw.addEventListener("click", () => set(setHidden(t, id, shown)));
      row.append(sw);
      rows.append(row);
    });
    list.append(rows);
    pane.append(list);

    const dock = el("div", "pref-card");
    dock.append(el("div", "pref-label", "Phone dock"));
    dock.append(
      el(
        "div",
        "pref-hint",
        `Phones (and very small windows) keep up to ${DOCK_MAX} tools along the bottom, next to the colors. The rest are under More.`,
      ),
    );
    const note = el("p", "pref-warn tb-full");
    note.innerHTML = `${ICONS.info}<span>The dock holds ${DOCK_MAX}. Take one out first.</span>`;
    note.hidden = true;
    const drows = el("div", "tb-rows");
    const inDock = t.dock;
    const rest = DOCK_CHOICES.map((c) => c.id).filter((id) => !inDock.includes(id));
    [...inDock, ...rest].forEach((id) => {
      const choice = DOCK_CHOICES.find((c) => c.id === id)!;
      const on = inDock.includes(id);
      const row = el("div", "tb-row");
      row.dataset.dock = id;
      row.classList.toggle("off", !on);
      const name = el("span", "tb-name");
      name.innerHTML = ICONS[ITEM_ICON[id] ?? "menu"];
      name.append(el("span", "", choice.label));
      row.append(name);
      if (on) {
        const i = inDock.indexOf(id);
        row.append(
          nudgeButtons(choice.label, i === 0, i === inDock.length - 1, (step) => {
            const d = [...inDock];
            d.splice(i, 1);
            d.splice(i + step, 0, id);
            set({ ...t, dock: d });
          }),
        );
      } else row.append(el("span", "tb-nudge"));
      const sw = el("button", "pref-switch");
      sw.type = "button";
      sw.setAttribute("role", "switch");
      sw.setAttribute("aria-checked", String(on));
      sw.setAttribute("aria-label", `${choice.label} in the dock`);
      sw.dataset.pref = `dock-${id}`;
      sw.innerHTML = "<span></span>";
      sw.disabled = on && inDock.length === 1;
      sw.addEventListener("click", () => {
        const r = setInDock(inDock, id, !on);
        if (r.full) {
          note.hidden = false;
          return;
        }
        set({ ...t, dock: r.dock });
      });
      row.append(sw);
      drows.append(row);
    });
    dock.append(drows, note);
    dock.append(
      switchRow("Fade the tools while I draw", "On phones, so the whole screen is yours. They come back when you lift the pen.", t.fade, (on) => {
        set({ ...hooks.toolbar(), fade: on });
      }, "fade"),
    );
    pane.append(dock);

    const reset = el("button", "pref-ghost");
    reset.type = "button";
    reset.dataset.pref = "resetToolbar";
    reset.innerHTML = `${ICONS.reset}<span>Reset toolbar</span>`;
    reset.disabled = isDefaultToolbar(t);
    reset.addEventListener("click", () => set(defaultToolbar()));
    pane.append(reset);
  };
  build();
}

// ------------------------------------------------------------------- colors

/** A button that needs two taps within 4 seconds (for things that can't be undone). */
function twoTap(label: string, armedLabel: string, icon: IconName, run: () => void): HTMLButtonElement {
  const b = el("button", "pref-ghost");
  b.type = "button";
  const set = (t: string) => (b.innerHTML = `${ICONS[icon]}<span>${t}</span>`);
  set(label);
  let armed = false;
  b.addEventListener("click", () => {
    if (!armed) {
      armed = true;
      set(armedLabel);
      b.classList.add("armed");
      setTimeout(() => {
        armed = false;
        set(label);
        b.classList.remove("armed");
      }, 4000);
      return;
    }
    run();
  });
  return b;
}

function strip(colors: readonly string[]): HTMLElement {
  const s = el("span", "pal-strip");
  for (const c of colors) {
    const dot = el("span");
    dot.style.background = c;
    s.append(dot);
  }
  return s;
}

/**
 * Preferences > Colors: her palettes (1 to 8 colors each, edited one color at a
 * time with a color wheel or all at once), and the colors new sticky notes and
 * the highlighter start with.
 */
function colorsPane(pane: HTMLElement, hooks: PrefsHooks): void {
  let list = hooks.palettes();
  /** Each palette's colors when Preferences opened, for "Reset colors". */
  const opened = new Map(list.map((x) => [x.id, x.colors.slice()] as const));
  let active = hooks.activePalette();
  let editId = active;
  let slot = 0;
  /** Colors before a whole-palette slider started moving. */
  let shiftBase: string[] | null = null;

  const editing = () => list.find((p) => p.id === editId) ?? list[0];
  const save = () => hooks.setPalettes(list, active);

  pane.append(el("h3", "", "Colors"));
  pane.append(el("p", "keys-sub", "Make palettes of up to 8 colors. The one in use shows on the toolbar."));

  const cards = el("div", "pal-cards");
  const addBtn = el("button", "pal-add");
  addBtn.type = "button";
  addBtn.dataset.pref = "addPalette";
  addBtn.innerHTML = `${ICONS.plus}<span>Add new color palette</span>`;
  const addMenu = el("div", "pal-add-menu");
  addMenu.hidden = true;
  const editor = el("div", "pref-card pal-editor");

  const renderCards = () => {
    cards.replaceChildren();
    for (const p of list) {
      const b = el("button", "pal-card");
      b.type = "button";
      b.dataset.palette = p.id;
      b.setAttribute("aria-pressed", String(p.id === editId));
      const name = el("span", "pal-card-name", p.name);
      b.append(name, strip(p.colors));
      if (p.id === active) b.append(el("span", "pal-badge", "In use"));
      b.addEventListener("click", () => {
        editId = p.id;
        slot = 0;
        renderCards();
        renderEditor();
      });
      const wrap = el("div", "pal-card-wrap");
      wrap.append(b);
      // A trash button on every palette but Whitey's own (the toolbar always needs one palette).
      if (p.id !== WHITEY_PALETTE.id) {
        const del = el("button", "pal-card-del");
        del.type = "button";
        del.dataset.deletePalette = p.id;
        del.innerHTML = ICONS.trash;
        const tip = `Delete "${p.name}"`;
        del.dataset.tip = tip;
        del.setAttribute("aria-label", tip);
        let armed = false;
        del.addEventListener("click", () => {
          if (!armed) {
            armed = true;
            del.classList.add("armed");
            del.dataset.tip = "Sure? Tap again to delete it";
            setTimeout(() => {
              armed = false;
              del.classList.remove("armed");
              del.dataset.tip = tip;
            }, 4000);
            return;
          }
          removePalette(p.id);
        });
        wrap.append(del);
      }
      cards.append(wrap);
    }
    cards.append(addBtn);
  };

  const removePalette = (id: string) => {
    list = deletePalette(list, id);
    if (active === id) active = list[0].id;
    if (editId === id) {
      editId = active;
      slot = 0;
    }
    save();
    renderCards();
    renderEditor();
  };

  const add = (colors: readonly string[], name: string) => {
    const r = addPalette(list, colors, name);
    opened.set(r.id, colors.slice());
    list = r.list;
    active = r.id;
    editId = r.id;
    slot = 0;
    addMenu.hidden = true;
    save();
    renderCards();
    renderEditor();
    pane.querySelector<HTMLInputElement>(".pal-name")?.select();
  };
  addBtn.addEventListener("click", () => {
    addMenu.hidden = !addMenu.hidden;
    if (addMenu.hidden) return;
    addMenu.replaceChildren(el("div", "pref-label", "Start from…"));
    const choice = (id: string, label: string, colors: readonly string[], name: string) => {
      const b = el("button", "pal-choice");
      b.type = "button";
      b.dataset.start = id;
      b.append(el("span", "", label), strip(colors));
      b.addEventListener("click", () => add(colors, name));
      addMenu.append(b);
    };
    const cur = editing();
    choice("copy", `A copy of "${cur.name}"`, cur.colors, cur.name);
    for (const t of STARTER_THEMES) choice(t.id, t.name, t.colors, t.name);
    choice("one", "Just one color", [cur.colors[0]], "My palette");
  });

  // ----- the palette being edited
  const renderEditor = () => {
    const p = editing();
    if (slot >= p.colors.length) slot = p.colors.length - 1;
    editor.replaceChildren();

    const top = el("div", "pal-top");
    const name = el("input", "pal-name");
    name.type = "text";
    name.maxLength = 40;
    name.value = p.name;
    name.setAttribute("aria-label", "Palette name");
    name.addEventListener("input", () => {
      list = updatePalette(list, p.id, { name: name.value });
      const card = cards.querySelector(`[data-palette="${p.id}"] .pal-card-name`);
      if (card) card.textContent = editing().name;
    });
    name.addEventListener("change", () => {
      name.value = editing().name;
      save();
    });
    const use = el("button", "pref-primary");
    use.type = "button";
    use.dataset.pref = "usePalette";
    if (p.id === active) {
      use.disabled = true;
      use.innerHTML = `${ICONS.check}<span>In use</span>`;
    } else use.innerHTML = `<span>Use this palette</span>`;
    use.addEventListener("click", () => {
      active = p.id;
      save();
      renderCards();
      renderEditor();
    });
    top.append(name, use);

    // One slot at a time: tap a color, change it on the wheel.
    const slots = el("div", "pal-slots");
    slots.setAttribute("role", "radiogroup");
    slots.setAttribute("aria-label", "Colors in this palette");
    /** Shows "Reset colors" only while the palette differs from how it started. */
    let syncReset = () => {};
    const paintSlots = () => {
      syncReset();
      slots.replaceChildren();
      editing().colors.forEach((c, i) => {
        const b = el("button", "pal-slot");
        b.type = "button";
        b.dataset.slot = String(i);
        b.setAttribute("role", "radio");
        b.setAttribute("aria-checked", String(i === slot));
        b.setAttribute("aria-label", `Color ${i + 1}: ${describeColor(c)}`);
        b.style.setProperty("--c", c);
        b.innerHTML = `<span></span><small>${i + 1}</small>`;
        b.addEventListener("click", () => {
          slot = i;
          paintSlots();
          wheel.set(editing().colors[slot]);
          paintRemove();
        });
        slots.append(b);
      });
      if (editing().colors.length < MAX_COLORS) {
        const plus = el("button", "pal-slot pal-slot-add");
        plus.type = "button";
        plus.dataset.pref = "addColor";
        plus.setAttribute("aria-label", "Add a color");
        plus.innerHTML = ICONS.plus;
        plus.addEventListener("click", () => {
          const cur = editing().colors;
          list = updatePalette(list, p.id, { colors: addColor(cur, cur[cur.length - 1]) });
          slot = editing().colors.length - 1;
          save();
          renderCards();
          paintSlots();
          wheel.set(editing().colors[slot]);
          paintRemove();
        });
        slots.append(plus);
      }
    };
    /** Show colors without saving (while she drags). */
    const preview = (colors: string[]) => {
      list = updatePalette(list, p.id, { colors });
      editing().colors.forEach((c, i) => slots.querySelector<HTMLElement>(`[data-slot="${i}"]`)?.style.setProperty("--c", c));
      const s2 = cards.querySelector(`[data-palette="${p.id}"] .pal-strip`);
      s2?.replaceWith(strip(editing().colors));
    };

    const wheelBox = el("div", "pal-wheel");
    const wheel = colorWheel(
      p.colors[slot],
      (hex) => preview(setColorAt(editing().colors, slot, hex)),
      (hex) => {
        preview(setColorAt(editing().colors, slot, hex));
        save();
        paintSlots();
      },
    );
    const remove = el("button", "pref-ghost pal-remove");
    remove.type = "button";
    remove.dataset.pref = "removeColor";
    remove.innerHTML = `${ICONS.trash}<span>Remove this color</span>`;
    const paintRemove = () => (remove.hidden = editing().colors.length <= 1);
    remove.addEventListener("click", () => {
      list = updatePalette(list, p.id, { colors: removeColorAt(editing().colors, slot) });
      slot = Math.max(0, slot - 1);
      save();
      renderCards();
      paintSlots();
      wheel.set(editing().colors[slot]);
      paintRemove();
    });
    wheelBox.append(wheel.el, remove);

    // The whole palette at once: themes, and sliders that move every color together.
    const whole = el("div", "pal-whole");
    whole.append(el("div", "pref-label", "The whole palette"));
    whole.append(el("div", "pref-hint", "Slide to change every color at once. It springs back to the middle, ready for the next nudge."));
    const slider = (id: string, label: string, left: string, right: string, apply: (v: number) => string[]) => {
      const row = el("label", "pal-slider");
      row.append(el("span", "pal-slider-name", label));
      const r = el("input");
      r.type = "range";
      r.min = "-60";
      r.max = "60";
      r.value = "0";
      r.dataset.pref = id;
      r.setAttribute("aria-label", `${label}: left for ${left}, right for ${right}`);
      r.title = `Left: ${left}. Right: ${right}.`;
      r.addEventListener("input", () => {
        shiftBase ??= editing().colors.slice();
        preview(apply(Number(r.value) / 100));
        wheel.set(editing().colors[slot]);
      });
      r.addEventListener("change", () => {
        shiftBase = null;
        r.value = "0";
        save();
        paintSlots();
      });
      row.append(r);
      return row;
    };
    whole.append(
      slider("soft", "Saturation", "grayer", "more vivid", (v) => shiftColors(shiftBase!, v, 0)),
      slider("light", "Brightness", "darker", "lighter", (v) => shiftColors(shiftBase!, 0, v)),
    );
    // Put back the colors this palette had when Preferences opened (or when she made it).
    const start = opened.get(p.id) ?? p.colors.slice();
    const undoAll = el("button", "pref-link");
    undoAll.type = "button";
    undoAll.dataset.pref = "resetColors";
    undoAll.textContent = "Reset colors to how they were";
    undoAll.addEventListener("click", () => {
      list = updatePalette(list, p.id, { colors: start });
      slot = Math.min(slot, start.length - 1);
      save();
      renderCards();
      renderEditor();
    });
    syncReset = () => (undoAll.hidden = start.join() === editing().colors.join());
    syncReset();
    whole.append(undoAll);
    const themes = el("div", "pal-themes");
    themes.append(el("span", "pref-hint", "Or start over from:"));
    for (const t of STARTER_THEMES) {
      const b = el("button", "pal-theme");
      b.type = "button";
      b.dataset.theme = t.id;
      b.append(strip(t.colors.slice(0, 4)), el("span", "", t.name));
      b.addEventListener("click", () => {
        list = updatePalette(list, p.id, { colors: t.colors });
        slot = Math.min(slot, t.colors.length - 1);
        save();
        renderCards();
        renderEditor();
      });
      themes.append(b);
    }
    whole.append(themes);

    const foot = el("div", "pal-foot");
    if (p.id === WHITEY_PALETTE.id && !samePalette(p, WHITEY_PALETTE)) {
      const reset = el("button", "pref-ghost");
      reset.type = "button";
      reset.dataset.pref = "resetWhitey";
      reset.innerHTML = `${ICONS.reset}<span>Reset to Whitey's colors</span>`;
      reset.addEventListener("click", () => {
        list = list.map((x) => (x.id === WHITEY_PALETTE.id ? { ...WHITEY_PALETTE, colors: WHITEY_PALETTE.colors.slice() } : x));
        save();
        renderCards();
        renderEditor();
      });
      foot.append(reset);
    }
    if (p.id === WHITEY_PALETTE.id) {
      foot.append(el("span", "pref-hint", "Whitey's own palette stays so the toolbar always has colors. You can reset it, but not delete it."));
    } else {
      const del = twoTap("Delete this palette", "Sure? Tap again to delete it", "trash", () => removePalette(p.id));
      del.dataset.pref = "deletePalette";
      foot.append(del);
    }

    editor.append(top, slots, wheelBox, whole);
    if (foot.childElementCount) editor.append(foot);
    paintSlots();
    paintRemove();
  };

  // ----- colors new notes and the highlighter start with
  const defaults = el("div", "pref-card pal-defaults");
  defaults.append(el("div", "pref-label", "Start colors"));
  defaults.append(el("div", "pref-hint", "New sticky notes and the highlighter use these. Things already on the board keep theirs."));
  const defWheel = el("div", "pal-def-wheel");
  let open: "note" | "hl" | null = null;
  const defRow = (which: "note" | "hl", label: string, get: () => string, set: (hex: string) => void, quick: () => readonly string[]) => {
    const row = el("div", "pal-def-row");
    const sw = el("button", `pal-def ${which}`);
    sw.type = "button";
    sw.dataset.pref = which === "note" ? "noteColor" : "hlColor";
    const paint = () => {
      sw.style.setProperty("--c", get());
      sw.setAttribute("aria-label", `${label}: ${describeColor(get())}. Tap for the color wheel`);
      for (const q of row.querySelectorAll<HTMLElement>(".swatch")) q.setAttribute("aria-pressed", String(q.dataset.quick === get()));
    };
    sw.innerHTML = `<span class="pal-def-sample"></span><span class="pal-def-words"><b></b><small>Tap to pick any color</small></span>`;
    sw.querySelector("b")!.textContent = label;
    sw.addEventListener("click", () => {
      open = open === which ? null : which;
      defWheel.replaceChildren();
      if (!open) return;
      const w = colorWheel(get(), (hex) => sw.style.setProperty("--c", hex), (hex) => {
        set(hex);
        paint();
      });
      defWheel.append(w.el);
      row.after(defWheel);
    });
    const picks = el("div", "pal-quick");
    for (const c of quick()) {
      const q = el("button", "swatch");
      q.type = "button";
      q.dataset.quick = c;
      q.style.setProperty("--c", c);
      q.setAttribute("aria-label", describeColor(c));
      q.dataset.tip = describeColor(c);
      q.innerHTML = "<span></span>";
      q.addEventListener("click", () => {
        set(c);
        paint();
        defWheel.replaceChildren();
        open = null;
      });
      picks.append(q);
    }
    row.append(sw, picks);
    paint();
    return { row, paint };
  };
  const note = defRow("note", "Sticky notes", () => hooks.noteColor(), (h) => hooks.setNoteColor(h), () => NOTE_PAPERS.map((n) => n.value));
  const hl = defRow("hl", "Highlighter", () => hooks.hlColor(), (h) => hooks.setHlColor(h), () => editing().colors);
  const resetDefs = el("button", "pref-ghost");
  resetDefs.type = "button";
  resetDefs.dataset.pref = "resetStartColors";
  resetDefs.innerHTML = `${ICONS.reset}<span>Reset start colors</span>`;
  resetDefs.addEventListener("click", () => {
    hooks.setNoteColor(DEFAULT_NOTE_COLOR);
    hooks.setHlColor(DEFAULT_HIGHLIGHTER_COLOR);
    note.paint();
    hl.paint();
    defWheel.replaceChildren();
    open = null;
  });
  defaults.append(note.row, hl.row, resetDefs);

  pane.append(cards, addMenu, editor, defaults);
  renderCards();
  renderEditor();
}

// ------------------------------------------------------------------- saving

function storageCard(hooks: PrefsHooks) {
  const card = el("div", "pref-card storage-review");
  card.append(el("div", "pref-label", "Unused pictures and fonts"));
  const intro = "Review files unused by Whitey’s local boards, backups and recordings. Copies outside Whitey aren’t checked.";
  const status = el("p", "pref-hint", intro);
  status.setAttribute("role", "status");
  const review = el("button", "pref-ghost", "Review files");
  const remove = el("button", "pref-ghost", "Remove permanently");
  const cancel = el("button", "pref-ghost", "Cancel");
  for (const b of [review, remove, cancel]) b.type = "button";
  let batch: FileCandidate[] = [];
  const reset = (message: string) => {
    batch = [];
    status.textContent = message;
    review.hidden = remove.disabled = review.disabled = false;
    remove.hidden = cancel.hidden = true;
  };
  reset(intro);
  cancel.onclick = () => { reset(intro); review.focus(); };
  review.onclick = async () => {
    review.disabled = true;
    status.textContent = "Checking your saved work…";
    try {
      batch = await hooks.reviewFiles();
      if (!batch.length) return reset("No unused files found. Whitey also protects files added during this session.");
      const fonts = batch.filter(f => isFontFile(f.name)).length;
      const bytes = batch.reduce((sum, f) => sum + f.bytes, 0);
      const size = bytes < 1048576 ? Math.ceil(bytes / 1024) + " KB" : (bytes / 1048576).toFixed(1) + " MB";
      status.textContent = `Pictures · ${batch.length - fonts}   Fonts · ${fonts}   Space · ${size}. Removing these files cannot be undone. Old clipboard items and external boards without embedded files may need them.`;
      review.hidden = true;
      cancel.hidden = remove.hidden = false;
      cancel.focus();
    } catch (err) { reset("Could not check every file. " + String(err)); }
  };
  remove.onclick = async () => {
    if (!batch.length) return;
    cancel.disabled = remove.disabled = true;
    try {
      const removed = await hooks.reviewFiles(batch);
      reset(`Removed ${removed.length} unused file${removed.length === 1 ? "" : "s"}.`);
    } catch (err) { reset("Cleanup stopped. " + String(err)); }
    finally { cancel.disabled = false; review.focus(); }
  };
  card.append(status, review, cancel, remove);
  return card;
}

function saving(pane: HTMLElement, hooks: PrefsHooks): void {
  pane.append(el("h3", "", "Saving"));

  const card = el("div", "pref-card");
  card.append(el("div", "pref-label", "Save my board"));
  const choices = el("div", "pref-choices");
  choices.setAttribute("role", "radiogroup");
  choices.setAttribute("aria-label", "Save my board");
  const warn = el("p", "pref-warn");
  const saveKey = keymap.label("save", " or ");
  warn.innerHTML = `${ICONS.info}<span>Whitey still saves when it closes or goes to the background. While you work, press ${saveKey ? "<kbd></kbd> or " : ""}Menu &gt; Save.</span>`;
  const k = warn.querySelector("kbd");
  if (k) k.textContent = saveKey;
  const paint = () => {
    const m = hooks.autosave();
    for (const b of choices.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-checked", String(b.dataset.value === m));
    warn.hidden = m !== "manual";
  };
  for (const c of AUTOSAVE_CHOICES) {
    const b = el("button", "pref-choice");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.value = c.id;
    b.dataset.pref = `autosave-${c.id}`;
    b.innerHTML = `<span class="dot"></span><span class="pref-choice-words"><b></b><small></small></span>`;
    b.querySelector("b")!.textContent = c.label;
    b.querySelector("small")!.textContent = c.hint;
    b.addEventListener("click", () => {
      hooks.setAutosave(c.id);
      paint();
    });
    choices.append(b);
  }
  card.append(choices, warn);

  const backups = el("div", "pref-card");
  backups.append(el("div", "pref-label", "Make a backup copy"));
  backups.append(el("div", "pref-hint", "While the board keeps changing. Menu > Boards & backups > Restore a backup brings one back."));
  const seg = el("div", "pref-seg");
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", "Make a backup copy");
  const paintSeg = () => {
    for (const b of seg.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-checked", String(Number(b.dataset.value) === hooks.backupMinutes()));
  };
  for (const n of BACKUP_CHOICES) {
    const b = el("button", "", `Every ${n} min`);
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.value = String(n);
    b.dataset.pref = `backup-${n}`;
    b.addEventListener("click", () => {
      hooks.setBackupMinutes(n);
      paintSeg();
    });
    seg.append(b);
  }
  backups.append(seg);

  const ask = switchRow(
    "Always ask before a new board",
    "Shows “Save your progress first?” every time. When this is off, it only asks if something is not saved yet.",
    hooks.askNewBoard(),
    (on) => hooks.setAskNewBoard(on),
    "ask-new-board",
  );

  const remind = switchRow(
    "Remind me to back up all boards",
    "A small message every two weeks, only if something changed. Back up all boards saves everything in one file you can keep elsewhere.",
    hooks.remindBackup(),
    (on) => hooks.setRemindBackup(on),
    "remind-backup",
  );

  const reset = el("button", "pref-ghost", "Reset to default");
  reset.type = "button";
  reset.innerHTML = `${ICONS.reset}<span>Reset to default</span>`;
  reset.addEventListener("click", () => {
    hooks.setAutosave(DEFAULT_AUTOSAVE);
    hooks.setBackupMinutes(DEFAULT_BACKUP_MINUTES);
    hooks.setAskNewBoard(false);
    hooks.setRemindBackup(true);
    remind.querySelector("[role=switch]")?.setAttribute("aria-checked", "true");
    ask.querySelector("[role=switch]")?.setAttribute("aria-checked", "false");
    paint();
    paintSeg();
  });

  pane.append(card, backups, remind, ask, storageCard(hooks), reset);
  paint();
  paintSeg();
}

// ---------------------------------------------------------------- shortcuts

interface Waiting {
  id: string;
  slot: number;
}
interface Clash {
  id: string;
  slot: number;
  combo: string;
  other: string;
  canSwap: boolean;
}

/** Light, dark, or the same as the device. */
function themeCard(hooks: PrefsHooks): HTMLElement {
  const card = el("div", "pref-card");
  card.dataset.prefCard = "theme";
  card.append(el("div", "pref-label", "Light or dark"));
  const seg = el("div", "pref-seg");
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", "Light or dark");
  for (const c of THEME_CHOICES) {
    const b = el("button", "", c.label);
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.pref = `theme-${c.id}`;
    b.setAttribute("aria-checked", String(c.id === hooks.theme()));
    b.addEventListener("click", () => {
      hooks.setTheme(c.id);
      for (const o of seg.children) o.setAttribute("aria-checked", String(o === b));
    });
    seg.append(b);
  }
  card.append(seg, el("div", "pref-hint", "For the toolbar, menus and windows. In dark mode, new boards start on Night paper. Boards you already have keep their paper: change it under Board background."));
  return card;
}

/** Mouse wheel: scroll the board up and down, or zoom. Ctrl+wheel does the other one. */
function wheelCard(hooks: PrefsHooks): HTMLElement {
  const card = el("div", "pref-card");
  card.dataset.prefCard = "wheel";
  card.append(el("div", "pref-label", "Mouse wheel"));
  const seg = el("div", "pref-seg");
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", "Mouse wheel");
  const hint = el("div", "pref-hint");
  const paint = () => {
    const m = hooks.wheel();
    for (const b of seg.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-checked", String(b.dataset.value === m));
    const c = WHEEL_CHOICES.find((w) => w.id === m)!;
    hint.textContent = `${c.hint}. Shift+wheel moves sideways.${m === "zoom" ? " Made for a mouse: on a touchpad, Scroll up and down works better." : ""}`;
  };
  for (const c of WHEEL_CHOICES) {
    const b = el("button", "", c.label);
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.value = c.id;
    b.dataset.pref = `wheel-${c.id}`;
    b.addEventListener("click", () => {
      hooks.setWheel(c.id);
      paint();
    });
    seg.append(b);
  }
  card.append(seg, hint);
  paint();
  return card;
}

/** The cute keyboard shortcuts editor. Returns a function that stops listening. */
function shortcuts(pane: HTMLElement, hooks: PrefsHooks, dialogRoot: HTMLElement): () => void {
  let waiting: Waiting | null = null;
  let clash: Clash | null = null;
  let oops: { id: string; text: string } | null = null;
  let justSet: { id: string; combo: string } | null = null;
  let query = "";

  const top = el("div", "keys-top");
  const title = el("h3", "", "Keyboard shortcuts");
  const sub = el("p", "keys-sub", "Click a key to change it, then press the new keys or a side button on your mouse. Esc cancels.");
  const tools = el("div", "keys-tools");
  const search = el("input", "keys-search");
  search.type = "search";
  search.placeholder = "Find a shortcut…";
  search.setAttribute("aria-label", "Find a shortcut");
  const count = el("span", "keys-count");
  const resetAll = el("button", "pref-ghost");
  resetAll.type = "button";
  resetAll.dataset.pref = "resetKeys";
  resetAll.innerHTML = `${ICONS.reset}<span>Reset all shortcuts</span>`;
  tools.append(search, count, resetAll);
  // A little row of key caps that says hi, for fun.
  const sticker = el("div", "keys-sticker");
  sticker.setAttribute("aria-hidden", "true");
  for (const ch of ["H", "I", "♥"]) sticker.append(el("span", "", ch));
  const titleRow = el("div", "keys-title-row");
  titleRow.append(title, sticker);
  top.append(titleRow, sub, tools);
  const list = el("div", "keys-list");
  pane.append(top, wheelCard(hooks), list);

  const save = (o: KeyOverrides) => hooks.setKeyOverrides(o);

  const render = () => {
    const overrides = hooks.keyOverrides();
    const bindings = resolveBindings(overrides);
    const n = changedCount(overrides);
    count.textContent = n ? `${n} changed` : "";
    resetAll.disabled = n === 0;
    const scroll = list.scrollTop;
    list.replaceChildren();
    const q = query.trim().toLowerCase();
    let shown = 0;

    for (const g of KEY_GROUPS) {
      const defs = KEY_ACTIONS.filter((a) => a.group === g.id).filter((a) => {
        if (!q) return true;
        const keys = (bindings[a.id] ?? []).map(comboLabel).join(" ").toLowerCase();
        return a.label.toLowerCase().includes(q) || keys.includes(q);
      });
      if (!defs.length) continue;
      const card = el("div", "keys-group");
      card.style.setProperty("--tint", GROUP_TINT[g.id]);
      card.append(el("div", "keys-group-title", g.label));
      for (const def of defs) {
        shown++;
        const row = el("div", "key-row");
        row.dataset.action = def.id;
        if (isChanged(bindings, def.id)) row.classList.add("changed");
        if (clash?.other === def.id) row.classList.add("is-other");
        const name = el("span", "key-name", def.label);
        const caps = el("span", "key-caps");
        const keys = bindings[def.id] ?? [];
        keys.forEach((combo, slot) => caps.append(keycap(def.id, def.label, slot, combo)));
        if (waiting?.id === def.id && waiting.slot >= keys.length) caps.append(keycap(def.id, def.label, waiting.slot, null));
        else if (keys.length < MAX_KEYS) {
          const add = el("button", "key-add");
          add.type = "button";
          add.innerHTML = ICONS.plus;
          add.setAttribute("aria-label", keys.length ? `Add another key for ${def.label}` : `Add a key for ${def.label}`);
          add.dataset.tip = keys.length ? "Add another key" : "Add a key";
          add.addEventListener("click", () => listen(def.id, keys.length));
          caps.append(add);
        }
        const reset = el("button", "key-reset");
        reset.type = "button";
        reset.innerHTML = ICONS.reset;
        reset.setAttribute("aria-label", `Put ${def.label} back to ${def.defaults.map(comboLabel).join(" or ") || "no key"}`);
        reset.dataset.tip = `Back to ${def.defaults.map(comboLabel).join(" or ")}`;
        reset.hidden = !isChanged(bindings, def.id);
        reset.addEventListener("click", () => {
          save(resetAction(hooks.keyOverrides(), def.id));
          justSet = { id: def.id, combo: def.defaults[0] ?? "" };
          clear();
          render();
        });
        row.append(name, caps, reset);
        card.append(row);
        if (clash?.id === def.id) card.append(clashBubble(clash));
        else if (oops?.id === def.id) card.append(oopsBubble(oops.text));
      }
      list.append(card);
    }

    if (!q) {
      const fixed = el("div", "keys-group keys-fixed");
      fixed.style.setProperty("--tint", "#efe9df");
      fixed.append(el("div", "keys-group-title", "Always the same"));
      for (const f of FIXED_KEYS) {
        const row = el("div", "key-row locked");
        const caps = el("span", "key-caps");
        caps.append(el("kbd", "keycap fixed", f.keys));
        row.append(el("span", "key-name", f.label), caps, lockMark());
        fixed.append(row);
      }
      list.append(fixed);
    } else if (!shown) {
      const empty = el("div", "keys-empty");
      empty.textContent = `No shortcut matches “${query.trim()}”.`;
      list.append(empty);
    }
    list.scrollTop = scroll;
    justSet = null;
  };

  const lockMark = () => {
    const s = el("span", "key-lock");
    s.innerHTML = ICONS.lock;
    s.dataset.tip = "Whitey needs this one";
    return s;
  };

  const keycap = (id: string, label: string, slot: number, combo: string | null): HTMLElement => {
    const b = el("button", "keycap");
    b.type = "button";
    const isWaiting = waiting?.id === id && waiting.slot === slot;
    if (isWaiting) {
      b.classList.add("listening");
      b.innerHTML = `<span class="keycap-hint">Press keys…</span>`;
      b.setAttribute("aria-label", `${label}: press the new keys or a mouse side button, or Esc to cancel`);
    } else {
      b.textContent = comboLabel(combo!);
      b.setAttribute("aria-label", `${label}: ${comboLabel(combo!)}. Click to change`);
      if (justSet && justSet.id === id && justSet.combo === combo) b.classList.add("pop");
    }
    b.dataset.slot = String(slot);
    b.addEventListener("click", () => {
      if (isWaiting) stopWaiting();
      else listen(id, slot);
    });
    if (combo && !isWaiting) {
      // Right-click (or the little x on hover) takes a key away.
      const rm = el("span", "keycap-x");
      rm.innerHTML = "×";
      rm.setAttribute("role", "button");
      rm.setAttribute("aria-label", `Remove ${comboLabel(combo)} from ${label}`);
      rm.addEventListener("click", (e) => {
        e.stopPropagation();
        save(removeKey(hooks.keyOverrides(), id, slot));
        clear();
        render();
      });
      b.append(rm);
      b.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        save(removeKey(hooks.keyOverrides(), id, slot));
        clear();
        render();
      });
    }
    return b;
  };

  const clashBubble = (c: Clash): HTMLElement => {
    const box = el("div", "key-bubble clash");
    box.setAttribute("role", "alert");
    const otherLabel = keyAction(c.other)?.label ?? c.other;
    const words = el("p");
    words.innerHTML = `<b class="face">o_o</b> <span></span>`;
    words.querySelector("span")!.textContent = `${comboLabel(c.combo)} is already the key for ${otherLabel}.`;
    const acts = el("div", "key-bubble-actions");
    const mk = (text: string, cls: string, fn: () => void, pref: string) => {
      const b = el("button", cls, text);
      b.type = "button";
      b.dataset.pref = pref;
      b.addEventListener("click", fn);
      acts.append(b);
    };
    if (c.canSwap) mk("Swap them", "bubble-main", () => settle("swap"), "swap");
    mk(`Use it here`, c.canSwap ? "bubble-soft" : "bubble-main", () => settle("steal"), "steal");
    mk("Cancel", "bubble-soft", () => {
      clear();
      render();
    }, "cancelClash");
    box.append(words, acts);
    return box;
  };

  const oopsBubble = (text: string): HTMLElement => {
    const box = el("div", "key-bubble oops");
    box.setAttribute("role", "alert");
    const p = el("p");
    p.innerHTML = `<b class="face">&gt;_&lt;</b> <span></span>`;
    p.querySelector("span")!.textContent = text;
    box.append(p);
    return box;
  };

  const settle = (how: "swap" | "steal") => {
    if (!clash) return;
    const r = assignKey(hooks.keyOverrides(), clash.id, clash.slot, clash.combo, how);
    if (r.ok) {
      save(r.overrides);
      justSet = { id: clash.id, combo: clash.combo };
    }
    clear();
    render();
  };

  const clear = () => {
    waiting = null;
    clash = null;
    oops = null;
  };

  const listen = (id: string, slot: number) => {
    clear();
    waiting = { id, slot };
    render();
    list.querySelector<HTMLElement>(".keycap.listening")?.focus({ preventScroll: true });
  };

  const stopWaiting = () => {
    waiting = null;
    render();
  };

  const onKey = (e: KeyboardEvent) => {
    if (!waiting) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
      stopWaiting();
      return;
    }
    const combo = comboFromEvent(e);
    const cap = list.querySelector<HTMLElement>(".keycap.listening .keycap-hint");
    if (!combo) {
      // Only modifiers so far: show them while she finds the rest.
      const mods = [e.ctrlKey || e.metaKey ? "Ctrl" : "", e.altKey ? "Alt" : "", e.shiftKey ? "Shift" : ""].filter(Boolean);
      if (cap) cap.textContent = mods.length ? `${mods.join("+")}+…` : "Press keys…";
      return;
    }
    take(combo);
  };
  /** A key cap that was waiting gets this combo, or a bubble says why not. */
  const take = (combo: string) => {
    if (!waiting) return;
    const w = waiting;
    const r = assignKey(hooks.keyOverrides(), w.id, w.slot, combo);
    if (r.ok) {
      save(r.overrides);
      justSet = { id: w.id, combo };
      clear();
    } else if (r.reason === "reserved") {
      waiting = { ...w };
      oops = { id: w.id, text: r.message };
    } else {
      const mine = resolveBindings(hooks.keyOverrides())[w.id] ?? [];
      clash = { id: w.id, slot: w.slot, combo, other: r.other, canSwap: w.slot < mine.length };
      waiting = null;
    }
    render();
  };
  // A side button on the mouse (back or forward) can be a shortcut too.
  const onMouse = (e: PointerEvent) => {
    if (!waiting || e.pointerType !== "mouse") return;
    if (e.type === "pointermove" && !(e.buttons & (e.button === 3 ? 8 : 16))) return;
    const combo = comboFromMouse(e);
    if (!combo) return;
    e.preventDefault();
    e.stopPropagation();
    take(combo);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (waiting) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  // Esc would close the whole dialog while a key cap is waiting or a question is open.
  const dialog = dialogRoot.closest("dialog");
  const onCancel = (e: Event) => {
    if (waiting || clash || oops) {
      e.preventDefault();
      if (!waiting) {
        clear();
        render();
      }
    }
  };
  // A click anywhere else stops waiting.
  const onDown = (e: PointerEvent) => {
    if (!waiting) return;
    const t = e.target as HTMLElement;
    if (!t.closest(".keycap.listening")) stopWaiting();
  };
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("keyup", onKeyUp, true);
  window.addEventListener("pointerdown", onMouse, true);
  window.addEventListener("pointermove", onMouse, true);
  dialog?.addEventListener("cancel", onCancel);
  dialogRoot.addEventListener("pointerdown", onDown, true);

  search.addEventListener("input", () => {
    query = search.value;
    clear();
    render();
  });
  resetAll.addEventListener("click", () => {
    save({});
    clear();
    render();
    list.classList.remove("all-reset");
    void list.offsetWidth;
    list.classList.add("all-reset");
  });

  render();
  return () => {
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("keyup", onKeyUp, true);
    window.removeEventListener("pointerdown", onMouse, true);
    window.removeEventListener("pointermove", onMouse, true);
    dialog?.removeEventListener("cancel", onCancel);
    dialogRoot.removeEventListener("pointerdown", onDown, true);
  };
}
