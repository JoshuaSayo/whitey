// Light or dark (D137): `data-theme` on <html> turns on the dark styles. public/theme.js sets it
// before the first paint from the copy kept in localStorage.

import { NIGHT, PAPER_VALUES } from "../model/night";
import type { ThemeMode } from "../model/prefs";
import type { Platform } from "../platform/platform";

class Theme {
  mode: ThemeMode = "light";
  dark = false;
  private platform?: Platform;

  /** What a pad in a dialog is made of, for the ink on it. */
  get paper(): string {
    return this.dark ? NIGHT : PAPER_VALUES.cream;
  }

  start(platform: Platform, mode: ThemeMode): void {
    this.platform = platform;
    platform.onDeviceTheme(() => this.apply());
    this.set(mode);
  }

  set(mode: ThemeMode): void {
    this.mode = mode;
    try {
      localStorage.setItem("whitey.theme", mode);
    } catch {
      // Only the first moment of the next start is light then.
    }
    this.apply();
    // The device's own setting can only be read once the window follows it again.
    void this.platform?.setTheme(mode).then(() => this.apply(), (err) => console.warn("could not change the window's theme", err));
  }

  private apply(): void {
    this.dark = this.mode === "dark" || (this.mode === "device" && !!this.platform?.deviceDark());
    if (this.dark) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
  }
}

export const theme = new Theme();
