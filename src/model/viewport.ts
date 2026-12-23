import { bboxIntersects } from "./geometry";
import { inkedBBox } from "./hand-drawn";
import { isHidden, type BBox, type Item } from "./types";

// Index only a stable scene. A drag can replace the array on every frame.
const TILE = 512;
function cells(b: BBox) {
  const x = Math.floor(b.minX / TILE), y = Math.floor(b.minY / TILE);
  const right = Math.floor(b.maxX / TILE), bottom = Math.floor(b.maxY / TILE);
  const count = [x, y, right, bottom].every(Number.isSafeInteger) && right >= x && bottom >= y
    ? (right - x + 1) * (bottom - y + 1) : Infinity;
  return { x, y, right, bottom, count };
}

class Tiles {
  private readonly rows = new Map<number, Map<number, number[]>>();
  private readonly wide: number[] = [];

  constructor(items: readonly Item[]) {
    items.forEach((item, index) => {
      if (isHidden(item)) return;
      const tile = cells(inkedBBox(item));
      if (tile.count > 36) { this.wide.push(index); return; }
      for (let y = tile.y; y <= tile.bottom; y++) {
        let row = this.rows.get(y);
        if (!row) this.rows.set(y, row = new Map());
        for (let x = tile.x; x <= tile.right; x++) {
          let bin = row.get(x);
          if (!bin) row.set(x, bin = []);
          bin.push(index);
        }
      }
    });
  }

  candidates(view: BBox, total: number) {
    const tile = cells(view);
    // At fit-to-board zoom a single pass is cheaper than merging crowded cells.
    if (tile.count > 256) return null;
    const indices = new Set(this.wide);
    for (let y = tile.y; y <= tile.bottom; y++) {
      const row = this.rows.get(y);
      if (!row) continue;
      for (let x = tile.x; x <= tile.right; x++) {
        const bin = row.get(x);
        if (!bin) continue;
        if (bin.length > total / 3) return null;
        for (const i of bin) indices.add(i);
        if (indices.size > total / 3) return null;
      }
    }
    return [...indices].sort((a, b) => a - b);
  }
}

export class ViewportIndex {
  private scene?: readonly Item[];
  private tiles?: Tiles;

  visible(items: readonly Item[], view: BBox): Item[] {
    if (this.scene !== items) {
      this.scene = items;
      this.tiles = undefined;
    } else if (items.length >= 512) this.tiles ??= new Tiles(items);
    const candidates = this.tiles?.candidates(view, items.length);
    const visible = (item: Item) => !isHidden(item) && bboxIntersects(inkedBBox(item), view);
    if (!candidates) return items.filter(visible);
    const result: Item[] = [];
    for (const i of candidates) if (visible(items[i])) result.push(items[i]);
    return result;
  }
}
