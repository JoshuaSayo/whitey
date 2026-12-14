// Private, per-installation drafts and reusable selections. Never included in board exports.
export interface LibraryEntry {
  id: string;
  name: string;
  folder: string;
  favorite: boolean;
  clip: string;
  thumb?: string;
}
export interface ScriptDraft {
  source: string;
  actors: { name: string; font: string; color: string }[];
}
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
export const shelf = {
  list: () => transact<LibraryEntry[]>("library", "readonly", (s) => s.getAll()),
  save: (entry: LibraryEntry) => transact("library", "readwrite", (s) => s.put(entry)),
  remove: (id: string) => transact("library", "readwrite", (s) => s.delete(id)),
  loadDraft: (id: string) => transact<ScriptDraft | undefined>("scripts", "readonly", (s) => s.get(id)),
  saveDraft: (id: string, draft: ScriptDraft) => transact("scripts", "readwrite", (s) => s.put(draft, id)),
};
