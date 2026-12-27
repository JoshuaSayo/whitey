// Words the device's handwriting reader got wrong and she corrected: which words of a line were
// changed, and using that on the next line it reads. Pure.

/** What was read, in small letters without punctuation around the words, and what it should have been. */
export interface Correction { readonly read: string; readonly right: string }

/** The newest corrections that are kept. */
const MAX = 500;
/** More words than this in a row were rewritten, not misread. */
const MAX_WORDS = 3;
/** Shorter readings are mostly ordinary words such as "to": the correction is only offered. */
const MIN_FILL = 4;

const words = (line: string) => line.split(/\s+/).filter(Boolean);
/** A word and the punctuation around it. */
const parts = (word: string) => /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su.exec(word)!.slice(1);
const bare = (text: string) => words(text).map((w) => parts(w)[1]).join(" ").trim();
const plain = (text: string) => bare(text.normalize("NFC")).toLowerCase();

/** How many letters have to be added, left out or changed to get from one to the other. */
function edits(a: string, b: string): number {
  const x = [...a], y = [...b];
  let row = y.map((_c, j) => j + 1);
  x.forEach((c, i) => {
    let corner = i, left = i + 1;
    row = y.map((d, j) => {
      const next = Math.min(left + 1, row[j] + 1, corner + (c === d ? 0 : 1));
      corner = row[j];
      return (left = next);
    });
  });
  return row.at(-1) ?? x.length;
}

/** The parts of a line that were changed, each with what it became. */
function changes(read: string[], right: string[]): [string, string][] {
  let from = 0, end = 0;
  const same = (i: number, j: number) => plain(read[i]) === plain(right[j]);
  while (from < read.length && from < right.length && same(from, from)) from++;
  while (end < read.length - from && end < right.length - from && same(read.length - 1 - end, right.length - 1 - end)) end++;
  const a = read.slice(from, read.length - end), b = right.slice(from, right.length - end);
  if (a.length === b.length) return a.map((w, i) => [w, b[i]]);
  return a.length && b.length && Math.max(a.length, b.length) <= MAX_WORDS ? [[a.join(" "), b.join(" ")]] : [];
}

/** Whether these words are somewhere in a line. */
const has = (line: string, read: string) => ` ${plain(line)} `.includes(` ${read} `);

/**
 * The corrections after she approved `text` for a line that was read as `read`. The newest one for a
 * reading wins, and one whose reading was right this time is forgotten.
 */
export function remember(known: readonly Correction[], read: string, text: string): readonly Correction[] {
  const fresh = changes(words(read), words(text)).flatMap(([a, b]) => {
    const from = plain(a), right = bare(b), to = plain(b);
    // Capitals and punctuation are taste, and very different words are a new thought.
    const most = Math.max(from.length, to.length) / (words(from).length === words(to).length ? 2 : 3);
    return from && to && from !== to && edits(from, to) <= most ? [{ read: from, right }] : [];
  });
  const old = known.filter((c) => !fresh.some((f) => f.read === c.read) && !(has(read, c.read) && has(text, c.read)));
  return fresh.length || old.length < known.length ? [...fresh, ...old].slice(0, MAX) : known;
}

/** A letter or two off, in words long enough for that to mean something. */
function alike(a: string, b: string): boolean {
  const short = Math.min(a.length, b.length);
  return short >= 4 && words(a).length === words(b).length && edits(a, b) <= (short >= 7 ? 2 : 1);
}

/**
 * A line's readings, most likely first, with what she corrected before. The same misreading is filled
 * in and what was read becomes a choice. For a similar one the corrected word is a choice.
 */
export function withCorrections(known: readonly Correction[], guesses: readonly string[]): string[] {
  if (!known.length || !guesses.length) return [...guesses];
  const line = words(guesses[0]);
  interface Change { at: number; n: number; right: string }
  const fills: Change[] = [], offers: Change[] = [];
  const free = (at: number, n: number) => fills.every((f) => at + n <= f.at || at >= f.at + f.n);
  // Longer readings first: "ma ria" before "ria".
  const each = (run: (at: number, n: number, text: string) => void) => {
    for (let n = MAX_WORDS; n > 0; n--) for (let at = 0; at + n <= line.length; at++) if (free(at, n)) run(at, n, plain(line.slice(at, at + n).join(" ")));
  };
  each((at, n, text) => {
    const hit = text.length >= MIN_FILL && known.find((c) => c.read === text);
    if (hit) fills.push({ at, n, right: hit.right });
  });
  each((at, n, text) => {
    for (const c of known) {
      const right = plain(c.right);
      if (right !== text && (c.read === text || alike(text, c.read) || alike(text, right))) offers.push({ at, n, right: c.right });
    }
  });
  const put = (changes: readonly Change[]) => line.flatMap((word, i) => {
    const c = changes.find((c) => i >= c.at && i < c.at + c.n);
    if (!c) return [word];
    return i > c.at ? [] : [parts(word)[0] + c.right + parts(line[c.at + c.n - 1])[2]];
  }).join(" ");
  // The other guesses of the reader stay in reach: only a few choices are shown.
  return [...new Set([
    ...(fills.length ? [put(fills)] : []), guesses[0], ...offers.slice(0, 2).map((o) => put([...fills, o])), ...guesses.slice(1),
  ])];
}
