import type { Editor } from "../editor/editor";
import { worldToScreen } from "../editor/camera";
import { shownCells, startsFormula, type ShownCell } from "../model/formula";
import { itemBBox, rotatePoint } from "../model/geometry";
import { newId } from "../model/ids";
import { newSketch } from "../model/sketch";
import { NOTE_PAPERS, describeColor, noteTint } from "../model/palettes";
import {
  addColumn, addRow, blankCells, canGrow, cellAt, cellBox, cellPad, fillCells, isBold, makeTable, moveLine, parseTable,
  removeColumn, removeRow, setCellText, styleCells, TABLE_INK, TABLE_LINE, TABLE_WIDTHS,
  type CellAt, type CellScope, type CellStyle, type PastedTable,
} from "../model/table";
import { followCells, lineMove, penCells, type CellMove } from "../model/pen-cells";
import { QUICK_MATH, quickMath, type QuickMath } from "../model/quick-math";
import type { TableItem, Vec, View } from "../model/types";
import type { Renderer } from "../render/renderer";
import { cellText } from "../render/table";
import { colors } from "./colors";
import { ICONS, type IconName } from "./icons";
import { forgetUndo } from "./text-editor";
import type { WhiteyUI } from "./ui";

/** Letter size of a new table on screen. */
const TEXT_PX = 16;
const FULL = "This table is as big as it can get";
const CUT = "Some rows or columns didn't fit in the table";
const scopes: readonly (readonly [CellScope, string])[] = [["cell", "This cell"], ["row", "Row"], ["col", "Column"], ["table", "Whole table"]];
const aligns = [["left", "Left"], ["center", "Center"], ["right", "Right"]] as const;
const thickness = ["Thin", "Medium", "Thick"];

/** Adding, typing in and changing tables. `ui` owns the text box (`ta`) and the selection bar. */
export class TableTools {
  private readonly measure = document.createElement("canvas").getContext("2d")!;
  private scope: CellScope = "cell";

  constructor(private readonly ed: Editor, private readonly ui: WhiteyUI, private readonly renderer: Renderer, private readonly ta: HTMLTextAreaElement) {}

  // ----- adding -----------------------------------------------------------------

  /** A new 3 × 3 table, ready to type in its first cell. */
  add(at: Vec): void {
    const ed = this.ed;
    if (ed.readOnly) return;
    const col = Math.min(140, (ed.viewportW * 0.8) / 3) / ed.view.zoom;
    const table = this.make({ cells: blankCells(3, 3), header: true, cut: false }, [col, col, col], at);
    this.place(table, "Add table");
    this.ui.editNote(table.id);
  }

  /** A table copied from a spreadsheet or Markdown. False for any other text. */
  paste(text: string, at: Vec): boolean {
    if (this.ed.readOnly) return false;
    const found = parseTable(text);
    if (!found) return false;
    const fontSize = TEXT_PX / this.ed.view.zoom;
    const probe = this.make(found, found.cells[0].map(() => 1), at);
    // Each column as wide as its longest line, within reason.
    const cols = probe.cols.map((_, col) => {
      let widest = 0;
      shownCells(probe.cells).forEach((row, r) => {
        this.measure.font = cellText(this.measure, { ...probe, cells: [row], rows: [1], header: isBold(probe, r, col) || undefined }, { row: 0, col }).font;
        for (const line of row[col].text.split("\n")) widest = Math.max(widest, this.measure.measureText(line).width);
      });
      return Math.min(fontSize * 17, Math.max(fontSize * 5, widest + 2 * cellPad(probe).x + fontSize * 0.3));
    });
    const table = this.renderer.measuredTable(this.make(found, cols, at));
    this.place({ ...table, x: at.x - table.w / 2, y: at.y - table.h / 2 }, "Paste table");
    this.ed.revealItems([table.id]);
    if (found.cut) this.ui.toast(CUT, 3500);
    return true;
  }

  private make({ cells, header }: PastedTable, cols: number[], at: Vec): TableItem {
    const ed = this.ed;
    return makeTable({ id: newId("tb"), cells, cols, header, fontSize: TEXT_PX / ed.view.zoom, color: ed.picked, ...(ed.sketchy ? { sketch: newSketch() } : {}) }, at);
  }

  private place(table: TableItem, label: string): void {
    this.ui.pickSelect(this.ed.lassoRect);
    this.ed.commit([...this.ed.items, table], label, [table.id]);
  }

  // ----- typing -----------------------------------------------------------------

  /** Get the text box ready for a cell: the one at `p`, else the one in hand, else the first. */
  begin(t: TableItem, p?: Vec): void {
    const hit = p && cellAt(this.renderer.measuredTable(t), p);
    this.fill(t, hit || this.ed.activeCell() || { row: 0, col: 0 });
  }

  private fill(t: TableItem, { row, col }: CellAt): void {
    this.ed.setTableCell({ id: t.id, row, col });
    forgetUndo(this.ta);
    this.ta.value = t.cells[row][col].text;
    this.ta.placeholder = "";
    this.ta.setAttribute("aria-label", `Row ${row + 1}, column ${col + 1}`);
  }

  /** The table with the words typed so far, rows as tall as they need. */
  private typed(t: TableItem, at: CellAt): TableItem {
    const next = setCellText(t, at, this.ta.value);
    return next === t ? this.renderer.measuredTable(t) : this.ed.refitTable(next, t);
  }

  /** The same for the board under the text box: a cell with a formula has room for the formula, not its result. */
  private drafted(t: TableItem, at: CellAt): TableItem {
    if (!startsFormula(this.ta.value)) return this.typed(t, at);
    const typed: ShownCell = { ...t.cells[at.row][at.col], text: this.ta.value, typed: true };
    return this.ed.refitTable({ ...t, cells: t.cells.map((r, row) => (row === at.row ? r.map((c, col) => (col === at.col ? typed : c)) : r)) }, t);
  }

  /** Put the text box over its cell. False when the cell is gone, after an undo for example. */
  position(t: TableItem): boolean {
    const at = this.ed.activeCell();
    if (!at) return false;
    const shown = this.drafted(t, at);
    this.renderer.setDraft(shown);
    const { zoom } = this.ed.view;
    const box = cellBox(shown, at), pad = cellPad(shown).x, words = cellText(this.measure, shown, at);
    const tl = worldToScreen(this.ed.view, box.x, box.y);
    const s = this.ta.style;
    s.font = words.font;
    // Without a unit: Android's font size setting would make a height in pixels bigger.
    s.lineHeight = String((shown.fontSize * TABLE_LINE) / parseFloat(s.fontSize));
    s.fontSize = `${parseFloat(s.fontSize) * zoom}px`;
    s.left = `${tl.x}px`;
    s.top = `${tl.y}px`;
    s.width = `${box.w * zoom}px`;
    s.height = `${box.h * zoom}px`;
    s.padding = `0 ${pad * zoom}px`;
    s.paddingTop = `${(words.y - box.y - (shown.fontSize * TABLE_LINE) / 2) * zoom + this.lift(s.font, shown.fontSize * TABLE_LINE * zoom)}px`;
    s.color = TABLE_INK;
    s.textAlign = words.align;
    // Turned around the middle of the table, like the table itself.
    s.transformOrigin = `${(shown.x + shown.w / 2 - box.x) * zoom}px ${(shown.y + shown.h / 2 - box.y) * zoom}px`;
    s.transform = shown.rot ? `rotate(${shown.rot}rad)` : "";
    this.ta.scrollTop = 0;
    return true;
  }

  /**
   * The view that shows the cell and as much of its table as fits between `top` and `bottom` on a phone, for typing
   * a formula. The same view when nothing has to move or the cell doesn't fit.
   */
  formulaView(view: View, room: { top: number; bottom: number; left: number; right: number }): View {
    const now = this.typing();
    if (!now || !startsFormula(this.ta.value)) return view;
    const t = this.drafted(now.t, now.at);
    const c = cellBox(t, now.at), turn = t.rot ?? 0;
    const mid = rotatePoint(c.x + c.w / 2, c.y + c.h / 2, t.x + t.w / 2, t.y + t.h / 2, turn);
    const cos = Math.abs(Math.cos(turn)), sin = Math.abs(Math.sin(turn));
    const dx = (c.w * cos + c.h * sin) / 2, dy = (c.w * sin + c.h * cos) / 2;
    const table = itemBBox(t);
    // The least movement that brings something between two edges. What is too big fills the room between them.
    const shift = (from: number, to: number, min: number, max: number, start = 0) => {
      const ends = [max - to, min - from].sort((a, b) => a - b);
      return Math.min(Math.max(start, ends[0]), ends[1]);
    };
    const a = worldToScreen(view, mid.x - dx, mid.y - dy), b = worldToScreen(view, mid.x + dx, mid.y + dy);
    if (b.y - a.y > room.bottom - room.top || b.x - a.x > room.right - room.left) return view;
    const top = worldToScreen(view, 0, table.minY).y, bottom = worldToScreen(view, 0, table.maxY).y;
    const x = shift(a.x, b.x, room.left, room.right);
    const y = shift(a.y, b.y, room.top, room.bottom, shift(top, bottom, room.top, room.bottom));
    return x || y ? { ...view, x: view.x - x / view.zoom, y: view.y - y / view.zoom } : view;
  }

  /** Column letters and row numbers while a formula is typed, clear of the bars and of a text box lifted above the keyboard. */
  showNames(bar: HTMLElement, free: { top: number; left: number }): void {
    if (!startsFormula(this.ta.value)) return this.renderer.setCellNames(null);
    let top = free.top;
    if (this.ta.dataset.lifted !== undefined) top = this.ta.getBoundingClientRect().bottom + 4;
    else if (!bar.hidden && !bar.classList.contains("as-dock")) {
      const box = bar.getBoundingClientRect();
      if (box.top <= top + 1) top = Math.max(top, box.bottom + 1);
    }
    // Without the margin of 8, the row numbers cover less of the first column on a phone.
    this.renderer.setCellNames({ top, left: free.left - 8 });
  }

  /**
   * A text box centers a font's whole height on its line, in whole pixels. The board centers the letters
   * in a table, and puts their top at the start of the line in a note.
   * This is how much lower the text box has to sit, so the words don't jump.
   */
  lift(font: string, line: number, baseline: "middle" | "top" = "middle"): number {
    this.measure.font = font;
    this.measure.textBaseline = baseline;
    const drawn = this.measure.measureText("x").fontBoundingBoxAscent;
    this.measure.textBaseline = "alphabetic";
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = this.measure.measureText("x");
    return (baseline === "middle" ? line / 2 : 0) + up - drawn - (Math.floor((line - up - down) / 2) + up) || 0;
  }

  /** Save the typed words as one undo step. */
  save(t: TableItem): void {
    const at = this.ed.activeCell();
    const next = at && setCellText(t, at, this.ta.value);
    this.renderer.setDraft(null);
    if (at && next && next !== t) this.put(t, this.typed(t, at), "Edit table");
  }

  /** Save a changed table. Numbers written on its cells with the pen go along with them. */
  private put(t: TableItem, next: TableItem, label: string, move?: CellMove): void {
    const ink = penCells(this.ed.interactionItems, t);
    if (!ink.length) this.ed.patchItem(t.id, () => next, label);
    else if (!this.ed.inTransient) this.ed.commit(followCells(this.ed.items, ink, t, next, move), label);
  }

  private typing(): { t: TableItem; at: CellAt } | null {
    const t = this.ed.selectedTable(), at = this.ed.activeCell();
    return t && at && this.ed.editingNoteId === t.id ? { t, at } : null;
  }

  /** Save this cell and go on typing in another, keeping the keyboard open. */
  private go(to: CellAt): void {
    const now = this.typing();
    if (!now) return;
    this.save(now.t);
    this.fill(this.ed.selectedTable()!, to);
    this.ui.positionNoteEditor();
    this.ui.showFormulaTable();
    this.ta.select();
  }

  /** A tap on the board while typing. True when it was on a cell of the same table. */
  tap(p: Vec): boolean {
    const now = this.typing();
    const to = now && cellAt(this.drafted(now.t, now.at), p);
    if (!to) return false;
    this.go(to);
    this.ta.setSelectionRange(this.ta.value.length, this.ta.value.length);
    return true;
  }

  /** Tab goes to the next cell, and adds a row after the last one. Enter starts typing in a selected table. */
  key(e: KeyboardEvent, editing?: string | null): boolean {
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return false;
    if (!editing) {
      const t = this.ed.tool === "lasso" && !this.ed.readOnly && !this.ed.presenting ? this.ed.selectedTable() : undefined;
      if (!t || t.locked || e.shiftKey || (e.key !== "Enter" && e.key !== "F2")) return false;
      e.preventDefault();
      this.ui.editNote(t.id);
      return true;
    }
    const now = this.typing();
    if (!now || e.key !== "Tab") return false;
    e.preventDefault();
    const { t, at } = now;
    const cols = t.cols.length;
    const to = at.row * cols + at.col + (e.shiftKey ? -1 : 1);
    if (to < 0) return true;
    if (to < cols * t.rows.length) this.go({ row: Math.floor(to / cols), col: to % cols });
    else if (canGrow(t, "row")) this.change("Add row", (x) => addRow(x, x.rows.length), { row: t.rows.length, col: 0 });
    else this.ui.toast(FULL);
    return true;
  }

  /** Cells copied from a spreadsheet go in from the cell being typed in. */
  pasteCells(text: string): boolean {
    const now = this.typing();
    const block = now && parseTable(text);
    if (!block) return false;
    let cut = false;
    this.change("Paste cells", (t) => {
      const res = fillCells(t, now.at, block.cells);
      cut = res.cut;
      return res.table;
    });
    if (cut || block.cut) this.ui.toast(CUT, 3500);
    return true;
  }

  // ----- the selection bar --------------------------------------------------------

  /** Change the selected table in one undo step. Typing goes on, in cell `to` when given. */
  private change(label: string, edit: (t: TableItem) => TableItem, to?: CellAt, move?: CellMove): void {
    const now = this.typing();
    if (now) this.save(now.t);
    const t = this.ed.selectedTable();
    if (!t) return;
    const next = this.ed.refitTable(edit(t), t);
    if (next !== t) this.put(t, next, label, move);
    const at = to ?? this.ed.activeCell();
    if (now && at) {
      this.fill(next, at);
      this.ui.positionNoteEditor();
    } else if (to) this.ed.setTableCell({ id: t.id, ...to });
  }

  /** The cell the buttons act on. With none picked, that is the last one, and it gets the frame. */
  private cell(t: TableItem): CellAt {
    let at = this.ed.activeCell();
    if (!at) this.ed.setTableCell({ id: t.id, ...(at = { row: t.rows.length - 1, col: t.cols.length - 1 }) });
    return at;
  }

  private insert(axis: "row" | "col", after: boolean): void {
    const t = this.ed.selectedTable();
    if (!t) return;
    if (!canGrow(t, axis)) return void this.ui.toast(FULL);
    const at = this.cell(t);
    const index = at[axis] + (after ? 1 : 0);
    this.change(axis === "row" ? "Add row" : "Add column", (x) => (axis === "row" ? addRow : addColumn)(x, index), { ...at, [axis]: index }, lineMove(axis, "add", index));
  }

  private remove(axis: "row" | "col"): void {
    const t = this.ed.selectedTable();
    if (!t) return;
    const at = this.cell(t);
    const left = (axis === "row" ? t.rows : t.cols).length - 2;
    this.change(axis === "row" ? "Delete row" : "Delete column", (x) => (axis === "row" ? removeRow : removeColumn)(x, at[axis]),
      { ...at, [axis]: Math.min(at[axis], left) }, lineMove(axis, "remove", at[axis]));
  }

  private move(axis: "row" | "col", by: 1 | -1): void {
    const t = this.ed.selectedTable();
    if (!t) return;
    const at = this.cell(t);
    this.change(axis === "row" ? "Move row" : "Move column", (x) => moveLine(x, axis, at[axis], by), { ...at, [axis]: at[axis] + by },
      lineMove(axis, "swap", at[axis], by));
  }

  /** Put a total, average or count at the end of the row or column in hand. */
  private math(axis: "row" | "col", kind: QuickMath): void {
    // Typing ends, so that the cell shows the result instead of the formula.
    this.ui.commitNoteEdit();
    const t = this.ed.selectedTable();
    if (!t) return;
    const word = axis === "row" ? "row" : "column";
    const made = quickMath(t, axis, this.cell(t)[axis], kind);
    if (made === "full") return void this.ui.toast(FULL);
    if (made === "empty") return void this.ui.toast(kind === "COUNT" ? `This ${word} is empty` : `This ${word} has no numbers yet`);
    this.change(QUICK_MATH.find(([k]) => k === kind)![1], () => made.table, made.at);
  }

  /** The buttons for one selected table. */
  controls(bar: HTMLElement): void {
    const make = (icon: IconName, label: string, tip: string, owner: string | null, run: (b: HTMLElement) => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn wide labeled";
      b.innerHTML = `${ICONS[icon]}<span>${label}</span>`;
      b.setAttribute("aria-label", label);
      b.dataset.tip = tip;
      if (owner) b.dataset.popoverOwner = owner;
      b.addEventListener("click", () => run(b));
      bar.append(b);
    };
    make("addRow", "Add row", "Add a row under the cell in hand", null, () => this.insert("row", true));
    make("addColumn", "Add column", "Add a column to the right of the cell in hand", null, () => this.insert("col", true));
    make("cellStyle", "Cell style", "Color, alignment and bold for a cell, a row, a column or the whole table", "cell-style", (b) => this.styleMenu(b));
    make("table", "Table", "Totals, header row, line thickness, and moving or deleting rows and columns", "table", (b) => this.tableMenu(b));
  }

  private styleMenu(anchor: HTMLElement): void {
    this.ui.popover(anchor, (p) => {
      p.classList.add("table-menu");
      const draw = () => {
        const t = this.ed.selectedTable();
        if (!t) return p.replaceChildren();
        const at = this.cell(t), cell = t.cells[at.row][at.col];
        const apply = (style: CellStyle) => {
          this.change("Cell style", (x) => styleCells(x, this.scope, at, style));
          draw();
        };
        const fills = [...new Set([...NOTE_PAPERS.map((c) => c.value), ...colors.active.colors.map(noteTint)])];
        const none = swatch(null, "No color", !cell.fill, () => apply({ fill: null }));
        const row = div("row swatches");
        row.append(none, ...fills.map((c) => swatch(c, describeColor(c), cell.fill === c, () => apply({ fill: c }))));
        const bold = segments("Letters", [["on", "Bold"], ["off", "Regular"]], cell.bold ? "on" : "off", (v) => apply({ bold: v === "on" }));
        p.replaceChildren(
          segments("Change", scopes, this.scope, (s) => { this.scope = s; draw(); }),
          title("Cell color"), row,
          title("Words"), segments("Alignment", aligns, cell.align ?? "left", (align) => apply({ align })), bold,
        );
      };
      draw();
    });
  }

  private tableMenu(anchor: HTMLElement): void {
    this.ui.popover(anchor, (p) => {
      p.classList.add("table-menu");
      const t = this.ed.selectedTable();
      if (!t) return;
      const at = this.cell(t);
      const level = TABLE_WIDTHS.reduce((best, w, i) => (Math.abs(w * t.fontSize - t.width) < Math.abs(TABLE_WIDTHS[best] * t.fontSize - t.width) ? i : best), 0);
      const lines = segments("Line thickness", thickness.map((l, i) => [String(i), l] as const), String(level), (v) => {
        this.change("Table lines", (x) => (Number(v) === level ? x : { ...x, width: x.fontSize * TABLE_WIDTHS[Number(v)] }));
        this.ui.closePopover();
      });
      const header = this.ui.menuItem(t.header ? "check" : null, "Header row", null, () =>
        this.change("Header row", ({ header: on, ...x }) => (on ? x : { ...x, header: true })));
      header.setAttribute("role", "menuitemcheckbox");
      header.setAttribute("aria-checked", String(!!t.header));
      const item = (icon: IconName, label: string, off: boolean, run: () => void) => {
        const b = this.ui.menuItem(icon, label, null, run);
        b.disabled = off;
        return b;
      };
      const math = (axis: "row" | "col") => {
        const row = div("seg");
        row.setAttribute("role", "group");
        row.setAttribute("aria-label", axis === "row" ? "Math for this row" : "Math for this column");
        for (const [kind, label] of QUICK_MATH) {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = label;
          b.addEventListener("click", () => {
            this.ui.closePopover();
            this.math(axis, kind);
          });
          row.append(b);
        }
        return row;
      };
      const group = (axis: "row" | "col") => {
        const row = axis === "row", last = (row ? t.rows : t.cols).length - 1, word = row ? "row" : "column";
        return [
          title(row ? `Row ${at.row + 1}` : `Column ${at.col + 1}`), math(axis),
          item(row ? "addRow" : "addColumn", row ? "Add a row above" : "Add a column to the left", !canGrow(t, axis), () => this.insert(axis, false)),
          item(row ? "up" : "left", row ? "Move row up" : "Move column left", at[axis] === 0, () => this.move(axis, -1)),
          item(row ? "down" : "right", row ? "Move row down" : "Move column right", at[axis] === last, () => this.move(axis, 1)),
          item("trash", `Delete ${word}`, last === 0, () => this.remove(axis)),
        ];
      };
      p.append(...group("col"), ...group("row"), title("Lines"), lines, header);
    });
  }
}

function div(className: string, text = ""): HTMLElement {
  const el = document.createElement("div");
  el.className = className;
  el.textContent = text;
  return el;
}
const title = (text: string) => div("menu-title", text);

function swatch(color: string | null, name: string, on: boolean, run: () => void): HTMLElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = color ? "swatch" : "swatch no-fill";
  b.dataset.tip = name;
  b.setAttribute("aria-label", color ? `${name} cell` : name);
  b.setAttribute("aria-pressed", String(on));
  b.style.setProperty("--c", color ?? "#fff");
  b.innerHTML = "<span></span>";
  b.addEventListener("click", run);
  return b;
}

function segments<T extends string>(label: string, options: readonly (readonly [T, string])[], current: T, pick: (value: T) => void): HTMLElement {
  const row = div("seg");
  row.setAttribute("role", "radiogroup");
  row.setAttribute("aria-label", label);
  for (const [value, text] of options) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(value === current));
    b.addEventListener("click", () => pick(value));
    row.append(b);
  }
  return row;
}
