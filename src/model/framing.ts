import type { BBox, View } from "./types";

// Unlike the editor zoom, an overview must also fit exceptionally large boards.
export function frameView(box: BBox, w: number, h: number, margin: number): View {
  const bw = Math.max(1, box.maxX - box.minX), bh = Math.max(1, box.maxY - box.minY);
  const zoom = Math.min((w - margin * 2) / bw, (h - margin * 2) / bh);
  return { x: (box.minX + box.maxX - w / zoom) / 2, y: (box.minY + box.maxY - h / zoom) / 2, zoom };
}
