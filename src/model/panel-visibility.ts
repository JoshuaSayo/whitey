import { brushReach } from "./brushes";
import { bboxIntersects, distToSegmentSq, itemBBox, pointInPolygon, rotatePoint, samplePoints } from "./geometry";
import { insidePanel, panelBox } from "./masks";
import type { Item, Panel, Vec } from "./types";

function rectangle(x: number, y: number, w: number, h: number) {
  return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
}

// Both the item's footprint and a straight-edged panel are convex. A separating
// edge can belong to either polygon, including when the two cross in a thin strip.
function separated(a: Vec[], b: Vec[]) {
  return a.some((p, i) => {
    const q = a[(i + 1) % a.length];
    if (p.x === q.x && p.y === q.y) return false;
    const project = (v: Vec) => (v.x - p.x) * (q.y - p.y) - (v.y - p.y) * (q.x - p.x);
    const x = a.map(project), y = b.map(project);
    return Math.max(...x) <= Math.min(...y) || Math.max(...y) <= Math.min(...x);
  });
}

/** Exclude wholly masked bounds, including pictures in corners of a shaped panel.
 * A partially visible item remains editable and carries its entire original asset. */
export function overlapsPanel(item: Item, panel: Panel) {
  const b = itemBBox(item);
  if (!bboxIntersects(b, itemBBox(panel))) return false;
  if (item.type === "stroke") {
    const pts = item.points, r = item.width * (0.5 + brushReach(item.brush)) + 1;
    if (insidePanel(panel, { x: pts[0], y: pts[1] })) return true;
    // Ink may cross a mask even if neither sample lies inside it.
    for (let i = 3; i < pts.length; i += 3) {
      const x = pts[i - 3], y = pts[i - 2], dx = pts[i] - x, dy = pts[i + 1] - y;
      const a = Math.atan2(dy, dx);
      const strip = rectangle(x - r, y - r, Math.hypot(dx, dy) + 2 * r, 2 * r);
      if (intersectsPanel(panel, strip.map(p => rotatePoint(p.x, p.y, x, y, a)))) return true;
    }
    if (pts.length > 3) return false;
  }
  if (item.type === "image" && item.crop?.kind === "circle") {
    // Circumscribe the source ellipse so a thin visible sliver is never cut away.
    const cx = item.x + item.w / 2, cy = item.y + item.h / 2;
    const sides = 32, radius = .5 / Math.cos(Math.PI / sides);
    return intersectsPanel(panel, Array.from({ length: sides }, (_, i) => {
      const a = (2 * i + 1) * Math.PI / sides;
      return rotatePoint(cx + item.w * radius * Math.cos(a), cy + item.h * radius * Math.sin(a), cx, cy, item.rot ?? 0);
    }));
  }
  const corners = item.type === "image" || item.type === "note" || item.type === "table" || item.type === "link"
    ? samplePoints(item).slice(0, 4)
    : rectangle(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
  return intersectsPanel(panel, corners);
}

function intersectsPanel(panel: Panel, corners: Vec[]) {
  const { x, y, w, h } = panelBox(panel);
  if (!w || !h) return false;
  const bounds = corners.map(p => rotatePoint(p.x, p.y, x + w / 2, y + h / 2, -(panel.rot ?? 0)));
  const intersects = (poly: Vec[]) => !separated(poly, bounds) && !separated(bounds, poly);
  function ellipse(cx: number, cy: number, rx: number, ry: number) {
    // In unit-circle space either the box surrounds the center or one edge enters the disk.
    const pts = bounds.map(p => ({ x: (p.x - cx) / rx, y: (p.y - cy) / ry }));
    return pointInPolygon(0, 0, pts.flatMap(p => [p.x, p.y])) ||
      pts.some((p, i) => distToSegmentSq({ x: 0, y: 0 }, p, pts[(i + 1) % pts.length]) < 1);
  }
  if (panel.kind === "ellipse") return ellipse(x + w / 2, y + h / 2, w / 2, h / 2);
  if (panel.panel.outline) return intersects(panel.panel.outline.map(v => ({
    x: panel.x1 + v.x * (panel.x2 - panel.x1), y: panel.y1 + v.y * (panel.y2 - panel.y1),
  })));
  const r = Math.min(w / 2, h / 2, panel.panel.radius);
  if (!r) return intersects(rectangle(x, y, w, h));
  if (w > 2 * r && intersects(rectangle(x + r, y, w - 2 * r, h))) return true;
  if (h > 2 * r && intersects(rectangle(x, y + r, w, h - 2 * r))) return true;
  return [x + r, x + w - r].some(cx => [y + r, y + h - r].some(cy => ellipse(cx, cy, r, r)));
}
