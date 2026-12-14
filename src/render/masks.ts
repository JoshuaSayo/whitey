import { panelBox } from "../model/masks";
import type { Crop, Panel } from "../model/types";

export function cropPath(crop: Crop, x: number, y: number, w: number, h: number) {
  const path = new Path2D();
  if (crop.kind === "circle") path.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (crop.kind === "free") {
    const pts = crop.path!;
    for (let i = 0; i < pts.length; i += 2) path.lineTo(x + pts[i] * w, y + pts[i + 1] * h);
    path.closePath();
  } else path.rect(x, y, w, h);
  return path;
}

export function panelPath(p: Panel) {
  const { x, y, w, h } = panelBox(p);
  const path = new Path2D();
  if (p.kind === "ellipse") path.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (p.panel.outline) {
    for (const v of p.panel.outline) path.lineTo(p.x1 + v.x * (p.x2 - p.x1), p.y1 + v.y * (p.y2 - p.y1));
    path.closePath();
  } else path.roundRect(x, y, w, h, Math.min(p.panel.radius, w / 2, h / 2));
  return path;
}

export function clipPanel(ctx: CanvasRenderingContext2D, p: Panel) {
  const before = ctx.getTransform();
  if (p.rot) {
    const x = (p.x1 + p.x2) / 2,
      y = (p.y1 + p.y2) / 2;
    ctx.translate(x, y);
    ctx.rotate(p.rot);
    ctx.translate(-x, -y);
  }
  ctx.clip(panelPath(p));
  ctx.setTransform(before);
}
