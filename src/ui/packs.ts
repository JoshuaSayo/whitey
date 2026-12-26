import { AssetError, digestName } from "../editor/assets";
import { svgToPng } from "../editor/excalidraw-import";
import { readZip } from "../model/brush-files";
import { newId } from "../model/ids";
import { collectionName } from "../model/library";
import { MAX_PACK, packSizes, packsIn, pictureName, pictureType, planPack, type PackPlan } from "../model/packs";
import { serializeClip } from "../model/paste";
import type { ImageItem } from "../model/types";
import { shelf, type LibraryEntry } from "../platform/comics";
import type { StudioDeps } from "./export";
import { thumbnailDataUrl } from "./preview";
import "./packs.css";

/** One picture of a pack, not read yet. */
interface PackFile {
  path: string;
  read(): Promise<Blob>;
}

const MAX_ZIP = 300 * 1024 * 1024;
/** Opening a picture takes four bytes for each of these, however small its file is. */
const MAX_PIXELS = 64_000_000;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}
const count = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "picture" : "pictures"}`;

type Source = "folder" | "zip" | "pictures";

/** Android and Linux have no folder window for web pages, only one for files. */
const sources = (d: StudioDeps): Source[] => [d.platform.mobile || d.platform.linux ? "pictures" : "folder", "zip"];

function pick(source: Source, mobile: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = el("input");
    input.type = "file";
    if (source === "folder") input.webkitdirectory = true;
    if (source === "pictures") [input.accept, input.multiple] = ["image/*", true];
    // Android's picker hides some ZIPs when asked for them.
    if (source === "zip" && !mobile) input.accept = ".zip";
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
}

const typed = (path: string, data: BlobPart) => new Blob([data], { type: pictureType(path) });

async function openSource(source: Source, files: File[]): Promise<PackPlan<PackFile>> {
  if (source !== "zip")
    return planPack(files.map((f) => {
      // Android sometimes gives a name without its ending.
      const path = pictureType(f.name) ? f.webkitRelativePath || f.name : `${f.webkitRelativePath || f.name}.${f.type.replace("image/", "")}`;
      return { path, read: async () => typed(path, f) };
    }), "");
  const [zip] = files;
  if (zip.size > MAX_ZIP) throw new AssetError("That ZIP is larger than 300 MB. Split it into smaller ones.");
  let entries: ReturnType<typeof readZip>;
  try {
    entries = readZip(new Uint8Array(await zip.arrayBuffer()));
  } catch {
    throw new AssetError("That isn’t a ZIP file Whitey can open.");
  }
  return planPack(entries.map((e) => ({ path: e.name, read: async () => typed(e.name, (await e.read()) as BlobPart) })), pictureName(zip.name));
}

/** A picture's size, read before its pixels are. Rejects when it isn't a picture, or an enormous one. */
async function measured(blob: Blob): Promise<{ url: string; w: number; h: number }> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new AssetError("Not a picture."));
      img.src = url;
    });
    const w = img.naturalWidth || 512, h = img.naturalHeight || 512;
    if (w * h > MAX_PIXELS) throw new AssetError("Too many pixels.");
    return { url, w, h };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

/** Choose a folder, a ZIP or pictures, then which groups to keep. `done` gets the pack's name. */
export function addPack(d: StudioDeps, done: (pack: string) => void): void {
  d.ui.openDialog((root, close) => {
    root.classList.add("pack-dialog");
    const from = sources(d);
    const label = { folder: "Choose a folder", zip: "Choose a ZIP file", pictures: "Choose pictures" };
    const problem = el("p", "pack-problem");
    problem.setAttribute("role", "alert");
    const buttons = from.map((source, i) => {
      const b = el("button", i ? "secondary" : "primary", label[source]);
      b.onclick = async () => {
        problem.textContent = "";
        const files = await pick(source, d.platform.mobile);
        if (!files.length || !root.isConnected) return;
        for (const b of buttons) b.disabled = true;
        try {
          const plan = await openSource(source, files);
          if (!root.isConnected) return;
          if (plan.groups.length) return chooseGroups(d, root, close, plan, done);
          problem.textContent = "There are no pictures in that. Whitey can use PNG, JPEG, GIF, WebP, BMP and SVG.";
        } catch (err) {
          console.warn("pack not opened", err);
          problem.textContent = err instanceof AssetError ? err.message : "That could not be opened.";
        }
        for (const b of buttons) b.disabled = false;
      };
      return b;
    });
    const cancel = el("button", "secondary", "Cancel");
    cancel.onclick = close;
    const actions = el("div", "actions");
    actions.append(cancel, ...buttons.reverse());
    root.append(
      el("h2", "", "Add a pack"),
      el("p", "", `Turn a ${from[0] === "folder" ? "folder or ZIP" : "ZIP"} of pictures, such as poses or stickers, into a pack in My Stuff. Its subfolders become groups.`),
      el("p", "menu-hint", "Bought or downloaded pictures keep their maker’s rules. Check them before you share a board that uses one."),
      problem, actions,
    );
  });
}

function chooseGroups(d: StudioDeps, root: HTMLElement, close: () => void, plan: PackPlan<PackFile>, done: (pack: string) => void): void {
  const title = el("h2", "", "What do you want to keep?");
  title.tabIndex = -1;
  const naming = el("label", "pack-name", "Pack name"), name = el("input");
  name.maxLength = 40;
  name.value = plan.name;
  naming.append(name);
  const list = el("div", "pack-groups");
  const rows = plan.groups.map((group) => {
    const row = el("label"), box = el("input"), img = el("img"), words = el("span", "", group.name || (plan.groups.length > 1 ? "Not in a folder" : "All of them"));
    box.type = "checkbox";
    box.checked = true;
    img.alt = "";
    row.append(box, img, words, el("small", "", count(group.files.length)));
    list.append(row);
    return { group, box, img };
  });
  const status = el("p", "menu-hint");
  status.setAttribute("role", "status");
  const actions = el("div", "actions"), cancel = el("button", "secondary", "Cancel"), add = el("button", "primary");
  actions.append(cancel, add);
  const left = plan.others ? `${plan.others} other ${plan.others === 1 ? "file isn’t a picture and stays" : "files aren’t pictures and stay"} out.` : "";
  const picked = () => rows.filter((r) => r.box.checked).flatMap((r) => r.group.files.map((file) => ({ file, group: r.group.name })));
  const sync = () => {
    const n = picked().length;
    add.textContent = n ? `Add ${count(n)}` : "Add";
    add.disabled = !n || n > MAX_PACK || !collectionName(name.value);
    status.textContent = n > MAX_PACK ? `A pack can take ${MAX_PACK.toLocaleString("en")} pictures at a time. Untick some groups, then add them after.` : left;
  };
  list.onchange = name.oninput = sync;
  root.replaceChildren(title, naming, list, status, actions);
  title.focus({ preventScroll: true });
  sync();

  let stopped = false;
  const open = () => !stopped && root.isConnected && d.ui.dialog.open;
  const urls: string[] = [];
  d.ui.dialog.addEventListener("close", () => {
    stopped = true;
    urls.forEach((u) => URL.revokeObjectURL(u));
  }, { once: true });
  cancel.onclick = close;

  void (async () => {
    for (const { group, img } of rows) {
      if (!open()) return;
      try {
        const { url } = await measured(await group.files[0].read());
        if (!open()) return URL.revokeObjectURL(url);
        urls.push(url);
        img.src = url;
      } catch {
        // Its row stays without a picture. Adding it counts what can't be read.
      }
    }
  })();

  add.onclick = async () => {
    const pack = collectionName(name.value), files = picked();
    for (const e of [add, name, ...rows.map((r) => r.box)]) e.disabled = true;
    try {
      const made = await makeEntries(d, pack, files, open, (n) => (status.textContent = `Adding ${n} of ${files.length}…`));
      if (!made) return;
      const { entries, failed } = made;
      if (!entries.length) {
        status.textContent = "None of those pictures could be opened.";
        cancel.textContent = "Close";
        return;
      }
      const have = await shelf.list(), known = new Set(have.map((e) => e.id));
      const fresh = entries.filter((e) => !known.has(e.id));
      // Adding to a hidden pack shows it again.
      const shown = have.filter((e) => e.folder === pack && e.group !== undefined && e.hidden).map(({ hidden: _, ...e }) => e);
      if (!open()) return;
      await shelf.saveAll([...fresh, ...shown]);
      close();
      d.ui.toast([
        fresh.length ? `Added ${count(fresh.length)} to ${pack}.` : `${pack} already has all of these.`,
        failed ? `${count(failed)} could not be opened.` : "",
      ].join(" ").trim(), failed ? 6000 : 3500);
      done(pack);
    } catch (err) {
      console.warn("pack not added", err);
      if (!root.isConnected) return;
      close();
      d.ui.toast("The pack could not be added. Check this device’s storage.", 6000);
    }
  };
}

/** Store the pictures and prepare their entries. Null when she closed the window meanwhile. */
async function makeEntries(d: StudioDeps, pack: string, files: { file: PackFile; group: string }[], open: () => boolean, progress: (n: number) => void) {
  const ready: { file: PackFile; group: string; src: string; w: number; h: number; thumb?: string }[] = [];
  let failed = 0;
  for (const [i, { file, group }] of files.entries()) {
    if (!open()) return null;
    if (i % 5 === 0) progress(i + 1);
    try {
      const blob = await file.read(), { url, w, h } = await measured(blob);
      URL.revokeObjectURL(url);
      const { name: src } = await d.assets.add(blob.type === "image/svg+xml" ? await svgToPng(blob) : blob);
      const thumb = thumbnailDataUrl(d.renderer, [{ type: "image", id: "thumb", x: 0, y: 0, w, h, src }], 180, 105, "#fff");
      d.assets.forget(src);
      ready.push({ file, group, src, w, h, thumb });
    } catch (err) {
      // A bad picture is an Error. A full disk comes from Rust as plain text, and stops everything.
      if (err instanceof Error) {
        console.warn("picture skipped", file.path, err);
        failed++;
      } else throw err;
    }
  }
  const sizes = packSizes(ready);
  const entries: LibraryEntry[] = [];
  for (const [i, { file, group, src, thumb }] of ready.entries()) {
    const item: ImageItem = { type: "image", id: newId("i"), x: 0, y: 0, ...sizes[i], src };
    entries.push({
      // The same picture in the same place gets the same id, so adding a pack twice doesn't double it.
      id: "pk_" + (await digestName(new TextEncoder().encode([pack, group, src].join("\n")))).slice(0, 32),
      name: pictureName(file.path), folder: pack, group, favorite: false, clip: serializeClip([item]), ...(thumb ? { thumb } : {}),
    });
  }
  return { entries, failed };
}

/** Hide or show every picture of a pack. */
export async function hidePack(name: string, hide: boolean): Promise<void> {
  const pack = packsIn(await shelf.list()).find((p) => p.name === name);
  await shelf.saveAll((pack?.entries ?? []).map(({ hidden: _, ...e }) => (hide ? { ...e, hidden: true } : e)));
}

/** Take a pack out of My Stuff. Boards keep the pictures they use, because those are files of their own. */
export async function removePack(name: string): Promise<void> {
  const pack = packsIn(await shelf.list()).find((p) => p.name === name);
  await shelf.removeAll((pack?.entries ?? []).map((e) => e.id));
}
