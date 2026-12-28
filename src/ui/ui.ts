import type { StudioMode } from "./panels";
import { rescueTaps } from "./lost-taps";
import { startsFormula } from "../model/formula";
import { isWriting, sameBrush, type StrokeBrush } from "../model/brushes";
import { brushName, buildBrushMenu, paintSample, tileBehind, type BrushTab } from "./brushes";
import { cleanOutline, editShapeLabel } from "./diagram";
import { dockPosition, selectionDock } from "./selection-dock";
import { canLabel } from "../model/shape-label";
import { openInsertStep } from "./insert-step";
import { photoSpace } from "../model/edge";
import type { AssetStore } from "../editor/assets";
import { EdgeNotes } from "./edge";
import { BoardTools } from "./board-tools";
import { isBoardFrame } from "../model/board-frames";
import { captureInPanel, isPanel } from "../model/masks";
import { isIdea } from "../model/mindmap";
import type { InkIndex } from "../editor/ink-index";
import { canRead } from "../model/ink-text";
import { reviewWriting } from "./ink-text";
import { HandSigns } from "./hand-signs";
import { PenCells } from "./pen-cells";
import { Equations } from "./equation";
import { PenSums } from "./pen-sums";
import "./pen.css";
import { filters, type LassoFilter } from "../model/pen-controls";
import { MapTools } from "./mindmap";
import { TableTools } from "./table";
import { SMUDGE_SIZES, ERASER_SIZES, HIGHLIGHTER_WIDTHS, OPACITY_STEPS, PEN_WIDTHS, type Editor, type Tool } from "../editor/editor";
import { MAX_COLORS, NOTE_PAPERS, addColor, colorAt, describeColor, noteTint, updatePalette, type Palette } from "../model/palettes";
import { colors } from "./colors";
import { PATTERNS, PAPER_COLORS } from "../model/document";
import type { PenPreset } from "../model/pens";
import { PAPER_NAMES, PATTERN_NAMES } from "../render/renderer";
import { buildSpotsMenu, type SpotsMenuHooks } from "./spots";
import { worldToScreen } from "../editor/camera";
import type { InputController } from "../editor/input";
import { openMakeRoom } from "./make-room";
import { openFrameOverview } from "./frame-overview";
import { newId } from "../model/ids";
import type { HistoryEntry } from "../model/history";
import { shiftItems } from "../model/shift";
import { combinable, type CombineHow } from "../model/combine";
import { canRound, roundOf } from "../model/outline-shape";
import { nextInPattern } from "../model/continue-pattern";
import { openRepeat } from "./repeat";
import { copyStyle, hasStyle, pasteStyle, type StyleClip } from "../model/style";
import { forgetUndo, TextEditor } from "./text-editor";
import { insertWords, sameMarks } from "../model/marks";
import { FONT_SIZES, nextAlign, nextFontSize, styleText, styleTextItem, textStyleOf, type TextStylePatch } from "../model/text";
import { DEFAULT_MESSY, MESSY_MAX, carryLook, newLook } from "../model/hand-look";
import { BUILTIN_FONTS, CLASSIC, isFontFile, type FontEntry } from "../model/fonts";
import type { FontStore } from "../editor/fonts";
import { connectorMenu } from "./connector";
import { buildMainMenu, showMenuUpdate } from "./mainMenu";
import { sideTabsWidth } from "./tabs";
import { detachLine, isConnector, isLine, pinned } from "../model/connectors";
import { PAPER_VALUES, inkFor, inkPoint, isDark, isLost, under } from "../model/night";
import type { PaperColor, PoseItem, ImageItem, Item, LinkItem, NoteItem, ShapeItem, ShapeKind, TextAlign, TextItem, Vec, View } from "../model/types";
import { canFlip } from "../model/geometry";
import { typedUrl } from "../model/links";
import { theme } from "./theme";
import type { Renderer } from "../render/renderer";
import { lineHandles, NOTE_FONT, notePadding, rotateHandle, TEXT_LINE, textFont } from "../render/renderer";
import { ICONS, LOGO, type IconName } from "./icons";
import { actionForCombo, comboFromEvent, isFunctionKey } from "../model/keybinds";
import { keymap } from "./keymap";
import { shortcutRows } from "./shortcuts-list";
import { STEADY_HINT, steadySlider } from "./steady";
import {
  TOOLBAR_POSITIONS,
  defaultToolbar,
  itemInfo,
  moreTools,
  moveItem,
  nudgeItem,
  sectionOf,
  setHidden,
  toolbarRun,
  type ToolbarLayout,
} from "../model/toolbar";

export interface AppActions {
  readonly connected: import("./connected").Connected;
  readonly quick: import("./quick-menu").QuickMenu;
  readonly ink: InkIndex;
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
  insertPdf(): void;
  insertPicture(): void;
  ideas(): void;
  brainDump(): void;
  /** She finished typing in this note or text box, which said `before`. */
  wrote(id: string, before: string): void;
  presentFrames(id: string): void;
  focusFrame(id: string): void;
  practiceCopy(): void;
  /** A link card for this address, in the middle of the screen (or at `at`). */
  addLinkCard(url: string, at?: Vec | null): void;
  /** Open a web link in her browser. */
  openLink(url: string): void;
  /** Get a link card's title and picture again. */
  refreshLink(id: string): void;
  startTour(): void;
  /** Close the tour or the help guide if one is open. Returns true if it did. */
  dismissOverlays(): boolean;
  closeLayers(): boolean;
  stopPresenting(): boolean;
  /** The Android app: no pin, no keyboard shortcuts list; updates go through Android's installer. */
  isMobile(): boolean;
  /** Whether "Check for updates" works here (always offered on the desktop, where it explains itself). */
  canCheckForUpdates(): boolean;
  showReleaseNotes(): void;
  fingerDraws(): boolean;
  /** Find words in notes, text boxes and handwriting (Ctrl+F). */
  openFind(): void;
  /** F3 / Shift+F3: next or previous match. */
  findStep(dir: 1 | -1): void;
  /** Board files opened or saved recently, newest first. */
  recentFiles(): readonly { name: string }[];
  showRecent(): void;
  /** PNG, JPG, SVG or PDF of the board or the selection. */
  deviceHandoff(): void;
  /** One file with every board, and putting such a file back. */
  backupAll(): void;
  restoreAll(): void;
  copySection(): void;
  toggleBoards(): void;
  /** The Boards panel on wide screens. */
  boardsOpen(): boolean;
  backlinks(): void;
  reviewPages(): void;
  exportBoard(asImage?: boolean): void;
  /** Hide everything but the board (and step through Spots, if there are any). */
  toggleMiniMap(): void;
  openReplay(): void;
  poses(id?:string):void;
  academy(): void;
  guides(): void;
  comics(page:"panels"|"draw"|"script"|"library"|"edit",id?:string):void;
  studio(mode: StudioMode): void;
  togglePresent(): void;
  isPresenting(): boolean;
  /** Menu > Workspace > Preferences (Ctrl+,), optionally at one section. */
  openPreferences(section?: string): void;
  /** Change her palettes or the one in use (kept in settings). */
  setPalettes(list: Palette[], active: string): void;
  /** Keep her toolbar layout (settings.toolbar). */
  setToolbar(t: ToolbarLayout): void;
  /** Menu > New: the template picker; the board opens in a new tab. */
  newBoard(): void;
  /** Ctrl+N: a blank board in a new tab. */
  newBlankBoard(): void;
  /** Close the tab on screen (Ctrl+W). */
  closeTab(): void;
  /** The next or previous tab (Ctrl+Tab, Ctrl+Shift+Tab). */
  stepTab(step: 1 | -1): void;
  /** Open the last closed tab again (Ctrl+Shift+T). */
  reopenTab(): void;
  recentlyClosedCount(): number;
  showRecentlyClosed(): void;
  /** Whitey's fonts and hers (src/editor/fonts.ts). */
  readonly fonts: FontStore;
  /** Choose font files and add them to her fonts; resolves with the fonts picked. */
  addFonts(): Promise<FontEntry[]>;
  /** Write a new handwriting font, or change the one in `file`. Null when it was closed without one. */
  makeHandwriting(file?: string): Promise<FontEntry | null>;
}

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

/** Same as the phone layouts in styles.css: phones upright, and phones (or tiny windows) on their side. */
const PHONE_QUERY = "(max-width: 600px), (min-width: 601px) and (max-height: 500px)";
const SECTION_CLASS = { board: "board-group", tools: "tools-group", colors: "colors-group", history: "hist-group", app: "win-group" } as const;

type DrawingTool = ShapeKind | "connector" | "boardFrame";
const SHAPE_LABEL: Record<DrawingTool, string> = { boardFrame: "Board frame", connector: "Connector", rect: "Rectangle", ellipse: "Ellipse", diamond:"Diamond", triangle:"Triangle", line: "Line", arrow: "Arrow" };
/** A new text box starts at this on-screen size, like pasted text. */
const NEW_TEXT_PX = 24;
/** The Boards panel and the gap beside it (boards-panel.css). */
const BOARDS_PANEL_W = 280;
const ALIGN_ICON: Record<TextAlign, IconName> = { left: "alignLeft", center: "alignCenter", right: "alignRight" };
const ALIGN_WORD: Record<TextAlign, string> = { left: "left", center: "centered", right: "right" };
const SHAPE_KEY: Record<DrawingTool, string> = { boardFrame: "", connector: "kb:connector", rect: "kb:rect", ellipse: "kb:ellipse", diamond:"", triangle:"", line: "kb:line", arrow: "kb:arrow" };
const SIZE_NAMES = ["Fine", "Medium", "Bold"];

/** "Ink, fine" / "Honey highlighter, medium" / "Light blue, bold, dashed, 50%": a saved pen in words. */
export function presetName(p: PenPreset, brush = p.brush ? brushName(p.brush).toLowerCase() : ""): string {
  const color = describeColor(p.color);
  const size = SIZE_NAMES[p.widthIndex]?.toLowerCase() ?? "medium";
  if (p.tool === "highlighter") return `${color} highlighter, ${size}`;
  return [color, brush, size, p.dash ? "dashed" : "", p.opacity !== undefined && p.opacity < 1 ? `${Math.round(p.opacity * 100)}%` : ""].filter(Boolean).join(", ");
}

/** A short sample line in a saved pen's color, size, dashes and opacity. */
function presetSample(p: PenPreset): string {
  const back = tileBehind(p.color);
  const w = p.tool === "highlighter" ? [7, 10, 13][p.widthIndex] : [1.6, 2.8, 4.6][p.widthIndex];
  const op = p.tool === "highlighter" ? (theme.dark ? 0.75 : 0.45) : (p.opacity ?? 1);
  const dash = p.tool === "pen" && p.dash ? ` stroke-dasharray="${w * 2 + 2} ${w * 2 + 3}"` : "";
  return `<svg class="pen-sample" viewBox="0 0 44 20" width="44" height="20" aria-hidden="true"${back ? ` style="background:${back};border-radius:6px"` : ""}><path d="M4 13c6-7 10-7 14-3s9 5 13 0 7-5 9-3" fill="none" stroke="${p.color}" stroke-opacity="${op}" stroke-width="${w}" stroke-linecap="round"${dash}/></svg>`;
}

/** A round color button (the toolbar's colors and the color menus). */
const FAINT = "hard to see on Night";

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

function button(icon: IconName, tip: string, key: string | null, onClick: ((event: MouseEvent) => void) | null, extraClass = ""): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `btn ${extraClass}`.trim();
  b.innerHTML = ICONS[icon];
  b.dataset.tip = tip;
  setKey(b, key);
  b.setAttribute("aria-label", tip);
  if (onClick) b.addEventListener("click", onClick);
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

/** The words typed into a text box. Handwriting keeps its look for the words that stay. */
const rewrite = (t: TextItem, typed: TextItem): TextItem => ({ ...typed, ...(t.hand ? { hand: carryLook(t.hand, t.text, typed.text) } : {}) });
const sameLook = (a: TextItem, b: TextItem) => a.color === b.color && !!a.bold === !!b.bold && !!a.italic === !!b.italic && sameMarks(a.marks, b.marks);
const MANY_COLORS = "linear-gradient(90deg,#d9435a,#ee8427,#3b9a5e,#2e7bd6,#7b5bd5)";
/** Behind words: light enough to read dark ink on. */
const TEXT_HIGHLIGHTS = ["#ffe45c", "#ffcf8a", "#ffb8d9", "#d9c2ff", "#aee0ff", "#b8f0a0"];

export class WhiteyUI {
  private readonly boardTools: BoardTools;

  visitFrame(id: string) { this.boardTools.go({kind:"frame",id}); }
  frameOverview() { openFrameOverview(this, this.editor, this.renderer, id => this.visitFrame(id)); }
  makeRoom() {
    this.closePopover();
    this.commitNoteEdit();
    openMakeRoom(this, this.editor, this.renderer);
  }
  followBoardLink(id: string) { this.boardTools.follow(id); }

  readonly edges: EdgeNotes;
  readonly maps: MapTools;
  readonly tables: TableTools;
  readonly penCells: PenCells;
  readonly penSums: PenSums;
  readonly equations: Equations;
  private toolbar = $("#toolbar");
  private contextbar = $("#contextbar");
  private statusbar = $("#statusbar");
  private stage = $("#stage");
  private noteEditor = $<HTMLTextAreaElement>("#note-editor");
  private readonly textEditor = new TextEditor($("#text-editor"));
  /** What she types in: text boxes have an editor of their own, so parts can be styled. */
  private field: HTMLElement = this.noteEditor;
  private tooltip = $("#tooltip");
  private toastBox = $("#toast");
  private popLayer = $("#popover-layer");
  readonly dialog = $<HTMLDialogElement>("#dialog");
  private banner = $("#banner");

  private toolButtons = new Map<Tool, HTMLButtonElement>();
  /** Every toolbar button (and the colors block) by its id in src/model/toolbar.ts. */
  private tbItems = new Map<string, HTMLElement>();
  private layout: ToolbarLayout = defaultToolbar();
  private customizing = false;
  private customizePanel: HTMLElement | null = null;
  private addBtn!: HTMLButtonElement;
  private moreBtn!: HTMLButtonElement;
  private focusExit!: HTMLButtonElement;
  private focusToast: HTMLElement | null = null;
  private phoneQuery = matchMedia(PHONE_QUERY);
  private shapeBtn!: HTMLButtonElement;
  private eraserBtn!: HTMLButtonElement;
  private lassoBtn!: HTMLButtonElement;
  private bgBtn!: HTMLButtonElement;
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
  /** A phone sheet is open and added a step to the WebView's history (Android's back button closes it). */
  private sheetBack = false;
  /** The phone's Boards button (the board's name), put in the bar at the top by the app. */
  boardsBtn: HTMLElement | null = null;
  private tipTimer: ReturnType<typeof setTimeout> | null = null;
  private editingId: string | null = null;
  input!: InputController;

  constructor(
    private readonly editor: Editor,
    private readonly renderer: Renderer,
    private readonly actions: AppActions,
    readonly assets: AssetStore,
  ) {
    // Crop, replay and page export keep original bitmaps while their dialog is open.
    assets.originalsInUse = () => this.dialog.open;
    this.edges = new EdgeNotes(this,editor,renderer,assets);
    this.boardTools = new BoardTools(this, editor, renderer, actions);
    this.maps = new MapTools(editor, this);
    this.tables = new TableTools(editor, this, renderer, this.noteEditor);
    const hand = new HandSigns(() => actions.fonts);
    this.penCells = new PenCells(this, editor, () => actions.ink, hand, renderer);
    this.equations = new Equations(this, editor, renderer);
    this.penSums = new PenSums(this, editor, () => actions.fonts, hand, renderer);
    this.buildToolbar();
    // Panels already leave room for one 54px row. Reserve any additional rows.
    new ResizeObserver(() => {
      document.documentElement.style.setProperty("--toolbar-extra", Math.max(0, this.toolbar.offsetHeight - 54) + "px");
    }).observe(this.toolbar);
    this.buildFocusExit();
    this.setupFade();
    rescueTaps(this.stage);
    this.buildStatusbar();
    this.setupTooltips();
    this.setupNoteEditor();
    // Tapping the text bar or one of its menus keeps the text she is typing open.
    for (const el of [this.contextbar, this.popLayer]) {
      el.addEventListener("mousedown", (e) => {
        if (this.editingId && (e.target as HTMLElement).closest("button")) e.preventDefault();
      });
    }
    // Tapping another cell of a table keeps the text box, now over that cell.
    this.stage.addEventListener("mousedown", (e) => {
      if (this.editingId && !this.field.contains(e.target as Node)) e.preventDefault();
    });
    editor.onChange((kinds) => {
      if (kinds.has("board")) this.followPaper();
      if (kinds.has("history") && !kinds.has("load")) this.offerLight();
      const controls = kinds.has("selection") || kinds.has("access");
      if (controls || kinds.has("tool") || kinds.has("history")) this.refreshToolbar();
      if (kinds.has("view")) this.refreshZoom();
      if (controls || kinds.has("view") || kinds.has("items")) this.refreshContextbar();
      if (kinds.has("view") || kinds.has("items")) this.positionNoteEditor();
    });
    document.addEventListener("pointerdown", (e) => {
      if (this.openPopover && !this.openPopover.contains(e.target as Node) && !(e.target as HTMLElement).closest?.("[data-popover-owner]"))
        this.closePopover();
    });
    // Android's back button steps back in the WebView's history: that closes an open sheet.
    window.addEventListener("popstate", () => {
      if (!this.sheetBack) return;
      this.sheetBack = false;
      this.closePopover();
    });
    colors.onChange(() => {
      this.paintSwatches();
      this.refreshToolbar();
      if (!this.contextbar.hidden) this.refreshContextbar();
    });
    this.followPaper();
    this.refreshToolbar();
    this.refreshZoom();
  }

  // ---------------------------------------------------------------- toolbar

  private buildToolbar(): void {
    const ed = this.editor;
    const put = <T extends HTMLElement>(id: string, el: T): T => {
      el.dataset.tbItem = id;
      this.tbItems.set(id, el);
      return el;
    };

    const toolBtn = (tool: Tool, icon: IconName, tip: string, key: string, keyExtra?: string) => {
      const b = button(icon, tip, key, () => this.pickTool(tool));
      if (keyExtra) b.dataset.kbExtra = keyExtra;
      b.dataset.tour = tool;
      this.toolButtons.set(tool, b);
      return put(tool, b);
    };
    // Board background: the paper and its pattern, right where she can reach it.
    this.bgBtn = put("background", button("background", "Board background: paper and pattern", null, () => this.showBackgroundMenu(this.bgBtn)));
    this.bgBtn.dataset.popoverOwner = "background";
    this.bgBtn.dataset.tour = "background";

    // Pen and highlighter: a second tap opens "My pens" (favorites and Hold to straighten);
    // on a phone, the colors and sizes strip with My pens in it.
    for (const [tool, tip, key] of [
      ["pen", "Pen (tap again for My pens)", "kb:pen"],
      ["highlighter", "Highlighter (tap again for My pens)", "kb:highlighter"],
    ] as const) {
      const b = button(tool, tip, key, () => {
        if (ed.tool !== tool) this.pickTool(tool);
        else if (this.isPhone()) this.showPaletteMenu(b);
        else this.showPenMenu(b);
      });
      b.dataset.tour = tool;
      b.dataset.popoverOwner = "pens";
      b.insertAdjacentHTML("beforeend", `<span class="caret">${ICONS.chevron}</span>`);
      b.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        this.showPenMenu(b);
      });
      this.toolButtons.set(tool, b);
      put(tool, b);
    }

    this.eraserBtn = button("eraser", "Eraser", "kb:eraser", () => {
      if (ed.tool === "eraser") this.showEraserMenu();
      else this.pickTool("eraser");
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
    put("eraser", this.eraserBtn);
    toolBtn("fill", "bucket", "Fill bucket: tap inside a drawing to color it, or draw around it to fill every part", "kb:fill");
    toolBtn("smudge", "smudge", "Smudge: drag over lines and color to blend them", "kb:smudge");
    // Select: a freeform lasso or a rectangle; a second tap offers the other one.
    this.lassoBtn = button("lasso", "Lasso select", "kb:lasso", () => {
      if (ed.tool === "lasso") this.showSelectMenu();
      else this.pickTool("lasso");
    });
    this.lassoBtn.dataset.popoverOwner = "select";
    this.lassoBtn.dataset.tour = "lasso";
    this.lassoBtn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.showSelectMenu();
    });
    this.toolButtons.set("lasso", this.lassoBtn);
    put("lasso", this.lassoBtn);
    toolBtn("hand", "hand", "Hand: drag to move around", "kb:hand", " / Space");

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
    put("shape", this.shapeBtn);
    toolBtn("note", "note", "Sticky note: click to place", "kb:note");
    toolBtn("text", "text", "Text: tap where you want to type", "kb:text");
    toolBtn("picture", "picture", "Picture: tap where it goes, then pick a file (Ctrl+V pastes one too)", "kb:picture");

    // Colors: inline on wide windows, behind one button on narrow ones and touch screens.
    const colorsItem = put("colors", document.createElement("div"));
    colorsItem.className = "colors-item";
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
    colorsItem.append(inline, compact);

    this.undoBtn = put("undo", button("undo", "Undo", "kb:undo", () => ed.undo()));
    this.redoBtn = put("redo", button("redo", "Redo", "kb:redo", () => ed.redo()));
    this.undoBtn.dataset.tour = "undo";
    put("fit", button("fit", "Fit everything in view", "kb:fit", () => ed.fitToContent(), "tb-fit"));

    this.pinBtn = put("pin", button("pinOff", "Keep Whitey on top of other windows", "kb:pin", () => this.actions.togglePin(), "pin-btn"));
    put("find", button("search", "Find words on the board", "kb:find", () => this.actions.openFind(), "find-btn"));
    put("minimap", button("minimap", "Mini-map", "kb:minimap", () => this.actions.toggleMiniMap()));
    this.spotsBtn = put("spots", button("spot", "Spots: save places on the board and fly back to them", null, () => this.showSpotsMenu()));
    this.spotsBtn.dataset.popoverOwner = "spots";
    this.spotsBtn.dataset.tour = "spots";
    this.layersBtn = put("layers", button("layers", "Layers: see everything as a list", null, () => this.actions.toggleLayers()));
    this.layersBtn.dataset.tour = "layers";
    this.layersBtn.setAttribute("aria-pressed", "false");
    put("help", button("help", "Help: how to use Whitey", "kb:help", () => this.actions.openManual())).dataset.tour = "help";
    this.menuBtn = put("menu", button("menu", "Menu", null, (event) => this.showMainMenu(event.detail === 0)));
    this.menuBtn.setAttribute("aria-haspopup", "dialog");
    this.menuBtn.setAttribute("aria-expanded", "false");
    window.addEventListener("resize", () => {
      const pop = this.openPopover;
      if (pop?.classList.contains("main-menu")) this.positionPopover(this.menuBtn, pop);
      // Rotation and the on-screen keyboard resize the WebView without changing the board.
      if (!this.contextbar.hidden) this.refreshContextbar();
      if (this.editingId) this.positionNoteEditor();
      this.showFormulaTable();
    });
    this.menuBtn.dataset.popoverOwner = "menu";
    this.menuBtn.dataset.tour = "menu";

    // Phones: "+ Add" (notes, text, shapes, pictures as big tiles) and More (the other tools).
    this.addBtn = button("add", "Add a note, text, a shape or a picture", null, () => this.showAddSheet(), "add-btn");
    this.addBtn.dataset.popoverOwner = "add";
    this.addBtn.dataset.tour = "add";
    this.moreBtn = button("more", "More tools", null, () => this.showMoreSheet(), "more-btn");
    this.moreBtn.dataset.popoverOwner = "more";
    this.moreBtn.dataset.tour = "more";

    if (this.actions.isMobile()) document.documentElement.dataset.platform = "android";
    this.phoneQuery.addEventListener("change", () => {
      if (this.customizing && this.isPhone()) this.endCustomize();
      this.renderToolbar();
    });
    this.setupCustomize();
    this.renderToolbar();
  }

  /** Choose a tool from the toolbar, the dock or More. */
  private pickTool(tool: Tool): void {
    this.editor.setTool(tool);
    this.actions.onToolPrefsChanged();
  }

  /** Phones (and very small windows): the slim dock along the bottom, or a rail on the left when held sideways. */
  isPhone(): boolean {
    return this.phoneQuery.matches;
  }

  /** Her toolbar layout (from settings), then lay the buttons out again. */
  setToolbarLayout(t: ToolbarLayout): void {
    this.layout = t;
    this.renderToolbar();
  }

  get toolbarLayout(): ToolbarLayout {
    return this.layout;
  }

  /** Change the layout and keep it (settings.toolbar). */
  private changeToolbar(t: ToolbarLayout): void {
    this.layout = t;
    this.actions.setToolbar(t);
    this.renderToolbar();
  }

  /**
   * Put the buttons where she wants them. Wide screens get one toolbar along the
   * top, bottom, left or right with her order, hidden buttons left out and a
   * divider wherever the kind of button changes. Phones get the dock (her tools,
   * colors, More) and the small bars at the top (undo… and find… menu).
   */
  renderToolbar(): void {
    const t = this.layout;
    const root = document.documentElement;
    const phone = this.isPhone();
    root.dataset.toolbarPos = phone ? "phone" : t.pos;
    root.dataset.fade = String(t.fade);
    const skip = this.actions.isMobile() ? ["pin"] : [];
    if (phone) skip.push("minimap");
    const group = (section: string) => {
      const g = document.createElement("div");
      g.className = `group ${SECTION_CLASS[section as keyof typeof SECTION_CLASS] ?? ""}`.trim();
      return g;
    };
    for (const el of this.tbItems.values()) el.classList.remove("is-hidden");
    if (phone) {
      const dock = document.createElement("div");
      dock.className = "dock";
      for (const id of t.dock) dock.append(id === "add" ? this.addBtn : this.tbItems.get(id)!);
      dock.append(this.tbItems.get("colors")!, this.moreBtn);
      const appbar = document.createElement("div");
      appbar.className = "appbar";
      const left = group("history");
      const right = group("app");
      for (const id of t.order) {
        if (t.hidden.includes(id) || skip.includes(id)) continue;
        const s = sectionOf(id);
        if (s === "history") left.append(this.tbItems.get(id)!);
        else if (s === "app") right.append(this.tbItems.get(id)!);
      }
      appbar.append(left);
      if (this.boardsBtn) appbar.append(this.boardsBtn);
      appbar.append(right);
      this.toolbar.replaceChildren(dock, appbar);
    } else {
      const out: HTMLElement[] = [];
      let g: HTMLElement | null = null;
      for (const id of toolbarRun(t, { customizing: this.customizing, skip })) {
        if (id === "sep") {
          out.push(sep());
          g = null;
          continue;
        }
        if (!g) out.push((g = group(sectionOf(id)!)));
        const el = this.tbItems.get(id)!;
        el.classList.toggle("is-hidden", t.hidden.includes(id));
        g.append(el);
      }
      this.toolbar.replaceChildren(...out);
    }
    this.refreshToolbar();
  }

  // ------------------------------------------------------- customize toolbar

  /**
   * Menu > Workspace > Customize toolbar: the buttons wiggle; drag one to move it, tap one to
   * hide or show it, and pick where the toolbar sits. Phones change their dock in
   * Preferences > Toolbar instead.
   */
  startCustomize(): void {
    if (this.isPhone()) {
      this.actions.openPreferences("toolbar");
      return;
    }
    this.closePopover();
    if (this.customizing) return;
    this.setFocusMode(false);
    this.customizing = true;
    this.toolbar.classList.add("customizing");
    document.documentElement.dataset.customizing = "true";
    this.renderToolbar();
    this.showCustomizePanel();
  }

  endCustomize(): void {
    if (!this.customizing) return;
    this.customizing = false;
    this.toolbar.classList.remove("customizing");
    delete document.documentElement.dataset.customizing;
    this.customizePanel?.remove();
    this.customizePanel = null;
    this.renderToolbar();
  }

  get isCustomizing(): boolean {
    return this.customizing;
  }

  private showCustomizePanel(): void {
    this.customizePanel?.remove();
    const p = document.createElement("div");
    p.id = "tb-customize";
    p.setAttribute("role", "dialog");
    p.setAttribute("aria-label", "Customize your toolbar");
    const h = document.createElement("h3");
    h.innerHTML = `${ICONS.toolbar}<span>Customize your toolbar</span>`;
    const tip = document.createElement("p");
    tip.textContent = "Drag a button to move it. Tap a button to hide it, or tap a faded one to bring it back.";
    const where = document.createElement("div");
    where.className = "tbc-where";
    where.innerHTML = `<span class="tbc-label">Where it sits</span>`;
    const seg = document.createElement("div");
    seg.className = "pref-seg";
    seg.setAttribute("role", "radiogroup");
    seg.setAttribute("aria-label", "Where the toolbar sits");
    for (const pos of TOOLBAR_POSITIONS) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = pos.label;
      b.dataset.pos = pos.id;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(this.layout.pos === pos.id));
      b.addEventListener("click", () => {
        this.changeToolbar({ ...this.layout, pos: pos.id });
        for (const o of seg.querySelectorAll("button")) o.setAttribute("aria-checked", String(o === b));
      });
      seg.append(b);
    }
    where.append(seg);
    const foot = document.createElement("div");
    foot.className = "tbc-foot";
    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "pref-ghost";
    reset.dataset.tbc = "reset";
    reset.innerHTML = `${ICONS.reset}<span>Reset toolbar</span>`;
    reset.addEventListener("click", () => {
      const d = defaultToolbar();
      this.changeToolbar({ ...this.layout, pos: d.pos, order: d.order, hidden: d.hidden });
      for (const o of seg.querySelectorAll("button")) o.setAttribute("aria-checked", String((o as HTMLElement).dataset.pos === "top"));
      this.toast("The toolbar is back the way Whitey came", 1800);
    });
    const done = document.createElement("button");
    done.type = "button";
    done.className = "pref-primary";
    done.dataset.tbc = "done";
    done.innerHTML = `${ICONS.check}<span>Done</span>`;
    done.addEventListener("click", () => this.endCustomize());
    foot.append(reset, done);
    p.append(h, tip, where, foot);
    document.body.append(p);
    this.customizePanel = p;
  }

  /** While customizing, taps hide or show a button, and drags move it. Arrow keys move the focused one. */
  private setupCustomize(): void {
    const tb = this.toolbar;
    let drag: { id: string; el: HTMLElement; x: number; y: number; moving: boolean } | null = null;
    let swallowClick = false;
    const itemOf = (t: EventTarget | null) => (t as HTMLElement | null)?.closest?.<HTMLElement>("[data-tb-item]") ?? null;

    tb.addEventListener(
      "click",
      (e) => {
        if (!this.customizing) return;
        e.preventDefault();
        e.stopPropagation();
        const item = itemOf(e.target);
        if (!item || swallowClick) return;
        const id = item.dataset.tbItem!;
        if (!itemInfo(id)?.hideable) {
          this.toast("The Menu always stays. Find Preferences under Workspace.", 2200);
          return;
        }
        const hide = !this.layout.hidden.includes(id);
        this.changeToolbar(setHidden(this.layout, id, hide));
        item.focus({ preventScroll: true });
      },
      true,
    );
    tb.addEventListener(
      "contextmenu",
      (e) => {
        if (!this.customizing) return;
        e.preventDefault();
        e.stopPropagation();
      },
      true,
    );
    tb.addEventListener(
      "pointerdown",
      (e) => {
        if (!this.customizing || e.button !== 0) return;
        const el = itemOf(e.target);
        if (!el) return;
        drag = { id: el.dataset.tbItem!, el, x: e.clientX, y: e.clientY, moving: false };
      },
      true,
    );
    window.addEventListener("pointermove", (e) => {
      if (!drag) return;
      if (!drag.moving) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
        drag.moving = true;
        drag.el.classList.add("dragging");
        this.hideTip();
      }
      this.dragTo(drag.id, drag.el, e.clientX, e.clientY);
    });
    const end = () => {
      if (!drag) return;
      if (drag.moving) {
        drag.el.classList.remove("dragging");
        this.actions.setToolbar(this.layout);
        swallowClick = true;
        setTimeout(() => (swallowClick = false), 0);
      }
      drag = null;
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    tb.addEventListener("keydown", (e) => {
      if (!this.customizing) return;
      const item = itemOf(e.target);
      if (!item) return;
      const back = e.key === "ArrowLeft" || e.key === "ArrowUp";
      const fwd = e.key === "ArrowRight" || e.key === "ArrowDown";
      if (!back && !fwd) return;
      e.preventDefault();
      e.stopPropagation();
      this.changeToolbar({ ...this.layout, order: nudgeItem(this.layout.order, item.dataset.tbItem!, back ? -1 : 1) });
      item.focus({ preventScroll: true });
    });
  }

  /** Live reorder while dragging: the button jumps to the slot nearest the pointer. */
  private dragTo(id: string, el: HTMLElement, x: number, y: number): void {
    const vertical = this.layout.pos === "left" || this.layout.pos === "right";
    let best: { id: string; r: DOMRect; d: number } | null = null;
    for (const other of this.toolbar.querySelectorAll<HTMLElement>("[data-tb-item]")) {
      if (other === el) continue;
      const r = other.getBoundingClientRect();
      if (!r.width) continue;
      const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
      if (!best || d < best.d) best = { id: other.dataset.tbItem!, r, d };
    }
    if (!best) return;
    const after = vertical ? y > best.r.top + best.r.height / 2 : x > best.r.left + best.r.width / 2;
    const rest = this.layout.order.filter((o) => o !== id);
    const order = moveItem(this.layout.order, id, rest.indexOf(best.id) + (after ? 1 : 0));
    if (order.join() === this.layout.order.join()) return;
    this.layout = { ...this.layout, order };
    this.renderToolbar();
  }

  // ------------------------------------------------------------ phone sheets

  /** A sheet that slides up from the bottom (phones): a title and big labeled tiles. Tapping its button again closes it. */
  sheet(owner: string, title: string, build: (p: HTMLElement) => void): void {
    if (this.openPopover?.dataset.sheet === owner) {
      this.closePopover();
      return;
    }
    // Keep the history step when one sheet replaces another.
    if (this.openPopover?.classList.contains("main-menu")) this.menuBtn.setAttribute("aria-expanded", "false");
    this.openPopover?.remove();
    this.openPopover = null;
    if (!this.isPhone()) this.releaseBack();
    const p = document.createElement("div");
    p.className = "popover sheet";
    p.dataset.sheet = owner;
    p.setAttribute("role", "dialog");
    p.setAttribute("aria-label", title);
    const h = document.createElement("div");
    h.className = "sheet-title";
    h.textContent = title;
    p.append(h);
    build(p);
    // Just above the dock (or beside the rail of a phone on its side), so the dock stays in reach.
    const dock = this.toolbar.querySelector<HTMLElement>(".dock")?.getBoundingClientRect();
    if (dock && dock.width > dock.height) p.style.bottom = `${Math.max(8, window.innerHeight - dock.top + 8)}px`;
    else if (dock) p.style.left = `${dock.right + 8}px`;
    this.popLayer.append(p);
    this.openPopover = p;
    this.hideTip();
    if (this.isPhone() && !this.sheetBack) {
      history.pushState({ whiteySheet: true }, "");
      this.sheetBack = true;
    }
  }

  private tile(icon: IconName, label: string, run: () => void, pressed?: boolean): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sheet-tile";
    b.innerHTML = `${ICONS[icon]}<span></span>`;
    b.querySelector("span")!.textContent = label;
    if (pressed !== undefined) b.setAttribute("aria-pressed", String(pressed));
    b.addEventListener("click", () => {
      this.closePopover();
      run();
    });
    return b;
  }

  private tiles(...items: HTMLElement[]): HTMLElement {
    const g = document.createElement("div");
    g.className = "sheet-tiles";
    g.append(...items);
    return g;
  }

  /** The middle of the screen on the board. */
  screenCenter(): Vec {
    const v = this.editor.view;
    return { x: v.x + window.innerWidth / 2 / v.zoom, y: v.y + window.innerHeight / 2 / v.zoom };
  }

  /** "+ Add", like Canva's: a sticky note or text in the middle of the screen, a shape to draw, or a picture. */
  showAddSheet(): void {
    const ed = this.editor;
    this.sheet("add", "Add to your board", (p) => {
      const shape = (k: DrawingTool) =>
        this.tile(k, SHAPE_LABEL[k], () => {
          ed.shapeKind = k;
          ed.setTool("shape");
          ed.emit("tool");
          if (k === "connector") this.toast("Drag from one item to another. Filled dots stay attached.", 2600).classList.add("connector-hint");
          else this.toast(`Drag on the board to draw ${k === "ellipse" || k === "arrow" ? "an" : "a"} ${SHAPE_LABEL[k].toLowerCase()}`, 2200);
        });
      p.append(
        this.tiles(
          this.tile("note", "Sticky note", () => this.addNoteAt(this.screenCenter())),
          this.tile("text", "Text", () => this.addText(this.screenCenter())),
          this.tile("picture", "Picture", () => this.actions.insertPicture()),
          ...(ed.focusFrameId ? [] : [this.tile("pdf", "PDF pages", () => this.actions.insertPdf())]),
          this.tile("link", "Link", () => void this.askForLink()),
          this.tile("table", "Table", () => this.tables.add(this.screenCenter())),
          this.tile("equation", "Equation", () => this.equations.add(this.screenCenter())),
          shape("rect"),
          shape("ellipse"),
          shape("line"),
          shape("arrow"),
          shape("connector"),
          ...(ed.focusFrameId ? [] : [shape("boardFrame")]),
          shape("diamond"),
          shape("triangle"),
          this.tile("handDrawn", ed.sketchy ? "Hand-drawn: on" : "Hand-drawn: off", () => this.toggleSketchy()),
          ...(ed.focusFrameId ? [] : [this.tile("tidy", "Make Room", () => this.makeRoom())]),
          this.tile("inkText", "Ideas to sticky notes", () => this.actions.ideas()),
          this.tile("brainDump", "Brain dump", () => this.actions.brainDump()),
          this.tile("mindMap", "Mind map", () => this.maps.start(this.screenCenter())),
        ),
      );
    });
  }

  /** A new sticky note centered on a board point, ready to type in. */
  addNoteAt(at: Vec): void {
    const ed = this.editor;
    if (ed.readOnly) return;
    const w = 220 / ed.view.zoom;
    const h = 160 / ed.view.zoom;
    const note: NoteItem = { id: newId("n"), type: "note", x: at.x - w / 2, y: at.y - h / 2, w, h, text: "", color: ed.noteColor, fontSize: 20 / ed.view.zoom };
    ed.commit([...ed.items, captureInPanel(ed.interactionItems, note, at)], "Add note");
    this.editNote(note.id);
  }

  /** More (phones): the tools that aren't in the dock, plus hiding the tools and changing the dock. */
  showMoreSheet(): void {
    const ed = this.editor;
    this.sheet("more", "More tools", (p) => {
      const icon = (id: string): IconName => (id === "shape" ? ed.shapeKind : id === "fill" ? "bucket" : (id as IconName));
      const tools = moreTools(this.layout).map((id) =>
        id === "background"
          ? this.tile("background", itemInfo(id)!.label, () => {
              this.closePopover();
              this.showBackgroundMenu();
            })
          : this.tile(icon(id), itemInfo(id)!.label, () => this.pickTool(id as Tool), ed.tool === id),
      );
      if (tools.length) p.append(this.tiles(...tools));
      const row = document.createElement("div");
      row.className = "sheet-actions";
      const hide = labeledButton("focus", "Hide the toolbar", null, () => {
        this.closePopover();
        this.setFocusMode(true);
      });
      hide.dataset.sheetAction = "focus";
      const change = labeledButton("toolbar", "Change the dock", null, () => {
        this.closePopover();
        this.actions.openPreferences("toolbar");
      });
      change.dataset.sheetAction = "dock";
      row.append(hide, change);
      p.append(row);
    });
  }

  // -------------------------------------------------------------- focus mode

  /** Hide the tools for a clear board; a small button in the corner (or her key) brings them back. */
  setFocusMode(on: boolean): void {
    const root = document.documentElement;
    if (on === (root.dataset.focus === "true")) return;
    if (on) {
      this.closePopover();
      this.endCustomize();
      root.dataset.focus = "true";
      const key = keymap.label("focus");
      this.focusToast = this.toast(`Tools hidden. Tap the button in the corner${key ? ` or press ${key}` : ""} to bring them back`, 2600);
    } else {
      delete root.dataset.focus;
      this.focusToast?.remove();
      this.focusToast = null;
    }
    this.focusExit.hidden = !on;
  }

  toggleFocusMode(): void {
    this.setFocusMode(document.documentElement.dataset.focus !== "true");
  }

  get focusMode(): boolean {
    return document.documentElement.dataset.focus === "true";
  }

  private buildFocusExit(): void {
    const b = button("focus", "Show the toolbar", "kb:focus", () => this.setFocusMode(false), "focus-exit");
    b.id = "focus-exit";
    b.hidden = true;
    document.body.append(b);
    this.focusExit = b;
  }

  /** Phones: the dock and the top bars fade while she draws, so the whole screen is hers. */
  private setupFade(): void {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const root = document.documentElement;
    this.stage.addEventListener("pointerdown", (e) => {
      // Clear the drawing hint before it can cover the phone's Apply and Detach buttons.
      this.toastBox.querySelectorAll(".connector-hint").forEach(hint => hint.remove());
      if (!this.isPhone() || !this.layout.fade) return;
      const t = this.editor.tool;
      if (t !== "pen" && t !== "highlighter" && t !== "eraser" && t !== "smudge" && t !== "shape") return;
      if (e.pointerType === "touch" && !this.actions.fingerDraws()) return;
      if (timer) clearTimeout(timer);
      root.dataset.drawing = "true";
    });
    const up = () => {
      if (root.dataset.drawing !== "true") return;
      if (timer) clearTimeout(timer);
      root.dataset.drawing = "done";
      timer = setTimeout(() => delete root.dataset.drawing, 450);
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  /** The active palette's colors, for the toolbar and the compact color menu. */
  private paletteSwatches(): HTMLElement[] {
    return colors.active.colors.map((c) => {
      const shown = this.editor.onPaper(c);
      return swatch(shown, () => {
        this.editor.setColor(c);
        this.actions.onToolPrefsChanged();
        this.noteFaint();
      }, "color", describeColor(shown) + (this.isFaint(shown) ? `, ${FAINT}` : ""));
    });
  }

  private isFaint(color: string): boolean {
    const { paper } = this.editor;
    return isDark(paper) && isLost(color, paper);
  }

  /** Say so when a color she added herself can hardly be seen on Night paper: it is drawn exactly (D137). */
  noteFaint(color = this.editor.activeColor): void {
    if (this.isFaint(color)) this.toast(`This color is ${FAINT} paper.`, 3500);
  }

  /** Tell the styles which paper is under things that float on the board, and show the colors as they draw on it. */
  private followPaper(): void {
    const { paper } = this.editor;
    const root = document.documentElement;
    if (root.style.getPropertyValue("--board") === paper) return;
    root.style.setProperty("--board", paper);
    if (isDark(paper)) root.dataset.paper = "night";
    else delete root.dataset.paper;
    this.paintSwatches();
  }

  /** Things pasted or placed on Night paper can bring ink from a light board: offer to make it light too. */
  private offerLight(): void {
    const ed = this.editor;
    const step = ed.lastStep;
    if (!isDark(ed.paper) || !step || step === this.offered || step.after !== ed.items || step.after.length <= step.before.length) return;
    this.offered = step;
    if (step.label.startsWith("Draw")) return;
    const had = new Set(step.before.map((it) => it.id));
    const lost = () => {
      const light = inkFor(ed.items, ed.paper);
      return ed.items.map((it, i) => (had.has(it.id) ? it : light[i]));
    };
    if (lost().every((it, i) => it === ed.items[i])) return;
    this.toast("Some of that is dark ink, which is hard to see on Night paper.", 6000, { label: "Make it light", run: () => ed.commit(lost(), "Recolor") });
  }
  private offered?: HistoryEntry;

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
      b.dataset.tip = `${names[i]} (pen ${w}px, highlighter ${HIGHLIGHTER_WIDTHS[i]}px, eraser ${ERASER_SIZES[i]}px, smudge ${SMUDGE_SIZES[i]}px)`;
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
    this.shapeBtn.setAttribute("aria-label", SHAPE_LABEL[ed.shapeKind]);
    this.shapeBtn.dataset.tip = `${SHAPE_LABEL[ed.shapeKind]} (click again for other shapes)`;
    setKey(this.shapeBtn, SHAPE_KEY[ed.shapeKind]);
    this.lassoBtn.innerHTML = ICONS[ed.lassoRect ? "rectSelect" : "lasso"] + `<span class="caret">${ICONS.chevron}</span>`;
    this.lassoBtn.dataset.tip = ed.lassoRect ? "Rectangle select: drag a box (click again for the lasso)" : "Lasso select: draw around (click again for a rectangle)";
    const mode = ed.lassoRect ? "Rectangle select" : "Lasso select";
    const filtered = ed.lassoFilter !== "all";
    this.lassoBtn.classList.toggle("filtered", filtered);
    this.lassoBtn.setAttribute("aria-label", filtered ? mode + " · " + filters[ed.lassoFilter] : mode);
    if (filtered) this.lassoBtn.dataset.tip = mode + " · " + filters[ed.lassoFilter] + " only";
    setKey(this.lassoBtn, ed.lassoRect ? "kb:rectSelect" : "kb:lasso");
    this.eraserBtn.dataset.tip =
      ed.eraserMode === "precise" ? "Eraser: cuts through ink (click again for options)" : "Eraser: removes whole strokes (click again for options)";
    for (const s of document.querySelectorAll<HTMLElement>("[data-color]"))
      s.setAttribute("aria-pressed", String(s.dataset.color === ed.activeColor));
    // A color from the eyedropper (or another palette) shows as one more swatch, so she can see what's in hand.
    const inPalette = colors.active.colors.some((c) => ed.onPaper(c) === ed.activeColor);
    this.customSwatch.hidden = inPalette;
    if (!inPalette) {
      const name = describeColor(ed.activeColor);
      this.customSwatch.style.setProperty("--c", ed.activeColor);
      this.customSwatch.dataset.custom = ed.activeColor;
      this.customSwatch.dataset.tip = `${name} ${ed.activeColor} (picked, not in this palette)`;
      this.customSwatch.setAttribute("aria-label", `${name}, picked color`);
      this.customSwatch.setAttribute("aria-pressed", "true");
    }
    const inkTool = ed.tool !== "highlighter" && ed.tool !== "note" && ed.tool !== "fill" && ed.tool !== "smudge";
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
    this.undoBtn.disabled = !ed.canUndo || ed.readOnly;
    this.redoBtn.disabled = !ed.canRedo || ed.readOnly;
    const pinned = this.actions.isPinned();
    this.pinBtn.innerHTML = pinned ? ICONS.pin : ICONS.pinOff;
    this.pinBtn.setAttribute("aria-pressed", String(pinned));
    this.pinBtn.dataset.tip = pinned ? "Pinned on top: click to unpin" : "Keep Whitey on top of other windows";
    this.stage.dataset.tool = ed.tool;
    this.stage.dataset.select = ed.lassoRect ? "rect" : "free";
    // Phones: More lights up while one of its tools is in hand.
    const inMore = this.isPhone() && !this.layout.dock.includes(ed.tool);
    this.moreBtn.setAttribute("aria-pressed", String(inMore));
    this.moreBtn.dataset.tip = inMore ? `More tools (using ${itemInfo(ed.tool)?.label ?? ed.tool})` : "More tools";
  }

  setUpdateBadge(on: boolean): void {
    this.menuBtn.classList.toggle("badge-dot", on);
    if (this.openPopover?.classList.contains("main-menu")) showMenuUpdate(this.openPopover, on);
  }

  // --------------------------------------------------------------- popovers

  popover(anchor: HTMLElement, build: (p: HTMLElement) => void): void {
    this.closePopover();
    const p = document.createElement("div");
    p.className = "popover";
    build(p);
    this.popLayer.append(p);
    this.positionPopover(anchor, p);
    this.openPopover = p;
    this.hideTip();
  }

  private positionPopover(anchor: HTMLElement, p: HTMLElement): void {
    // Short screens (phones on their side): long menus scroll instead of running off screen.
    p.style.maxHeight = `${window.innerHeight - 16}px`;
    p.style.overflowY = p.classList.contains("main-menu") ? "hidden" : "auto";
    const r = anchor.getBoundingClientRect();
    const pw = p.offsetWidth;
    const ph = p.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), vw - pw - 8);
    let top = r.bottom + 8;
    const bar = anchor.closest<HTMLElement>(".dock, #toolbar");
    const cs = bar ? getComputedStyle(bar) : null;
    const rail = !!cs && cs.display !== "contents" && cs.flexDirection === "column" && cs.position === "fixed";
    if (p.classList.contains("options-strip")) {
      // Phones: the pen's colors and sizes sit in a strip just above the dock.
      const dockTop = anchor.closest<HTMLElement>(".dock")?.getBoundingClientRect().top ?? r.top;
      left = 8;
      top = Math.max(8, dockTop - 8 - ph);
    } else if (rail) {
      // A toolbar down the side (or the rail of a phone on its side) opens its menus sideways, toward the board.
      const toLeft = r.left > vw / 2;
      left = toLeft ? Math.max(8, r.left - 8 - pw) : Math.min(r.right + 8, vw - pw - 8);
      top = Math.max(8, Math.min(r.top + r.height / 2 - ph / 2, vh - ph - 8));
    } else if (top + ph > vh - 8) {
      // Tools along the bottom (phones) open their menus upward; on the left rail, sideways.
      if (r.top - 8 - ph >= 8) top = r.top - 8 - ph;
      else {
        top = Math.max(8, Math.min(r.top, vh - ph - 8));
        if (r.right + 8 + pw <= vw - 8) left = r.right + 8;
      }
    }
    if (p.classList.contains("main-menu")) {
      // Align with the Menu button except when the toolbar opens to the side.
      const side = !this.isPhone() && (this.layout.pos === "left" || this.layout.pos === "right");
      if (!side) left = Math.max(8, Math.min(r.right - pw, vw - pw - 8));
      p.style.maxHeight = `${vh - top - 8}px`;
    }
    p.style.left = `${left}px`;
    p.style.top = `${top}px`;
  }

  /** The on-screen keyboard makes the window shorter: keep the box being typed in, and its buttons, in what is left. */
  private aboveKeyboard(anchor: HTMLElement, p: HTMLElement): void {
    const typing = () => p.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement;
    const fit = () => {
      if (!p.isConnected) return window.removeEventListener("resize", fit);
      // Tapping a button takes the focus first. Nothing may move under her finger then.
      p.classList.toggle("typing", window.innerHeight < 300 && (typing() || p.classList.contains("typing")));
      this.positionPopover(anchor, p);
      if (typing()) document.activeElement!.scrollIntoView({ block: "nearest" });
    };
    window.addEventListener("resize", fit);
  }

  private combine(how: CombineHow): void {
    const problem = this.editor.combineSelection(how);
    if (problem) this.toast(problem, 3600);
  }

  /** Study covers: open or close them all, or change where they are. */
  private showStudyMenu(anchor: HTMLElement, pictures: readonly ImageItem[]): void {
    const covered = pictures.filter((i) => i.covers);
    if (!covered.length) return this.actions.studio("covers");
    this.toastBox.querySelector(".covers-hint")?.remove(); // On a phone it would lie over the menu.
    const hidden = covered.some((i) => this.renderer.anyCovered(i));
    this.showMenu(anchor, [
      { icon: hidden ? "eye" : "eyeOff", label: hidden ? "Show all" : "Cover all", run: () => covered.forEach((i) => this.renderer.setCovers(i, hidden)) },
      ...(pictures.length === 1 ? [{ icon: "study" as const, label: "Change covers", run: () => this.actions.studio("covers") }] : []),
    ]);
  }

  /** Play or Stop, for a GIF that moves. Stopping it is saved with the board. */
  private gifControl(bar: HTMLElement, im: ImageItem): void {
    const { gifs } = this.renderer;
    if (!im.still && !gifs.moves(im.src)) return;
    const playing = !im.still && gifs.playing(im.src);
    bar.append(labeledButton(playing ? "stopGif" : "playGif", playing ? "Stop" : "Play", null, () => {
      if (!playing) gifs.ask(im.src);
      if (playing || im.still) this.editor.patchItem(im.id, (it) => (it.type === "image" ? { ...it, still: playing ? true : undefined } : it), playing ? "Stop GIF" : "Play GIF");
      else this.editor.emit("selection");
    }));
  }

  /** Corners: a slider for how round they are, and the shadow. Sliding is one undo step. */
  private showCornersMenu(anchor: HTMLElement): void {
    const ed = this.editor;
    this.popover(anchor, (p) => {
      p.classList.add("shift-menu");
      const closed = ed.selectedClosed(), round = closed.filter(canRound);
      if (round.length) {
        const row = document.createElement("label");
        row.className = "shift-row";
        const range = document.createElement("input");
        range.type = "range";
        range.min = "0";
        range.max = "100";
        range.value = String(Math.round(roundOf(round[0]) * 100));
        range.dataset.shift = "corners";
        range.setAttribute("aria-label", "How round the corners are");
        row.append("Sharp", range, "Round");
        range.addEventListener("input", () => {
          if (ed.readOnly) return;
          if (!ed.inTransient) ed.beginTransient();
          ed.updateTransient(ed.roundedSelection(Number(range.value) / 100));
        });
        range.addEventListener("change", () => { if (ed.inTransient) ed.endTransient("Corners"); });
        p.append(row);
      }
      const on = closed.every((s) => s.shadow);
      p.append(this.menuItem("shadow", on ? "Shadow: on" : "Shadow: off", null, () => ed.shadeSelection(!on)));
    });
  }

  /** Shift colors: sliders that change every color of the selection together. All of it is one undo step. */
  private showShiftMenu(anchor: HTMLElement): void {
    const ed = this.editor;
    this.popover(anchor, (p) => {
      p.classList.add("shift-menu");
      const title = document.createElement("div");
      title.className = "menu-title";
      title.textContent = "Shift colors";
      const rows = document.createElement("div");
      const sliders = [
        ["hue", "Color", 180, "around the color wheel"],
        ["soft", "Saturation", 100, "left for grayer, right for more vivid"],
        ["light", "Brightness", 100, "left for darker, right for lighter"],
      ].map(([id, name, max, what]) => {
        const row = document.createElement("label");
        row.className = "shift-row";
        const range = document.createElement("input");
        range.type = "range";
        range.min = String(-max);
        range.max = String(max);
        range.value = "0";
        range.dataset.shift = String(id);
        range.setAttribute("aria-label", `${name}: ${what}`);
        row.append(String(name), range);
        rows.append(row);
        return range;
      });
      let base = ed.items, shown = ed.items, step: HistoryEntry | undefined;
      const [hue, soft, light] = sliders;
      const finish = () => {
        if (!ed.inTransient) return;
        ed.endTransient("Shift colors");
        step = ed.history.peek();
        shown = ed.items;
      };
      const slide = () => {
        if (ed.readOnly) return;
        if (!ed.inTransient) {
          // Undo, or another edit, since the last slide: carry on from what is there now.
          if (ed.items !== shown) base = ed.items;
          if (!step || base === ed.items || !ed.reopenStep(step)) ed.beginTransient();
        }
        ed.updateTransient(shiftItems(base, ed.selection, { hue: +hue.value, soft: +soft.value / 100, light: +light.value / 100 }));
      };
      for (const range of sliders) {
        range.addEventListener("input", slide);
        range.addEventListener("change", finish);
      }
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "btn wide";
      reset.textContent = "Reset";
      const center = () => sliders.forEach((r) => (r.value = "0"));
      reset.addEventListener("click", () => {
        center();
        slide();
        finish();
      });
      const off = ed.onChange(() => {
        if (!p.isConnected) return off();
        if (ed.inTransient || ed.items === shown) return;
        base = shown = ed.items;
        step = undefined;
        center();
      });
      // Closing in the middle of a slide keeps what is on the board.
      p.addEventListener("closing", finish);
      p.append(title, rows, reset);
    });
  }

  closePopover(): void {
    this.openPopover?.dispatchEvent(new Event("closing"));
    if (this.openPopover?.classList.contains("main-menu")) this.menuBtn.setAttribute("aria-expanded", "false");
    this.openPopover?.remove();
    this.openPopover = null;
    this.releaseBack();
  }

  /** The step a phone sheet added to the WebView's history goes away with the sheet. */
  private releaseBack(): void {
    if (!this.sheetBack) return;
    this.sheetBack = false;
    history.back();
  }

  /** A small menu of labeled items under (or beside) a button. */
  showMenu(anchor: HTMLElement, items: { icon: IconName | null; label: string; run: () => void; key?: string }[]): void {
    this.popover(anchor, (p) => {
      for (const it of items) p.append(this.menuItem(it.icon, it.label, it.key ?? null, it.run));
    });
  }

  menuItem(icon: IconName | null, label: string, key: string | null, onClick: () => void): HTMLButtonElement {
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

  /** The select tool: a freeform lasso (draw around) or a rectangle (drag a box). */
  pickSelect(rect: boolean): void {
    const ed = this.editor;
    ed.lassoRect = rect;
    ed.setTool("lasso");
    ed.emit("tool");
    this.actions.onToolPrefsChanged();
  }

  private showSelectMenu(): void {
    const ed = this.editor;
    this.popover(this.lassoBtn, (p) => {
      for (const [rect, icon, label, key] of [
        [false, "lasso", "Freeform lasso: draw around", "kb:lasso"],
        [true, "rectSelect", "Rectangle: drag a box", "kb:rectSelect"],
      ] as const) {
        const b = this.menuItem(icon, label, key, () => {
          this.closePopover();
          this.pickSelect(rect);
        });
        b.setAttribute("role", "menuitemradio");
        b.setAttribute("aria-checked", String(ed.lassoRect === rect));
        b.dataset.select = rect ? "rect" : "free";
        p.append(b);
      }
      const title = document.createElement("strong");
      title.className = "filter-title";
      title.textContent = "Select only";
      p.append(title);
      for (const id of Object.keys(filters) as LassoFilter[]) {
        const b = this.menuItem(id === ed.lassoFilter ? "check" : null, filters[id], null, () => {
          this.closePopover();
          ed.clearSelection();
          ed.lassoFilter = id;
          this.pickSelect(ed.lassoRect);
          this.toast(id === "all" ? "Selecting everything" : filters[id] + " only", 1700);
        });
        b.dataset.filter = id;
        b.setAttribute("role", "menuitemradio");
        b.setAttribute("aria-checked", String(ed.lassoFilter === id));
        p.append(b);
      }
    });
  }

  private showShapeMenu(): void {
    const ed = this.editor;
    this.popover(this.shapeBtn, (p) => {
      for (const k of ["rect", "ellipse", "line", "arrow", "diamond", "triangle", "connector", "boardFrame"] as DrawingTool[]) {
        if (ed.focusFrameId && k === "boardFrame") continue;
        p.append(
          this.menuItem(k, SHAPE_LABEL[k], SHAPE_KEY[k], () => {
            ed.shapeKind = k;
            if (k === "connector") this.toast("Drag from one item to another. Filled dots stay attached.", 2600).classList.add("connector-hint");
            ed.setTool("shape");
            ed.emit("tool");
          }),
        );
      }
      if (!ed.focusFrameId) p.append(this.menuItem("tidy", "Make Room", null, () => this.makeRoom()));
      p.append(this.menuItem("inkText", "Ideas to sticky notes", null, () => this.actions.ideas()));
      p.append(this.menuItem("brainDump", "Brain dump", null, () => this.actions.brainDump()));
      p.append(this.menuItem("mindMap", "Mind map", null, () => this.maps.start(this.screenCenter())));
      p.append(this.menuItem("table", "Table", null, () => this.tables.add(this.screenCenter())));
      p.append(this.menuItem("equation", "Equation", null, () => this.equations.add(this.screenCenter())));
      const sepEl = document.createElement("div");
      sepEl.className = "menu-sep";
      p.append(sepEl);
      p.append(
        this.menuItem(ed.shapeFill ? "fill" : "noFill", ed.shapeFill ? "Soft fill: on" : "Soft fill: off", null, () => {
          ed.shapeFill = !ed.shapeFill;
          ed.emit("tool");
          this.toast(ed.shapeFill ? "New rectangles and ellipses get a soft fill" : "New shapes are outlines only");
        }),
        this.menuItem("handDrawn", ed.sketchy ? "Hand-drawn: on" : "Hand-drawn: off", null, () => this.toggleSketchy()),
      );
    });
  }

  private toggleSketchy(): void {
    const ed = this.editor;
    ed.sketchy = !ed.sketchy;
    ed.emit("tool");
    this.actions.onToolPrefsChanged();
    this.toast(ed.sketchy ? "New shapes look hand-drawn, each one a little different" : "New shapes have clean lines");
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

  /** Steady lines for the pen or highlighter in hand: a 0-10 slider. */
  private steadyControl(): HTMLElement {
    const ed = this.editor;
    const tool = ed.tool === "highlighter" ? "highlighter" : "pen";
    const row = steadySlider(tool, tool === "highlighter" ? ed.hlSteady : ed.steady, (level) => {
      ed.setSteady(tool, level);
      this.actions.onToolPrefsChanged();
    }, tool === "highlighter" ? "Steady highlighter" : "Steady lines");
    row.dataset.tip = STEADY_HINT;
    return row;
  }

  /** My pens: Steady lines, three saved pens to switch to in one tap (keys 1, 2, 3), and Hold to straighten. */
  showPenMenu(anchor: HTMLElement = this.toolButtons.get("pen")!): void {
    const ed = this.editor;
    this.popover(anchor, (p) => {
      p.classList.add("pens-menu");
      const title = document.createElement("div");
      title.className = "menu-title";
      title.textContent = "My pens";
      p.append(title, ...(ed.tool === "highlighter" ? [] : [this.brushRow(anchor)]), this.steadyControl(), Object.assign(document.createElement("div"), { className: "menu-sep" }));
      ed.favorites.forEach((preset, i) => {
        const row = document.createElement("div");
        row.className = "pen-row";
        const use = document.createElement("button");
        use.type = "button";
        use.className = "menu-item pen-use";
        use.dataset.pen = String(i + 1);
        const current =
          ed.tool === preset.tool && (preset.tool !== "pen" || sameBrush(ed.brush, preset.brush)) && ed.activeColor === ed.onPaper(preset.color) && ed.activeWidthIndex === preset.widthIndex;
        use.setAttribute("aria-pressed", String(current));
        use.innerHTML = `${presetSample({ ...preset, color: ed.onPaper(preset.color) })}<span></span>${kbd(`kb:pen${i + 1}`)}`;
        // Her brush names are her own words, so they go in as text.
        use.querySelector("span")!.textContent = this.penName(preset);
        if (preset.brush) {
          const sample = document.createElement("canvas");
          this.sampleBrush(sample, preset.brush, ed.onPaper(preset.color), 44, 20);
          sample.className = "pen-sample";
          use.querySelector("svg")!.replaceWith(sample);
        }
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
          this.toast(`Saved as pen ${i + 1}: ${this.penName(ed.favorites[i])}`);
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

  /** A saved pen in words, with her own name for a brush she added. */
  private penName(p: PenPreset): string {
    return presetName(p, p.brush ? brushName(p.brush, this.editor.brushes).toLowerCase() : "");
  }

  private sampleBrush(canvas: HTMLCanvasElement, brush: StrokeBrush | undefined, color: string, w: number, h: number): void {
    paintSample(canvas, brush, color, w, h);
    if (typeof brush === "object")
      void this.assets.whenLoaded([brush.tip, ...(brush.grain ? [brush.grain] : [])]).then(() => paintSample(canvas, brush, color, w, h));
  }

  /** My pens: the brush in hand, opening the picker. */
  private brushRow(anchor: HTMLElement): HTMLButtonElement {
    const ed = this.editor;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "menu-item brush-row";
    row.dataset.menu = "brush";
    row.innerHTML = `<canvas aria-hidden="true"></canvas><span></span><span class="go" aria-hidden="true">Change ›</span>`;
    row.querySelector("span")!.textContent = `Brush: ${brushName(ed.brush, ed.brushes)}`;
    this.sampleBrush(row.querySelector("canvas")!, ed.brush, ed.color, 60, 26);
    row.addEventListener("click", () => this.showBrushMenu(anchor));
    return row;
  }

  showBrushMenu(anchor: HTMLElement = this.toolButtons.get("pen")!, tab?: BrushTab): void {
    this.popover(anchor, (p) => {
      buildBrushMenu(p, {
        ui: this, editor: this.editor, assets: this.assets, tab,
        back: () => this.showPenMenu(anchor),
        close: () => this.closePopover(),
        reopen: (next) => this.showBrushMenu(anchor, next),
        changed: () => this.actions.onToolPrefsChanged(),
        mobile: this.actions.isMobile(),
      });
      p.style.width = "336px";
    });
  }

  /** Spots: save the place on screen, fly back to saved places, present them. */
  showSpotsMenu(): void {
    const hooks = this.spotsHooks;
    if (!hooks) return;
    this.popover(this.spotsBtn.offsetParent ? this.spotsBtn : this.menuBtn, (p) => buildSpotsMenu(p, this.editor, hooks, () => this.closePopover()));
  }

  /** Change the paper, and ask first when ink on the board could hardly be seen on it. */
  async choosePaper(paper: PaperColor): Promise<void> {
    const ed = this.editor;
    const value = PAPER_VALUES[paper];
    // Between light papers nothing changes, and pale ink there was a choice.
    const inked = isDark(value) === isDark(ed.paper) ? ed.items : inkFor(ed.items, value);
    if (inked === ed.items) return ed.setLook({ paper });
    const n = inked.reduce((sum, it, i) => sum + Number(it !== ed.items[i]), 0);
    const [ink, to] = isDark(value) ? ["dark", "light"] : ["light", "dark"];
    const board = ed.items;
    const answer = await this.choose(
      `${n === 1 ? "One thing is" : `${n} things are`} too ${ink} for ${PAPER_NAMES[paper]} paper`,
      `Whitey can make ${n === 1 ? "it" : "them"} ${to}, so you can see ${n === 1 ? "it" : "them"}. Other colors, notes and pictures stay as they are. Undo brings everything back.`,
      [
        { label: "Cancel", value: null, kind: "secondary" },
        { label: "Keep the colors", value: "keep", kind: "secondary" },
        { label: `Make ${n === 1 ? "it" : "them"} ${to}`, value: "ink", kind: "primary" },
      ],
    );
    if (answer && ed.items === board) ed.setLook({ paper }, answer === "ink" ? inked : undefined);
  }

  /** Menu > Workspace > Board background: the paper's pattern and color. */
  showBackgroundMenu(anchor?: HTMLElement): void {
    const ed = this.editor;
    const at = anchor && anchor.isConnected && anchor.offsetParent ? anchor : this.menuBtn;
    this.popover(at, (p) => {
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
        b.addEventListener("click", () => ed.setLook({ pattern: pat }));
        patterns.append(b);
      }
      const papers = document.createElement("div");
      papers.className = "bg-tiles";
      for (const id of PAPER_COLORS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "bg-tile paper";
        b.dataset.paper = id;
        b.setAttribute("aria-pressed", String(ed.look.paper === id));
        b.innerHTML = `<span class="bg-sample" style="background:${PAPER_VALUES[id]}"></span><span>${PAPER_NAMES[id]}</span>`;
        b.addEventListener("click", () => void this.choosePaper(id));
        papers.append(b);
      }
      const hint = document.createElement("p");
      hint.className = "menu-hint";
      hint.textContent = "Saved with this board. Exports use the paper color when you pick the Paper background.";
      p.append(title("Pattern"), patterns, title("Paper"), papers, hint);
      // Undo can change the background while this is open.
      const stop = ed.onChange((kinds) => {
        if (!p.isConnected) return stop();
        if (!kinds.has("board")) return;
        for (const t of p.querySelectorAll<HTMLElement>(".bg-tile"))
          t.setAttribute("aria-pressed", String(t.dataset.pattern === ed.look.pattern || t.dataset.paper === ed.look.paper));
      });
      p.style.width = "336px";
    });
    // From the Menu (at the right end of a top toolbar), the panel lines up with the Menu button's right edge.
    const pop = this.openPopover!;
    const r = at.getBoundingClientRect();
    if (at === this.menuBtn && pop.getBoundingClientRect().top >= r.bottom) {
      pop.style.left = `${Math.max(8, Math.min(r.right - pop.offsetWidth, window.innerWidth - pop.offsetWidth - 8))}px`;
    }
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
        const shown = onlyNotes ? noteTint(c) : ed.onPaper(c);
        const b = swatch(shown, () => {
          this.closePopover();
          ed.recolorSelection(c);
          const light = inkFor(ed.items, ed.paper);
          if (ed.items.some((it, i) => it !== light[i] && ed.selection.has(it.id))) this.noteFaint(shown);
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
      const shapes = ed.selectedFillable();
      if (shapes.length) {
        const t = document.createElement("div");
        t.className = "menu-title";
        t.textContent = "Fill";
        const fills = document.createElement("div");
        fills.className = "row fills";
        for (const c of colors.active.colors.map((c) => ed.onPaper(c))) {
          const b = swatch(c, () => {
            this.closePopover();
            ed.paintSelection(c);
          }, "fill", `Fill with ${describeColor(c)}`);
          b.setAttribute("aria-pressed", String(shapes.every((s) => s.paint === c)));
          fills.append(b);
        }
        p.append(t, fills);
        if (shapes.some((s) => s.paint || s.fill)) {
          p.append(this.menuItem("noFill", "No fill", "", () => {
            this.closePopover();
            ed.paintSelection(null);
          }));
        }
      }
      p.append(
        this.menuItem("eyedropper", "Pick a color from the board", "kb:eyedropper", () =>
          this.startEyedropper((hex) => ed.recolorSelection(hex, undefined, true), "Tap a color on the board for the selection"),
        ),
        this.menuItem("palette", "Shift colors…", null, () => this.showShiftMenu(anchor)),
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
    const ink = ed.tool === "lasso" ? ed.selectedSeeThrough() : [];
    const current = ink.length ? (ink[0].opacity ?? 1) : ed.opacity;
    const pictures = ink.some((i) => i.type === "image");
    this.popover(anchor, (p) => {
      p.classList.add("opacity-menu");
      const title = document.createElement("div");
      title.className = "menu-title";
      title.textContent = ink.length ? (pictures ? "See-through (opacity) of the selection" : "Opacity of the selection") : "Opacity";
      const row = document.createElement("div");
      row.className = "opacity-row";
      const range = document.createElement("input");
      range.type = "range";
      range.min = "10";
      range.max = "100";
      range.step = "5";
      range.value = String(Math.round(current * 100));
      range.setAttribute("aria-label", "Opacity");
      const first = ink[0];
      range.style.setProperty("--c", first ? (first.type === "image" ? "#7a6f64" : first.color) : ed.color);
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
      hint.textContent = "Lower is more see-through. Works for pictures, the pen, lines, arrows and shapes.";
      p.append(title, row, quick, hint);
      p.style.width = "280px";
      show();
    });
  }

  /** Flip: left to right, or upside down. */
  private showFlipMenu(anchor: HTMLElement): void {
    this.showMenu(anchor, [
      { icon: "flipX", label: "Flip left to right", key: "kb:flipX", run: () => this.flip("x") },
      { icon: "flipY", label: "Flip upside down", key: "kb:flipY", run: () => this.flip("y") },
    ]);
  }

  /** Mirror the selection (Shift+H, Shift+V). Notes, text and link cards on their own stay as they are. */
  flip(axis: "x" | "y"): void {
    const ed = this.editor;
    if (ed.selection.size === 0) {
      this.toast("Select a picture, drawing or shape first, then flip it.", 2200);
      return;
    }
    if (!ed.flipSelection(axis)) this.toast("Notes, text and link cards don't flip, so their words stay readable.", 2600);
  }

  /** Open, add or change the link of the one selected item. */
  private linkControls(bar: HTMLElement, it: Exclude<Item, { type: "stroke" }>): void {
    const url = it.type === "link" ? it.url : it.link;
    if (url) {
      const open = labeledButton("openLink", it.type === "link" ? "Open" : "Open link", null, () => this.actions.openLink(url));
      open.dataset.tip = `Open in your browser: ${url.length > 60 ? `${url.slice(0, 59)}…` : url}`;
      open.classList.add("open-link");
      bar.append(open);
    }
    if (it.jump) {
      bar.append(labeledButton("spot", "Go to place", null, () => this.boardTools.follow(it.id)));
    }
    const label = it.type === "link" ? "Change the link" : url || it.jump ? "Change or remove the link" : "Add a link";
    const edit = button("link", label, "kb:link", () => this.showLinkMenu(edit, it.id), "link-btn");
    edit.dataset.popoverOwner = "link";
    bar.append(edit);
  }

  /** Ctrl+K: the link of the one selected item, or a new link card when nothing is selected. */
  editLink(): void {
    const ed = this.editor;
    if (ed.readOnly) return;
    const sel = ed.selectedItems();
    if (ed.tool === "lasso" && sel.length === 1 && sel[0].type !== "stroke" && sel[0].type !== "pose") {
      const btn = this.contextbar.querySelector<HTMLElement>(".link-btn");
      if (btn && !this.contextbar.hidden) {
        this.showLinkMenu(btn, sel[0].id);
        return;
      }
    }
    if (sel.length > 0 && ed.tool === "lasso") {
      this.toast("Select one note, text box, picture or shape to give it a link.", 2600);
      return;
    }
    void this.askForLink();
  }

  /** + Add > Link: ask for a web address and make a link card for it. */
  async askForLink(): Promise<void> {
    const raw = await this.askText("Add a link", "Paste a web address (a video, a pin, a fic, a song…)", "", "Add link", 2048);
    if (raw === null) return;
    const url = typedUrl(raw);
    if (!url) {
      this.toast("That doesn't look like a web address. Try copying it from your browser's address bar.", 3500);
      return;
    }
    this.actions.addLinkCard(url);
  }

  /** The link box for one item: type or paste an address, Save, Remove, and for cards, Refresh. */
  private showLinkMenu(anchor: HTMLElement, id: string): void {
    const ed = this.editor;
    const it = ed.items.find((i) => i.id === id);
    if (!it || it.type === "stroke") return;
    const card = it.type === "link";
    const current = card ? it.url : (it.link ?? "");
    this.popover(anchor, (p) => {
      p.classList.add("link-menu");
      const title = document.createElement("div");
      title.className = "menu-title";
      title.textContent = card ? "Link card" : current ? "Link" : `Add a link to this ${it.type === "image" ? "picture" : it.type === "shape" ? "shape" : it.type === "note" ? "note" : it.type === "table" ? "table" : "text"}`;
      const input = document.createElement("input");
      input.type = "url";
      input.className = "link-input";
      input.placeholder = "Paste a web address";
      input.value = current;
      input.maxLength = 2048;
      input.setAttribute("aria-label", "Web address");
      input.spellcheck = false;
      const save = () => {
        const url = typedUrl(input.value);
        if (!url) {
          if (!input.value.trim() && current && !card) {
            this.closePopover();
            ed.setLink([id], null);
            return;
          }
          input.setAttribute("aria-invalid", "true");
          this.toast("That doesn't look like a web address.", 2400);
          return;
        }
        this.closePopover();
        if (url === current) return;
        ed.setLink([id], url);
        if (card) this.actions.refreshLink(id);
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          save();
        }
      });
      const row = document.createElement("div");
      row.className = "row link-actions";
      const mk = (text: string, cls: string, run: () => void) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `btn wide ${cls}`;
        b.textContent = text;
        b.addEventListener("click", run);
        return b;
      };
      if ((current || it.jump) && !card) {
        row.append(
          mk("Remove link", "link-remove", () => {
            this.closePopover();
            ed.setLink([id], null);
          }),
        );
      }
      if (card) {
        row.append(
          mk("Get title and picture again", "link-refresh", () => {
            this.closePopover();
            this.actions.refreshLink(id);
          }),
        );
      }
      row.append(mk(card ? "Save" : current ? "Save" : "Add link", "primary link-save", save));
      const hint = document.createElement("p");
      hint.className = "menu-hint";
      hint.textContent = card
        ? "Tap Open (or the round button on the card) to see it in your browser. Videos and songs play there, not on the board."
        : "The round button on its corner opens the link in your browser.";
      p.append(title, input, row, hint);
      if (!card && !ed.readOnly && (it.jump || ed.spots.length || ed.items.some(isBoardFrame))) {
        const destination = mk(it.jump ? "Change board destination" : "Link on this board", "board-destination", () => {
          this.closePopover();
          this.boardTools.link(it);
        });
        p.append(destination);
        if (it.jump) hint.textContent = "A web address replaces this board link.";
      }
      if (!card && !ed.readOnly && this.actions.connected.hasOthers()) {
        p.append(mk("Link to another board", "board-destination other-board", () => {
          this.closePopover();
          this.actions.connected.open("", false, it);
        }));
      }
      p.style.width = "320px";
      setTimeout(() => {
        if (!it.jump && input.isConnected && !(this.actions.isMobile() && p.querySelector(".board-destination"))) { input.focus(); input.select(); }
      }, 0);
    });
  }

  // ------------------------------------------------------------- copy style

  /** The look in hand from Copy style. It stays while she switches boards. */
  private styleClip: StyleClip = [];
  private styleToast: HTMLElement | null = null;

  copyStyle(): void {
    const clip = copyStyle(this.editor.selectedItems());
    if (!clip.length) return void this.toast("Select a drawing, shape, note, text or table first, then copy its style.", 2600);
    this.styleClip = clip;
    this.styleToast?.remove();
    this.styleToast = this.toast("Style copied. Now select something else.", 1800);
  }

  /** Give the selection the copied look, as one undo step. */
  pasteStyle(): void {
    const ed = this.editor;
    if (ed.readOnly || ed.inTransient) return;
    if (!this.styleClip.length) return void this.toast("Copy a style first: select something, then Style > Copy style.", 2600);
    if (!ed.selectedItems().some(hasStyle)) return void this.toast("Select a drawing, shape, note, text or table to paste the style onto.", 2600);
    const next = ed.items.map((it) => {
      const styled = ed.selection.has(it.id) ? pasteStyle(it, this.styleClip) : it;
      if (styled === it) return it;
      return styled.type === "text" ? this.renderer.fitText(styled) : styled.type === "table" ? ed.refitTable(styled, it as typeof styled) : styled;
    });
    if (next.some((it, i) => it !== ed.items[i])) ed.commit(next, "Paste style");
  }

  /** Dashed lines (D): for the selected ink and shapes, or for new ones. */
  toggleDash(): void {
    const ed = this.editor;
    const selected = ed.tool === "lasso" && ed.selectedInk().length > 0;
    const on = ed.toggleDash();
    if (!selected) {
      this.actions.onToolPrefsChanged();
      const where = ed.tool === "highlighter" || ed.tool === "note" || ed.tool === "fill" || ed.tool === "smudge" ? " (for the pen, lines and shapes)" : "";
      const brush = on && ed.tool === "pen" && ed.brush ? ". Brushes stay solid: pick Pen in My pens for dashes" : "";
      this.toast(on ? `Dashed lines on${where}${brush}` : "Dashed lines off", brush ? 3500 : 1600);
    }
  }

  // ------------------------------------------------------------- eyedropper

  /** The toolbar's eyedropper: the color goes into the pen (or the highlighter or new notes), or onto the selection. */
  startToolEyedropper(): void {
    const ed = this.editor;
    if (ed.tool === "lasso" && ed.selection.size) {
      this.startEyedropper((hex) => ed.recolorSelection(hex, undefined, true), "Tap a color on the board for the selection");
      return;
    }
    this.startEyedropper((hex) => {
      ed.setColor(hex, true);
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
    this.editor.setColor(hex, true);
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
    if (pal.colors.some((c) => c === hex || this.editor.onPaper(c) === hex)) return false;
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

  /**
   * Colors, sizes, dashes, opacity and the eyedropper in one menu (narrow windows,
   * touch screens). On a phone, tapping the pen again opens it as a strip above
   * the dock, with My pens at the end.
   */
  private showPaletteMenu(anchor: HTMLElement = this.paletteCompactBtn): void {
    const strip = this.isPhone() && anchor !== this.paletteCompactBtn;
    this.popover(anchor, (p) => {
      p.classList.add("color-menu");
      if (strip) p.classList.add("options-strip");
      p.append(this.paletteHeader(() => this.showPaletteMenu(anchor)));
      const row1 = document.createElement("div");
      row1.className = "row";
      const custom = this.customSwatch.cloneNode(true) as HTMLButtonElement;
      custom.addEventListener("click", () => this.offerAddToPalette(this.editor.activeColor));
      row1.append(...this.paletteSwatches(), custom);
      const row2 = document.createElement("div");
      row2.className = "row";
      const dash = button("dashed", "Dashed lines", "kb:dashed", () => {
        this.toggleDash();
        this.showPaletteMenu(anchor);
      }, "dash-btn");
      const opacity = button("opacity", "Opacity", null, () => this.showOpacityMenu(anchor), "opacity-btn");
      opacity.dataset.popoverOwner = "opacity";
      const pick = button("eyedropper", "Pick a color from the board", "kb:eyedropper", () => this.startToolEyedropper(), "eyedropper-btn");
      row2.append(...this.widthButtons(), dash, opacity, pick);
      p.append(row1, row2);
      if (strip) {
        if (this.editor.tool === "pen" || this.editor.tool === "highlighter") p.append(this.steadyControl());
        const pens = labeledButton("pen", "My pens", null, () => this.showPenMenu(anchor));
        pens.classList.add("strip-pens");
        pens.dataset.popoverOwner = "pens";
        p.append(pens);
      } else p.style.maxWidth = "360px";
    });
    this.refreshToolbar();
    // The copies in the menu show the same state as the toolbar's own buttons.
    const pop = this.openPopover;
    if (pop) {
      for (const [sel, src] of [
        [".dash-btn", this.dashBtn],
        [".opacity-btn", this.opacityBtn],
      ] as const) {
        const dst = pop.querySelector<HTMLElement>(sel)!;
        for (const a of ["aria-pressed", "data-badge", "data-tip", "class"]) {
          const v = src.getAttribute(a);
          if (v !== null) dst.setAttribute(a, v);
        }
      }
    }
  }

  private showMainMenu(keyboard: boolean): void {
    if (this.openPopover?.classList.contains("main-menu")) {
      this.closePopover();
      return;
    }
    this.popover(this.menuBtn, (p) => {
      buildMainMenu(p, this.actions, {
        readOnly: this.editor.readOnly,
        phone: this.isPhone(),
        updated: this.menuBtn.classList.contains("badge-dot"),
        close: () => {
          this.closePopover();
          this.menuBtn.focus({ preventScroll: true });
        },
        customize: () => this.startCustomize(),
        hideToolbar: () => this.setFocusMode(true),
        background: () => this.showBackgroundMenu(),
        spots: () => this.showSpotsMenu(),
      });
    });
    const pop = this.openPopover!;
    this.menuBtn.setAttribute("aria-expanded", "true");
    // A tap should never bring up the software keyboard until she taps Search.
    (keyboard ? pop.querySelector("input")! : pop).focus({ preventScroll: true });
  }


  // ------------------------------------------------------------- contextbar

  editShape(shape: ShapeItem) { editShapeLabel(this,this.editor,this.renderer,shape); }

  private dockSelection?: ReadonlySet<string>;

  /** How much room the bar above a selection takes, now that it is showing. */
  selectionBarHeight(): number {
    this.refreshContextbar();
    return this.contextbar.hidden || this.contextbar.classList.contains("as-dock") ? 0 : this.contextbar.offsetHeight;
  }

  refreshContextbar(): void {
    const ed = this.editor;
    const bar = this.contextbar;
    const box = this.renderer.selectionScreenBox();
    if (!box || this.input?.busy || ed.tool !== "lasso") {
      if (bar.hidden) return; // Already away: nothing to redo on each frame of a pan.
      bar.hidden = true;
      bar.classList.remove("as-dock");
      delete document.documentElement.dataset.selecting;
      return;
    }
    // Phones: the selection's actions take the dock's place, like Canva's phone app.
    const asDock = this.isPhone();
    const sel = ed.selectedItems();
    // A style edit commits a fresh Set even though it keeps the same items selected.
    const last = this.dockSelection;
    const same = last === ed.selection || (last?.size === ed.selection.size && sel.every(item => last.has(item.id)));
    const previous = same && asDock ? dockPosition(bar) : undefined;
    const focused = same ? bar.querySelector("button:focus-visible")?.getAttribute("aria-label") : null;
    const restoreFocus = () => {
      if (focused) [...bar.querySelectorAll("button")].find(b => b.getAttribute("aria-label") === focused)?.focus({ preventScroll: true });
    };
    this.dockSelection = ed.selection;
    bar.style.maxWidth = "";
    bar.replaceChildren();
    const containsFrame = sel.some(isBoardFrame);
    // Keep the phone's picture adjustments and link button within the first screenful.
    const pictureDock = asDock && sel.length === 1 && sel[0].type === "image";
    const addBoardTools = () => {
      if (ed.readOnly || this.editingId || !sel.length) return;
      const tools = labeledButton("boardFrame", "Board tools", null, () => this.boardTools.menu(tools));
      tools.classList.add("board-actions");
      tools.dataset.popoverOwner = "board-tools";
      bar.append(tools);
    };
    const one = sel.length === 1 ? sel[0] : undefined;
    if (!ed.readOnly && canLabel(one)) {
      bar.append(labeledButton("text","Edit label","Double-tap",()=>this.editShape(one)));
    }
    if (!ed.readOnly && isConnector(one) && one.connector.from && one.connector.to) {
      bar.append(labeledButton("plus","Insert step",null,()=>openInsertStep(this,ed,this.renderer,one)));
    }
    if (!pictureDock) addBoardTools();
    const topic = sel.length === 1 && isIdea(sel[0]) ? sel[0] : undefined;
    bar.classList.toggle("map-actions", !!topic);
    if (topic) {
      const add = labeledButton("plus", "Idea", "Tab", () => this.maps.add(false));
      add.dataset.tip = "Add a child idea";
      add.classList.add("map-add");
      bar.append(add);
      if (topic.topic.parent) {
        const next = labeledButton("plus", "Next", "Enter", () => this.maps.add(true));
        next.dataset.tip = "Add a sibling idea";
        bar.append(next);
      }
      if (this.maps.hasChildren(topic)) {
        bar.append(topic.topic.folded
          ? labeledButton("expandMap", "Expand", "Ctrl+/", () => this.maps.fold())
          : labeledButton("foldMap", "Fold", "Ctrl+/", () => this.maps.fold()));
      }
      const map = labeledButton("mindMap", "Map", null, () => {
        this.commitNoteEdit();
        const anchor = this.contextbar.querySelector<HTMLElement>("[data-popover-owner=map]") ?? map;
        this.popover(anchor, panel => this.maps.menu(panel, () => this.closePopover()));
      });
      map.dataset.tip = "Arrange map, paste an outline or copy a list";
      map.dataset.popoverOwner = "map";
      bar.append(map);
    }
    if (sel.length === 1 && sel[0].type === "note" && !topic) {
      const note = sel[0];
      const grow = labeledButton("mindMap", "Mind map", null, () => this.maps.grow(note));
      grow.dataset.tip = "Grow a mind map from this note";
      bar.append(grow);
    }
    if (!ed.readOnly) {
      if(sel.length===1&&sel[0].type==="pose")bar.append(labeledButton("pose","Edit pose",null,()=>this.actions.poses(sel[0].id)));
      if(sel.length===1&&sel[0].type==="text"&&!sel[0].tex&&!this.typingText)bar.append(labeledButton("dialogue","Lettering",null,()=>this.actions.comics("edit",sel[0].id)));
      const picture = sel.length === 1 && sel[0].type === "image";
      const frame = sel.find(isPanel);
      const mask = sel.find(i => i.type === "shape" && !i.frame && !i.label && (i.kind === "rect" || i.kind === "ellipse"));
      if (picture) bar.append(labeledButton("crop", "Crop", null, () => this.actions.studio("crop")));
      if (frame || mask || sel.some(i => i.panelId)) {
        const title = sel.length > 1 && (frame || mask) ? "Clip" : "Panel";
        bar.append(labeledButton("panels", title, null, () => this.actions.studio("panel")));
      }
    }
    if (!ed.readOnly && one?.type === "table") {
      // First, because a phone shows only the start of the bar.
      if (this.penCells.has(one)) {
        const read = labeledButton("inkText", "Read numbers", null, () => {
          this.commitNoteEdit();
          const table = ed.selectedTable();
          if (table) this.penCells.review(table);
        });
        read.dataset.tip = "Put the numbers you wrote with the pen in their cells";
        bar.prepend(read);
      }
      this.tables.controls(bar);
    }
    // Group and Ungroup come first, with words, so they are easy to find.
    // Bring to front / Send to back stay as keyboard shortcuts only (Ctrl+] / Ctrl+[).
    const writing = !ed.readOnly && sel.some(canRead);
    bar.classList.toggle("writing-actions", writing);
    if (writing) {
      bar.append(labeledButton("inkText", "Make it text", null, () =>
        reviewWriting(this, ed, this.actions.ink, this.renderer)));
      if (sel.some(it=>it.type==="stroke" && isWriting(it) && !it.groupId))
        bar.append(labeledButton("straighten","Turn into shape",null,()=>cleanOutline(this,ed,this.renderer)));
    }
    if (!containsFrame && sel.length > 1 && !ed.selectionIsOneGroup) bar.append(labeledButton("group", "Group", "kb:group", () => ed.groupSelection()));
    if (!ed.readOnly && combinable(ed.items, ed.selection).length > 1) {
      const combine = labeledButton("combine", "Combine", null, () => this.showMenu(combine, [
        { icon: "combine", label: "Join into one shape", run: () => this.combine("join") },
        { icon: "cutOut", label: "Cut out the top shape", run: () => this.combine("cut") },
      ]));
      combine.dataset.tip = "Join the shapes, or cut the top one out of the one below";
      combine.dataset.popoverOwner = "combine";
      bar.append(combine);
    }
    if (ed.selectionIsGrouped) bar.append(labeledButton("ungroup", "Ungroup", "kb:ungroup", () => ed.ungroupSelection()));
    if (sel.length === 1 && (sel[0].type === "text" || sel[0].type === "note") && !this.typingText) {
      const id = sel[0].id;
      const equation = sel[0].type === "text" && sel[0].tex;
      bar.append(labeledButton(equation ? "equation" : "text", equation ? "Edit equation" : "Edit text", "Double-tap", () => this.editNote(id)));
    }
    const texts = sel.filter((i): i is TextItem => i.type === "text");
    if (texts.length > 0 && texts.length === sel.length) {
      if (bar.childElementCount) bar.append(sep());
      this.textControls(bar, texts);
    }
    if (bar.childElementCount) bar.append(sep());
    const line = isLine(one) ? one : undefined;
    if (line) {
      const edit = labeledButton("connector", "Connector", null, () =>
        this.popover(edit, p => {
          connectorMenu(p, ed, line, () => this.closePopover());
          this.aboveKeyboard(edit, p);
        }));
      edit.dataset.tip = "Change line, arrowheads, attachments and label";
      edit.dataset.popoverOwner = "connector";
      bar.append(edit);
    }
    if (line && pinned(line)) {
      const detach = labeledButton("detach", "Detach", null, () =>
        ed.patchItem(line.id, it => isLine(it) ? detachLine(it) : it, "Detach"));
      detach.dataset.tip = "Free both ends here so you can move or rotate the line.";
      bar.append(detach);
    } else if (!containsFrame) {
      const rotate = labeledButton("rotate", "Rotate", null, () => ed.rotateSelection(Math.PI / 2));
      rotate.dataset.tip = line ? "Turn a quarter, or drag the round handle to turn freely." :
        "Turn a quarter. Or drag the round handle under the box to turn it any way.";
      bar.append(rotate);
    }
    if (!containsFrame && !isConnector(line) && canFlip(sel)) {
      const flip = labeledButton("flip", "Flip", null, () => this.showFlipMenu(flip));
      flip.dataset.tip = sel.some((i) => i.type === "note" || i.type === "text" || i.type === "link" || i.type === "table")
        ? "Mirror left to right or upside down (notes and text keep reading the right way)"
        : "Mirror left to right or upside down";
      flip.dataset.popoverOwner = "flip";
      bar.append(flip);
    }
    // One Color button for everything that has a color (text on its own has the text bar's A instead).
    const colorable = texts.length === sel.length ? [] : sel.filter((i): i is Exclude<Item, ImageItem | LinkItem | PoseItem> => i.type !== "pose" && i.type !== "image" && i.type !== "link");
    if (colorable.length) {
      const set = new Set(colorable.map((i) => i.color));
      const one = set.size === 1 ? [...set][0] : null;
      const color = labeledButton("palette", "Color", null, () => this.showRecolorMenu(color, one));
      color.dataset.tip = sel.some((i) => i.type === "note")
        ? "Change the color (sticky notes get a soft version of it)"
        : "Change the color of the selected drawing and shapes";
      color.dataset.popoverOwner = "recolor";
      const dot = document.createElement("span");
      dot.className = "color-dot";
      dot.style.background = one ?? "conic-gradient(#d9435a,#ee8427,#d9a514,#3b9a5e,#2e7bd6,#7b5bd5,#d9435a)";
      color.querySelector("svg")!.replaceWith(dot);
      bar.append(color);
    }
    const ink = ed.selectedInk();
    if (!containsFrame && ink.length) {
      const dashed = ink.every((i) => i.dash);
      const dash = button("dashed", dashed ? "Dashed: tap for solid lines" : "Make the lines dashed", "kb:dashed", () => this.toggleDash(), "dash-btn");
      dash.setAttribute("aria-pressed", String(dashed));
      bar.append(dash);
    }
    const shapes = ed.selectedShapes();
    if (!ed.readOnly && !containsFrame && shapes.length) {
      const drawn = shapes.filter((s) => s.sketch).length;
      const look = labeledButton("handDrawn", "Hand-drawn", null, () => {
        if (!drawn) return ed.sketchSelection(true);
        this.showMenu(look, [
          { icon: "handDrawn", label: "Draw it again", run: () => ed.sketchSelection(true, true) },
          { icon: "noFill", label: "Clean lines", run: () => ed.sketchSelection(false) },
        ]);
      });
      look.dataset.tip = drawn ? "Draw it again with a new wobble, or go back to clean lines" : "Make it look drawn by hand";
      look.dataset.popoverOwner = "sketch";
      look.setAttribute("aria-pressed", String(drawn === shapes.length));
      bar.append(look);
      if (ed.selectedClosed().length) {
        const corners = labeledButton("corners", "Corners", null, () => this.showCornersMenu(corners));
        corners.dataset.tip = "How round the corners are, and a soft shadow";
        corners.dataset.popoverOwner = "corners";
        bar.append(corners);
      }
    }
    const see = ed.selectedSeeThrough();
    if (!containsFrame && see.length) {
      const op = Math.round((see.every((i) => (i.opacity ?? 1) === (see[0].opacity ?? 1)) ? (see[0].opacity ?? 1) : 1) * 100);
      // Pictures get the word on the button, so it is easy to find (her ask).
      const opacity = see.some((i) => i.type === "image")
        ? labeledButton("opacity", "See-through", null, () => this.showOpacityMenu(opacity))
        : button("opacity", `Opacity: ${op}%`, null, () => this.showOpacityMenu(opacity), "opacity-btn");
      opacity.classList.add("opacity-btn");
      opacity.dataset.tip = `See-through: ${op}%`;
      opacity.dataset.popoverOwner = "opacity";
      opacity.dataset.badge = op < 100 ? String(op) : "";
      bar.append(opacity);
    }
    if (sel.length === 1 && sel[0].type !== "stroke" && sel[0].type !== "pose") this.linkControls(bar, sel[0]);
    // On a phone, Rotate to Add a link must fit before swiping. These come next.
    const pictures = sel.filter((i): i is ImageItem => i.type === "image");
    if (!ed.readOnly && pictures.length === sel.length && (sel.length === 1 || pictures.some((i) => i.covers))) {
      const study = labeledButton("study", "Study", null, () => this.showStudyMenu(study, pictures));
      study.dataset.tip = "Cover parts of the picture and tap to check yourself";
      study.dataset.popoverOwner = "study";
      bar.append(study);
      if (sel.length === 1) this.gifControl(bar, pictures[0]);
    }
    if (pictureDock) addBoardTools();
    if (!ed.readOnly && sel.some(hasStyle)) {
      const style = labeledButton("style", "Style", null, () => {
        this.styleToast?.remove(); // On a phone it sits right where this menu opens.
        this.showMenu(style, [
          { icon: "style", label: "Copy style", key: "kb:copyStyle", run: () => this.copyStyle() },
          ...(this.styleClip.length ? [{ icon: "palette" as const, label: "Paste style", key: "kb:pasteStyle", run: () => this.pasteStyle() }] : []),
        ]);
      });
      style.dataset.tip = "Copy this look, then paste it onto something else";
      style.dataset.popoverOwner = "style";
      bar.append(style);
    }
    if(!ed.readOnly)bar.append(labeledButton("boards","My Stuff",null,()=>this.actions.comics("library")));
    bar.append(button("duplicate", "Duplicate", "kb:duplicate", () => ed.duplicateSelection()));
    if (!ed.readOnly && !containsFrame && !sel.some((i) => i.type === "note" && i.topic)) {
      const repeat = labeledButton("repeat", "Repeat", null, () => openRepeat(this, ed, this.renderer));
      repeat.dataset.tip = "Fill an area with copies of this";
      bar.append(repeat);
      if (sel.length > 2 && nextInPattern(ed.items, ed.selection)) {
        const next = labeledButton("continuePattern", "Continue", null, () => {
          if (!ed.continuePattern()) this.toast("This row has no pattern to continue any more.");
        });
        next.dataset.tip = "Add the next one in this row";
        bar.append(next);
      }
    }
    bar.append(sep(), button("trash", "Delete", "Delete", () => ed.deleteSelection()));
    bar.classList.toggle("as-dock", asDock);
    bar.classList.toggle("picture-actions", pictureDock);
    if (asDock) {
      const done = labeledButton("check", "Done", null, () => {
        if (this.editingId) this.commitNoteEdit();
        ed.clearSelection();
      });
      done.classList.add("dock-done");
      const page = button("right", "More selection tools", null, null, "dock-page");
      document.documentElement.dataset.selecting = "true";
      bar.style.left = "";
      bar.style.top = "";
      bar.hidden = false;
      selectionDock(bar, page, done, previous);
      restoreFocus();
      return;
    }
    delete document.documentElement.dataset.selecting;
    bar.hidden = false;
    restoreFocus();
    const { top: minTop, bottom: bottomRoom, left: minLeft, right: rightRoom } = this.chromeInsets();
    bar.style.maxWidth = (window.innerWidth - minLeft - rightRoom) + "px";
    // Measured from the left edge: where it was last, far to the right, it would wrap for lack of room.
    bar.style.left = `${minLeft}px`;
    const bw = bar.offsetWidth;
    const bh = bar.offsetHeight;
    if (topic) {
      // A bar floating directly above the root would cover its first two branches.
      const room = window.innerWidth - minLeft - rightRoom;
      bar.style.left = Math.max(6, minLeft + (room - bw) / 2) + "px";
      const toolbar = this.toolbar.getBoundingClientRect();
      const above = this.layout.pos === "top" ? Math.max(minTop, toolbar.bottom + 8) : minTop;
      const below = Math.min(window.innerHeight - bottomRoom,
        this.layout.pos === "bottom" ? toolbar.top - 8 : window.innerHeight) - bh;
      bar.style.top = (box.minY >= above + bh + 10 || below < above ? above : below) + "px";
      return;
    }
    const maxTop = window.innerHeight - bh - bottomRoom;
    // Leave room for a finger and the rotation handle below the selection.
    const clearance = navigator.maxTouchPoints ? 28 : 16;
    // Drawing right to left puts the turn handle above the shaft.
    const turn = line ? lineHandles(line, ed.view).turn : null;
    let top = (turn ? Math.min(box.minY, turn.y - 9) : box.minY) - bh - clearance;
    const below = turn ? Math.max(box.maxY, turn.y + 9) : containsFrame || line ? box.maxY : rotateHandle(box).y;
    if (top < minTop) top = below + clearance;
    if (top > maxTop) top = Math.max(minTop, Math.min(box.minY + 8, maxTop));
    const left = Math.min(Math.max(minLeft, (box.minX + box.maxX) / 2 - bw / 2), window.innerWidth - bw - rightRoom);
    bar.style.left = `${left}px`;
    bar.style.top = `${top}px`;
  }

  /** Space taken by the toolbar at the top and the status bar or dock at the bottom. */
  chromeInsets(includeFocus = true): { top: number; bottom: number; left: number; right: number } {
    // Phones lay out their own dock, whatever side the desktop toolbar was set to.
    const pos = this.isPhone() ? "top" : this.layout.pos;
    const tabs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tabs-h")) || 0;
    let top = (pos === "top" ? 70 : 12) + tabs;
    let bottom = pos === "bottom" ? 120 : 56;
    let left = pos === "left" ? 76 : 8;
    if (!this.isPhone() && this.actions.boardsOpen()) left += BOARDS_PANEL_W;
    left += sideTabsWidth();
    let right = pos === "right" ? 76 : 8;
    const dock = this.toolbar.querySelector<HTMLElement>(".dock");
    if (dock && getComputedStyle(dock).position === "fixed") {
      const r = dock.getBoundingClientRect();
      const appbar = this.toolbar.querySelector<HTMLElement>(".appbar");
      top = Math.max(appbar?.getBoundingClientRect().bottom ?? 56, this.boardsBtn?.isConnected ? this.boardsBtn.getBoundingClientRect().bottom : 0) + 8;
      // Find can temporarily use the status row above a short keyboard.
      const status = this.statusbar.offsetHeight > 0;
      if (!status) bottom = 8;
      if (r.width > r.height) bottom = window.innerHeight - r.top + (status ? 52 : 8);
      else if (r.right < window.innerWidth / 2) left = Math.max(left, r.right + 8);
      else right = Math.max(right, window.innerWidth - r.left + 8);
    } else {
      // A custom swatch, translated label or narrow window can wrap a toolbar.
      const bar = this.toolbar.getBoundingClientRect();
      if (bar.width && bar.height) {
        if (pos === "top") top = Math.max(top, bar.bottom + 6);
        if (pos === "bottom") bottom = Math.max(bottom, window.innerHeight - bar.top + 6);
        if (pos === "left") left = Math.max(left, bar.right + 6);
        if (pos === "right") right = Math.max(right, window.innerWidth - bar.left + 6);
      }
    }
    if (includeFocus && this.editor.focusFrameId) {
      const focus = document.querySelector(".frame-focus");
      if (focus) top = Math.max(top, focus.getBoundingClientRect().bottom + 6);
    }
    return { top, bottom, left, right };
  }

  /** Canva-style text controls: font, size − / + with a size list, bold, italic, alignment and color. */
  private textControls(bar: HTMLElement, texts: TextItem[]): void {
    const st = textStyleOf(texts);
    const fontBtn = document.createElement("button");
    fontBtn.type = "button";
    fontBtn.className = "btn font-pick";
    fontBtn.dataset.popoverOwner = "font";
    if (st.font) fontBtn.dataset.font = st.font;
    const name = document.createElement("span");
    name.className = "font-name";
    if (st.font === null) name.textContent = "Mixed fonts";
    else {
      name.textContent = this.actions.fonts.nameOf(st.font, texts[0].fontName);
      name.style.fontFamily = this.actions.fonts.stackFor(texts[0]);
    }
    fontBtn.append(name);
    fontBtn.insertAdjacentHTML("beforeend", `<span class="caret">${ICONS.chevron}</span>`);
    fontBtn.dataset.tip = "Font";
    fontBtn.setAttribute("aria-label", `Font: ${name.textContent}`);
    fontBtn.addEventListener("click", () => this.showFontMenu(fontBtn, st.font));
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
    const bold = button("bold", "Bold", "kb:bold", () => this.toggleTextStyle("bold"));
    bold.setAttribute("aria-pressed", String(st.bold));
    const italic = button("italic", "Italic", "kb:italic", () => this.toggleTextStyle("italic"));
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
    (color.lastElementChild as HTMLElement).style.background = st.color ?? MANY_COLORS;
    color.addEventListener("click", () => this.showTextColorMenu(color, this.partStyle()?.color ?? st.color));
    const back = button("highlighter", "Highlight", null, () => this.showTextHighlightMenu(back));
    back.dataset.popoverOwner = "text-highlight";
    // An equation only has a size and a color.
    if (texts.every((t) => t.tex)) return bar.append(stepper, color);
    const words = [bold, italic, color, ...(texts.some((t) => t.letter) ? [] : [back])];
    // While typing, what changes the selected words comes first: a phone shows only a few buttons at a time.
    if (this.typingText) bar.append(...words);
    bar.append(fontBtn);
    if (texts.every((t) => this.actions.fonts.handOf(t))) {
      const look = labeledButton("handwriting", "Handwriting", null, () => this.showHandMenu(look));
      look.dataset.popoverOwner = "hand-look";
      look.dataset.tip = "How neat or messy it looks";
      bar.append(look);
    }
    bar.append(stepper, align);
    if (!this.typingText) {
      align.before(bold, italic);
      align.after(...words.slice(2));
    }
    this.showPartStyle();
  }

  /** Is a text box open for typing? */
  private get typingText(): boolean {
    return this.editingId !== null && this.field !== this.noteEditor;
  }

  /** The style of the words selected while typing, or null when the buttons are for the whole box. */
  private partStyle() {
    return this.typingText && this.textEditor.hasSelection ? this.textEditor.selected() : null;
  }

  /** While words are selected in a text box, the bar shows their style. */
  private showPartStyle(): void {
    if (!this.typingText) return;
    const t = this.editor.items.find((i) => i.id === this.editingId);
    if (t?.type !== "text") return;
    const st = this.partStyle() ?? textStyleOf([this.textEditor.apply(t)]);
    const bar = this.contextbar;
    bar.querySelector('[aria-label="Bold"]')?.setAttribute("aria-pressed", String(st.bold));
    bar.querySelector('[aria-label="Italic"]')?.setAttribute("aria-pressed", String(st.italic));
    const swatch = bar.querySelector<HTMLElement>(".text-color-bar");
    if (swatch) swatch.style.background = st.color ?? MANY_COLORS;
  }

  /** Bold, italic, color or highlight: for the words selected while typing, otherwise for the whole box. */
  private styleWords(label: string, style: { bold?: boolean; italic?: boolean; color?: string; back?: string | null }): void {
    if (this.partStyle()) {
      this.textEditor.style(style);
      return;
    }
    const t = this.editor.items.find((i) => i.id === this.editingId);
    if (t?.type !== "text") return this.restyleText(label, style);
    // Typing: the whole box includes the words not saved yet.
    const typed = this.textEditor.apply(t);
    this.restyleText(label, style);
    const now = this.editor.items.find((i) => i.id === t.id);
    if (now?.type !== "text") return;
    if (this.textEditor.styled || style.back) {
      this.textEditor.restyle(styleTextItem(typed, style), now);
    }
    this.showPartStyle();
  }

  private showTextHighlightMenu(anchor: HTMLElement): void {
    this.popover(anchor, (p) => {
      p.classList.add("color-menu");
      const row = document.createElement("div");
      row.className = "row";
      for (const c of TEXT_HIGHLIGHTS) {
        const b = swatch(c, () => {
          this.closePopover();
          this.styleWords("Highlight", { back: c });
        }, "textHighlight");
        b.setAttribute("aria-label", `${describeColor(c)} highlight`);
        row.append(b);
      }
      p.append(row, this.menuItem("noFill", "No highlight", null, () => {
        this.closePopover();
        this.styleWords("Highlight", { back: null });
      }));
    });
  }

  /** Neat to messy, and Shuffle, for selected text in a handwriting font. */
  private showHandMenu(anchor: HTMLElement): void {
    const texts = this.editor.selectedItems().filter((i): i is TextItem => i.type === "text");
    this.popover(anchor, (p) => {
      p.classList.add("hand-menu");
      const row = document.createElement("label");
      row.className = "hand-messy";
      row.innerHTML = `<span>Neat</span><input type="range" min="0" max="${MESSY_MAX}" step="1" aria-label="Neat to messy"><span>Messy</span>`;
      const range = row.querySelector("input")!;
      range.value = String(texts[0]?.hand?.messy ?? DEFAULT_MESSY);
      range.addEventListener("change", () => this.restyleText("Handwriting", (t) => ({ hand: { ...(t.hand ?? newLook()), messy: Number(range.value) } })));
      const shuffle = document.createElement("button");
      shuffle.type = "button";
      shuffle.className = "btn wide";
      shuffle.innerHTML = `${ICONS.shuffle}<span>Shuffle</span>`;
      shuffle.addEventListener("click", () => this.restyleText("Shuffle handwriting", (t) => ({ hand: newLook(t.hand?.messy) })));
      p.append(row, shuffle);
    });
  }

  /** One font in the Font list: its name in the font itself, ticked when it is in use. */
  private fontRow(ref: string, label: string, current: string | null, missing = false): HTMLButtonElement {
    const fonts = this.actions.fonts;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "menu-item font-item";
    b.dataset.font = ref;
    const span = document.createElement("span");
    span.textContent = label;
    span.style.fontFamily = fonts.stackFor({ font: ref === CLASSIC ? undefined : ref });
    b.append(span);
    if (missing) b.insertAdjacentHTML("beforeend", `<span class="font-missing">not on this device</span>`);
    if (ref === current) {
      b.setAttribute("aria-current", "true");
      b.insertAdjacentHTML("beforeend", `<span class="font-tick">${ICONS.check}</span>`);
    }
    b.addEventListener("click", () => {
      this.closePopover();
      void this.pickFont(ref);
    });
    return b;
  }

  /** The text bar's Font list: Whitey's fonts, then hers, then "Add a font file…" (like Canva). */
  showFontMenu(anchor: HTMLElement, current: string | null): void {
    const fonts = this.actions.fonts;
    fonts.preloadAll();
    this.popover(anchor, (p) => {
      p.classList.add("font-menu");
      const title = (text: string) => {
        const t = document.createElement("div");
        t.className = "menu-title";
        t.textContent = text;
        return t;
      };
      p.append(title("Whitey's fonts"));
      for (const f of BUILTIN_FONTS) p.append(this.fontRow(f.id, f.name, current));
      const sel = this.editor.selectedItems().filter((i): i is TextItem => i.type === "text");
      const gone = sel.find((t) => t.font === current && isFontFile(t.font) && !fonts.library.some((f) => f.file === t.font));
      if (fonts.library.length || gone) {
        p.append(title("Your fonts"));
        for (const f of fonts.library) p.append(this.fontRow(f.file, f.name, current));
        // A font this text uses that isn't in her list (removed, or from another computer).
        if (gone?.font) p.append(this.fontRow(gone.font, fonts.nameOf(gone.font, gone.fontName) + (fonts.handOf(gone) ? " (as it was)" : ""), current, fonts.resolve(gone) === null));
      }
      p.append(sep());
      p.append(
        this.menuItem("plus", "Add a font file…", null, () => {
          void this.actions.addFonts().then((added) => {
            if (added.length) void this.pickFont(added[0].file);
          });
        }),
      );
      p.append(
        this.menuItem("handwriting", "Make a handwriting font…", null, () => {
          const ids = sel.map((t) => t.id);
          void this.actions.makeHandwriting().then((made) => {
            // The text it was started from gets it, if it is still selected.
            if (made && ids.length && ids.every((id) => this.editor.selection.has(id))) void this.pickFont(made.file);
          });
        }),
      );
      p.append(this.menuItem("settings", "Manage fonts…", null, () => this.actions.openPreferences("fonts")));
    });
    this.openPopover?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }

  /** Put the selected text in a font, once that font has loaded (so the box fits its new lines). */
  async pickFont(ref: string): Promise<void> {
    const fonts = this.actions.fonts;
    await fonts.load(ref);
    this.restyleText("Font", (t) => (t.font === ref ? {} : { ...fonts.textFont(ref), font: ref }));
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
    const typed = texts.map((t) => (t.id === this.editingId && this.typingText ? this.textEditor.apply(t) : t));
    const on = !(this.partStyle() ?? textStyleOf(typed))[style];
    this.styleWords(style === "bold" ? "Bold" : "Italic", { [style]: on });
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
      const ed = this.editor;
      const on = ed.items.find((it) => it.type === "text" && (ed.selection.has(it.id) || it.id === this.editingId));
      for (const c of colors.active.colors) {
        const shown = on ? ed.inkAt(inkPoint(on), c, ed.items.indexOf(on)) : c;
        const b = swatch(shown, () => {
          this.closePopover();
          this.styleWords("Text color", { color: shown });
          if (!on || under(ed.items, inkPoint(on), ed.items.indexOf(on)) === null) this.noteFaint(shown);
        }, "textColor");
        b.setAttribute("aria-label", `${describeColor(shown)} text`);
        b.setAttribute("aria-pressed", String(shown === current));
        row.append(b);
      }
      p.append(row);
      // These close the text, so they can't be for a few selected words.
      if (!this.partStyle()) p.append(
        this.menuItem("eyedropper", "Pick a color from the board", "kb:eyedropper", () =>
          this.startEyedropper((hex) => this.styleWords("Text color", { color: hex }), "Tap a color on the board for the text"),
        ),
        this.menuItem("palette", "Shift colors…", null, () => this.showShiftMenu(anchor)),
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
    // Rewriting the same text still costs a layout, on every frame of a pan.
    const text = `${Math.round(this.editor.view.zoom * 100)}%`;
    if (this.zoomLabel.textContent !== text) this.zoomLabel.textContent = text;
  }

  /** Android Back: close whatever is on top. False when only the board is left. */
  back(): boolean {
    if (this.dialog.open) {
      if (this.dialog.requestClose) this.dialog.requestClose();
      else this.dialog.close();
      return true;
    }
    if (this.openPopover) {
      this.closePopover();
      return true;
    }
    if (this.isEditingNote) {
      this.commitNoteEdit();
      return true;
    }
    if (this.actions.stopPresenting() || this.cancelEyedropper()) return true;
    if (this.isCustomizing) {
      this.endCustomize();
      return true;
    }
    // These small offers next to new ink listen for Escape themselves.
    if (document.querySelector(".ink-suggestion, .continue-end")) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      return true;
    }
    const panel = document.querySelector<HTMLButtonElement>(".comic-shelf .close-shelf, .aid-panel [aria-label='Close drawing aids']");
    if (panel) {
      panel.click();
      return true;
    }
    if (this.actions.dismissOverlays() || this.actions.closeLayers()) return true;
    if (this.focusMode) {
      this.setFocusMode(false);
      return true;
    }
    if (!this.editor.selection.size) return false;
    this.editor.clearSelection();
    return true;
  }

  setLayersOpen(open: boolean): void {
    this.layersBtn.setAttribute("aria-pressed", String(open));
  }

  setSaveState(text: string, state: string): void {
    if (this.saveState.textContent !== text) this.saveState.textContent = text;
    if (this.saveState.dataset.state !== state) this.saveState.dataset.state = state;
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
    const box = this.textEditor.el;
    ta.addEventListener("input", () => {
      // Rows of a table grow while she types.
      if (ta.dataset.mode === "table") this.positionNoteEditor();
      this.showFormulaTable();
    });
    box.addEventListener("input", () => {
      if (!box.hasAttribute("data-lifted")) this.positionNoteEditor();
      this.showPartStyle();
    });
    document.addEventListener("selectionchange", () => this.showPartStyle());
    ta.addEventListener("paste", e => {
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (this.tables.pasteCells(text) || this.maps.paste(text, this.editingId)) {
        e.preventDefault();
        e.stopPropagation();
      }
    });
    ta.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (this.maps.key(e, this.editingId) || this.tables.key(e, this.editingId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        this.commitNoteEdit();
      }
    });
    box.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        this.commitNoteEdit();
        return;
      }
      // Bold / italic keys from Preferences, as long as they don't type a letter.
      const combo = comboFromEvent(e);
      if (!combo || !(e.ctrlKey || e.metaKey || e.altKey || isFunctionKey(combo))) return;
      const action = actionForCombo(keymap.current, combo);
      if (action === "bold" || action === "italic") {
        e.preventDefault();
        this.toggleTextStyle(action);
      }
    });
    for (const el of [ta, box]) {
      el.addEventListener("blur", () => this.commitNoteEdit());
      el.addEventListener("pointerdown", (e) => e.stopPropagation());
      // Dragging a selected word would drop a copy of it on the board.
      el.addEventListener("dragstart", (e) => e.preventDefault());
    }
  }

  /** Open the inline editor for a sticky note, a text layer or a table's cell (the one at `at`). */
  editNote(id: string, at?: Vec): void {
    if (this.editingId) this.commitNoteEdit();
    const note = this.editor.interactionItems.find((i) => i.id === id);
    if (!note || (note.type !== "note" && note.type !== "text" && note.type !== "table") || this.editor.readOnly) return;
    if (note.type === "text" && note.tex) return this.equations.edit(note);
    if (note.type==="text"&&note.letter) return this.actions.comics("edit",note.id);
    if (isIdea(note)) this.maps.revealForTyping(note);
    this.editingId = id;
    this.field = note.type === "text" ? this.textEditor.el : this.noteEditor;
    if (note.type === "text") {
      this.textEditor.el.ariaPlaceholder = this.isPhone() ? "Type here" : "Type something";
      this.textEditor.show(note);
      this.editor.setEditingNote(id);
      return this.openNoteEditor();
    }
    this.editor.setEditingNote(id);
    this.noteEditor.dataset.mode = note.type;
    if (note.type === "table") {
      this.tables.begin(note, at);
      return this.openNoteEditor();
    }
    this.noteEditor.placeholder = isIdea(note) ? (note.topic.parent ? "New idea" : "Main idea") : "";
    this.noteEditor.setAttribute("aria-label", isIdea(note) ? "Topic text" : "Sticky note text");
    this.noteEditor.value = note.text;
    this.openNoteEditor();
  }

  private openNoteEditor(): void {
    forgetUndo(this.field);
    this.field.hidden = false;
    this.positionNoteEditor();
    this.showFormulaTable();
    // Focus only in response to her own click/tap on the note.
    if (this.field !== this.noteEditor) return this.textEditor.focusEnd();
    this.noteEditor.focus();
    this.noteEditor.setSelectionRange(this.noteEditor.value.length, this.noteEditor.value.length);
  }

  commitNoteEdit(): void {
    const id = this.editingId;
    if (!id) return;
    const written = this.editor.items.find((i) => i.id === id);
    this.finishNoteEdit(id);
    if (written?.type === "note" || written?.type === "text") this.actions.wrote(id, written.text);
  }

  /** Put `dated` in place of `line`, which it starts with, in a note or text box. */
  extendLine(id: string, line: string, dated: string): void {
    const ed = this.editor, item = ed.items.find((i) => i.id === id);
    if (ed.readOnly || this.editingId || (item?.type !== "note" && item?.type !== "text")) return;
    const lines = item.text.split("\n"), row = lines.indexOf(line);
    if (row < 0) return;
    const at = lines.slice(0, row + 1).join("\n").length, words = dated.slice(line.length);
    if (item.type === "note") {
      const text = item.text.slice(0, at) + words + item.text.slice(at);
      if (isIdea(item)) return this.maps.finish(item, text);
      ed.commit(ed.items.map((it) => (it === item ? this.renderer.fitList({ ...item, text }) : it)), "Edit note");
    } else {
      const typed = rewrite(item, insertWords(item, at, words));
      ed.commit(ed.items.map((it) => (it === item ? this.renderer.fitText({ ...typed, w: this.textWidth(item, typed) }) : it)), "Edit text");
    }
  }

  private finishNoteEdit(id: string): void {
    const box = this.typingText && this.editor.items.find((i) => i.id === id);
    const written = box && box.type === "text" ? this.textEditor.apply(box) : null;
    const text = written ? written.text : this.noteEditor.value;
    this.editingId = null;
    this.field.hidden = true;
    this.field.blur();
    this.typingOver();
    const ed = this.editor;
    ed.setEditingNote(null);
    const idx = ed.items.findIndex((i) => i.id === id);
    if (idx < 0) return this.renderer.setDraft(null);
    const note = ed.items[idx];
    if (note.type === "table") return this.tables.save(note);
    // Combine the initial words with the new target and connector in one history step.
    const added = ed.history.peek();
    if ((note.type === "text" || note.type === "note") && !note.text &&
        added?.label === "Connect and continue" && added.after === ed.items &&
        !added.before.some(i => i.id === id)) {
      const connected = ed.items;
      const target = note.type === "text"
        ? this.renderer.fitText({ ...rewrite(note, written!), w: this.textWidth(note, written!) })
        : this.renderer.fitList({ ...note, text });
      if (ed.dropLastStep("Connect and continue", id)) {
        if (!text.trim()) {
          const arrow = connected.find(it => isConnector(it) && it.connector.to === id);
          if (arrow && isConnector(arrow)) ed.commit([...ed.items, { ...arrow, connector: {...arrow.connector,to:undefined} }], "Connect", [arrow.id]);
        } else ed.commit(connected.map(it => it === note ? target : it), "Connect and continue", [id]);
        return;
      }
    }
    if (note.type === "text") {
      // A text layer with nothing left in it is removed, like in a design tool. A new
      // box closed without typing simply disappears, leaving nothing to undo.
      if (!text.trim()) {
        if (!ed.dropLastStep("Add text", id)) ed.commit(ed.items.filter((i) => i.id !== id), "Delete text", []);
        return;
      }
      const fitted = this.renderer.fitText({ ...rewrite(note, written!), w: this.textWidth(note, written!) });
      // Typing into a box that was just added makes one undo step together with adding it.
      if (ed.dropLastStep("Add text", id)) {
        ed.commit([...ed.items, fitted], "Add text", [id]);
        return;
      }
      const sameWords = note.text === text;
      if (sameWords && sameLook(note, fitted)) return;
      const next = ed.items.slice();
      next[idx] = fitted;
      ed.commit(next, sameWords ? "Style text" : "Edit text");
      return;
    }
    if (note.type !== "note" || note.text === text) return;
    if (isIdea(note)) return this.maps.finish(note, text);
    const next = ed.items.slice();
    next[idx] = this.renderer.fitList({ ...note, text });
    ed.commit(next, "Edit note");
  }

  positionNoteEditor(): void {
    const id = this.editingId;
    if (!id) return;
    const note = this.editor.interactionItems.find((i) => i.id === id);
    if (!note || (note.type !== "note" && note.type !== "text" && !(note.type === "table" && this.tables.position(note)))) {
      this.editingId = null;
      this.renderer.setDraft(null);
      this.field.hidden = true;
      this.typingOver();
      this.editor.setEditingNote(null);
      return;
    }
    const v = this.editor.view;
    const tl = worldToScreen(v, note.x, note.y);
    const ta = this.field;
    delete ta.dataset.lifted;
    if (note.type === "table") {
      this.undoTextZoom(ta);
      const mobile = this.isPhone() || this.actions.isMobile();
      if (mobile) this.keepTypingVisible(ta);
      this.tables.showNames(this.contextbar, mobile ? this.typingRoom() : this.chromeInsets());
      return;
    }
    ta.style.left = `${tl.x}px`;
    ta.style.top = `${tl.y}px`;
    ta.style.fontSize = `${note.fontSize * v.zoom}px`;
    // A turned note or text box is typed into at the same turn.
    ta.style.transformOrigin = `${(note.w * v.zoom) / 2}px ${(note.h * v.zoom) / 2}px`;
    ta.style.transform = note.rot ? `rotate(${note.rot}rad)` : "";
    this.undoTextZoom(ta);
    if (note.type === "text") {
      // Same font, size, style, color and wrap width as the text drawn on the board.
      // An empty new box is as wide as its hint.
      const typed = this.textEditor.apply(note);
      ta.style.width = `${this.textWidth(note, typed.text ? typed : { ...note, text: ta.ariaPlaceholder! }) * v.zoom + 1}px`;
      ta.style.height = "";
      ta.style.padding = "0";
      ta.style.color = note.color;
      ta.style.fontFamily = this.actions.fonts.stackFor(note);
      ta.style.lineHeight = String(TEXT_LINE);
      ta.style.fontWeight = note.bold ? "700" : "400";
      ta.style.fontStyle = note.italic ? "italic" : "normal";
      ta.style.textAlign = note.align ?? "left";
      if (!note.letter) {
        // The board places words by the middle of a line and the browser by the font's own height, so they differ by a few pixels.
        const size = note.fontSize * v.zoom, line = size * TEXT_LINE;
        const down = (line - size) / 2 + this.tables.lift(textFont(size, note), line, "top");
        // The box is a pixel wider than its words.
        const aside = note.align === "right" ? -1 : note.align === "center" ? -0.5 : 0;
        ta.style.left = `${tl.x + aside}px`;
        ta.style.top = `${tl.y + down}px`;
        ta.style.transformOrigin = `${(note.w * v.zoom) / 2 - aside}px ${(note.h * v.zoom) / 2 - down}px`;
      }
    } else {
      ta.style.width = `${note.w * v.zoom}px`;
      ta.style.height = `${note.h * v.zoom}px`;
      ta.style.padding = `${notePadding(note) * v.zoom}px`;
      const size = note.fontSize * v.zoom;
      const lift = this.tables.lift(`${size}px ${NOTE_FONT}`, size * TEXT_LINE, "top");
      ta.style.paddingTop = `${Math.max(0, (notePadding(note) + photoSpace(note, notePadding(note))) * v.zoom + lift)}px`;
      ta.style.color = "";
      ta.style.fontFamily = "";
      ta.style.lineHeight = "";
      ta.style.fontWeight = "";
      ta.style.fontStyle = "";
      ta.style.textAlign = "";
    }
    if (this.isPhone() || this.actions.isMobile()) this.keepTypingVisible(ta);
  }

  /** Android makes a text box's letters bigger with its font size setting, but not the ones drawn on the board. */
  private undoTextZoom(ta: HTMLElement): void {
    const wanted = parseFloat(ta.style.fontSize);
    const zoom = parseFloat(getComputedStyle(ta).fontSize) / wanted;
    if (Math.abs(zoom - 1) > 0.01) ta.style.fontSize = `${wanted / zoom}px`;
  }

  /** Where the board was before it moved for a formula, and where it moved to. */
  private moved: { from: View; to: View } | null = null;

  /** On a phone, move the board so that the keyboard doesn't hide the table a formula is about. */
  showFormulaTable(): void {
    if (!this.editingId || this.field !== this.noteEditor || this.noteEditor.dataset.mode !== "table" || !(this.isPhone() || this.actions.isMobile())) return;
    const ed = this.editor;
    // She moved the board herself: leave it.
    if (this.moved && ed.view !== this.moved.to) return;
    const from = this.moved?.from ?? ed.view;
    const { top, left, right, limit } = this.typingRoom();
    // Room for the column letters and row numbers, and the text box's outline.
    const to = this.tables.formulaView(from, { top: top + 18, bottom: limit - 4, left: left + 14, right: window.innerWidth - right - 2 });
    if (to === from && !this.moved) return;
    this.moved = { from, to };
    if (to !== ed.view) ed.setView(to);
  }

  /** Bring back what made way for typing, but after the tap that ended it: a button must not appear under her finger. */
  private typingOver(): void {
    const dock = this.contextbar.classList;
    if (!this.moved && !dock.contains("typing-away")) return;
    setTimeout(() => {
      if (this.editingId) return;
      dock.remove("typing-away");
      this.noteEditor.removeAttribute("data-tight");
      this.moveBack();
    }, 400);
  }

  /** Typing is over: put the board back, unless it was moved since. */
  private moveBack(): void {
    if (!this.moved || this.editingId) return;
    const { from, to } = this.moved;
    this.moved = null;
    if (this.editor.view === to && !this.editor.inTransient) this.editor.setView(from);
  }

  /** What the bars and the keyboard leave free for typing, down to `limit`. */
  private typingRoom() {
    const { top: under, left, bottom, right } = this.chromeInsets();
    let top = under;
    const dock = this.contextbar;
    let compact = window.innerHeight - bottom - top < 52;
    // The status row can give way to a line of writing on very short screens.
    let limit = window.innerHeight - bottom + (compact ? 44 : 0);
    // Above the keyboard of a phone on its side there is no room for the selection's buttons as well.
    const above = !dock.hidden && dock.classList.contains("as-dock") ? dock.getBoundingClientRect().top - 6 : Infinity;
    // A formula needs some rows of its table in view as well.
    const formula = this.field === this.noteEditor && this.noteEditor.dataset.mode === "table" && startsFormula(this.noteEditor.value);
    const away = above - top < (formula ? 140 : 44);
    dock.classList.toggle("typing-away", away);
    dock.classList.toggle("formula", formula);
    if (!away) limit = Math.min(limit, above);
    // The status row goes too then.
    else if (formula) limit = window.innerHeight - 4;
    // A tall keyboard under a phone on its side leaves about 120 pixels: the buttons at the top go as well.
    const tight = formula && away && limit - top < 110;
    this.noteEditor.toggleAttribute("data-tight", tight);
    if (tight) top = 4;
    if (formula && away) compact = limit - top < 52;
    return { top, left, right, limit, compact, formula };
  }

  /** Keep the same input, caret and camera when the keyboard covers the writing. */
  private keepTypingVisible(ta: HTMLElement): void {
    const { top, left, right, limit, compact, formula } = this.typingRoom();
    const rect = ta.getBoundingClientRect();
    if (!compact && rect.top >= top && rect.bottom <= limit && rect.left >= left && rect.right <= window.innerWidth - right) return;
    const room = window.innerWidth - left - right;
    const width = Math.min(480, room);
    // A formula needs one line, and the table under it in view.
    const height = Math.max(44, Math.min(formula ? 44 : 160, limit - top));
    ta.dataset.lifted = compact ? "compact" : "";
    ta.style.transform = "";
    ta.style.left = `${left + (room - width) / 2}px`;
    ta.style.top = `${top + (formula ? 0 : Math.max(0, limit - top - height) / 2)}px`;
    ta.style.width = `${width}px`;
    ta.style.height = `${height}px`;
    ta.style.padding = "8px 12px";
    ta.style.color = "var(--text)";
    ta.style.fontSize = "18px";
    ta.style.lineHeight = "1.3";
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
      color: ed.inkAt(at),
      fontSize,
      ...this.actions.fonts.newTextFont(),
    };
    ed.setTool("lasso");
    ed.commit([...ed.items, captureInPanel(ed.interactionItems, item, at)], "Add text", [item.id]);
    this.editNote(item.id);
  }

  /** A text layer widens as she types a longer line (up to a comfortable width), then wraps. Once it wraps it keeps its width. */
  private textWidth(saved: TextItem, typed: TextItem): number {
    const { w, fontSize } = saved;
    if (this.renderer.measureWidth(saved.text, fontSize, Infinity, saved) > w + fontSize * 0.2) return w;
    return Math.max(w, this.renderer.measureWidth(typed.text, fontSize, Math.max(w, 560 / this.editor.view.zoom), typed));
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
    this.tooltip.innerHTML = `<span>${escapeHtml(t.dataset.tip ?? "")}</span>${key ? `<kbd>${escapeHtml(key)}</kbd>` : ""}`;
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
    return this.choose(title, body, [
      { label: "Cancel", value: false, kind: "secondary" },
      { label: okLabel, value: true, kind: "primary" },
    ]).then((v) => v === true);
  }

  /**
   * A question with its own buttons (left to right as given). Resolves with the
   * value of the button she pressed, or null when she closed it with Esc.
   */
  choose<T>(title: string, body: string, options: { label: string; value: T; kind: "primary" | "secondary" | "danger" }[]): Promise<T | null> {
    return new Promise((resolve) => {
      let answered = false;
      this.openDialog((root, close) => {
        root.innerHTML = `<h2></h2><p></p>`;
        root.querySelector("h2")!.textContent = title;
        root.querySelector("p")!.textContent = body;
        const actions = document.createElement("div");
        actions.className = "actions";
        for (const o of options) {
          const b = document.createElement("button");
          b.className = o.kind === "danger" ? "primary danger" : o.kind;
          b.textContent = o.label;
          b.onclick = () => {
            answered = true;
            close();
            resolve(o.value);
          };
          actions.append(b);
        }
        root.append(actions);
      });
      // Closing with Esc counts as Cancel. A dialog that was open before this one
      // (Recent boards, for example) fires its own late "close" event while this
      // one is showing; that one is ignored.
      const onClose = () => {
        if (this.dialog.open) return;
        this.dialog.removeEventListener("close", onClose);
        if (!answered) resolve(null);
      };
      this.dialog.addEventListener("close", onClose);
    });
  }

  /** Ask for a short text (a name). Resolves with it trimmed, or null when cancelled or left empty. */
  askText(title: string, label: string, initial: string, okLabel: string, maxLength = 60): Promise<string | null> {
    return new Promise((resolve) => {
      let answered = false;
      this.openDialog((root, close) => {
        root.innerHTML = `<h2></h2><label class="ask-label"><span></span><input type="text" class="ask-input" /></label>`;
        root.querySelector("h2")!.textContent = title;
        root.querySelector("label span")!.textContent = label;
        const input = root.querySelector<HTMLInputElement>("input")!;
        input.value = initial;
        input.maxLength = maxLength;
        const actions = document.createElement("div");
        actions.className = "actions";
        const cancel = document.createElement("button");
        cancel.className = "secondary";
        cancel.textContent = "Cancel";
        const ok = document.createElement("button");
        ok.className = "primary";
        ok.textContent = okLabel;
        const done = (v: string | null) => {
          answered = true;
          close();
          resolve(v && v.trim() ? v.trim() : null);
        };
        cancel.onclick = () => done(null);
        ok.onclick = () => done(input.value);
        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            done(input.value);
          }
        });
        actions.append(cancel, ok);
        root.append(actions);
        setTimeout(() => {
          input.focus();
          input.select();
        }, 0);
      });
      const onClose = () => {
        if (this.dialog.open) return;
        this.dialog.removeEventListener("close", onClose);
        if (!answered) resolve(null);
      };
      this.dialog.addEventListener("close", onClose);
    });
  }
}
