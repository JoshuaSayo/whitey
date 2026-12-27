import { itemBBox } from "../model/geometry";
import { fitView } from "../editor/camera";
import { referencedAssets } from "../model/assets";
import { exportFileName, exportPixelSize } from "../model/export";
import { framePages, type FramePage } from "../model/frame-pages";
import { inkFor, isDark } from "../model/night";
import { buildPagePdf, pdfPageSize, type PdfPage } from "../model/pdf";
import { canvasBytes, outputBounds, rasterize } from "../render/export";
import { visibleText } from "../render/text-layer";
import type { StudioDeps } from "./export";
import { openFrameContents } from "./frame-contents";
import { ICONS } from "./icons";
import { previewCanvas } from "./preview";
import { action } from "./reference";
import "./page-review.css";

const MAX_PAGES = 24;
type PageChoices = { order: string[]; checked: Set<string>; quality: string };

function iconButton(icon: "left" | "right" | "up" | "down" | "pdf" | "close", title: string, run: () => void) {
  const b = action("", run, title);
  b.className = "btn";
  b.setAttribute("aria-label", title);
  b.innerHTML = ICONS[icon];
  return b;
}

/** Uses the real whiteboard tools, undo and autosave, without creating another copy
 * of the artwork. The control strip and capture preference are session-only. */
export class PageReview {
  private end?: () => void;
  private choices?: PageChoices;
  constructor(
    private readonly d: StudioDeps,
    private readonly clearPin: () => void,
  ) {}
  dismiss() {
    if (!this.end) return false;
    this.end();
    return true;
  }
  annotate(id: string) {
    const { editor: ed, ui } = this.d;
    this.dismiss();
    const editable = () => framePages(ed.items, i => outputBounds(this.d.renderer, i)).filter((p) => !p.locked);
    let pages = editable();
    if (ed.presenting || ed.readOnly || ed.focusFrameId || !pages.some((p) => p.id === id)) return;
    this.clearPin();
    const tool = ed.tool;
    const strip = document.createElement("div");
    strip.className = "page-review";
    strip.setAttribute("role", "group");
    strip.setAttribute("aria-label", "Page annotation");
    const prev = iconButton("left", "Previous page", () => step(-1));
    const next = iconButton("right", "Next page", () => step(1));
    const focus = action("", () => step(0), "Fit this page");
    focus.className = "review-title";
    const pdf = iconButton("pdf", "Choose PDF pages", () => this.open());
    const done = action("Done", () => this.dismiss());
    done.className = "review-done";
    strip.append(prev, focus, next, pdf, done);
    document.getElementById("app")!.append(strip);
    ed.setTool("highlighter");
    ed.clearSelection();
    ed.annotationFrame = id;
    const stop = ed.onChange((kinds) => {
      if (kinds.has("load") || ed.presenting || ed.readOnly) {
        close(false);
        return;
      }
      if (kinds.has("tool") && !["highlighter", "pen", "eraser", "fill", "smudge", "hand", "note", "text", "shape"].includes(ed.tool)) {
        close(false);
        return;
      }
      if (kinds.has("items")) {
        pages = editable();
        if (!pages.some((p) => p.id === ed.annotationFrame)) {
          close(true);
          return;
        }
        update();
      }
    });
    function update() {
      const i = pages.findIndex((p) => p.id === ed.annotationFrame);
      if (i === -1) return;
      prev.disabled = i === 0;
      next.disabled = i === pages.length - 1;
      focus.textContent = pages[i].name + " · " + (i + 1) + "/" + pages.length;
      focus.setAttribute("aria-label", "Fit " + pages[i].name + ", " + (i + 1) + " of " + pages.length);
    }
    let fitted = ed.view;
    function step(delta: number, positionOnly = false) {
      const i = pages.findIndex((p) => p.id === ed.annotationFrame);
      const page = pages[i + delta];
      if (!page || ed.live.stroke || ed.editingNoteId) return;
      ed.annotationFrame = page.id;
      update();
      const ins = ui.chromeInsets();
      const w = Math.max(1, innerWidth - ins.left - ins.right);
      strip.style.left = ins.left + w / 2 + "px";
      strip.style.top = ins.top + "px";
      strip.style.maxWidth = w + "px";
      const top = ins.top + strip.offsetHeight + 4;
      const h = Math.max(64, innerHeight - top - ins.bottom);
      if (positionOnly) return;
      const frame = ed.items.find((i) => i.id === page.id);
      const v = fitView(frame ? itemBBox(frame) : page.box, w, h, 8, 3);
      fitted = { ...v, x: v.x - ins.left / v.zoom, y: v.y - top / v.zoom };
      ed.setView(fitted);
    }
    const resize = () => step(0);
    const observer = new ResizeObserver(() => step(0, ed.view !== fitted));
    observer.observe(document.getElementById("toolbar")!);
    const close = (restore: boolean) => {
      this.end = undefined;
      stop();
      observer.disconnect();
      window.removeEventListener("resize", resize);
      strip.remove();
      this.choices = undefined;
      ed.annotationFrame = undefined;
      if (restore && !ed.presenting && !ed.readOnly) ed.setTool(tool);
    };
    this.end = () => close(true);
    window.addEventListener("resize", resize);
    step(0);
  }

  open(returning?: PageChoices & { inspected: string }) {
    const { editor: ed, ui, renderer, assets, fonts, platform } = this.d;
    ui.closePopover();
    ui.commitNoteEdit();
    const snapshot = ed.items;
    const pages = framePages(snapshot, i => outputBounds(renderer, i));
    if (!pages.length) {
      ui.toast("Add a PDF or put some work in a frame first.");
      return;
    }
    const saved = returning ?? this.choices;
    if (saved) {
      const order = new Map(saved.order.map((id, i) => [id, i]));
      pages.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
    }
    const selected = new Set(
      pages
        .filter((p) =>
          saved && (returning || saved.checked.size) ? saved.checked.has(p.id) : ed.selection.has(p.id) || p.id === ed.annotationFrame,
        )
        .map((p) => p.id),
    );
    if (!returning && pages.length === 1) selected.add(pages[0].id);
    ui.openDialog((root, close) => {
      root.classList.add("page-pdf");
      root.innerHTML = `<h2>${ICONS.pdf} Frames to PDF</h2>
 <p class="dlg-sub">Mark up a frame on the board, or check pages to save. The arrows change PDF order only.</p>
 <div class="page-options"></div>
 <div class="pdf-rows"></div>
 <p role="status" aria-live="polite"></p>
 <div class="actions"></div>`;
      const current = () => root.isConnected && ui.dialog.open;
      const rows = root.querySelector<HTMLElement>(".pdf-rows")!;
      const options = root.querySelector<HTMLElement>(".page-options")!;
      const status = root.querySelector<HTMLElement>('[role="status"]')!;
      const toggle = action("Select all", () => {
        if (selected.size === pages.length) selected.clear();
        else if (pages.length <= MAX_PAGES) pages.forEach((p) => selected.add(p.id));
        else selected.clear();
        update();
      });
      toggle.className = "secondary";
      const quality = document.createElement("select");
      quality.setAttribute("aria-label", "PDF quality");
      quality.innerHTML =
        '<option value="2">Fine · 2×</option><option value="1">Smaller · 1×</option><option value="3">Print · 3×</option>';
      if (saved) quality.value = saved.quality;
      options.append(toggle, quality);
      // Pages are white, so light ink from Night paper is made dark unless she wants it as it is.
      const night = isDark(ed.paper);
      const lightInk = document.createElement("select");
      lightInk.setAttribute("aria-label", "Light ink");
      lightInk.innerHTML = '<option value="dark">Light ink made dark</option><option value="keep">Light ink kept</option>';
      const art = (p: FramePage) => (night && lightInk.value === "dark" ? inkFor(p.items, "#ffffff") : p.items);
      if (night && pages.some((p) => art(p) !== p.items)) options.append(lightInk);
      const cancel = action("Cancel", close);
      cancel.className = "secondary";
      const save = action("Save PDF", () => void run());
      save.className = "primary";
      root.querySelector(".actions")!.append(cancel, save);
      let busy = false;
      const checks = new Map<string, HTMLInputElement>();
      function update() {
        save.disabled = busy || !selected.size || selected.size > MAX_PAGES;
        toggle.textContent =
          selected.size === pages.length || pages.length > MAX_PAGES ? "Clear selection" : "Select all";
        toggle.disabled = pages.length > MAX_PAGES && !selected.size;
        let n = 0;
        for (const p of pages) {
          const box = checks.get(p.id)!;
          box.checked = selected.has(p.id);
          box.disabled = !box.checked && selected.size >= MAX_PAGES;
          box.parentElement!.querySelector("small")!.textContent = box.checked ? "PDF " + ++n : "";
        }
        if (selected.size > MAX_PAGES) {
          status.textContent = "Select no more than " + MAX_PAGES + " pages.";
          return;
        }
        status.textContent = selected.size
          ? selected.size + (selected.size === 1 ? " page" : " pages") + " selected · white paper"
          : "Choose up to " + MAX_PAGES + " frames. Only visible contents inside each page are included.";
      }
      const previews = new Map<string, HTMLElement>();
      // Load thumbnails as they enter the list. Keep each decode bounded and release old jobs on close.
      let loading = Promise.resolve();
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target as HTMLElement;
            const page = pages.find((p) => p.id === el.dataset.id);
            if (!page) continue;
            observer.unobserve(el);
            loading = loading
              .then(async () => {
                if (!current()) return;
                if (!(await assets.preview(referencedAssets(page.items), current))) throw Error();
                await fonts?.whenReady(page.items);
                if (current()) el.replaceChildren(previewCanvas(renderer, art(page), 88, 66, "#ffffff", page.box));
              })
              .catch(() => {
                if (current()) el.textContent = "Unavailable";
              });
          }
        },
        { root: rows },
      );
      const cleanup = () => {
        if (current()) return;
        observer.disconnect();
        ui.dialog.removeEventListener("close", cleanup);
        root.replaceChildren();
      };
      ui.dialog.addEventListener("close", cleanup);
      function move(p: FramePage, delta: number) {
        const i = pages.indexOf(p),
          to = i + delta;
        if (busy || !pages[to]) return;
        [pages[i], pages[to]] = [pages[to], pages[i]];
        render();
        const box = checks.get(p.id)!;
        box.focus({ preventScroll: true });
        box.closest(".pdf-row")?.scrollIntoView({ block: "nearest" });
      }
      const choices = (): PageChoices => ({
        order: pages.map(p => p.id),
        checked: new Set(selected),
        quality: quality.value,
      });
      const render = () => {
        rows.replaceChildren();
        pages.forEach((p, i) => {
          const row = document.createElement("div");
          row.className = "pdf-row";
          const label = document.createElement("label");
          const box = document.createElement("input");
          box.type = "checkbox";
          box.setAttribute("aria-label", "Include " + p.name);
          checks.set(p.id, box);
          box.onchange = () => {
            if (box.checked) selected.add(p.id);
            else selected.delete(p.id);
            update();
          };
          const number = document.createElement("small");
          let thumb = previews.get(p.id);
          if (!thumb) {
            thumb = document.createElement("span");
            thumb.dataset.id = p.id;
            thumb.className = "page-thumb";
            previews.set(p.id, thumb);
            observer.observe(thumb);
          }
          const name = document.createElement("strong");
          name.textContent = p.name;
          name.title = p.name;
          label.append(box, thumb, name, number);
          const up = iconButton("up", "Move " + p.name + " earlier", () => move(p, -1));
          const down = iconButton("down", "Move " + p.name + " later", () => move(p, 1));
          up.disabled = i === 0;
          down.disabled = i === pages.length - 1;
          row.append(label);
          const inspect = action("Contents", () => {
            if (busy || !current()) return;
            if (ed.items !== snapshot) {
              status.textContent = "The board changed. Reopen the preview.";
              return;
            }
            const resume = { ...choices(), inspected: p.id };
            close();
            // Rebuild the PDF from the latest items even when the checkbox choices stay the same.
            openFrameContents(ui, ed, renderer, p.id, () => this.open(resume));
          }, "Check contents of " + p.name);
          inspect.className = "secondary page-inspect";
          inspect.setAttribute("aria-label", inspect.title);
          row.append(inspect);
          if (!ed.readOnly && !p.locked && !ed.focusFrameId) {
            const annotate = action(
              "Mark up",
              () => {
                if (ed.items === snapshot) {
                  close();
                  this.annotate(p.id);
                  if (ed.annotationFrame === p.id) this.choices = choices();
                }
              },
              "Mark up " + p.name,
            );
            annotate.className = "secondary";
            annotate.setAttribute("aria-label", "Mark up " + p.name);
            row.append(annotate);
          }
          row.append(up, down);
          rows.append(row);
        });
        update();
      };
      render();
      if (returning) queueMicrotask(() => {
        if (!current()) return;
        const row = checks.get(returning.inspected)?.closest(".pdf-row");
        row?.querySelector<HTMLButtonElement>(".page-inspect")?.focus({ preventScroll: true });
        row?.scrollIntoView({ block: "nearest" });
      });

      async function run() {
        if (busy || save.disabled) return;
        const list = pages.filter((p) => selected.has(p.id));
        if (!list.length || list.length > MAX_PAGES) return;
        const check = () => {
          if (!current()) throw Error("Preview closed.");
          if (ed.items !== snapshot) throw Error("The board changed. Reopen the preview.");
        };
        busy = save.disabled = options.inert = rows.inert = true;
        try {
          const output: PdfPage[] = [];
          let bytes = 0;
          for (const p of list) {
            check();
            status.textContent = "Rendering " + (output.length + 1) + " of " + list.length + " · " + p.name;
            await new Promise((r) => setTimeout(r, 20));
            check();
            const names = referencedAssets(p.items);
            await assets.whenLoaded(names);
            await fonts?.whenReady(p.items);
            check();
            if (names.some((name) => assets.isMissing(name)))
              throw Error("A picture is missing on " + p.name + ". Restore it or leave that frame out.");
            const size = exportPixelSize(
              p.box,
              Number(quality.value),
              platform.mobile ? { maxSide: 3000, maxArea: 5500000 } : { maxSide: 5400, maxArea: 14000000 },
            );
            const jpeg = await canvasBytes(
              rasterize(renderer, art(p), p.box, size.w, size.h, "#ffffff"),
              "image/jpeg",
              0.94,
            );
            bytes += jpeg.length;
            if (bytes > (platform.mobile ? 24 : 64) * 1024 * 1024)
              throw Error("This PDF is large. Choose fewer pages or Smaller quality.");
            const page = pdfPageSize(p.box.maxX - p.box.minX, p.box.maxY - p.box.minY);
            const runs = await visibleText(renderer, p.items, p.box, size.scale);
            check();
            output.push({ img: { width: size.w, height: size.h, jpeg }, page, text: { runs, bbox: p.box } });
          }
          check();
          cancel.disabled = true;
          status.textContent = "Saving PDF…";
          const name = await platform.saveExportFile(
            exportFileName("pdf", "board").replace("board", "pages"),
            buildPagePdf(output),
            "pdf",
          );
          if (!current()) return;
          if (name) {
            close();
            ui.toast("Saved " + name);
          } else status.textContent = "Save cancelled. Your choices are still here.";
        } catch (e) {
          if (current())
            status.textContent = e instanceof Error ? e.message : "Couldn’t save this PDF. Try fewer pages.";
        } finally {
          busy = save.disabled = cancel.disabled = options.inert = rows.inert = false;
        }
      }
    });
  }
}
