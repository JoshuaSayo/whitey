import type { Editor } from "../editor/editor";
import { captureInPanel } from "../model/masks";
import { cleanTex, markdownTex } from "../model/equation";
import { newId } from "../model/ids";
import type { TextItem, Vec } from "../model/types";
import { copyText } from "../platform/clipboard";
import { equationGroup, loadEquations, readEquation } from "../render/equation";
import type { Renderer } from "../render/renderer";
import { ICONS } from "./icons";
import type { WhiteyUI } from "./ui";

/** Screen pixels, a little larger than new text: an equation has small parts. */
const NEW_PX = 28;

/** Button, its name, and what it types. "|" is where the selected words or the cursor go. */
const PARTS: [string, string, string][] = [
  ["a⁄b", "Fraction", "\\frac{|}{}"],
  ["x²", "Power", "^{|}"],
  ["x₁", "Index", "_{|}"],
  ["√", "Square root", "\\sqrt{|}"],
  ["×", "Times", "\\times |"],
  ["÷", "Divided by", "\\div |"],
  ["±", "Plus or minus", "\\pm |"],
  ["≠", "Not equal", "\\neq |"],
  ["≤", "Less than or equal", "\\leq |"],
  ["≥", "Greater than or equal", "\\geq |"],
  ["π", "Pi", "\\pi |"],
  ["θ", "Theta", "\\theta |"],
  ["∑", "Sum", "\\sum_{i=1}^{n} |"],
  ["∫", "Integral", "\\int_{a}^{b} |"],
  ["( )", "Tall brackets", "\\left( | \\right)"],
  ["Abc", "Words", "\\text{|}"],
];

export class Equations {
  constructor(private readonly ui: WhiteyUI, private readonly ed: Editor, private readonly renderer: Renderer) {}

  /** Type a new equation for the board at `at`. */
  add(at: Vec): void {
    if (this.ed.readOnly) return;
    const ed = this.ed;
    this.open("", "Add equation", (tex) => {
      const t = this.renderer.fitText({ id: newId("t"), type: "text", x: at.x, y: at.y, w: 1, h: 1, text: tex, tex: true, color: ed.inkAt(at), fontSize: NEW_PX / ed.view.zoom });
      this.ui.pickSelect(ed.lassoRect);
      ed.commit([...ed.items, captureInPanel(ed.interactionItems, { ...t, x: at.x - t.w / 2, y: at.y - t.h / 2 }, at)], "Add equation", [t.id]);
      ed.revealItems([t.id]);
    });
  }

  edit(t: TextItem): void {
    const ed = this.ed;
    this.open(t.text, "Edit equation", (tex) => {
      if (tex === t.text) return;
      // It grows around its middle, so a turned equation stays in place.
      ed.patchItem(t.id, (it) => {
        if (it.type !== "text") return it;
        const next = this.renderer.fitText({ ...it, text: tex });
        return { ...next, x: it.x + (it.w - next.w) / 2, y: it.y + (it.h - next.h) / 2 };
      }, "Edit equation");
    });
  }

  private open(start: string, title: string, done: (tex: string) => void): void {
    this.ui.openDialog((root, close) => {
      root.classList.add("writing", "equation");
      root.innerHTML = `
        <h2>${ICONS.equation} ${title}</h2>
        <div class="equation-preview" role="img" aria-label="Preview"></div>
        <div class="equation-parts" role="group" aria-label="Insert"></div>
        <textarea rows="3" aria-label="LaTeX" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="LaTeX, for example \\frac{1}{2}"></textarea>
        <div class="writing-status" role="status"></div>
        <div class="actions">
          <button class="secondary copy">Copy for Obsidian</button>
          <button class="secondary cancel">Cancel</button>
          <button class="primary">${start ? "Save" : "Add"}</button>
        </div>`;
      const preview = root.querySelector<HTMLElement>(".equation-preview")!;
      const field = root.querySelector("textarea")!;
      const status = root.querySelector<HTMLElement>(".writing-status")!;
      const copy = root.querySelector<HTMLButtonElement>(".copy")!;
      const save = root.querySelector<HTMLButtonElement>(".primary")!;
      let ready = false;
      field.value = start;
      const show = () => {
        const tex = cleanTex(field.value);
        const shape = ready && tex ? readEquation(tex) : null;
        const good = shape !== null && typeof shape !== "string";
        copy.disabled = save.disabled = !good;
        status.textContent = typeof shape === "string" ? shape : "";
        // While something is half typed, the last picture stays, paler.
        preview.classList.toggle("old", !good && !!tex);
        if (!tex) preview.replaceChildren();
        if (!good) return;
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", `-20 -20 ${shape.w + 40} ${shape.h + 40}`);
        svg.setAttribute("width", String((shape.w + 40) * 0.03));
        svg.append(equationGroup({ x: 0, y: 0, fontSize: 1000, color: "currentColor" }, shape));
        preview.replaceChildren(svg);
      };
      const parts = root.querySelector<HTMLElement>(".equation-parts")!;
      for (const [label, name, tex] of PARTS) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.title = name;
        b.setAttribute("aria-label", name);
        // Keep the phone's keyboard up.
        b.onpointerdown = (e) => e.preventDefault();
        b.onclick = () => {
          const { selectionStart: from, selectionEnd: to, value } = field;
          const [before, after] = tex.split("|"), chosen = value.slice(from, to);
          field.focus();
          // Typed like this, Ctrl+Z in the box takes it back.
          if (!document.execCommand("insertText", false, before + chosen + after)) field.setRangeText(before + chosen + after, from, to, "end");
          // With words already in the first part, go on to the next empty one.
          const at = from + before.length + chosen.length, empty = chosen ? after.indexOf("{}") : -1;
          field.setSelectionRange(at + (empty < 0 ? 0 : empty + 1), at + (empty < 0 ? 0 : empty + 1));
          show();
        };
        parts.append(b);
      }
      field.oninput = show;
      field.onkeydown = (e) => {
        if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        save.click();
      };
      root.querySelector<HTMLButtonElement>(".cancel")!.onclick = close;
      copy.onclick = async () => {
        const text = markdownTex(cleanTex(field.value));
        status.textContent = (await copyText(text)) ? "Copied. Paste it in an Obsidian note." : "The equation could not be copied.";
      };
      save.onclick = () => {
        close();
        if (!this.ed.readOnly) done(cleanTex(field.value));
      };
      show();
      loadEquations().then(() => {
        ready = true;
        show();
      }, () => { status.textContent = "Equations could not be loaded. Close this and try again."; });
      queueMicrotask(() => {
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
      });
    });
  }
}
