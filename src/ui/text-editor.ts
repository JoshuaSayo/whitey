// The box she types a text layer in. Unlike a textarea it can show parts in their own style.
// The browser edits it, so typing, Undo and phone keyboards work as usual, and the words
// and styles are read back from what it shows.

import { partsOf, withParts, type TextPart } from "../model/marks";
import { rgbToHex } from "../model/palettes";
import type { MarkStyle, TextItem } from "../model/types";

export class TextEditor {
  /** Whitey's own style changes pass; the browser's (Ctrl+U, a phone's Bold menu) don't. */
  private styling = false;

  constructor(readonly el: HTMLElement) {
    el.addEventListener("beforeinput", (e) => {
      if (e.inputType === "insertParagraph") {
        e.preventDefault();
        document.execCommand("insertLineBreak");
      } else if (e.inputType.startsWith("format") && !this.styling) e.preventDefault();
    });
    el.addEventListener("paste", (e) => {
      e.preventDefault();
      this.insert(e.clipboardData?.getData("text/plain") ?? "");
    });
    el.addEventListener("drop", (e) => e.preventDefault());
    el.addEventListener("input", () => this.markEmpty());
  }

  private insert(text: string): void {
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    lines.forEach((line, i) => {
      if (i) document.execCommand("insertLineBreak");
      if (line) document.execCommand("insertText", false, line);
    });
  }

  private markEmpty(): void {
    this.el.toggleAttribute("data-empty", !this.read().text);
  }

  /** Show the words of `t`, in a box with the style of `base`. */
  show(t: TextItem, base = t): void {
    const nodes = partsOf(t).map((p) => {
      const text = t.text.slice(p.from, p.to);
      if (p.bold === !!base.bold && p.italic === !!base.italic && p.color === base.color && !p.back) return text;
      const span = document.createElement("span");
      span.textContent = text;
      if (p.bold !== !!base.bold) span.style.fontWeight = p.bold ? "700" : "400";
      if (p.italic !== !!base.italic) span.style.fontStyle = p.italic ? "italic" : "normal";
      if (p.color !== base.color) span.style.color = p.color;
      if (p.back) span.style.backgroundColor = p.back;
      return span;
    });
    // The browser hides a line break at the very end, so it needs a second one to show the empty line.
    this.el.replaceChildren(...nodes, ...(t.text.endsWith("\n") ? ["\n"] : []));
    this.markEmpty();
  }

  /** `t` with the words and styles in the box. Its font, size and place stay its own. */
  apply(t: TextItem): TextItem {
    const { text, parts } = this.read();
    const base = { bold: !!t.bold, italic: !!t.italic, color: t.color };
    return withParts({ ...t, text }, parts.map((p) => ({ ...base, ...p })));
  }

  get text(): string {
    return this.read().text;
  }

  /** The words, and the styles that differ from the box's own. */
  private read(): { text: string; parts: (Pick<TextPart, "from" | "to"> & MarkStyle)[] } {
    let text = "";
    const parts: (Pick<TextPart, "from" | "to"> & MarkStyle)[] = [];
    // A line break shows once something follows it. The last one in a block only keeps an empty line open.
    let held: MarkStyle | null = null;
    // Some keyboards and pasted text put a new line in a block of its own.
    let open = false, next = false;
    const add = (words: string, style: MarkStyle) => {
      parts.push({ from: text.length, to: text.length + words.length, ...style });
      text += words;
    };
    const begin = (style: MarkStyle) => {
      if (next) add("\n", style);
      if (held) add("\n", held);
      next = false;
      held = null;
      open = true;
    };
    const lineBreak = (style: MarkStyle) => {
      begin(style);
      held = style;
    };
    const endBlock = () => {
      held = null;
      if (open) next = true;
      open = false;
    };
    const walk = (node: Node) => {
      if (node instanceof Text) {
        const style = this.styleOf(node.parentElement!);
        node.data.split("\n").forEach((line, i) => {
          if (i) lineBreak(style);
          if (line) {
            begin(style);
            add(line, style);
          }
        });
      } else if (node instanceof HTMLBRElement) lineBreak(this.styleOf(node.parentElement!));
      else {
        const block = node !== this.el && node instanceof HTMLElement && getComputedStyle(node).display === "block";
        if (block) endBlock();
        node.childNodes.forEach(walk);
        if (block) endBlock();
      }
    };
    walk(this.el);
    return { text, parts };
  }

  private styleOf(el: HTMLElement): MarkStyle {
    // Only what was set inside the box counts: its own color changes above a phone's keyboard.
    const set = (name: "fontWeight" | "fontStyle" | "color" | "backgroundColor") => {
      for (let at: HTMLElement | null = el; at && at !== this.el; at = at.parentElement) if (at.style[name]) return at.style[name];
      return "";
    };
    const weight = set("fontWeight"), slope = set("fontStyle"), color = hexOf(set("color")), back = hexOf(set("backgroundColor"));
    return {
      ...(weight ? { bold: weight === "bold" || Number(weight) >= 600 } : {}),
      ...(slope ? { italic: slope !== "normal" } : {}),
      ...(color ? { color } : {}),
      ...(back ? { back } : {}),
    };
  }

  /** Are some of its words selected? */
  get hasSelection(): boolean {
    const s = getSelection();
    return !!s && !s.isCollapsed && this.el.contains(s.anchorNode) && this.el.contains(s.focusNode);
  }

  /** How the selected words look: bold or italic only when all of them are. */
  selected(): { bold: boolean; italic: boolean; color: string | undefined } {
    return {
      bold: document.queryCommandState("bold"),
      italic: document.queryCommandState("italic"),
      color: hexOf(document.queryCommandValue("foreColor")),
    };
  }

  /** Style the selected words, as one step for Undo in the box. */
  style({ bold, italic, color, back }: { bold?: boolean; italic?: boolean; color?: string; back?: string | null }): void {
    this.styling = true;
    try {
      document.execCommand("styleWithCSS", false, "true");
      if (bold !== undefined && bold !== this.selected().bold) document.execCommand("bold");
      if (italic !== undefined && italic !== this.selected().italic) document.execCommand("italic");
      if (color) document.execCommand("foreColor", false, color);
      if (back !== undefined) document.execCommand("hiliteColor", false, back ?? "transparent");
    } finally {
      this.styling = false;
    }
  }

  /** Show the words of `t` while typing goes on. The caret goes to the end. */
  restyle(t: TextItem, base: TextItem): void {
    forgetUndo(this.el);
    this.show(t, base);
    this.focusEnd();
  }

  get styled(): boolean {
    return !!this.el.querySelector("span");
  }

  focusEnd(): void {
    this.el.focus();
    const last = this.el.lastChild;
    // Before the extra line break that `show` adds.
    if (last instanceof Text && last.data === "\n") getSelection()?.collapse(last, 0);
    else {
      getSelection()?.selectAllChildren(this.el);
      getSelection()?.collapseToEnd();
    }
  }
}

/**
 * The browser's Undo knows nothing of words that Whitey put in `el` itself: it would bring
 * back words from the box typed in before. It forgets an element that leaves the page.
 */
export function forgetUndo(el: HTMLElement): void {
  const typing = document.activeElement === el;
  // Leaving the page takes the focus away, but typing isn't over.
  const hush = (e: Event) => e.stopImmediatePropagation();
  window.addEventListener("blur", hush, true);
  el.replaceWith(el);
  window.removeEventListener("blur", hush, true);
  if (typing) el.focus();
}

/** "rgb(1, 2, 3)" as "#010203", or undefined for see-through and anything else. */
function hexOf(css: string): string | undefined {
  const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(css);
  return m ? rgbToHex({ r: +m[1], g: +m[2], b: +m[3] }) : undefined;
}
