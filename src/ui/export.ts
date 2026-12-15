import { frameMembers } from "../model/board-frames";
import { forOutput } from "../model/types";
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
import type { Platform } from "../platform/platform";
import { backgroundColor, exportBytes } from "../render/export";
import { paperColor, type Renderer } from "../render/renderer";
import { ICONS } from "./icons";
import { previewCanvas } from "./preview";
import type { WhiteyUI } from "./ui";

export interface ExportDeps {
  editor: Editor;
  renderer: Renderer;
  assets: AssetStore;
  /** Fonts the text uses (waited for, and put inside an SVG). */
  fonts?: FontStore;
  platform: Platform;
  ui: WhiteyUI;
  /** The choices she made last time. */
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

export function openExportDialog(d: ExportDeps): void {
  const ed = d.editor;
  const opts: ExportOptions = { ...defaultExportOptions(), ...d.saved };
  if (!(opts.format in FORMAT_INFO)) opts.format = "png";
  if (![1, 2, 3].includes(opts.scale)) opts.scale = 2;
  if (!["paper", "white", "transparent"].includes(opts.background)) opts.background = "white";
  // A selection usually means "export this part".
  opts.area = ed.items.some(i=>ed.selection.has(i.id)&&forOutput(i)) ? "selection" : "board";
  const limits = d.platform.mobile ? MOBILE_LIMITS : DESKTOP_LIMITS;
  const screen = visibleWorldRect(ed.view, ed.viewportW, ed.viewportH);

  d.ui.openDialog((root, close) => {
    root.classList.add("export-dlg");
    root.innerHTML = `<h2>${ICONS.exportImage} Export</h2>`;
    const previewBox = document.createElement("div");
    previewBox.className = "export-preview";
    const controls = document.createElement("div");
    controls.className = "export-controls";
    const info = document.createElement("p");
    info.className = "export-info";
    const status = document.createElement("p");
    status.className = "export-status";
    status.hidden = true;
    const actions = document.createElement("div");
    actions.className = "actions";
    const cancel = document.createElement("button");
    cancel.className = "secondary";
    cancel.textContent = "Cancel";
    cancel.onclick = close;
    const go = document.createElement("button");
    go.className = "primary";
    go.dataset.action = "export";
    actions.append(cancel, go);

    const region = () => exportRegion(ed.items, opts.area, ed.selection, screen);

    const render = () => {
      if (!supportsTransparency(opts.format) && opts.background === "transparent") opts.background = "white";
      const r = region();
      const selected = frameMembers(ed.items, ed.selection);
      const nSel = ed.items.filter(i => forOutput(i) && selected.has(i.id)).length;
      controls.replaceChildren(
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
            { value: "white", text: "White" },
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

      previewBox.replaceChildren();
      previewBox.classList.toggle("checker", backgroundColor(opts.background, opts.format, paperColor(ed.look)) === null);
      if (!r || r.items.length === 0) {
        const empty = document.createElement("p");
        empty.textContent = ed.items.some(i=>i.type==="pose"&&!i.pose.include)?"Guides stay out of exports. Add a drawing or turn on Include in exports under Draw with Whitey.":opts.area === "screen" ? "Nothing is on screen right now." : "There is nothing on the board to export yet.";
        previewBox.append(empty);
        info.textContent = "";
        go.disabled = true;
        go.textContent = "Export";
        return;
      }
      previewBox.append(previewCanvas(d.renderer, r.items, 440, 200, backgroundColor(opts.background, opts.format, paperColor(ed.look)), r.bbox));
      const size = exportPixelSize(r.bbox, opts.scale, limits);
      if (opts.format === "svg") info.textContent = r.items.some(i => i.type==="pose" || i.panelId || (i.type === "image" && i.crop))
        ? "References and masked artwork are embedded as rendered images." : "Vector file: stays sharp at any size.";
      else {
        info.textContent = `${fmtPx(size.w)} × ${fmtPx(size.h)} pixels`;
        if (size.reduced) info.textContent += ` · this board is very big, so it was made a little smaller to fit (${size.scale.toFixed(1)}×)`;
      }
      go.disabled = false;
      go.textContent = `Export ${FORMAT_INFO[opts.format].label}`;
    };

    go.onclick = async () => {
      const r = region();
      if (!r || r.items.length === 0) return;
      go.disabled = cancel.disabled = true;
      status.hidden = false;
      status.textContent = `Making your ${FORMAT_INFO[opts.format].label}…`;
      d.remember({ ...opts });
      try {
        // Let the status paint before the (possibly heavy) drawing starts.
        await new Promise((res) => setTimeout(res, 30));
        const size = exportPixelSize(r.bbox, opts.scale, limits);
        const bytes = await exportBytes({
          renderer: d.renderer,
          assets: d.assets,
          fonts: d.fonts,
          items: r.items,
          bbox: r.bbox,
          format: opts.format,
          w: size.w,
          h: size.h,
          background: opts.background,
          paper: paperColor(ed.look),
        });
        const name = await d.platform.saveExportFile(exportFileName(opts.format, opts.area), bytes, opts.format);
        if (!name) {
          status.hidden = true;
          go.disabled = cancel.disabled = false;
          return;
        }
        close();
        d.ui.toast(`Exported ${name}`);
      } catch (err) {
        status.textContent = `The export did not work: ${err instanceof Error ? err.message : String(err)}`;
        go.disabled = cancel.disabled = false;
      }
    };

    render();
    root.append(previewBox, controls, info, status, actions);
  });
}
