// Private, per-installation drafts and reusable selections. Never included in board exports.
import type { Script, StuffEntry } from "../model/archive-extras";

export type LibraryEntry = StuffEntry;
export type ScriptDraft = Script;
let database: Promise<IDBDatabase> | undefined;
function openShelf() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("whitey-comics", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("library", { keyPath: "id" });
      req.result.createObjectStore("scripts");
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        database = undefined;
      };
      resolve(db);
    };
    req.onerror = () => {
      database = undefined;
      reject(req.error);
    };
  }));
}
async function transact<T>(name: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openShelf();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const request = run(tx.objectStore(name));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
/** All of it or nothing. */
async function change(run: (s: IDBObjectStore) => void): Promise<void> {
  const db = await openShelf();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("library", "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    run(tx.objectStore("library"));
  });
}
export const shelf = {
  saveAll: (entries: readonly LibraryEntry[]) => change((s) => entries.forEach((e) => s.put(e))),
  removeAll: (ids: readonly string[]) => change((s) => ids.forEach((id) => s.delete(id))),
  list: () => transact<LibraryEntry[]>("library", "readonly", (s) => s.getAll()),
  save: (entry: LibraryEntry) => transact("library", "readwrite", (s) => s.put(entry)),
  remove: (id: string) => transact("library", "readwrite", (s) => s.delete(id)),
  loadDraft: (id: string) => transact<ScriptDraft | undefined>("scripts", "readonly", (s) => s.get(id)),
  saveDraft: (id: string, draft: ScriptDraft) => transact("scripts", "readwrite", (s) => s.put(draft, id)),
};
