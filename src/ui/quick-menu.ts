import type { Editor } from "../editor/editor";
import { quickNames, type QuickAction } from "../model/pen-controls";
import { colors } from "./colors";
import { ICONS, type IconName } from "./icons";
import type { WhiteyUI } from "./ui";

const glyph: Record<QuickAction, IconName> = {
  pen: "pen", eraser: "eraser", highlighter: "highlighter", lasso: "lasso", hand: "hand",
  undo: "undo", redo: "redo", previous: "left", next: "right", favorite1: "pen", favorite2: "pen",
  favorite3: "pen", note: "note", text: "text", fit: "fit", settings: "settings",
};
const short: Partial<Record<QuickAction, string>> = {
  favorite1: "Pen 1", favorite2: "Pen 2", favorite3: "Pen 3", next: "Next pen", previous: "Previous",
  highlighter: "Highlight", note: "Note", settings: "Settings",
};
const paw = `<svg width="31" height="26" viewBox="0 0 40 34" aria-hidden="true" fill="currentColor">
  <ellipse cx="6" cy="14" rx="4" ry="5.5" transform="rotate(-23 6 14)"/>
  <ellipse cx="15" cy="7" rx="4" ry="5.6"/><ellipse cx="25" cy="7" rx="4" ry="5.6"/>
  <ellipse cx="34" cy="14" rx="4" ry="5.5" transform="rotate(23 34 14)"/>
  <path d="M8 25C9 21 15 14 20 14s11 7 12 11c2 10-8 5-12 5S6 35 8 25"/>
</svg>`;

export class QuickMenu {
  private favorite = -1;
  constructor(private ed: Editor, private ui: WhiteyUI, private save: () => void, private settings: () => void) {}

  run(action: QuickAction): void {
    const ed = this.ed;
    if (ed.readOnly || ed.presenting || ed.inTransient) return;
    switch (action) {
      case "undo": return ed.undo();
      case "redo": return ed.redo();
      case "fit": return ed.fitToContent();
      case "settings": return this.settings();
      case "previous": ed.setTool(ed.previousTool); break;
      case "next":
      case "favorite1":
      case "favorite2":
      case "favorite3":
        this.favorite = action === "next" ? (this.favorite + 1) % ed.favorites.length : Number(action.at(-1)) - 1;
        ed.useFavorite(this.favorite);
        break;
      default: ed.setTool(action);
    }
    this.save();
  }

  open(x: number, y: number): void {
    const { ed, ui } = this;
    if (ed.readOnly || ed.presenting || ed.inTransient || ui.dialog.open || ed.editingNoteId) return;
    ui.closePopover();
    ed.setLive({});
    ui.openDialog((root, close) => {
      root.classList.add("quick-ring");
      root.setAttribute("role", "group");
      root.setAttribute("aria-label", "QuickMenu");
      const dialog = ui.dialog;
      dialog.style.setProperty("--quick-x", x + "px");
      dialog.style.setProperty("--quick-y", y + "px");
      const outside = (e: PointerEvent) => {
        if (e.target === dialog && dialog.contains(root)) close();
      };
      const cleanup = () => {
        // A previous close event may arrive after the same dialog has reopened.
        if (dialog.open && dialog.contains(root)) return;
        dialog.removeEventListener("pointerdown", outside);
        dialog.removeEventListener("close", cleanup);
      };
      dialog.addEventListener("pointerdown", outside);
      dialog.addEventListener("close", cleanup);
      const center = document.createElement("button");
      center.className = "quick-paw";
      const gear = document.createElement("button");
      gear.className = "quick-gear";
      gear.innerHTML = ICONS.settings;
      gear.setAttribute("aria-label", "Customize QuickMenu");
      gear.onclick = () => { close(); this.settings(); };
      const dismiss = document.createElement("button");
      dismiss.className = "quick-close";
      dismiss.innerHTML = ICONS.close;
      dismiss.setAttribute("aria-label", "Close QuickMenu");
      dismiss.onclick = close;
      const ring = document.createElement("div");
      let palette = false;
      const paint = () => {
        center.innerHTML = paw + (palette ? "Tools" : "Colors");
        center.setAttribute("aria-label", palette ? "Show tools" : "Show colors");
        ring.replaceChildren();
        const values = palette ? colors.active.colors : ed.penControls.slots;
        values.forEach((value, index) => {
          const angle = index / values.length * Math.PI * 2;
          const b = document.createElement("button");
          b.className = "quick-choice";
          b.style.left = 50 + 35 * Math.sin(angle) + "%";
          b.style.top = 50 - 35 * Math.cos(angle) + "%";
          if (palette) {
            b.classList.add("quick-color");
            const shown = ed.onPaper(value);
            b.style.setProperty("--swatch", shown);
            b.setAttribute("aria-label", "Color " + shown);
            b.setAttribute("aria-pressed", String(ed.activeColor === shown));
            b.onclick = () => {
              close();
              if (ed.tool !== "pen" && ed.tool !== "highlighter") ed.setTool("pen");
              ed.setColor(value);
              this.save();
              this.ui.noteFaint();
            };
          } else {
            const id = ed.penControls.slots[index];
            const pen = id.startsWith("favorite") ? ed.favorites[Number(id.at(-1)) - 1] : null;
            b.setAttribute("aria-label", quickNames[id]);
            b.innerHTML = ICONS[pen?.tool ?? glyph[id]] + "<span>" + (short[id] ?? quickNames[id]) + "</span>";
            if (pen) b.style.setProperty("--ink", pen.color);
            b.disabled = (id === "undo" && !ed.canUndo) || (id === "redo" && !ed.canRedo);
            if (id === ed.tool) b.setAttribute("aria-pressed", "true");
            b.onclick = () => { close(); this.run(id); };
          }
          ring.append(b);
        });
      };
      center.onclick = () => { palette = !palette; paint(); };
      paint();
      root.append(center, ring, gear, dismiss);
    });
  }
}
