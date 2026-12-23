// The brush picker, opened from My pens: small tabs, a sample of each brush and a size
// slider. Her own brushes (added from files) have a tab of their own. Also the
// window that asks which brushes of a file to keep.

import { openBrushFiles, saveBrushes, type ReadyBrush } from "../editor/brush-import";
import type { AssetStore } from "../editor/assets";
import type { Editor } from "../editor/editor";
import { roomFor } from "../model/brush-files";
import {
  BRUSH_GROUPS, BRUSH_SIZES, BRUSHES, brushKey, brushWidth, builtinBrush, cleanBrushName, MAX_BRUSHES, sameBrush,
  type BrushGroup, type MyBrush, type StrokeBrush,
} from "../model/brushes";
import type { StrokeItem } from "../model/types";
import { paintStroke } from "../render/renderer";
import type { WhiteyUI } from "./ui";
import "./brushes.css";

export type BrushTab = BrushGroup | "mine";

export function brushName(b: StrokeBrush | undefined, mine: readonly MyBrush[] = []): string {
  if (!b) return "Pen";
  return builtinBrush(b)?.name ?? mine.find((m) => sameBrush(m.brush, b))?.name ?? "My brush";
}

/** White and near-white can't be seen on the menu. */
function paleInk(color: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.84;
}

/** Paint a short wavy line with a brush. Redraw it when its tip has loaded. */
export function paintSample(canvas: HTMLCanvasElement, brush: StrokeBrush | undefined, color: string, w: number, h: number): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (paleInk(color)) {
    ctx.fillStyle = "#6b6880";
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 8);
    ctx.fill();
  }
  // Big brushes shown at most half the tile high, small ones at their usual look.
  const width = Math.min(h * 0.48, 2.6 * Math.sqrt(brushWidth(brush)) * 1.35);
  const points: number[] = [];
  const edge = width / 2 + 5;
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    points.push(edge + (w - edge * 2) * t, h / 2 - Math.sin(t * Math.PI * 2) * (h / 2 - width / 2 - 3) * 0.7, 0.35 + 0.6 * Math.sin(t * Math.PI));
  }
  paintStroke(ctx, { id: "sample", type: "stroke", color, width, pressure: true, points, ...(brush ? { brush } : {}) } as StrokeItem);
}

export interface BrushMenu {
  ui: WhiteyUI;
  editor: Editor;
  assets: AssetStore;
  tab?: BrushTab;
  back(): void;
  close(): void;
  /** Open the picker again, on a tab. */
  reopen(tab: BrushTab): void;
  changed(): void;
  mobile: boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  if (tag === "button") (e as HTMLButtonElement).type = "button";
  return e;
}

export function buildBrushMenu(p: HTMLElement, m: BrushMenu): void {
  const ed = m.editor;
  p.classList.add("brush-menu");
  const head = el("div", "brush-head");
  const back = el("button", "btn brush-back", "‹ My pens");
  back.onclick = m.back;
  head.append(el("div", "menu-title", "Brush"), back);

  const tabs = el("div", "brush-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Kinds of brushes");
  const grid = el("div", "brush-grid");
  const foot = el("div", "brush-foot");
  const names: [BrushTab, string][] = [...BRUSH_GROUPS.map((g): [BrushTab, string] => [g.id, g.name]), ["mine", "Mine"]];
  let tab: BrushTab = m.tab ?? (typeof ed.brush === "object" ? "mine" : (builtinBrush(ed.brush)?.group ?? "sketch"));

  const size = el("label", "steady-row brush-size");
  const range = document.createElement("input");
  range.type = "range";
  range.min = String(BRUSH_SIZES.min);
  range.max = String(BRUSH_SIZES.max);
  range.step = String(BRUSH_SIZES.step);
  range.setAttribute("aria-label", "Brush size");
  const shown = el("output", "");
  size.append(el("span", "", "Size"), range, shown);
  const syncSize = () => {
    range.value = String(ed.brushSizes[brushKey(ed.brush)] ?? 1);
    shown.textContent = `${range.value}×`;
  };
  range.oninput = () => {
    ed.setBrushSize(Number(range.value));
    syncSize();
    m.changed();
  };

  const tile = (brush: StrokeBrush | undefined, name: string) => {
    const b = el("button", "brush-tile");
    b.dataset.brush = brushKey(brush);
    b.setAttribute("aria-pressed", String(sameBrush(brush, ed.brush)));
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    b.append(canvas, el("span", "", name));
    const paint = () => paintSample(canvas, brush, ed.color, 92, 40);
    paint();
    if (typeof brush === "object") void m.assets.whenLoaded([brush.tip, ...(brush.grain ? [brush.grain] : [])]).then(paint);
    b.onclick = () => {
      ed.setBrush(brush);
      m.changed();
      for (const t of grid.querySelectorAll<HTMLElement>(".brush-tile")) t.setAttribute("aria-pressed", String(t === b));
      syncSize();
      drawFoot();
    };
    return b;
  };

  const drawFoot = () => {
    foot.replaceChildren();
    if (tab !== "mine") return;
    const add = el("button", "btn brush-import", "Import brushes…");
    add.onclick = () => void importBrushes(m);
    foot.append(add);
    const held = ed.brush;
    const mine = typeof held === "object" ? ed.brushes.find((b) => sameBrush(b.brush, held)) : undefined;
    if (!mine) return;
    const rename = el("button", "btn", "Rename");
    rename.onclick = async () => {
      m.close();
      const name = cleanBrushName(await m.ui.askText("Rename brush", "Name", mine.name, "Rename", 40));
      if (name) {
        ed.brushes = ed.brushes.map((b) => (sameBrush(b.brush, mine.brush) ? { ...b, name } : b));
        m.changed();
      }
      m.reopen("mine");
    };
    const remove = el("button", "btn danger", "Remove");
    remove.onclick = () => {
      ed.brushes = ed.brushes.filter((b) => !sameBrush(b.brush, mine.brush));
      ed.setBrush(undefined);
      m.changed();
      m.ui.toast(`Removed ${mine.name}. Drawings made with it stay as they are.`);
      m.reopen("mine");
    };
    foot.append(rename, remove);
  };

  const show = () => {
    for (const t of tabs.children) {
      const on = (t as HTMLElement).dataset.tab === tab;
      t.setAttribute("aria-selected", String(on));
      (t as HTMLElement).tabIndex = on ? 0 : -1;
    }
    grid.replaceChildren(
      ...(tab === "mine"
        ? ed.brushes.map((b) => tile(b.brush, b.name))
        : [...(tab === "sketch" || tab === "ink" ? [tile(undefined, "Pen")] : []), ...BRUSHES.filter((b) => b.group === tab && !b.now).map((b) => tile(b.id, b.name))]),
    );
    if (tab === "mine" && !ed.brushes.length)
      grid.append(el("p", "menu-hint", "Bring brushes from Photoshop (.abr) or Procreate (.brush, .brushset), or use a picture as the tip."));
    drawFoot();
  };
  for (const [id, name] of names) {
    const t = el("button", "brush-tab", name);
    t.dataset.tab = id;
    t.setAttribute("role", "tab");
    t.onclick = () => {
      tab = id;
      show();
    };
    tabs.append(t);
  }
  tabs.onkeydown = (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    tab = names[(names.findIndex(([id]) => id === tab) + step + names.length) % names.length][0];
    show();
    tabs.querySelector<HTMLElement>('[aria-selected="true"]')!.focus();
  };
  syncSize();
  show();
  p.append(head, tabs, grid, size, foot);
}

/** Android's picker has no type for brush files, so it shows all files. */
const ACCEPT = ".abr,.brush,.brushset,.png,.jpg,.jpeg,.webp";

function pickFiles(mobile: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    if (!mobile) input.accept = ACCEPT;
    input.multiple = true;
    input.dataset.brushPicker = "true";
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
}

async function importBrushes(m: BrushMenu): Promise<void> {
  const files = await pickFiles(m.mobile);
  if (!files.length) return;
  m.close();
  // Big sets take a few seconds, so this stays until they are open.
  const opening = m.ui.toast("Opening brushes…", 120_000);
  const { brushes, skipped, problems } = await openBrushFiles(files).finally(() => opening.remove());
  if (!brushes.length) {
    m.ui.toast(problems[0] ?? "No brush tips in that file. Its brushes use shapes that live inside the other app, which can't be brought over.", 7000);
    return;
  }
  const standIns = brushes.filter((b) => b.standIn).length;
  const room = roomFor(m.editor.brushes.length);
  if (!room) {
    m.ui.toast(`Mine holds ${MAX_BRUSHES} brushes. Remove one to add another.`, 5000);
    return;
  }
  chooseBrushes(m, brushes, room, [
    ...(skipped ? [`${skipped} ${skipped === 1 ? "brush was" : "brushes were"} left out: no tip picture inside.`] : []),
    ...(standIns ? [`${standIns === 1 ? "One brush uses a shape or texture" : `${standIns} brushes use shapes or textures`} that Procreate keeps to itself. Whitey uses its own instead, so it looks a little different.`] : []),
    ...problems,
  ]);
}

function chooseBrushes(m: BrushMenu, found: ReadyBrush[], room: number, notes: string[]): void {
  m.ui.openDialog((root, close) => {
    root.classList.add("brush-import-dialog");
    root.append(el("h2", "", found.length === 1 ? "Add this brush?" : "Which brushes do you want?"));
    root.append(el("p", "", "Only the ones you tick are added, so your list stays short. They paint in your pen's color."));
    const list = el("div", "brush-choices");
    // One brush is clearly wanted; a big set would fill the list.
    const boxes = found.map((b) => {
      const row = el("label", "brush-choice");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = found.length <= 6 && found.length <= room;
      const pic = el("span", "brush-choice-tip");
      pic.append(b.tip);
      row.append(box, pic, el("span", "brush-choice-name", b.name));
      list.append(row);
      return box;
    });
    const count = el("p", "menu-hint");
    count.setAttribute("role", "status");
    const actions = el("div", "actions");
    const all = el("button", "secondary", "Tick all");
    const cancel = el("button", "secondary", "Cancel");
    const add = el("button", "primary");
    const sync = () => {
      const n = boxes.filter((b) => b.checked).length;
      add.textContent = n ? `Add ${n}` : "Add";
      add.disabled = !n || n > room;
      all.textContent = n === boxes.length ? "Untick all" : "Tick all";
      count.textContent = [n > room ? `There is room for ${room} more.` : "", ...notes].filter(Boolean).join(" ");
    };
    list.onchange = sync;
    all.onclick = () => {
      const on = boxes.some((b) => !b.checked);
      boxes.forEach((b) => (b.checked = on));
      sync();
    };
    cancel.onclick = close;
    add.onclick = async () => {
      add.disabled = true;
      add.textContent = "Adding…";
      try {
        const saved = await saveBrushes(found.filter((_, i) => boxes[i].checked), m.assets);
        const ed = m.editor;
        const fresh = saved.filter((b, i) => !ed.brushes.some((o) => sameBrush(o.brush, b.brush)) && saved.findIndex((o) => sameBrush(o.brush, b.brush)) === i);
        ed.brushes = [...ed.brushes, ...fresh].slice(0, MAX_BRUSHES);
        close();
        ed.setBrush(saved[0].brush);
        m.changed();
        m.ui.toast(fresh.length ? `Added ${fresh.length === 1 ? fresh[0].name : `${fresh.length} brushes`} to Mine` : "You already have these brushes");
        m.reopen("mine");
      } catch (err) {
        console.warn("brushes not saved", err);
        m.ui.toast("The brushes could not be saved.", 5000);
        sync();
      }
    };
    if (found.length > 1) actions.append(all);
    actions.append(cancel, add);
    root.append(list, count, actions);
    sync();
  });
}
