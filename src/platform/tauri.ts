import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { relaunch } from "@tauri-apps/plugin-process";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { check } from "@tauri-apps/plugin-updater";
import { defaultSettings, type BackupInfo, type Platform, type Settings, type UpdateInfo, type WorkspaceFiles } from "./platform";

const FILTERS = [{ name: "Whitey board", extensions: ["whitey"] }];

/** Desktop implementation: storage lives in Rust commands (see src-tauri/src/storage.rs). */
export class TauriPlatform implements Platform {
  readonly kind = "tauri" as const;

  appVersion() {
    return getVersion();
  }
  dataLocation() {
    return invoke<string>("data_location");
  }
  loadWorkspace() {
    return invoke<WorkspaceFiles>("load_workspace");
  }
  saveWorkspace(json: string) {
    return invoke<void>("save_workspace", { json });
  }
  quarantineWorkspace() {
    return invoke<string | null>("quarantine_workspace");
  }
  snapshotBackup(json: string, reason: string) {
    return invoke<void>("snapshot_backup", { json, reason });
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
  async openBoardFile() {
    const path = await open({ multiple: false, directory: false, filters: FILTERS });
    if (typeof path !== "string") return null;
    const json = await invoke<string>("read_board_file", { path });
    return { name: path.split(/[\\/]/).pop() ?? path, json };
  }
  async saveBoardFileAs(json: string) {
    const stamp = new Date().toISOString().slice(0, 10);
    const path = await save({ defaultPath: `Whiteboard ${stamp}.whitey`, filters: FILTERS });
    if (!path) return null;
    await invoke<void>("write_board_file", { path, json });
    return path.split(/[\\/]/).pop() ?? path;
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
  setAlwaysOnTop(on: boolean) {
    // Changes z-order only; it does not activate or focus the window.
    return getCurrentWindow().setAlwaysOnTop(on);
  }
  onCloseRequested(flush: () => Promise<void>) {
    void getCurrentWindow().onCloseRequested(async () => {
      // The window closes after this handler resolves (we never call preventDefault).
      try {
        await flush();
      } catch (e) {
        console.error("final save failed", e);
      }
    });
  }
  async checkForUpdate(): Promise<UpdateInfo | null> {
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
      },
    };
  }
  relaunch() {
    return relaunch();
  }
  canAutoUpdate() {
    return true;
  }
  async notify(title: string, body: string) {
    try {
      let granted = await isPermissionGranted();
      if (!granted) granted = (await requestPermission()) === "granted";
      if (granted) sendNotification({ title, body });
    } catch (err) {
      console.warn("notification not shown", err);
    }
  }
}

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}
