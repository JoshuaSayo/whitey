import { isAssetName } from "../model/assets";
import { APP_VERSION } from "../model/document";
import { FORMAT_INFO, type ExportFormat } from "../model/export";
import { androidBridge, checkAndroidUpdate } from "./android-update";
import { defaultSettings, type InkGroup, type InkStatus, type BackupInfo, type Platform, type Settings, type UpdateInfo, type WorkspaceFiles } from "./platform";

const KEY = "whitey.workspace";
const PREV = "whitey.workspace.prev";
const SETTINGS = "whitey.settings";
const BACKUPS = "whitey.backups";
const FAKE_UPDATE = "whitey.e2e.update";
/** UI tests set this to see Whitey as the Android app shows it. */
const FAKE_MOBILE = "whitey.e2e.mobile";
/** Stands in for the Windows "Run at startup" registry entry. */
const FAKE_AUTOSTART = "whitey.e2e.autostart";
/** Board files "on disk" in the stand-in: opened or saved files, by name, so Recent boards can reopen them. */
const FILES = "whitey.files";
/**
 * Pretend handwriting recognizer for UI tests: {"texts": {strokeId: "word"}, "download": true}.
 * A line reads as its strokes' words joined with spaces. With "download", the model
 * must be "downloaded" first, like on Android; with "missing", there is no
 * recognizer installed, like Windows without its Handwriting feature.
 */
const FAKE_INK = "whitey.e2e.ink";
/** UI tests read the last export here: {name, format, size, head}. */
const LAST_EXPORT = "whitey.e2e.lastExport";

interface StoredBackup extends BackupInfo {
  json: string;
}

let assetDb: Promise<IDBDatabase> | null = null;

/** Pictures are too big for localStorage, so the stand-in keeps them in IndexedDB. */
function openAssetDb(): Promise<IDBDatabase> {
  assetDb ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("whitey-assets", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("assets");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return assetDb;
}

async function assetTx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openAssetDb();
  return new Promise<T>((resolve, reject) => {
    const req = run(db.transaction("assets", mode).objectStore("assets"));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Development/test platform backed by localStorage. Window features are no-ops. */
export class BrowserPlatform implements Platform {
  readonly kind = "browser" as const;
  readonly mobile = localStorage.getItem(FAKE_MOBILE) !== null;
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
  async saveAsset(name: string, bytes: Uint8Array) {
    if (!isAssetName(name)) throw new Error("invalid picture name");
    const existing = await assetTx("readonly", (s) => s.count(name));
    if (existing === 0) await assetTx("readwrite", (s) => s.put(bytes.slice(), name));
  }
  async readAsset(name: string) {
    if (!isAssetName(name)) throw new Error("invalid picture name");
    const v = await assetTx<Uint8Array | undefined>("readonly", (s) => s.get(name));
    if (!v) throw new Error("picture not found");
    return v;
  }
  private files(): Record<string, string> {
    try {
      return JSON.parse(localStorage.getItem(FILES) ?? "{}");
    } catch {
      return {};
    }
  }
  private keepFile(name: string, json: string) {
    try {
      localStorage.setItem(FILES, JSON.stringify({ ...this.files(), [name]: json }));
    } catch {
      /* storage full: Recent boards just can't reopen it */
    }
  }
  async openBoardFile() {
    return new Promise<{ path: string; name: string; json: string } | null>((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".whitey,application/json";
      input.onchange = async () => {
        const f = input.files?.[0];
        if (!f) return resolve(null);
        const json = await f.text();
        this.keepFile(f.name, json);
        resolve({ path: f.name, name: f.name, json });
      };
      input.click();
    });
  }
  async saveBoardFileAs(json: string) {
    const name = "whiteboard.whitey";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    this.keepFile(name, json);
    return { path: name, name };
  }
  async readBoardFile(path: string) {
    const json = this.files()[path];
    if (json === undefined) throw new Error("The file was moved or deleted.");
    return json;
  }
  async saveExportFile(defaultName: string, bytes: Uint8Array, format: ExportFormat) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: FORMAT_INFO[format].mime }));
    a.download = defaultName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const head = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(LAST_EXPORT, JSON.stringify({ name: defaultName, format, size: bytes.length, head }));
    return defaultName;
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
  async setFullscreen(on: boolean) {
    // UI tests can't enter real full screen; record the request instead.
    document.documentElement.dataset.fullscreen = String(on);
  }
  onCloseRequested(flush: () => Promise<void>) {
    window.addEventListener("pagehide", () => void flush());
  }
  /**
   * No updates in the browser stand-in, except a pretend one that UI tests set up
   * with localStorage "whitey.e2e.update" = {"version": "...", "notes": "..."}.
   * As the Android app, UI tests can add a stand-in for the native helper
   * (window.WhiteyAndroid), which runs the real Android update code.
   */
  async checkForUpdate(): Promise<UpdateInfo | null> {
    const bridge = this.mobile ? androidBridge() : null;
    if (bridge) return checkAndroidUpdate(bridge, APP_VERSION);
    const fake = localStorage.getItem(FAKE_UPDATE);
    if (!fake) return null;
    const { version, notes } = JSON.parse(fake);
    return {
      version,
      currentVersion: APP_VERSION,
      notes,
      async install(onProgress) {
        onProgress(1, 1);
        localStorage.setItem(`${FAKE_UPDATE}.installed`, version);
        return "installed" as const;
      },
    };
  }
  canAutoUpdate() {
    return localStorage.getItem(FAKE_UPDATE) !== null || (this.mobile && androidBridge() !== null);
  }
  async notify(title: string, body: string) {
    // Recorded for UI tests; a plain browser tab does not show system notifications here.
    const w = window as unknown as { whiteyNotifications?: { title: string; body: string }[] };
    (w.whiteyNotifications ??= []).push({ title, body });
  }
  async relaunch() {
    location.reload();
  }
  private fakeInk(): { texts: Record<string, string>; download?: boolean; downloaded?: boolean; missing?: boolean } | null {
    try {
      return JSON.parse(localStorage.getItem(FAKE_INK) ?? "null");
    } catch {
      return null;
    }
  }
  async inkStatus(): Promise<InkStatus> {
    const fake = this.fakeInk();
    if (!fake) return { available: false, reason: "unsupported" };
    if (fake.missing) return { available: false, reason: "no-recognizer" };
    if (fake.download && !fake.downloaded) return { available: false, needsDownload: true, downloadSize: "40 MB" };
    return { available: true, languages: ["Pretend English"] };
  }
  async downloadInkModel() {
    const fake = this.fakeInk();
    if (fake) localStorage.setItem(FAKE_INK, JSON.stringify({ ...fake, downloaded: true }));
  }
  async recognizeInk(groups: InkGroup[]) {
    const fake = this.fakeInk();
    if (!fake) throw new Error("no handwriting recognizer");
    const w = window as unknown as { whiteyInkCalls?: number };
    w.whiteyInkCalls = (w.whiteyInkCalls ?? 0) + groups.length;
    return groups.map((g) => {
      const text = g.ids.map((id) => fake.texts[id]).filter(Boolean).join(" ");
      return text ? [text, text.toUpperCase()] : ["~"];
    });
  }
  canAutostart() {
    return !this.mobile;
  }
  async isAutostartEnabled() {
    return localStorage.getItem(FAKE_AUTOSTART) === "on";
  }
  async setAutostart(on: boolean) {
    if (on) localStorage.setItem(FAKE_AUTOSTART, "on");
    else localStorage.removeItem(FAKE_AUTOSTART);
  }
}
