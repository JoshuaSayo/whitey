import type { Editor } from "../editor/editor";
import { styleLines } from "../model/checklist";
import { noteColorValue } from "../model/document";
import { isPickable } from "../model/geometry";
import type { NoteItem } from "../model/types";
import type { Renderer } from "../render/renderer";
import { ICONS } from "./icons";
import type { WhiteyUI } from "./ui";
import "./checklist.css";

/** The draft is local to the dialog. Highlight lines to mix prose, bullets and tasks. */
export function openListStyle(ui: WhiteyUI, ed: Editor, renderer: Renderer, note: NoteItem) {
  const editable = () => !ed.readOnly && !ed.inTransient && !ed.presenting && !note.topic &&
    isPickable(note) && ed.selection.size === 1 && ed.selection.has(note.id) && ed.items.includes(note);
  if (!editable()) return;
  ui.openDialog((root, close) => {
    root.classList.add("list-style");
    root.innerHTML = `
      <h2>${ICONS.listMap} List style</h2>
      <p>Highlight lines to style them, or leave everything unselected to style the whole note.</p>
      <div class="list-options" role="group" aria-label="Format lines">
        <button>Checklist</button>
        <button>Bullets</button>
        <button>Plain</button>
      </div>
      <textarea aria-label="List text" rows="7" placeholder="Type or paste one item per line"></textarea>
      <small>Tap a box with Select or Hand to check it off.</small>
      <div class="actions">
        <button class="secondary">Cancel</button>
        <button class="primary">Save</button>
      </div>`;
    const draft = root.querySelector("textarea")!;
    draft.value = note.text;
    draft.style.backgroundColor = noteColorValue(note.color);
    const styles = ["check", "bullet", "plain"] as const;
    root.querySelectorAll<HTMLButtonElement>(".list-options button").forEach((button, i) => {
      button.onclick = () => {
        const { selectionStart, selectionEnd, scrollTop } = draft;
        const patch = styleLines(draft.value, styles[i], selectionStart, selectionEnd);
        draft.setRangeText(patch.text, patch.start, patch.end, selectionStart === selectionEnd ? "end" : "select");
        draft.scrollTop = scrollTop;
      };
    });
    root.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;
    root.querySelector<HTMLButtonElement>(".primary")!.onclick = () => {
      close();
      if (!editable()) return ui.toast("Your board changed. Open List style again.", 3000);
      if (draft.value === note.text) return;
      const fitted = renderer.fitList({ ...note, text: draft.value });
      ed.commit(ed.items.map(it => it === note ? fitted : it), "List style");
    };
  });
}
