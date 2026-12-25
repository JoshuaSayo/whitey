import { EXCALIDRAW_RE, nameOf, readyParts } from "../editor/excalidraw-import";
import { collectionName } from "../model/library";
import { describeLost, readExcalidraw, type Library, type Lost } from "../model/excalidraw";
import { shelf } from "../platform/comics";
import type { StudioDeps } from "./export";
import { thumbnailDataUrl } from "./preview";
import "./excalidraw.css";

export const LIBRARIES_URL = "https://libraries.excalidraw.com";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}

/** Say what a drawing lost on the way. Nothing appears when all of it came along. */
export function showLost(d: Pick<StudioDeps, "ui">, name: string, lost: Lost): void {
  const lines = describeLost(lost);
  if (!lines.length) return;
  d.ui.openDialog((root, close) => {
    root.classList.add("excalidraw-dialog");
    const list = el("ul");
    list.append(...lines.map((l) => el("li", "", l)));
    const actions = el("div", "actions");
    const ok = el("button", "primary", "OK");
    ok.onclick = close;
    actions.append(ok);
    root.append(el("h2", "", "Some things look different"), el("p", "", `“${name}” is open in a new tab. The Excalidraw file hasn’t changed.`), list, actions);
  });
}

/** Android's picker has no type for these files, so it shows all of them. */
export function pickLibrary(mobile: boolean): Promise<File | null> {
  return new Promise((resolve) => {
    const input = el("input");
    input.type = "file";
    if (!mobile) input.accept = ".excalidrawlib";
    input.dataset.libraryPicker = "true";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

export async function openLibraryFile(d: StudioDeps, file: File, done: (folder: string) => void): Promise<void> {
  const found = readExcalidraw(await file.text());
  if (found?.kind !== "library") {
    d.ui.toast(found || EXCALIDRAW_RE.test(file.name) ? "That file is a drawing, not a library. Open it with Menu > Open." : "That isn’t an Excalidraw library. Its name ends in .excalidrawlib.", 6000);
    return;
  }
  await chooseParts(d, found, file.name, done);
}

/** Tick what to keep from a library. The rest never reaches My Stuff. */
export async function chooseParts(d: StudioDeps, library: Library, file: string, done: (folder: string) => void): Promise<void> {
  const folder = collectionName(nameOf(file)) || "Excalidraw";
  const opening = d.ui.toast("Opening the library…", 120_000);
  let ready: Awaited<ReturnType<typeof readyParts>>, have: Set<string>;
  try {
    ready = await readyParts(d, library, folder);
    have = new Set((await shelf.list()).map((e) => e.id));
  } catch (err) {
    console.warn("library not opened", err);
    d.ui.toast("The library could not be opened.", 5000);
    return;
  } finally {
    opening.remove();
  }
  const { parts, lost } = ready;
  if (!parts.length) {
    d.ui.toast("There is nothing in that library that Whitey can show.", 5000);
    return;
  }
  d.ui.openDialog((root, close) => {
    root.classList.add("excalidraw-dialog");
    // Focus on the list or a button would scroll the title out of a sideways phone.
    const title = el("h2", "", "What do you want to keep?");
    title.tabIndex = -1;
    title.autofocus = true;
    root.append(title, el("p", "", `Ticked drawings go to My Stuff, in the folder ${folder}.`));
    const list = el("div", "library-parts");
    const boxes: HTMLInputElement[] = [], pictures: HTMLImageElement[] = [];
    for (const part of parts) {
      const row = el("label", "library-part");
      const box = el("input");
      box.type = "checkbox";
      box.disabled = have.has(part.id);
      box.checked = !box.disabled;
      const img = el("img");
      img.alt = "";
      row.append(box, img, el("span", "", part.name));
      if (box.disabled) row.append(el("small", "", "Already there"));
      list.append(row);
      boxes.push(box);
      pictures.push(img);
    }
    const free = () => boxes.filter((b) => !b.disabled);
    const actions = el("div", "actions"), all = el("button", "secondary"), cancel = el("button", "secondary", "Cancel"), add = el("button", "primary");
    const sync = () => {
      const n = free().filter((b) => b.checked).length;
      add.textContent = n ? `Add ${n}` : "Add";
      add.disabled = !n;
      all.textContent = free().every((b) => b.checked) ? "Untick all" : "Tick all";
      all.hidden = free().length < 2;
    };
    list.onchange = sync;
    all.onclick = () => {
      const on = free().some((b) => !b.checked);
      for (const b of free()) b.checked = on;
      sync();
    };
    cancel.onclick = close;
    const open = () => root.isConnected && !!root.closest("dialog")?.open;
    const picture = (i: number) => (pictures[i].src ||= thumbnailDataUrl(d.renderer, parts[i].items, 180, 105, "#fff") ?? "");
    add.onclick = async () => {
      add.disabled = all.disabled = true;
      const picked = parts.flatMap((_, i) => (boxes[i].checked ? [i] : []));
      for (const b of boxes) b.disabled = true;
      let added = 0;
      try {
        for (const i of picked) {
          const { id, name, clip } = parts[i];
          const thumb = picture(i);
          await shelf.save({ id, name, folder, favorite: false, clip, ...(thumb.startsWith("data:") ? { thumb } : {}) });
          added++;
          if (added % 10 === 0) add.textContent = `Adding ${added} of ${picked.length}…`;
        }
      } catch (err) {
        console.warn("library not saved", err);
        d.ui.toast(added ? `Only ${added} of ${picked.length} could be added. Check this device’s storage.` : "The library could not be added. Check this device’s storage.", 6000);
      }
      if (!added) return close();
      close();
      if (added === picked.length) d.ui.toast(`Added ${added === 1 ? parts[picked[0]].name : `${added} drawings`} to My Stuff`);
      done(folder);
    };
    actions.append(all, cancel, add);
    const notes = describeLost(lost);
    root.append(list, ...(notes.length ? [el("p", "menu-hint", notes.join(" "))] : []), actions);
    sync();
    // Big libraries have hundreds of drawings, so their pictures come in one by one.
    void (async () => {
      for (let i = 0; i < parts.length; i++) {
        await new Promise((r) => setTimeout(r));
        if (!open()) return;
        picture(i);
      }
    })();
  });
}
