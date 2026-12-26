/** An equation's LaTeX without the $$ … $$, $ … $, \[ … \] or \( … \) around it in notes from other apps. */
export function cleanTex(text: string): string {
  const t = text.trim();
  for (const [open, close] of [["$$", "$$"], ["\\[", "\\]"], ["\\(", "\\)"], ["$", "$"]]) {
    if (t.length > open.length + close.length && t.startsWith(open) && t.endsWith(close) && !t.endsWith("\\$")) {
      const inside = t.slice(open.length, -close.length).trim();
      // "$a$ and $b$" is not one equation.
      if (!inside.includes(open)) return inside;
    }
  }
  return t;
}

/** The equation as Obsidian and other Markdown apps read it. */
export const markdownTex = (tex: string): string => `$$${/\n/.test(tex) ? `\n${tex}\n` : tex}$$`;
