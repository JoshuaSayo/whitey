import { keysLabel, resolveBindings, type KeyBindings, type KeyOverrides } from "../model/keybinds";

/**
 * The shortcuts in effect right now: the defaults plus her changes. Tooltips,
 * menus, the Help guide and the key handler all read from here, so a change in
 * Preferences shows everywhere at once.
 */
class Keymap {
  private overrides: KeyOverrides = {};
  private bindings: KeyBindings = resolveBindings();
  private listeners = new Set<() => void>();

  get current(): KeyBindings {
    return this.bindings;
  }

  get changes(): KeyOverrides {
    return this.overrides;
  }

  set(overrides: KeyOverrides): void {
    this.overrides = overrides;
    this.bindings = resolveBindings(overrides);
    for (const fn of this.listeners) fn();
  }

  onChange(fn: () => void): void {
    this.listeners.add(fn);
  }

  /** "Ctrl+Y or Ctrl+Shift+Z" for a tooltip or menu; "" when the action has no key. */
  label(id: string, sep = " or "): string {
    return keysLabel(this.bindings, id, sep);
  }
}

export const keymap = new Keymap();
