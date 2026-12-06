import type { Editor } from "../editor/editor";
import type { InputController } from "../editor/input";
import type { ShapeKind } from "../model/types";
import type { AppActions, WhiteyUI } from "./ui";

/** Keyboard shortcuts. Ignored while typing in a sticky note or a dialog is open. */
export function installShortcuts(editor: Editor, input: InputController, ui: WhiteyUI, actions: AppActions): void {
  const stage = document.getElementById("stage")!;

  window.addEventListener("keydown", (e) => {
    if (ui.isEditingNote || ui.dialog.open) return;
    if (e.key === "F1") {
      e.preventDefault();
      actions.openManual();
      return;
    }
    if (e.key === "F3") {
      e.preventDefault();
      actions.findStep(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.key === "F5") {
      e.preventDefault();
      actions.togglePresent();
      return;
    }
    const target = e.target as HTMLElement;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    const lower = k.length === 1 ? k.toLowerCase() : k;

    if (k === " " && !ctrl) {
      if (!input.spaceHeld) {
        input.spaceHeld = true;
        stage.dataset.space = "true";
      }
      e.preventDefault();
      return;
    }

    const shape = (kind: ShapeKind) => {
      editor.shapeKind = kind;
      editor.setTool("shape");
      editor.emit("tool");
    };

    let handled = true;
    if (ctrl) {
      if (lower === "z" && !e.shiftKey) editor.undo();
      else if (lower === "y" || (lower === "z" && e.shiftKey)) editor.redo();
      else if (lower === "a") {
        editor.setTool("lasso");
        editor.selectAll();
      } else if (lower === "g" && e.shiftKey) editor.ungroupSelection();
      else if (lower === "g") editor.groupSelection();
      else if (lower === "d") editor.duplicateSelection();
      else if (k === "]") editor.bringSelectionToFront();
      else if (k === "[") editor.sendSelectionToBack();
      else if (k === "=" || k === "+") editor.zoomBy(1.25);
      else if (k === "-") editor.zoomBy(1 / 1.25);
      else if (k === "0") editor.resetZoom();
      else if (lower === "t") actions.togglePin();
      else if (lower === "b" && !e.shiftKey) handled = ui.toggleTextStyle("bold");
      else if (lower === "i" && !e.shiftKey) handled = ui.toggleTextStyle("italic");
      else if (lower === "s" && e.shiftKey) actions.saveCopy();
      else if (lower === "s") actions.saveNow();
      else if (lower === "o") actions.openBoard();
      else if (lower === "f") actions.openFind();
      else if (lower === "e" && e.shiftKey) actions.exportBoard();
      else handled = false;
    } else if (e.altKey) {
      handled = false;
    } else {
      if (lower === "p") editor.setTool("pen");
      else if (lower === "m") editor.setTool("highlighter");
      else if ((k === "1" || k === "2" || k === "3") && !e.shiftKey) editor.useFavorite(Number(k) - 1);
      else if (lower === "e") editor.setTool("eraser");
      else if (lower === "l" || lower === "s") editor.setTool("lasso");
      else if (lower === "h") editor.setTool("hand");
      else if (lower === "n") editor.setTool("note");
      else if (lower === "t") editor.setTool("text");
      else if (lower === "r") shape("rect");
      else if (lower === "o") shape("ellipse");
      else if (lower === "i") shape("line");
      else if (lower === "a") shape("arrow");
      else if (k === "[") editor.setWidthIndex(editor.widthIndex - 1);
      else if (k === "]") editor.setWidthIndex(editor.widthIndex + 1);
      else if (k === "!" || (k === "1" && e.shiftKey)) editor.fitToContent();
      else if (k === "?") actions.openManual();
      else if (k === "Delete" || k === "Backspace") editor.deleteSelection();
      else if (k === "Escape") {
        if (actions.dismissOverlays()) return;
        ui.closePopover();
        input.cancel();
        editor.clearSelection();
      } else handled = false;
      if (handled) actions.onToolPrefsChanged();
    }
    if (handled) e.preventDefault();
  });

  window.addEventListener("keyup", (e) => {
    if (e.key === " ") {
      input.spaceHeld = false;
      delete stage.dataset.space;
    }
  });
  // Releasing modifier state when the window loses focus avoids a "stuck" Space-pan.
  window.addEventListener("blur", () => {
    input.spaceHeld = false;
    delete stage.dataset.space;
  });
}
