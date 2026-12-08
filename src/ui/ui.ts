import { ERASER_SIZES, HIGHLIGHTER_WIDTHS, OPACITY_STEPS, PEN_WIDTHS, type Editor, type Tool } from "../editor/editor";
import { MAX_COLORS, NOTE_PAPERS, addColor, colorAt, describeColor, noteTint, updatePalette, type Palette } from "../model/palettes";
import { colors } from "./colors";
import { PATTERNS, PAPER_COLORS } from "../model/document";
import type { PenPreset } from "../model/pens";
import { PAPERS, PATTERN_NAMES } from "../render/renderer";
import { buildSpotsMenu, type SpotsMenuHooks } from "./spots";
import { worldToScreen } from "../editor/camera";
import type { InputController } from "../editor/input";
import { newId } from "../model/ids";
import { FONT_SIZES, nextAlign, nextFontSize, styleText, textStyleOf, type TextStylePatch } from "../model/text";
import type { ImageItem, Item, ShapeKind, TextAlign, TextItem, Vec } from "../model/types";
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
  /** Change her palettes or the one in use (kept in settings). */
  setPalettes(list: Palette[], active: string): void;
}

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const SHAPE_LABEL: Record<ShapeKind, string> = { rect: "Rectangle", ellipse: "Ellipse", line: "Line", arrow: "Arrow" };
/** A new text box starts at this on-screen size, like pasted text. */
const NEW_TEXT_PX = 24;
const ALIGN_ICON: Record<TextAlign, IconName> = { left: "alignLeft", center: "alignCenter", right: "alignRight" };
const ALIGN_WORD: Record<TextAlign, string> = { left: "left", center: "centered", right: "right" };
const SHAPE_KEY: Record<ShapeKind, string> = { rect: "kb:rect", ellipse: "kb:ellipse", line: "kb:line", arrow: "kb:arrow" };
const SIZE_NAMES = ["Fine", "Medium", "Bold"];

/** "Ink, fine" / "Honey highlighter, medium" / "Light blue, bold, dashed, 50%": a saved pen in words. */
export function presetName(p: PenPreset): string {
  const color = describeColor(p.color);
  const size = SIZE_NAMES[p.widthIndex]?.toLowerCase() ?? "medium";
  if (p.tool === "highlighter") return `${color} highlighter, ${size}`;
  return [color, size, p.dash ? "dashed" : "", p.opacity !== undefined && p.opacity < 1 ? `${Math.round(p.opacity * 100)}%` : ""].filter(Boolean).join(", ");
}

/** A short sample line in a saved pen's color, size, dashes and opacity. */
function presetSample(p: PenPreset): string {
  const w = p.tool === "highlighter" ? [7, 10, 13][p.widthIndex] : [1.6, 2.8, 4.6][p.widthIndex];
  const op = p.tool === "highlighter" ? 0.45 : (p.opacity ?? 1);
  const dash = p.tool === "pen" && p.dash ? ` stroke-dasharray="${w * 2 + 2} ${w * 2 + 3}"` : "";
  return `<svg class="pen-sample" viewBox="0 0 44 20" width="44" height="20" aria-hidden="true"><path d="M4 13c6-7 10-7 14-3s9 5 13 0 7-5 9-3" fill="none" stroke="${p.color}" stroke-opacity="${op}" stroke-width="${w}" stroke-linecap="round"${dash}/></svg>`;
}

/** A round color button (the toolbar's colors and the color menus). */
function swatch(color: string, onClick: () => void, dataKey = "color", tip = describeColor(color)): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "swatch";
  b.dataset[dataKey] = color;
  b.dataset.tip = tip;
  b.setAttribute("aria-label", `${tip} color`);
  b.style.setProperty("--c", color);
  b.innerHTML = "<span></span>";
  b.addEventListener("click", onClick);
  return b;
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
  private swatchBox!: HTMLElement;
  private customSwatch!: HTMLButtonElement;
  private paletteSwitch!: HTMLButtonElement;
  private dashBtn!: HTMLButtonElement;
  private opacityBtn!: HTMLButtonElement;
  /** What the eyedropper does with the color it picks, while it waits for a tap. */
  private pickInto: ((hex: string) => boolean | void) | null = null;
  private pickHint: HTMLElement | null = null;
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
    colors.onChange(() => {
      this.paintSwatches();
      this.refreshToolbar();
      if (!this.contextbar.hidden) this.refreshContextbar();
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
    this.swatchBox = document.createElement("div");
    this.swatchBox.className = "swatches";
    this.customSwatch = swatch("#000000", () => {}, "custom");
    this.customSwatch.classList.add("custom-swatch");
    this.customSwatch.addEventListener("click", () => this.offerAddToPalette(this.editor.activeColor));
    this.paletteSwitch = button("chevron", "Palettes", null, () => this.showPaletteSwitch(this.paletteSwitch), "palette-switch");
    this.paletteSwitch.dataset.popoverOwner = "palettes";
    this.dashBtn = button("dashed", "Dashed lines", "kb:dashed", () => this.toggleDash(), "dash-btn");
    this.opacityBtn = button("opacity", "Opacity", null, () => this.showOpacityMenu(this.opacityBtn), "opacity-btn");
    this.opacityBtn.dataset.popoverOwner = "opacity";
    this.paintSwatches();
    inline.append(
      this.swatchBox,
      this.paletteSwitch,
      button("eyedropper", "Pick a color from the board", "kb:eyedropper", () => this.startToolEyedropper(), "eyedropper-btn"),
      sep(),
      ...this.widthButtons(),
      this.dashBtn,
      this.opacityBtn,
    );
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

  /** The active palette's colors, for the toolbar and the compact color menu. */
  private paletteSwatches(): HTMLElement[] {
    return colors.active.colors.map((c) =>
      swatch(c, () => {
        this.editor.setColor(c);
        this.actions.onToolPrefsChanged();
      }),
    );
  }

  /** Repaint the toolbar's colors from the active palette (after Preferences > Colors or a palette switch). */
  private paintSwatches(): void {
    this.swatchBox.replaceChildren(...this.paletteSwatches(), this.customSwatch);
    this.paletteSwitch.dataset.tip = `Palette: ${colors.active.name} (tap to switch)`;
    this.paletteSwitch.setAttribute("aria-label", `Palettes (using ${colors.active.name})`);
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
    // A color from the eyedropper (or another palette) shows as one more swatch, so she can see what's in hand.
    const inPalette = colors.active.colors.includes(ed.activeColor);
    this.customSwatch.hidden = inPalette;
    if (!inPalette) {
      const name = describeColor(ed.activeColor);
      this.customSwatch.style.setProperty("--c", ed.activeColor);
      this.customSwatch.dataset.custom = ed.activeColor;
      this.customSwatch.dataset.tip = `${name} ${ed.activeColor} (picked, not in this palette)`;
      this.customSwatch.setAttribute("aria-label", `${name}, picked color`);
      this.customSwatch.setAttribute("aria-pressed", "true");
    }
    const inkTool = ed.tool !== "highlighter" && ed.tool !== "note";
    this.dashBtn.setAttribute("aria-pressed", String(ed.dash && inkTool));
    this.dashBtn.classList.toggle("dim", !inkTool);
    this.dashBtn.dataset.tip = ed.dash ? "Dashed lines: on (pen, lines, arrows and shapes)" : "Dashed lines: off (pen, lines, arrows and shapes)";
    const pct = Math.round(ed.opacity * 100);
    this.opacityBtn.classList.toggle("dim", !inkTool);
    this.opacityBtn.dataset.badge = pct < 100 ? `${pct}` : "";
    this.opacityBtn.dataset.tip = `Opacity: ${pct}% (pen, lines and shapes)`;
    this.opacityBtn.setAttribute("aria-label", `Opacity ${pct}%`);
    for (const s of document.querySelectorAll<HTMLElement>("[data-width]"))
      s.setAttribute("aria-pressed", String(Number(s.dataset.width) === ed.activeWidthIndex));
    this.paletteCompactBtn.innerHTML = `<span style="width:20px;height:20px;border-radius:50%;background:${ed.activeColor};box-shadow:inset 0 0 0 1.5px rgba(0,0,0,.12)${ed.dash && inkTool ? ";outline:2px dashed rgba(59,56,51,.5);outline-offset:2px" : ""}"></span>`;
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

  /**
   * The selection's Color menu: the active palette's colors (with a palette
   * switcher), the eyedropper, and the classic papers when notes are selected.
   * Ink, shapes and text take the color; notes take a soft, light version of it.
   */
  private showRecolorMenu(anchor: HTMLElement, current: string | null): void {
    const ed = this.editor;
    const sel = ed.selectedItems();
    const onlyNotes = sel.length > 0 && sel.every((i) => i.type === "note");
    const hasNotes = sel.some((i) => i.type === "note");
    this.popover(anchor, (p) => {
      p.classList.add("color-menu");
      p.append(this.paletteHeader(() => this.showRecolorMenu(anchor, current)));
      const row = document.createElement("div");
      row.className = "row";
      for (const c of colors.active.colors) {
        const shown = onlyNotes ? noteTint(c) : c;
        const b = swatch(shown, () => {
          this.closePopover();
          ed.recolorSelection(c);
        }, "recolor", onlyNotes ? `${describeColor(c)} (soft, for notes)` : describeColor(c));
        b.setAttribute("aria-pressed", String(shown === current));
        row.append(b);
      }
      p.append(row);
      if (hasNotes) {
        const t = document.createElement("div");
        t.className = "menu-title";
        t.textContent = "Note papers";
        const papers = document.createElement("div");
        papers.className = "row";
        for (const n of NOTE_PAPERS) {
          const b = swatch(n.value, () => {
            this.closePopover();
            ed.recolorSelection(n.value, n.value);
          }, "paper", `${n.name} paper`);
          b.classList.add("note-swatch");
          b.setAttribute("aria-pressed", String(n.value === current));
          papers.append(b);
        }
        p.append(t, papers);
      }
      p.append(
        this.menuItem("eyedropper", "Pick a color from the board", "kb:eyedropper", () =>
          this.startEyedropper((hex) => ed.recolorSelection(hex), "Tap a color on the board for the selection"),
        ),
      );
      p.style.maxWidth = "340px";
    });
  }

  /** "Palette: Whitey ▾" at the top of a color menu: switch palettes without leaving the menu. */
  private paletteHeader(reopen: () => void): HTMLElement {
    const head = document.createElement("div");
    head.className = "palette-head";
    if (colors.list.length > 1) {
      for (const pal of colors.list) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "palette-tab";
        b.dataset.palette = pal.id;
        b.textContent = pal.name;
        b.setAttribute("aria-pressed", String(pal.id === colors.activeId));
        b.addEventListener("click", () => {
          this.usePalette(pal.id);
          reopen();
        });
        head.append(b);
      }
    } else {
      const t = document.createElement("span");
      t.className = "menu-title";
      t.textContent = colors.active.name;
      head.append(t);
    }
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "palette-edit";
    edit.textContent = "Edit…";
    edit.dataset.tip = "Make and change palettes (Preferences > Colors)";
    edit.addEventListener("click", () => {
      this.closePopover();
      this.actions.openPreferences("colors");
    });
    head.append(edit);
    return head;
  }

  private usePalette(id: string): void {
    this.actions.setPalettes(colors.list, id);
    this.toast(`Palette: ${colors.active.name}`, 1600);
  }

  /** The toolbar's palette switcher: her palettes, and a way to make and change them. */
  private showPaletteSwitch(anchor: HTMLElement): void {
    this.popover(anchor, (p) => {
      p.classList.add("palettes-menu");
      const title = document.createElement("div");
      title.className = "menu-title";
      title.textContent = "Palettes";
      p.append(title);
      for (const pal of colors.list) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "menu-item palette-row";
        b.dataset.palette = pal.id;
        b.setAttribute("aria-pressed", String(pal.id === colors.activeId));
        const dots = pal.colors.map((c) => `<i style="background:${c}"></i>`).join("");
        b.innerHTML = `<span class="palette-name"></span><span class="pal-strip">${dots}</span>`;
        b.querySelector(".palette-name")!.textContent = pal.name;
        b.addEventListener("click", () => {
          this.closePopover();
          this.usePalette(pal.id);
        });
        p.append(b);
      }
      const s2 = document.createElement("div");
      s2.className = "menu-sep";
      p.append(s2, this.menuItem("palette", "Make and change palettes…", null, () => this.actions.openPreferences("colors")));
      p.style.minWidth = "280px";
    });
  }

  /** Opacity for the pen, lines and shapes (or the selected ones): a slider and quick choices. */
  private showOpacityMenu(anchor: HTMLElement): void {
    const ed = this.editor;
    const ink = ed.tool === "lasso" ? ed.selectedInk() : [];
    const current = ink.length ? (ink[0].opacity ?? 1) : ed.opacity;
    this.popover(anchor, (p) => {
      p.classList.add("opacity-menu");
      const title = document.createElement("div");
      title.className = "menu-title";
      title.textContent = ink.length ? "Opacity of the selection" : "Opacity";
      const row = document.createElement("div");
      row.className = "opacity-row";
      const range = document.createElement("input");
      range.type = "range";
      range.min = "10";
      range.max = "100";
      range.step = "5";
      range.value = String(Math.round(current * 100));
      range.setAttribute("aria-label", "Opacity");
      range.style.setProperty("--c", ink.length ? ink[0].color : ed.color);
      const value = document.createElement("output");
      value.className = "opacity-value";
      const show = () => {
        value.textContent = `${range.value}%`;
        range.style.setProperty("--v", `${range.value}%`);
      };
      range.addEventListener("input", show);
      range.addEventListener("change", () => {
        ed.setOpacity(Number(range.value) / 100);
        this.actions.onToolPrefsChanged();
      });
      row.append(range, value);
      const quick = document.createElement("div");
      quick.className = "row opacity-quick";
      for (const v of OPACITY_STEPS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn wide opacity-step";
        b.dataset.opacity = String(v);
        b.textContent = `${Math.round(v * 100)}%`;
        b.setAttribute("aria-pressed", String(Math.abs(current - v) < 0.001));
        b.addEventListener("click", () => {
          range.value = String(Math.round(v * 100));
          show();
          ed.setOpacity(v);
          this.actions.onToolPrefsChanged();
          for (const q of quick.children) q.setAttribute("aria-pressed", String(q === b));
        });
        quick.append(b);
      }
      const hint = document.createElement("p");
      hint.className = "menu-hint";
      hint.textContent = "Lower is more see-through. Works for the pen, lines, arrows and shapes.";
      p.append(title, row, quick, hint);
      p.style.width = "280px";
      show();
    });
  }

  /** Dashed lines (D): for the selected ink and shapes, or for new ones. */
  toggleDash(): void {
    const ed = this.editor;
    const selected = ed.tool === "lasso" && ed.selectedInk().length > 0;
    const on = ed.toggleDash();
    if (!selected) {
      this.actions.onToolPrefsChanged();
      const where = ed.tool === "highlighter" || ed.tool === "note" ? " (for the pen, lines and shapes)" : "";
      this.toast(on ? `Dashed lines on${where}` : "Dashed lines off", 1600);
    }
  }

  // ------------------------------------------------------------- eyedropper

  /** The toolbar's eyedropper: the color goes into the pen (or the highlighter or new notes), or onto the selection. */
  startToolEyedropper(): void {
    const ed = this.editor;
    if (ed.tool === "lasso" && ed.selection.size) {
      this.startEyedropper((hex) => ed.recolorSelection(hex), "Tap a color on the board for the selection");
      return;
    }
    this.startEyedropper((hex) => {
      ed.setColor(hex);
      this.actions.onToolPrefsChanged();
      return this.offerAddToPalette(hex);
    }, "Tap any color on the board to pick it up");
  }

  /**
   * Wait for a tap on the board and hand the color there to `apply`. Esc (or the button again) cancels.
   * `apply` returns true when it already told her what happened (so there is no second "Picked" message).
   */
  startEyedropper(apply: (hex: string) => boolean | void, hint: string): void {
    this.closePopover();
    if (this.pickInto) {
      this.cancelEyedropper();
      return;
    }
    this.pickInto = apply;
    document.documentElement.dataset.picking = "true";
    this.input.pickNext((at, sx, sy) => this.pickAt(at, sx, sy));
    this.pickHint?.remove();
    this.pickHint = this.toast(`${hint} (Esc to cancel)`, 6000);
  }

  /** Stop waiting for an eyedropper tap. Returns true if it was waiting. */
  cancelEyedropper(): boolean {
    if (!this.pickInto) return false;
    this.pickInto = null;
    this.endPicking();
    this.input.pickNext(null);
    return true;
  }

  private endPicking(): void {
    delete document.documentElement.dataset.picking;
    this.pickHint?.remove();
    this.pickHint = null;
  }

  /** The color at a board point: a thing's own color, or the pixel when it is a picture. */
  colorAtPoint(at: Vec, sx: number, sy: number): string | null {
    const found = colorAt(this.editor.items, at, 4 / this.editor.view.zoom);
    return found === "picture" ? this.renderer.pixelAt(sx, sy) : found;
  }

  /** Alt+click with the pen, highlighter or a shape: pick up the color there. */
  altPick(at: Vec, sx: number, sy: number): void {
    const hex = this.colorAtPoint(at, sx, sy);
    if (!hex) return;
    this.editor.setColor(hex);
    this.actions.onToolPrefsChanged();
    this.toast(`Picked ${describeColor(hex)} ${hex}`, 1600);
  }

  private pickAt(at: Vec, sx: number, sy: number): void {
    const apply = this.pickInto;
    this.pickInto = null;
    this.endPicking();
    if (!apply) return;
    const hex = this.colorAtPoint(at, sx, sy);
    if (!hex) {
      this.toast("Nothing to pick there. Tap some ink, a shape, a note, text or a picture.", 3000);
      return;
    }
    if (apply(hex) !== true) this.toast(`Picked ${describeColor(hex)} ${hex}`, 1800);
  }

  /** After a pick: "Add to palette" when the color isn't in the active palette. Returns true if it showed a message. */
  private offerAddToPalette(hex: string): boolean {
    const pal = colors.active;
    if (pal.colors.includes(hex)) return false;
    const picked = `Picked ${describeColor(hex)} ${hex}.`;
    if (pal.colors.length >= MAX_COLORS) {
      this.toast(`${picked} ${pal.name} is full (8 colors), so change a color in Preferences > Colors to keep it.`, 3600);
      return true;
    }
    this.toast(`${picked} It isn't in ${pal.name} yet.`, 4200, {
      label: "Add to palette",
      run: () => {
        this.actions.setPalettes(updatePalette(colors.list, pal.id, { colors: addColor(colors.active.colors, hex) }), pal.id);
        this.toast(`Added to ${pal.name}`, 1600);
      },
    });
    return true;
  }

  private showPaletteMenu(): void {
    this.popover(this.paletteCompactBtn, (p) => {
      p.classList.add("color-menu");
      p.append(this.paletteHeader(() => this.showPaletteMenu()));
      const row1 = document.createElement("div");
      row1.className = "row";
      const custom = this.customSwatch.cloneNode(true) as HTMLButtonElement;
      custom.addEventListener("click", () => this.offerAddToPalette(this.editor.activeColor));
      row1.append(...this.paletteSwatches(), custom);
      const row2 = document.createElement("div");
      row2.className = "row";
      const dash = button("dashed", "Dashed lines", "kb:dashed", () => {
        this.toggleDash();
        this.showPaletteMenu();
      }, "dash-btn");
      const opacity = button("opacity", "Opacity", null, () => this.showOpacityMenu(this.paletteCompactBtn), "opacity-btn");
      opacity.dataset.popoverOwner = "opacity";
      const pick = button("eyedropper", "Pick a color from the board", "kb:eyedropper", () => this.startToolEyedropper(), "eyedropper-btn");
      row2.append(...this.widthButtons(), dash, opacity, pick);
      p.append(row1, row2);
      p.style.maxWidth = "360px";
    });
    this.refreshToolbar();
    // The copies in the menu show the same state as the toolbar's own buttons.
    const pop = this.openPopover;
    if (pop) {
      for (const sel of [".dash-btn", ".opacity-btn"]) {
        const src = this.toolbar.querySelector<HTMLElement>(`#palette-inline ${sel}`)!;
        const dst = pop.querySelector<HTMLElement>(sel)!;
        for (const a of ["aria-pressed", "data-badge", "data-tip", "class"]) {
          const v = src.getAttribute(a);
          if (v !== null) dst.setAttribute(a, v);
        }
      }
    }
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
    // One Color button for everything that has a color (text on its own has the text bar's A instead).
    const colorable = texts.length === sel.length ? [] : sel.filter((i): i is Exclude<Item, ImageItem> => i.type !== "image");
    if (colorable.length) {
      const set = new Set(colorable.map((i) => i.color));
      const one = set.size === 1 ? [...set][0] : null;
      const color = labeledButton("palette", "Color", null, () => this.showRecolorMenu(color, one));
      color.dataset.tip = sel.some((i) => i.type === "note")
        ? "Change the color (sticky notes get a soft version of it)"
        : "Change the color of the selected drawing and shapes";
      color.dataset.popoverOwner = "recolor";
      color.querySelector("svg")!.outerHTML = `<span class="color-dot" style="background:${one ?? "conic-gradient(#d9435a,#ee8427,#d9a514,#3b9a5e,#2e7bd6,#7b5bd5,#d9435a)"}"></span>`;
      bar.append(color);
    }
    const ink = ed.selectedInk();
    if (ink.length) {
      const dashed = ink.every((i) => i.dash);
      const dash = button("dashed", dashed ? "Dashed: tap for solid lines" : "Make the lines dashed", "kb:dashed", () => this.toggleDash(), "dash-btn");
      dash.setAttribute("aria-pressed", String(dashed));
      const op = Math.round((ink.every((i) => (i.opacity ?? 1) === (ink[0].opacity ?? 1)) ? (ink[0].opacity ?? 1) : 1) * 100);
      const opacity = button("opacity", `Opacity: ${op}%`, null, () => this.showOpacityMenu(opacity), "opacity-btn");
      opacity.dataset.popoverOwner = "opacity";
      opacity.dataset.badge = op < 100 ? String(op) : "";
      bar.append(dash, opacity);
    }
    bar.append(button("duplicate", "Duplicate", "kb:duplicate", () => ed.duplicateSelection()));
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
      p.classList.add("color-menu");
      p.append(this.paletteHeader(() => this.showTextColorMenu(anchor, current)));
      const row = document.createElement("div");
      row.className = "row";
      for (const c of colors.active.colors) {
        const b = swatch(c, () => {
          this.closePopover();
          this.restyleText("Text color", { color: c });
        }, "textColor");
        b.setAttribute("aria-label", `${describeColor(c)} text`);
        b.setAttribute("aria-pressed", String(c === current));
        row.append(b);
      }
      p.append(
        row,
        this.menuItem("eyedropper", "Pick a color from the board", "kb:eyedropper", () =>
          this.startEyedropper((hex) => this.restyleText("Text color", { color: hex }), "Tap a color on the board for the text"),
        ),
      );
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

  toast(msg: string, ms = 2600, action?: { label: string; run: () => void }): HTMLElement {
    const el = document.createElement("div");
    el.className = "toast-msg";
    el.textContent = msg;
    if (action) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "toast-action";
      b.textContent = action.label;
      b.addEventListener("click", () => {
        el.remove();
        action.run();
      });
      el.append(b);
    }
    this.toastBox.append(el);
    setTimeout(() => el.remove(), ms);
    while (this.toastBox.children.length > 3) this.toastBox.firstElementChild?.remove();
    return el;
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
