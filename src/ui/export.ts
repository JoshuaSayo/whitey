import { handLabel } from "../model/sketch";
import { referencedAssets } from "../model/assets";
import { frameMembers, isBoardFrame } from "../model/board-frames";
import { forOutput, type Item } from "../model/types";
// The Export dialog: pick what to export (whole board, selection, or what's on
// screen), the format (PNG, JPG, SVG, PDF), the size and the background, with a
// live preview, like the download panel in Canva.

import type { AssetStore } from "../editor/assets";
import type { FontStore } from "../editor/fonts";
import type { Editor } from "../editor/editor";
import { visibleWorldRect } from "../editor/camera";
import {
  DESKTOP_LIMITS,
  FORMAT_INFO,
  MOBILE_LIMITS,
  defaultExportOptions,
  exportFileName,
  exportPixelSize,
  exportRegion,
  supportsTransparency,
  usesScale,
  type ExportArea,
  type ExportBackground,
  type ExportFormat,
  type ExportOptions,
} from "../model/export";
import { imageTarget } from "../platform/clipboard";
import type { Platform } from "../platform/platform";
import { backgroundColor, exportBytes, outputBounds } from "../render/export";
import { inkFor, isDark } from "../model/night";
import { paperColor, type Renderer } from "../render/renderer";
import { ICONS } from "./icons";
import { previewCanvas } from "./preview";
import type { WhiteyUI } from "./ui";
import "./share-image.css";

export interface ExportDeps {
  editor: Editor;
  renderer: Renderer;
  assets: AssetStore;
  /** Fonts the text uses (waited for, and put inside an SVG). */
  fonts?: FontStore;
  platform: Platform;
  ui: WhiteyUI;
  /** The choices she made last time. */
  pages?(): void;
  saved?: Partial<ExportOptions>;
  remember(o: ExportOptions): void;
}

export type StudioDeps = Omit<ExportDeps, "saved" | "remember">;

function segmented<T extends string>(
  label: string,
  choices: { value: T; text: string; disabled?: boolean; tip?: string }[],
  current: T,
  onPick: (v: T) => void,
): HTMLElement {
  const row = document.createElement("div");
  row.className = "export-row";
  const name = document.createElement("span");
  name.className = "export-label";
  name.textContent = label;
  const seg = document.createElement("div");
  seg.className = "seg";
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", label);
  for (const c of choices) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = c.text;
    b.dataset.value = c.value;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(c.value === current));
    b.disabled = !!c.disabled;
    if (c.tip) b.title = c.tip;
    b.onclick = () => onPick(c.value);
    seg.append(b);
  }
  row.append(name, seg);
  return row;
}

const fmtPx = (n: number) => n.toLocaleString();

export function openExportDialog(d: ExportDeps, asImage = false): void {
  const ed = d.editor;
  const opts: ExportOptions = { ...defaultExportOptions(), ...d.saved };
  if (!(opts.format in FORMAT_INFO)) opts.format = "png";
  if (![1, 2, 3].includes(opts.scale)) opts.scale = 2;
  if (!["paper", "white", "transparent"].includes(opts.background)) opts.background = "white";
  const { items, selection } = ed;
  const mobile = d.platform.mobile;
  const limits = mobile ? MOBILE_LIMITS : DESKTOP_LIMITS;
  const screen = visibleWorldRect(ed.view, ed.viewportW, ed.viewportH);
  const paper = paperColor(ed.look);
  opts.area = items.some(i => selection.has(i.id) && forOutput(i)) ? "selection" : "board";
  if (asImage) {
    // Never substitute a whole-board export for an empty selection.
    if (opts.area !== "selection") {
      d.ui.toast("Select visible artwork or a frame first. Tracing guides stay private unless included in exports.");
      return;
    }
    opts.format = "png";
    if (opts.background === "white") opts.background = "paper";
  }
  const image = asImage ? exportRegion(items, "selection", selection, screen) : null;
  const target = asImage ? imageTarget(mobile) : null;
  const verb = mobile ? "Share" : "Copy";

  d.ui.openDialog((root, close) => {
    root.classList.add("export-dlg");
    if (asImage) root.classList.add("share-image");
    root.innerHTML = `<h2>${ICONS.exportImage} ${asImage ? verb + " as image" : "Export"}</h2>`;
    const previewBox = document.createElement("div");
    previewBox.className = "export-preview";
    const controls = document.createElement("div");
    controls.className = "export-controls";
    const info = document.createElement("p");
    info.className = "export-info";
    const status = document.createElement("p");
    status.className = "export-status";
    status.hidden = true;
    status.setAttribute("role", "status");
    const actions = document.createElement("div");
    actions.className = "actions";
    const cancel = document.createElement("button");
    cancel.className = "secondary";
    cancel.textContent = "Cancel";
    cancel.onclick = close;
    const go = document.createElement("button");
    go.className = "primary";
    go.dataset.action = "export";
    const save = document.createElement("button");
    save.className = "secondary";
    save.textContent = "Save PNG";
    actions.append(cancel);
    if (target) actions.append(save);
    actions.append(go);

    const region = () => exportRegion(items, opts.area, selection, screen, it => outputBounds(d.renderer, it));
    // Light ink from Night paper would vanish on white, so it is made dark unless she wants it as it is.
    let keepLight = false;
    const inked = (list: readonly Item[]) => (opts.background === "white" && isDark(paper) ? inkFor(list, "#ffffff") : list);
    const art = (list: readonly Item[]) => (keepLight ? list : inked(list));
    const active = () => !!root.closest("dialog[open]");

    const render = () => {
      if (!supportsTransparency(opts.format) && opts.background === "transparent") opts.background = "white";
      const r = region();
      controls.replaceChildren();
      if (!asImage) {
        const selected = frameMembers(items, selection);
        const nSel = items.filter(i => forOutput(i) && selected.has(i.id)).length;
        controls.append(
          segmented<ExportArea>(
            "What",
            [
              { value: "board", text: "Whole board" },
              { value: "selection", text: nSel ? `Selection (${nSel})` : "Selection", disabled: nSel === 0, tip: nSel ? undefined : "Select something with the lasso first" },
              { value: "screen", text: "What's on screen" },
            ],
            opts.area,
            (v) => ((opts.area = v), render()),
          ),
          segmented<ExportFormat>(
            "Format",
            (Object.keys(FORMAT_INFO) as ExportFormat[]).map((f) => ({ value: f, text: FORMAT_INFO[f].label })),
            opts.format,
            (v) => ((opts.format = v), render()),
          ),
        );
        const hint = document.createElement("p");
        hint.className = "export-hint";
        hint.textContent = FORMAT_INFO[opts.format].hint;
        controls.append(hint);
      } else if (!target) {
        status.hidden = false;
        status.textContent = `${mobile ? "Sharing" : "Copying"} is unavailable here. You can still save a PNG.`;
      }
      if (usesScale(opts.format)) {
        controls.append(
          segmented<string>(
            "Size",
            [1, 2, 3].map((k) => ({ value: String(k), text: `${k}×` })),
            String(opts.scale),
            (v) => ((opts.scale = Number(v)), render()),
          ),
        );
      }
      controls.append(
        segmented<ExportBackground>(
          "Background",
          [
            ...(!asImage ? [{ value: "white" as const, text: "White" }] : []),
            { value: "paper", text: "Paper" },
            {
              value: "transparent",
              text: "See-through",
              disabled: !supportsTransparency(opts.format),
              tip: supportsTransparency(opts.format) ? undefined : "Only PNG and SVG can be see-through",
            },
          ],
          opts.background,
          (v) => ((opts.background = v), render()),
        ),
      );

      if (r && inked(r.items) !== r.items) {
        controls.append(segmented<string>("Light ink", [{ value: "dark", text: "Make it dark" }, { value: "keep", text: "Keep it light" }],
          keepLight ? "keep" : "dark", (v) => ((keepLight = v === "keep"), render())));
      }

      previewBox.replaceChildren();
      const background = backgroundColor(opts.background, opts.format, paper);
      previewBox.classList.toggle("checker", background === null);
      if (!r || r.items.length === 0) {
        const empty = document.createElement("p");
        empty.textContent = ed.items.some(i=>i.type==="pose"&&!i.pose.include)?"Guides stay out of exports. Add a drawing or turn on Include in exports under Draw with Whitey.":opts.area === "screen" ? "Nothing is on screen right now." : "There is nothing on the board to export yet.";
        previewBox.append(empty);
        info.textContent = "";
        go.disabled = save.disabled = true;
        go.textContent = "Export";
        return;
      }
      previewBox.append(previewCanvas(d.renderer, art(r.items), 440, 200, background, r.bbox));
      const size = exportPixelSize(r.bbox, opts.scale, limits);
      if (opts.format === "svg") info.textContent = r.items.some(i => i.type==="pose" || i.panelId || (i.type === "image" && (i.crop || i.covers)))
        ? "References, masked artwork and covered pictures are embedded as rendered images." : "Vector file: stays sharp at any size.";
      else {
        info.textContent = `${fmtPx(size.w)} × ${fmtPx(size.h)} pixels`;
        if (size.reduced) info.textContent += ` · this board is very big, so it was made a little smaller to fit (${size.scale.toFixed(1)}×)`;
      }
      go.disabled = save.disabled = false;
      go.textContent = asImage ? (target ? verb + " PNG" : "Save PNG") : `Export ${FORMAT_INFO[opts.format].label}`;
    };

    const run = async (send: boolean) => {
      const r = region();
      if (!r || !r.items.length || go.disabled) return;
      if (asImage && (ed.items !== items || ed.selection !== selection)) {
        close();
        d.ui.toast("The selection changed. Preview it again before sharing.");
        return;
      }
      go.disabled = save.disabled = cancel.disabled = controls.inert = true;
      status.hidden = false;
      status.textContent = `Making your ${FORMAT_INFO[opts.format].label}…`;
      if (!asImage) d.remember({ ...opts });
      const makeBytes = async () => {
        // Let the status paint before the (possibly heavy) drawing starts.
        await new Promise(res => setTimeout(res, 30));
        if (!active()) throw Error("Preview closed.");
        const size = exportPixelSize(r.bbox, opts.scale, limits);
        const bytes = await exportBytes({
          renderer: d.renderer,
          assets: d.assets,
          fonts: d.fonts,
          androidShare: send && mobile,
          items: art(r.items),
          bbox: r.bbox,
          format: opts.format,
          w: size.w,
          h: size.h,
          background: opts.background,
          paper,
        });
        if (!active()) throw Error("Preview closed.");
        if (send && mobile) {
          status.textContent = "Opening Android’s share sheet…";
          await new Promise(resolve => setTimeout(resolve, 30));
          if (!active()) throw Error("Preview closed.");
        }
        return bytes;
      };
      try {
        if (send && target) {
          await target(makeBytes);
          if (active()) close();
          if (!mobile) d.ui.toast("Copied PNG to the clipboard.");
          return;
        }
        const bytes = await makeBytes();
        const name = await d.platform.saveExportFile(exportFileName(opts.format, opts.area), bytes, opts.format);
        if (!name) {
          status.hidden = true;
          return;
        }
        if (active()) close();
        d.ui.toast(`Exported ${name}`);
      } catch (err) {
        status.textContent = send
          ? `Could not ${verb.toLowerCase()} this image. Try a smaller size or choose Save PNG.`
          : `The export did not work. ${err instanceof Error ? err.message : String(err)}`;
      } finally {
        go.disabled = save.disabled = cancel.disabled = controls.inert = false;
      }
    };
    go.onclick = () => run(!!target);
    save.onclick = () => run(false);

    // Measure the actual font before sizing the preview or enabling export.
    const source = image?.items ?? items;
    if (image || source.some(it => ((it.type === "text" && (it.font || it.tex)) || handLabel(it)) && forOutput(it))) {
      go.disabled = save.disabled = true;
      go.textContent = asImage ? (target ? verb + " PNG" : "Save PNG") : "Export";
      previewBox.textContent = "Preparing preview…";
      void Promise.all([
        image && d.assets.whenLoaded(referencedAssets(image.items)),
        d.fonts?.whenReady(source),
      ]).then(() => { if (active()) render(); })
        .catch(() => { previewBox.textContent = "Could not prepare a preview. Try a smaller selection."; });
    } else render();
    if (!asImage && d.pages && items.some(i => isBoardFrame(i) && forOutput(i))) {
      const pages = document.createElement("button");
      pages.type = "button";
      pages.className = "secondary frame-pdf-link";
      pages.textContent = "Frames to PDF";
      pages.onclick = () => { if (!controls.inert) d.pages?.(); };
      root.append(pages);
    }
    root.append(previewBox, controls, info, status, actions);
  });
}
