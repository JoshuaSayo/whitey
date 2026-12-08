import { FIXED_KEYS, KEY_ACTIONS } from "../model/keybinds";
import { keymap } from "./keymap";

/** Mouse and pen gestures, listed with the keys in Help. */
const GESTURES: [string, string][] = [
  ["Zoom", "Ctrl+wheel, or pinch"],
  ["Pan", "Wheel, middle or right drag, pen barrel button"],
  ["Pen eraser end", "Erases while held (if your driver reports it)"],
];

/**
 * Shortcut list shown in the Help guide and the shortcuts dialog, with her own
 * keys (Preferences > Keyboard shortcuts). Actions without a key are left out.
 */
export function shortcutRows(): [string, string][] {
  const rows: [string, string][] = [];
  for (const a of KEY_ACTIONS) {
    const keys = keymap.label(a.id, " / ");
    if (keys) rows.push([a.label, keys]);
  }
  for (const f of FIXED_KEYS) rows.push([f.label, f.keys]);
  return [...rows, ...GESTURES];
}
