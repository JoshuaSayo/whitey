import { isBoardFrame } from "./board-frames";
import { followTargets, isConnector } from "./connectors";
import { emptyBBox, isEmptyBBox, itemsBBox, translateItem, unionBBox } from "./geometry";
import { isPanel } from "./masks";
import { isIdea } from "./mindmap";
import { expandToGroups, replaceItems } from "./operations";
import { isHidden, type BBox, type Item } from "./types";

export type TidyMode = "left" | "center" | "right" | "row" | "column" | "grid";
type Unit = { members: Item[]; box: BBox; w: number; h: number };

const attached = (it: Item) => isConnector(it) && !!(it.connector.from || it.connector.to);

/** One connected set per group, panel or map, including groups that span containers.
 * Don't pull an unselected panel or map across the board via a child alone. */
function collectUnits(items: readonly Item[], selection: ReadonlySet<string>) {
  const selected = expandToGroups(items, selection);
  const byId = new Map(items.map(it => [it.id, it]));
  const neighbors = new Map<string, string[]>();
  const firstInGroup = new Map<string, string>();
  const pinned = new Set<string>();
  function bind(a: string, b: string) {
    if (!neighbors.has(a)) neighbors.set(a, []);
    if (!neighbors.has(b)) neighbors.set(b, []);
    neighbors.get(a)!.push(b);
    neighbors.get(b)!.push(a);
  }
  for (const it of items) {
    if (it.groupId) {
      const first = firstInGroup.get(it.groupId);
      if (first) bind(first, it.id);
      else firstInGroup.set(it.groupId, it.id);
    }
    if (it.panelId) {
      if (isPanel(byId.get(it.panelId))) bind(it.panelId, it.id);
      else pinned.add(it.id);
    }
    if (isIdea(it) && it.topic.parent) bind(it.topic.parent, it.id);
    const owner = isPanel(it) || (isIdea(it) && !it.topic.parent);
    if (it.locked || it.hidden || isBoardFrame(it) || (owner && !selected.has(it.id))) pinned.add(it.id);
    // followTargets also resolves locked links. Keep their anchors stationary.
    if (it.locked && isConnector(it)) {
      if (it.connector.from) pinned.add(it.connector.from);
      if (it.connector.to) pinned.add(it.connector.to);
    }
    if (it.locked && it.type === "text" && it.letter?.join) pinned.add(it.letter.join);
  }

  const units: Unit[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const start of items) {
    if (!selected.has(start.id) || seen.has(start.id)) continue;
    const ids = new Set([start.id]);
    const members: Item[] = [];
    for (const id of ids) {
      seen.add(id);
      const it = byId.get(id);
      if (!it) continue;
      members.push(it);
      for (const other of neighbors.get(id) ?? []) ids.add(other);
    }
    if (members.some(it => pinned.has(it.id))) {
      skipped++;
      continue;
    }
    // Measure the visible panel, not overflow clipped outside its border.
    const box = itemsBBox(members.filter(it =>
      !isHidden(it) && !attached(it) && (!it.panelId || it.bleed)));
    if (!isEmptyBBox(box)) units.push({ members, box, w: box.maxX - box.minX, h: box.maxY - box.minY });
  }
  return { units, skipped };
}

const byX = (a: Unit, b: Unit) => a.box.minX - b.box.minX || a.box.minY - b.box.minY;
const byY = (a: Unit, b: Unit) => a.box.minY - b.box.minY || a.box.minX - b.box.minX;

/** Plan once against a snapshot. Every preview starts from those same positions. */
export function planTidy(items: readonly Item[], selection: ReadonlySet<string>) {
  const { units, skipped } = collectUnits(items, selection);
  const count = units.length;
  const bounds = units.reduce((box, u) => unionBBox(box, u.box), emptyBBox());
  const ids = new Set(units.flatMap(u => u.members.map(it => it.id)));

  function arrange(mode: TidyMode, gap = 24, columns = Math.ceil(Math.sqrt(count))): readonly Item[] {
    if (count < 2) return items;
    const changes = new Map<string, Item>();
    function place(unit: Unit, x: number, y: number) {
      const dx = x - unit.box.minX, dy = y - unit.box.minY;
      if (Math.abs(dx) < 1e-8 && Math.abs(dy) < 1e-8) return;
      for (const it of unit.members) changes.set(it.id, translateItem(it, dx, dy));
    }

    if (mode === "left" || mode === "center" || mode === "right") {
      for (const unit of units) {
        const x = mode === "left" ? bounds.minX : mode === "right" ? bounds.maxX - unit.w
          : (bounds.minX + bounds.maxX - unit.w) / 2;
        place(unit, x, unit.box.minY);
      }
    } else {
      if (!Number.isFinite(gap) || gap < 0 || gap > 10000) return items;
      const cols = mode === "row" ? count : mode === "column" ? 1 : columns;
      if (!Number.isInteger(cols) || cols < 1 || cols > count) return items;
      const sorted = units.slice().sort(mode === "row" ? byX : byY);
      const rows: Unit[][] = [];
      const widths = new Array<number>(cols).fill(0);
      for (let i = 0; i < count; i += cols) {
        const row = sorted.slice(i, i + cols).sort(byX);
        rows.push(row);
        row.forEach((u, col) => { widths[col] = Math.max(widths[col], u.w); });
      }
      let y = bounds.minY;
      for (const row of rows) {
        const height = row.reduce((h, u) => Math.max(h, u.h), 0);
        let x = bounds.minX;
        row.forEach((u, col) => {
          place(u, x + (widths[col] - u.w) / 2, y + (height - u.h) / 2);
          x += widths[col] + gap;
        });
        y += height + gap;
      }
    }
    return changes.size ? followTargets(replaceItems(items, changes)) : items;
  }

  return { count, skipped, ids, arrange };
}
