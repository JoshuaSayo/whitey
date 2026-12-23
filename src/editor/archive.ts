import { archiveManifest, boardContent, isArchiveName, parseArchiveManifest, relinkItems, type ArchiveManifest, type ArchivedBoard } from "../model/archive";
import { filesIn, packExtras, parseExtras, type ArchiveExtras } from "../model/archive-extras";
import { isAssetName } from "../model/assets";
import { DocumentError, parseDocument, serializeDocument } from "../model/document";
import { isFontFile } from "../model/fonts";
import { describeSummary, summarizeItems } from "../model/summary";
import type { TabList } from "../model/tabs";
import type { WhiteyDocument } from "../model/types";
import { shelf } from "../platform/comics";
import type { PickedArchive, Platform, Settings } from "../platform/platform";
import { canHash, digestHex, type AssetStore } from "./assets";
import type { FontStore } from "./fonts";

type Step = (done: number, total: number) => void;

/** A board the app can open again: valid, or made by a newer Whitey. */
function usable(json: string | null): json is string {
  if (json === null) return false;
  try {
    const res = parseDocument(json);
    return res.doc.items.length > 0 || !res.droppedItems;
  } catch (err) {
    return err instanceof DocumentError && err.code === "too-new";
  }
}

export interface ArchiveContents {
  manifest: ArchiveManifest;
  boards: { id: string; previous: boolean }[];
  /** Boards whose latest save can't be read. Their save before it is used, or the file as it is. */
  damaged: string[];
  /** My Stuff, scripts and preferences, packed as text. */
  extras: string;
  /** My Stuff could not be read, so it isn't in the backup. */
  noStuff?: true;
}

/** Check every saved board, one at a time, and pick the copy to pack. */
export async function gatherArchive(platform: Platform, tabs: TabList, labels: unknown, settings: Settings, step: Step): Promise<ArchiveContents> {
  const all = [...tabs.tabs, ...tabs.closed];
  const boards: ArchiveContents["boards"] = [];
  const damaged: string[] = [];
  for (const [i, { id, name }] of all.entries()) {
    step(i + 1, all.length);
    const { main, previous } = await platform.loadWorkspace(id);
    // A board that was never drawn on has no file yet.
    if (main === null && previous === null) continue;
    const ok = usable(main);
    if (!ok && main !== null) damaged.push(name);
    boards.push({ id, previous: main === null || (!ok && usable(previous)) });
  }
  if (!boards.length) throw Error("There is nothing to back up yet. Draw something first.");
  const extras: ArchiveExtras = { stuff: [], scripts: {}, settings: { ...settings } };
  let noStuff = false;
  try {
    extras.stuff = await shelf.list();
    for (const { id } of boards) {
      const script = await shelf.loadDraft(id);
      if (script?.source) extras.scripts[id] = script;
    }
  } catch (err) {
    // The boards matter most: save them anyway, and say so.
    console.warn("My Stuff not read", err);
    noStuff = true;
  }
  return { manifest: archiveManifest(tabs, labels, new Set(boards.map((b) => b.id))), boards, damaged, extras: packExtras(extras), ...(noStuff ? { noStuff } : {}) };
}

export interface ArchiveRow {
  board: ArchivedBoard;
  /** What is on it, in words. */
  about: string;
  /** It can't be restored, and why. */
  problem?: string;
  /** The same drawing is on this device already: that board's id. */
  here?: string;
}

const fingerprint = async (doc: WhiteyDocument) => {
  const content = boardContent(doc);
  return canHash() ? digestHex(new TextEncoder().encode(content)) : content;
};

export interface ArchiveFound {
  manifest: ArchiveManifest;
  rows: ArchiveRow[];
  extras: ArchiveExtras | null;
  /** Things in the backup's My Stuff that aren't in the one here. */
  newStuff: number;
}

/** Read every board in an opened backup, and find the ones that are already here. Changes nothing. */
export async function inspectArchive(platform: Platform, picked: PickedArchive, tabs: TabList, step: Step): Promise<ArchiveFound> {
  const manifest = parseArchiveManifest(picked.manifest);
  if (!manifest.boards.length) throw Error("There are no boards in this backup.");
  const local = [...tabs.tabs, ...tabs.closed];
  const total = local.length + manifest.boards.length;
  const known = new Map<string, string>();
  // All empty boards look the same, so an empty one only matches itself.
  const empty = new Set<string>();
  let done = 0;
  for (const { id } of local) {
    step(++done, total);
    try {
      const { main } = await platform.loadWorkspace(id);
      if (!main) continue;
      const { doc } = parseDocument(main);
      if (doc.items.length) known.set(await fingerprint(doc), id);
      else empty.add(id);
    } catch {
      /* an unreadable board here matches nothing */
    }
  }
  const rows: ArchiveRow[] = [];
  for (const board of manifest.boards) {
    step(++done, total);
    try {
      const { doc, droppedItems } = parseDocument(await platform.readArchiveBoard(board.id));
      if (droppedItems && !doc.items.length) throw Error("No readable items");
      const about = describeSummary(summarizeItems(doc.items)) + (droppedItems ? `. ${droppedItems} damaged item(s) will be left out` : "");
      const here = doc.items.length ? known.get(await fingerprint(doc)) : empty.has(board.id) ? board.id : undefined;
      rows.push({ board, about, ...(here ? { here } : {}) });
    } catch (err) {
      const newer = err instanceof DocumentError && err.code === "too-new";
      rows.push({ board, about: "", problem: newer ? "Needs a newer Whitey" : "Damaged, can't be restored" });
    }
  }
  const extras = parseExtras(await platform.readArchiveExtras());
  const have = new Set(extras?.stuff.length ? (await shelf.list()).map((e) => e.id) : []);
  return { manifest, rows, extras, newStuff: extras?.stuff.filter((e) => !have.has(e.id)).length ?? 0 };
}

/**
 * Write the chosen boards and their files under their new ids. The caller shows them
 * only after this finishes, so a full disk leaves the boards here as they were.
 * Returns how many pictures and fonts could not be brought back.
 */
export async function storeArchive(
  stores: { platform: Platform; assets: AssetStore; fonts: FontStore },
  picked: PickedArchive,
  ids: ReadonlyMap<string, string>,
  links: ReadonlyMap<string, string>,
  here: ReadonlySet<string>,
  step: Step,
): Promise<number> {
  const { platform, assets, fonts } = stores;
  const inside = new Set(picked.files);
  const handled = new Set<string>();
  let lost = 0;
  let done = 0;
  for (const [from, to] of ids) {
    step(++done, ids.size);
    const json = await platform.readArchiveBoard(from);
    const { doc } = parseDocument(json);
    const wanted = new Set(json.split('"').filter((t) => (isAssetName(t) || isFontFile(t)) && !handled.has(t)));
    for (const name of wanted) handled.add(name);
    const names = [...wanted].filter((n) => inside.has(n));
    const damaged = new Set(names.length ? await platform.unpackArchiveFiles(names) : []);
    lost += damaged.size;
    // Missing from the backup, but this device may still have it.
    for (const name of wanted)
      if (!inside.has(name)) await (isFontFile(name) ? platform.readFont(name) : platform.readAsset(name)).catch(() => lost++);
    const good = names.filter((n) => !damaged.has(n));
    assets.restored(good);
    lost += await fonts.restored(good.filter(isFontFile), doc.items);
    const modified = new Date(doc.meta.modified);
    const saved = serializeDocument({ ...doc, items: relinkItems(doc.items, links, here) }, Number.isNaN(+modified) ? new Date() : modified);
    await platform.saveWorkspace(saved, to);
  }
  return lost;
}

/** Bring pictures and fonts named in `json` out of the open backup. Returns how many failed. */
async function unpackFor(platform: Platform, assets: AssetStore, picked: PickedArchive, json: string): Promise<number> {
  const inside = new Set(picked.files);
  const names = filesIn(json).filter((n) => inside.has(n));
  if (!names.length) return 0;
  const damaged = new Set(await platform.unpackArchiveFiles(names));
  assets.restored(names.filter((n) => !damaged.has(n)));
  return damaged.size;
}

/** Scripts go with their boards, under the ids those have here. */
export async function restoreScripts(extras: ArchiveExtras, ids: ReadonlyMap<string, string>): Promise<void> {
  for (const [from, to] of ids) if (extras.scripts[from]) await shelf.saveDraft(to, extras.scripts[from]);
}

/** Add what My Stuff here doesn't have. Nothing here is replaced. */
export async function restoreStuff(stores: { platform: Platform; assets: AssetStore }, picked: PickedArchive, extras: ArchiveExtras): Promise<{ added: number; lost: number }> {
  const have = new Set((await shelf.list()).map((e) => e.id));
  const fresh = extras.stuff.filter((e) => !have.has(e.id));
  const lost = await unpackFor(stores.platform, stores.assets, picked, JSON.stringify(fresh));
  for (const e of fresh) await shelf.save(e);
  return { added: fresh.length, lost };
}

/** The files her preferences point at: her fonts and brushes. */
export const unpackSettingsFiles = (stores: { platform: Platform; assets: AssetStore }, picked: PickedArchive, extras: ArchiveExtras) =>
  unpackFor(stores.platform, stores.assets, picked, JSON.stringify(extras.settings));

/** Opening a backup with Menu > Open can't work; say where it goes instead. */
export const wrongDoor = (name: string) =>
  isArchiveName(name) ? "This file holds all your boards. Open it with Menu > Boards & backups > Restore all boards." : null;
