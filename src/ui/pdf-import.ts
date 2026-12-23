import { canvasBlob } from "../render/canvas-blob";
import type { AssetStore } from "../editor/assets";
import type { Editor } from "../editor/editor";
import {
  MAX_PDF_PAGES,
  pageNumbers,
  pageSize,
  placePages,
  type PageLayout,
  type PagePicture,
} from "../model/pdf-pages";
import type { BBox, Vec, View } from "../model/types";
import type { WhiteyUI } from "./ui";
import { ICONS } from "./icons";
import { action } from "./reference";
import "./pdf-import.css";

const BATCH = 4;
interface ImportContext {
  ui: WhiteyUI;
  editor: Editor;
  assets: AssetStore;
  current: () => boolean;
  fit: (box: BBox) => View;
}

async function openFile(file: File, signal: AbortSignal) {
  if (file.size > 40 * 1024 * 1024) throw new Error("Choose a PDF under 40 MB. Try splitting a large file first.");
  if (!file.size) throw new Error("This file is empty. Choose another PDF.");
  const [pdf, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const base = new URL(import.meta.env.DEV ? "/node_modules/pdfjs-dist/" : "/pdf-resources/", location.href).href;
  const data = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const task = pdf.getDocument({
    data,
    cMapUrl: base + "cmaps/",
    standardFontDataUrl: base + "standard_fonts/",
    iccUrl: base + "iccs/",
    wasmUrl: base + "wasm/",
    useWorkerFetch: true,
    useWasm: false,
    enableXfa: false,
    stopAtErrors: true,
    canvasMaxAreaInBytes: 16 * 1024 * 1024,
  });
  signal.addEventListener("abort", () => void task.destroy().catch(() => {}), { once: true });
  try {
    return await task.promise;
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException")
      throw new Error("This PDF needs a password. Choose an unlocked copy.");
    throw new Error("Whitey couldn’t open this PDF. Try another copy.");
  }
}

type Pdf = Awaited<ReturnType<typeof openFile>>;
async function render(pdf: Pdf, n: number, canvas: HTMLCanvasElement, longSide: number) {
  const page = await pdf.getPage(n);
  try {
    const { width, height } = page.getViewport({ scale: 1 });
    pageSize(width, height);
    const viewport = page.getViewport({ scale: longSide / Math.max(width, height) });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport, background: "#fff" }).promise;
    return { width, height };
  } finally {
    page.cleanup();
  }
}

// Main-thread JPEG encoding can wait seconds for an idle period. Transfer only
// the rendered page and terminate its worker before starting the next page.
async function snapshot(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<Blob> {
  signal.throwIfAborted();
  if (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined") {
    try {
      const page = await createImageBitmap(canvas);
      try {
        signal.throwIfAborted();
        const blob = await new Promise<Blob | null>((resolve) => {
          const worker = new Worker(new URL("./pdf-jpeg.worker.ts", import.meta.url), { type: "module" });
          const finish = (image: Blob | null) => {
            signal.removeEventListener("abort", cancel);
            worker.terminate();
            resolve(image);
          };
          const cancel = () => finish(null);
          signal.addEventListener("abort", cancel, { once: true });
          worker.onmessage = ({ data }) => finish(data);
          worker.onmessageerror = cancel;
          worker.onerror = (e) => { e.preventDefault(); cancel(); };
          try { worker.postMessage(page, [page]); }
          catch { cancel(); }
        });
        if (blob) return blob;
      } finally {
        page.close();
      }
    } catch { /* Older WebViews may not allow transferable bitmaps or module workers. */ }
  }
  signal.throwIfAborted();
  const blob = await canvasBlob(canvas, "image/jpeg", 0.94);
  if (!blob) throw new Error("No page image");
  return blob;
}

export function importPdf({ ui, editor, assets, current, fit }: ImportContext, file: File, at: Vec | null) {
  const original = editor.items;
  ui.openDialog((root, close) => {
    root.classList.add("pdf-import");
    root.innerHTML = `<h2>${ICONS.pdf} Add PDF pages</h2>
 <p class="pdf-source"></p>
 <div class="pdf-choices" hidden>
 <div class="pdf-nav"><button type="button" aria-label="Previous previews">←</button><span></span><button type="button" aria-label="Next previews">→</button></div>
 <div class="pdf-previews" role="group" aria-label="Page previews"></div>
 <div class="pdf-range"><label>Pages<input type="text" autocomplete="off" spellcheck="false" maxlength="180" placeholder="1, 3–5" value="1"></label><button type="button" title="Preview the first selected page">Show</button></div>
 <label>Layout<select><option value="column">Down the board</option><option value="row">Side by side</option><option value="grid">Grid</option></select></label>
 <p class="dlg-sub">Each page becomes a picture in its own frame. Only selected pages go on the board.</p>
 </div>
 <p role="status" aria-live="polite">Opening on this device…</p>
 <div class="actions"></div>`;
    const controller = new AbortController();
    const { signal } = controller;
    const active = () => !signal.aborted && root.isConnected && ui.dialog.open;
    const unchanged = () => current() && !editor.readOnly && editor.items === original;
    const dispose = () => {
      controller.abort();
      root.replaceChildren();
    };
    // A previous dialog's queued close event can arrive after a new dialog opens.
    ui.dialog.addEventListener(
      "close",
      () => {
        if (!active()) dispose();
      },
      { signal },
    );
    const cancel = action("Cancel", () => {
      dispose();
      close();
    });
    cancel.className = "secondary";
    const add = action("Add pages", () => void insert());
    add.className = "primary";
    add.disabled = true;
    root.querySelector(".actions")!.append(cancel, add);
    const source = root.querySelector(".pdf-source")!;
    source.textContent = file.name;
    const status = root.querySelector<HTMLElement>('[role="status"]')!;
    const choices = root.querySelector<HTMLElement>(".pdf-choices")!;
    const input = root.querySelector("input")!;
    const select = root.querySelector("select")!;
    const previews = root.querySelector<HTMLElement>(".pdf-previews")!;
    const [prev, next] = root.querySelectorAll<HTMLButtonElement>(".pdf-nav button");
    const counter = root.querySelector(".pdf-nav span")!;
    let pdf: Pdf;
    let selection: number[] = [];
    let start = 1,
      generation = 0,
      busy = false;
    let rendering = Promise.resolve();
    function message(text: string, error = false) {
      status.textContent = text;
      status.classList.toggle("problem", error);
    }
    function validate() {
      try {
        selection = pageNumbers(input.value, pdf.numPages);
        message(
          selection.length
            ? selection.length + " selected · up to " + MAX_PDF_PAGES + " at a time"
            : "Select at least one page.",
        );
        input.removeAttribute("aria-invalid");
      } catch (e) {
        selection = [];
        message((e as Error).message, true);
        input.setAttribute("aria-invalid", "true");
      }
      reveal.disabled = add.disabled = busy || !selection.length;
      add.textContent =
        selection.length === 1 ? "Add 1 page" : selection.length ? "Add " + selection.length + " pages" : "Add pages";
      for (const b of previews.querySelectorAll("button"))
        b.setAttribute("aria-pressed", String(selection.includes(Number(b.dataset.page))));
    }
    function show() {
      const ticket = ++generation;
      const last = Math.min(start + BATCH - 1, pdf.numPages);
      counter.textContent = start + (start === last ? "" : "–" + last) + " of " + pdf.numPages;
      prev.disabled = start === 1;
      next.disabled = last === pdf.numPages;
      previews.replaceChildren();
      for (let n = start; n <= last; n++) {
        const button = action("Page " + n, () => {
          if (busy) return;
          if (selection.length === MAX_PDF_PAGES && !selection.includes(n)) {
            message("Deselect a page to add another.", true);
            return;
          }
          input.value = (
            selection.includes(n) ? selection.filter((k) => k !== n) : [...selection, n].sort((a, b) => a - b)
          ).join(", ");
          validate();
        });
        button.dataset.page = String(n);
        const canvas = document.createElement("canvas");
        canvas.setAttribute("aria-hidden", "true");
        button.prepend(canvas);
        previews.append(button);
        rendering = rendering.then(async () => {
          if (!active() || generation !== ticket) return;
          try {
            await render(pdf, n, canvas, 280);
          } catch {
            canvas.replaceWith(Object.assign(document.createElement("span"), { textContent: "No preview" }));
          }
        });
      }
      validate();
    }
    prev.onclick = () => {
      start -= BATCH;
      show();
    };
    next.onclick = () => {
      start += BATCH;
      show();
    };
    const reveal = root.querySelector<HTMLButtonElement>(".pdf-range button")!;
    reveal.onclick = revealFirst;
    input.oninput = validate;
    input.onkeydown = (e) => {
      if (e.key === "ArrowDown" && selection.length) {
        e.preventDefault();
        revealFirst();
      }
      if (e.key === "Enter" && !add.disabled) {
        e.preventDefault();
        add.click();
      }
    };
    function revealFirst() {
      // Make the start of a typed range easy to preview in a long document.
      if (selection.length && (selection[0] < start || selection[0] >= start + BATCH)) {
        start = 1 + Math.floor((selection[0] - 1) / BATCH) * BATCH;
        show();
      }
    }
    async function insert() {
      if (busy || !active() || selection.length === 0) return;
      busy = true;
      generation++;
      choices.inert = true;
      add.disabled = true;
      const pages: PagePicture[] = [];
      const canvas = document.createElement("canvas");
      let page = selection[0];
      try {
        await rendering;
        // Cap decoded pixels across a batch, including square scans on smaller devices.
        const side = Math.min(2304, Math.floor(Math.sqrt(24000000 / selection.length)));
        for (const n of selection) {
          if (!active()) return;
          if (!unchanged()) break;
          page = n;
          message("Preparing page " + n + " · " + (pages.length + 1) + " of " + selection.length);
          const size = await render(pdf, n, canvas, side);
          const blob = await snapshot(canvas, signal);
          if (!active()) return;
          if (!unchanged()) break;
          const image = await assets.add(blob);
          pages.push({ number: n, src: image.name, ...size });
        }
        if (!active()) return;
        if (!unchanged()) {
          dispose();
          close();
          ui.toast("The board changed. Choose the PDF again.", 4500);
          return;
        }
        const center = at ?? {
          x: editor.view.x + editor.viewportW / 2 / editor.view.zoom,
          y: editor.view.y + editor.viewportH / 2 / editor.view.zoom,
        };
        const result = placePages(original, pages, select.value as PageLayout, center);
        editor.commit(result.items, "Add PDF pages", []);
        editor.setView(fit(result.first));
        dispose();
        close();
        ui.toast(
          (pages.length === 1 ? "Page added." : pages.length + " pages added.") +
            " Drag a frame title to move its page.",
          4200,
        );
      } catch {
        if (!active()) return;
        busy = false;
        choices.inert = false;
        show();
        message("Couldn’t add page " + page + ". Nothing was placed. Try fewer pages or another file.", true);
      } finally {
        canvas.width = 0;
      }
    }
    void openFile(file, signal)
      .then((doc) => {
        if (!active()) return;
        pdf = doc;
        choices.hidden = false;
        show();
      })
      .catch((e) => {
        if (!active()) return;
        message(
          e instanceof Error && /^(Choose |This |Whitey )/.test(e.message)
            ? e.message
            : "Couldn’t read this PDF on this device.",
          true,
        );
        cancel.textContent = "Close";
        add.hidden = true;
      });
  });
}
