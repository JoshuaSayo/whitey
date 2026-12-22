import { bboxIntersects, isEmptyBBox } from "./geometry";
import type { BBox, Vec } from "./types";

/** Find a center in the visible world, leaving the original artwork undisturbed. */
export function suggestPlacement(bounds: BBox, occupied: readonly BBox[], visible: BBox): Vec | null {
  const w = (bounds.maxX - bounds.minX) / 2, h = (bounds.maxY - bounds.minY) / 2;
  const left = visible.minX + w, right = visible.maxX - w;
  const top = visible.minY + h, bottom = visible.maxY - h;
  if (isEmptyBBox(bounds) || left > right || top > bottom || ![left, right, top, bottom].every(Number.isFinite)) return null;
  const cx = (left + right) / 2, cy = (top + bottom) / 2;
  const boxes = occupied.filter(b => bboxIntersects(visible, b)).sort((a, b) => a.minX - b.minX);
  const size = Math.min(visible.maxX - visible.minX, visible.maxY - visible.minY);

  // The center can't enter the boxes expanded by half the size of the copy.
  // Try a comfortable gap first, then allow a tight fit before asking the user.
  for (const gap of [size * 0.02, Math.max(1e-6, size * 1e-7)]) {
    const dx = w + gap, dy = h + gap;
    const rows = new Set([cy, top, bottom]);
    for (const b of boxes) {
      if (b.minY - dy > top) rows.add(b.minY - dy);
      if (b.maxY + dy < bottom) rows.add(b.maxY + dy);
      if (rows.size > 512) {
        // Bound repeated scans when ink creates hundreds of distinct edges.
        // Sample the full height, still checking every horizontal gap.
        rows.clear();
        for (let i = 0; i <= 256; i++) rows.add(top + (bottom - top) * i / 256);
        break;
      }
    }
    let best: Vec | null = null, distance = Infinity;
    for (const y of [...rows].sort((a, b) => Math.abs(a - cy) - Math.abs(b - cy))) {
      if (Math.abs(y - cy) >= distance) break;
      if (y < top || y > bottom) continue;
      let start = left;
      function offer(end: number) {
        if (start > end) return;
        const x = Math.max(start, Math.min(cx, end));
        const d = Math.hypot(x - cx, y - cy);
        if (d < distance) {
          best = { x, y };
          distance = d;
        }
      }
      for (const b of boxes) {
        if (y <= b.minY - dy || y >= b.maxY + dy) continue;
        offer(Math.min(right, b.minX - dx));
        start = Math.max(start, b.maxX + dx);
        if (start > right || start >= cx + distance) break;
      }
      offer(right);
    }
    if (best) return best;
  }
  return null;
}
