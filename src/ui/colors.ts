// Her color palettes as the app is using them right now. The toolbar, the color
// menus and Preferences > Colors all read from here and repaint when they change.

import { defaultPalettes, sanitizeActivePalette, type Palette } from "../model/palettes";

class ColorStore {
  list: Palette[] = defaultPalettes();
  activeId = "whitey";
  private listeners = new Set<() => void>();

  /** The palette in use (the toolbar's colors). */
  get active(): Palette {
    return this.list.find((p) => p.id === this.activeId) ?? this.list[0];
  }

  set(list: Palette[], activeId: string = this.activeId): void {
    this.list = list.length ? list : defaultPalettes();
    this.activeId = sanitizeActivePalette(activeId, this.list);
    for (const fn of this.listeners) fn();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const colors = new ColorStore();
