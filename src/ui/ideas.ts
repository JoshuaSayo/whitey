import { fitView, screenToWorld } from "../editor/camera";
import type { Editor } from "../editor/editor";
import type { InkIndex } from "../editor/ink-index";
import { checklistIdeas } from "../model/checklist";
import { withCorrections } from "../model/corrections";
import { noteColorValue } from "../model/document";
import { itemsBBox } from "../model/geometry";
import { ideaLines, makeStickyNotes, MAX_IDEAS, reviewedIdeas, type IdeaLine } from "../model/ideas";
import { canRead, writingRows } from "../model/ink-text";
import { wordCorrections } from "../platform/word-corrections";
import { noteLayout, type Renderer } from "../render/renderer";
import { ICONS } from "./icons";
import { addInkChoices, previewInk, readWriting } from "./ink-text";
import type { WhiteyUI } from "./ui";
import "./ideas.css";

export function openIdeas(ui: WhiteyUI, ed: Editor, ink: InkIndex, renderer: Renderer) {
  if (ed.readOnly || ed.inTransient || ed.presenting) return;
  const board = ed.items;
  const selection = ed.selectedItems();
  const rows = writingRows(selection);
  const color = noteColorValue(ed.noteColor);
  ui.openDialog((root, close) => {
    root.classList.add("ideas");
    root.style.setProperty("--idea-paper", color);
    root.innerHTML = `
      <h2>${ICONS.note} Ideas to sticky notes</h2>
      <div class="writing-mode" role="group" aria-label="Idea source">
        <button>${ICONS.inkText} Selected ink</button>
        <button>${ICONS.listMap} Type or paste</button>
      </div>
      <div class="writing-status" role="status"></div>
      <div class="idea-entry">
        <p>Type or paste a list. Start a new line for each idea.</p>
        <textarea aria-label="Idea list" rows="6" placeholder="Find the letter&#10;Call Bea&#10;Book train tickets"></textarea>
        <small role="status"></small>
      </div>
      <div class="idea-review">
        <div class="writing-mode idea-output" role="group" aria-label="Create as">
          <button aria-pressed="true">Separate notes</button>
          <button aria-pressed="false">One checklist</button>
        </div>
        <p>Join wrapped lines or clear a line to skip it.</p>
        <div class="idea-columns">
          <div class="idea-lines"></div>
          <ol aria-label="Sticky note preview" role="list"></ol>
        </div>
      </div>
      <label><input type="checkbox" checked> Keep original ink</label>
      <div class="actions">
        <button class="idea-back">Edit list</button>
        <button class="secondary">Cancel</button>
        <button class="primary" disabled>Review ideas</button>
      </div>`;
    const modes = root.querySelector<HTMLElement>(".writing-mode")!;
    const [hand, type] = modes.querySelectorAll("button");
    const status = root.querySelector<HTMLElement>(".writing-status")!;
    const entry = root.querySelector<HTMLElement>(".idea-entry")!;
    const list = entry.querySelector("textarea")!;
    const count = entry.querySelector("small")!;
    const review = root.querySelector<HTMLElement>(".idea-review")!;
    const [separate, checklist] = root.querySelectorAll<HTMLButtonElement>(".idea-output button");
    let one = false;
    const fields = root.querySelector<HTMLElement>(".idea-lines")!;
    const cards = root.querySelector("ol")!;
    const label = root.querySelector("label")!;
    const keep = label.querySelector("input")!;
    const back = root.querySelector<HTMLButtonElement>(".idea-back")!;
    const apply = root.querySelector<HTMLButtonElement>(".primary")!;
    root.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;
    let handwriting = rows.length > 0;
    let typedLines: IdeaLine[] | undefined;
    let inkLines: IdeaLine[] | undefined;
    let read: string[][] = [];
    let readings: string[][] = [];
    const current = () => handwriting ? inkLines : typedLines;

    modes.hidden = !handwriting;
    list.autofocus = !handwriting;
    const tooMuchInk = !handwriting && selection.some(canRead);
    if (tooMuchInk) {
      status.textContent = "For handwriting, select a smaller area of up to 50 lines.";
    }

    function countList() {
      const n = ideaLines(list.value).length;
      const tooMany = n > MAX_IDEAS;
      count.classList.toggle("over", tooMany);
      count.textContent = tooMany ? "Split this list into batches of " + MAX_IDEAS + " lines or fewer."
        : n ? n + (n === 1 ? " line" : " lines") + " ready to review" : "Blank lines are skipped.";
      apply.disabled = !n || tooMany;
    }

    function show() {
      const lines = current();
      hand.setAttribute("aria-pressed", String(handwriting));
      type.setAttribute("aria-pressed", String(!handwriting));
      status.hidden = !handwriting && !tooMuchInk;
      entry.hidden = handwriting || !!lines;
      review.hidden = !lines;
      label.hidden = !handwriting || !lines;
      back.hidden = handwriting || !lines;
      apply.hidden = handwriting && !lines;
      if (!lines) {
        apply.textContent = "Review ideas";
        if (!handwriting) countList();
        return;
      }
      fields.replaceChildren();
      const buttons = new Map<number, HTMLButtonElement>();
      const preview = () => {
        const ideas = reviewedIdeas(one ? checklistIdeas(lines) : lines);
        separate.setAttribute("aria-pressed", String(!one));
        checklist.setAttribute("aria-pressed", String(one));
        cards.classList.toggle("one-checklist", one);
        apply.disabled = !ideas.length;
        apply.textContent = one ? "Create checklist" : !ideas.length ? "Create notes" : ideas.length === 1 ? "Create 1 note" : "Create " + ideas.length + " notes";
        // Update in place so a horizontal preview on the phone stays scrolled.
        while (cards.childElementCount > ideas.length) cards.lastElementChild!.remove();
        ideas.forEach((idea, i) => {
          const card = cards.children[i] ?? cards.appendChild(document.createElement("li"));
          if (card.textContent !== idea.text) card.textContent = idea.text;
        });
        buttons.forEach((button, i) => {
          const line = lines[i];
          button.disabled = !line.text.trim() || !lines[i - 1].text.trim();
          if (button.disabled) line.join = false;
          button.textContent = line.join ? "Separate" : "Join above";
          button.setAttribute("aria-label", line.join ? "Separate line " + (i + 1) : "Join line " + (i + 1) + " with previous");
          button.setAttribute("aria-pressed", String(!!line.join));
        });
      };
      separate.onclick = () => { one = false; preview(); };
      checklist.onclick = () => { one = true; preview(); };
      lines.forEach((line, i) => {
        const section = document.createElement("div");
        section.className = "idea-line";
        const header = document.createElement("div");
        header.textContent = "Line " + (i + 1);
        if (i > 0) {
          const button = document.createElement("button");
          button.onclick = () => { line.join = !line.join; preview(); };
          header.append(button);
          buttons.set(i, button);
        }
        const input = document.createElement("textarea");
        input.setAttribute("aria-label", "Idea line " + (i + 1));
        input.value = line.text;
        input.placeholder = line.source ? "Type this line…" : "Skipped";
        input.rows = 1;
        input.oninput = () => { line.text = input.value; preview(); };
        section.append(header);
        if (line.source) section.append(previewInk(line.source, renderer));
        section.append(input);
        if (line.source) addInkChoices(section, readings[i], text => { line.text = input.value = text; preview(); });
        fields.append(section);
      });
      preview();
    }

    list.oninput = countList;
    hand.onclick = () => { handwriting = true; show(); };
    type.onclick = () => { handwriting = false; show(); if (!typedLines) list.focus(); };
    back.onclick = () => {
      list.value = reviewedIdeas(typedLines!).map(idea => idea.text).join("\n");
      typedLines = undefined;
      show();
      list.focus();
    };
    apply.onclick = () => {
      const lines = current();
      if (!lines) {
        if (handwriting) return;
        typedLines = ideaLines(list.value);
        show();
        if (!ui.isPhone()) fields.querySelector("textarea")?.focus();
        return;
      }
      if (ed.readOnly || ed.presenting || ed.inTransient || board !== ed.items ||
          selection.length !== ed.selection.size || selection.some(i => !ed.selection.has(i.id))) {
        close();
        ui.toast("Your board changed. Open Ideas again.", 3000);
        return;
      }
      const pad = ui.chromeInsets();
      const w = Math.max(100, ed.viewportW - pad.left - pad.right);
      const h = Math.max(100, ed.viewportH - pad.top - pad.bottom - 60);
      const ctx = document.createElement("canvas").getContext("2d")!;
      const result = makeStickyNotes(board, one ? checklistIdeas(lines) : lines, {
        zoom: ed.view.zoom, aspect: w / h, color, keep: keep.checked,
        center: screenToWorld(ed.view, pad.left + w / 2, pad.top + 60 + h / 2),
        measure: n => noteLayout(ctx, n).height,
      });
      if (!result) return;
      if (handwriting) wordCorrections.learn(lines.map((line, i) => ({ read: read[i]?.[0], text: line.text })));
      close();
      ed.setTool("lasso");
      ed.commit(result.items, one ? "Create checklist" : "Ideas to sticky notes", result.notes.map(n => n.id));
      const view = fitView(itemsBBox(result.notes), w, h, 24, ed.view.zoom);
      ed.setView({ ...view, x: view.x - pad.left / view.zoom, y: view.y - (pad.top + 60) / view.zoom });
    };
    show();
    if (rows.length) {
      const live = () => !!root.closest("dialog[open]");
      readWriting(ink, rows, status, live, (guesses, message) => {
        if (!live()) return;
        const known = wordCorrections.load();
        read = guesses;
        readings = guesses.map(g => withCorrections(known, g));
        inkLines = rows.map((source, i) => ({ source, text: readings[i]?.[0] ?? "" }));
        status.textContent = message;
        if (handwriting) show();
      });
    }
  });
}
