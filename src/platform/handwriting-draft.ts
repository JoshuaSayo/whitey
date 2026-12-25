// Letters written so far, kept on this device until they are saved as a font,
// so a crash or a closed window loses none. `from` is the font being edited, "" for a new one.

const key = (from: string) => `whitey.handwriting.${from}`;

export const handwritingDraft = {
  load(from: string): unknown {
    try {
      return JSON.parse(localStorage.getItem(key(from)) ?? "null");
    } catch {
      return null;
    }
  },
  /** False when there is no room for it. */
  save(from: string, draft: object): boolean {
    try {
      localStorage.setItem(key(from), JSON.stringify(draft));
      return true;
    } catch {
      return false;
    }
  },
  clear(from: string): void {
    localStorage.removeItem(key(from));
  },
};
