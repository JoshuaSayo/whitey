import { withCellInk } from "./pen-cells";
import { frameState, isHidden, type Crop, type ImageItem, type Item, type Panel, type PanelStyle, type Vec } from "./types";

export const fullCrop = (): Crop => ({ kind: "box", x: 0, y: 0, w: 1, h: 1 });
export const isPanel = (it?: Item): it is Panel => it?.type === "shape" && !!it.panel;

export function cleanCrop(raw: any): Crop | undefined {
  if (!raw || !["box", "circle", "free"].includes(raw.kind)) return;
  const { kind, x, y, w, h, path } = raw;
  if (
    ![x, y, w, h].every(Number.isFinite) ||
    x < 0 ||
    y < 0 ||
    w < 0.0001 ||
    h < 0.0001 ||
    x + w > 1.000001 ||
    y + h > 1.000001
  )
    return;
  if (kind !== "free") return { kind, x, y, w, h };
  if (
    !Array.isArray(path) ||
    path.length < 6 ||
    path.length > 4096 ||
    path.length % 2 ||
    !path.every((v: number) => Number.isFinite(v) && v >= 0 && v <= 1)
  )
    return;
  return { kind, x, y, w, h, path: path.slice() };
}

export function cleanPanel(raw: any): PanelStyle | undefined {
  if (!Number.isFinite(raw?.radius) || raw.radius < 0 || raw.radius > 10000) return;
  const name=typeof raw.name==="string" && raw.name.trim() ? {name:raw.name.trim().slice(0,64)} : {};
  if (raw.outline === undefined) return { radius: raw.radius,...name };
  const pts: Vec[] = raw.outline;
  if (
    !Array.isArray(pts) ||
    pts.length < 3 ||
    pts.length > 64 ||
    !pts.every((p) => p && [p.x, p.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1))
  )
    return;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    let area = 0;
    for (const c of pts) {
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (cross < -1e-8) return;
      area = Math.max(area, cross);
    }
    if (area < 1e-10) return;
  }
  return { radius: 0, ...name, outline: pts.map(({ x, y }) => ({ x, y })) };
}

/** Keep the original image fixed on the board when changing its visible region. */
export function recrop(im: ImageItem, crop?: Crop): ImageItem {
  const old = im.crop ?? fullCrop(),
    next = crop ?? fullCrop();
  const w = im.w / old.w,
    h = im.h / old.h;
  const dx = (next.x - old.x + (next.w - old.w) / 2) * w * (im.flipX ? -1 : 1);
  const dy = (next.y - old.y + (next.h - old.h) / 2) * h * (im.flipY ? -1 : 1);
  const c = Math.cos(im.rot ?? 0),
    s = Math.sin(im.rot ?? 0);
  return {
    ...im,
    crop,
    w: w * next.w,
    h: h * next.h,
    x: im.x + (im.w - w * next.w) / 2 + c * dx - s * dy,
    y: im.y + (im.h - h * next.h) / 2 + s * dx + c * dy,
  };
}

export function inCrop(im: ImageItem, p: Vec): boolean {
  const crop = im.crop;
  if (!crop || crop.kind === "box") return true;
  let x = (p.x - im.x) / im.w,
    y = (p.y - im.y) / im.h;
  if (im.flipX) x = 1 - x;
  if (im.flipY) y = 1 - y;
  if (crop.kind === "circle") return Math.hypot(x - 0.5, y - 0.5) <= 0.5;
  const a = crop.path!;
  let inside = false;
  for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) {
    if (a[i + 1] > y !== a[j + 1] > y && x < ((a[j] - a[i]) * (y - a[i + 1])) / (a[j + 1] - a[i + 1]) + a[i])
      inside = !inside;
  }
  return inside;
}

export function panelBox(p: Panel) {
  return { x: Math.min(p.x1, p.x2), y: Math.min(p.y1, p.y2), w: Math.abs(p.x2 - p.x1), h: Math.abs(p.y2 - p.y1) };
}

export function insidePanel(panel: Panel, point: Vec, pad = 0): boolean {
  const { x, y, w, h } = panelBox(panel);
  if (!w || !h || Math.min(w, h) + 2 * pad <= 0) return false;
  const c = Math.cos(panel.rot ?? 0),
    s = Math.sin(panel.rot ?? 0);
  const dx = point.x - x - w / 2,
    dy = point.y - y - h / 2;
  const u = c * dx + s * dy,
    v = c * dy - s * dx;
  if (panel.kind === "ellipse") return Math.hypot(u / (w / 2 + pad), v / (h / 2 + pad)) <= 1;
  const pts = panel.panel.outline;
  if (pts) {
    const px = w / 2 + (panel.x1 > panel.x2 ? -u : u);
    const py = h / 2 + (panel.y1 > panel.y2 ? -v : v);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length];
      const ex = (b.x - a.x) * w,
        ey = (b.y - a.y) * h;
      if (ex * (py - a.y * h) - ey * (px - a.x * w) < -pad * Math.hypot(ex, ey) - 1e-8) return false;
    }
    return true;
  }
  const r = Math.max(0, Math.min(w / 2, h / 2, panel.panel.radius) + pad);
  const a = Math.abs(u) - w / 2 - pad,
    b = Math.abs(v) - h / 2 - pad;
  return a <= 0 && b <= 0 && Math.hypot(Math.max(0, a + r), Math.max(0, b + r)) <= r;
}

export function withinMask(item: Item, point: Vec): boolean {
  if (!item.panelId) return true;
  const panel = item[frameState];
  return !!panel && !isHidden(panel) && (!!item.bleed || insidePanel(panel, point));
}

export function resolvePanels(items: readonly Item[]): readonly Item[] {
  if (!items.some((i) => i.panelId || i[frameState])) return items;
  const panels = new Map(items.filter(isPanel).map((p) => [p.id, p]));
  let changed = false;
  const result = items.map((it) => {
    const parent = it.panelId && !isPanel(it) ? panels.get(it.panelId) : undefined;
    if (it[frameState] === parent) return it;
    changed = true;
    return { ...it, [frameState]: parent };
  });
  return changed ? result : items;
}

export function bindPanel<T extends Item>(it: T, panel?: Panel): T {
  return { ...it, panelId: panel?.id, [frameState]: panel, bleed: undefined };
}

export function captureInPanel<T extends Item>(items: readonly Item[], it: T, at: Vec): T {
  if (it.panelId || isPanel(it) || (it.type === "shape" && it.connector) || (it.type === "note" && it.topic)) return it;
  for (let i = items.length - 1; i >= 0; i--) {
    const p = items[i];
    if (isPanel(p) && !isHidden(p) && !p.locked && insidePanel(p, at)) return bindPanel(it, p);
  }
  return it;
}

/** Moving or copying a panel includes the art, and a table the ink on its cells. They remain selectable independently. */
export function withContents(items: readonly Item[], ids: ReadonlySet<string>): Set<string> {
  const out = new Set(ids);
  for (const it of items) if (it.panelId && ids.has(it.panelId)) out.add(it.id);
  return withCellInk(items, out);
}
