import { AssetStore } from "./editor/assets";
import { Autosaver, type SaveStatus } from "./editor/autosave";
import { Editor, PEN_COLORS, PEN_WIDTHS, type Tool } from "./editor/editor";
import { InputController } from "./editor/input";
import { referencedAssets } from "./model/assets";
import { createDocument, DocumentError, parseDocument, sanitizeOpacity, serializeDocument } from "./model/document";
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
import { DEFAULT_LOOK, type Item, type WhiteyDocument } from "./model/types";
import { sanitizeFavorites } from "./model/pens";
import type { BoardFileRef, Platform, Settings, UpdateInfo } from "./platform/platform";
import { Renderer } from "./render/renderer";
import { ClipboardController } from "./ui/clipboard";
import { openExportDialog } from "./ui/export";
import { FindBar } from "./ui/find";
import { InkIndex } from "./editor/ink-index";
import { previewCanvas, thumbnailDataUrl } from "./ui/preview";
import { ICONS, LOGO } from "./ui/icons";
import { LayersPanel } from "./ui/layers";
import { Manual, topicsFor } from "./ui/manual";
import { installShortcuts } from "./ui/shortcuts";
import { keymap } from "./ui/keymap";
import { buildPreferences, type PrefsSection } from "./ui/preferences";
import { defaultToolbar, sanitizeToolbar, toolbarSettings, type ToolbarLayout } from "./model/toolbar";
import { sanitizeKeyOverrides, type KeyOverrides } from "./model/keybinds";
import { autosaveTiming, sanitizeAutosave, sanitizeBackupMinutes, type AutosaveMode, type BackupMinutes } from "./model/prefs";
import { Tour, tourStepsFor } from "./ui/tour";
import { Presenter } from "./ui/present";
import { viewForSpot } from "./model/spots";
import { WhiteyUI, type AppActions } from "./ui/ui";

const UPDATE_FIRST_CHECK_MS = 20_000;
/** Wait this long after start before checking for a handwriting recognizer. */
const INK_START_MS = 2_500;
const UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;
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

/** Wires the editor, renderer, UI, persistence and OS integration together. */
export class WhiteyApp implements AppActions {
  readonly editor = new Editor();
  readonly renderer: Renderer;
  readonly ui: WhiteyUI;
  readonly input: InputController;
  private settings!: Settings;
  private doc: WhiteyDocument = createDocument();
  private autosaver: Autosaver;
  private pendingUpdate: UpdateInfo | null = null;
  private checkingUpdate = false;
  /** Versions already announced with the pop-up in this session ("Update later" lasts until the next start). */
  private announced = new Set<string>();
  private windowFocused = document.hasFocus();
  private lastInputAt = 0;
  private settingsTimer: ReturnType<typeof setTimeout> | null = null;
  /** "Open Whitey when Windows starts", as Windows reports it. */
  private autostart = false;
  readonly tour: Tour;
  readonly manual: Manual;
  readonly layers: LayersPanel;
  readonly assets: AssetStore;
  readonly clipboard: ClipboardController;
  readonly find: FindBar;
  /** Reads handwriting in the background so Find can search it. */
  readonly ink: InkIndex;
  readonly presenter: Presenter;

  constructor(private readonly platform: Platform) {
    const board = document.getElementById("board") as HTMLCanvasElement;
    const overlay = document.getElementById("overlay") as HTMLCanvasElement;
    this.assets = new AssetStore(platform);
    this.renderer = new Renderer(this.editor, board, overlay, this.assets);
    this.ui = new WhiteyUI(this.editor, this.renderer, this);
    this.input = new InputController(this.editor, this.renderer, document.getElementById("stage")!, {
      editNote: (id) => this.ui.editNote(id),
      commitNoteEdit: () => this.ui.commitNoteEdit(),
      addText: (at) => this.ui.addText(at),
      penSeen: () => this.onPenSeen(),
      pickColor: (at, sx, sy) => this.ui.altPick(at, sx, sy),
    });
    this.ui.input = this.input;
    this.autosaver = new Autosaver(platform, () => this.serialize(), (s, err) => this.onSaveStatus(s, err));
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
      checkForUpdates: () => void this.checkForUpdates(true),
      togglePin: () => this.togglePin(),
      toggleAutostart: () => void this.toggleAutostart(),
      openLayers: () => {
        if (!this.layers.open) this.layers.show();
      },
      insertPicture: () => this.insertPicture(),
      openFind: () => this.openFind(),
      showRecent: () => this.showRecent(),
      exportBoard: () => this.exportBoard(),
      showSpots: () => this.ui.showSpotsMenu(),
      present: () => this.presenter.start(),
      showBackground: () => this.ui.showBackgroundMenu(),
      showPens: () => this.ui.showPenMenu(),
      openPreferences: (section) => this.openPreferences(section),
      customizeToolbar: () => this.ui.startCustomize(),
      toggleFocus: () => this.ui.toggleFocusMode(),
      },
      topicsFor(platform.mobile),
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
    this.assets.onLoaded((name) => this.layers.refreshThumbnails(name));
    this.ink = new InkIndex(this.platform, this.editor);
    this.find = new FindBar(
      this.editor,
      layer,
      {
        onOpen: () => {
          if (this.tour.active) this.tour.end(false);
          this.manual.close();
          this.ui.closePopover();
        },
        insets: () => this.ui.chromeInsets(),
      },
      this.ink,
    );
    this.presenter = new Presenter(this.editor, {
      clearPanels: () => {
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
      blocked: () => this.ui.isEditingNote || this.ui.dialog.open,
      toast: (text, ms) => this.ui.toast(text, ms),
      onToolChanged: () => this.onToolPrefsChanged(),
    });
  }

  async start(): Promise<void> {
    const resize = () => this.renderer.resize(window.innerWidth, window.innerHeight);
    window.addEventListener("resize", resize);
    resize();

    this.settings = await this.platform.loadSettings();
    this.settings.recent = sanitizeRecent(this.settings.recent);
    this.applyToolSettings();
    this.applySavedPrefs();
    this.input.fingerDraws = this.settings.fingerDraws ?? true;
    if (this.settings.alwaysOnTop && !this.platform.mobile) await this.applyPin(true, false);
    if (this.platform.canAutostart())
      this.autostart = await this.platform.isAutostartEnabled().catch((err) => {
        console.warn("could not read the startup setting", err);
        return false;
      });

    await this.loadWorkspace();

    this.editor.onChange((kinds) => {
      if (kinds.has("items") || kinds.has("board")) this.autosaver.markDirty(true);
      else if (kinds.has("view")) this.autosaver.markDirty(false);
    });
    installShortcuts(this.editor, this.input, this.ui, this);
    this.platform.onCloseRequested(async () => {
      this.ui.commitNoteEdit();
      await this.autosaver.flush();
      await this.saveSettingsNow();
    });
    // Saving when the window is hidden protects against power loss while minimized.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void this.autosaver.flush();
    });

    // First time: a short, skippable tour. Not shown over a read-only or broken board.
    if (!this.settings.tourDone && !this.editor.readOnly) setTimeout(() => this.startTour(), 500);

    // Handwriting for Find: ask the device once things have settled, then read in the background.
    setTimeout(() => void this.ink.start(), INK_START_MS);

    // Automatic checks follow Preferences > Look for updates by itself (read each time).
    if (this.platform.canAutoUpdate()) {
      const auto = () => {
        if (this.settings.autoUpdate !== false) void this.checkForUpdates(false);
      };
      setTimeout(auto, UPDATE_FIRST_CHECK_MS);
      setInterval(auto, UPDATE_INTERVAL_MS);
    }
  }

  // ------------------------------------------------------------- persistence

  private serialize(): string {
    const ed = this.editor;
    this.doc = { ...this.doc, items: ed.items as WhiteyDocument["items"], view: ed.view, look: { ...ed.look }, spots: [...ed.spots] };
    return serializeDocument(this.doc);
  }

  /**
   * Load order: main workspace file, then the previous save, then the newest backup.
   * An unreadable main file is moved aside (never overwritten) before anything is saved.
   */
  private async loadWorkspace(): Promise<void> {
    let files;
    try {
      files = await this.platform.loadWorkspace();
    } catch (err) {
      console.error(err);
      this.ui.showBanner("Whitey could not open its save folder. Your drawing will not be saved until this is fixed.");
      this.editor.readOnly = false;
      this.autosaver.enabled = false;
      this.editor.load([], this.doc.view);
      this.onSaveStatus("error", err);
      return;
    }
    if (files.main === null && files.previous !== null) {
      // The main file is missing but a previous save exists (e.g. it was deleted
      // by hand): start from the previous save rather than an empty board.
      files = { main: files.previous, previous: null };
    }
    if (files.main === null) {
      // first run
      this.doc = createDocument();
      this.editor.load([], this.doc.view);
      this.editor.resetView();
      this.ui.setSaveState("New board", "saved");
      return;
    }
    try {
      const res = parseDocument(files.main);
      this.adopt(res.doc);
      if (res.migratedFrom !== null) {
        await this.autosaver.snapshot(`before-upgrade-from-v${res.migratedFrom}`, files.main);
        this.ui.toast("Your board was upgraded to the new format. A backup of the old one was kept.");
      }
      if (res.droppedItems > 0) this.ui.toast(`${res.droppedItems} damaged item(s) could not be loaded and were skipped.`, 5000);
      await this.autosaver.snapshot("session-start", files.main);
      this.ui.setSaveState("Saved", "saved");
      return;
    } catch (err) {
      if (err instanceof DocumentError && err.code === "too-new") {
        // Never overwrite a board written by a newer Whitey.
        this.editor.readOnly = true;
        this.autosaver.enabled = false;
        this.editor.load([], this.doc.view);
        this.ui.showBanner(`${err.message} Nothing will be changed until then.`);
        this.ui.setSaveState("Read-only", "readonly");
        return;
      }
      console.error("main workspace unreadable", err);
    }
    const quarantined = await this.platform.quarantineWorkspace().catch(() => null);
    const candidates: { label: string; json: () => Promise<string | null> }[] = [
      { label: "your previous save", json: async () => files.previous },
      {
        label: "the newest backup",
        json: async () => {
          const list = await this.platform.listBackups();
          return list.length ? this.platform.readBackup(list[0].name) : null;
        },
      },
    ];
    for (const c of candidates) {
      try {
        const json = await c.json();
        if (!json) continue;
        const res = parseDocument(json);
        this.adopt(res.doc);
        this.autosaver.markDirty(true);
        this.ui.toast(`Your board file was damaged, so Whitey restored ${c.label}.${quarantined ? ` The damaged file was kept as ${quarantined}.` : ""}`, 8000);
        return;
      } catch {
        /* try the next candidate */
      }
    }
    this.doc = createDocument();
    this.editor.load([], this.doc.view);
    this.editor.resetView();
    this.ui.toast(`Whitey could not read the saved board${quarantined ? ` (kept as ${quarantined})` : ""} and started a fresh one.`, 8000);
  }

  private adopt(doc: WhiteyDocument): void {
    this.doc = doc;
    this.editor.load(doc.items, doc.view, doc.look, doc.spots);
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
  }

  async saveNow(): Promise<void> {
    if (this.editor.readOnly) return;
    this.ui.commitNoteEdit();
    this.autosaver.markDirty(true);
    await this.autosaver.flush();
    await this.autosaver.snapshot("manual");
    if (this.autosaver.status === "saved") this.ui.toast("Saved, and a backup copy was made");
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
    if (file) await this.openBoardJson(file, file.json, "before-open");
  }

  /**
   * Replace the board with a board file's contents, after she confirms. The
   * current board is backed up first and the change can be undone.
   */
  private async openBoardJson(file: BoardFileRef, json: string, backupReason: string): Promise<boolean> {
    try {
      const res = parseDocument(json);
      const ok = await this.ui.confirm(
        "Open this board?",
        `“${file.name}” will replace what is on your whiteboard now. Your current board is backed up first, and you can undo this.`,
        "Open board",
      );
      if (!ok) return false;
      // Pictures travel inside board files made with "Save a copy as…".
      const failed = await this.assets.importAssets(res.assets);
      await this.autosaver.snapshot(backupReason);
      this.editor.commit(res.doc.items, "Open board", []);
      if (failed) this.ui.toast(`${failed} picture(s) in that file could not be loaded.`, 5000);
      this.editor.setView(res.doc.view);
      // The board's background and Spots come with it (they are not part of Undo).
      this.editor.setLook(res.doc.look ?? DEFAULT_LOOK);
      this.editor.setSpots(res.doc.spots ?? []);
      this.ui.toast(`Opened ${file.name}`);
      this.rememberRecent(file, "opened", res.doc.items);
      return true;
    } catch (err) {
      this.ui.toast(err instanceof DocumentError ? err.message : `Could not open the file: ${String(err)}`, 5000);
      return false;
    }
  }

  // ------------------------------------------------------------ recent boards

  recentFiles(): readonly RecentFile[] {
    return this.settings?.recent ?? [];
  }

  private rememberRecent(file: BoardFileRef, action: RecentFile["action"], items: readonly Item[]): void {
    const entry: RecentFile = { path: file.path, name: file.name, at: Date.now(), action };
    const thumb = thumbnailDataUrl(this.renderer, items);
    if (thumb) entry.thumb = thumb;
    this.settings.recent = addRecent(this.recentFiles(), entry);
    this.scheduleSettingsSave();
  }

  private forgetRecent(path: string | null): void {
    this.settings.recent = path === null ? [] : removeRecent(this.recentFiles(), path);
    this.scheduleSettingsSave();
  }

  async openRecent(entry: RecentFile): Promise<void> {
    if (this.editor.readOnly) return;
    let json: string;
    try {
      json = await this.platform.readBoardFile(entry.path);
    } catch (err) {
      console.warn("recent board unreadable", err);
      const remove = await this.ui.confirm(
        "Whitey can't find this board",
        `“${entry.name}” may have been moved, renamed or deleted${this.platform.mobile ? ", or Android no longer lets Whitey open it from here. Open it again with Open a board file…" : "."} Remove it from Recent boards?`,
        "Remove from list",
      );
      if (remove) this.forgetRecent(entry.path);
      return;
    }
    await this.openBoardJson(entry, json, "before-recent");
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
          const thumb = r.thumb ? `<img src="${r.thumb}" alt="">` : `<span class="no-thumb">${ICONS.open}</span>`;
          const where = folderOf(r.path);
          open.innerHTML = `${thumb}<span class="recent-text"><b></b><small></small></span>`;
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

  exportBoard(): void {
    this.ui.closePopover();
    this.ui.commitNoteEdit();
    openExportDialog({
      editor: this.editor,
      renderer: this.renderer,
      assets: this.assets,
      platform: this.platform,
      ui: this.ui,
      saved: this.settings.export,
      remember: (o) => {
        this.settings.export = { format: o.format, scale: o.scale, background: o.background };
        this.scheduleSettingsSave();
      },
    });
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

  async saveCopy(): Promise<void> {
    try {
      this.serialize();
      // The copy carries its pictures, so it opens complete on another computer.
      const { assets, missing } = await this.assets.exportAssets(referencedAssets(this.editor.items));
      const file = await this.platform.saveBoardFileAs(serializeDocument(this.doc, new Date(), assets));
      if (!file) return;
      const name = file.name;
      this.ui.toast(missing ? `Saved a copy as ${name}, but ${missing} picture(s) were missing and are not in it.` : `Saved a copy as ${name}`);
      this.rememberRecent(file, "saved", this.editor.items);
    } catch (err) {
      this.ui.toast(`Could not save the copy: ${String(err)}`, 5000);
    }
  }

  async showBackups(): Promise<void> {
    let list;
    try {
      list = await this.platform.listBackups();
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
          `<h2>${ICONS.backup} Restore from a backup</h2><p>Whitey keeps automatic copies of your board. Tap one to see what's in it before you restore it.</p>`,
        );
        const box = document.createElement("div");
        box.className = "backup-list";
        if (list.length === 0) box.innerHTML = "<p>No backups yet. One is made each time Whitey starts and every 10 minutes while you draw.</p>";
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
        actions.append(c);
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
        const when = friendlyTime(b.modified);
        const backupSum = summarizeItems(res.doc.items);
        const nowSum = summarizeItems(this.editor.items);
        root.replaceChildren();
        root.insertAdjacentHTML("beforeend", `<h2>${ICONS.backup} <span></span></h2>`);
        root.querySelector("h2 span")!.textContent = `Backup from ${when}`;
        const pic = document.createElement("div");
        pic.className = "backup-preview";
        pic.append(previewCanvas(this.renderer, res.doc.items, 460, 220));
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
          "Whitey saves a backup of your current board first, so you can come back to it here, and Undo (Ctrl+Z) brings it back too.";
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
            await this.autosaver.snapshot("before-restore");
            this.editor.commit(res.doc.items, "Restore backup", []);
            this.editor.setView(res.doc.view);
            this.editor.setLook(res.doc.look ?? DEFAULT_LOOK);
            this.editor.setSpots(res.doc.spots ?? []);
            close();
            this.ui.toast(`Restored the backup from ${when}. Press Ctrl+Z to undo.`, 4000);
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

  insertPicture(): void {
    this.ui.closePopover();
    if (!this.editor.readOnly) this.clipboard.pickPictures();
  }

  toggleLayers(): void {
    this.ui.closePopover();
    this.layers.toggle();
  }

  startTour(): void {
    this.manual.close();
    this.layers.close();
    this.ui.closePopover();
    if (this.ui.dialog.open) this.ui.dialog.close();
    this.tour.start();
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
    return false;
  }

  // ----------------------------------------------------------------- touch

  isMobile(): boolean {
    return this.platform.mobile;
  }

  canCheckForUpdates(): boolean {
    return !this.platform.mobile || this.platform.canAutoUpdate();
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
    this.ui.toast("Pen found: draw with the pen, and use your finger to move the board. Menu > Draw with finger changes this.", 5000);
  }

  // --------------------------------------------------------------- startup

  canAutostart(): boolean {
    return this.platform.canAutostart();
  }

  autostartOn(): boolean {
    return this.autostart;
  }

  /** Off by default; she turns it on from the menu. Windows keeps the setting (a per-user Run entry). */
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
    s.autosave = sanitizeAutosave(s.autosave) === "instant" ? undefined : sanitizeAutosave(s.autosave);
    s.backupMinutes = sanitizeBackupMinutes(s.backupMinutes) === 10 ? undefined : sanitizeBackupMinutes(s.backupMinutes);
    const list = sanitizePalettes(s.palettes ?? undefined);
    colors.set(list, sanitizeActivePalette(s.palette, list));
    s.palettes = isDefaultPalettes(list) ? undefined : list;
    s.palette = colors.activeId === list[0].id ? undefined : colors.activeId;
    const toolbar = sanitizeToolbar(s.toolbar);
    s.toolbar = toolbarSettings(toolbar);
    this.ui.setToolbarLayout(toolbar);
    this.applySaving();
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
          fingerDraws: () => this.input.fingerDraws,
          setFingerDraws: (on) => {
            if (on !== this.input.fingerDraws) this.toggleFingerDraws();
          },
          straighten: () => this.editor.straighten,
          setStraighten: (on) => {
            this.editor.straighten = on;
            this.onToolPrefsChanged();
          },
          canAutoUpdate: () => this.platform.canAutoUpdate(),
          autoUpdate: () => this.settings.autoUpdate !== false,
          setAutoUpdate: (on) => {
            this.settings.autoUpdate = on;
            this.scheduleSettingsSave();
          },
          canAutostart: () => this.platform.canAutostart(),
          autostartOn: () => this.autostart,
          setAutostart: async (on) => {
            if (on !== this.autostart) await this.toggleAutostart();
          },
          autosave: () => sanitizeAutosave(this.settings.autosave),
          setAutosave: (m: AutosaveMode) => {
            this.settings.autosave = m === "instant" ? undefined : m;
            this.applySaving();
            this.scheduleSettingsSave();
          },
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
          hlColor: () => this.editor.hlColor,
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
          keyOverrides: () => keymap.changes,
          setKeyOverrides: (o: KeyOverrides) => {
            keymap.set(o);
            this.settings.keybinds = Object.keys(o).length ? o : undefined;
            this.scheduleSettingsSave();
          },
          resetEverything: async () => {
            keymap.set({});
            this.settings.keybinds = undefined;
            this.settings.autosave = undefined;
            this.settings.backupMinutes = undefined;
            this.settings.autoUpdate = true;
            this.editor.straighten = true;
            this.setPalettes(defaultPalettes(), WHITEY_PALETTE.id);
            this.editor.setNoteColor(DEFAULT_NOTE_COLOR);
            this.editor.hlColor = DEFAULT_HIGHLIGHTER_COLOR;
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
    const tools: Tool[] = ["pen", "highlighter", "eraser", "lasso", "hand", "shape", "note"];
    const size = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < PEN_WIDTHS.length;
    if (s.tool && tools.includes(s.tool as Tool)) ed.tool = s.tool as Tool;
    // Any color is fine now: palettes and the eyedropper reach every color.
    ed.color = normalizeHex(s.color) ?? PEN_COLORS[0].value;
    if (size(s.widthIndex)) ed.widthIndex = s.widthIndex!;
    ed.hlColor = normalizeHex(s.hlColor) ?? DEFAULT_HIGHLIGHTER_COLOR;
    ed.noteColor = normalizeHex(s.noteColor) ?? DEFAULT_NOTE_COLOR;
    ed.dash = s.dash === true;
    ed.opacity = sanitizeOpacity(s.opacity) ?? 1;
    if (size(s.hlWidthIndex)) ed.hlWidthIndex = s.hlWidthIndex!;
    if (s.eraserMode === "precise" || s.eraserMode === "whole") ed.eraserMode = s.eraserMode;
    ed.favorites = sanitizeFavorites(s.favorites);
    ed.straighten = s.straighten !== false;
    ed.emit("tool");
  }

  onToolPrefsChanged(): void {
    const ed = this.editor;
    Object.assign(this.settings, {
      tool: ed.tool,
      color: ed.color,
      widthIndex: ed.widthIndex,
      hlColor: ed.hlColor,
      hlWidthIndex: ed.hlWidthIndex,
      eraserMode: ed.eraserMode,
      favorites: ed.favorites,
      straighten: ed.straighten,
      noteColor: ed.noteColor === DEFAULT_NOTE_COLOR ? undefined : ed.noteColor,
      dash: ed.dash || undefined,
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
   */
  async checkForUpdates(manual: boolean): Promise<void> {
    if (manual && this.pendingUpdate) {
      this.showUpdateDialog(this.pendingUpdate);
      return;
    }
    if (this.checkingUpdate) return;
    if (!manual && !navigator.onLine) return;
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
    } catch (err) {
      console.warn("update check failed", err);
      if (manual) this.ui.toast("Could not check for updates right now. Whitey works fine offline; try again later.", 4500);
    } finally {
      this.checkingUpdate = false;
    }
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
      void this.platform.notify(`Whitey ${upd.version} is ready`, "Open Whitey to see what's new. Update now or later, it's up to you.");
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
      root.innerHTML = `<h2>${ICONS.update} Whitey ${upd.version} is ready</h2><p></p>`;
      root.querySelector("p")!.textContent = `You have version ${upd.currentVersion}. Here's what's new:`;
      const notes = releaseNotes(upd.notes);
      const safe = document.createElement("p");
      safe.className = "update-safe";
      safe.textContent = android
        ? "Updating saves and backs up your board first. Then Android asks if you want to update Whitey: tap Update. Your board stays right where it is."
        : "Updating saves and backs up your board first, and Whitey reopens by itself in a few seconds.";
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
        go.disabled = later.disabled = true;
        status.hidden = false;
        try {
          if (!backedUp) {
            status.textContent = "Saving your board…";
            this.ui.commitNoteEdit();
            await this.autosaver.flush();
            await this.autosaver.snapshot("before-update");
            await this.saveSettingsNow();
            backedUp = true;
          }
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
          status.textContent = `The update did not complete (${why}). Nothing was changed; your board is safe.`;
          go.disabled = later.disabled = false;
          progress.hidden = true;
        }
      };
      actions.append(later, go);
      root.append(notes, safe, progress, status, actions);
      root.classList.add("update-dlg");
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
        ? "Your board and its backups are stored inside the Whitey app. Installing a new version keeps them; uninstalling Whitey deletes them, so use Menu > Save a copy as… first."
        : where
          ? `Your board and its backups are stored in ${where}. Updating or reinstalling Whitey never touches this folder.`
          : "";
      const actions = document.createElement("div");
      actions.className = "actions";
      const c = document.createElement("button");
      c.className = "primary";
      c.textContent = "Close";
      c.onclick = close;
      actions.append(c);
      root.append(p, actions);
    });
  }
}
