import type { Editor } from "../editor/editor";
import type { InputController } from "../editor/input";
import { actionForCombo, comboFromEvent, comboFromMouse, isFunctionKey, keyAction } from "../model/keybinds";
import type { ShapeKind } from "../model/types";
import { keymap } from "./keymap";
import type { AppActions, WhiteyUI } from "./ui";

/**
 * Keyboard shortcuts. The keys come from `keymap` (defaults plus her changes in
 * Preferences); Space (hold to pan) and Esc stay fixed. Ignored while typing in a
 * sticky note or while a dialog is open.
 */
export function installShortcuts(editor: Editor, input: InputController, ui: WhiteyUI, actions: AppActions): void {
  const stage = document.getElementById("stage")!;

  const shape = (kind: ShapeKind | "connector") => {
    editor.shapeKind = kind;
    editor.setTool("shape");
    editor.emit("tool");
  };

  /** What each action does. Returning false lets the key do its usual thing. */
  const run: Record<string, () => boolean | void> = {
    pen: () => editor.setTool("pen"),
    highlighter: () => editor.setTool("highlighter"),
    pen1: () => editor.useFavorite(0),
    pen2: () => editor.useFavorite(1),
    pen3: () => editor.useFavorite(2),
    eraser: () => editor.setTool("eraser"),
    fill: () => editor.setTool("fill"),
    smudge: () => editor.setTool("smudge"),
    lasso: () => ui.pickSelect(false),
    rectSelect: () => ui.pickSelect(true),
    hand: () => editor.setTool("hand"),
    rect: () => shape("rect"),
    ellipse: () => shape("ellipse"),
    line: () => shape("line"),
    arrow: () => shape("arrow"),
    connector: () => shape("connector"),
    note: () => editor.setTool("note"),
    text: () => editor.setTool("text"),
    picture: () => editor.setTool("picture"),
    eyedropper: () => ui.startToolEyedropper(),
    dashed: () => ui.toggleDash(),
    thinner: () => editor.setWidthIndex(editor.widthIndex - 1),
    thicker: () => editor.setWidthIndex(editor.widthIndex + 1),
    bold: () => ui.toggleTextStyle("bold"),
    italic: () => ui.toggleTextStyle("italic"),
    undo: () => editor.undo(),
    redo: () => editor.redo(),
    selectAll: () => {
      editor.setTool("lasso");
      editor.selectAll();
    },
    delete: () => editor.deleteSelection(),
    duplicate: () => editor.duplicateSelection(),
    flipX: () => ui.flip("x"),
    flipY: () => ui.flip("y"),
    link: () => ui.editLink(),
    copyStyle: () => ui.copyStyle(),
    pasteStyle: () => ui.pasteStyle(),
    group: () => editor.groupSelection(),
    ungroup: () => editor.ungroupSelection(),
    front: () => editor.bringSelectionToFront(),
    back: () => editor.sendSelectionToBack(),
    zoomIn: () => editor.zoomBy(1.25),
    zoomOut: () => editor.zoomBy(1 / 1.25),
    zoom100: () => editor.resetZoom(),
    fit: () => editor.fitToContent(),
    minimap: () => actions.toggleMiniMap(),
    present: () => actions.togglePresent(),
    pin: () => actions.togglePin(),
    focus: () => ui.toggleFocusMode(),
    boards: () => actions.toggleBoards(),
    newBoard: () => actions.newBlankBoard(),
    closeTab: () => actions.closeTab(),
    nextTab: () => actions.stepTab(1),
    prevTab: () => actions.stepTab(-1),
    reopenTab: () => actions.reopenTab(),
    save: () => actions.saveNow(),
    open: () => actions.openBoard(),
    saveCopy: () => actions.saveCopy(),
    export: () => actions.exportBoard(),
    find: () => actions.openFind(),
    findNext: () => actions.findStep(1),
    findPrev: () => actions.findStep(-1),
    preferences: () => actions.openPreferences(),
    help: () => actions.openManual(),
  };

  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || ui.isEditingNote || ui.dialog.open || editor.presenting) return;
    const combo = comboFromEvent(e);
    if (!combo) return;
    const target = e.target as HTMLElement;
    // A slider keeps its own keys, such as the arrows, but not Escape or Undo.
    const slider = target instanceof HTMLInputElement && target.type === "range" && (combo === "Escape" || combo.startsWith("Ctrl+"));
    const typing = !!target && !slider && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
    const id = actionForCombo(keymap.current, combo);
    const def = id ? keyAction(id) : undefined;

    // In a text box (Find, Layers rename) only function keys of "global" actions count.
    if (typing) {
      if (def?.global && isFunctionKey(combo)) {
        e.preventDefault();
        run[def.id]();
      }
      return;
    }

    // A keyboard user activates the focused button with Space. Only the canvas should pan.
    if (combo === "Space" && target.closest?.("button, [role=tab]")) return;
    if (!target.closest?.("button, input, [role=tab], [contenteditable=true]") && (ui.maps.key(e) || ui.tables.key(e))) return;
    if (combo === "Space") {
      if (!input.spaceHeld) {
        input.spaceHeld = true;
        stage.dataset.space = "true";
      }
      e.preventDefault();
      return;
    }
    if (combo === "Escape") {
      e.preventDefault();
      if (actions.dismissOverlays()) return;
      if (ui.cancelEyedropper()) {
        ui.toast("No color picked", 1200);
        return;
      }
      if (ui.isCustomizing) {
        ui.endCustomize();
        return;
      }
      if (ui.focusMode) {
        ui.setFocusMode(false);
        return;
      }
      ui.closePopover();
      input.cancel();
      editor.clearSelection();
      return;
    }
    if (!def) return;
    const handled = run[def.id]() !== false;
    if (!handled) return;
    e.preventDefault();
    if (def.group === "tools" || def.group === "drawing") actions.onToolPrefsChanged();
  });

  // The mouse's side buttons (back and forward) run whatever she gave them in
  // Preferences. A press shows up as pointerdown, or as pointermove when another
  // button is already held. The browser's own back/forward is always stopped,
  // so a side button never leaves the board.
  const sideButton = (e: PointerEvent | MouseEvent) => e.button === 3 || e.button === 4;
  const onSidePress = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || !sideButton(e)) return;
    if (e.type === "pointermove" && !(e.buttons & (e.button === 3 ? 8 : 16))) return;
    e.preventDefault();
    // The shortcuts editor takes the press itself while a key cap is waiting.
    if (ui.isEditingNote || ui.dialog.open || editor.presenting) return;
    const combo = comboFromMouse(e);
    const id = combo ? actionForCombo(keymap.current, combo) : null;
    const def = id ? keyAction(id) : undefined;
    if (!def) return;
    if (run[def.id]() !== false && (def.group === "tools" || def.group === "drawing")) actions.onToolPrefsChanged();
  };
  window.addEventListener("pointerdown", onSidePress, true);
  window.addEventListener("pointermove", onSidePress, true);
  for (const type of ["pointerup", "mousedown", "mouseup", "auxclick"] as const) {
    window.addEventListener(
      type,
      (e) => {
        if (sideButton(e)) e.preventDefault();
      },
      true,
    );
  }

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
