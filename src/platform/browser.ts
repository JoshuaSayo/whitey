import { digestHex, fromBase64, toBase64 } from "../editor/assets";
import { isAssetName } from "../model/assets";
import { isFontFile } from "../model/fonts";
import { APP_VERSION } from "../model/document";
import { fileInfo, type FileFormat } from "../model/export";
import { androidBridge, checkAndroidUpdate } from "./android-update";
import { defaultSettings, type InkGroup, type InkStatus, type BackupInfo, type Platform, type Settings, type UpdateInfo, type WorkspaceFiles } from "./platform";

const KEY = "whitey.workspace";
const PREV = "whitey.workspace.prev";
/** Boards other than "main" live under `whitey.board.<id>` (and `.prev`). */
const BOARD = "whitey.board.";
/** The tab list, like tabs.json in the app's data folder. */
const TABS = "whitey.tabs";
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
  /** Storage keys for a board: "main" keeps the old keys, so boards from before tabs still load. */
  private keys(board = "main") {
    if (board === "main") return { key: KEY, prev: PREV };
    if (!/^[a-z0-9]{4,32}$/.test(board)) throw new Error("invalid board id");
    return { key: BOARD + board, prev: `${BOARD}${board}.prev` };
  }
  async loadWorkspace(board?: string): Promise<WorkspaceFiles> {
    const { key, prev } = this.keys(board);
    return { main: localStorage.getItem(key), previous: localStorage.getItem(prev) };
  }
  async saveWorkspace(json: string, board?: string) {
    const { key, prev } = this.keys(board);
    const cur = localStorage.getItem(key);
    if (cur !== null) localStorage.setItem(prev, cur);
    localStorage.setItem(key, json);
  }
  async quarantineWorkspace(board?: string) {
    const { key } = this.keys(board);
    const cur = localStorage.getItem(key);
    if (cur === null) return null;
    const name = `whitey.corrupt.${board && board !== "main" ? `${board}.` : ""}${Date.now()}`;
    localStorage.setItem(name, cur);
    localStorage.removeItem(key);
    return name;
  }
  async listBoards() {
    const out: { id: string; modified: number; size: number }[] = [];
    const main = localStorage.getItem(KEY);
    const saved = (json: string | null) => Date.parse(/"modified":\s*"([^"]+)"/.exec(json ?? "")?.[1] ?? "") || 0;
    if (main !== null) out.push({ id: "main", modified: saved(main), size: main.length });
    const others: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? "";
      const id = k.startsWith(BOARD) ? k.slice(BOARD.length) : "";
      if (/^[a-z0-9]{4,32}$/.test(id)) others.push(id);
    }
    for (const id of others.sort()) out.push({ id, modified: saved(localStorage.getItem(BOARD + id)), size: localStorage.getItem(BOARD + id)?.length ?? 0 });
    return out;
  }
  async loadTabs() {
    return localStorage.getItem(TABS);
  }
  async saveTabs(json: string) {
    localStorage.setItem(TABS, json);
  }
  private backups(): StoredBackup[] {
    try {
      return JSON.parse(localStorage.getItem(BACKUPS) ?? "[]");
    } catch {
      return [];
    }
  }
  async snapshotBackup(json: string, reason: string, board?: string) {
    this.keys(board);
    const list = this.backups();
    const now = Date.now();
    const tag = board && board !== "main" ? `~${board}` : "";
    list.push({ name: `${new Date(now).toISOString().replace(/[:.]/g, "-")}-${reason}${tag}.whitey`, modified: now, size: json.length, json });
    while (list.length > 20) list.shift();
    localStorage.setItem(BACKUPS, JSON.stringify(list));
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
  private addedThisSession = new Set<string>();
  async reviewFiles(protectedNames: string[], reviewed?: import("./platform").FileCandidate[]) {
    const keep = new Set([...protectedNames, ...this.addedThisSession]);
    const candidates: import("./platform").FileCandidate[] = [];
    const saved = Object.keys(localStorage).filter(k => k.startsWith("whitey.")).map(k => localStorage.getItem(k) ?? "");
    const keys = await assetTx("readonly", s => s.getAllKeys());
    for (const k of keys) {
      if (typeof k !== "string" || (!isAssetName(k) && !isFontFile(k)) || keep.has(k) || saved.some(s => s.includes(k))) continue;
      const bytes = await assetTx<Uint8Array>("readonly", s => s.get(k));
      candidates.push({ name:k, bytes:bytes.byteLength, modified:0 });
    }
    if (reviewed) {
      if (JSON.stringify(reviewed) !== JSON.stringify(candidates)) throw new Error("Review the changed list again.");
      const db = await openAssetDb();
      await new Promise<void>((resolve,reject) => {
        const tx = db.transaction("assets","readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        for (const f of candidates) tx.objectStore("assets").delete(f.name);
      });
    }
    return candidates;
  }

  async saveAsset(name: string, bytes: Uint8Array) {
    if (!isAssetName(name)) throw new Error("invalid picture name");
    this.addedThisSession.add(name);
    const existing = await assetTx("readonly", (s) => s.count(name));
    if (existing === 0) await assetTx("readwrite", (s) => s.put(bytes.slice(), name));
  }
  async readAsset(name: string) {
    if (!isAssetName(name)) throw new Error("invalid picture name");
    const v = await assetTx<Uint8Array | undefined>("readonly", (s) => s.get(name));
    if (!v) throw new Error("picture not found");
    return v;
  }
  // Font files share the pictures' IndexedDB store: their names never overlap.
  async saveFont(name: string, bytes: Uint8Array) {
    if (!isFontFile(name)) throw new Error("invalid font name");
    this.addedThisSession.add(name);
    const existing = await assetTx("readonly", (s) => s.count(name));
    if (existing === 0) await assetTx("readwrite", (s) => s.put(bytes.slice(), name));
  }
  async readFont(name: string) {
    if (!isFontFile(name)) throw new Error("invalid font name");
    const v = await assetTx<Uint8Array | undefined>("readonly", (s) => s.get(name));
    if (!v) throw new Error("font not found");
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
      input.accept = ".whitey,.excalidraw,.excalidrawlib,.md,application/json";
      input.oncancel = () => resolve(null);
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
  async saveBoardFileAs(json: string, name = "whiteboard.whitey") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    this.keepFile(name, json);
    return { path: name, name, downloadOnly: true };
  }
  async readBoardFile(path: string) {
    const json = this.files()[path];
    if (json === undefined) throw new Error("The file was moved or deleted.");
    return json;
  }
  async loadReplay(board: string) {
    return localStorage.getItem("whitey.replay." + board);
  }
  async saveReplay(board: string, json: string | null) {
    const key = "whitey.replay." + board;
    if (json === null) localStorage.removeItem(key);
    else localStorage.setItem(key, json);
  }
  async saveExportFile(defaultName: string, bytes: Uint8Array, format: FileFormat) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: fileInfo(format).mime }));
    a.download = defaultName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const head = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(LAST_EXPORT, JSON.stringify({ name: defaultName, format, size: bytes.length, head }));
    return defaultName;
  }
  // The stand-in's backup is JSON instead of a ZIP. The app's own packing is tested in Rust.
  private archive: { manifest: string; extras?: string; boards: Record<string, string>; files: Record<string, string> } | null = null;
  async saveArchive(name: string, manifest: string, boards: { id: string; previous: boolean }[], extras: string) {
    const out = { manifest, extras, boards: {} as Record<string, string>, files: {} as Record<string, string> };
    const names = new Set<string>();
    for (const { id, previous } of boards) {
      const saved = await this.loadWorkspace(id);
      const json = previous ? saved.previous : saved.main;
      if (json === null) throw new Error("board not found");
      out.boards[id] = json;
      for (const token of json.split('"')) if (isAssetName(token) || isFontFile(token)) names.add(token);
    }
    for (const token of extras.split('"')) if (isAssetName(token) || isFontFile(token)) names.add(token);
    let missing = 0;
    for (const file of names) {
      try {
        out.files[file] = toBase64(await (isFontFile(file) ? this.readFont(file) : this.readAsset(file)));
      } catch {
        missing++;
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out)]));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const fonts = Object.keys(out.files).filter(isFontFile).length;
    return { name, fonts, pictures: Object.keys(out.files).length - fonts, missing, checked: false };
  }
  async openArchive() {
    const file = await new Promise<File | null>((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.oncancel = () => resolve(null);
      input.onchange = () => resolve(input.files?.[0] ?? null);
      input.click();
    });
    if (!file) return null;
    let read: BrowserPlatform["archive"] = null;
    try {
      read = JSON.parse(await file.text());
    } catch {
      /* handled below */
    }
    if (!read?.manifest) throw new Error("This is not a Whitey backup, or the file is damaged.");
    this.archive = read;
    return { name: file.name, manifest: read.manifest, files: Object.keys(read.files) };
  }
  async readArchiveBoard(id: string) {
    const json = this.archive?.boards[id];
    if (json === undefined) throw new Error("Choose the backup file again.");
    return json;
  }
  async readArchiveExtras() {
    return this.archive?.extras ?? null;
  }
  async unpackArchiveFiles(names: string[]) {
    const damaged: string[] = [];
    for (const name of names) {
      const bytes = fromBase64(this.archive?.files[name] ?? "");
      if (!(await digestHex(bytes)).startsWith(name.split(".")[0])) damaged.push(name);
      else await (isFontFile(name) ? this.saveFont(name, bytes) : this.saveAsset(name, bytes));
    }
    return damaged;
  }
  async closeArchive() {
    this.archive = null;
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
  async setTheme() {}
  deviceDark(): boolean {
    return matchMedia("(prefers-color-scheme: dark)").matches;
  }
  onDeviceTheme(changed: () => void): void {
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", changed);
  }
  async setFullscreen(on: boolean) {
    // UI tests can't enter real full screen; record the request instead.
    document.documentElement.dataset.fullscreen = String(on);
  }
  /** UI tests press Android Back with window.whiteyBack(); leaving is only recorded. */
  onHardwareBack(handle: () => void): () => void {
    const w = window as unknown as { whiteyBack?: () => void };
    if (this.mobile) w.whiteyBack = handle;
    return () => { delete w.whiteyBack; };
  }
  leaveApp(): void {
    const w = window as unknown as { whiteyLeft?: number };
    w.whiteyLeft = (w.whiteyLeft ?? 0) + 1;
  }
  onCloseRequested(flush: () => Promise<boolean>) {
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
    if (bridge) return checkAndroidUpdate(bridge, localStorage.getItem("whitey.e2e.androidVersion") ?? APP_VERSION);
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
  async notifyUpdate(version: string) {
    this.recordNotification(`Whitey ${version} is ready`, "Open Whitey to see what's new. Update now or later, it's up to you.");
  }
  async notifyReminder() {
    this.recordNotification("A reminder from your board", "Open Whitey to see it.");
  }
  private recordNotification(title: string, body: string) {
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
  /**
   * A plain browser tab can't read other sites (CORS), so UI tests set up pretend
   * pages with localStorage "whitey.e2e.links" = {"<url>": {"text": "<html>", "contentType"?: "..."}}.
   * Picture addresses there may be data: URLs. Opened links are recorded in window.whiteyOpened.
   */
  async fetchPage(url: string) {
    const fakes = this.fakeLinks();
    if (fakes) {
      const hit = fakes[url];
      if (!hit) throw new Error("offline (pretend)");
      return { url: hit.url ?? url, contentType: hit.contentType ?? "text/html", text: hit.text };
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { url: res.url || url, contentType: res.headers.get("content-type") ?? "", text: (await res.text()).slice(0, 1_500_000) };
  }
  async fetchPicture(url: string) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.blob();
  }
  async openUrl(url: string) {
    const w = window as unknown as { whiteyOpened?: string[] };
    (w.whiteyOpened ??= []).push(url);
    if (!this.fakeLinks() && !/HeadlessChrome/.test(navigator.userAgent)) window.open(url, "_blank", "noopener");
  }
  private fakeLinks(): Record<string, { text: string; contentType?: string; url?: string }> | null {
    try {
      return JSON.parse(localStorage.getItem("whitey.e2e.links") ?? "null");
    } catch {
      return null;
    }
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
