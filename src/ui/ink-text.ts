import type { Editor } from "../editor/editor";
import type { InkIndex } from "../editor/ink-index";
import { withCorrections } from "../model/corrections";
import { canAddTo, convertWriting, writingRows, type WritingRow } from "../model/ink-text";
import { wordCorrections } from "../platform/word-corrections";
import type { Renderer } from "../render/renderer";
import { colors } from "./colors";
import { ICONS } from "./icons";
import type { WhiteyUI } from "./ui";

export function previewInk(row: WritingRow, renderer: Renderer): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 420;
  canvas.height = 116;
  const ctx = canvas.getContext("2d")!;
  const b = row.bbox;
  const w = Math.max(1, b.maxX - b.minX), h = Math.max(1, b.maxY - b.minY);
  const k = Math.min(388 / w, 88 / h);
  ctx.translate((420 - w * k) / 2, (116 - h * k) / 2);
  ctx.scale(k, k);
  ctx.translate(-b.minX, -b.minY);
  renderer.drawItemsAt(ctx, row.strokes, k);
  return canvas;
}

export function addInkChoices(parent: HTMLElement, guesses: string[] | undefined, select: (text: string) => void) {
  if (!guesses || guesses.length < 2) return;
  const options = document.createElement("div");
  options.className = "writing-options";
  for (const guess of guesses.slice(0, 4)) {
    const alt = document.createElement("button");
    alt.textContent = guess;
    alt.onclick = () => select(guess);
    options.append(alt);
  }
  parent.append(options);
}

export function reviewWriting(ui: WhiteyUI, ed: Editor, ink: InkIndex, renderer: Renderer) {
  if (ed.readOnly || ed.inTransient || ed.presenting) return;
  const board = ed.items;
  const selection = ed.selectedItems();
  const rows = writingRows(selection);
  if (!rows.length) {
    ui.toast("Select a smaller patch of pen writing, up to 50 lines.", 3200);
    return;
  }
  const topics = board.filter(canAddTo);
  const targets = selection.filter(canAddTo);
  ui.openDialog((root, close) => {
    root.classList.add("writing");
    root.innerHTML = `
      <h2>${ICONS.inkText} Make it text</h2>
      <div class="writing-mode" role="group" aria-label="Convert to">
        <button>${ICONS.text} Text box</button>
        <button>${ICONS.mindMap} Mind map</button>
      </div>
      <select aria-label="Add ideas to"></select>
      <p></p>
      <div class="writing-status" role="status"></div>
      <div class="writing-lines"></div>
      <label><input type="checkbox"> Keep original ink</label>
      <div class="actions">
        <button class="secondary">Cancel</button>
        <button class="primary" disabled>Create text box</button>
      </div>`;
    const [box, map] = root.querySelectorAll<HTMLButtonElement>(".writing-mode button");
    const picker = root.querySelector("select")!;
    const hint = root.querySelector("p")!;
    const status = root.querySelector<HTMLElement>(".writing-status")!;
    const lines = root.querySelector<HTMLElement>(".writing-lines")!;
    const keep = root.querySelector("input")!;
    const apply = root.querySelector<HTMLButtonElement>(".primary")!;
    root.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;
    let mapping = targets.length === 1;
    const live = () => !!root.closest("dialog[open]");
    const labels = new Map<string, number>();
    picker.add(new Option("Start a new map", ""));
    for (const topic of topics) {
      const label = topic.text.trim().replace(/\s+/g, " ").slice(0, 80) || "Untitled";
      const count = (labels.get(label) ?? 0) + 1;
      labels.set(label, count);
      picker.add(new Option("Add under " + label + (count > 1 ? " (" + count + ")" : ""), topic.id));
    }
    if (mapping) picker.value = targets[0].id;

    function refresh() {
      box.setAttribute("aria-pressed", String(!mapping));
      map.setAttribute("aria-pressed", String(mapping));
      picker.hidden = !mapping || !topics.length;
      hint.textContent = !mapping ? "Combine the lines into one editable text box."
        : picker.value ? "Each line adds a branch under this topic."
        : rows.length === 1 ? "This line becomes your main topic."
        : "The first filled line is your main topic. The rest become branches.";
      apply.textContent = !mapping ? "Create text box" : picker.value ? "Add to map" : "Create map";
      apply.disabled = !rows.some(row => row.text.trim());
    }
    box.onclick = () => { mapping = false; refresh(); };
    map.onclick = () => { mapping = true; refresh(); };
    picker.onchange = refresh;
    refresh();

    let read: string[][] = [];
    function review(raw: string[][], message: string) {
      if (!live()) return;
      read = raw;
      const known = wordCorrections.load(), guesses = raw.map(g => withCorrections(known, g));
      status.textContent = message;
      rows.forEach((row, i) => {
        const section = document.createElement("div");
        section.className = "writing-line";
        const field = document.createElement("input");
        field.type = "text";
        field.placeholder = "Type this line…";
        field.setAttribute("aria-label", "Line " + (i + 1));
        row.text = field.value = guesses[i]?.[0] ?? "";
        field.oninput = () => { row.text = field.value; refresh(); };
        const entry = document.createElement("div");
        entry.append(field);
        addInkChoices(entry, guesses[i], guess => { row.text = field.value = guess; refresh(); });
        section.append(previewInk(row, renderer), entry);
        lines.append(section);
      });
      refresh();
    }

    apply.onclick = () => {
      const zoom = ed.view.zoom;
      if (ed.readOnly || ed.presenting || ed.inTransient || board !== ed.items ||
          selection.length !== ed.selection.size || selection.some(i => !ed.selection.has(i.id))) {
        close();
        ui.toast("Your board changed. Select the writing again.", 3000);
        return;
      }
      const result = convertWriting(board, rows, {
        zoom, portrait: ed.viewportW < ed.viewportH, keep: keep.checked, map: mapping ? picker.value : undefined,
        palette: colors.active.colors, noteColor: ed.noteColor,
        fit: n => ui.maps.fit(n),
        measure: (text, size) => renderer.measureText(text, size, Math.min(800, Math.max(240, ed.viewportW - 96)) / zoom),
      });
      if (!result) return;
      wordCorrections.learn(rows.map((row, i) => ({ read: read[i]?.[0], text: row.text })));
      close();
      ed.commit(result.items, mapping ? "Handwriting to mind map" : "Make it text", [result.selected]);
      if (mapping) ui.maps.showMap();
      else ed.revealItems([result.selected]);
    };
    readWriting(ink, rows, status, live, review);
  });
}

/** Shared on-device reader, explicit download consent and manual fallback for handwriting dialogs. */
export function readWriting(
  ink: InkIndex, rows: WritingRow[], status: HTMLElement, live: () => boolean,
  review: (guesses: string[][], message: string) => void,
) {
  function manual(message: string) {
    review([], (message + " Type what you see. Empty lines stay in ink.").trim());
  }
  async function read(download = false) {
    status.textContent = download ? "Downloading the reader…" : "Reading your handwriting on this device…";
    try {
      if (download) await ink.download();
      else await ink.start();
      if (!live()) return;
      if (ink.status?.needsDownload) {
        if (ink.state === "downloading") {
          manual("The reader is downloading. Reopen when it’s ready.");
          return;
        }
        const size = ink.status.downloadSize;
        status.textContent = (ink.error ? "Download failed. Try again when online. " : "") +
          "Download the English and Filipino reader" + (size ? " (" + size + ")" : "") +
          " once to read handwriting offline. Your writing stays here.";
        const yes = document.createElement("button");
        yes.className = "secondary";
        yes.textContent = ink.error ? "Retry download" : "Download reader";
        yes.onclick = () => void read(true);
        const skip = document.createElement("button");
        skip.className = "secondary";
        skip.textContent = "Type it myself";
        skip.onclick = () => manual("");
        status.append(document.createElement("br"), yes, skip);
        return;
      }
      if (!ink.status?.available) {
        manual(ink.status?.reason === "no-recognizer"
          ? "Install Handwriting in Windows language options for automatic reading."
          : "Automatic reading is unavailable here.");
        return;
      }
      const guesses = await ink.readSelection(rows, live);
      review(guesses, guesses.some(g => g.length)
        ? "Check the words or edit them. Empty lines stay in ink."
        : "No words found. Type what you see or try a smaller selection.");
    } catch {
      if (!live()) return;
      if (download && ink.status?.needsDownload) void read();
      else manual("Whitey couldn’t read the selection.");
    }
  }
  void read();
}
