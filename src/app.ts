import { cleanBrush, currentBrush, cleanBrushSizes, cleanMyBrushes, type TipBrush } from "./model/brushes";
import { Connected } from "./ui/connected";
import { boardTitle, expectedCode, handoffCopy } from "./model/handoff";
import { confirmStored } from "./editor/handoff";
import { openHandoff, type PickedCopy } from "./ui/handoff";
import { sectionDocument, type SectionPlan } from "./model/section";
import { itemsBBox } from "./model/geometry";
import { reviewSection } from "./ui/section-review";
import { placeSection } from "./ui/place-section";
import { archiveName, planRestore, type ArchiveManifest } from "./model/archive";
import { backupDue, mergeSettings, REMIND_AGAIN, type ArchiveExtras } from "./model/archive-extras";
import { nextUpdateCheck } from "./model/update-schedule";
import {
  gatherArchive, inspectArchive, restoreScripts, restoreStuff, storeArchive, unpackSettingsFiles, wrongDoor,
  type ArchiveRow,
} from "./editor/archive";
import { openBackupAll, openRestoreAll } from "./ui/archive";
import { boardLabels, type Labels } from "./model/library";
import { changeFolder, cleanFolders, folderNames, matchFolder, setLabel } from "./model/directory";
import { BoardsPanel } from "./ui/boards-panel";
import { portableItem } from "./model/portable";
import { openIdeas } from "./ui/ideas";
import { openBrainDump } from "./ui/brain-dump";
import { openPracticeCopy } from "./ui/practice-copy";
import { openAcademy } from "./ui/academy";
import { openAids } from "./ui/aids";
import {openPoses,setupSketch} from "./ui/poses";
import {openComics,type Page as ComicsPage} from "./ui/comics";
import { shelf } from "./platform/comics";
import { sumSamples as sumSigns } from "./platform/sum-samples";
import { wordCorrections } from "./platform/word-corrections";
import { parseClip } from "./model/paste";
import { onEquationsReady } from "./render/equation";
import {editLetter,tailHandle} from "./ui/lettering";
import { studio, type StudioMode } from "./ui/panels";
import { Recording } from "./editor/recording";
import { MiniMap } from "./ui/minimap";
import { recordBadge, showReplay } from "./ui/replay";
import { AssetStore, digestHex } from "./editor/assets";
import { FontStore } from "./editor/fonts";
import { CLASSIC, type FontEntry } from "./model/fonts";
import { addFontFiles, pickFontFiles } from "./ui/fonts";
import { makeHandwriting } from "./ui/handwriting";
import videoLicense from "../node_modules/mediabunny/LICENSE?raw";
import roughLicense from "../node_modules/roughjs/LICENSE?raw";
import clippingLicense from "../node_modules/polygon-clipping/LICENSE.md?raw";
import mathjaxLicense from "../node_modules/mathjax-full/LICENSE?raw";
import sumSamples from "./assets/sums/CREDIT.txt?raw";
import lzLicense from "../node_modules/lz-string/LICENSE?raw";
import fontLicenses from "./assets/fonts/OFL.txt?raw";
import { Autosaver, type SaveStatus } from "./editor/autosave";
import { Editor, PEN_COLORS, PEN_WIDTHS, type Tool } from "./editor/editor";
import { InputController } from "./editor/input";
import { referencedAssets } from "./model/assets";
import { createDocument, DocumentError, parseDocument, sanitizeOpacity, serializeDocument } from "./model/document";
import { withoutCaches, type HistoryState } from "./model/history";
import {
  MAIN_BOARD,
  MAX_TABS,
  addFound,
  addTab,
  backupBoard,
  cleanName,
  closeTab,
  defaultTabs,
  neighborTab,
  newBoardId,
  parseTabs,
  recentlyClosed,
  recoverTabs,
  renameTab,
  reopenTab,
  serializeTabs,
  setActive,
  setAway,
  setThumb,
  tabById,
  uniqueName,
  type TabList,
} from "./model/tabs";
import { TEMPLATES, buildTemplate, templateById, type TemplateId } from "./model/templates";
import { fitView } from "./editor/camera";
import { NIGHT, inkFor } from "./model/night";
import { paperColor } from "./render/renderer";
import { theme } from "./ui/theme";
import { TabStrip, openTemplatePicker } from "./ui/tabs";
import { gatherTabs, orderTabs, stepTab } from "./model/tab-groups";
import {
  DEFAULT_HIGHLIGHTER_COLOR,
  DEFAULT_NOTE_COLOR,
  WHITEY_PALETTE,
  clonePalette,
  defaultPalettes,
  isDefaultPalettes,
  normalizeHex,
  sanitizeActivePalette,
  sanitizePalettes,
  type Palette,
} from "./model/palettes";
import { colors } from "./ui/colors";
import { addRecent, folderOf, removeRecent, sanitizeRecent, timeAgo, RECENT_LIMIT, type RecentFile } from "./model/recent";
import { backupReason, compareSummaries, describeSummary, summarizeItems } from "./model/summary";
import { DEFAULT_LOOK, isHidden, type BBox, type BoardLook, type Item, type Vec, type View, type WhiteyDocument } from "./model/types";
import { sanitizeFavorites } from "./model/pens";
import { sanitizeSteady } from "./model/steady";
import type { BoardFileRef, FileToOpen, PickedArchive, Platform, Settings, UpdateInfo } from "./platform/platform";
import { Renderer, setHandwriting, setTextFamilies } from "./render/renderer";
import { LinkController } from "./ui/links";
import { importPdf } from "./ui/pdf-import";
import { chooseParts, showLost } from "./ui/excalidraw";
import { importDrawing, nameOf } from "./editor/excalidraw-import";
import { readExcalidraw, type Drawing } from "./model/excalidraw";
import { ClipboardController } from "./ui/clipboard";
import { offerInkGesture } from "./ui/ink-gesture";
import { offerContinuation } from "./ui/continue-end";
import { startFrameFocus } from "./ui/frame-focus";
import { PageReview } from "./ui/page-review";
import { openExportDialog } from "./ui/export";
import { FindBar } from "./ui/find";
import { Reminders } from "./ui/reminders";
import { dayFirst, dayName } from "./ui/date-words";
import { boardDates, startOfDay, withDay } from "./model/dates";
import { inDoneColumn } from "./model/task-board";
import { hasHabits } from "./model/habits";
import { habits } from "./platform/habits";
import { InkIndex } from "./editor/ink-index";
import { previewCanvas, thumbnailDataUrl, thumbnailInSteps } from "./ui/preview";
import { ICONS, LOGO } from "./ui/icons";
import { LayersPanel } from "./ui/layers";
import { Manual, topicsFor } from "./ui/manual";
import { installShortcuts } from "./ui/shortcuts";
import { keymap } from "./ui/keymap";
import { buildPreferences, type PrefsSection } from "./ui/preferences";
import { defaultToolbar, sanitizeToolbar, toolbarSettings, type ToolbarLayout } from "./model/toolbar";
import { sanitizeKeyOverrides, type KeyOverrides } from "./model/keybinds";
import { autosaveTiming, sanitizeAutosave, sanitizeBackupMinutes, sanitizeTheme, sanitizeWheel, type AutosaveMode, type BackupMinutes, type ThemeMode, type WheelMode } from "./model/prefs";
import { Tour, tourStepsFor } from "./ui/tour";
import { penControls } from "./model/pen-controls";
import { QuickMenu } from "./ui/quick-menu";
import { Presenter } from "./ui/present";
import { viewForSpot } from "./model/spots";
import { WhiteyUI, type AppActions } from "./ui/ui";
import { parseChangelog } from "./model/changelog";
import changelog from "../CHANGELOG.md?raw";

const UPDATE_FIRST_CHECK_MS = 20_000;
/** Wait this long after start before checking for a handwriting recognizer. */
const INK_START_MS = 2_500;
const UPDATE_ONLINE_MS = 5_000;
/** Look whether a backup is due once she has settled in. */
const BACKUP_REMINDER_MS = 60_000;
/** What to say after Whitey starts again by itself (session storage). */
const AFTER_RELOAD = "whitey.after-reload";
/** The update pop-up waits for this long without a tap or key press. */
const UPDATE_POPUP_IDLE_MS = 2500;

/** Release notes (the CHANGELOG section) as a short list: "- " lines become bullets. */
function releaseNotes(text: string): HTMLElement {
  const box = document.createElement("div");
  box.className = "notes";
  const lines = text.trim().split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) {
    box.textContent = "No release notes were provided.";
    return box;
  }
  let list: HTMLUListElement | null = null;
  for (const line of lines) {
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      list ??= box.appendChild(document.createElement("ul"));
      const li = document.createElement("li");
      li.textContent = bullet[1];
      list.append(li);
    } else {
      list = null;
      const p = document.createElement("p");
      p.textContent = line.replace(/^#+\s*/, "");
      box.append(p);
    }
  }
  return box;
}

/** "Today, 9:14 PM", "Yesterday, 8:02 AM" or "Thu, 3 Dec, 9:14 PM". */
function friendlyTime(ms: number, now = new Date()): string {
  const d = new Date(ms);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return `Today, ${time}`;
  if (diff === 1) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" })}, ${time}`;
}

/** A tab that is not on screen, as she left it this run. */
interface BoardSession {
  history: HistoryState;
  /** When she left it (ms since epoch). */
  leftAt: number;
  asleep?: true;
  /** The board as JSON when it had changes not saved yet (she saves only when asked). */
  unsaved: string | null;
  /** Changed since its last backup copy. */
  changed: boolean;
}

/** A tab she left this long ago sleeps: everything worked out for drawing its board is let go (D125). */
const SLEEP_AFTER_MS = 5 * 60 * 1000;
const SLEEP_CHECK_MS = 60 * 1000;

/** Wires the editor, renderer, UI, persistence and OS integration together. */
export class WhiteyApp implements AppActions {
  readonly editor = new Editor();
  readonly renderer: Renderer;
  readonly ui: WhiteyUI;
  readonly input: InputController;
  private settings!: Settings;
  private doc: WhiteyDocument = createDocument();
  private autosaver: Autosaver;
  /** Open boards (tabs), which one is on screen, and Recently closed (tabs.json). */
  private tabs: TabList = defaultTabs();
  /** What she did in the other tabs this run: their Undo steps, and changes not saved yet. */
  private sessions = new Map<string, BoardSession>();
  /** Boards already put on screen this run (each gets one "session-start" backup). */
  private visited = new Set<string>();
  /** A tab switch, new board or close is under way; others wait their turn. */
  private switching = false;
  private tabsSaving = Promise.resolve(true);
  /** Never replace an unreadable tab index with the temporary default list. */
  private tabsUnavailable = false;
  private lastUnsaved = false;
  readonly tabStrip: TabStrip;
  readonly boardsPanel: BoardsPanel;
  private pendingUpdate: UpdateInfo | null = null;
  private checkingUpdate = false;
  private installingUpdate = false;
  /** Versions already announced with the pop-up in this session ("Update later" lasts until the next start). */
  private announced = new Set<string>();
  private windowFocused = document.hasFocus();
  private minimized = false;
  private lastInputAt = 0;
  private settingsTimer: ReturnType<typeof setTimeout> | null = null;
  /** "Open Whitey when Windows starts", as Windows reports it. */
  private autostart = false;
  readonly tour: Tour;
  readonly manual: Manual;
  readonly layers: LayersPanel;
  readonly assets: AssetStore;
  readonly fonts: FontStore;
  readonly clipboard: ClipboardController;
  /** Link cards: titles and pictures from the web, and opening links. */
  readonly links: LinkController;
  private readonly pageReview: PageReview;
  readonly connected: Connected;
  readonly find: FindBar;
  readonly reminders: Reminders;
  /** Reads handwriting in the background so Find can search it. */
  readonly ink: InkIndex;
  readonly presenter: Presenter;
  readonly quick: QuickMenu;
  readonly miniMap: MiniMap;
  readonly recording: Recording;
  private openingReplay = false;

  constructor(private readonly platform: Platform) {
    // Settings and the tab list can take time on disk. There is no editable
    // document until the first board and any required backup are ready.
    this.editor.readOnly = true;
    const board = document.getElementById("board") as HTMLCanvasElement;
    const overlay = document.getElementById("overlay") as HTMLCanvasElement;
    this.assets = new AssetStore(platform);
    this.fonts = new FontStore(platform);
    // Text boxes draw in their font once it has loaded (Classic until then, or when it is missing).
    setTextFamilies((t) => this.fonts.stackFor(t));
    setHandwriting((t) => this.fonts.handOf(t));
    this.renderer = new Renderer(this.editor, board, overlay, this.assets);
    this.editor.toneOf = (picture) => this.renderer.toneOf(picture);
    this.links = new LinkController(this.editor, this.assets, platform, {
      toast: (text, ms) => this.ui.toast(text, ms),
      onToolChanged: () => this.onToolPrefsChanged(),
    });
    this.ui = new WhiteyUI(this.editor, this.renderer, this, this.assets);
    this.pageReview = new PageReview(this.comicDeps(), () => this.connected.dismissPin());
    tailHandle(this.comicDeps());
    setupSketch(this.comicDeps(),()=>this.poses());
    this.miniMap = new MiniMap(this.editor, this.renderer, () => this.ui.frameOverview(), id => this.ui.visitFrame(id));
    this.assets.onLoaded(() => this.miniMap.refresh());
    this.recording = new Recording(this.editor, platform, message => {
      document.documentElement.toggleAttribute("data-recording", this.recording.running);
      if (message) this.ui.toast(message, 5000);
    });
    recordBadge(() => this.openReplay());
    this.quick = new QuickMenu(this.editor, this.ui, () => this.onToolPrefsChanged(), () => this.openPreferences("pen"));
    this.input = new InputController(this.editor, this.renderer, document.getElementById("stage")!, {
      edgeHint: side => this.ui.edges.hint(side),
      tuck: (card,side) => this.ui.edges.tuck(card,side),
      drew: id => {
        this.ui.penCells.drew(id);
        this.ui.penSums.drew(id);
      },
      offerInkGesture: id => offerInkGesture(this.ui, this.editor, id),
      offerContinuation: id => offerContinuation(this.ui, this.editor, id, () => this.fonts.newTextFont()),
      editNote: (id, at) => this.ui.editNote(id, at),
      editCellAt: (at) => this.ui.tables.tap(at),
      commitNoteEdit: () => this.ui.commitNoteEdit(),
      addText: (at) => this.ui.addText(at),
      placePicture: (at) => {
        if (!this.editor.readOnly) this.clipboard.pickPictures(at);
      },
      penSeen: () => this.onPenSeen(),
      point: (phase, x, y) => this.presenter.effects.point(phase, x, y),
      quick: (x, y) => this.quick.open(x, y),
      penAction: action => this.quick.run(action),
      pickColor: (at, sx, sy) => this.ui.altPick(at, sx, sy),
      editPose: id=>this.poses(id),
      editShape: shape=>this.ui.editShape(shape),
      openLink: (url) => void this.links.open(url),
      jumpTo: id => this.ui.followBoardLink(id),
      focusFrame: id => this.focusFrame(id),
      toast: message => this.ui.toast(message),
    });
    this.ui.input = this.input;
    // The pen comes first: GIFs wait while something is drawn or moved.
    this.renderer.gifs.busy = () => this.input.busy || this.minimized;
    this.platform.onMinimized?.((minimized) => (this.minimized = minimized));
    this.editor.onFocusBlocked = () => this.ui.toast("Tap Done to edit outside this frame.");
    this.tabStrip = new TabStrip(this.ui, {
      tabs: () => this.tabs,
      switchTo: (id) => void this.switchTab(id),
      newBoard: () => void this.newBoard(),
      close: (id) => void this.closeTab(id),
      rename: (id, name) => this.renameTab(id, name),
      arrange: (order, moved) => {
        this.tabs = orderTabs(this.tabs, order);
        if (moved && moved.folder !== this.folderOf(moved.id)) this.setLabels(setLabel(this.settings.boardLabels ?? {}, moved.id, { folder: moved.folder }));
        else this.afterTabsChanged();
        void this.saveTabList();
      },
      step: (id, dir) => {
        this.tabs = stepTab(this.tabs, id, dir, (t) => this.folderOf(t));
        void this.saveTabList();
        this.afterTabsChanged();
      },
      reopen: (id) => void this.reopenTab(id),
      unsaved: (id) => this.isUnsaved(id),
      folderOf: (id) => this.folderOf(id),
      folders: () => folderNames(boardLabels(this.tabs, this.settings.boardLabels), cleanFolders(this.settings.boardFolders)),
      setFolder: (id, folder) => this.setLabels(setLabel(this.settings.boardLabels ?? {}, id, { folder: folder && this.matchFolder(folder) })),
      renameFolder: (from, to) => {
        const next = this.matchFolder(to);
        // Changing only the capitals is a rename too.
        this.renameFolder(from, next.toLocaleLowerCase() === from.toLocaleLowerCase() ? to : next);
      },
      isFolded: (folder) => !!this.settings.boardsPanel?.foldedTabs?.includes(folder),
      setFolded: (folder, on) => {
        this.foldTabs(folder, on);
        this.tabStrip.render();
      },
      closeGroup: (folder) => void this.closeGroup(folder),
      ungroup: (folder) => {
        let labels = this.settings.boardLabels ?? {};
        for (const { id } of this.tabs.tabs) if (this.folderOf(id) === folder) labels = setLabel(labels, id, { folder: "" });
        this.setLabels(labels);
      },
      onSide: () => !!this.settings.sideTabs,
      setSide: (on) => this.setSideTabs(on),
      toggleBoards: () => this.toggleBoards(),
    });
    this.boardsPanel = new BoardsPanel(this.ui, {
      tabs: () => this.tabs,
      labels: () => boardLabels(this.tabs, this.settings.boardLabels),
      folders: () => cleanFolders(this.settings.boardFolders),
      expanded: () => this.settings.boardsPanel?.expanded ?? [],
      setExpanded: (expanded) => {
        this.settings.boardsPanel = { ...this.settings.boardsPanel, expanded };
        this.scheduleSettingsSave();
      },
      show: (id) => void (tabById(this.tabs, id) ? this.switchTab(id) : this.reopenTab(id)),
      newBoard: () => void this.newBoard(),
      close: (id) => void this.closeTab(id),
      rename: (id, name) => this.renameTab(id, name),
      star: (id, on) => this.setLabels(setLabel(this.settings.boardLabels ?? {}, id, { star: on })),
      move: (id, folder) => this.setLabels(setLabel(this.settings.boardLabels ?? {}, id, { folder })),
      addFolder: (name) => this.setLabels(this.settings.boardLabels ?? {}, [...cleanFolders(this.settings.boardFolders), name]),
      changeFolder: (from, to) => this.renameFolder(from, to),
      putAway: (id, away) => {
        this.tabs = setAway(this.tabs, id, away);
        void this.saveTabList();
        this.afterTabsChanged();
      },
      unsaved: (id) => this.isUnsaved(id),
      thumb: (id) => this.listThumb(id),
      drawThumb: (id) => this.closedBoardThumb(id),
      onVisibilityChange: (open) => {
        document.documentElement.toggleAttribute("data-boards", open);
        this.tabStrip.setBoardsOpen(open);
        this.settings.boardsPanel = { ...this.settings.boardsPanel, open };
        this.scheduleSettingsSave();
      },
    });
    this.ui.boardsBtn = this.tabStrip.boardsBtn;
    this.ui.renderToolbar();
    this.autosaver = new Autosaver(platform, () => this.serialize(), (s, err) => this.onSaveStatus(s, err));
    this.autosaver.enabled = false;
    const layer = document.getElementById("guide-layer")!;
    this.tour = new Tour(
      this.editor,
      layer,
      () => {
        this.settings.tourDone = true;
        void this.saveSettingsNow();
      },
      tourStepsFor(platform.mobile),
    );
    this.manual = new Manual(
      this.editor,
      layer,
      {
      replayTour: () => this.startTour(),
      showBackups: () => void this.showBackups(),
      backupAll: () => this.backupAll(),
      checkForUpdates: () => void this.checkForUpdates(true),
      togglePin: () => this.togglePin(),
      openLayers: () => {
        if (!this.layers.open) this.layers.show();
      },
      openFind: () => this.openFind(),
      showRecent: () => this.showRecent(),
      exportBoard: () => this.exportBoard(),
      showSpots: () => this.ui.showSpotsMenu(),
      openReplay: () => this.openReplay(),
      openReader: () => this.studio("reader"),
      openComics: (page) => this.comics(page ?? "draw"),
      openPoses: () => this.poses(),
      openAcademy: () => this.academy(),
      openAids: () => this.guides(),
      toggleMiniMap: () => this.toggleMiniMap(),
      addLink: () => void this.ui.askForLink(),
      present: () => this.presenter.start(),
      showBackground: () => this.ui.showBackgroundMenu(),
      showPens: () => this.ui.showPenMenu(),
      openPreferences: (section) => this.openPreferences(section),
      customizeToolbar: () => this.ui.startCustomize(),
      toggleFocus: () => this.ui.toggleFocusMode(),
      newBoard: () => void this.newBoard(),
      },
      topicsFor(platform.mobile, platform.linux),
    );
    this.layers = new LayersPanel(this.editor, this.renderer, {
      onShow: () => {
        if (this.tour.active) this.tour.end(false);
        this.manual.close();
        this.ui.closePopover();
      },
      onVisibilityChange: (open) => this.ui.setLayersOpen(open),
      toast: (text) => this.ui.toast(text),
    });
    this.assets.onLoaded((name) => {
      this.layers.refreshThumbnails(name);
      // A board's pictures load one by one; its own little picture is drawn again once they settle.
      if (this.boardsPanel.showing && referencedAssets(this.editor.items).includes(name)) this.pictureSoon();
    });
    this.renderer.onPicturesLost = () => this.layers.refreshAllThumbnails();
    this.fonts.onChange(() => {
      this.renderer.fontsChanged();
      this.layers.refreshTextThumbnails();
      if (!this.ui.isEditingNote) this.ui.refreshContextbar();
    });
    onEquationsReady(() => {
      this.renderer.fontsChanged();
      this.layers.refreshTextThumbnails();
    });
    this.fonts.persist = () => {
      this.settings.fonts = this.fonts.library.length ? this.fonts.library.map((f) => ({ ...f })) : undefined;
      this.settings.textFont = this.fonts.defaultFont === CLASSIC ? undefined : this.fonts.defaultFont;
      this.scheduleSettingsSave();
    };
    this.ink = new InkIndex(this.platform, this.editor);
    this.connected = new Connected(this.editor, this.ui, this.renderer, this.assets, {
      fonts: this.fonts,
      tabs: () => this.tabs,
      busy: () => this.switching || this.editor.presenting,
      activate: id => this.switchTab(id),
      reopen: id => this.reopenTab(id),
      readings: () => this.ink.readings(),
      load: async id => {
        if (!tabById(this.tabs, id)) throw Error("Board closed");
        if (id === this.tabs.active) return this.editor;
        const json = this.sessions.get(id)?.unsaved ?? (await this.platform.loadWorkspace(id)).main;
        if (!json) throw Error("Board unavailable");
        const { items, spots = [], look = DEFAULT_LOOK } = parseDocument(json).doc;
        return { items, spots, look };
      },
    });
    this.reminders = new Reminders(this.ui, {
      board: () => this.tabs.active,
      boardName: (id) => [...this.tabs.tabs, ...this.tabs.closed].find((t) => t.id === id)?.name ?? "a deleted board",
      canVisit: (board) => !!tabById(this.tabs, board) || !this.tabs.closed.some((t) => t.id === board) || !this.tabsFull(),
      visit: (board, item) => void this.connected.goTo(board, item),
      idle: () => !this.switching && !this.input.busy && !this.ui.isEditingNote && !this.ui.dialog.open && !this.tour.active
        && !this.presenter.active && performance.now() - this.lastInputAt > UPDATE_POPUP_IDLE_MS,
      away: () => !this.windowFocused || document.visibilityState === "hidden",
      notify: () => void this.platform.notifyReminder(),
      changed: () => this.find.remindersChanged(),
    });
    this.find = new FindBar(
      this.editor,
      layer,
      {
        onOpen: () => {
          this.pageReview.dismiss();
          if (this.tour.active) this.tour.end(false);
          this.manual.close();
          this.ui.closePopover();
        },
        openBoards: (q, tasks) => this.connected.open(q, tasks),
        insets: () => this.ui.chromeInsets(),
      },
      this.ink,
      this.reminders,
    );
    this.presenter = new Presenter(this.editor, {
      cancelInput: () => this.input.cancel(),
      clearPanels: () => {
        this.editor.leaveFrameFocus();
        this.pageReview.dismiss();
        this.input.cancel();
        if (this.tour.active) this.tour.end(false);
        this.manual.close();
        this.layers.close();
        this.find.close();
        this.ui.closePopover();
        this.ui.commitNoteEdit();
      },
      setFullscreen: (on) =>
        void this.platform.setFullscreen(on).catch((err) => console.warn("full screen not available", err)),
    });
    this.ui.spotsHooks = {
      drawSpot: (canvas, spot, w, h) => {
        const ed = this.editor;
        const v = viewForSpot(spot, ed.viewportW, ed.viewportH);
        this.renderer.drawRegion(canvas, { minX: v.x, minY: v.y, maxX: v.x + ed.viewportW / v.zoom, maxY: v.y + ed.viewportH / v.zoom }, w, h);
      },
      present: () => this.presenter.start(),
    };
    window.addEventListener("focus", () => (this.windowFocused = true));
    window.addEventListener("blur", () => (this.windowFocused = false));
    const touched = () => (this.lastInputAt = performance.now());
    window.addEventListener("pointerdown", touched, true);
    window.addEventListener("keydown", touched, true);
    this.clipboard = new ClipboardController(this.editor, this.renderer, this.assets, document.getElementById("stage")!, {
      board: () => this.tabs.active,
      blocked: () => this.switching || this.editor.presenting || this.ui.isEditingNote || this.ui.dialog.open,
      toast: (text, ms) => this.ui.toast(text, ms),
      onToolChanged: () => this.onToolPrefsChanged(),
      newTextFont: () => this.fonts.newTextFont(),
      addFontFiles: (files) => void addFontFiles(this.fonts, files, (t, ms) => this.ui.toast(t, ms)),
      pasteOutline: text => this.ui.maps.paste(text) || this.ui.tables.paste(text, this.ui.screenCenter()),
      pastePdf: (file, at) => this.openPdf(file, at),
      pasteLink: (url, at) => void this.links.addCard(url, at),
      openExcalidraw: (file) => void file.text().then((text) => this.openExcalidraw({ path: "", name: file.name }, text)),
    });
  }

  async start(): Promise<void> {
    // public/theme.js already set the theme: no light paper while the board loads.
    if (document.documentElement.dataset.theme === "dark") this.editor.look = { ...DEFAULT_LOOK, paper: "night" };
    const resize = () => this.renderer.resize(window.innerWidth, window.innerHeight);
    window.addEventListener("resize", resize);
    resize();
    this.platform.onHardwareBack?.(() => {
      if (!this.ui.back()) this.platform.leaveApp?.();
    });

    this.settings = await this.platform.loadSettings();
    this.settings.recent = sanitizeRecent(this.settings.recent);
    this.syncBoardGrants();
    this.fonts.restore(this.settings.fonts, this.settings.textFont);
    this.applyToolSettings();
    this.applySavedPrefs();
    this.input.fingerDraws = this.settings.fingerDraws ?? true;
    if (this.settings.alwaysOnTop && !this.platform.mobile) await this.applyPin(true, false);
    if (this.platform.canAutostart())
      this.autostart = await this.platform.isAutostartEnabled().catch((err) => {
        console.warn("could not read the startup setting", err);
        return false;
      });

    setInterval(() => this.sleepTabs(), SLEEP_CHECK_MS);
    await this.loadTabList();
    await this.findLostBoards();
    await this.loadBoard(this.tabs.active);
    this.afterTabsChanged();
    if (this.settings.boardsPanel?.open && !this.ui.isPhone()) this.boardsPanel.show();

    this.editor.onChange((kinds) => {
      // A board coming on screen (start, another tab) is not a change she made.
      if (kinds.has("load")) return;
      if (kinds.has("items") || kinds.has("board")) {
        this.autosaver.markDirty(true);
        this.pictureSoon();
      }
      else if (kinds.has("view")) this.autosaver.markDirty(false);
    });
    installShortcuts(this.editor, this.input, this.ui, this);
    this.platform.onCloseRequested(() => this.prepareClose());
    // Saving when the window is hidden protects against power loss while minimized.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void this.flushAll();
    });

    // First time: a short, skippable tour. Not shown over a read-only or broken board.
    if (!this.settings.tourDone && !this.editor.readOnly) setTimeout(() => {
      // A fast drop or a board action during startup takes priority over the welcome tour.
      if (this.ui.dialog.open || this.ui.isEditingNote || this.presenter.active || this.editor.readOnly) return;
      this.startTour();
    }, 500);

    // Handwriting for Find: ask the device once things have settled, then read in the background.
    setTimeout(() => void this.ink.start(), INK_START_MS);

    // Automatic checks follow Preferences > Look for updates by itself (read each time).
    if (this.platform.canAutoUpdate()) {
      this.scheduleUpdateCheck(UPDATE_FIRST_CHECK_MS);
      // Back online after a failed check: look again once the connection has settled.
      window.addEventListener("online", () => {
        if (this.failedUpdateChecks) this.scheduleUpdateCheck(UPDATE_ONLINE_MS);
      });
    }
    setTimeout(() => void this.suggestBackup(), BACKUP_REMINDER_MS);
    this.reminders.start();
    this.platform.onFilesToOpen?.((files) => {
      for (const file of files) this.filesToOpen = this.filesToOpen.then(() => this.openFromSystem(file));
    });
    const message = sessionStorage.getItem(AFTER_RELOAD);
    if (message) {
      sessionStorage.removeItem(AFTER_RELOAD);
      this.ui.toast(message, 6000);
    }
  }

  // ------------------------------------------------------------- persistence

  private serialize(): string {
    const ed = this.editor;
    this.doc = { ...this.doc, items: ed.items as WhiteyDocument["items"], view: ed.documentView, look: { ...ed.look }, spots: [...ed.spots] };
    return serializeDocument(this.doc);
  }

  // -------------------------------------------------------------- tabs

  /**
   * The tab list (tabs.json). The first time (an update from before tabs) her
   * board is backed up and becomes tab 1, "My board". A lost or damaged list is
   * rebuilt from the board files on disk, so no board goes missing.
   */
  private async loadTabList(): Promise<void> {
    let json: string | null;
    let files;
    try {
      json = await this.platform.loadTabs();
      const parsed = parseTabs(json);
      if (parsed) {
        this.tabs = parsed;
        return;
      }
      // A directory we cannot read must never become an empty tab list.
      files = await this.platform.listBoards();
    } catch (err) {
      console.error("could not read the tab list", err);
      this.tabsUnavailable = true;
      return;
    }
    if (json === null && files.every((f) => f.id === MAIN_BOARD)) {
      // First start with tabs: keep a copy of her board as it was, then it is tab 1.
      const main = files.length ? await this.platform.loadWorkspace(MAIN_BOARD).catch(() => null) : null;
      const before = main?.main ?? main?.previous;
      if (before) await this.autosaver.snapshot("before-tabs", before, MAIN_BOARD);
      this.tabs = defaultTabs();
    } else {
      this.tabs = recoverTabs(files);
      if (json !== null) this.ui.toast("The list of tabs could not be read, so Whitey opened every board it found.", 6000);
    }
    await this.saveTabList();
  }

  /** Boards that no list knows, such as tabs closed long ago in an older version, wait under Put away. */
  private async findLostBoards(): Promise<void> {
    if (this.tabsUnavailable) return;
    try {
      const next = addFound(this.tabs, await this.platform.listBoards());
      if (next === this.tabs) return;
      this.tabs = next;
      await this.saveTabList();
    } catch (err) {
      console.warn("could not look for older boards", err);
    }
  }

  /** Write tabs.json (one write at a time, newest list last). */
  private saveTabList(): Promise<boolean> {
    if (this.tabsUnavailable) return Promise.resolve(false);
    const json = serializeTabs(this.tabs);
    this.tabsSaving = this.tabsSaving.then(async () => {
      try {
        await this.platform.saveTabs(json);
        return true;
      } catch (err) {
        console.error("could not save the tab list", err);
        return false;
      }
    });
    return this.tabsSaving;
  }

  /** A small picture of the board on screen (tab thumbnails, the phone's Boards sheet). */
  private boardThumb(): string | undefined {
    return thumbnailDataUrl(this.renderer, this.editor.items, 240, 160, paperColor(this.editor.look));
  }

  /** The picture of the board on screen in the Boards list, and what it shows. */
  private livePicture: { id: string; items: readonly Item[]; look: unknown; url: string | undefined } | null = null;
  private pictureTimer: ReturnType<typeof setTimeout> | undefined;
  private pictureRun = 0;

  /** The last picture right away; a newer one follows when the board has changed. */
  private listThumb(id: string): string | undefined {
    const tab = tabById(this.tabs, id) ?? this.tabs.closed.find((c) => c.id === id);
    if (id !== this.tabs.active) return tab?.thumb;
    const live = this.livePicture?.id === id ? this.livePicture : null;
    if (live?.items !== this.editor.items || live.look !== this.editor.look) this.pictureSoon(100);
    return live ? live.url : tab?.thumb;
  }

  /** With the Boards list on screen, the picture of the board follows a moment after she stops drawing. */
  private pictureSoon(wait = 800): void {
    clearTimeout(this.pictureTimer);
    const run = ++this.pictureRun;
    this.pictureTimer = setTimeout(async () => {
      if (!this.boardsPanel.showing || this.switching) return;
      const { items, look } = this.editor;
      const id = this.tabs.active;
      const url = await thumbnailInSteps(this.renderer, items, 240, 160, paperColor(look), async () =>
        await this.calm() && run === this.pictureRun && id === this.tabs.active);
      if (url === undefined) return;
      this.livePicture = { id, items, look, url: url ?? undefined };
      this.boardsPanel.refreshPicture(id);
    }, wait);
  }

  /** Waits for the next frame, and for as long as she draws or scrolls the Boards list. False when the list is gone. */
  private async calm(): Promise<boolean> {
    do await new Promise<void>((next) => requestAnimationFrame(() => setTimeout(next)));
    while (this.boardsPanel.showing && (this.input.busy || this.boardsPanel.scrolling));
    return this.boardsPanel.showing;
  }

  /** A picture of a closed board that has none, such as one found from its file. Only reads the file. */
  private async closedBoardThumb(id: string): Promise<string | null | undefined> {
    try {
      if (!(await this.calm())) return undefined;
      const { main, previous } = await this.platform.loadWorkspace(id);
      const json = main ?? previous;
      if (!json || !(await this.calm())) return json ? undefined : null;
      const { doc } = parseDocument(json);
      const photos = referencedAssets(doc.items);
      if (!(await this.assets.preview(photos, () => this.boardsPanel.showing)) &&
          photos.some((name) => !this.assets.isMissing(name) && !this.assets.bitmap(name))) return undefined;
      return await thumbnailInSteps(this.renderer, doc.items, 240, 160, paperColor(doc.look ?? DEFAULT_LOOK), () => this.calm());
    } catch (err) {
      console.warn("no picture for a closed board", id, err);
      return null;
    }
  }

  /** Boards she just left whose picture still has to be drawn, as they were then. */
  private left = new Map<string, { items: readonly Item[]; look: BoardLook }>();
  private leftDrawing: Promise<void> | null = null;
  /** Set while the app closes or goes to the background: no pauses then. */
  private hurry = false;

  /** Drawing it on the way out held up a crowded board, so its picture follows once the next board is there. */
  private pictureOfLeft(id: string): void {
    const { items, look } = this.editor;
    const live = this.livePicture;
    if (live?.id === id && live.items === items && live.look === look) {
      this.left.delete(id);
      this.tabs = setThumb(this.tabs, id, live.url);
      return;
    }
    this.left.set(id, { items, look });
    this.leftDrawing ??= this.drawLeft().finally(() => { this.leftDrawing = null; });
  }

  private async drawLeft(): Promise<void> {
    for (;;) {
      const next = this.left.entries().next();
      if (next.done) return;
      const [id, board] = next.value;
      const go = async () => {
        while (!this.hurry) {
          // Frames stop while the app is in the background.
          await new Promise<void>((on) => { requestAnimationFrame(() => setTimeout(on)); setTimeout(on, 200); });
          if (!this.switching && !this.input.busy) break;
        }
        return this.left.get(id) === board;
      };
      if (!(await go())) continue;
      const url = await this.pictureOf(board.items, board.look, go);
      // Left again since, with changes: that one comes next.
      if (this.left.get(id) !== board) continue;
      this.left.delete(id);
      if (url === undefined) continue;
      this.tabs = setThumb(this.tabs, id, url ?? undefined);
      this.boardsPanel.refreshPicture(id);
      if (!this.hurry) void this.saveTabList();
    }
  }

  /** A small picture of a board that isn't on screen. Null when there is nothing to draw, undefined when `go` said to stop. */
  private async pictureOf(items: readonly Item[], look: BoardLook, go: () => Promise<boolean>): Promise<string | null | undefined> {
    const photos = referencedAssets(items);
    let on = true;
    if (!(await this.assets.preview(photos, () => on)) &&
        photos.some((name) => !this.assets.isMissing(name) && !this.assets.bitmap(name))) return undefined;
    return await thumbnailInSteps(this.renderer, items, 240, 160, paperColor(look), async () => (on = await go()));
  }

  /** Changes not on disk yet (she saves only when asked, or a save failed). */
  private isUnsaved(id: string): boolean {
    if (id === this.tabs.active) return this.autosaver.isDirty && this.autosaver.manual;
    return this.sessions.get(id)?.unsaved != null;
  }

  /** The tab strip, the Boards button and the window title follow the tab list. */
  private afterTabsChanged(): void {
    const gathered = gatherTabs(this.tabs, (id) => this.folderOf(id));
    if (gathered !== this.tabs) {
      this.tabs = gathered;
      void this.saveTabList();
    }
    this.connected.tabsChanged();
    this.tabStrip.render();
    this.boardsPanel.refresh();
    this.lastUnsaved = this.isUnsaved(this.tabs.active);
    const name = tabById(this.tabs, this.tabs.active)?.name;
    const title = name && this.tabs.tabs.length > 1 ? `${name} · Whitey` : "Whitey";
    if (title === document.title) return;
    document.title = title;
    void this.platform.setTitle?.(title).catch(() => {});
  }

  /** A final keystroke or pan may still be waiting for its change notification. */
  private finishEditing(): void {
    this.ui.commitNoteEdit();
    this.editor.flushChanges();
  }

  /**
   * Before another board comes on screen: save this one (or keep its unsaved
   * changes, if she saves only when asked), its Undo steps and a picture of it.
   * Nothing can be drawn until the next board is loaded.
   */
  private async leaveBoard(): Promise<void> {
    const id = this.tabs.active;
    this.editor.stopGlide();
    this.ui.commitNoteEdit();
    await this.input.settled();
    this.input.cancel();
    this.recording.pause();
    this.ui.closePopover();
    if (this.find.open) this.find.close();
    this.editor.flushChanges();
    if (this.autosaver.manual) await this.autosaver.settle();
    else await this.autosaver.flush();
    const json = this.autosaver.isDirty && !this.editor.readOnly ? this.serialize() : null;
    this.pageReview.dismiss();
    this.connected.leaving(id);
    const left = this.autosaver.detach();
    this.sessions.set(id, { history: this.editor.history.save(), leftAt: Date.now(), unsaved: left.dirty ? json : null, changed: left.changed });
    this.pictureOfLeft(id);
    this.autosaver.enabled = false;
    this.editor.readOnly = true;
  }

  /** Tabs she hasn't used for a while keep their Undo steps, but not what was worked out for drawing them. */
  private sleepTabs(now = Date.now()): void {
    if (this.switching || this.input.busy) return;
    for (const s of this.sessions.values()) {
      if (s.asleep || now - s.leftAt < SLEEP_AFTER_MS) continue;
      s.history = withoutCaches(s.history);
      s.asleep = true;
    }
  }

  /** Show another open board (a tab, Ctrl+Tab, the Boards sheet). */
  async switchTab(id: string): Promise<void> {
    if (this.switching || id === this.tabs.active || !tabById(this.tabs, id) || this.presenter.active) return;
    this.switching = true;
    try {
      await this.leaveBoard();
      this.tabs = setActive(this.tabs, id);
      const session = this.sessions.get(id);
      this.sessions.delete(id);
      await this.loadBoard(id, session);
      void this.saveTabList();
    } finally {
      this.switching = false;
      this.afterTabsChanged();
    }
  }

  /** Ctrl+Tab / Ctrl+Shift+Tab: the next or previous tab, going round. */
  stepTab(step: 1 | -1): void {
    if (this.tabs.tabs.length > 1) void this.switchTab(neighborTab(this.tabs, step));
  }

  /**
   * "Save your progress first?" before a new board: when something is not saved
   * yet, or every time if Preferences > Saving says so. False when she cancels.
   */
  private async askBeforeNewBoard(): Promise<boolean> {
    this.finishEditing();
    const dirty = this.isUnsaved(this.tabs.active);
    if (this.editor.readOnly || (!dirty && this.settings.askNewBoard !== true)) return true;
    const name = tabById(this.tabs, this.tabs.active)?.name ?? "This board";
    const choice = await this.ui.choose(
      "Save your progress first?",
      dirty
        ? `“${name}” has changes that are not saved yet. It stays open in its own tab either way.`
        : `“${name}” stays open in its own tab. Saving now also keeps a backup copy of it.`,
      [
        { label: "Cancel", value: "cancel", kind: "secondary" },
        { label: "Continue without saving", value: "skip", kind: "secondary" },
        { label: "Save and continue", value: "save", kind: "primary" },
      ],
    );
    if (choice === null || choice === "cancel") return false;
    if (choice === "save") {
      await this.saveNow();
      if (this.autosaver.isDirty) return false;
    }
    return true;
  }

  /** The + of the tab strip, Menu > New and the phone's Boards sheet: pick a template. */
  async newBoard(): Promise<void> {
    if (this.switching || this.presenter.active) return;
    if (!(await this.askBeforeNewBoard())) return;
    openTemplatePicker(this.ui, (id) => this.templatePreview(id), (id) => void this.createBoard(id));
  }

  /** Ctrl+N: a blank board in a new tab, no questions (except the save prompt). */
  async newBlankBoard(): Promise<void> {
    if (this.switching || this.presenter.active) return;
    if (await this.askBeforeNewBoard()) await this.createBoard("blank");
  }

  /** A template as it is made now: on Night paper in dark mode. */
  private template(id: TemplateId): ReturnType<typeof buildTemplate> {
    const b = buildTemplate(id, this.editor.sketchy);
    return theme.dark ? { ...b, look: { ...b.look, paper: "night" }, items: [...inkFor(b.items, NIGHT)] } : b;
  }

  private templatePreview(id: TemplateId): HTMLElement {
    const b = this.template(id);
    const canvas = previewCanvas(this.renderer, this.fitTexts(b.items), 200, 120, paperColor(b.look), b.focus ?? undefined);
    return canvas;
  }

  /** Text boxes from a template get their real height (the template only guesses). */
  private fitTexts(items: Item[]): Item[] {
    return items.map((it) => (it.type === "text" ? { ...it, h: this.renderer.measureText(it.text, it.fontSize, it.w, it).h } : it));
  }

  private tabsFull(): boolean {
    if (this.tabsUnavailable) return true;
    if (this.tabs.tabs.length < MAX_TABS) return false;
    this.ui.toast(`You have ${MAX_TABS} boards open, the most Whitey keeps in tabs. Close one first.`, 5000);
    return true;
  }

  /**
   * Open a board in a new tab, right after the one on screen: a template, or a
   * board file's contents. Its file is written first, so it is never only in memory.
   */
  private async addBoard(name: string, doc: WhiteyDocument, focus: BBox | null, keepView = false): Promise<boolean> {
    if (this.switching || this.tabsFull()) return false;
    this.switching = true;
    try {
      const id = newBoardId();
      const view = keepView ? doc.view : focus ? this.viewFor(focus) : { x: -this.editor.viewportW / 2, y: -this.editor.viewportH / 2, zoom: 1 };
      const json = serializeDocument({ ...doc, view });
      try {
        await this.platform.saveWorkspace(json, id);
      } catch (err) {
        this.ui.toast(`Could not make the new board: ${String(err)}`, 5000);
        return false;
      }
      await this.leaveBoard();
      this.tabs = addTab(this.tabs, { id, name: uniqueName(this.tabs, cleanName(name) || "Board") });
      void this.saveTabList();
      this.visited.add(id);
      await this.loadBoard(id);
      return true;
    } finally {
      this.switching = false;
      this.afterTabsChanged();
    }
  }

  /** The view that shows `b` between the toolbar and the status bar, its top just under the toolbar. */
  private viewFor(b: BBox): View {
    const ins = this.ui.chromeInsets();
    const w = this.editor.viewportW - ins.left - ins.right;
    const h = this.editor.viewportH - ins.top - ins.bottom;
    const v = fitView(b, Math.max(200, w), Math.max(200, h), 24, 1);
    return { ...v, x: v.x - ins.left / v.zoom, y: b.minY - (ins.top + 16) / v.zoom };
  }

  private async createBoard(template: TemplateId): Promise<void> {
    const t = templateById(template) ?? TEMPLATES[0];
    const built = this.template(t.id);
    const doc: WhiteyDocument = { ...createDocument(), items: this.fitTexts(built.items) };
    if (built.look.pattern !== DEFAULT_LOOK.pattern || built.look.paper !== DEFAULT_LOOK.paper) doc.look = built.look;
    if (built.spots.length) doc.spots = built.spots;
    if (!(await this.addBoard(t.tabName, doc, built.focus))) return;
    if (t.id === "tasks") return void this.ui.toast("New Task board. Write down everything on your mind, and Whitey makes the cards.", 7000, { label: "Brain dump", run: () => this.brainDump() });
    this.ui.toast(t.id === "blank" ? "New board. Your other boards are in their tabs." : `New board: ${t.name}. Everything on it can be moved, changed or deleted.`, 3500);
  }

  /**
   * Close a tab (×, Ctrl+W, Boards). Its board stays in Boards, and in Recently
   * closed for 30 days; the file itself is never deleted. If it has changes that
   * are not saved yet, she is asked first.
   */
  async closeTab(id = this.tabs.active): Promise<void> {
    const tab = tabById(this.tabs, id);
    if (this.switching || !tab || this.presenter.active) return;
    if (this.tabs.tabs.length <= 1) {
      this.ui.toast("This is your only board, so its tab stays open. Use + for another board.", 4000);
      return;
    }
    const active = id === this.tabs.active;
    if (active && this.autosaver.manual) {
      await this.autosaver.settle();
      if (this.switching || this.tabs.active !== id) return;
    }
    if (active) {
      this.editor.stopGlide();
      this.finishEditing();
    }
    let save = true;
    if (this.isUnsaved(id)) {
      const choice = await this.ui.choose(
        `Save “${tab.name}” before closing it?`,
        "It has changes that are not saved yet. You can open it again from Boards.",
        [
          { label: "Cancel", value: "cancel", kind: "secondary" },
          { label: "Close without saving", value: "discard", kind: "secondary" },
          { label: "Save and close", value: "save", kind: "primary" },
        ],
      );
      if (choice === null || choice === "cancel") return;
      save = choice === "save";
    }
    if (this.switching || !tabById(this.tabs, id) || active !== (id === this.tabs.active)) return;
    const wasReadOnly = this.editor.readOnly;
    this.switching = true;
    try {
      if (active) {
        // The prompt has closed. Don't accept another stroke between the
        // snapshot and detaching this board, even on a very slow disk.
        this.input.cancel();
        this.editor.flushChanges();
        this.editor.readOnly = true;
      }
      const session = this.sessions.get(id);
      const unsaved = active ? (this.isUnsaved(id) ? this.serialize() : null) : (session?.unsaved ?? null);
      if (unsaved !== null) {
        // What was not saved is kept as a backup either way, so closing never loses it.
        if (save) await this.platform.saveWorkspace(unsaved, id);
        else if (!await this.autosaver.snapshot("before-close", unsaved, id))
          throw new Error("The backup could not be written.");
      }
      if (active) {
        if (!this.autosaver.manual) {
          await this.autosaver.flush();
          if (this.autosaver.isDirty) throw new Error("The board could not be saved.");
        }
        this.pictureOfLeft(id);
        this.autosaver.detach();
        this.autosaver.enabled = false;
      }
      this.sessions.delete(id);
      this.tabs = closeTab(this.tabs, id);
      if (active) {
        const next = this.tabs.active;
        const s = this.sessions.get(next);
        this.sessions.delete(next);
        await this.loadBoard(next, s);
      }
      void this.saveTabList();
      const key = this.isMobile() ? "" : keymap.label("reopenTab");
      this.ui.toast(`Closed “${tab.name}”. ${key ? `${key} opens it again` : "Find it in Boards"}.`, 3500);
    } catch (err) {
      if (active && this.tabs.active === id) this.editor.readOnly = wasReadOnly;
      this.ui.toast(`Couldn't close the tab. ${String(err)}`, 5000);
    } finally {
      this.switching = false;
      this.afterTabsChanged();
    }
  }

  /** Ctrl+Shift+T or Recently closed: open a closed board again (the newest when no id is given). */
  async reopenTab(id?: string): Promise<void> {
    if (this.switching || this.presenter.active) return;
    const c = id === undefined ? recentlyClosed(this.tabs)[0] : this.tabs.closed.find((x) => x.id === id);
    if (!c) {
      this.ui.toast("There are no closed tabs to open again.");
      return;
    }
    if (this.tabsFull()) return;
    this.switching = true;
    try {
      await this.leaveBoard();
      this.tabs = reopenTab(this.tabs, c.id);
      void this.saveTabList();
      await this.loadBoard(c.id);
      this.ui.toast(`Opened “${c.name}” again`);
    } finally {
      this.switching = false;
      this.afterTabsChanged();
    }
  }

  recentlyClosedCount(): number {
    return recentlyClosed(this.tabs).length;
  }

  showRecentlyClosed(): void {
    this.tabStrip.showClosed();
  }

  private renameTab(id: string, name: string): void {
    this.tabs = renameTab(this.tabs, id, name);
    void this.saveTabList();
    this.afterTabsChanged();
  }

  /** A board's folder, which is also its tab group; "" for none. */
  private folderOf(id: string): string {
    const labels = this.settings.boardLabels;
    return (labels && Object.hasOwn(labels, id) && labels[id].collection) || "";
  }

  /** The folder she means by a typed name: one she has, or a new one. */
  private matchFolder(typed: string): string {
    return matchFolder(boardLabels(this.tabs, this.settings.boardLabels), cleanFolders(this.settings.boardFolders), typed);
  }

  /** Rename a folder and its tab group; "" removes it and keeps its boards. */
  private renameFolder(from: string, to: string): void {
    const folded = this.settings.boardsPanel?.foldedTabs?.includes(from);
    this.foldTabs(from, false);
    if (folded && to) this.foldTabs(to, true);
    const next = changeFolder(this.settings.boardLabels ?? {}, cleanFolders(this.settings.boardFolders), from, to);
    this.setLabels(next.labels, next.folders);
  }

  private foldTabs(folder: string, on: boolean): void {
    const rest = (this.settings.boardsPanel?.foldedTabs ?? []).filter((f) => f !== folder);
    this.settings.boardsPanel = { ...this.settings.boardsPanel, foldedTabs: on ? [...rest, folder] : rest };
    this.scheduleSettingsSave();
  }

  /** Close every tab of a group, the one on screen last so no other board of it is opened on the way. */
  private async closeGroup(folder: string): Promise<void> {
    const active = this.tabs.active;
    const ids = this.tabs.tabs.map((t) => t.id).filter((id) => this.folderOf(id) === folder);
    for (const id of [...ids.filter((i) => i !== active), ...ids.filter((i) => i === active)]) {
      await this.closeTab(id);
      // She chose Cancel, or it is the only tab left.
      if (tabById(this.tabs, id)) return;
    }
    if (ids.length > 1) this.ui.toast(`Closed ${ids.length} tabs. Find them in Boards, in “${folder}”.`, 3500);
  }

  private setSideTabs(on: boolean): void {
    this.settings.sideTabs = on || undefined;
    this.scheduleSettingsSave();
    this.tabStrip.place();
    this.ui.refreshToolbar();
  }

  private pendingTab(): string | undefined {
    return this.tabs.tabs.find(({ id }) => id === this.tabs.active
      ? this.autosaver.pending || this.ui.isEditingNote
      : this.sessions.get(id)?.unsaved != null)?.name;
  }

  private saveProblem(): string {
    if (this.recording.pending) return "Whitey could not save your time-lapse recording. You can still export it.";
    const name = this.pendingTab();
    return name ? `Whitey could not save “${name}”.` : "Whitey could not save the list of open boards.";
  }

  private async prepareClose(): Promise<boolean> {
    if (this.switching || this.installingUpdate) return false;
    this.editor.stopGlide();
    await this.saveSettingsNow();
    if (await this.flushAll()) return true;
    if (this.switching) return false;
    const result = await this.ui.choose(
      "Keep Whitey open?",
      this.saveProblem() + " Check free space and try saving again, or use Save a copy to keep a separate file. Closing now can lose changes.",
      [
        { label: "Keep open", value: "stay", kind: "primary" },
        { label: "Close without saving", value: "discard", kind: "secondary" },
      ],
    );
    return result === "discard";
  }

  /** Wait for every open board before an update or close, including manual edits in other tabs. */
  private async flushAll(): Promise<boolean> {
    if (this.switching) return false;
    this.finishEditing();
    await this.input.settled();
    await this.recording.flush();
    await this.autosaver.flush();
    for (const [id, s] of this.sessions) {
      if (s.unsaved === null) continue;
      try {
        await this.platform.saveWorkspace(s.unsaved, id);
        s.unsaved = null;
      } catch (err) {
        console.error("could not save a tab", id, err);
      }
    }
    let savedTabs = true;
    if (!this.switching && this.visited.has(this.tabs.active) && !this.tabsUnavailable) {
      if (this.leftDrawing) {
        this.hurry = true;
        try {
          await Promise.race([this.leftDrawing, new Promise((on) => setTimeout(on, 1500))]);
        } finally {
          this.hurry = false;
        }
      }
      this.tabs = setThumb(this.tabs, this.tabs.active, this.boardThumb());
      savedTabs = await this.saveTabList();
    }
    this.afterTabsChanged();
    return savedTabs && !this.switching && !this.recording.pending && !this.pendingTab();
  }

  // ------------------------------------------------------------- one board

  /**
   * Put a board on screen. Load order: its file, then its previous save, then its
   * intact backups, newest first. An unreadable file is moved aside (never overwritten) before
   * anything is saved. `session` brings back what she did there earlier this run.
   */
  private async loadBoard(id: string, session?: BoardSession): Promise<void> {
    this.recording.pause();
    this.assets.retain([]);
    const first = !this.visited.has(id);
    this.visited.add(id);
    this.ui.showBanner(null);
    // Until all safety copies have finished, even a window hide must leave
    // the original intact. Reading a different tab starts this check afresh.
    this.editor.readOnly = true;
    this.autosaver.enabled = false;
    const editable = () => {
      this.editor.readOnly = false;
      this.autosaver.enabled = true;
    };
    if (this.tabsUnavailable) {
      this.ui.showBanner("Whitey could not read your board list. Check storage access and restart Whitey. Your files are unchanged.");
      this.ui.setSaveState("Read-only", "readonly");
      return;
    }
    this.autosaver.attach(id, { dirty: !!session?.unsaved, changed: session?.changed ?? false });
    if (session?.unsaved) {
      try {
        this.adopt(parseDocument(session.unsaved).doc, session.history);
        editable();
        return;
      } catch (err) {
        console.error("unsaved changes of a tab could not be read", err);
      }
    }
    let files;
    try {
      files = await this.platform.loadWorkspace(id);
    } catch (err) {
      console.error(err);
      this.ui.showBanner("Whitey could not read this board. Check storage access, then reopen it. Your file is unchanged.");
      this.doc = createDocument();
      this.editor.load([], this.doc.view);
      this.ui.setSaveState("Read-only", "readonly");
      return;
    }
    if (files.main !== null) {
      try {
        const res = parseDocument(files.main);
        if (res.droppedItems && !res.doc.items.length) throw new DocumentError("No readable items", "invalid");
        this.adopt(res.doc, session?.history);
        if (res.migratedFrom !== null) {
          if (!await this.autosaver.snapshot(`before-upgrade-from-v${res.migratedFrom}`, files.main)) {
            this.ui.setSaveState("Read-only", "readonly");
            this.ui.showBanner("Whitey could not back up the original before upgrading. Free some space and reopen this board.");
            return;
          }
          this.ui.toast("Your board was upgraded to the new format. A backup of the old one was kept.");
        }
        if (res.droppedItems) {
          // Save the original bytes before any edit can replace a partly readable board.
          if (res.migratedFrom === null && !await this.autosaver.snapshot("before-recovery", files.main)) {
            this.ui.setSaveState("Read-only", "readonly");
            this.ui.showBanner("Some items are damaged. Whitey could not back up the original. Free some space and reopen this board.");
            return;
          }
          this.ui.toast(`Skipped ${res.droppedItems} damaged item(s). A backup of the original was kept.`, 6000);
        } else if (first) await this.autosaver.snapshot("session-start", files.main);
        editable();
        this.ui.setSaveState(this.isUnsaved(id) ? "Not saved yet" : "Saved", this.isUnsaved(id) ? "pending" : "saved");
        return;
      } catch (err) {
        if (err instanceof DocumentError && err.code === "too-new") {
          // Never overwrite a board written by a newer Whitey.
          this.editor.load([], this.doc.view);
          this.ui.showBanner(`${err.message} Nothing will be changed until then.`);
          this.ui.setSaveState("Read-only", "readonly");
          return;
        }
        console.error("board file unreadable", id, err);
      }
    }
    // A damaged primary must be kept before any future save can overwrite it.
    let quarantined: string | null = null;
    if (files.main !== null) {
      try { quarantined = await this.platform.quarantineWorkspace(id); }
      catch (err) { console.warn("Could not preserve damaged board", err); }
      if (!quarantined) {
        this.ui.showBanner("Whitey could not put the damaged file aside. This tab is read-only to protect the original.");
      }
    }
    const recover = (json: string, label: string) => {
      const res = parseDocument(json);
      if (res.droppedItems) return false;
      this.adopt(res.doc);
      if (files.main === null || quarantined) {
        editable();
        this.autosaver.markDirty(true);
      } else this.ui.setSaveState("Read-only", "readonly");
      this.ui.toast(`Whitey restored ${label}.${quarantined ? " The damaged file was kept as " + quarantined + "." : ""}`, 8000);
      return true;
    };
    try {
      if (files.previous && recover(files.previous, "your previous save")) return;
    } catch { /* continue through this board's snapshots */ }
    const backups = await this.platform.listBackups().catch(() => []);
    for (const backup of backups) {
      if (backupBoard(backup.name) !== id) continue;
      try {
        if (recover(await this.platform.readBackup(backup.name), "a backup from " + friendlyTime(backup.modified))) return;
      } catch { /* an incomplete snapshot must not mask the rest */ }
    }
    this.doc = createDocument();
    this.editor.load([], this.doc.view);
    if (files.main === null || quarantined) editable();
    this.editor.resetView();
    if (files.main === null && files.previous === null && !backups.some(b => backupBoard(b.name) === id))
      this.ui.setSaveState("New board", "saved");
    else if (!this.autosaver.enabled) this.ui.setSaveState("Read-only", "readonly");
    else this.ui.toast("No intact copy was found. Open Restore from a backup to inspect the saved versions.", 8000);
  }

  private adopt(doc: WhiteyDocument, history?: HistoryState): void {
    this.doc = doc;
    this.assets.retain(referencedAssets(doc.items));
    this.editor.load(doc.items, doc.view, doc.look, doc.spots, history);
    void this.noticeMissingFonts();
  }

  /** Boards whose missing fonts were already mentioned this session. */
  private fontsNoticed = new Set<string>();

  /** Say once per board when its text uses fonts this device doesn't have (the text shows in Classic meanwhile). */
  private async noticeMissingFonts(): Promise<void> {
    const board = this.tabs.active;
    if (this.fontsNoticed.has(board)) return;
    const missing = await this.fonts.missingIn(this.editor.items);
    if (!missing.length || board !== this.tabs.active || this.fontsNoticed.has(board)) return;
    this.fontsNoticed.add(board);
    const names = missing.length > 3 ? `${missing.slice(0, 3).join(", ")} and ${missing.length - 3} more` : missing.join(", ");
    this.ui.toast(
      `Some text on this board uses ${missing.length === 1 ? "a font" : "fonts"} this device doesn't have: ${names}. It shows in Classic until you add ${missing.length === 1 ? "it" : "them"}.`,
      9000,
      { label: "Add fonts", run: () => void this.addFonts() },
    );
  }

  /** Write a handwriting font, or change the one in `file`. Text on this board follows a changed one. */
  async makeHandwriting(file?: string): Promise<FontEntry | null> {
    if (file) await this.fonts.load(file);
    const made = await makeHandwriting(this.ui, this.fonts, file);
    if (!made) return null;
    const ed = this.editor;
    if (file && file !== made.file && !ed.readOnly && ed.items.some((i) => i.type === "text" && i.font === file)) {
      ed.commit(
        ed.items.map((i) => (i.type === "text" && i.font === file ? this.renderer.fitText({ ...i, font: made.file, fontName: made.name }) : i)),
        "Update handwriting",
      );
    }
    this.ui.toast(file ? `Saved ${made.name}` : `Added ${made.name} to your fonts`);
    return made;
  }

  /** Save her handwriting as a font file that other apps can use. */
  async exportHandwriting(file: string): Promise<void> {
    try {
      const font = await this.fonts.exportHand(file);
      if (!font) {
        this.ui.toast("Whitey can't find this font's letters.", 5000);
        return;
      }
      const name = await this.platform.saveExportFile(font.name, font.bytes, "ttf");
      if (!name) return;
      this.ui.toast(this.platform.mobile ? `Saved ${name}. Add it in any app that takes your own fonts.` : `Saved ${name}. Open it and choose Install to use it in other apps.`, 8000);
    } catch (err) {
      this.ui.toast(`The font could not be saved: ${String(err)}`, 6000);
    }
  }

  /** Choose font files and add them to her fonts (text bar, Preferences > Fonts). */
  async addFonts(): Promise<FontEntry[]> {
    const files = await pickFontFiles(this.platform.mobile);
    if (!files.length) return [];
    return addFontFiles(this.fonts, files, (t, ms) => this.ui.toast(t, ms));
  }

  private onSaveStatus(s: SaveStatus, err?: unknown): void {
    const text: Record<SaveStatus, string> = {
      saved: "Saved",
      pending: this.autosaver?.manual ? `Not saved yet${keymap.label("save") ? ` (${keymap.label("save", " or ")})` : ""}` : "Editing…",
      saving: "Saving…",
      error: "Not saved: retrying",
      readonly: "Read-only",
    };
    this.ui.setSaveState(text[s], s);
    if (s === "error") console.error("save failed", err);
    // The tab's "not saved yet" dot (only when she saves when asked).
    if (this.tabStrip && this.isUnsaved(this.tabs.active) !== this.lastUnsaved) this.afterTabsChanged();
  }

  async saveNow(): Promise<void> {
    if (this.editor.readOnly || this.switching) return;
    const board = this.tabs.active;
    this.finishEditing();
    this.autosaver.markDirty(true);
    await this.autosaver.flush();
    if (this.switching || board !== this.tabs.active) return;
    if (this.autosaver.status === "error") {
      this.ui.toast("The board could not be saved. Check free space or use Save a copy.", 6000);
      return;
    }
    const backedUp = await this.autosaver.snapshot("manual");
    if (this.autosaver.status === "saved") this.ui.toast(backedUp ? "Saved, and a backup copy was made" : "Board saved, but the backup failed. Check free space and try again.", 5000);
  }

  async openBoard(): Promise<void> {
    if (this.editor.readOnly) return;
    let file;
    try {
      file = await this.platform.openBoardFile();
    } catch (err) {
      this.ui.toast(`Could not open the file: ${String(err)}`);
      return;
    }
    if (file) await this.openBoardJson(file, file.json);
  }

  /** Files double-clicked in the file manager, one after another. */
  private filesToOpen = Promise.resolve();

  /**
   * Whitey's own board files show that board. Another file opens in a new tab the
   * first time. After that the same file shows the tab it made, where her changes are.
   */
  private async openFromSystem(file: FileToOpen): Promise<void> {
    const busy = () => this.presenter.active || this.ui.dialog.open;
    if (busy()) this.ui.toast(`${file.name} opens when you close what is on screen.`, 5000);
    while (busy() || this.switching) await new Promise((r) => setTimeout(r, 200));
    try {
      if (file.board && (await this.showBoard(file.board))) return;
      const json = await this.platform.readBoardFile(file.path);
      const from = await digestHex(new TextEncoder().encode(json));
      const made = [...this.tabs.tabs, ...this.tabs.closed].find((t) => t.from === from);
      if (made && (await this.showBoard(made.id))) return;
      const before = this.tabs.active;
      if (!(await this.openBoardJson(file, json)) || this.tabs.active === before) return;
      this.tabs = { ...this.tabs, tabs: this.tabs.tabs.map((t) => (t.id === this.tabs.active ? { ...t, from } : t)) };
      void this.saveTabList();
    } catch (err) {
      this.ui.toast(`Could not open ${file.name}: ${String(err)}`, 5000);
    }
  }

  /** Bring a board on screen, open or closed. False when it is in neither list. */
  private async showBoard(id: string): Promise<boolean> {
    if (tabById(this.tabs, id)) await this.switchTab(id);
    else if (this.tabs.closed.some((t) => t.id === id)) await this.reopenTab(id);
    else return false;
    return true;
  }

  /**
   * A board file (Open a board file…, Recent boards) opens in a new tab, so
   * nothing on her other boards changes. Pictures inside the file are kept.
   */
  private async openBoardJson(file: BoardFileRef, json: string): Promise<boolean> {
    if (expectedCode(file.name)) {
      this.deviceHandoff({ ...file, json });
      return false; // The incoming copy still needs confirmation.
    }
    const elsewhere = wrongDoor(file.name);
    if (elsewhere) {
      this.ui.toast(elsewhere, 6000);
      return false;
    }
    try {
      const res = parseDocument(json);
      if (this.tabsFull()) return false;
      // Pictures and her fonts travel inside board files made with "Save a copy as…".
      const failed = await this.assets.importAssets(res.assets);
      const failedFonts = await this.fonts.importFiles(res.fonts, res.doc.items);
      const { assets: _embedded, ...original } = res.doc;
      const doc = { ...original, items: original.items.map(portableItem) };
      if (!(await this.addBoard(file.name.replace(/\.whitey$/i, ""), doc, null, true))) return false;
      const broken = [failed ? `${failed} picture(s)` : "", failedFonts ? `${failedFonts} font(s)` : ""].filter(Boolean).join(" and ");
      this.ui.toast(broken ? `Opened ${file.name} in a new tab. ${broken} in it could not be loaded.` : `Opened ${file.name} in a new tab`, broken ? 5000 : 2500);
      this.rememberRecent(file, "opened", res.doc);
      return true;
    } catch (err) {
      if (err instanceof DocumentError && (err.code === "not-json" || err.code === "not-whitey")) return this.openExcalidraw(file, json);
      this.ui.toast(err instanceof DocumentError ? err.message : `Could not open the file: ${String(err)}`, 5000);
      return false;
    }
  }

  /** An Excalidraw drawing opens as a new board, a library goes to My Stuff. The file itself is only read. */
  private async openExcalidraw(file: BoardFileRef, source: string): Promise<boolean> {
    const found = readExcalidraw(source);
    if (!found) {
      this.ui.toast("That file isn’t a Whitey board or an Excalidraw drawing.", 5000);
      return false;
    }
    try {
      if (found.kind === "library") {
        await chooseParts(this.comicDeps(), found, file.name, (folder) => this.comics("library", folder));
        return true;
      }
      return await this.openDrawing(file, found);
    } catch (err) {
      console.warn("Excalidraw file not opened", err);
      this.ui.toast(`Could not open the file: ${String(err)}`, 5000);
      return false;
    }
  }

  private async openDrawing(file: BoardFileRef, drawing: Drawing): Promise<boolean> {
    if (this.tabsFull()) return false;
    const { items, lost } = await importDrawing(this.comicDeps(), drawing.elements, drawing.files);
    if (!items.length) {
      this.ui.toast("There is nothing in that drawing that Whitey can show.", 5000);
      return false;
    }
    const name = nameOf(file.name);
    if (!(await this.addBoard(name, { ...createDocument(), items, look: drawing.look }, itemsBBox(items)))) return false;
    this.ui.toast(`Opened ${name} in a new tab`, 2500);
    // A dropped file has no address to open it from again.
    if (file.path) this.rememberRecent(file, "opened", { items, look: drawing.look });
    showLost(this, name, lost);
    return true;
  }

  // ------------------------------------------------------------ recent boards

  recentFiles(): readonly RecentFile[] {
    return this.settings?.recent ?? [];
  }

  private syncBoardGrants(picked?: string) {
    if (!this.platform.mobile || !this.platform.syncRecent) return;
    void this.platform.syncRecent(this.recentFiles().map(f => f.path), picked)
      .catch(err => console.warn("Recent file permission unavailable", err));
  }

  private rememberRecent(file: BoardFileRef, action: RecentFile["action"], doc: Pick<WhiteyDocument, "items" | "look">): void {
    const entry: RecentFile = { path: file.path, name: file.name, at: Date.now(), action };
    const thumb = thumbnailDataUrl(this.renderer, doc.items, 120, 80, paperColor(doc.look ?? DEFAULT_LOOK));
    if (thumb) entry.thumb = thumb;
    this.settings.recent = addRecent(this.recentFiles(), entry);
    this.syncBoardGrants(file.path);
    this.scheduleSettingsSave();
  }

  private forgetRecent(path: string | null): void {
    this.settings.recent = path === null ? [] : removeRecent(this.recentFiles(), path);
    this.syncBoardGrants();
    this.scheduleSettingsSave();
  }

  async openRecent(entry: RecentFile): Promise<void> {
    if (this.editor.readOnly) return;
    let json: string;
    try {
      json = await this.platform.readBoardFile(entry.path);
    } catch (err) {
      console.warn("recent board unreadable", err);
      const choice = await this.ui.choose(
        "Whitey can't find this board",
        `“${entry.name}” may have moved or access may have expired. Choose the file again to open it in a new tab. Removing it from this list keeps the file.`,
        [
          { label: "Cancel", value: "cancel", kind: "secondary" },
          { label: "Remove from list", value: "remove", kind: "secondary" },
          { label: "Choose file again", value: "pick", kind: "primary" },
        ],
      );
      if (choice === "remove") this.forgetRecent(entry.path);
      if (choice === "pick") {
        try {
          const file = await this.platform.openBoardFile();
          if (file && await this.openBoardJson(file, file.json) && file.path !== entry.path && file.name === entry.name) {
            this.forgetRecent(entry.path);
          }
        } catch (err) { this.ui.toast("Could not reopen this file. " + String(err), 5000); }
      }
      return;
    }
    await this.openBoardJson(entry, json);
  }

  /** Recent boards: like Photoshop's Open Recent, with a small picture of each board. */
  showRecent(): void {
    this.ui.openDialog((root, close) => {
      root.classList.add("recent-dlg");
      root.innerHTML = `<h2>${ICONS.recent} Recent boards</h2>`;
      const intro = document.createElement("p");
      intro.className = "dlg-sub";
      intro.textContent = `Board files you opened or saved a copy of. The last ${RECENT_LIMIT} are kept here.`;
      const list = document.createElement("div");
      list.className = "recent-list";
      const fill = () => {
        list.replaceChildren();
        const recent = this.recentFiles();
        if (recent.length === 0) {
          const empty = document.createElement("p");
          empty.className = "empty";
          empty.textContent = "Nothing here yet. Boards appear here after you use Open a board file… or Save a copy as…";
          list.append(empty);
        }
        for (const r of recent) {
          const row = document.createElement("div");
          row.className = "recent-row";
          const open = document.createElement("button");
          open.type = "button";
          open.className = "recent-open";
          const thumb = r.thumb ? `<img alt="">` : `<span class="no-thumb">${ICONS.open}</span>`;
          const where = folderOf(r.path);
          open.innerHTML = `${thumb}<span class="recent-text"><b></b><small></small></span>`;
          if (r.thumb) open.querySelector("img")!.src = r.thumb;
          open.querySelector("b")!.textContent = r.name.replace(/\.whitey$/i, "");
          open.querySelector("small")!.textContent = `${r.action === "saved" ? "Saved" : "Opened"} ${timeAgo(r.at)}${where ? ` · ${where}` : ""}`;
          open.title = r.path;
          open.onclick = () => {
            close();
            void this.openRecent(r);
          };
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "recent-remove btn";
          remove.innerHTML = ICONS.close;
          remove.setAttribute("aria-label", `Remove ${r.name} from the list`);
          remove.dataset.tip = "Remove from list (the file is not deleted)";
          remove.onclick = () => {
            this.forgetRecent(r.path);
            fill();
          };
          row.append(open, remove);
          list.append(row);
        }
        clear.hidden = recent.length === 0;
      };
      const actions = document.createElement("div");
      actions.className = "actions";
      const clear = document.createElement("button");
      clear.className = "secondary left";
      clear.textContent = "Clear list";
      clear.onclick = () => {
        this.forgetRecent(null);
        fill();
      };
      const other = document.createElement("button");
      other.className = "secondary";
      other.textContent = "Open another file…";
      other.onclick = () => {
        close();
        void this.openBoard();
      };
      const done = document.createElement("button");
      done.className = "primary";
      done.textContent = "Close";
      done.onclick = close;
      actions.append(clear, other, done);
      fill();
      root.append(intro, list, actions);
    });
  }

  // ------------------------------------------------------------------ export

  private comicDeps(){
    return {ui:this.ui,editor:this.editor,renderer:this.renderer,platform:this.platform,assets:this.assets,fonts:this.fonts};
  }

  ideas() {
    if (this.editor.readOnly || this.input.busy) return;
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    this.layers.close();
    openIdeas(this.ui, this.editor, this.ink, this.renderer);
  }

  brainDump() {
    if (this.editor.readOnly || this.input.busy) return;
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    this.layers.close();
    openBrainDump(this.ui, this.editor, this.ink, this.renderer);
  }

  wrote(id: string, before: string) {
    const now = Date.now(), items = this.editor.items, item = items.find((it) => it.id === id);
    if (!item || inDoneColumn(items)(item)) return;
    const known = before.split("\n").map((l) => l.replace(/^☐ /, "").replace(/\s+/g, " ").trim());
    const date = boardDates([item], "", [], new Date(now), dayFirst())
      .find((m) => m.day.getTime() + (m.minutes ?? 24 * 60) * 60_000 > now && !known.includes(m.snippet));
    if (date) return this.reminders.offer(date);
    if (item.type !== "note" && item.type !== "text") return;
    // "Call Bea tomorrow": the day goes behind it once she wants the reminder, not into every story she writes.
    const today = startOfDay(now), lines = item.text.split("\n");
    for (const [i, line] of lines.entries()) {
      const dated = withDay(line, today, dayName);
      if (dated === line || before.split("\n").includes(line)) continue;
      const soon = boardDates([{ ...item, text: lines.map((l, n) => (n === i ? dated : l)).join("\n") }], "", [], new Date(now), dayFirst())
        .find((m) => m.id.startsWith(`${id}:${i}:`));
      if (soon) return this.reminders.offer(soon, () => this.ui.extendLine(id, line, dated));
    }
  }

  practiceCopy() {
    if (this.editor.readOnly || this.input.busy) return;
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    this.layers.close();
    openPracticeCopy(this.comicDeps());
  }

  academy() {
    if (this.editor.readOnly || this.input.busy) return;
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    this.layers.close();
    document.querySelector<HTMLButtonElement>(".comic-shelf .close-shelf")?.click();
    openAcademy(this.comicDeps());
  }

  guides() {
    if (this.editor.readOnly || this.input.busy) return;
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    this.layers.close();
    openAids(this.editor, () => this.onToolPrefsChanged());
  }

  poses(id?:string){
    this.ui.closePopover();this.ui.commitNoteEdit();this.layers.close();
    document.querySelector<HTMLButtonElement>(".comic-shelf .close-shelf")?.click();
    openPoses(this.comicDeps(),()=>this.comics("library"),id);
  }

  comics(page:ComicsPage|"edit",id?:string){
    this.ui.closePopover();this.ui.commitNoteEdit();this.layers.close();
    if(page==="edit"){
      const t=this.editor.items.find(i=>i.id===id);
      if(t?.type==="text")editLetter(this.comicDeps(),t.letter?.kind??"speech",t);
      return;
    }
    openComics(this.comicDeps(),this.tabs.active,page,id);
  }

  studio(mode: StudioMode) {
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    studio({ ui: this.ui, editor: this.editor, renderer: this.renderer, platform: this.platform,
      assets: this.assets, fonts: this.fonts }, mode);
  }

  /** The Boards button, its shortcut and Menu > All boards. */
  toggleBoards(): void {
    if (this.presenter.active || this.tour.active) return;
    this.ui.commitNoteEdit();
    // On a phone the sheet closes itself when its button is tapped again.
    if (!this.ui.isPhone()) this.ui.closePopover();
    this.boardsPanel.toggle();
  }

  boardsOpen(): boolean {
    return this.boardsPanel.open;
  }

  /** Stars and folders. Labels of boards that are gone are dropped here. */
  private setLabels(labels: Labels, folders?: string[]): void {
    this.settings.boardLabels = boardLabels(this.tabs, labels);
    if (folders) this.settings.boardFolders = cleanFolders(folders);
    this.scheduleSettingsSave();
    this.afterTabsChanged();
  }

  backlinks(): void {
    this.input.cancel();
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    this.connected.backlinks();
  }

  focusFrame(id: string) {
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    this.pageReview.dismiss();
    this.connected.dismissPin();
    if (this.find.open) this.find.close();
    this.layers.close();
    startFrameFocus(this.ui, this.editor, id, this.platform);
  }

  reviewPages(): void {
    this.input.cancel();
    this.editor.leaveFrameFocus();
    this.pageReview.open();
  }

  exportBoard(asImage = false): void {
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    openExportDialog({
      editor: this.editor,
      renderer: this.renderer,
      assets: this.assets,
      fonts: this.fonts,
      platform: this.platform,
      ui: this.ui,
      pages: () => this.reviewPages(),
      saved: this.settings.export,
      remember: (o) => {
        this.settings.export = { format: o.format, scale: o.scale, background: o.background };
        this.scheduleSettingsSave();
      },
    }, asImage);
  }

  // -------------------------------------------------------------------- find

  openFind(): void {
    if (this.layers.open && window.innerWidth < 700) this.layers.close();
    this.find.openBar();
    void this.ink.start();
  }

  findStep(dir: 1 | -1): void {
    this.find.step(dir);
  }

  copySection(): void {
    const ed = this.editor;
    if (!ed.selection.size || ed.readOnly || this.switching || ed.presenting || this.input.busy) return;
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    reviewSection(this.comicDeps(), ed.items, new Set(ed.selection), {
      title: "Copy section",
      confirm: "Place on board",
      accept: plan => placeSection(this.ui, ed, this.renderer, plan.items),
      handoff: plan => this.deviceHandoff(undefined, plan),
    });
  }

  deviceHandoff(received?: PickedCopy, reviewed?: SectionPlan): void {
    const ed = this.editor;
    if (ed.readOnly || this.switching || ed.presenting) return;
    this.input.cancel();
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    this.serialize();
    const board = this.tabs.active, doc = this.doc;
    const current = () => board === this.tabs.active && !this.switching && !ed.readOnly &&
      !ed.presenting && !ed.inTransient && ed.items === doc.items;
    const selected = new Set(ed.selection);
    const section = (plan: SectionPlan) => sectionDocument(doc, plan.items,
      fitView(itemsBBox(plan.items), ed.viewportW, ed.viewportH, 48, 1));
    openHandoff(this.ui, this.platform, {
      title: tabById(this.tabs, board)?.name ?? "Whiteboard",
      doc,
      current,
      section: reviewed ? section(reviewed) : undefined,
      review: selected.size ? (done, cancel) => reviewSection(this.comicDeps(), doc.items, selected, {
        title: "Hand off selection",
        confirm: "Use selection",
        accept: plan => done(section(plan)),
        cancel,
      }) : undefined,
      saved: (file, copy) => this.rememberRecent(file, "saved", copy),
      receive: async (file, checked, active) => {
        if (this.tabs.tabs.length >= MAX_TABS) throw Error("Close a tab before opening another board.");
        const copy = handoffCopy(checked.doc, true);
        const failed = await this.assets.importAssets(checked.assets);
        if (failed) throw Error("A picture could not be stored. Check free space and try again.");
        if (!active()) throw Error("The board changed. Open Device handoff again.");
        const failedFonts = await this.fonts.importFiles(checked.fonts, copy.items);
        if (failedFonts) throw Error("A font could not be stored. Check free space and try again.");
        await confirmStored(checked, this.platform, active);
        if (!await this.addBoard(boardTitle(file.name), copy, null, true)) {
          throw Error("The copy could not be saved in a new tab. Your original is unchanged.");
        }
        this.rememberRecent(file, "opened", copy);
        this.ui.toast("Opened a separate copy · " + checked.code);
      },
    }, received);
  }

  async saveCopy(): Promise<void> {
    try {
      this.ui.commitNoteEdit();
      // Capture the exact scene reviewed here. Do not fetch this.doc again after awaiting a picker.
      this.serialize();
      let copy = { ...this.doc, items: this.doc.items.map(portableItem) };
      const visible = copy.items.filter(it => !isHidden(it));
      const count = copy.items.length - visible.length;
      if (count) {
        const choice = await this.ui.choose(
          "Include hidden items?",
          `There ${count === 1 ? "is 1 hidden item" : "are " + count + " hidden items"} on this board. A full copy includes tucked references and folded branches. A visible-only copy leaves them out. Your original stays the same.`,
          [
            { label: "Cancel", value: "cancel", kind: "secondary" },
            { label: "Include everything", value: "all", kind: "secondary" },
            { label: "Visible items only", value: "visible", kind: "primary" },
          ],
        );
        if (!choice || choice === "cancel") return;
        if (choice === "visible") copy = { ...copy, items: visible };
      }
      const { assets, missing } = await this.assets.exportAssets(referencedAssets(copy.items));
      const { fonts, missing: missingFonts } = await this.fonts.exportFiles(copy.items);
      if (missing || missingFonts) {
        const choice = await this.ui.choose("Missing files",
          "This copy would be missing " + [missing ? missing + " picture(s)" : "", missingFonts ? missingFonts + " font(s)" : ""].filter(Boolean).join(" and ") +
          ". Restore those files first if this board is going to another device.", [
            { label: "Cancel", value: "cancel", kind: "primary" },
            { label: "Save incomplete copy", value: "save", kind: "secondary" },
          ]);
        if (choice !== "save") return;
      }
      const file = await this.platform.saveBoardFileAs(serializeDocument(copy, new Date(), assets, fonts));
      if (!file) return;
      const name = file.name;
      const left = [missing ? `${missing} picture(s)` : "", missingFonts ? `${missingFonts} font(s)` : ""].filter(Boolean).join(" and ");
      this.ui.toast(left ? `Saved a copy as ${name}, but ${left} were missing and are not in it.` : `Saved a copy as ${name}`);
      this.rememberRecent(file, "saved", copy);
    } catch (err) {
      this.ui.toast(`Could not save the copy: ${String(err)}`, 5000);
    }
  }

  // ------------------------------------------------- all boards in one file

  /** Every board must be on disk first: the backup is packed from the saved files. */
  private async settleBoards(say: (text: string) => void): Promise<void> {
    say("Saving your boards…");
    if (this.tabsUnavailable) throw Error("Whitey could not read your board list. Check storage access and restart Whitey.");
    if (!await this.flushAll()) throw Error(this.saveProblem() + " Check free space and try again.");
  }

  /** Menu > Boards & backups > Back up all boards. */
  backupAll(): void {
    if (this.switching || this.presenter.active) return;
    this.input.cancel();
    this.ui.closePopover();
    this.finishEditing();
    openBackupAll(this.ui, {
      open: this.tabs.tabs.length,
      closed: this.tabs.closed.length,
      mobile: this.isMobile(),
      gather: async (say) => {
        await this.settleBoards(say);
        return gatherArchive(this.platform, this.tabs, this.settings.boardLabels, this.settings, (n, of) => say(`Checking board ${n} of ${of}…`));
      },
      save: async ({ manifest, boards, extras }) => {
        const started = Date.now();
        const done = await this.platform.saveArchive(archiveName(), JSON.stringify(manifest), boards, extras);
        if (done) {
          this.settings.lastBackup = started;
          this.settings.askBackup = undefined;
          this.scheduleSettingsSave();
        }
        return done;
      },
    });
  }

  /** Menu > Boards & backups > Restore all boards: they are added beside the boards here. */
  restoreAll(): void {
    if (this.switching || this.presenter.active) return;
    this.input.cancel();
    this.ui.closePopover();
    this.finishEditing();
    openRestoreAll(this.ui, {
      pick: async (say) => {
        await this.settleBoards(say);
        say("Choose your backup file.");
        const picked = await this.platform.openArchive();
        if (!picked) return null;
        const found = await inspectArchive(this.platform, picked, this.tabs, () => say("Looking inside the backup…"));
        const freshInstall = this.tabs.tabs.length === 1 && !this.tabs.closed.length && !this.editor.items.length;
        return { picked, freshInstall, ...found };
      },
      restore: async ({ picked, manifest, rows, extras }, chosen, also, say) => {
        await this.settleBoards(say);
        if (this.switching) throw Error("Another board is opening. Try again.");
        this.switching = true;
        const said: string[] = [];
        let lost = 0;
        try {
          // First what adds no boards, so a full disk is noticed before the tabs change.
          const stores = { platform: this.platform, assets: this.assets };
          if (extras && also.stuff) {
            say("Restoring My Stuff…");
            const got = await restoreStuff(stores, picked, extras);
            lost += got.lost;
            if (got.added) said.push(`Added ${got.added} to My Stuff.`);
          }
          if (extras && also.settings) lost += await unpackSettingsFiles(stores, picked, extras);
          if (chosen.size) said.unshift(await this.restoreBoards(picked, manifest, rows, extras, chosen, (n) => (lost += n), say));
        } finally {
          this.switching = false;
          this.afterTabsChanged();
        }
        if (lost) said.push(`${lost} picture or font file${lost === 1 ? "" : "s"} could not be brought back.`);
        if (extras && also.settings) {
          said.push("Your preferences are back.");
          await this.useRestoredSettings(extras.settings, said.join(" "));
        }
        return said.join(" ");
      },
      done: () => void this.platform.closeArchive().catch(() => {}),
    });
  }

  /** Every part of Whitey reads its settings when it starts, so it starts again with the restored ones. */
  private async useRestoredSettings(backup: Record<string, unknown>, message: string): Promise<void> {
    if (!(await this.flushAll())) throw Error(this.saveProblem());
    if (this.settingsTimer) clearTimeout(this.settingsTimer);
    this.settingsTimer = null;
    this.settings = mergeSettings(this.settings, backup);
    await this.platform.saveSettings(this.settings);
    sessionStorage.setItem(AFTER_RELOAD, message);
    location.reload();
  }

  /** The boards of a restore. Returns what to tell her. */
  private async restoreBoards(
    picked: PickedArchive, manifest: ArchiveManifest, rows: ArchiveRow[], extras: ArchiveExtras | null,
    chosen: ReadonlySet<string>, lose: (files: number) => void, say: (text: string) => void,
  ): Promise<string> {
    const ed = this.editor;
    // A fresh install starts with one empty board. It makes room for hers.
    const blank = this.tabs.tabs.length === 1 && !ed.items.length && !ed.spots.length && !ed.readOnly;
    const here = new Set((await this.platform.listBoards()).map((b) => b.id));
    const plan = planRestore(this.tabs, this.settings.boardLabels, manifest, chosen, here, blank);
    const links = new Map([...rows.filter((r) => r.here).map((r) => [r.board.id, r.here!] as const), ...plan.ids]);
    const listed = new Set([...this.tabs.tabs, ...this.tabs.closed].map((t) => t.id));
    lose(await storeArchive({ platform: this.platform, assets: this.assets, fonts: this.fonts }, picked, plan.ids, links, listed,
      (n, of) => say(`Restoring board ${n} of ${of}…`)));
    if (extras) await restoreScripts(extras, plan.ids);
    await this.showRestored(plan.tabs);
    this.setLabels(plan.labels);
    const n = plan.ids.size;
    return [
      `Restored ${n} board${n === 1 ? "" : "s"}.`,
      plan.closed ? `${plan.closed === n ? (n === 1 ? "It is" : "They are") : `${plan.closed} of them ${plan.closed === 1 ? "is" : "are"}`} closed. Find ${plan.closed === 1 ? "it" : "them"} in Boards.` : "",
    ].filter(Boolean).join(" ");
  }

  /** Put the restored boards in the tab list, or leave everything as it was if the list can't be saved. */
  private async showRestored(next: TabList): Promise<void> {
    const before = this.tabs;
    const old = before.active;
    const moving = next.active !== old;
    if (moving) await this.leaveBoard();
    this.tabs = next;
    const saved = await this.saveTabList();
    if (!saved) this.tabs = before;
    if (moving) {
      const session = this.sessions.get(old);
      this.sessions.delete(old);
      await this.loadBoard(this.tabs.active, saved ? undefined : session);
    }
    if (!saved) throw Error("The list of boards could not be saved. Check free space and try again. Your boards are unchanged.");
  }

  private async reviewFiles(reviewed?: import("./platform/platform").FileCandidate[]) {
    // My Stuff lives in IndexedDB, outside the native workspace and backup scan.
    // Check it afresh both before previewing and before removing anything.
    const entries = await shelf.list();
    if (this.switching || this.tabsUnavailable || this.editor.readOnly || this.editor.inTransient)
      throw new Error("Finish editing or reopen a writable board first.");
    const keep = new Set(this.fonts.library.map(f => f.file));
    const seen = new Set<Item>();
    const keepBrush = (b: TipBrush) => {
      keep.add(b.tip);
      if (b.grain) keep.add(b.grain);
    };
    for (const b of [...this.editor.brushes.map(b => b.brush), this.editor.brush, ...this.editor.favorites.map(p => p.brush)])
      if (typeof b === "object") keepBrush(b);
    const protect = (items: readonly Item[]) => {
      for (const item of items) {
        if (seen.has(item)) continue;
        seen.add(item);
        if (item.type === "image") keep.add(item.src);
        if (item.type === "note" && item.photo) keep.add(item.photo);
        if (item.type === "link" && item.preview) keep.add(item.preview);
        if (item.type === "text" && item.font) keep.add(item.font);
        if (item.type === "stroke" && typeof item.brush === "object") keepBrush(item.brush);
      }
    };
    const history = (h: HistoryState) => {
      for (const entry of [...h.undo, ...h.redo]) {
        protect(entry.before);
        protect(entry.after);
      }
    };
    for (const entry of entries) {
      const items = parseClip(entry.clip, { strict: true });
      if (!items) throw Error("Couldn’t check every saved entry in My Stuff. No files were removed.");
      protect(items);
    }
    protect(this.editor.items);
    history(this.editor.history.save());
    for (const session of this.sessions.values()) {
      if (session.unsaved) protect(parseDocument(session.unsaved).doc.items);
      history(session.history);
    }
    return this.platform.reviewFiles([...keep], reviewed);
  }

  async showBackups(): Promise<void> {
    let list;
    const board = this.tabs.active;
    const boardName = tabById(this.tabs, board)?.name ?? "this board";
    try {
      list = (await this.platform.listBackups()).filter((b) => backupBoard(b.name) === board);
    } catch (err) {
      this.ui.toast(`Could not list backups: ${String(err)}`);
      return;
    }
    const where = await this.platform.dataLocation().catch(() => "");
    this.ui.openDialog((root, close) => {
      root.classList.add("backup-dlg");
      const showList = () => {
        root.replaceChildren();
        root.insertAdjacentHTML(
          "beforeend",
          `<h2>${ICONS.backup} Restore from a backup</h2><p></p>`,
        );
        root.querySelector("p")!.textContent =
          this.tabs.tabs.length > 1 || this.tabs.closed.length
            ? `Automatic copies of “${boardName}”, the board on screen (each board keeps its own). Tap one to see what's in it before you restore it.`
            : "Whitey keeps automatic copies of your board. Tap one to see what's in it before you restore it.";
        const box = document.createElement("div");
        box.className = "backup-list";
        if (list.length === 0) box.innerHTML = `<p>No backups yet. Whitey makes one on startup and every ${sanitizeBackupMinutes(this.settings.backupMinutes)} minutes while you draw.</p>`;
        for (const b of list.slice(0, 60)) {
          const btn = document.createElement("button");
          btn.innerHTML = `<span></span><small></small>`;
          btn.querySelector("span")!.textContent = friendlyTime(b.modified);
          btn.querySelector("small")!.textContent = `${backupReason(b.name)} · ${Math.max(1, Math.round(b.size / 1024))} KB`;
          btn.onclick = () => void showPreview(b);
          box.append(btn);
        }
        const foot = document.createElement("p");
        foot.style.fontSize = "12.5px";
        foot.textContent = where ? `Boards and backups are kept in ${where}` : "";
        const actions = document.createElement("div");
        actions.className = "actions";
        const c = document.createElement("button");
        c.className = "secondary";
        c.textContent = "Close";
        c.onclick = close;
        const all = document.createElement("button");
        all.className = "secondary";
        all.textContent = "Restore all boards from a file";
        all.onclick = () => this.restoreAll();
        actions.append(all, c);
        root.append(box, foot, actions);
      };

      // Step two: what the backup holds, how it compares with the board now, and a
      // clear warning before anything is replaced.
      const showPreview = async (b: (typeof list)[number]) => {
        let res;
        try {
          res = parseDocument(await this.platform.readBackup(b.name));
        } catch (err) {
          this.ui.toast(`That backup could not be read: ${String(err)}`, 5000);
          return;
        }
        if (res.droppedItems) {
          this.ui.toast("This backup has damaged items. Choose an intact copy to restore. Your board is unchanged.", 6000);
          return;
        }
        const when = friendlyTime(b.modified);
        const backupSum = summarizeItems(res.doc.items);
        const nowSum = summarizeItems(this.editor.items);
        root.replaceChildren();
        root.insertAdjacentHTML("beforeend", `<h2>${ICONS.backup} <span></span></h2>`);
        root.querySelector("h2 span")!.textContent = `Backup from ${when}`;
        const pic = document.createElement("div");
        pic.className = "backup-preview";
        pic.append(previewCanvas(this.renderer, res.doc.items, 460, 220, paperColor(res.doc.look ?? DEFAULT_LOOK)));
        const facts = document.createElement("div");
        facts.className = "backup-facts";
        const line = (label: string, text: string) => {
          const p = document.createElement("p");
          p.innerHTML = "<b></b> <span></span>";
          p.querySelector("b")!.textContent = label;
          p.querySelector("span")!.textContent = text;
          return p;
        };
        facts.append(line("Made:", backupReason(b.name)), line("In this backup:", describeSummary(backupSum)));
        if (backupSum.writing.length) {
          const ul = document.createElement("ul");
          ul.className = "backup-writing";
          for (const w of backupSum.writing) {
            const li = document.createElement("li");
            li.textContent = `“${w}”`;
            ul.append(li);
          }
          facts.append(ul);
        }
        facts.append(line("Your board now:", describeSummary(nowSum)));
        const compare = document.createElement("p");
        compare.className = "backup-compare";
        compare.textContent = compareSummaries(backupSum, nowSum);
        facts.append(compare);
        const warn = document.createElement("div");
        warn.className = "warn-box";
        warn.setAttribute("role", "alert");
        warn.innerHTML = "<b>Restoring replaces everything on your board now.</b> <span></span>";
        warn.querySelector("span")!.textContent =
          "Whitey saves a copy of your current board first. Use Undo to bring it back, including the paper and saved places.";
        const actions = document.createElement("div");
        actions.className = "actions";
        const back = document.createElement("button");
        back.className = "secondary";
        back.textContent = "Back to the list";
        back.onclick = showList;
        const restore = document.createElement("button");
        restore.className = "primary danger";
        restore.textContent = "Restore this backup";
        restore.onclick = async () => {
          restore.disabled = back.disabled = true;
          try {
            if (board !== this.tabs.active || this.editor.readOnly) throw new Error("Reopen the board before restoring.");
            const { items, look, spots } = this.editor;
            if (!await this.autosaver.snapshot("before-restore")) throw new Error("Could not back up the current board. Nothing was replaced.");
            if (!restore.isConnected || !this.ui.dialog.open) return;
            if (this.switching || board !== this.tabs.active || this.editor.readOnly || this.editor.inTransient ||
                this.editor.items !== items || this.editor.look !== look || this.editor.spots !== spots)
              throw new Error("The board changed. Reopen the backup to review it.");
            this.editor.restoreBackup(res.doc);
            close();
            const tip = this.isMobile() ? "Tap Undo to go back." : "Press Ctrl+Z to undo.";
            this.ui.toast(`Restored the backup from ${when}. ${tip}`, 4000);
          } catch (err) {
            restore.disabled = back.disabled = false;
            this.ui.toast(`That backup could not be restored: ${String(err)}`, 5000);
          }
        };
        actions.append(back, restore);
        root.append(pic, facts, warn, actions);
        back.focus();
      };
      showList();
    });
  }

  // ---------------------------------------------------------------- help

  openManual(topic?: string): void {
    if (this.tour.active) this.tour.end(false);
    this.ui.closePopover();
    if (!this.manual.open) this.layers.close();
    this.manual.toggle(topic);
  }

  addLinkCard(url: string, at: Vec | null = null): void {
    this.ui.closePopover();
    this.links.addCard(url, at);
  }

  openLink(url: string): void {
    void this.links.open(url);
  }

  refreshLink(id: string): void {
    this.links.refresh(id);
  }

  insertPdf(): void {
    this.ui.closePopover();
    if (this.editor.focusFrameId) return this.editor.onFocusBlocked?.();
    if (this.editor.readOnly) return;
    const board = this.tabs.active;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/pdf,.pdf";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file && board === this.tabs.active) this.openPdf(file, null);
    };
    input.click();
  }

  private openPdf(file: File, at: Vec | null): void {
    if (this.editor.focusFrameId) return this.editor.onFocusBlocked?.();
    const board = this.tabs.active;
    const current = () => !this.switching && !this.presenter.active && board === this.tabs.active;
    if (!current() || this.editor.readOnly || this.ui.dialog.open) return;
    importPdf({ ui: this.ui, editor: this.editor, assets: this.assets, current, fit: b => this.viewFor(b) }, file, at);
  }

  insertPicture(): void {
    this.ui.closePopover();
    if (!this.editor.readOnly) this.clipboard.pickPictures();
  }

  toggleLayers(): void {
    this.ui.closePopover();
    this.layers.toggle();
  }

  startTour(): void {
    if (this.installingUpdate) return;
    this.manual.close();
    this.layers.close();
    this.ui.closePopover();
    if (this.ui.dialog.open) this.ui.dialog.close();
    this.tour.start();
  }

  toggleMiniMap(): void {
    this.miniMap.toggle();
  }

  openReplay(): void {
    if (this.openingReplay || this.switching || this.presenter.active || this.ui.dialog.open) return;
    this.ui.commitNoteEdit();
    this.input.cancel();
    this.recording.pause();
    this.openingReplay = true;
    const id = this.tabs.active;
    void this.recording.open(id).then(() => {
      if (this.tabs.active === id && !this.switching && !this.presenter.active && !this.ui.dialog.open) {
        showReplay(this.ui, this.editor, this.recording, this.renderer, this.assets, this.platform,
          tabById(this.tabs, id)?.name ?? "Board");
      }
    }).catch(() => this.ui.toast("Can’t open the recording. Your drawing is safe and the replay was left untouched.", 6000))
      .finally(() => { this.openingReplay = false; });
  }

  presentFrames(id: string) {
    this.presenter.start(id);
  }

  togglePresent(): void {
    this.presenter.toggle();
  }

  isPresenting(): boolean {
    return this.presenter.active;
  }

  dismissOverlays(): boolean {
    if (this.find.open) {
      this.find.close();
      return true;
    }
    if (this.tour.active) {
      this.tour.end(false);
      return true;
    }
    if (this.manual.open) {
      this.manual.close();
      return true;
    }
    if (this.pageReview.dismiss() || this.connected.dismissPin()) return true;
    if (!this.editor.focusFrameId) return false;
    if (this.layers.open) {
      this.layers.close();
      return true;
    }
    this.ui.closePopover();
    this.input.cancel();
    return this.editor.leaveFrameFocus();
  }

  /** Android Back also closes Layers, which stays open for Escape on a desktop. */
  closeLayers(): boolean {
    if (!this.layers.open) return false;
    this.layers.close();
    return true;
  }

  stopPresenting(): boolean {
    if (!this.presenter.active) return false;
    this.presenter.stop();
    return true;
  }

  // ----------------------------------------------------------------- touch

  isMobile(): boolean {
    return this.platform.mobile;
  }

  canCheckForUpdates(): boolean {
    return this.platform.canAutoUpdate() || (this.platform.kind === "browser" && !this.platform.mobile);
  }

  fingerDraws(): boolean {
    return this.input.fingerDraws;
  }

  toggleFingerDraws(): void {
    const on = !this.input.fingerDraws;
    this.input.fingerDraws = on;
    this.settings.fingerDraws = on;
    this.scheduleSettingsSave();
    this.ui.toast(on ? "One finger now draws. Two fingers move and zoom." : "One finger now moves the board. Draw with your pen.");
  }

  /** The first time a pen is used, fingers switch to moving the board (unless she chose otherwise). */
  private onPenSeen(): void {
    if (this.settings.fingerDraws !== undefined || !this.input.fingerDraws) return;
    if (!matchMedia("(pointer: coarse)").matches && !this.platform.mobile) return; // a desktop tablet: fingers don't touch the screen
    this.input.fingerDraws = false;
    this.settings.fingerDraws = false;
    this.scheduleSettingsSave();
    this.ui.toast("Pen found: draw with the pen, and use your finger to move the board. Preferences > General > Draw with finger changes this.", 5000);
  }

  // --------------------------------------------------------------- startup

  /** Off by default; she turns it on in Preferences > General. Windows keeps the setting (a per-user Run entry). */
  async toggleAutostart(): Promise<void> {
    const on = !this.autostart;
    try {
      await this.platform.setAutostart(on);
      this.autostart = on;
      this.ui.toast(
        on
          ? "Whitey will open by itself when you turn on your computer, just as you left it."
          : "Whitey won't open by itself anymore. Open it from the Start menu when you need it.",
        4500,
      );
    } catch (err) {
      this.autostart = await this.platform.isAutostartEnabled().catch(() => this.autostart);
      this.ui.toast(`Could not change the startup setting: ${String(err)}`);
    }
  }

  // ---------------------------------------------------------------- window

  isPinned(): boolean {
    return !!this.settings?.alwaysOnTop;
  }

  togglePin(): void {
    if (this.platform.mobile) return; // Android: Whitey is always full screen
    void this.applyPin(!this.isPinned(), true);
  }

  private async applyPin(on: boolean, announce: boolean): Promise<void> {
    try {
      await this.platform.setAlwaysOnTop(on);
      this.settings.alwaysOnTop = on;
      this.scheduleSettingsSave();
      if (announce) this.ui.toast(on ? "Pinned: Whitey stays on top of other windows" : "Unpinned: Whitey behaves like a normal window");
    } catch (err) {
      this.ui.toast(`Could not change the pin: ${String(err)}`);
    }
    this.ui.refreshToolbar();
  }

  // ------------------------------------------------------------ preferences

  /** Shortcuts and saving choices from settings.json, checked and put in effect. */
  private applySavedPrefs(): void {
    const s = this.settings;
    const keys = sanitizeKeyOverrides(s.keybinds);
    s.keybinds = Object.keys(keys).length ? keys : undefined;
    keymap.set(keys);
    this.applyWheel(sanitizeWheel(s.wheel));
    s.theme = sanitizeTheme(s.theme) === "light" ? undefined : sanitizeTheme(s.theme);
    theme.start(this.platform, sanitizeTheme(s.theme));
    s.autosave = sanitizeAutosave(s.autosave) === "instant" ? undefined : sanitizeAutosave(s.autosave);
    s.backupMinutes = sanitizeBackupMinutes(s.backupMinutes) === 10 ? undefined : sanitizeBackupMinutes(s.backupMinutes);
    const list = sanitizePalettes(s.palettes ?? undefined);
    colors.set(list, sanitizeActivePalette(s.palette, list));
    s.palettes = isDefaultPalettes(list) ? undefined : list;
    s.palette = colors.activeId === list[0].id ? undefined : colors.activeId;
    const toolbar = sanitizeToolbar(s.toolbar);
    s.toolbar = toolbarSettings(toolbar);
    this.ui.setToolbarLayout(toolbar);
    this.tabStrip.place();
    this.applySaving();
  }

  /** The mouse wheel: scroll the board or zoom (Ctrl+wheel does the other). */
  private applyWheel(mode: WheelMode): void {
    this.input.wheelMode = mode;
    keymap.setWheel(mode);
    this.settings.wheel = mode === "scroll" ? undefined : mode;
  }

  private setTheme(mode: ThemeMode): void {
    theme.set(mode);
    this.settings.theme = mode === "light" ? undefined : mode;
    this.scheduleSettingsSave();
  }

  private applySaving(): void {
    this.autosaver.setTiming(autosaveTiming(sanitizeAutosave(this.settings.autosave)));
    this.autosaver.setSnapshotEvery(sanitizeBackupMinutes(this.settings.backupMinutes) * 60 * 1000);
    if (this.autosaver.status === "pending") this.onSaveStatus("pending");
  }

  openPreferences(section?: string): void {
    this.dismissOverlays();
    this.ui.closePopover();
    this.ui.openDialog((root, close) =>
      buildPreferences(
        root,
        close,
        {
          mobile: this.platform.mobile,
          penControls: () => this.editor.penControls,
          changePenControls: value => {
            this.editor.penControls = value;
            this.settings.penControls = value;
            this.scheduleSettingsSave();
          },
          fingerDraws: () => this.input.fingerDraws,
          setFingerDraws: (on) => {
            if (on !== this.input.fingerDraws) this.toggleFingerDraws();
          },
          alignmentGuides: () => this.editor.alignmentGuides,
          setAlignmentGuides: (on) => {
            this.editor.alignmentGuides = on;
            this.onToolPrefsChanged();
          },
          connectOnHold: () => this.editor.connectOnHold,
          setConnectOnHold: (on) => {
            this.editor.connectOnHold = on;
            this.onToolPrefsChanged();
          },
          straighten: () => this.editor.straighten,
          setStraighten: (on) => {
            this.editor.straighten = on;
            this.onToolPrefsChanged();
          },
          steady: (tool) => (tool === "highlighter" ? this.editor.hlSteady : this.editor.steady),
          setSteady: (tool, level) => {
            this.editor.setSteady(tool, level);
            this.onToolPrefsChanged();
          },
          canAutoUpdate: () => this.platform.canAutoUpdate(),
          autoUpdate: () => this.settings.autoUpdate !== false,
          setAutoUpdate: (on) => {
            this.settings.autoUpdate = on;
            if (on) this.scheduleUpdateCheck(UPDATE_ONLINE_MS);
            this.scheduleSettingsSave();
          },
          canAutostart: () => this.platform.canAutostart(),
          autostartOn: () => this.autostart,
          pinned: () => this.isPinned(),
          setPinned: async (on) => {
            if (on !== this.isPinned()) await this.applyPin(on, false);
          },
          setAutostart: async (on) => {
            if (on !== this.autostart) await this.toggleAutostart();
          },
          autosave: () => sanitizeAutosave(this.settings.autosave),
          setAutosave: (m: AutosaveMode) => {
            this.settings.autosave = m === "instant" ? undefined : m;
            this.applySaving();
            this.scheduleSettingsSave();
          },
          remindBackup: () => this.settings.remindBackup !== false,
          setRemindBackup: (on) => {
            this.settings.remindBackup = on ? undefined : false;
            this.scheduleSettingsSave();
          },
          askNewBoard: () => this.settings.askNewBoard === true,
          setAskNewBoard: (on: boolean) => {
            this.settings.askNewBoard = on || undefined;
            this.scheduleSettingsSave();
          },
          reviewFiles: batch => this.reviewFiles(batch),
          backupMinutes: () => sanitizeBackupMinutes(this.settings.backupMinutes),
          setBackupMinutes: (n: BackupMinutes) => {
            this.settings.backupMinutes = n === 10 ? undefined : n;
            this.applySaving();
            this.scheduleSettingsSave();
          },
          palettes: () => colors.list.map(clonePalette),
          activePalette: () => colors.activeId,
          setPalettes: (list, active) => this.setPalettes(list, active),
          noteColor: () => this.editor.noteColor,
          setNoteColor: (hex) => {
            this.editor.setNoteColor(hex);
            this.onToolPrefsChanged();
          },
          hlColor: () => this.editor.pickedHl,
          setHlColor: (hex) => {
            this.editor.hlColor = hex;
            this.editor.emit("tool");
            this.onToolPrefsChanged();
          },
          toolbar: () => this.ui.toolbarLayout,
          setToolbar: (t) => {
            this.ui.setToolbarLayout(t);
            this.setToolbar(t);
          },
          isPhone: () => this.ui.isPhone(),
          customizeToolbar: () => this.ui.startCustomize(),
          fonts: this.fonts,
          addFonts: () => this.addFonts(),
          makeHandwriting: (file) => {
            void this.makeHandwriting(file).then(() => this.openPreferences("fonts"));
          },
          exportHandwriting: (file) => void this.exportHandwriting(file),
          fontsFolder: async () => {
            if (this.platform.mobile || this.platform.kind !== "tauri") return "";
            const dir = await this.platform.dataLocation().catch(() => "");
            return dir ? `${dir}${this.platform.linux ? "/" : "\\"}fonts` : "";
          },
          hasLearned: () => sumSigns.load().length > 0 || wordCorrections.load().length > 0 || hasHabits(habits.load()),
          forgetLearned: () => {
            sumSigns.forget();
            wordCorrections.forget();
            habits.forget();
          },
          sideTabs: () => !!this.settings.sideTabs,
          setSideTabs: (on) => this.setSideTabs(on),
          theme: () => theme.mode,
          setTheme: (m: ThemeMode) => this.setTheme(m),
          wheel: () => this.input.wheelMode,
          setWheel: (m: WheelMode) => {
            this.applyWheel(m);
            this.scheduleSettingsSave();
          },
          keyOverrides: () => keymap.changes,
          setKeyOverrides: (o: KeyOverrides) => {
            keymap.set(o);
            this.settings.keybinds = Object.keys(o).length ? o : undefined;
            this.scheduleSettingsSave();
          },
          resetEverything: async () => {
            keymap.set({});
            this.settings.keybinds = undefined;
            this.applyWheel("scroll");
            this.setTheme("light");
            this.settings.autosave = undefined;
            this.settings.backupMinutes = undefined;
            this.settings.askNewBoard = undefined;
            this.settings.remindBackup = undefined;
            this.settings.autoUpdate = true;
            this.editor.penControls = penControls();
            this.settings.penControls = undefined;
            this.editor.lassoFilter = "all";
            this.editor.straighten = true;
            this.editor.connectOnHold = false;
            this.editor.alignmentGuides = true;
            this.editor.steady = 0;
            this.editor.hlSteady = 0;
            this.setPalettes(defaultPalettes(), WHITEY_PALETTE.id);
            this.editor.setNoteColor(DEFAULT_NOTE_COLOR);
            this.editor.hlColor = DEFAULT_HIGHLIGHTER_COLOR;
            this.fonts.setDefault(CLASSIC);
            this.ui.setToolbarLayout(defaultToolbar());
            this.settings.toolbar = undefined;
            if (this.platform.mobile && !this.input.fingerDraws) this.toggleFingerDraws();
            if (this.autostart) await this.toggleAutostart();
            this.applySaving();
            this.onToolPrefsChanged();
            this.scheduleSettingsSave();
            this.ui.toast("Preferences are back to how Whitey came");
          },
        },
        (section as PrefsSection | undefined) ?? "general",
      ),
    );
  }

  // ---------------------------------------------------------------- settings

  private applyToolSettings(): void {
    const s = this.settings;
    const ed = this.editor;
    const tools: Tool[] = ["pen", "highlighter", "eraser", "fill", "smudge", "lasso", "hand", "shape", "note"];
    const size = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < PEN_WIDTHS.length;
    if (s.tool && tools.includes(s.tool as Tool)) ed.tool = s.tool as Tool;
    // Any color is fine now: palettes and the eyedropper reach every color.
    ed.color = normalizeHex(s.color) ?? PEN_COLORS[0].value;
    if (size(s.widthIndex)) ed.widthIndex = s.widthIndex!;
    ed.hlColor = normalizeHex(s.hlColor) ?? DEFAULT_HIGHLIGHTER_COLOR;
    ed.noteColor = normalizeHex(s.noteColor) ?? DEFAULT_NOTE_COLOR;
    ed.brushes = cleanMyBrushes(s.brushes);
    ed.brush = currentBrush(cleanBrush(s.brush));
    ed.brushSizes = cleanBrushSizes(s.brushSizes);
    ed.dash = s.dash === true;
    ed.sketchy = s.sketchy === true;
    ed.opacity = sanitizeOpacity(s.opacity) ?? 1;
    if (size(s.hlWidthIndex)) ed.hlWidthIndex = s.hlWidthIndex!;
    if (s.eraserMode === "precise" || s.eraserMode === "whole") ed.eraserMode = s.eraserMode;
    ed.lassoRect = s.lassoRect === true;
    ed.penControls = penControls(s.penControls);
    ed.favorites = sanitizeFavorites(s.favorites);
    ed.straighten = s.straighten !== false;
    ed.connectOnHold = s.connectOnHold === true;
    ed.alignmentGuides = s.alignmentGuides !== false;
    ed.steady = sanitizeSteady(s.steady?.pen);
    ed.hlSteady = sanitizeSteady(s.steady?.highlighter);
    ed.emit("tool");
  }

  onToolPrefsChanged(): void {
    const ed = this.editor;
    Object.assign(this.settings, {
      tool: ed.tool,
      color: ed.picked,
      widthIndex: ed.widthIndex,
      hlColor: ed.pickedHl,
      hlWidthIndex: ed.hlWidthIndex,
      eraserMode: ed.eraserMode,
      favorites: ed.favorites,
      straighten: ed.straighten,
      connectOnHold: ed.connectOnHold,
      alignmentGuides: ed.alignmentGuides,
      steady:
        ed.steady || ed.hlSteady
          ? { ...(ed.steady ? { pen: ed.steady } : {}), ...(ed.hlSteady ? { highlighter: ed.hlSteady } : {}) }
          : undefined,
      lassoRect: ed.lassoRect || undefined,
      noteColor: ed.noteColor === DEFAULT_NOTE_COLOR ? undefined : ed.noteColor,
      brush: ed.brush,
      brushSizes: Object.keys(ed.brushSizes).length ? ed.brushSizes : undefined,
      brushes: ed.brushes.length ? ed.brushes : undefined,
      dash: ed.dash || undefined,
      sketchy: ed.sketchy || undefined,
      opacity: ed.opacity < 1 ? ed.opacity : undefined,
    });
    this.scheduleSettingsSave();
  }

  /** Her toolbar layout, kept in settings (only what differs from Whitey's own). */
  setToolbar(t: ToolbarLayout): void {
    this.settings.toolbar = toolbarSettings(t);
    this.scheduleSettingsSave();
  }

  /** Her palettes, put in use and kept in settings (nothing is kept while she has only Whitey's own). */
  setPalettes(list: Palette[], active: string): void {
    colors.set(list, active);
    this.settings.palettes = isDefaultPalettes(colors.list) ? undefined : colors.list;
    this.settings.palette = colors.activeId === colors.list[0].id ? undefined : colors.activeId;
    this.scheduleSettingsSave();
  }

  private scheduleSettingsSave(): void {
    if (this.settingsTimer) clearTimeout(this.settingsTimer);
    this.settingsTimer = setTimeout(() => void this.saveSettingsNow(), 800);
  }

  private async saveSettingsNow(): Promise<void> {
    if (this.settingsTimer) clearTimeout(this.settingsTimer);
    this.settingsTimer = null;
    try {
      await this.platform.saveSettings(this.settings);
    } catch (err) {
      console.warn("settings not saved", err);
    }
  }

  // ---------------------------------------------------------------- updates

  /**
   * Automatic checks are silent: offline or failed checks never interrupt drawing.
   * A manual check reports the outcome. Nothing is installed without her consent.
   * Returns false when there was no answer.
   */
  async checkForUpdates(manual: boolean): Promise<boolean> {
    if (manual && this.pendingUpdate) {
      this.showUpdateDialog(this.pendingUpdate);
      return true;
    }
    if (this.checkingUpdate) return false;
    if (!manual && !navigator.onLine) return false;
    this.checkingUpdate = true;
    if (manual) this.ui.toast("Checking for updates…", 1500);
    try {
      const upd = await this.platform.checkForUpdate();
      if (upd) {
        this.pendingUpdate = upd;
        this.ui.setUpdatePill(upd.version);
        if (manual) this.showUpdateDialog(upd);
        else this.announceUpdate(upd);
      } else if (manual) {
        this.ui.toast(this.platform.canAutoUpdate() ? "Whitey is up to date" : "Updates are only available in the installed app");
      }
      return true;
    } catch (err) {
      console.warn("update check failed", err);
      if (manual) this.ui.toast("Could not check for updates right now. Whitey works fine offline; try again later.", 4500);
      return false;
    } finally {
      this.checkingUpdate = false;
    }
  }

  private updateTimer: ReturnType<typeof setTimeout> | null = null;
  private failedUpdateChecks = 0;

  /** The next automatic check. Only one is ever waiting. */
  private scheduleUpdateCheck(ms: number): void {
    if (!this.platform.canAutoUpdate()) return;
    if (this.updateTimer) clearTimeout(this.updateTimer);
    this.updateTimer = setTimeout(async () => {
      this.updateTimer = null;
      const ok = this.settings.autoUpdate === false || (await this.checkForUpdates(false));
      this.failedUpdateChecks = ok ? 0 : this.failedUpdateChecks + 1;
      if (!this.updateTimer) this.scheduleUpdateCheck(nextUpdateCheck(this.failedUpdateChecks));
    }, ms);
  }

  /** Now and then, when boards changed since the last full backup, offer one. It goes away by itself. */
  private async suggestBackup(): Promise<void> {
    const s = this.settings;
    if (s.remindBackup === false) return;
    const now = Date.now();
    if (!s.lastBackup || s.lastBackup > now) {
      // Start counting today instead of asking right after an update.
      s.lastBackup = now;
      this.scheduleSettingsSave();
      return;
    }
    const newest = Math.max(0, ...(await this.platform.listBoards()).map((b) => b.modified));
    if (!backupDue(now, s.lastBackup, s.askBackup, newest)) return;
    if (this.ui.dialog.open || this.presenter.active || this.input.busy || this.ui.isEditingNote || document.visibilityState !== "visible") {
      setTimeout(() => void this.suggestBackup(), BACKUP_REMINDER_MS);
      return;
    }
    s.askBackup = now + REMIND_AGAIN;
    this.scheduleSettingsSave();
    this.ui.toast("It's been a while since all your boards were saved in one file.", 15_000, { label: "Back up", run: () => this.backupAll() });
  }

  /**
   * An automatic check found an update: pop up what's new (once per version per
   * session), and send a Windows notification if Whitey is not in front. The pop-up
   * waits until she pauses, so it never lands in the middle of a stroke or a note.
   */
  private announceUpdate(upd: UpdateInfo): void {
    if (this.announced.has(upd.version)) return;
    this.announced.add(upd.version);
    if (!this.windowFocused || document.visibilityState === "hidden") {
      void this.platform.notifyUpdate(upd.version);
    }
    const tryShow = () => {
      if (this.pendingUpdate !== upd) return;
      const idle =
        document.visibilityState === "visible" &&
        !this.input.busy &&
        !this.ui.isEditingNote &&
        !this.ui.dialog.open &&
        !this.tour.active &&
        performance.now() - this.lastInputAt > UPDATE_POPUP_IDLE_MS;
      if (idle) this.showUpdateDialog(upd, true);
      else setTimeout(tryShow, 1000);
    };
    tryShow();
  }

  private showUpdateDialog(upd: UpdateInfo, automatic = false): void {
    // On Android, Android's own installer applies the new version (she taps Update
    // there); on Windows the updater installs it and Whitey restarts itself.
    const android = this.platform.mobile;
    this.ui.openDialog((root, close) => {
      root.innerHTML = `<h2>${ICONS.update}</h2><p></p>`;
      root.querySelector("h2")!.append(` Whitey ${upd.version} is ready`);
      root.querySelector("p")!.textContent = `You have version ${upd.currentVersion}. Here's what's new:`;
      const notes = releaseNotes(upd.notes);
      const safe = document.createElement("p");
      safe.className = "update-safe";
      safe.textContent = android
        ? "Whitey saves all open boards and backs up this one first. When Android asks, tap Update."
        : "Whitey saves all open boards, backs up this one and reopens after the update.";
      const progress = document.createElement("progress");
      progress.hidden = true;
      const status = document.createElement("p");
      status.className = "update-status";
      status.hidden = true;
      const actions = document.createElement("div");
      actions.className = "actions";
      const later = document.createElement("button");
      later.className = "secondary";
      later.textContent = "Update later";
      later.onclick = () => {
        close();
        if (automatic) this.ui.toast(`You can update anytime with the "Update ${upd.version} ready" button at the bottom.`, 4500);
      };
      const go = document.createElement("button");
      go.className = "primary";
      go.textContent = "Update now";
      let backedUp = false;
      go.onclick = async () => {
        if (this.installingUpdate || this.switching) return;
        this.installingUpdate = true;
        const blockCancel = (event: Event) => event.preventDefault();
        this.ui.dialog.addEventListener("cancel", blockCancel);
        go.disabled = later.disabled = true;
        status.hidden = false;
        try {
          status.textContent = "Saving open boards…";
          if (!await this.flushAll()) {
            status.textContent = this.saveProblem() + " Check free space and try again. The update is on hold.";
            go.disabled = later.disabled = false;
            return;
          }
          if (!backedUp) {
            if (!this.editor.readOnly && !await this.autosaver.snapshot("before-update"))
              throw new Error("Whitey could not back up this board. Check free space and try again.");
            await this.saveSettingsNow();
            backedUp = true;
          }
          if (!root.isConnected || !this.ui.dialog.open) return;
          progress.hidden = false;
          progress.removeAttribute("value");
          status.textContent = "Downloading…";
          const outcome = await upd.install((got, total) => {
            if (total) {
              progress.max = total;
              progress.value = got;
            }
          });
          if (outcome === "installed") {
            status.textContent = "Restarting…";
            await this.platform.relaunch();
            return;
          }
          progress.hidden = true;
          safe.hidden = true; // the next step replaces it
          go.disabled = later.disabled = false;
          if (outcome === "installer-open") {
            status.textContent =
              "Android's installer is open: tap Update there. Whitey closes for a moment while it updates. Open it again and your board will be right where you left it.";
            go.textContent = "Open the installer again";
            later.textContent = "Close";
          } else {
            status.textContent =
              "Android needs your OK once: turn on “Allow from this source” for Whitey, then come back here and tap Update now.";
          }
        } catch (err) {
          const why = err instanceof Error ? err.message : String(err);
          status.textContent = backedUp
            ? `The update did not complete (${why}). Whitey is still open and your board is safe.`
            : `The update is on hold. ${why}`;
          go.disabled = later.disabled = false;
          progress.hidden = true;
        } finally {
          this.ui.dialog.removeEventListener("cancel", blockCancel);
          this.installingUpdate = false;
        }
      };
      actions.append(later, go);
      root.append(notes, safe, progress, status, actions);
      root.classList.add("update-dlg");
    });
  }

  /** Menu > Help & updates > Release notes: what each version brought, from the changelog that ships inside the app. */
  showReleaseNotes(): void {
    this.ui.closePopover();
    const notes = parseChangelog(changelog, 15);
    this.ui.openDialog((root, close) => {
      root.classList.add("notes-dlg");
      const h = document.createElement("h2");
      h.innerHTML = `${ICONS.releaseNotes}<span>What's new in Whitey</span>`;
      const hint = document.createElement("p");
      hint.className = "dlg-sub";
      hint.textContent = `You have version ${__APP_VERSION__}. Newest first.`;
      const list = document.createElement("div");
      list.className = "notes-list";
      for (const r of notes) {
        const sec = document.createElement("section");
        sec.dataset.version = r.version;
        const t = document.createElement("h3");
        t.textContent = `Version ${r.version}`;
        if (r.version === __APP_VERSION__) {
          const you = document.createElement("span");
          you.className = "notes-you";
          you.textContent = "You have this one";
          t.append(you);
        }
        const ul = document.createElement("ul");
        for (const item of r.items) {
          const li = document.createElement("li");
          li.textContent = item;
          ul.append(li);
        }
        sec.append(t, ul);
        list.append(sec);
      }
      const actions = document.createElement("div");
      actions.className = "actions";
      const c = document.createElement("button");
      c.className = "primary";
      c.textContent = "Close";
      c.onclick = close;
      actions.append(c);
      root.append(h, hint, list, actions);
    });
  }

  async showAbout(): Promise<void> {
    const version = await this.platform.appVersion().catch(() => "?");
    const where = await this.platform.dataLocation().catch(() => "");
    this.ui.openDialog((root, close) => {
      root.innerHTML = `<h2>${LOGO} Whitey ${version}</h2><p>A personal whiteboard that's always there when you need it.</p>`;
      const p = document.createElement("p");
      p.style.fontSize = "13px";
      p.textContent = this.platform.mobile
        ? "Your boards and their backups are stored inside the Whitey app. Installing a new version keeps them. Before uninstalling Whitey, choose Menu > Boards & backups > Back up all boards and keep the file somewhere else."
        : where
          ? `Your boards and their backups are stored in ${where}. Updating or reinstalling Whitey never touches this folder.`
          : "";
      // The bundled fonts' license asks for its notice to travel with the fonts.
      const credits = document.createElement("details");
      credits.className = "about-fonts";
      const summary = document.createElement("summary");
      summary.textContent = "Fonts: Lora, Inter, JetBrains Mono and Caveat (SIL Open Font License 1.1)";
      const license = document.createElement("pre");
      license.textContent = fontLicenses;
      credits.append(summary, license);
      const actions = document.createElement("div");
      actions.className = "actions";
      const c = document.createElement("button");
      c.className = "primary";
      c.textContent = "Close";
      c.onclick = close;
      actions.append(c);
      const video = document.createElement("details");
      video.className = "about-fonts";
      video.innerHTML = "<summary>Video export · Mediabunny 1.66.7 (MPL 2.0)</summary><pre></pre>";
      video.querySelector("pre")!.textContent = "Source available at https://www.npmjs.com/package/mediabunny/v/1.66.7\n\n" + videoLicense;
      const rough = document.createElement("details");
      rough.className = "about-fonts";
      rough.innerHTML = "<summary>Hand-drawn shapes · Rough.js 4.6.6 (MIT)</summary><pre></pre>";
      rough.querySelector("pre")!.textContent = "Includes hachure-fill, path-data-parser, points-on-curve and points-on-path by the same author, under the same license (Copyright (c) 2020 and 2023 Preet Shihn).\n\n" + roughLicense;
      const lz = document.createElement("details");
      lz.className = "about-fonts";
      lz.innerHTML = "<summary>Obsidian drawings · lz-string 1.5.0 (MIT)</summary><pre></pre>";
      lz.querySelector("pre")!.textContent = lzLicense;
      const clipping = document.createElement("details");
      clipping.className = "about-fonts";
      clipping.innerHTML = "<summary>Joining and cutting shapes · polygon-clipping 0.15.7 (MIT)</summary><pre></pre>";
      clipping.querySelector("pre")!.textContent = "Includes splaytree (MIT, Copyright (c) 2019 Alexander Milevski) and robust-predicates (public domain).\n\n" + clippingLicense;
      const math = document.createElement("details");
      math.className = "about-fonts";
      math.innerHTML = "<summary>Equations · MathJax 3.2.2 (Apache 2.0)</summary><pre></pre>";
      math.querySelector("pre")!.textContent = mathjaxLicense;
      const sums = document.createElement("details");
      sums.className = "about-fonts";
      sums.innerHTML = "<summary>Handwritten sums · UJI Pen Characters (CC BY 4.0)</summary><pre></pre>";
      sums.querySelector("pre")!.textContent = sumSamples;
      root.append(p, credits, video, rough, clipping, lz, math, sums, actions);
    });
  }
}
