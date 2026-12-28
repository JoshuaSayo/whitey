// The editor talks to the operating system only through this interface.
// `tauri.ts` implements it for the desktop app; `browser.ts` is a localStorage
// stand-in used for development in a plain browser and for automated UI tests.

import type { FileFormat, ExportOptions } from "../model/export";
import type { RecentFile } from "../model/recent";

/** A board file she picked or saved: where it is, and its name to show. */
export interface BoardFileRef {
  /** Full path on Windows, a content:// address on Android, the file name in the browser stand-in. */
  path: string;
  name: string;
}

export interface Settings {
  boardLabels?: import("../model/library").Labels;
  /** Names of her folders in Boards, so an empty one stays (src/model/directory.ts); cleaned when read. */
  boardFolders?: unknown;
  /** The Boards panel: left open, and which folders are unfolded. `foldedTabs` are the folders folded in the tab strip. */
  boardsPanel?: { open?: boolean; expanded?: string[]; foldedTabs?: string[] };
  /** The tabs run down the left side; unset = along the top. */
  sideTabs?: boolean;
  /** "dark" or "device"; unset = light (see src/model/prefs.ts). */
  theme?: string;
  penControls?: import("../model/pen-controls").PenControls;
  alwaysOnTop: boolean;
  tool?: string;
  color?: string;
  widthIndex?: number;
  eraserMode?: "precise" | "whole";
  /** The select tool drags a rectangle (true) or draws a freeform lasso (unset). */
  lassoRect?: boolean;
  autoUpdate: boolean;
  /** Set once the welcome tour was finished or skipped. */
  tourDone?: boolean;
  /**
   * Touch screens: one finger draws (true) or moves the board (false). Unset means
   * "draw until a pen is first used", then it is saved as false.
   */
  fingerDraws?: boolean;
  /** Board files she opened or saved a copy of, newest first (see src/model/recent.ts). */
  recent?: RecentFile[];
  /** The last export choices, so the dialog opens the way she left it. */
  export?: Partial<ExportOptions>;
  /** The highlighter's own color and size. */
  hlColor?: string;
  hlWidthIndex?: number;
  /** Three saved pens (see src/model/pens.ts); checked with sanitizeFavorites when read. */
  favorites?: unknown;
  /** Hold the pen still at the end of a stroke to make a clean shape (on unless she turned it off). */
  straighten?: boolean;
  connectOnHold?: boolean;
  alignmentGuides?: boolean;
  /** Steady lines for the pen and the highlighter (0 to 10, left out at 0). */
  steady?: { pen?: number; highlighter?: number };
  /** Her changed keyboard shortcuts only (see src/model/keybinds.ts); checked with sanitizeKeyOverrides when read. */
  keybinds?: unknown;
  /** How often the board is saved (see src/model/prefs.ts). Unset = right away. */
  autosave?: string;
  /** Minutes between backup copies while the board changes. Unset = 10. */
  backupMinutes?: number;
  /** Her color palettes (see src/model/palettes.ts); unset = only Whitey's own, unchanged. */
  palettes?: unknown;
  /** Id of the palette on the toolbar; unset = the first. */
  palette?: string;
  /** Paper color for new sticky notes ("#rrggbb"); unset = Lemon. */
  noteColor?: string;
  /** New pen lines and shapes are dashed. */
  dash?: boolean;
  /** New shapes and connectors look hand-drawn. */
  sketchy?: boolean;
  /** The Pen tool's brush, her size per brush, and the brushes she added (src/model/brushes.ts, cleaned when read). */
  brush?: unknown;
  brushSizes?: Record<string, number>;
  brushes?: unknown;
  /** How solid new pen lines and shapes are (0.1 to 1); unset = fully. */
  opacity?: number;
  /** Her toolbar: order, hidden buttons, where it sits, the phone dock (see src/model/toolbar.ts); unset = Whitey's own. */
  toolbar?: unknown;
  /** Ask "Save your progress first?" before every new board (unset = only when something is unsaved). */
  askNewBoard?: boolean;
  /** What the mouse wheel does on the board: "zoom", or unset = scroll (see src/model/prefs.ts). */
  wheel?: string;
  /** Fonts she added: [{ file, name }] (see src/model/fonts.ts); checked with sanitizeFontLibrary when read. */
  fonts?: unknown;
  /** The font new text boxes start with (one of Whitey's or a file in `fonts`); unset = Classic. */
  textFont?: string;
  /** When all boards were last backed up (or when Whitey began counting), in ms. */
  lastBackup?: number;
  /** Don't suggest a backup before this time, in ms. */
  askBackup?: number;
  /** Suggest a backup now and then (on unless she turned it off). */
  remindBackup?: boolean;
}

export const defaultSettings = (): Settings => ({ alwaysOnTop: false, autoUpdate: true });

export interface BackupInfo {
  name: string;
  /** Milliseconds since epoch. */
  modified: number;
  size: number;
}

/** A board file in the data folder (see src/model/tabs.ts). */
export interface BoardFileInfo {
  id: string;
  /** Milliseconds since epoch. */
  modified: number;
  size: number;
}

export interface WorkspaceFiles {
  main: string | null;
  /** The previous good save, kept next to the main file. */
  previous: string | null;
}

/**
 * What "Update now" ended with: installed (the desktop app then restarts itself),
 * or on Android, the system installer is open and waits for her tap, or Android
 * first needs her OK to let Whitey install apps.
 */
export type InstallOutcome = "installed" | "installer-open" | "needs-permission";

/** Can this device read handwriting for Find? */
export interface InkStatus {
  available: boolean;
  /** Android: the handwriting model has to be downloaded once (she is asked first). */
  needsDownload?: boolean;
  /** Why not: no recognizer installed (Windows settings), or no recognizer on this platform at all. */
  reason?: "no-recognizer" | "unsupported" | "error";
  /** Recognizer languages, for the Help text and tests (e.g. "Microsoft English (US) Handwriting Recognizer"). */
  languages?: string[];
  /** Approximate download size for the offer, e.g. "40 MB". */
  downloadSize?: string;
}

/** One handwritten line for the recognizer: strokes as flat [x0, y0, x1, y1, …] lists. */
export interface InkGroup {
  /** Stroke ids, only used by the browser stand-in's pretend recognizer. */
  ids: string[];
  strokes: number[][];
}

export interface UpdateInfo {
  version: string;
  currentVersion: string;
  notes: string;
  date?: string;
  install(onProgress: (downloaded: number, total: number | null) => void): Promise<InstallOutcome>;
}

/** A web page (or oEmbed answer) fetched for a link card. */
export interface FetchedPage {
  /** Where it ended up after redirects. */
  url: string;
  contentType: string;
  /** The start of the body as text (pages are cut at about 1.5 MB). */
  text: string;
}

export interface FileCandidate {
  name: string;
  bytes: number;
  modified: number;
}

/** A finished backup of all boards. */
export interface SavedArchive {
  name: string;
  pictures: number;
  fonts: number;
  /** Pictures and fonts the boards use that were already gone from this device. */
  missing: number;
  /** The file was read back and is complete. False where the place she chose can't show it again. */
  checked: boolean;
}

export interface PickedArchive {
  name: string;
  /** The list of boards (see src/model/archive.ts). */
  manifest: string;
  /** Pictures and fonts inside. */
  files: string[];
}

/** `board` is set when the file is the live file of one of Whitey's own boards. */
export interface FileToOpen extends BoardFileRef {
  board: string | null;
}

export interface Platform {
  reviewFiles(protectedNames: string[], reviewed?: FileCandidate[]): Promise<FileCandidate[]>;
  readonly kind: "tauri" | "browser";
  /**
   * The Android app: one full-screen window, so no pinning on top and no window
   * closing; new versions come as an APK that Android's installer applies.
   */
  readonly mobile: boolean;
  readonly linux?: boolean;
  appVersion(): Promise<string>;
  /** Human-readable folder where boards and backups live. */
  dataLocation(): Promise<string>;

  /**
   * A board's file and its previous good copy. `board` is a tab's board id (see
   * src/model/tabs.ts); left out, it is "main", the first board (`workspace.whitey`).
   */
  loadWorkspace(board?: string): Promise<WorkspaceFiles>;
  /** Atomically replace a board's file, keeping the previous version as a fallback. */
  saveWorkspace(json: string, board?: string): Promise<void>;
  /** Move an unreadable board file aside so it is never overwritten. Returns its new name. */
  quarantineWorkspace(board?: string): Promise<string | null>;
  /** Keep a backup copy of a board. Backups of boards other than "main" carry `~<id>` in their name. */
  snapshotBackup(json: string, reason: string, board?: string): Promise<void>;
  /** Board files on disk (main first), so a lost tab list can be rebuilt. */
  listBoards(): Promise<BoardFileInfo[]>;
  /** The tab list (tabs.json), or null when there is none yet. */
  loadTabs(): Promise<string | null>;
  saveTabs(json: string): Promise<void>;
  loadReplay(board: string): Promise<string | null>;
  saveReplay(board: string, json: string | null): Promise<void>;
  listBackups(): Promise<BackupInfo[]>;
  readBackup(name: string): Promise<string>;

  /** Store a picture under its content-hash name (see src/model/assets.ts). Idempotent. */
  saveAsset(name: string, bytes: Uint8Array): Promise<void>;
  /** Read a stored picture's bytes. Rejects when it is missing. */
  readAsset(name: string): Promise<Uint8Array>;
  /** Store a font file she added under its content-hash name (see src/model/fonts.ts). Idempotent. */
  saveFont(name: string, bytes: Uint8Array): Promise<void>;
  /** Read a stored font file's bytes. Rejects when it is missing. */
  readFont(name: string): Promise<Uint8Array>;

  /** Ask for a file and return its contents, or null when cancelled. */
  syncRecent?(paths: string[], picked?: string): Promise<void>;
  openBoardFile(): Promise<(BoardFileRef & { json: string }) | null>;
  /** Desktop: files the system asked Whitey to open, at the start and while it runs. */
  onFilesToOpen?(handle: (files: FileToOpen[]) => void): void;
  /** Windows: the page still counts as visible while its window is minimized. */
  onMinimized?(handle: (minimized: boolean) => void): void;
  /** Ask for a destination and write the board there. Returns where it went, or null. */
  saveBoardFileAs(json: string, suggestedName?: string): Promise<(BoardFileRef & { downloadOnly?: boolean }) | null>;
  /** Read a board file again from a path it was opened from or saved to (Recent boards). */
  readBoardFile(path: string): Promise<string>;
  /** Ask where to save an exported picture or PDF and write it there. Returns the file name, or null. */
  saveExportFile(defaultName: string, bytes: Uint8Array, format: FileFormat): Promise<string | null>;

  /**
   * Ask where to put one file with all these boards, their pictures and their fonts, and
   * write it. `previous` packs a board's previous save. Null when cancelled.
   */
  saveArchive(defaultName: string, manifest: string, boards: { id: string; previous: boolean }[], extras: string): Promise<SavedArchive | null>;
  /** Ask for a backup file and keep it open for the calls below. Restores nothing by itself. */
  openArchive(): Promise<PickedArchive | null>;
  readArchiveBoard(id: string): Promise<string>;
  /** My Stuff, scripts and preferences (src/model/archive-extras.ts), or null in a backup from before v0.2.7. */
  readArchiveExtras(): Promise<string | null>;
  /** Store pictures and fonts from the open backup. Returns the damaged ones; rejects when they can't be stored. */
  unpackArchiveFiles(names: string[]): Promise<string[]>;
  closeArchive(): Promise<void>;

  loadSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;

  setAlwaysOnTop(on: boolean): Promise<void>;
  /** The window's own parts: the title bar, or Android's status and navigation bars. */
  setTheme(mode: import("../model/prefs").ThemeMode): Promise<void>;
  /** Is the device itself set to dark? */
  deviceDark(): boolean;
  onDeviceTheme(changed: () => void): void;
  /** Fill the whole screen (presenting) or go back to a normal window. */
  setFullscreen(on: boolean): Promise<void>;
  /** Desktop: the name in the window's title bar and the taskbar. */
  setTitle?(title: string): Promise<void>;
  /** Receive every Android Back press. The returned function restores normal navigation. */
  onHardwareBack?(handle: () => void): () => void;
  /** Android: put Whitey behind the other apps, still running, as Home does. */
  leaveApp?(): void;
  /** A desktop window can close only when the last save or an explicit discard succeeds. */
  onCloseRequested(flush: () => Promise<boolean>): void;

  checkForUpdate(): Promise<UpdateInfo | null>;
  /** Whether update checks work here (the installed app on Windows or Android, or a test stand-in). */
  canAutoUpdate(): boolean;
  /** Show a system notification (Windows toast). Best effort: never throws. */
  notifyUpdate(version: string): Promise<void>;
  /** Windows: how dates are written there, such as "dd/MM/yyyy". Null elsewhere. */
  shortDate?(): Promise<string | null>;
  /** The same for a reminder that is due. It says nothing about the board. */
  notifyReminder(): Promise<void>;
  relaunch(): Promise<void>;

  /** Handwriting recognition for Find (Windows Ink on Windows, ML Kit on Android, a bundled reader on Linux). Never throws. */
  inkStatus(): Promise<InkStatus>;
  /** Android: download the handwriting model (only after she agrees). */
  downloadInkModel(): Promise<void>;
  /** Read each group of strokes; returns the recognizer's guesses per group, most likely first. */
  recognizeInk(groups: InkGroup[]): Promise<string[][]>;

  /** Fetch a web page for a link card's title and preview. Rejects when offline or the site refuses. */
  fetchPage(url: string): Promise<FetchedPage>;
  /** Fetch a link card's preview picture (up to about 10 MB). */
  fetchPicture(url: string): Promise<Blob>;
  /** Open a web address in her browser (only http and https). */
  openUrl(url: string): Promise<void>;

  /** Whether Whitey can open by itself when the computer starts (Windows yes, Android no). */
  canAutostart(): boolean;
  /** Is "Open Whitey when Windows starts" on? Asks the system, which keeps the setting. */
  isAutostartEnabled(): Promise<boolean>;
  setAutostart(on: boolean): Promise<void>;
}
