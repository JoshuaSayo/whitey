import { fitView } from "../editor/camera";
import type { Editor } from "../editor/editor";
import type { InkIndex } from "../editor/ink-index";
import { datesIn, startOfDay, withDay } from "../model/dates";
import { noteColorValue } from "../model/document";
import { itemBBox, unionBBox } from "../model/geometry";
import { ideaLines, MAX_IDEAS } from "../model/ideas";
import { addCards, todoColumn } from "../model/task-board";
import { noteLayout, type Renderer } from "../render/renderer";
import { handHint, readThoughts } from "./brain-dump-ink";
import { dayFirst, dayName } from "./date-words";
import { ICONS } from "./icons";
import type { WhiteyUI } from "./ui";
import "./ideas.css";
import "./brain-dump.css";

/** What she wrote and closed without adding, until Whitey restarts. */
let draft = "";

/** Brain dump: one thought per line, or the selected handwriting, untick what isn't worth keeping, the rest become To do cards. */
export function openBrainDump(ui: WhiteyUI, ed: Editor, ink: InkIndex, renderer: Renderer): void {
  if (ed.readOnly || ed.inTransient || ed.presenting) return;
  const board = ed.items;
  const pad = ui.chromeInsets();
  const w = Math.max(100, ed.viewportW - pad.left - pad.right), h = Math.max(100, ed.viewportH - pad.top - pad.bottom);
  const { x, y, zoom } = ed.view;
  const center = { x: x + (pad.left + w / 2) / zoom, y: y + (pad.top + h / 2) / zoom };
  const hasColumn = !!todoColumn(board, center);

  ui.openDialog((root, close) => {
    root.classList.add("ideas", "brain-dump");
    root.style.setProperty("--idea-paper", noteColorValue(ed.noteColor));
    root.innerHTML = `
      <h2>${ICONS.brainDump} Brain dump</h2>
      <div class="dump-ink" hidden></div>
      <div class="idea-entry">
        <p>Write down everything on your mind, one thought per line. You choose what to keep next.</p>
        <textarea aria-label="Thoughts, one per line" rows="8" autofocus placeholder="Finish chapter 3 by Jan 9&#10;New shoes for the red outfit&#10;Call Bea tomorrow"></textarea>
        <small role="status"></small>
      </div>
      <div class="dump-review" hidden>
        <p></p>
        <ul aria-label="Cards to add"></ul>
      </div>
      <div class="actions">
        <button class="idea-back" hidden>Edit list</button>
        <button class="secondary">Cancel</button>
        <button class="primary"></button>
      </div>`;
    const find = <T extends Element>(q: string) => root.querySelector<T>(q)!;
    const entry = find<HTMLElement>(".idea-entry"), list = find<HTMLTextAreaElement>("textarea"), count = find<HTMLElement>("small");
    const review = find<HTMLElement>(".dump-review"), cards = find<HTMLElement>("ul");
    const back = find<HTMLButtonElement>(".idea-back"), next = find<HTMLButtonElement>(".primary");
    find<HTMLButtonElement>(".secondary").onclick = close;
    find<HTMLElement>(".dump-review p").textContent = hasColumn
      ? "Untick what you don't want. The rest go into To do."
      : "Untick what you don't want. The rest go into To do. This board has no To do column yet, so Whitey adds To do, Doing and Done.";
    list.value = draft;
    let inkReady = false;
    let hand = readThoughts(find(".dump-ink"), ed, ink, renderer, (ready) => { inkReady = ready; if (hand) paint(); });
    find<HTMLElement>(".idea-entry p").append(handHint(ed));
    let thoughts: { text: string; keep: boolean }[] | null = null;
    /** Lines she unticked stay unticked when she goes back to edit the list. */
    const unwanted = new Set<string>();

    function paint() {
      find<HTMLElement>(".dump-ink").hidden = !hand;
      entry.hidden = !!thoughts || !!hand;
      review.hidden = !thoughts;
      back.hidden = !thoughts && !hand;
      back.textContent = hand ? "Type instead" : "Edit list";
      if (hand) {
        next.textContent = "Use these words";
        next.disabled = !inkReady;
        return;
      }
      if (!thoughts) {
        const n = ideaLines(list.value).length;
        count.classList.toggle("over", n > MAX_IDEAS);
        count.textContent = n > MAX_IDEAS ? `That's ${n} lines. Add up to ${MAX_IDEAS} at a time.` : n ? `${n} ${n === 1 ? "thought" : "thoughts"}` : "Blank lines are skipped.";
        next.textContent = "Choose cards";
        next.disabled = !n || n > MAX_IDEAS;
        return;
      }
      const n = thoughts.filter((t) => t.keep).length;
      next.textContent = `Add ${n} ${n === 1 ? "card" : "cards"}`;
      next.disabled = !n;
    }

    function choose() {
      const today = startOfDay(Date.now());
      thoughts = ideaLines(list.value).map(({ text }) => ({ text: withDay(text, today, dayName), keep: !unwanted.has(text) }));
      const lines = ideaLines(list.value);
      cards.replaceChildren(...thoughts.map((t, i) => {
        const card = document.createElement("li"), label = document.createElement("label");
        const box = document.createElement("input"), words = document.createElement("span");
        box.type = "checkbox";
        box.checked = t.keep;
        words.textContent = t.text;
        box.onchange = () => {
          t.keep = box.checked;
          if (t.keep) unwanted.delete(lines[i].text);
          else unwanted.add(lines[i].text);
          paint();
        };
        label.append(box, words);
        const [date] = datesIn(t.text, today, dayFirst());
        if (date) {
          const when = document.createElement("small");
          when.textContent = "In Dates: " + dayName(date.day);
          label.append(when);
        }
        card.append(label);
        return card;
      }));
      paint();
      next.focus();
    }

    list.oninput = () => { draft = list.value; paint(); };
    back.onclick = () => { hand = thoughts = null; paint(); list.focus(); };
    next.onclick = () => {
      if (hand) {
        draft = list.value = hand.take(ideaLines(list.value).map((l) => l.text)).join("\n");
        hand = null;
        paint();
        return list.focus();
      }
      if (!thoughts) return choose();
      const texts = thoughts.filter((t) => t.keep).map((t) => t.text);
      if (!texts.length) return;
      if (ed.readOnly || ed.presenting || ed.inTransient || board !== ed.items) {
        close();
        ui.toast("Your board changed. Open Brain dump again, your list is still there.", 4000);
        return;
      }
      const ctx = document.createElement("canvas").getContext("2d")!;
      const made = addCards(board, texts, {
        center, color: noteColorValue(ed.noteColor), hand: ed.sketchy, measure: (n) => noteLayout(ctx, n).height,
      });
      draft = "";
      close();
      ed.setTool("lasso");
      ed.commit(made.items, "Brain dump", made.notes.map((n) => n.id));
      const added = made.notes.map(itemBBox).reduce(unionBBox);
      const seen = { minX: x + pad.left / zoom, minY: y + pad.top / zoom, maxX: x + (pad.left + w) / zoom, maxY: y + (pad.top + h) / zoom };
      // On a phone a new Task board opens too small to read, so the cards come closer then.
      if (zoom >= 0.5 && added.minX >= seen.minX && added.maxX <= seen.maxX && added.minY >= seen.minY && added.maxY <= seen.maxY) return;
      // Show the new cards, with the whole column when that stays readable.
      const all = unionBBox(itemBBox(made.column), added);
      const whole = fitView(all, w, h, 24, Math.max(ed.view.zoom, 1));
      let view = whole.zoom >= 0.5 ? whole : fitView(added, w, h, 24, Math.max(ed.view.zoom, 1));
      if (view.zoom < 0.5) {
        // Too many to read at once: start at the first one, with room above it for the selection's bar.
        const z = Math.min(1, w / (added.maxX - added.minX + 48));
        view = { zoom: z, x: (added.minX + added.maxX) / 2 - w / 2 / z, y: added.minY - Math.max(84, ui.selectionBarHeight() + 40) / z };
      }
      ed.glideTo({ ...view, x: view.x - pad.left / view.zoom, y: view.y - pad.top / view.zoom }, 300);
    };
    paint();
  });
}
