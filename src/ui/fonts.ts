import { FontError, type FontStore } from "../editor/fonts";
import type { FontEntry } from "../model/fonts";

/** File types offered when she adds fonts. Android's picker has no type for most font files, so it shows all files. */
const FONT_ACCEPT = ".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2,application/x-font-ttf,application/x-font-otf";

/** Ask for font files (File Explorer on Windows, the Files app on Android). Resolves with none when cancelled. */
export function pickFontFiles(mobile: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    if (!mobile) input.accept = FONT_ACCEPT;
    input.multiple = true;
    input.dataset.fontPicker = "true";
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
}

/** Is this dropped or pasted file a font (by its name or type)? */
export function looksLikeFont(f: File): boolean {
  return /\.(ttf|otf|woff2?)$/i.test(f.name) || /^font\//.test(f.type) || /x-font/.test(f.type);
}

/**
 * Add font files to her list, saying how it went. Returns the fonts that are now
 * in her list (new ones and ones she already had), in the order picked.
 */
export async function addFontFiles(store: FontStore, files: readonly File[], toast: (text: string, ms?: number) => void): Promise<FontEntry[]> {
  const out: FontEntry[] = [];
  const added: string[] = [];
  const had: string[] = [];
  for (const f of files) {
    try {
      const r = await store.add(f, f.name);
      out.push(r.entry);
      (r.added ? added : had).push(r.entry.name);
    } catch (err) {
      toast(err instanceof FontError ? err.message : `Could not add ${f.name}: ${String(err)}`, 5000);
    }
  }
  if (added.length === 1) toast(`Added ${added[0]} to your fonts`);
  else if (added.length > 1) toast(`Added ${added.length} fonts: ${added.join(", ")}`, 4000);
  else if (had.length) toast(`You already have ${had.join(", ")}`);
  return out;
}
