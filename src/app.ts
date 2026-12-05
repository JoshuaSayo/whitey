import { AssetStore } from "./editor/assets";
import { Autosaver, type SaveStatus } from "./editor/autosave";
import { Editor, PEN_COLORS, PEN_WIDTHS, type Tool } from "./editor/editor";
import { InputController } from "./editor/input";
import { referencedAssets } from "./model/assets";
import { createDocument, DocumentError, parseDocument, serializeDocument } from "./model/document";
import type { WhiteyDocument } from "./model/types";
import type { Platform, Settings, UpdateInfo } from "./platform/platform";
import { Renderer } from "./render/renderer";
import { ClipboardController } from "./ui/clipboard";
import { ICONS, LOGO } from "./ui/icons";
import { LayersPanel } from "./ui/layers";
import { Manual, topicsFor } from "./ui/manual";
import { installShortcuts } from "./ui/shortcuts";
import { Tour, tourStepsFor } from "./ui/tour";
import { WhiteyUI, type AppActions } from "./ui/ui";

const UPDATE_FIRST_CHECK_MS = 20_000;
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
    });
    this.assets.onLoaded((name) => this.layers.refreshThumbnails(name));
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
    this.applyToolSettings();
    this.input.fingerDraws = this.settings.fingerDraws ?? true;
    if (this.settings.alwaysOnTop && !this.platform.mobile) await this.applyPin(true, false);
    if (this.platform.canAutostart())
      this.autostart = await this.platform.isAutostartEnabled().catch((err) => {
        console.warn("could not read the startup setting", err);
        return false;
      });

    await this.loadWorkspace();

    this.editor.onChange((kinds) => {
      if (kinds.has("items")) this.autosaver.markDirty(true);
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

    if (this.settings.autoUpdate && this.platform.canAutoUpdate()) {
      setTimeout(() => void this.checkForUpdates(false), UPDATE_FIRST_CHECK_MS);
      setInterval(() => void this.checkForUpdates(false), UPDATE_INTERVAL_MS);
    }
  }

  // ------------------------------------------------------------- persistence

  private serialize(): string {
    this.doc = { ...this.doc, items: this.editor.items as WhiteyDocument["items"], view: this.editor.view };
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
    this.editor.load(doc.items, doc.view);
  }

  private onSaveStatus(s: SaveStatus, err?: unknown): void {
    const text: Record<SaveStatus, string> = {
      saved: "Saved",
      pending: "Editing…",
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
    if (!file) return;
    try {
      const res = parseDocument(file.json);
      const ok = await this.ui.confirm(
        "Open this board?",
        `“${file.name}” will replace what is on your whiteboard now. Your current board is backed up first, and you can undo this.`,
        "Open board",
      );
      if (!ok) return;
      // Pictures travel inside board files made with "Save a copy as…".
      const failed = await this.assets.importAssets(res.assets);
      await this.autosaver.snapshot("before-open");
      this.editor.commit(res.doc.items, "Open board", []);
      if (failed) this.ui.toast(`${failed} picture(s) in that file could not be loaded.`, 5000);
      this.editor.setView(res.doc.view);
      this.ui.toast(`Opened ${file.name}`);
    } catch (err) {
      this.ui.toast(err instanceof DocumentError ? err.message : `Could not open the file: ${String(err)}`, 5000);
    }
  }

  async saveCopy(): Promise<void> {
    try {
      this.serialize();
      // The copy carries its pictures, so it opens complete on another computer.
      const { assets, missing } = await this.assets.exportAssets(referencedAssets(this.editor.items));
      const name = await this.platform.saveBoardFileAs(serializeDocument(this.doc, new Date(), assets));
      if (name) this.ui.toast(missing ? `Saved a copy as ${name}, but ${missing} picture(s) were missing and are not in it.` : `Saved a copy as ${name}`);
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
      root.innerHTML = `<h2>${ICONS.backup} Restore from a backup</h2><p>Whitey keeps automatic copies of your board. Restoring replaces the current board, which is backed up first, and you can undo it.</p>`;
      const box = document.createElement("div");
      box.className = "backup-list";
      if (list.length === 0) box.innerHTML = "<p>No backups yet. One is made each time Whitey starts and every 10 minutes while you draw.</p>";
      for (const b of list.slice(0, 60)) {
        const btn = document.createElement("button");
        const when = new Date(b.modified).toLocaleString();
        const reason = b.name.replace(/^[\d-]+T?[\d-]*Z?-?/, "").replace(/\.whitey$/, "").replace(/-/g, " ");
        btn.innerHTML = `<span>${when}</span><small>${reason || "backup"} · ${Math.max(1, Math.round(b.size / 1024))} KB</small>`;
        btn.onclick = async () => {
          try {
            const res = parseDocument(await this.platform.readBackup(b.name));
            await this.autosaver.snapshot("before-restore");
            this.editor.commit(res.doc.items, "Restore backup", []);
            this.editor.setView(res.doc.view);
            close();
            this.ui.toast(`Restored the backup from ${when}`);
          } catch (err) {
            this.ui.toast(`That backup could not be read: ${String(err)}`, 5000);
          }
        };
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

  dismissOverlays(): boolean {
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

  // ---------------------------------------------------------------- settings

  private applyToolSettings(): void {
    const s = this.settings;
    const ed = this.editor;
    const tools: Tool[] = ["pen", "eraser", "lasso", "hand", "shape", "note"];
    if (s.tool && tools.includes(s.tool as Tool)) ed.tool = s.tool as Tool;
    if (s.color && PEN_COLORS.some((c) => c.value === s.color)) ed.color = s.color;
    if (typeof s.widthIndex === "number" && s.widthIndex >= 0 && s.widthIndex < PEN_WIDTHS.length) ed.widthIndex = s.widthIndex;
    if (s.eraserMode === "precise" || s.eraserMode === "whole") ed.eraserMode = s.eraserMode;
    ed.emit("tool");
  }

  onToolPrefsChanged(): void {
    const ed = this.editor;
    Object.assign(this.settings, { tool: ed.tool, color: ed.color, widthIndex: ed.widthIndex, eraserMode: ed.eraserMode });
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
        this.ui.toast(this.platform.kind === "tauri" ? "Whitey is up to date" : "Updates are only available in the installed app");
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
    this.ui.openDialog((root, close) => {
      root.innerHTML = `<h2>${ICONS.update} Whitey ${upd.version} is ready</h2><p></p>`;
      root.querySelector("p")!.textContent = `You have version ${upd.currentVersion}. Here's what's new:`;
      const notes = releaseNotes(upd.notes);
      const safe = document.createElement("p");
      safe.className = "update-safe";
      safe.textContent = "Updating saves and backs up your board first, and Whitey reopens by itself in a few seconds.";
      const progress = document.createElement("progress");
      progress.hidden = true;
      const status = document.createElement("p");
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
      go.onclick = async () => {
        go.disabled = later.disabled = true;
        status.hidden = false;
        status.textContent = "Saving your board…";
        try {
          this.ui.commitNoteEdit();
          await this.autosaver.flush();
          await this.autosaver.snapshot("before-update");
          await this.saveSettingsNow();
          progress.hidden = false;
          status.textContent = "Downloading…";
          await upd.install((got, total) => {
            if (total) {
              progress.max = total;
              progress.value = got;
            }
          });
          status.textContent = "Restarting…";
          await this.platform.relaunch();
        } catch (err) {
          status.textContent = `The update did not complete (${String(err)}). Nothing was changed; your board is safe.`;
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
