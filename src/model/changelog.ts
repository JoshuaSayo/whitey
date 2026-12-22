/**
 * Release notes for Menu > Release notes, read from CHANGELOG.md (bundled with the
 * app, so they work offline). Pure: no DOM.
 */

export interface ReleaseNotes {
  version: string;
  items: string[];
}

/**
 * The "## x.y.z" sections of the changelog, newest first as written, each with its
 * "- " bullets. A bullet that wraps onto following indented lines is joined back up.
 * Sections without bullets and anything above the first section are left out.
 */
export function parseChangelog(md: string, limit = Infinity): ReleaseNotes[] {
  const out: ReleaseNotes[] = [];
  let cur: ReleaseNotes | null = null;
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const head = /^##\s+v?(\d+\.\d+\.\d+(?:-[\w.-]+)?)\b/.exec(line);
    if (head) {
      if (cur?.items.length) out.push(cur);
      if (out.length >= limit) return out;
      cur = { version: head[1], items: [] };
      continue;
    }
    if (!cur) continue;
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) cur.items.push(bullet[1].trim());
    else if (line.trim() && /^\s+/.test(line) && cur.items.length) cur.items[cur.items.length - 1] += ` ${line.trim()}`;
  }
  if (cur?.items.length && out.length < limit) out.push(cur);
  return out;
}
