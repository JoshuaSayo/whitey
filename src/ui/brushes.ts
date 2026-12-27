// The brush picker, opened from My pens: small tabs, a sample of each brush and a size
// slider. Her own brushes (added from files) have a tab of their own. Also the
// window that asks which brushes of a file to keep.

import { openBrushFiles, sameTip, saveBrushes, type ReadyBrush } from "../editor/brush-import";
import type { AssetStore } from "../editor/assets";
import type { Editor } from "../editor/editor";
import { roomFor } from "../model/brush-files";
import {
  BRUSH_GROUPS, BRUSH_SIZES, BRUSHES, brushKey, brushWidth, builtinBrush, cleanBrushName, MAX_BRUSHES, sameBrush,
  type BrushGroup, type MyBrush, type StrokeBrush,
} from "../model/brushes";
import type { StrokeItem } from "../model/types";
import { contrast } from "../model/color";
import { drawOn } from "../render/on-paper";
import { paintStroke } from "../render/renderer";
import { theme } from "./theme";
import type { WhiteyUI } from "./ui";
import "./brushes.css";

export type BrushTab = BrushGroup | "mine";

export function brushName(b: StrokeBrush | undefined, mine: readonly MyBrush[] = []): string {
  if (!b) return "Pen";
  return builtinBrush(b)?.name ?? mine.find((m) => sameBrush(m.brush, b))?.name ?? "My brush";
}

const menuPaper = () => (theme.dark ? "#26232d" : "#fffdf9");

/** Ink as light (or as dark) as the menu itself gets a tile of this color behind it, so it can be seen. */
export function tileBehind(color: string): string | null {
  if (contrast(color, menuPaper()) >= (theme.dark ? 2 : 1.17)) return null;
  return theme.dark ? "#cfc8bb" : "#6b6880";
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
  const back = tileBehind(color);
  if (back) {
    ctx.fillStyle = back;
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
  drawOn(back ?? menuPaper());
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
  const olds = await ownedAlready(m, brushes);
  if (!brushes.length) {
    m.ui.toast(problems[0] ?? "No brush tips in that file. Its brushes use shapes that live inside the other app, which can't be brought over.", 7000);
    return;
  }
  const standIns = brushes.filter((b) => b.standIn).length;
  const room = roomFor(m.editor.brushes.length);
  if (!room && !olds.some(Boolean)) {
    m.ui.toast(`Mine holds ${MAX_BRUSHES} brushes. Remove one to add another.`, 5000);
    return;
  }
  chooseBrushes(m, brushes, olds, room, [
    ...(skipped ? [`${skipped} ${skipped === 1 ? "brush was" : "brushes were"} left out: no tip picture inside.`] : []),
    ...(standIns ? [`${standIns === 1 ? "One brush uses a shape or texture" : `${standIns} brushes use shapes or textures`} that Procreate keeps to itself. Whitey uses its own instead, so it looks a little different.`] : []),
    ...problems,
  ]);
}

/** For each brush, the one she has with the same name and tip: importing it again updates that one. */
async function ownedAlready(m: BrushMenu, found: readonly ReadyBrush[]): Promise<(MyBrush | undefined)[]> {
  const mine = m.editor.brushes.filter((b) => found.some((f) => f.name === b.name));
  if (!mine.length) return found.map(() => undefined);
  await m.assets.whenLoaded(mine.map((b) => b.brush.tip)).catch(() => {});
  const taken = new Set<MyBrush>();
  return found.map((f) => {
    const old = mine.find((b) => {
      const tip = b.name === f.name && !taken.has(b) ? m.assets.bitmap(b.brush.tip) : null;
      return !!tip && f.tips().some((t) => sameTip(tip, t));
    });
    if (old) taken.add(old);
    return old;
  });
}

function chooseBrushes(m: BrushMenu, found: ReadyBrush[], olds: (MyBrush | undefined)[], room: number, notes: string[]): void {
  m.ui.openDialog((root, close) => {
    root.classList.add("brush-import-dialog");
    root.append(el("h2", "", found.length === 1 ? "Add this brush?" : "Which brushes do you want?"));
    root.append(el("p", "", "Only the ones you tick are added, so your list stays short. They paint in your pen's color."));
    const list = el("div", "brush-choices");
    // One brush is clearly wanted; a big set would fill the list.
    const boxes = found.map((b, i) => {
      const row = el("label", "brush-choice");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = found.length <= 6 && olds.filter((o) => !o).length <= room;
      const pic = el("span", "brush-choice-tip");
      pic.append(b.tip);
      const name = el("span", "brush-choice-name", b.name);
      if (olds[i]) name.append(el("small", "", "Updates yours"));
      row.append(box, pic, name);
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
      const more = boxes.filter((b, i) => b.checked && !olds[i]).length;
      add.textContent = !n ? "Add" : more ? `Add ${n}` : `Update ${n}`;
      add.disabled = !n || more > room;
      all.textContent = n === boxes.length ? "Untick all" : "Tick all";
      count.textContent = [more > room ? `There is room for ${room} more.` : "", ...notes].filter(Boolean).join(" ");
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
      for (const b of [all, ...boxes]) b.disabled = true;
      try {
        const picked = found.flatMap((b, i) => (boxes[i].checked ? [{ b, old: olds[i] }] : []));
        const saved = await saveBrushes(picked.map((p) => p.b), m.assets, (n) => {
          add.textContent = picked.length > 1 ? `Adding ${n + 1} of ${picked.length}…` : "Adding…";
          return root.isConnected && !!root.closest("dialog")?.open;
        });
        // She closed this while it was working.
        if (!saved) return;
        const ed = m.editor;
        // Lines already drawn carry their own brush, so they keep their look.
        const updated = saved.filter((b, i) => picked[i].old && !ed.brushes.some((o) => sameBrush(o.brush, b.brush)));
        ed.brushes = ed.brushes.map((o) => {
          const i = picked.findIndex((p) => p.old && sameBrush(p.old.brush, o.brush));
          return i >= 0 && updated.includes(saved[i]) ? saved[i] : o;
        });
        const fresh = saved.filter((b, i) => !ed.brushes.some((o) => sameBrush(o.brush, b.brush)) && saved.findIndex((o) => sameBrush(o.brush, b.brush)) === i);
        ed.brushes = [...ed.brushes, ...fresh].slice(0, MAX_BRUSHES);
        close();
        ed.setBrush(saved[0].brush);
        m.changed();
        m.ui.toast(!fresh.length && updated.length ? `Updated ${updated.length === 1 ? updated[0].name : `${updated.length} brushes`}` : fresh.length ? `Added ${fresh.length === 1 ? fresh[0].name : `${fresh.length} brushes`} to Mine` : "You already have these brushes");
        m.reopen("mine");
      } catch (err) {
        console.warn("brushes not saved", err);
        m.ui.toast("The brushes could not be saved.", 5000);
        for (const b of [all, ...boxes]) b.disabled = false;
        sync();
      }
    };
    if (found.length > 1) actions.append(all);
    actions.append(cancel, add);
    root.append(list, count, actions);
    sync();
  });
}
