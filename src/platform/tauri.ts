import { pickedName } from "./picked-name";
import { getVersion, onBackButtonPress } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";
import { readTextFile } from "@tauri-apps/plugin-fs";
import { isEnabled as autostartEnabled } from "@tauri-apps/plugin-autostart";
import type { ThemeMode } from "../model/prefs";
import { ARCHIVE_EXT, isArchiveName } from "../model/archive";
import { fileInfo, type FileFormat } from "../model/export";
import { androidBridge, checkAndroidUpdate } from "./android-update";
import { defaultSettings, type FetchedPage, type InkGroup, type InkStatus, type PickedArchive, type SavedArchive, type BackupInfo, type BoardFileInfo, type FileToOpen, type Platform, type Settings, type UpdateInfo, type WorkspaceFiles } from "./platform";

/** ThemeBridge in MainActivity.kt. */
const androidTheme = () => (window as Window & { WhiteyTheme?: { set(mode: string): void; deviceDark(): boolean } }).WhiteyTheme;

const FILTERS = [{ name: "Whitey board", extensions: ["whitey"] }];

const OPEN_FILTERS = [
  { name: "Whitey boards and Excalidraw files", extensions: ["whitey", "excalidraw", "excalidrawlib", "md"] },
];

const ARCHIVE_FILTERS = [{ name: "Whitey backup", extensions: [ARCHIVE_EXT] }];

/**
 * Android has no file type for Whitey's own extensions. Without one, its save screen gets an
 * empty list of types and hides every place but Downloads. This plain type offers them all,
 * including Google Drive, and leaves the file name alone.
 */
const ANDROID_SAVE_FILTERS = [{ name: "File", extensions: ["application/octet-stream"] }];

/** The name to show for a picked file: the last part of a path or of a content:// URI. */
function displayName(path: string): string {
  // Only Android document URIs use percent escapes. On Linux even a backslash
  // or colon can be part of the visible name returned by the document portal.
  if (path.startsWith("/")) return path.slice(path.lastIndexOf("/") + 1);
  if (!path.startsWith("content://")) return path.split(/[\\/]/).pop() || path;
  let last = path.split(/[\\/]/).pop() ?? path;
  try {
    last = decodeURIComponent(last);
  } catch {
    /* keep it as it is */
  }
  // Android document ids look like "primary:Download/Board.whitey".
  return last.split(/[:/]/).pop() || path;
}

/**
 * Desktop and Android implementation: storage lives in Rust commands (see
 * src-tauri/src/storage.rs). On Android, desktop-only plugins (updater, window
 * state, notification) are not loaded, board files picked in the system file
 * picker are content:// URIs read and written through the fs plugin, and updates
 * come through the native helper in android-update.ts.
 */
export class TauriPlatform implements Platform {
  readonly kind = "tauri" as const;
  readonly mobile = /Android/i.test(navigator.userAgent);
  readonly linux = import.meta.env.TAURI_ENV_PLATFORM === "linux";

  appVersion() {
    return getVersion();
  }
  reviewFiles(protectedNames: string[], reviewed?: import("./platform").FileCandidate[]) {
    return invoke<import("./platform").FileCandidate[]>("review_files", { protected: protectedNames, reviewed });
  }
  dataLocation() {
    return invoke<string>("data_location");
  }
  loadWorkspace(board?: string) {
    return invoke<WorkspaceFiles>("load_workspace", { board });
  }
  saveWorkspace(json: string, board?: string) {
    return invoke<void>("save_workspace", { json, board });
  }
  quarantineWorkspace(board?: string) {
    return invoke<string | null>("quarantine_workspace", { board });
  }
  snapshotBackup(json: string, reason: string, board?: string) {
    return invoke<void>("snapshot_backup", { json, reason, board });
  }
  listBoards() {
    return invoke<BoardFileInfo[]>("list_boards");
  }
  loadTabs() {
    return invoke<string | null>("load_tabs");
  }
  saveTabs(json: string) {
    return invoke<void>("save_tabs", { json });
  }
  listBackups() {
    return invoke<BackupInfo[]>("list_backups");
  }
  readBackup(name: string) {
    return invoke<string>("read_backup", { name });
  }
  saveAsset(name: string, bytes: Uint8Array) {
    // Raw body: the bytes cross the IPC bridge without JSON or base64 encoding.
    return invoke<void>("save_asset", bytes, { headers: { "x-asset-name": name } });
  }
  async readAsset(name: string) {
    const buf = await invoke<ArrayBuffer | number[]>("read_asset", { name });
    return buf instanceof ArrayBuffer ? new Uint8Array(buf) : Uint8Array.from(buf);
  }
  saveFont(name: string, bytes: Uint8Array) {
    return invoke<void>("save_font", bytes, { headers: { "x-font-name": name } });
  }
  async readFont(name: string) {
    const buf = await invoke<ArrayBuffer | number[]>("read_font", { name });
    return buf instanceof ArrayBuffer ? new Uint8Array(buf) : Uint8Array.from(buf);
  }
  async syncRecent(paths: string[], picked?: string) {
    if (this.mobile) await invoke("board_files", {paths, picked});
  }
  private async boardName(path: string, fallback: string) {
    if (!this.mobile || !path.startsWith("content://")) return fallback;
    return pickedName(invoke<{name?: string}>("board_files", {display:path}), fallback);
  }
  private async pickFile(filters: typeof FILTERS): Promise<string | null> {
    // Android's picker filters by file type, and it has none for ".whitey": show all files.
    const path = this.mobile
      ? (await invoke<{path?: string}>("board_files", {paths:null, picked:null})).path
      : await open({ multiple: false, directory: false, filters });
    return typeof path === "string" ? path : null;
  }
  async openBoardFile() {
    const path = await this.pickFile(OPEN_FILTERS);
    if (!path) return null;
    const json = await this.readBoardFile(path);
    return { path, name: await this.boardName(path, displayName(path)), json };
  }
  onFilesToOpen(handle: (files: FileToOpen[]) => void) {
    if (this.mobile) return;
    const take = async () => {
      const files = await invoke<Omit<FileToOpen, "name">[]>("take_files_to_open");
      if (files.length) handle(files.map((f) => ({ ...f, name: displayName(f.path) })));
    };
    // Listening comes first, so a file that arrives in between isn't missed.
    void listen("files-to-open", () => void take()).then(take).catch((err) => console.warn("could not get the files to open", err));
  }
  onMinimized(handle: (minimized: boolean) => void) {
    if (this.mobile) return;
    // Windows reports a minimized window as 0 by 0.
    void getCurrentWindow().onResized(({ payload }) => handle(payload.width === 0)).catch((err) => console.warn("could not follow the window size", err));
  }
  readBoardFile(path: string) {
    return this.mobile ? readTextFile(path) : invoke<string>("read_board_file", { path });
  }
  loadReplay(board: string) {
    return invoke<string | null>("load_replay", { board });
  }
  saveReplay(board: string, json: string | null) {
    return invoke<void>("save_replay", { board, json });
  }
  async saveExportFile(defaultName: string, bytes: Uint8Array, format: FileFormat) {
    const info = fileInfo(format);
    // Named in full, because not every Android knows it by "ttf". With a type that doesn't match the
    // name, a second file of the same name becomes "My hand.ttf (1)" instead of "My hand (1).ttf".
    const filters = this.mobile && format === "ttf" ? [{ name: "Font", extensions: ["font/ttf"] }] : [{ name: `${info.label} file`, extensions: [info.ext] }];
    const path = await save({ defaultPath: defaultName, filters });
    if (!path) return null;
    // Raw body (no JSON or base64); the path goes in a header, percent-encoded so any name is safe.
    await invoke<void>("write_export_file", bytes, { headers: { "x-path": encodeURIComponent(path) } });
    return this.mobile && !displayName(path).includes(".") ? defaultName : displayName(path);
  }
  async saveBoardFileAs(json: string, suggestedName?: string) {
    const stamp = new Date().toISOString().slice(0, 10);
    const defaultPath = suggestedName ?? `Whiteboard ${stamp}.whitey`;
    const path = await save({ defaultPath, filters: this.mobile ? ANDROID_SAVE_FILTERS : FILTERS });
    if (!path) return null;
    await invoke<void>("write_board_file", { path, json });
    if (this.mobile) {
      const fallback = /\.whitey$/i.test(displayName(path)) ? displayName(path) : defaultPath;
      return { path, name: await this.boardName(path, fallback) };
    }
    return { path, name: displayName(path) };
  }
  async saveArchive(defaultName: string, manifest: string, boards: { id: string; previous: boolean }[], extras: string) {
    const path = await save({ defaultPath: defaultName, filters: this.mobile ? ANDROID_SAVE_FILTERS : ARCHIVE_FILTERS });
    if (!path) return null;
    const done = await invoke<Omit<SavedArchive, "name">>("write_archive", { path, manifest, boards, extras });
    const shown = displayName(path);
    return { ...done, name: await this.boardName(path, isArchiveName(shown) ? shown : defaultName) };
  }
  async openArchive() {
    const path = await this.pickFile(ARCHIVE_FILTERS);
    if (!path) return null;
    const info = await invoke<Omit<PickedArchive, "name">>("open_archive", { path });
    return { ...info, name: await this.boardName(path, displayName(path)) };
  }
  readArchiveBoard(id: string) {
    return invoke<string>("read_archive_board", { id });
  }
  readArchiveExtras() {
    return invoke<string | null>("read_archive_extras");
  }
  unpackArchiveFiles(names: string[]) {
    return invoke<string[]>("unpack_archive_files", { names });
  }
  closeArchive() {
    return invoke<void>("close_archive");
  }
  async loadSettings(): Promise<Settings> {
    const raw = await invoke<string | null>("load_settings");
    if (!raw) return defaultSettings();
    try {
      return { ...defaultSettings(), ...JSON.parse(raw) };
    } catch {
      return defaultSettings();
    }
  }
  saveSettings(s: Settings) {
    return invoke<void>("save_settings", { json: JSON.stringify(s) });
  }
  async setAlwaysOnTop(on: boolean) {
    if (this.mobile) return;
    // Changes z-order only; it does not activate or focus the window.
    return getCurrentWindow().setAlwaysOnTop(on);
  }
  async setTheme(mode: ThemeMode) {
    if (this.mobile) return androidTheme()?.set(mode);
    return getCurrentWindow().setTheme(mode === "device" ? null : mode);
  }
  deviceDark(): boolean {
    // Android's web view goes by Whitey's own theme there, not by the device.
    return androidTheme()?.deviceDark() ?? matchMedia("(prefers-color-scheme: dark)").matches;
  }
  onDeviceTheme(changed: () => void): void {
    if (this.mobile) window.addEventListener("whitey-device-theme", changed);
    else matchMedia("(prefers-color-scheme: dark)").addEventListener("change", changed);
  }
  async setFullscreen(on: boolean) {
    // Android apps already fill the screen.
    if (this.mobile) return;
    return getCurrentWindow().setFullscreen(on);
  }
  async setTitle(title: string) {
    if (this.mobile) return;
    return getCurrentWindow().setTitle(title);
  }
  leaveApp(): void {
    (window as Window & { WhiteyBack?: { leave(): void } }).WhiteyBack?.leave();
  }
  onHardwareBack(handle: () => void): () => void {
    if (!this.mobile) return () => {};
    // The frame can close before the native registration finishes.
    let active = true;
    const listener = onBackButtonPress(() => {
      if (active) handle();
    }).catch(error => {
      console.warn("Android Back unavailable, using WebView history", error);
      return null;
    });
    return () => {
      if (!active) return;
      active = false;
      void listener.then(token => token?.unregister()).catch(error => {
        console.warn("Could not release Android Back listener", error);
      });
    };
  }
  onCloseRequested(flush: () => Promise<boolean>) {
    // Android apps are never "closed" like a window; the app saves when it goes to the background.
    if (this.mobile) return;
    let closing = false;
    void getCurrentWindow().onCloseRequested(async (event) => {
      if (closing) return event.preventDefault();
      closing = true;
      try {
        if (!(await flush())) event.preventDefault();
      } catch (e) {
        event.preventDefault();
        console.error("final save failed", e);
      } finally {
        closing = false;
      }
    });
  }
  async checkForUpdate(): Promise<UpdateInfo | null> {
    if (this.linux) return null;
    if (this.mobile) {
      const bridge = androidBridge();
      return bridge ? checkAndroidUpdate(bridge, await getVersion()) : null;
    }
    const update = await check({ timeout: 15000 });
    if (!update) return null;
    return {
      version: update.version,
      currentVersion: update.currentVersion,
      notes: update.body ?? "",
      date: update.date,
      async install(onProgress) {
        let total: number | null = null;
        let got = 0;
        // downloadAndInstall verifies the update signature against the public key
        // in tauri.conf.json before running the installer.
        await update.downloadAndInstall((ev) => {
          if (ev.event === "Started") total = ev.data.contentLength ?? null;
          else if (ev.event === "Progress") {
            got += ev.data.chunkLength;
            onProgress(got, total);
          }
        });
        return "installed";
      },
    };
  }
  relaunch() {
    return relaunch();
  }
  canAutoUpdate() {
    return !this.linux && (!this.mobile || androidBridge() !== null);
  }
  async inkStatus(): Promise<InkStatus> {
    try {
      return await invoke<InkStatus>("ink_status");
    } catch (err) {
      console.warn("handwriting recognizer unavailable", err);
      return { available: false, reason: "error" };
    }
  }
  downloadInkModel() {
    return invoke<void>("ink_download");
  }
  recognizeInk(groups: InkGroup[]) {
    // Only the strokes cross the bridge; ids are for the browser stand-in.
    return invoke<string[][]>("ink_recognize", { groups: groups.map((g) => g.strokes) });
  }
  fetchPage(url: string) {
    return invoke<FetchedPage>("fetch_page", { url });
  }
  async fetchPicture(url: string) {
    const buf = await invoke<ArrayBuffer | number[]>("fetch_picture", { url });
    return new Blob([buf instanceof ArrayBuffer ? new Uint8Array(buf) : Uint8Array.from(buf)]);
  }
  openUrl(url: string) {
    return invoke<void>("open_url", { url });
  }
  canAutostart() {
    return !this.mobile && !this.linux;
  }
  isAutostartEnabled() {
    return autostartEnabled();
  }
  setAutostart(on: boolean) {
    return invoke<void>("set_autostart", { on });
  }
  async notifyUpdate(version: string) {
    if (this.mobile || this.linux) return;
    try {
      await invoke<void>("notify_update", { version });
    } catch (err) {
      console.warn("notification not shown", err);
    }
  }
  async shortDate() {
    return invoke<string | null>("short_date").catch(() => null);
  }
  async notifyReminder() {
    if (this.mobile || this.linux) return;
    try {
      await invoke<void>("notify_reminder");
    } catch (err) {
      console.warn("notification not shown", err);
    }
  }
}

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}
