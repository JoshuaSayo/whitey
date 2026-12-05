import { APP_VERSION } from "../model/document";
import { defaultSettings, type BackupInfo, type Platform, type Settings, type UpdateInfo, type WorkspaceFiles } from "./platform";

const KEY = "whitey.workspace";
const PREV = "whitey.workspace.prev";
const SETTINGS = "whitey.settings";
const BACKUPS = "whitey.backups";

interface StoredBackup extends BackupInfo {
  json: string;
}

/** Development/test platform backed by localStorage. Window features are no-ops. */
export class BrowserPlatform implements Platform {
  readonly kind = "browser" as const;
  private onTop = false;

  async appVersion() {
    return `${APP_VERSION}-dev`;
  }
  async dataLocation() {
    return "Browser storage (development mode)";
  }
  async loadWorkspace(): Promise<WorkspaceFiles> {
    return { main: localStorage.getItem(KEY), previous: localStorage.getItem(PREV) };
  }
  async saveWorkspace(json: string) {
    const cur = localStorage.getItem(KEY);
    if (cur !== null) localStorage.setItem(PREV, cur);
    localStorage.setItem(KEY, json);
  }
  async quarantineWorkspace() {
    const cur = localStorage.getItem(KEY);
    if (cur === null) return null;
    const name = `whitey.corrupt.${Date.now()}`;
    localStorage.setItem(name, cur);
    localStorage.removeItem(KEY);
    return name;
  }
  private backups(): StoredBackup[] {
    try {
      return JSON.parse(localStorage.getItem(BACKUPS) ?? "[]");
    } catch {
      return [];
    }
  }
  async snapshotBackup(json: string, reason: string) {
    const list = this.backups();
    const now = Date.now();
    list.push({ name: `${new Date(now).toISOString().replace(/[:.]/g, "-")}-${reason}.whitey`, modified: now, size: json.length, json });
    while (list.length > 20) list.shift();
    try {
      localStorage.setItem(BACKUPS, JSON.stringify(list));
    } catch {
      /* storage full: backups are best-effort in the browser stand-in */
    }
  }
  async listBackups() {
    return this.backups()
      .map(({ name, modified, size }) => ({ name, modified, size }))
      .sort((a, b) => b.modified - a.modified);
  }
  async readBackup(name: string) {
    const b = this.backups().find((x) => x.name === name);
    if (!b) throw new Error("Backup not found");
    return b.json;
  }
  async openBoardFile() {
    return new Promise<{ name: string; json: string } | null>((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".whitey,application/json";
      input.onchange = async () => {
        const f = input.files?.[0];
        resolve(f ? { name: f.name, json: await f.text() } : null);
      };
      input.click();
    });
  }
  async saveBoardFileAs(json: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = "whiteboard.whitey";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return a.download;
  }
  async loadSettings(): Promise<Settings> {
    try {
      return { ...defaultSettings(), ...JSON.parse(localStorage.getItem(SETTINGS) ?? "{}") };
    } catch {
      return defaultSettings();
    }
  }
  async saveSettings(s: Settings) {
    localStorage.setItem(SETTINGS, JSON.stringify(s));
  }
  async setAlwaysOnTop(on: boolean) {
    this.onTop = on;
    document.documentElement.dataset.ontop = String(this.onTop);
  }
  onCloseRequested(flush: () => Promise<void>) {
    window.addEventListener("pagehide", () => void flush());
  }
  async checkForUpdate(): Promise<UpdateInfo | null> {
    return null;
  }
  async relaunch() {
    location.reload();
  }
}
