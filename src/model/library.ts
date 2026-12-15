import { orderedFrames } from "./board-frames";
import { isVisibleSource, type Entry, type Source } from "./connected";
import { normalizeForFind } from "./find";
import type { TabList } from "./tabs";

export interface BoardLabel {
  star?: true;
  collection?: string;
}
export type Labels = Record<string, BoardLabel>;

export function collectionName(input: unknown) {
  return typeof input === "string" ? Array.from(input.replace(/\s+/g, " ").trim()).slice(0, 40).join("").trim() : "";
}

// Local preferences follow tab ids across renames, reordering and reopening.
// Never carry a board name, file path or a copy of its contents.
export function boardLabels(tabs: TabList, raw: unknown): Labels {
  const labels: Labels = {};
  if (!raw || typeof raw !== "object") return labels;
  for (const { id } of [...tabs.tabs, ...tabs.closed]) {
    if (!Object.hasOwn(raw, id)) continue;
    const v = (raw as Record<string, { star?: unknown; collection?: unknown }>)[id];
    if (!v || typeof v !== "object") continue;
    const collection = collectionName(v.collection);
    if (collection || v.star === true)
      labels[id] = { ...(v.star === true ? { star: true as const } : {}), ...(collection ? { collection } : {}) };
  }
  return labels;
}

export function boardRows(tabs: TabList, labels: Labels, query: string, starred: boolean, collection: string) {
  const q = normalizeForFind(query.trim());
  const seen = new Set<string>(),
    dupes = new Set<string>();
  for (const t of tabs.tabs) {
    if (seen.has(t.name)) dupes.add(t.name);
    seen.add(t.name);
  }
  return tabs.tabs
    .map((t, i) => ({
      ...t,
      ...(Object.hasOwn(labels, t.id) ? labels[t.id] : {}),
      title: t.name + (dupes.has(t.name) ? " · tab " + (i + 1) : ""),
    }))
    .filter(
      (t) =>
        (!starred || t.star) &&
        (!collection || t.collection === collection) &&
        (!q || normalizeForFind(t.title + " " + (t.collection ?? "")).includes(q)),
    )
    .sort((a, b) => Number(!!b.star) - Number(!!a.star));
}

export type Incoming = {
  board: string;
  name: string;
  target: string;
  kind: "spot" | "frame";
  place: string;
  entry: Entry;
};
export function places({ items, spots }: Source) {
  return new Map([
    ...orderedFrames(items).map((i) => ["frame:" + i.id, i.frame] as const),
    ...spots.map((s) => ["spot:" + s.id, s.name] as const),
  ]);
}

// No full text, paths or item arrays retained while scanning other tabs.
export function incoming(
  source: Source,
  board: string,
  name: string,
  active: string,
  targets: Map<string, string>,
): Incoming[] {
  const rows: Incoming[] = [];
  if (!targets.size) return rows;
  const frames = new Set(orderedFrames(source.items).map((f) => f.id));
  for (const it of source.items) {
    const j = it.jump;
    if (!j || (j.board ?? board) !== active || it.panelId || !isVisibleSource(it, frames)) continue;
    const target = j.kind + ":" + j.id,
      place = targets.get(target);
    if (place === undefined) continue;
    const text =
      it.type === "text" || it.type === "note"
        ? it.text
        : it.type === "shape"
          ? it.frame || it.label || it.connector?.label || "Shape"
          : it.type === "image"
            ? "Picture"
            : "Board item";
    const label = Array.from(text.slice(0, 240).replace(/\s+/g, " ").trim() || "Untitled")
      .slice(0, 120)
      .join("");
    rows.push({ board, name, kind: j.kind, place, target, entry: { kind: "label", id: it.id, label } });
  }
  return rows;
}
export function filterIncoming(rows: readonly Incoming[], query: string) {
  const q = normalizeForFind(query.trim());
  return rows.filter((r) => !q || normalizeForFind([r.name, r.place, r.entry.label].join(" ")).includes(q));
}
