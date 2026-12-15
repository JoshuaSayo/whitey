import type { Item } from "./types";

// Never reinterpret a cross-board link as a same-named local destination.
// Preserve identity across frames of an unchanged recording.
const stripped = new WeakMap<Item, Item>();
export function portableItem(item: Item): Item {
  if (!item.jump?.board) return item;
  const cached = stripped.get(item);
  if (cached) return cached;
  const { jump: _local, ...safe } = item;
  stripped.set(item, safe);
  return safe;
}
