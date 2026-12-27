import { remember, type Correction } from "../model/corrections";

// Words she corrected after her handwriting was read. Kept on this device only.

const KEY = "whitey.words";

export const wordCorrections = {
  load(): Correction[] {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      if (!Array.isArray(saved)) return [];
      return saved.flatMap((c) => typeof c?.read === "string" && c.read && typeof c.right === "string" && c.right ? [{ read: c.read, right: c.right }] : []);
    } catch {
      return [];
    }
  },
  /** She approved these lines. `read` is what the device's reader made of each. */
  learn(lines: readonly { read: string | undefined; text: string }[]): void {
    const known = wordCorrections.load();
    const next = lines.reduce<readonly Correction[]>((all, l) => (l.read && l.text.trim() ? remember(all, l.read, l.text) : all), known);
    if (next === known) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch { /* Without room she only has to correct more often. */ }
  },
  forget(): void {
    localStorage.removeItem(KEY);
  },
};
