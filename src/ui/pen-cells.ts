import type { Editor } from "../editor/editor";
import type { InkIndex } from "../editor/ink-index";
import { worldToScreen } from "../editor/camera";
import { bboxIntersects, itemBBox, itemsBBox } from "../model/geometry";
import { cellName } from "../model/formula";
import { fillFromPen, numberSigns, penCells, penNumbers, readsAsNumber, type PenAnswer, type PenCell } from "../model/pen-cells";
import { pathOf } from "../model/pen-sums";
import { readNumber, type ReadSign } from "../model/sum-match";
import type { BBox, TableItem, View } from "../model/types";
import type { Renderer } from "../render/renderer";
import type { HandSigns } from "./hand-signs";
import { ICONS } from "./icons";
import { addInkChoices, previewInk, readWriting } from "./ink-text";
import type { WhiteyUI } from "./ui";

/** Read this long after the last pen stroke, so a number is finished. */
const PAUSE_MS = 1200;
/** More numbers than this are checked in the list, where each one is beside its ink. */
const MAX_ON_CARD = 3;
/** Cells in the list at once. */
const MAX_IN_LIST = 50;

/** Put a card under `box`, or over it, or else under the ink in it. */
export function placeCard(card: HTMLElement, ui: WhiteyUI, view: View, ink: BBox, box: BBox): void {
  const { top, left, right, bottom } = ui.chromeInsets();
  const a = worldToScreen(view, ink.minX, box.minY), b = worldToScreen(view, ink.maxX, box.maxY);
  const inkBottom = worldToScreen(view, 0, ink.maxY).y;
  const h = card.offsetHeight, w = card.offsetWidth, last = window.innerHeight - bottom - h;
  const y = b.y + 12 <= last ? b.y + 12 : a.y - h - 12 >= top ? a.y - h - 12 : inkBottom + 12 <= last ? inkBottom + 12 : top;
  card.style.top = `${Math.max(top, y)}px`;
  card.style.left = `${Math.max(left, Math.min(window.innerWidth - right - w, (a.x + b.x) / 2 - w / 2))}px`;
}

/** Numbers written with the pen on a table: an offer to fill them in, and the list to check them. */
export class PenCells {
  /** Strokes drawn since the last answer. Older ink is only read when she asks. */
  private fresh = new Set<string>();
  /** Tables where she kept the ink. Not asked again until she fills some in, or Whitey restarts. */
  private kept = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private card: HTMLElement | null = null;
  /** What was read, by the strokes it is for. */
  private readings = new Map<string, { guesses: string[]; signs: ReadSign[] | null }>();

  constructor(private readonly ui: WhiteyUI, private readonly ed: Editor, private readonly reader: () => InkIndex, private readonly hand: HandSigns, private readonly renderer: Renderer) {
    ed.onChange((kinds) => {
      if (kinds.has("load")) this.stop();
      else if (["items", "view", "tool", "selection", "access", "editing"].some((k) => kinds.has(k as never))) this.later();
    });
    // The card steps aside for the next number and comes back with both.
    window.addEventListener("pointerdown", (e) => {
      if (this.fresh.size && !this.card?.contains(e.target as Node)) this.later();
    }, { capture: true });
    window.addEventListener("resize", () => this.later());
  }

  /** A pen stroke was finished. */
  drew(id: string): void {
    const at = this.ed.items.findIndex((i) => i.id === id);
    if (at < 0) return;
    const box = itemBBox(this.ed.items[at]);
    if (!this.ed.items.slice(0, at).some((t) => t.type === "table" && !this.kept.has(t.id) && bboxIntersects(itemBBox(t), box))) return;
    this.fresh.add(id);
    this.later();
  }

  /** The number on each cell by comparing shapes. Without samples the device's reader still works. */
  private async signs(cells: readonly PenCell[]): Promise<(ReadSign[] | null)[]> {
    const samples = await this.hand.all().catch((err) => {
      console.warn("numbers can't be compared", err);
      return [];
    });
    const out: (ReadSign[] | null)[] = [];
    for (const c of cells) {
      out.push(readNumber(c.strokes.map(pathOf), samples));
      await new Promise((next) => setTimeout(next)); // A long list would hold up a phone.
    }
    return out;
  }

  private stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.fresh.clear();
    this.readings.clear();
    this.close();
  }

  private close(): void {
    this.card?.remove();
    this.card = null;
  }

  private later(): void {
    this.close();
    if (this.timer) clearTimeout(this.timer);
    this.timer = this.fresh.size ? setTimeout(() => void this.look(), PAUSE_MS) : null;
  }

  private open(t: TableItem): boolean {
    const ed = this.ed;
    return !t.locked && !t.hidden && !ed.readOnly && ed.interactionItems.includes(t);
  }

  /** Read the new numbers and offer them. */
  private async look(): Promise<void> {
    this.timer = null;
    const ed = this.ed, items = ed.items;
    if (ed.tool !== "pen") return; // later() runs again when the tool changes
    if (ed.live.stroke || ed.inTransient || this.ui.dialog.open || document.querySelector(".ink-suggestion")) return this.later();
    if (ed.readOnly || ed.presenting) return;
    await this.reader().start();
    if (!this.reader().status?.available) return;
    // The table she wrote on last.
    for (const table of ed.interactionItems.filter((i): i is TableItem => i.type === "table").reverse()) {
      if (this.kept.has(table.id) || !this.open(table)) continue;
      const cells = penCells(ed.interactionItems, table).filter((c) =>
        !table.cells[c.at.row][c.at.col].text.trim() && c.ink.some((s) => this.fresh.has(s.id)));
      if (!cells.length) continue;
      const key = (c: PenCell) => c.ink.map((s) => s.id).join("|");
      const unread = cells.filter((c) => !this.readings.has(key(c)));
      try {
        const guesses = await this.reader().readSelection(unread.map((c) => ({ ids: c.ink.map((s) => s.id), strokes: c.strokes })), () => ed.items === items);
        const signs = await this.signs(unread);
        unread.forEach((c, i) => guesses[i] && this.readings.set(key(c), { guesses: guesses[i], signs: signs[i] }));
      } catch (err) {
        console.warn("pen numbers could not be read", err);
        return;
      }
      // Something happened meanwhile: later() has been called, or a stroke is being drawn.
      if (this.timer || ed.items !== items || ed.tool !== "pen") return;
      if (ed.live.stroke || ed.inTransient || this.ui.dialog.open) return this.later();
      const answers = cells.flatMap((c) => {
        const read = this.readings.get(key(c));
        return read && readsAsNumber(read.guesses) ? [{ ...c, signs: read.signs, text: penNumbers(read.guesses, read.signs)[0] }] : [];
      });
      if (answers.length) return this.offer(table, answers);
    }
  }

  private offer(table: TableItem, answers: PenAnswer[]): void {
    this.close();
    const card = document.createElement("div");
    card.className = "ink-suggestion pen-numbers";
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", "Pen numbers");
    const button = (label: string, run: () => void, icon = "") => {
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = icon;
      b.append(label);
      b.onclick = run;
      card.append(b);
    };
    const few = answers.length <= MAX_ON_CARD;
    if (few) button(`Put ${answers.map((a) => a.text).join(" · ")} in table`, () => this.fill(table, answers), ICONS.check);
    button(few ? "Change" : `Check ${answers.length} numbers`, () => {
      this.close();
      this.review(table, answers);
    });
    button("Keep ink", () => {
      this.kept.add(table.id);
      this.fresh.clear();
      this.later();
      this.ui.toast("Kept as ink. Whitey stops asking for this table. To use its numbers later, select it and tap Read numbers.", 6000);
    });
    document.getElementById("app")!.append(card);
    this.card = card;
    // Beside the whole table when there is room, so the next cell stays free.
    placeCard(card, this.ui, this.ed.view, itemsBBox(answers.flatMap((a) => a.ink)), itemBBox(table));
  }

  /** Whether the selected table has ink on its cells to read. */
  has(table: TableItem): boolean {
    return this.open(table) && penCells(this.ed.interactionItems, table).length > 0;
  }

  private fill(table: TableItem, answers: PenAnswer[]): boolean {
    const ed = this.ed;
    this.close();
    if (ed.readOnly || ed.presenting || ed.inTransient) return false;
    const next = fillFromPen(ed.items, table, answers, ed.refitTable);
    if (!next) {
      this.ui.toast("Your board changed. Try again.", 3000);
      return false;
    }
    for (const a of answers) {
      for (const s of a.ink) this.fresh.delete(s.id);
      this.hand.learn(a.strokes.map(pathOf), numberSigns(a.signs, a.text, a.strokes.length));
    }
    this.readings.clear(); // The next ones are read with what was just learned.
    // She wants numbers on this table after all.
    this.kept.delete(table.id);
    ed.commit(next, "Pen numbers", ed.selection.has(table.id) ? [table.id] : []);
    return true;
  }

  /** Every written cell beside its ink, to check or type. `first` are the ones from the card, else all of them. */
  review(table: TableItem, first?: PenAnswer[]): void {
    const ed = this.ed;
    if (ed.inTransient || ed.presenting || !this.open(table)) return;
    const all = first ?? penCells(ed.interactionItems, table);
    const rows = all.slice(0, MAX_IN_LIST).map((c) => ({ ...c, text: "", signs: null as ReadSign[] | null, key: "", ids: c.ink.map((s) => s.id) }));
    if (!rows.length) return;
    this.ui.openDialog((root, close) => {
      root.classList.add("writing");
      root.innerHTML = `
        <h2>${ICONS.inkText} Read numbers</h2>
        <p></p>
        <div class="writing-status" role="status"></div>
        <div class="writing-lines"></div>
        <div class="actions">
          <button class="secondary">Cancel</button>
          <button class="primary" disabled>Put in table</button>
        </div>`;
      root.querySelector("p")!.textContent = "The numbers go in their cells and replace the ink."
        + (all.length > rows.length ? ` These are the first ${rows.length} of ${all.length}.` : "");
      const status = root.querySelector<HTMLElement>(".writing-status")!;
      const lines = root.querySelector<HTMLElement>(".writing-lines")!;
      const apply = root.querySelector<HTMLButtonElement>(".primary")!;
      root.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;
      const live = () => !!root.closest("dialog[open]");
      const refresh = () => { apply.disabled = !rows.some((r) => r.text.trim()); };
      readWriting(this.reader(), rows, status, live, async (guesses, message) => {
        const signs = await this.signs(rows);
        if (!live()) return;
        const read = rows.map((row, i) => penNumbers(guesses[i] ?? [], row.signs = signs[i]));
        status.textContent = read.some((r) => r.length) ? "Check each number. Empty ones stay in ink." : message;
        rows.forEach((row, i) => {
          const name = cellName(row.at), old = table.cells[row.at.row][row.at.col].text.trim();
          const section = document.createElement("div");
          section.className = "writing-line";
          const field = document.createElement("input");
          field.type = "text";
          field.placeholder = "Type this number…";
          field.setAttribute("aria-label", `Cell ${name}`);
          field.oninput = () => { row.text = field.value; refresh(); };
          const pick = (text: string) => { row.text = field.value = text; refresh(); };
          pick(read[i][0] ?? "");
          const entry = document.createElement("div");
          const label = document.createElement("small");
          label.textContent = old ? `${name}, replaces ${old}` : name;
          entry.append(label, field);
          // Words are there to pick when nothing looked like a number.
          addInkChoices(entry, read[i].length ? read[i] : guesses[i]?.slice(0, 4), pick);
          section.append(previewInk(row, this.renderer), entry);
          lines.append(section);
        });
        refresh();
      });
      apply.onclick = () => {
        close();
        this.fill(table, rows);
      };
    });
  }
}
