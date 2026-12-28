import type { Editor } from "../editor/editor";
import type { InkIndex } from "../editor/ink-index";
import { withCorrections } from "../model/corrections";
import { canRead, writingRows } from "../model/ink-text";
import type { StrokeItem } from "../model/types";
import { wordCorrections } from "../platform/word-corrections";
import type { Renderer } from "../render/renderer";
import { addInkChoices, previewInk, readWriting } from "./ink-text";

/** Words she already checked, by the first pen line of each written line, until Whitey restarts. */
const checked = new WeakMap<StrokeItem, string>();

export interface HandThoughts {
  /** `list` with the words she checked. Lines from the same writing aren't added twice, and a new correction replaces the old one. */
  take(list: readonly string[]): string[];
}

/** Said under Brain dump's list when the handwriting on the board isn't being read. */
export function handHint(ed: Editor): string {
  if (writingRows(ed.selectedItems()).length || !ed.items.some(canRead)) return "";
  return ed.selectedItems().some(canRead) ? " For handwriting, select a smaller area of up to 50 lines."
    : " Written by hand already? Select it, then choose Brain dump in Board tools.";
}

/** Reads the selected handwriting into `root`, with the words to check. Null when no writing is selected. */
export function readThoughts(root: HTMLElement, ed: Editor, ink: InkIndex, renderer: Renderer, changed: (ready: boolean) => void): HandThoughts | null {
  const rows = writingRows(ed.selectedItems());
  if (!rows.length) return null;
  const status = document.createElement("div"), lines = document.createElement("div");
  status.className = "writing-status";
  status.setAttribute("role", "status");
  lines.className = "idea-lines";
  root.replaceChildren(status, lines);
  let read: string[][] = [];
  const update = () => changed(rows.some((row) => row.text.trim()));
  const live = () => !!root.closest("dialog[open]");
  readWriting(ink, rows, status, live, (guesses, message) => {
    if (!live()) return;
    read = guesses;
    const known = wordCorrections.load();
    status.textContent = message;
    lines.replaceChildren(...rows.map((row, i) => {
      const choices = withCorrections(known, guesses[i] ?? []);
      const section = document.createElement("div"), field = document.createElement("textarea");
      section.className = "idea-line";
      field.rows = 1;
      field.placeholder = "Type this line…";
      field.setAttribute("aria-label", `Handwritten line ${i + 1}`);
      row.text = field.value = checked.get(row.strokes[0]) ?? choices[0] ?? "";
      field.oninput = () => { row.text = field.value; update(); };
      section.append(previewInk(row, renderer), field);
      addInkChoices(section, choices, (text) => { row.text = field.value = text; update(); });
      return section;
    }));
    update();
  });
  return {
    take(list) {
      wordCorrections.learn(rows.map((row, i) => ({ read: read[i]?.[0], text: row.text })));
      const next = [...list];
      for (const row of rows) {
        const text = row.text.replace(/\s+/g, " ").trim(), old = next.indexOf(checked.get(row.strokes[0]) ?? "");
        checked.set(row.strokes[0], text);
        if (old >= 0) next[old] = text;
        else if (!next.includes(text)) next.push(text);
      }
      return next.filter(Boolean);
    },
  };
}
