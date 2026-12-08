import { ERASER_SIZES, HIGHLIGHTER_WIDTHS, NOTE_COLORS, PEN_COLORS, PEN_WIDTHS, type Editor, type Tool } from "../editor/editor";
import { PATTERNS, PAPER_COLORS } from "../model/document";
import type { PenPreset } from "../model/pens";
import { PAPERS, PATTERN_NAMES } from "../render/renderer";
import { buildSpotsMenu, type SpotsMenuHooks } from "./spots";
import { worldToScreen } from "../editor/camera";
import type { InputController } from "../editor/input";
import { newId } from "../model/ids";
import { FONT_SIZES, nextAlign, nextFontSize, styleText, textStyleOf, type TextStylePatch } from "../model/text";
import type { ShapeKind, TextAlign, TextItem, Vec } from "../model/types";
import type { Renderer } from "../render/renderer";
import { NOTE_PAD, TEXT_FONT, TEXT_LINE } from "../render/renderer";
import { ICONS, LOGO, type IconName } from "./icons";
import { actionForCombo, comboFromEvent, isFunctionKey } from "../model/keybinds";
import { keymap } from "./keymap";
import { shortcutRows } from "./shortcuts-list";

export interface AppActions {
  saveNow(): void;
  openBoard(): void;
  saveCopy(): void;
  showBackups(): void;
  checkForUpdates(manual: boolean): void;
  togglePin(): void;
  isPinned(): boolean;
  showAbout(): void;
  onToolPrefsChanged(): void;
  openManual(topic?: string): void;
  toggleLayers(): void;
  /** Choose picture files and add them to the board. */
  insertPicture(): void;
  startTour(): void;
  /** Close the tour or the help guide if one is open. Returns true if it did. */
  dismissOverlays(): boolean;
  /** The Android app: no pin, no keyboard shortcuts list; updates go through Android's installer. */
  isMobile(): boolean;
  /** Whether "Check for updates" works here (always offered on the desktop, where it explains itself). */
  canCheckForUpdates(): boolean;
  fingerDraws(): boolean;
  toggleFingerDraws(): void;
  /** "Open Whitey when Windows starts" (desktop only). */
  canAutostart(): boolean;
  autostartOn(): boolean;
  toggleAutostart(): void;
  /** Find words in notes, text boxes and handwriting (Ctrl+F). */
  openFind(): void;
  /** F3 / Shift+F3: next or previous match. */
  findStep(dir: 1 | -1): void;
  /** Board files opened or saved recently, newest first. */
  recentFiles(): readonly { name: string }[];
  showRecent(): void;
  /** PNG, JPG, SVG or PDF of the board or the selection. */
  exportBoard(): void;
  /** Hide everything but the board (and step through Spots, if there are any). */
  togglePresent(): void;
  isPresenting(): boolean;
  /** Menu > Preferences (Ctrl+,), optionally at one section. */
  openPreferences(section?: string): void;
}

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const SHAPE_LABEL: Record<ShapeKind, string> = { rect: "Rectangle", ellipse: "Ellipse", line: "Line", arrow: "Arrow" };
/** A new text box starts at this on-screen size, like pasted text. */
const NEW_TEXT_PX = 24;
const ALIGN_ICON: Record<TextAlign, IconName> = { left: "alignLeft", center: "alignCenter", right: "alignRight" };
const ALIGN_WORD: Record<TextAlign, string> = { left: "left", center: "centered", right: "right" };
const SHAPE_KEY: Record<ShapeKind, string> = { rect: "kb:rect", ellipse: "kb:ellipse", line: "kb:line", arrow: "kb:arrow" };
const SIZE_NAMES = ["Fine", "Medium", "Bold"];

/** "Ink, fine" / "Honey highlighter, medium": a saved pen in words. */
export function presetName(p: PenPreset): string {
  const color = PEN_COLORS.find((c) => c.value === p.color)?.name ?? "Custom";
  const size = SIZE_NAMES[p.widthIndex]?.toLowerCase() ?? "medium";
  return p.tool === "highlighter" ? `${color} highlighter, ${size}` : `${color}, ${size}`;
}

/** A short sample line in a saved pen's color and size. */
function presetSample(p: PenPreset): string {
  const w = p.tool === "highlighter" ? [7, 10, 13][p.widthIndex] : [1.6, 2.8, 4.6][p.widthIndex];
  const op = p.tool === "highlighter" ? 0.45 : 1;
  return `<svg class="pen-sample" viewBox="0 0 44 20" width="44" height="20" aria-hidden="true"><path d="M4 13c6-7 10-7 14-3s9 5 13 0 7-5 9-3" fill="none" stroke="${p.color}" stroke-opacity="${op}" stroke-width="${w}" stroke-linecap="round"/></svg>`;
}

/**
 * A button's shortcut for its tooltip. "kb:<action>" means "her key for that
 * action" (Preferences > Keyboard shortcuts), read when the tooltip shows.
 */
function setKey(el: HTMLElement, key: string | null): void {
  delete el.dataset.key;
  delete el.dataset.kb;
  if (key?.startsWith("kb:")) el.dataset.kb = key.slice(3);
  else if (key) el.dataset.key = key;
}

/** The words for a key: her key for "kb:<action>", or the text as given. */
function keyText(key: string | null): string {
  if (!key) return "";
  return key.startsWith("kb:") ? keymap.label(key.slice(3)) : key;
}

/** A <kbd> for a menu row, or nothing when the action has no key. */
function kbd(key: string | null): string {
  const t = keyText(key);
  return t ? `<kbd>${escapeHtml(t)}</kbd>` : "";
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function button(icon: IconName, tip: string, key: string | null, onClick: () => void, extraClass = ""): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `btn ${extraClass}`.trim();
  b.innerHTML = ICONS[icon];
  b.dataset.tip = tip;
  setKey(b, key);
  b.setAttribute("aria-label", tip);
  b.addEventListener("click", onClick);
  return b;
}

/** A button with an icon and a visible word, for actions she should spot at a glance. */
function labeledButton(icon: IconName, label: string, key: string | null, onClick: () => void): HTMLButtonElement {
  const b = button(icon, label, key, onClick, "wide labeled");
  const text = document.createElement("span");
  text.textContent = label;
  b.append(text);
  return b;
}

function sep(): HTMLElement {
  const s = document.createElement("div");
  s.className = "sep";
  return s;
}

export class WhiteyUI {
  private toolbar = $("#toolbar");
  private contextbar = $("#contextbar");
  private statusbar = $("#statusbar");
  private stage = $("#stage");
  private noteEditor = $<HTMLTextAreaElement>("#note-editor");
  private tooltip = $("#tooltip");
  private toastBox = $("#toast");
  private popLayer = $("#popover-layer");
  readonly dialog = $<HTMLDialogElement>("#dialog");
  private banner = $("#banner");

  private toolButtons = new Map<Tool, HTMLButtonElement>();
  private shapeBtn!: HTMLButtonElement;
  private eraserBtn!: HTMLButtonElement;
  private undoBtn!: HTMLButtonElement;
  private layersBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private pinBtn!: HTMLButtonElement;
  private menuBtn!: HTMLButtonElement;
  private spotsBtn!: HTMLButtonElement;
  /** Board-level things the Spots list needs (thumbnails, presenting). */
  spotsHooks: SpotsMenuHooks | null = null;
  private zoomLabel!: HTMLButtonElement;
  private saveState!: HTMLElement;
  private updatePill!: HTMLButtonElement;
  private paletteCompactBtn!: HTMLButtonElement;
  private openPopover: HTMLElement | null = null;
  private tipTimer: ReturnType<typeof setTimeout> | null = null;
  private editingId: string | null = null;
  input!: InputController;

  constructor(
    private readonly editor: Editor,
    private readonly renderer: Renderer,
    private readonly actions: AppActions,
  ) {
    this.buildToolbar();
    this.buildStatusbar();
    this.setupTooltips();
    this.setupNoteEditor();
    // Tapping the text bar or one of its menus keeps the text she is typing open.
    for (const el of [this.contextbar, this.popLayer]) {
      el.addEventListener("mousedown", (e) => {
        if (this.editingId && (e.target as HTMLElement).closest("button")) e.preventDefault();
      });
    }
    editor.onChange((kinds) => {
      if (kinds.has("tool") || kinds.has("history") || kinds.has("selection")) this.refreshToolbar();
      if (kinds.has("view")) this.refreshZoom();
      if (kinds.has("selection") || kinds.has("view") || kinds.has("items")) this.refreshContextbar();
      if (kinds.has("view") || kinds.has("items")) this.positionNoteEditor();
    });
    document.addEventListener("pointerdown", (e) => {
      if (this.openPopover && !this.openPopover.contains(e.target as Node) && !(e.target as HTMLElement).closest?.("[data-popover-owner]"))
        this.closePopover();
    });
    this.refreshToolbar();
    this.refreshZoom();
  }

  // ---------------------------------------------------------------- toolbar

  private buildToolbar(): void {
    const ed = this.editor;
    const tb = this.toolbar;
    const tools = document.createElement("div");
    tools.className = "group";

    const toolBtn = (tool: Tool, icon: IconName, tip: string, key: string, keyExtra?: string) => {
      const b = button(icon, tip, key, () => {
        ed.setTool(tool);
        this.actions.onToolPrefsChanged();
      });
      if (keyExtra) b.dataset.kbExtra = keyExtra;
      b.dataset.tour = tool;
      this.toolButtons.set(tool, b);
      return b;
    };
    // Pen and highlighter: a second tap opens "My pens" (favorites and Hold to straighten).
    for (const [tool, tip, key] of [
      ["pen", "Pen (tap again for My pens)", "kb:pen"],
      ["highlighter", "Highlighter (tap again for My pens)", "kb:highlighter"],
    ] as const) {
      const b = button(tool, tip, key, () => {
        if (ed.tool === tool) this.showPenMenu(b);
        else {
          ed.setTool(tool);
          this.actions.onToolPrefsChanged();
        }
      });
      b.dataset.tour = tool;
      b.dataset.popoverOwner = "pens";
      b.insertAdjacentHTML("beforeend", `<span class="caret">${ICONS.chevron}</span>`);
      b.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        this.showPenMenu(b);
      });
      this.toolButtons.set(tool, b);
      tools.append(b);
    }

    this.eraserBtn = button("eraser", "Eraser", "kb:eraser", () => {
      if (ed.tool === "eraser") this.showEraserMenu();
      else {
        ed.setTool("eraser");
        this.actions.onToolPrefsChanged();
      }
    });
    this.eraserBtn.dataset.popoverOwner = "eraser";
    this.eraserBtn.dataset.tour = "eraser";
    this.eraserBtn.insertAdjacentHTML("beforeend", `<span class="caret">${ICONS.chevron}</span>`);
    this.eraserBtn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      ed.setTool("eraser");
      this.showEraserMenu();
    });
    this.toolButtons.set("eraser", this.eraserBtn);
    tools.append(this.eraserBtn);
    tools.append(toolBtn("lasso", "lasso", "Lasso select", "kb:lasso"));
    tools.append(toolBtn("hand", "hand", "Hand: drag to move around", "kb:hand", " / Space"));

    this.shapeBtn = button(ed.shapeKind, SHAPE_LABEL[ed.shapeKind], SHAPE_KEY[ed.shapeKind], () => {
      if (ed.tool === "shape") this.showShapeMenu();
      else ed.setTool("shape");
    });
    this.shapeBtn.dataset.popoverOwner = "shape";
    this.shapeBtn.dataset.tour = "shape";
    this.shapeBtn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.showShapeMenu();
    });
    this.toolButtons.set("shape", this.shapeBtn);
    tools.append(this.shapeBtn);
    tools.append(toolBtn("note", "note", "Sticky note: click to place", "kb:note"));
    tools.append(toolBtn("text", "text", "Text: tap where you want to type", "kb:text"));
    tools.classList.add("tools-group");
    // The dock holds the tools and colors. On wide screens it is part of the one
    // toolbar row; on phones it becomes a bar along the bottom (portrait) or a rail
    // down the left side (landscape), within thumb reach. See styles.css.
    const dock = document.createElement("div");
    dock.className = "dock";
    dock.append(tools, sep());

    // palette (inline on wide windows, in a popover on narrow ones)
    const inline = document.createElement("div");
    inline.className = "group";
    inline.id = "palette-inline";
    inline.append(...this.paletteSwatches(), sep(), ...this.widthButtons());
    const compact = document.createElement("div");
    compact.className = "group";
    compact.id = "palette-compact";
    this.paletteCompactBtn = button("palette", "Colors and sizes", null, () => this.showPaletteMenu());
    this.paletteCompactBtn.dataset.popoverOwner = "palette";
    compact.append(this.paletteCompactBtn);
    dock.append(inline, compact);
    tb.append(dock, sep());

    const hist = document.createElement("div");
    hist.className = "group hist-group";
    this.undoBtn = button("undo", "Undo", "kb:undo", () => ed.undo());
    this.redoBtn = button("redo", "Redo", "kb:redo", () => ed.redo());
    this.undoBtn.dataset.tour = "undo";
    hist.append(this.undoBtn, this.redoBtn, button("fit", "Fit everything in view", "kb:fit", () => ed.fitToContent(), "tb-fit"));
    const appbar = document.createElement("div");
    appbar.className = "appbar";
    appbar.append(hist, sep());

    const win = document.createElement("div");
    win.className = "group win-group";
    this.pinBtn = button("pinOff", "Keep Whitey on top of other windows", "kb:pin", () => this.actions.togglePin(), "pin-btn");
    this.menuBtn = button("menu", "Menu", null, () => this.showMainMenu());
    this.menuBtn.dataset.popoverOwner = "menu";
    this.layersBtn = button("layers", "Layers: see everything as a list", null, () => this.actions.toggleLayers());
    this.layersBtn.dataset.tour = "layers";
    this.layersBtn.setAttribute("aria-pressed", "false");
    const help = button("help", "Help: how to use Whitey", "kb:help", () => this.actions.openManual());
    help.dataset.tour = "help";
    const find = button("search", "Find words on the board", "kb:find", () => this.actions.openFind(), "find-btn");
    this.spotsBtn = button("spot", "Spots: save places on the board and fly back to them", null, () => this.showSpotsMenu());
    this.spotsBtn.dataset.popoverOwner = "spots";
    this.spotsBtn.dataset.tour = "spots";
    if (this.actions.isMobile()) {
      this.pinBtn.hidden = true;
      document.documentElement.dataset.platform = "android";
    }
    win.append(this.pinBtn, find, this.spotsBtn, this.layersBtn, help, this.menuBtn);
    appbar.append(win);
    tb.append(appbar);
  }

  private paletteSwatches(): HTMLElement[] {
    return PEN_COLORS.map((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "swatch";
      b.dataset.color = c.value;
      b.dataset.tip = c.name;
      b.setAttribute("aria-label", `${c.name} color`);
      b.style.setProperty("--c", c.value);
      b.innerHTML = "<span></span>";
      b.addEventListener("click", () => {
        this.editor.setColor(c.value);
        this.actions.onToolPrefsChanged();
      });
      return b;
    });
  }

  private widthButtons(): HTMLElement[] {
    const names = SIZE_NAMES;
    return PEN_WIDTHS.map((w, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn width-btn";
      b.dataset.width = String(i);
      b.dataset.tip = `${names[i]} (pen ${w}px, highlighter ${HIGHLIGHTER_WIDTHS[i]}px, eraser ${ERASER_SIZES[i]}px)`;
      b.dataset.key = i === 0 ? "[" : i === 2 ? "]" : "";
      b.setAttribute("aria-label", `${names[i]} size`);
      const d = Math.max(4, w * 1.5 + 2);
      b.innerHTML = `<span style="width:${d}px;height:${d}px"></span>`;
      b.addEventListener("click", () => {
        this.editor.setWidthIndex(i);
        this.actions.onToolPrefsChanged();
      });
      return b;
    });
  }

  refreshToolbar(): void {
    const ed = this.editor;
    for (const [tool, b] of this.toolButtons) {
      b.setAttribute("aria-pressed", String(ed.tool === tool));
    }
    this.shapeBtn.innerHTML = ICONS[ed.shapeKind] + `<span class="caret">${ICONS.chevron}</span>`;
    this.shapeBtn.dataset.tip = `${SHAPE_LABEL[ed.shapeKind]} (click again for other shapes)`;
    setKey(this.shapeBtn, SHAPE_KEY[ed.shapeKind]);
    this.eraserBtn.dataset.tip =
      ed.eraserMode === "precise" ? "Eraser: cuts through ink (click again for options)" : "Eraser: removes whole strokes (click again for options)";
    for (const s of document.querySelectorAll<HTMLElement>("[data-color]"))
      s.setAttribute("aria-pressed", String(s.dataset.color === ed.activeColor));
    for (const s of document.querySelectorAll<HTMLElement>("[data-width]"))
      s.setAttribute("aria-pressed", String(Number(s.dataset.width) === ed.activeWidthIndex));
    this.paletteCompactBtn.innerHTML = `<span style="width:20px;height:20px;border-radius:50%;background:${ed.activeColor};box-shadow:inset 0 0 0 1.5px rgba(0,0,0,.12)"></span>`;
    this.undoBtn.disabled = !ed.history.canUndo || ed.readOnly;
    this.redoBtn.disabled = !ed.history.canRedo || ed.readOnly;
    const pinned = this.actions.isPinned();
    this.pinBtn.innerHTML = pinned ? ICONS.pin : ICONS.pinOff;
    this.pinBtn.setAttribute("aria-pressed", String(pinned));
    this.pinBtn.dataset.tip = pinned ? "Pinned on top: click to unpin" : "Keep Whitey on top of other windows";
    this.stage.dataset.tool = ed.tool;
  }

  setUpdateBadge(on: boolean): void {
    this.menuBtn.classList.toggle("badge-dot", on);
  }

  // --------------------------------------------------------------- popovers

  private popover(anchor: HTMLElement, build: (p: HTMLElement) => void): void {
    this.closePopover();
    const p = document.createElement("div");
    p.className = "popover";
    build(p);
    // Short screens (phones on their side): long menus scroll instead of running off screen.
    p.style.maxHeight = `${window.innerHeight - 16}px`;
    p.style.overflowY = "auto";
    this.popLayer.append(p);
    const r = anchor.getBoundingClientRect();
    const pw = p.offsetWidth;
    const ph = p.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), vw - pw - 8);
    let top = r.bottom + 8;
    const dock = anchor.closest<HTMLElement>(".dock");
    const rail = dock && getComputedStyle(dock).flexDirection === "column" && getComputedStyle(dock).position === "fixed";
    if (rail) {
      // Tools in the left rail (phones on their side) open their menus to the right.
      left = Math.min(r.right + 8, vw - pw - 8);
      top = Math.max(8, Math.min(r.top + r.height / 2 - ph / 2, vh - ph - 8));
    } else if (top + ph > vh - 8) {
      // Tools along the bottom (phones) open their menus upward; on the left rail, sideways.
      if (r.top - 8 - ph >= 8) top = r.top - 8 - ph;
      else {
        top = Math.max(8, Math.min(r.top, vh - ph - 8));
        if (r.right + 8 + pw <= vw - 8) left = r.right + 8;
      }
    }
    p.style.left = `${left}px`;
    p.style.top = `${top}px`;
    this.openPopover = p;
    this.hideTip();
  }

  closePopover(): void {
    this.openPopover?.remove();
    this.openPopover = null;
  }

  private updateMenuItem(): HTMLButtonElement {
    const label = this.menuBtn.classList.contains("badge-dot") ? "Update available…" : "Check for updates";
    return this.menuItem("update", label, null, () => this.actions.checkForUpdates(true));
  }

  private menuItem(icon: IconName | null, label: string, key: string | null, onClick: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "menu-item";
    b.innerHTML = `${icon ? ICONS[icon] : ""}<span>${label}</span>${kbd(key)}`;
    b.addEventListener("click", () => {
      this.closePopover();
      onClick();
    });
    return b;
  }

  private showShapeMenu(): void {
    const ed = this.editor;
    this.popover(this.shapeBtn, (p) => {
      for (const k of ["rect", "ellipse", "line", "arrow"] as ShapeKind[]) {
        p.append(
          this.menuItem(k, SHAPE_LABEL[k], SHAPE_KEY[k], () => {
            ed.shapeKind = k;
            ed.setTool("shape");
            ed.emit("tool");
          }),
        );
      }
      const sepEl = document.createElement("div");
      sepEl.className = "menu-sep";
      p.append(sepEl);
      p.append(
        this.menuItem(ed.shapeFill ? "fill" : "noFill", ed.shapeFill ? "Soft fill: on" : "Soft fill: off", null, () => {
          ed.shapeFill = !ed.shapeFill;
          ed.emit("tool");
          this.toast(ed.shapeFill ? "New rectangles and ellipses get a soft fill" : "New shapes are outlines only");
        }),
      );
    });
  }

  private showEraserMenu(): void {
    const ed = this.editor;
    this.popover(this.eraserBtn, (p) => {
      p.append(
        this.menuItem(null, `${ed.eraserMode === "precise" ? "● " : ""}Precise: cut through ink`, null, () => {
          ed.eraserMode = "precise";
          ed.emit("tool");
          this.actions.onToolPrefsChanged();
        }),
        this.menuItem(null, `${ed.eraserMode === "whole" ? "● " : ""}Whole strokes`, null, () => {
          ed.eraserMode = "whole";
          ed.emit("tool");
          this.actions.onToolPrefsChanged();
        }),
      );
    });
  }

  /** My pens: three saved pens to switch to in one tap (keys 1, 2, 3), and Hold to straighten. */
  showPenMenu(anchor: HTMLElement = this.toolButtons.get("pen")!): void {
    const ed = this.editor;
    this.popover(anchor, (p) => {
      p.classList.add("pens-menu");
      const title = document.createElement("div");
      title.className = "menu-title";
      title.textContent = "My pens";
      p.append(title);
      ed.favorites.forEach((preset, i) => {
        const row = document.createElement("div");
        row.className = "pen-row";
        const use = document.createElement("button");
        use.type = "button";
        use.className = "menu-item pen-use";
        use.dataset.pen = String(i + 1);
        const current =
          ed.tool === preset.tool && ed.activeColor === preset.color && ed.activeWidthIndex === preset.widthIndex;
        use.setAttribute("aria-pressed", String(current));
        use.innerHTML = `${presetSample(preset)}<span>${presetName(preset)}</span>${kbd(`kb:pen${i + 1}`)}`;
        use.addEventListener("click", () => {
          this.closePopover();
          ed.useFavorite(i);
          this.actions.onToolPrefsChanged();
        });
        const save = document.createElement("button");
        save.type = "button";
        save.className = "btn pen-save";
        save.textContent = "Save here";
        save.dataset.tip = `Keep the ${ed.tool === "highlighter" ? "highlighter" : "pen"} you have now as pen ${i + 1}`;
        save.addEventListener("click", () => {
          ed.saveFavorite(i);
          this.actions.onToolPrefsChanged();
          this.toast(`Saved as pen ${i + 1}: ${presetName(ed.favorites[i])}`);
          this.showPenMenu(anchor);
        });
        row.append(use, save);
        p.append(row);
      });
      const sepEl = document.createElement("div");
      sepEl.className = "menu-sep";
      p.append(sepEl);
      const hold = this.menuItem("straighten", `Hold to straighten: ${ed.straighten ? "On" : "Off"}`, null, () => {
        ed.straighten = !ed.straighten;
        ed.emit("tool");
        this.actions.onToolPrefsChanged();
        this.toast(ed.straighten ? "Hold the pen still at the end of a line or shape to make it neat" : "Hold to straighten is off");
      });
      hold.setAttribute("role", "menuitemcheckbox");
      hold.setAttribute("aria-checked", String(ed.straighten));
      hold.dataset.menu = "straighten";
      const hint = document.createElement("p");
      hint.className = "menu-hint";
      hint.textContent = "Draw a line, box, circle, triangle or arrow, then keep the pen still for a moment to make it neat.";
      p.append(hold, hint);
      p.style.width = "360px";
    });
  }

  /** Spots: save the place on screen, fly back to saved places, present them. */
  showSpotsMenu(): void {
    const hooks = this.spotsHooks;
    if (!hooks) return;
    this.popover(this.spotsBtn.offsetParent ? this.spotsBtn : this.menuBtn, (p) => buildSpotsMenu(p, this.editor, hooks, () => this.closePopover()));
  }

  /** Menu > Board background: the paper's pattern and color. */
  showBackgroundMenu(): void {
    const ed = this.editor;
    this.popover(this.menuBtn, (p) => {
      p.classList.add("bg-menu");
      const title = (t: string) => {
        const d = document.createElement("div");
        d.className = "menu-title";
        d.textContent = t;
        return d;
      };
      const patterns = document.createElement("div");
      patterns.className = "bg-tiles";
      for (const pat of PATTERNS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `bg-tile pattern-${pat}`;
        b.dataset.pattern = pat;
        b.setAttribute("aria-pressed", String(ed.look.pattern === pat));
        b.innerHTML = `<span class="bg-sample"></span><span>${PATTERN_NAMES[pat]}</span>`;
        b.addEventListener("click", () => {
          ed.setLook({ pattern: pat });
          for (const t of patterns.children) t.setAttribute("aria-pressed", String((t as HTMLElement).dataset.pattern === pat));
        });
        patterns.append(b);
      }
      const papers = document.createElement("div");
      papers.className = "bg-tiles";
      for (const id of PAPER_COLORS) {
        const paper = PAPERS.find((x) => x.id === id)!;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "bg-tile paper";
        b.dataset.paper = id;
        b.setAttribute("aria-pressed", String(ed.look.paper === id));
        b.innerHTML = `<span class="bg-sample" style="background:${paper.value}"></span><span>${paper.name}</span>`;
        b.addEventListener("click", () => {
          ed.setLook({ paper: id });
          for (const t of papers.children) t.setAttribute("aria-pressed", String((t as HTMLElement).dataset.paper === id));
        });
        papers.append(b);
      }
      const hint = document.createElement("p");
      hint.className = "menu-hint";
      hint.textContent = "Saved with this board. Exports use the paper color when you pick the Paper background.";
      p.append(title("Pattern"), patterns, title("Paper"), papers, hint);
      p.style.width = "336px";
    });
    const pop = this.openPopover!;
    const r = this.menuBtn.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(r.right - pop.offsetWidth, window.innerWidth - pop.offsetWidth - 8))}px`;
  }

  /** Recolor the selected ink, shapes and text from the selection bar. */
  private showRecolorMenu(anchor: HTMLElement, current: string | null): void {
    this.popover(anchor, (p) => {
      const row = document.createElement("div");
      row.className = "row";
      for (const c of PEN_COLORS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "swatch";
        b.dataset.recolor = c.value;
        b.dataset.tip = c.name;
        b.setAttribute("aria-label", `${c.name}`);
        b.setAttribute("aria-pressed", String(c.value === current));
        b.style.setProperty("--c", c.value);
        b.innerHTML = "<span></span>";
        b.addEventListener("click", () => {
          this.closePopover();
          this.editor.recolorSelection(c.value);
        });
        row.append(b);
      }
      p.append(row);
      p.style.maxWidth = "340px";
    });
  }

  private showPaletteMenu(): void {
    this.popover(this.paletteCompactBtn, (p) => {
      const row1 = document.createElement("div");
      row1.className = "row";
      row1.append(...this.paletteSwatches());
      const row2 = document.createElement("div");
      row2.className = "row";
      row2.append(...this.widthButtons());
      p.append(row1, row2);
      p.style.maxWidth = "340px";
    });
    this.refreshToolbar();
  }

  private showMainMenu(): void {
    const a = this.actions;
    const mobile = a.isMobile();
    this.popover(this.menuBtn, (p) => {
      const s = () => {
        const d = document.createElement("div");
        d.className = "menu-sep";
        return d;
      };
      p.append(
        this.menuItem("save", "Save now", "kb:save", () => a.saveNow()),
        this.menuItem("open", "Open a board file…", "kb:open", () => a.openBoard()),
      );
      const recent = this.menuItem("recent", "Recent boards…", null, () => a.showRecent());
      recent.dataset.menu = "recent";
      const n = a.recentFiles().length;
      if (n) recent.insertAdjacentHTML("beforeend", `<span class="menu-count">${n}</span>`);
      p.append(
        recent,
        this.menuItem("duplicate", "Save a copy as…", "kb:saveCopy", () => a.saveCopy()),
        this.menuItem("exportImage", "Export as picture or PDF…", "kb:export", () => a.exportBoard()),
        this.menuItem("backup", "Restore from a backup…", null, () => a.showBackups()),
        s(),
        this.menuItem("search", "Find on board…", "kb:find", () => a.openFind()),
        this.menuItem("picture", "Add a picture…", "Ctrl+V", () => a.insertPicture()),
        this.menuItem("spot", "Spots (saved places)…", null, () => this.showSpotsMenu()),
        this.menuItem("background", "Board background…", null, () => this.showBackgroundMenu()),
        this.menuItem("present", "Present", "kb:present", () => a.togglePresent()),
      );
      if (mobile) {
        const finger = this.menuItem("pen", `Draw with finger: ${a.fingerDraws() ? "On" : "Off"}`, null, () => a.toggleFingerDraws());
        finger.setAttribute("role", "menuitemcheckbox");
        finger.setAttribute("aria-checked", String(a.fingerDraws()));
        finger.dataset.menu = "finger";
        p.append(finger);
        if (a.canCheckForUpdates()) p.append(this.updateMenuItem());
      } else {
        if (a.canAutostart()) {
          const startup = this.menuItem("power", `Open when Windows starts: ${a.autostartOn() ? "On" : "Off"}`, null, () => a.toggleAutostart());
          startup.setAttribute("role", "menuitemcheckbox");
          startup.setAttribute("aria-checked", String(a.autostartOn()));
          startup.dataset.menu = "autostart";
          p.append(startup);
        }
        p.append(this.updateMenuItem());
      }
      p.append(
        this.menuItem("layers", "Layers", null, () => a.toggleLayers()),
        this.menuItem("help", "How to use Whitey", "kb:help", () => a.openManual()),
        this.menuItem("tour", "Replay the welcome tour", null, () => a.startTour()),
      );
      p.append(this.menuItem("settings", "Preferences…", mobile ? null : "kb:preferences", () => a.openPreferences()));
      if (!mobile) p.append(this.menuItem("keyboard", "Keyboard shortcuts", null, () => this.showShortcuts()));
      p.append(this.menuItem("info", "About Whitey", null, () => a.showAbout()));
      p.style.minWidth = "260px";
    });
    // keep the menu inside the window on the right edge
    const pop = this.openPopover!;
    const r = this.menuBtn.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(r.right - pop.offsetWidth, window.innerWidth - pop.offsetWidth - 8))}px`;
  }

  // ------------------------------------------------------------- contextbar

  refreshContextbar(): void {
    const ed = this.editor;
    const bar = this.contextbar;
    const box = this.renderer.selectionScreenBox();
    if (!box || this.input?.busy || ed.tool !== "lasso") {
      bar.hidden = true;
      return;
    }
    const sel = ed.selectedItems();
    bar.replaceChildren();
    // Group and Ungroup come first, with words, so they are easy to find.
    // Bring to front / Send to back stay as keyboard shortcuts only (Ctrl+] / Ctrl+[).
    if (sel.length > 1 && !ed.selectionIsOneGroup) bar.append(labeledButton("group", "Group", "kb:group", () => ed.groupSelection()));
    if (ed.selectionIsGrouped) bar.append(labeledButton("ungroup", "Ungroup", "kb:ungroup", () => ed.ungroupSelection()));
    if (sel.length === 1 && (sel[0].type === "text" || sel[0].type === "note")) {
      const id = sel[0].id;
      bar.append(labeledButton("text", "Edit text", "Double-tap", () => this.editNote(id)));
    }
    const texts = sel.filter((i): i is TextItem => i.type === "text");
    if (texts.length > 0 && texts.length === sel.length) {
      if (bar.childElementCount) bar.append(sep());
      this.textControls(bar, texts);
    }
    if (bar.childElementCount) bar.append(sep());
    const rotate = labeledButton("rotate", "Rotate", null, () => ed.rotateSelection(Math.PI / 2));
    rotate.dataset.tip = "Turn a quarter. Or drag the round handle under the box to turn it any way.";
    bar.append(rotate);
    const inked = sel.filter((i) => i.type === "stroke" || i.type === "shape");
    if (inked.length) {
      const colors = new Set(inked.map((i) => (i.type === "stroke" || i.type === "shape" ? i.color : "")));
      const one = colors.size === 1 ? [...colors][0] : null;
      const color = labeledButton("palette", "Color", null, () => this.showRecolorMenu(color, one));
      color.dataset.tip = "Change the color of the selected drawing and shapes";
      color.dataset.popoverOwner = "recolor";
      color.querySelector("svg")!.outerHTML = `<span class="color-dot" style="background:${one ?? "conic-gradient(#d9435a,#ee8427,#d9a514,#3b9a5e,#2e7bd6,#7b5bd5,#d9435a)"}"></span>`;
      bar.append(color);
    }
    bar.append(button("duplicate", "Duplicate", "kb:duplicate", () => ed.duplicateSelection()));
    if (sel.some((i) => i.type === "note")) {
      bar.append(sep());
      for (const c of NOTE_COLORS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "swatch note-swatch";
        b.style.setProperty("--c", c.value);
        b.dataset.tip = `${c.name} note`;
        b.innerHTML = "<span></span>";
        b.addEventListener("click", () => ed.setNoteColor(c.id));
        bar.append(b);
      }
    }
    bar.append(sep(), button("trash", "Delete", "Delete", () => ed.deleteSelection()));
    bar.hidden = false;
    const bw = bar.offsetWidth;
    const bh = bar.offsetHeight;
    const { top: minTop, bottom: bottomRoom } = this.chromeInsets();
    const maxTop = window.innerHeight - bh - bottomRoom;
    let top = box.minY - bh - 12;
    if (top < minTop) top = box.maxY + 12;
    if (top > maxTop) top = Math.max(minTop, Math.min(box.minY + 8, maxTop));
    const left = Math.min(Math.max(8, (box.minX + box.maxX) / 2 - bw / 2), window.innerWidth - bw - 8);
    bar.style.left = `${left}px`;
    bar.style.top = `${top}px`;
  }

  /** Space taken by the toolbar at the top and the status bar or dock at the bottom. */
  chromeInsets(): { top: number; bottom: number } {
    let top = 70;
    let bottom = 56;
    const dock = this.toolbar.querySelector<HTMLElement>(".dock");
    if (dock && getComputedStyle(dock).position === "fixed") {
      const r = dock.getBoundingClientRect();
      const appbar = this.toolbar.querySelector<HTMLElement>(".appbar");
      top = (appbar?.getBoundingClientRect().bottom ?? 56) + 8;
      // A dock along the bottom also pushes the status bar up.
      if (r.width > r.height) bottom = window.innerHeight - r.top + 52;
    }
    return { top, bottom };
  }

  /** Canva-style text controls: size − / + with a size list, bold, italic, alignment and color. */
  private textControls(bar: HTMLElement, texts: TextItem[]): void {
    const st = textStyleOf(texts);
    const stepper = document.createElement("div");
    stepper.className = "size-stepper";
    const sizeBtn = document.createElement("button");
    sizeBtn.type = "button";
    sizeBtn.className = "btn size-value";
    sizeBtn.textContent = st.fontSize === null ? "–" : String(st.fontSize);
    sizeBtn.dataset.tip = "Text size: tap for a list";
    sizeBtn.dataset.popoverOwner = "size";
    sizeBtn.setAttribute("aria-label", `Text size ${sizeBtn.textContent}`);
    sizeBtn.addEventListener("click", () => this.showSizeMenu(sizeBtn, st.fontSize));
    stepper.append(
      button("zoomOut", "Smaller text", null, () => this.restyleText("Smaller text", (t) => ({ fontSize: nextFontSize(t.fontSize, -1) }))),
      sizeBtn,
      button("zoomIn", "Bigger text", null, () => this.restyleText("Bigger text", (t) => ({ fontSize: nextFontSize(t.fontSize, 1) }))),
    );
    const bold = button("bold", "Bold", "kb:bold", () => this.restyleText("Bold", { bold: !st.bold }));
    bold.setAttribute("aria-pressed", String(st.bold));
    const italic = button("italic", "Italic", "kb:italic", () => this.restyleText("Italic", { italic: !st.italic }));
    italic.setAttribute("aria-pressed", String(st.italic));
    const next = nextAlign(st.align);
    const align = button(ALIGN_ICON[st.align], `Lined up ${ALIGN_WORD[st.align]} (tap for ${ALIGN_WORD[next]})`, null, () =>
      this.restyleText("Align text", { align: next }),
    );
    align.setAttribute("aria-label", `Align text: ${ALIGN_WORD[st.align]}`);
    align.dataset.align = st.align;
    const color = document.createElement("button");
    color.type = "button";
    color.className = "btn text-color";
    color.dataset.tip = "Text color";
    color.dataset.popoverOwner = "text-color";
    color.setAttribute("aria-label", "Text color");
    color.innerHTML = `<span class="text-color-a">A</span><span class="text-color-bar"></span>`;
    (color.lastElementChild as HTMLElement).style.background = st.color ?? "linear-gradient(90deg,#d9435a,#ee8427,#3b9a5e,#2e7bd6,#7b5bd5)";
    color.addEventListener("click", () => this.showTextColorMenu(color, st.color));
    bar.append(stepper, bold, italic, align, color);
  }

  /** Restyle the selected text layers as one undo step, refitting their height to the new look. */
  restyleText(label: string, patch: TextStylePatch | ((t: TextItem) => TextStylePatch)): void {
    const ed = this.editor;
    if (ed.readOnly) return;
    const styled = styleText(ed.items, ed.selection, patch);
    if (styled === ed.items) return;
    const next = styled.map((it, i) => (it !== ed.items[i] && it.type === "text" ? this.renderer.fitText(it) : it));
    ed.commit(next, label);
  }

  /** Ctrl+B / Ctrl+I: switch bold or italic for the selected text (on when any is off). */
  toggleTextStyle(style: "bold" | "italic"): boolean {
    const texts = this.editor.selectedItems().filter((i): i is TextItem => i.type === "text");
    if (!texts.length) return false;
    const on = !textStyleOf(texts)[style];
    this.restyleText(style === "bold" ? "Bold" : "Italic", { [style]: on });
    return true;
  }

  private showSizeMenu(anchor: HTMLElement, current: number | null): void {
    this.popover(anchor, (p) => {
      p.classList.add("size-menu");
      for (const size of FONT_SIZES) {
        const b = this.menuItem(null, String(size), null, () => this.restyleText("Text size", { fontSize: size }));
        if (size === current) b.setAttribute("aria-current", "true");
        p.append(b);
      }
    });
    this.openPopover?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: "center" });
  }

  private showTextColorMenu(anchor: HTMLElement, current: string | null): void {
    this.popover(anchor, (p) => {
      const row = document.createElement("div");
      row.className = "row";
      for (const c of PEN_COLORS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "swatch";
        b.dataset.textColor = c.value;
        b.dataset.tip = c.name;
        b.setAttribute("aria-label", `${c.name} text`);
        b.setAttribute("aria-pressed", String(c.value === current));
        b.style.setProperty("--c", c.value);
        b.innerHTML = "<span></span>";
        b.addEventListener("click", () => {
          this.closePopover();
          this.restyleText("Text color", { color: c.value });
        });
        row.append(b);
      }
      p.append(row);
      p.style.maxWidth = "340px";
    });
  }

  // --------------------------------------------------------------- statusbar

  private buildStatusbar(): void {
    const left = document.createElement("div");
    left.className = "status-left";
    left.innerHTML = `<span class="logo">${LOGO}</span><span class="wordmark">whitey</span>`;
    this.saveState = document.createElement("span");
    this.saveState.className = "save-state";
    this.saveState.textContent = "Loading…";
    this.updatePill = document.createElement("button");
    this.updatePill.className = "update-pill";
    this.updatePill.hidden = true;
    this.updatePill.addEventListener("click", () => this.actions.checkForUpdates(true));
    left.append(this.saveState, this.updatePill);

    const zoom = document.createElement("div");
    zoom.className = "zoom-box";
    this.zoomLabel = document.createElement("button");
    this.zoomLabel.className = "zoom-label";
    this.zoomLabel.dataset.tip = "Zoom to 100%";
    this.zoomLabel.dataset.kb = "zoom100";
    this.zoomLabel.addEventListener("click", () => this.editor.resetZoom());
    zoom.append(
      button("zoomOut", "Zoom out", "kb:zoomOut", () => this.editor.zoomBy(1 / 1.25)),
      this.zoomLabel,
      button("zoomIn", "Zoom in", "kb:zoomIn", () => this.editor.zoomBy(1.25)),
      button("fit", "Fit everything in view", "kb:fit", () => this.editor.fitToContent()),
    );
    this.statusbar.append(left, zoom);
  }

  private refreshZoom(): void {
    this.zoomLabel.textContent = `${Math.round(this.editor.view.zoom * 100)}%`;
  }

  setLayersOpen(open: boolean): void {
    this.layersBtn.setAttribute("aria-pressed", String(open));
  }

  setSaveState(text: string, state: string): void {
    this.saveState.textContent = text;
    this.saveState.dataset.state = state;
  }

  setUpdatePill(version: string | null): void {
    this.updatePill.hidden = !version;
    if (version) this.updatePill.textContent = `Update ${version} ready`;
    this.setUpdateBadge(!!version);
  }

  showBanner(text: string | null): void {
    this.banner.hidden = !text;
    this.banner.textContent = text ?? "";
  }

  // ---------------------------------------------------------- note editing

  private setupNoteEditor(): void {
    const ta = this.noteEditor;
    ta.addEventListener("input", () => {
      if (ta.dataset.mode === "text") this.positionNoteEditor();
    });
    ta.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        this.commitNoteEdit();
        return;
      }
      // Bold / italic keys from Preferences, as long as they don't type a letter.
      const combo = comboFromEvent(e);
      if (ta.dataset.mode !== "text" || !combo || !(e.ctrlKey || e.metaKey || e.altKey || isFunctionKey(combo))) return;
      const action = actionForCombo(keymap.current, combo);
      if (action === "bold" || action === "italic") {
        e.preventDefault();
        this.toggleTextStyle(action);
      }
    });
    ta.addEventListener("blur", () => this.commitNoteEdit());
    ta.addEventListener("pointerdown", (e) => e.stopPropagation());
  }

  /** Open the inline editor for a sticky note or a text layer. */
  editNote(id: string): void {
    if (this.editingId) this.commitNoteEdit();
    const note = this.editor.items.find((i) => i.id === id);
    if (!note || (note.type !== "note" && note.type !== "text") || this.editor.readOnly) return;
    this.editingId = id;
    this.editor.setEditingNote(id);
    this.noteEditor.dataset.mode = note.type;
    this.noteEditor.placeholder = note.type === "text" ? "Type something" : "";
    this.noteEditor.setAttribute("aria-label", note.type === "text" ? "Text" : "Sticky note text");
    this.noteEditor.value = note.text;
    this.noteEditor.hidden = false;
    this.positionNoteEditor();
    // Focus only in response to her own click/tap on the note.
    this.noteEditor.focus();
    this.noteEditor.setSelectionRange(note.text.length, note.text.length);
  }

  commitNoteEdit(): void {
    const id = this.editingId;
    if (!id) return;
    this.editingId = null;
    const text = this.noteEditor.value;
    this.noteEditor.hidden = true;
    this.noteEditor.blur();
    const ed = this.editor;
    ed.setEditingNote(null);
    const idx = ed.items.findIndex((i) => i.id === id);
    if (idx < 0) return;
    const note = ed.items[idx];
    if (note.type === "text") {
      // A text layer with nothing left in it is removed, like in a design tool. A new
      // box closed without typing simply disappears, leaving nothing to undo.
      if (!text.trim()) {
        if (!ed.dropLastStep("Add text", id)) ed.commit(ed.items.filter((i) => i.id !== id), "Delete text", []);
        return;
      }
      const fitted = this.renderer.fitText({ ...note, text, w: this.textWidth(note, text) });
      // Typing into a box that was just added makes one undo step together with adding it.
      if (ed.dropLastStep("Add text", id)) {
        ed.commit([...ed.items, fitted], "Add text", [id]);
        return;
      }
      if (note.text === text) return;
      const next = ed.items.slice();
      next[idx] = fitted;
      ed.commit(next, "Edit text");
      return;
    }
    if (note.type !== "note" || note.text === text) return;
    const next = ed.items.slice();
    next[idx] = { ...note, text };
    ed.commit(next, "Edit note");
  }

  private positionNoteEditor(): void {
    const id = this.editingId;
    if (!id) return;
    const note = this.editor.items.find((i) => i.id === id);
    if (!note || (note.type !== "note" && note.type !== "text")) {
      this.editingId = null;
      this.noteEditor.hidden = true;
      return;
    }
    const v = this.editor.view;
    const tl = worldToScreen(v, note.x, note.y);
    const ta = this.noteEditor;
    ta.style.left = `${tl.x}px`;
    ta.style.top = `${tl.y}px`;
    ta.style.fontSize = `${note.fontSize * v.zoom}px`;
    // A turned note or text box is typed into at the same turn.
    ta.style.transformOrigin = `${(note.w * v.zoom) / 2}px ${(note.h * v.zoom) / 2}px`;
    ta.style.transform = note.rot ? `rotate(${note.rot}rad)` : "";
    if (note.type === "text") {
      // Same font, size, style, color and wrap width as the text drawn on the board.
      // An empty new box is as wide as its "Type something" hint.
      ta.style.width = `${this.textWidth(note, ta.value || ta.placeholder) * v.zoom + 1}px`;
      ta.style.padding = "0";
      ta.style.color = note.color;
      ta.style.fontFamily = TEXT_FONT;
      ta.style.lineHeight = String(TEXT_LINE);
      ta.style.fontWeight = note.bold ? "700" : "400";
      ta.style.fontStyle = note.italic ? "italic" : "normal";
      ta.style.textAlign = note.align ?? "left";
      this.fitTextEditor();
      return;
    }
    ta.style.width = `${note.w * v.zoom}px`;
    ta.style.height = `${note.h * v.zoom}px`;
    ta.style.padding = `${NOTE_PAD * v.zoom}px`;
    ta.style.color = "";
    ta.style.fontFamily = "";
    ta.style.lineHeight = "";
    ta.style.fontWeight = "";
    ta.style.fontStyle = "";
    ta.style.textAlign = "";
  }

  /** The Text tool: a new, empty text box at `at`, selected and ready to type in (as in Canva). */
  addText(at: Vec): void {
    const ed = this.editor;
    if (ed.readOnly) return;
    const fontSize = NEW_TEXT_PX / ed.view.zoom;
    const lh = fontSize * TEXT_LINE;
    const item: TextItem = {
      id: newId("t"),
      type: "text",
      x: at.x,
      y: at.y - lh / 2,
      w: fontSize,
      h: lh,
      text: "",
      color: ed.color,
      fontSize,
    };
    ed.setTool("lasso");
    ed.commit([...ed.items, item], "Add text", [item.id]);
    this.editNote(item.id);
  }

  /** A text layer widens as she types a longer line (up to a comfortable width), then wraps. */
  private textWidth(t: TextItem, text: string): number {
    const cap = Math.max(t.w, 560 / this.editor.view.zoom);
    return Math.max(t.w, this.renderer.measureText(text, t.fontSize, cap, t).w);
  }

  /** Grow or shrink the text editor to fit what she has typed. */
  private fitTextEditor(): void {
    const ta = this.noteEditor;
    // Measured from zero height: "auto" would keep a textarea's default two rows.
    ta.style.height = "0px";
    ta.style.height = `${ta.scrollHeight}px`;
  }

  get isEditingNote(): boolean {
    return this.editingId !== null;
  }

  // ---------------------------------------------------------------- tooltips

  private setupTooltips(): void {
    document.addEventListener("pointerover", (e) => {
      if (e.pointerType === "touch") return; // a finger has no hover; a tap would leave a tip behind
      const t = (e.target as HTMLElement).closest?.<HTMLElement>("[data-tip]");
      if (!t || this.openPopover?.contains(t)) return;
      if (this.tipTimer) clearTimeout(this.tipTimer);
      this.tipTimer = setTimeout(() => this.showTip(t), 450);
    });
    document.addEventListener("pointerout", (e) => {
      const t = (e.target as HTMLElement).closest?.("[data-tip]");
      if (t) this.hideTip();
    });
    document.addEventListener("pointerdown", () => this.hideTip(), true);
  }

  private showTip(t: HTMLElement): void {
    if (!t.isConnected) return;
    const kb = t.dataset.kb ? keymap.label(t.dataset.kb, " / ") : "";
    const key = t.dataset.kb ? (kb ? kb + (t.dataset.kbExtra ?? "") : (t.dataset.kbExtra ?? "").replace(/^ \/ /, "")) : t.dataset.key;
    this.tooltip.innerHTML = `<span>${t.dataset.tip}</span>${key ? `<kbd>${escapeHtml(key)}</kbd>` : ""}`;
    this.tooltip.hidden = false;
    const r = t.getBoundingClientRect();
    const tw = this.tooltip.offsetWidth;
    const th = this.tooltip.offsetHeight;
    let top = r.bottom + 8;
    if (top + th > window.innerHeight - 8) top = r.top - th - 8;
    this.tooltip.style.top = `${top}px`;
    this.tooltip.style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - tw / 2), window.innerWidth - tw - 8)}px`;
  }

  private hideTip(): void {
    if (this.tipTimer) clearTimeout(this.tipTimer);
    this.tipTimer = null;
    this.tooltip.hidden = true;
  }

  // ----------------------------------------------------------------- toasts

  toast(msg: string, ms = 2600): void {
    const el = document.createElement("div");
    el.className = "toast-msg";
    el.textContent = msg;
    this.toastBox.append(el);
    setTimeout(() => el.remove(), ms);
    while (this.toastBox.children.length > 3) this.toastBox.firstElementChild?.remove();
  }

  // ---------------------------------------------------------------- dialogs

  openDialog(build: (root: HTMLElement, close: () => void) => void): void {
    const d = this.dialog;
    if (d.open) d.close();
    d.replaceChildren();
    const root = document.createElement("div");
    root.className = "dlg";
    const close = () => d.close();
    build(root, close);
    d.append(root);
    d.showModal();
  }

  showShortcuts(): void {
    this.openDialog((root, close) => {
      root.innerHTML = `<h2>${ICONS.keyboard} Keyboard shortcuts</h2>`;
      const grid = document.createElement("div");
      grid.className = "shortcut-grid";
      for (const [label, key] of shortcutRows()) {
        const a = document.createElement("span");
        a.textContent = label;
        const k = document.createElement("kbd");
        k.textContent = key;
        grid.append(a, k);
      }
      const actions = document.createElement("div");
      actions.className = "actions";
      const change = document.createElement("button");
      change.className = "secondary";
      change.textContent = "Change shortcuts…";
      change.onclick = () => {
        close();
        this.actions.openPreferences("keys");
      };
      const ok = document.createElement("button");
      ok.className = "primary";
      ok.textContent = "Close";
      ok.onclick = close;
      actions.append(change, ok);
      root.append(grid, actions);
    });
  }

  confirm(title: string, body: string, okLabel: string): Promise<boolean> {
    return new Promise((resolve) => {
      let answered = false;
      this.openDialog((root, close) => {
        root.innerHTML = `<h2>${title}</h2><p></p>`;
        root.querySelector("p")!.textContent = body;
        const actions = document.createElement("div");
        actions.className = "actions";
        const cancel = document.createElement("button");
        cancel.className = "secondary";
        cancel.textContent = "Cancel";
        const ok = document.createElement("button");
        ok.className = "primary";
        ok.textContent = okLabel;
        cancel.onclick = () => {
          answered = true;
          close();
          resolve(false);
        };
        ok.onclick = () => {
          answered = true;
          close();
          resolve(true);
        };
        actions.append(cancel, ok);
        root.append(actions);
      });
      // Closing with Esc counts as Cancel. A dialog that was open before this one
      // (Recent boards, for example) fires its own late "close" event while this
      // one is showing; that one is ignored.
      const onClose = () => {
        if (this.dialog.open) return;
        this.dialog.removeEventListener("close", onClose);
        if (!answered) resolve(false);
      };
      this.dialog.addEventListener("close", onClose);
    });
  }
}
