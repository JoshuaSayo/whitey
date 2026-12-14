import { isIdea, newIdea, topicIndex, type Idea } from "./mindmap";
import type { Item } from "./types";

type Row = { text: string; parent: number };
const marker = /^(?:[-*+•]|\d+[.)])\s+/;
export const looksLikeOutline = (text: string) =>
  /\n/.test(text.trim()) && (marker.test(text.trimStart()) || /\n[ \t]+\S/.test(text) || /\n(?:[-*+•]|\d+[.)])\s+/.test(text));

/** Handle tabs, Markdown bullets, numbered lists and mixed indentation widths.
 * All limits fail before editing the board. Never truncate the user's paste. */
export function outlineRows(text: string): Row[] {
  if (text.length > 100_000) throw new Error("Try a shorter outline, up to 100,000 characters.");
  const rows: Row[] = [];
  const stack: { indent: number; index: number }[] = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.trim()) continue;
    const indent = line.match(/^[ \t]*/)![0].replace(/\t/g, "    ").length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    if (stack.length >= 32 || rows.length >= 500) throw new Error("Try up to 500 ideas and 32 levels at a time.");
    const parent = stack[stack.length - 1]?.index ?? -1;
    stack.push({ indent, index: rows.length });
    rows.push({ text: line.trim().replace(marker, ""), parent });
  }
  if (!rows.length) throw new Error("Type or paste an outline first.");
  return rows;
}

export function asOutline(items: readonly Item[], start: Idea): string {
  const { children } = topicIndex(items);
  const stack = [{ idea: start, depth: 0 }];
  const lines = [];
  while (stack.length) {
    const { idea, depth } = stack.pop()!;
    lines.push("  ".repeat(Math.min(depth, 256)) + "- " + (idea.text.trim().replace(/\s*\r?\n\s*/g, " ") || "Untitled"));
    const next = children.get(idea.id) ?? [];
    for (let i = next.length - 1; i >= 0; i--) stack.push({ idea: next[i], depth: depth + 1 });
  }
  return lines.join("\n");
}

/** First top-level line becomes the title only on a blank topic with one top-level line.
 * Existing titles and children are always preserved. */
export function importOutline(items: readonly Item[], start: Idea, text: string, palette: string[]): Item[] {
  const rows = outlineRows(text);
  const { children } = topicIndex(items);
  const existing = children.get(start.id) ?? [];
  const useTitle = !start.text.trim() && rows.filter(r => r.parent < 0).length === 1;
  const target = { ...start, text: useTitle ? rows[0].text : start.text || "Main idea",
    topic: { ...start.topic, folded: undefined } };
  const output = items.map(i => i.id === start.id ? target : i);
  const nextOrder = new Map<string, number>([[target.id, (existing.at(-1)?.topic.order ?? -1) + 1]]);
  const nodes: Idea[] = [];
  for (const row of rows) {
    if (useTitle && !nodes.length) {
      nodes.push(target);
      continue;
    }
    const parent = nodes[row.parent] ?? target;
    const order = nextOrder.get(parent.id) ?? 0;
    const added = { ...newIdea(parent, order, palette, order), text: row.text };
    nextOrder.set(parent.id, order + 1);
    nodes.push(added);
    output.push(added);
  }
  return output;
}

export function insertIdea(items: readonly Item[], current: Idea, sibling: boolean, palette: string[]) {
  const { topics, children } = topicIndex(items);
  const parent = sibling && current.topic.parent ? topics.get(current.topic.parent)! : current;
  const list = children.get(parent.id) ?? [];
  const at = parent.id === current.id ? list.length : list.findIndex(n => n.id === current.id) + 1;
  const added = newIdea(parent, at, palette, list.length);
  const order = new Map(list.map((n, i) => [n.id, i >= at ? i + 1 : i]));
  const next = items.map(i => {
    if (!isIdea(i)) return i;
    if (i.id === parent.id && i.topic.folded) return { ...i, topic: { ...i.topic, folded: undefined } };
    const pos = order.get(i.id);
    return pos === undefined || pos === i.topic.order ? i : { ...i, topic: { ...i.topic, order: pos } };
  });
  return { added, items: [...next, added] };
}
