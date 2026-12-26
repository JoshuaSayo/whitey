/**
 * Her toolbar: which buttons show, in what order, and where the toolbar sits.
 * On phones the tools live in a slim dock along the bottom that holds up to five
 * she picks; the rest wait under More. Only her changes are saved (settings.toolbar),
 * and anything old or broken falls back to the default. Pure: no DOM.
 */

export type ToolbarPos = "top" | "bottom" | "left" | "right";
export type ToolbarSection = "board" | "tools" | "colors" | "history" | "app";

export interface ToolbarItemInfo {
  id: string;
  label: string;
  section: ToolbarSection;
  /** False for the Menu button: it can't be hidden, so Preferences is always one tap away. */
  hideable: boolean;
}

/** Every button the toolbar can hold, in the default order. */
export const TOOLBAR_ITEMS: readonly ToolbarItemInfo[] = [
  { id: "background", label: "Board background", section: "board", hideable: true },
  { id: "pen", label: "Pen", section: "tools", hideable: true },
  { id: "highlighter", label: "Highlighter", section: "tools", hideable: true },
  { id: "eraser", label: "Eraser", section: "tools", hideable: true },
  { id: "fill", label: "Fill bucket", section: "tools", hideable: true },
  { id: "smudge", label: "Smudge", section: "tools", hideable: true },
  { id: "lasso", label: "Lasso select", section: "tools", hideable: true },
  { id: "hand", label: "Hand (move around)", section: "tools", hideable: true },
  { id: "shape", label: "Shapes", section: "tools", hideable: true },
  { id: "note", label: "Sticky note", section: "tools", hideable: true },
  { id: "text", label: "Text", section: "tools", hideable: true },
  { id: "picture", label: "Picture", section: "tools", hideable: true },
  { id: "colors", label: "Colors and sizes", section: "colors", hideable: true },
  { id: "undo", label: "Undo", section: "history", hideable: true },
  { id: "redo", label: "Redo", section: "history", hideable: true },
  { id: "fit", label: "Fit everything in view", section: "history", hideable: true },
  { id: "pin", label: "Keep on top", section: "app", hideable: true },
  { id: "find", label: "Find", section: "app", hideable: true },
  { id: "minimap", label: "Mini-map", section: "app", hideable: true },
  { id: "spots", label: "Spots", section: "app", hideable: true },
  { id: "layers", label: "Layers", section: "app", hideable: true },
  { id: "help", label: "Help", section: "app", hideable: true },
  { id: "menu", label: "Menu", section: "app", hideable: false },
];

export const TOOLBAR_IDS = TOOLBAR_ITEMS.map((i) => i.id);
const INFO = new Map(TOOLBAR_ITEMS.map((i) => [i.id, i]));

export const itemInfo = (id: string): ToolbarItemInfo | undefined => INFO.get(id);
export const sectionOf = (id: string): ToolbarSection | undefined => INFO.get(id)?.section;

export const TOOLBAR_POSITIONS: { id: ToolbarPos; label: string }[] = [
  { id: "top", label: "Top" },
  { id: "bottom", label: "Bottom" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
];

/** What the phone dock can hold: the tools and the background, plus "+ Add" (notes, text, shapes and pictures as big tiles). */
export const DOCK_CHOICES: { id: string; label: string }[] = [
  ...TOOLBAR_ITEMS.filter((i) => i.section === "tools" || i.section === "board").map(({ id, label }) => ({ id, label })),
  { id: "add", label: "+ Add" },
];
export const DOCK_MAX = 5;
export const DEFAULT_DOCK: readonly string[] = ["pen", "highlighter", "eraser", "lasso", "add"];

export interface ToolbarLayout {
  pos: ToolbarPos;
  /** Every item id once, in her order. */
  order: string[];
  /** Items she hid (never the Menu). */
  hidden: string[];
  /** The phone dock, 1 to 5 of DOCK_CHOICES, in order. */
  dock: string[];
  /** Phones: the toolbars fade while she draws. */
  fade: boolean;
}

export const defaultToolbar = (): ToolbarLayout => ({
  pos: "top",
  order: [...TOOLBAR_IDS],
  hidden: [],
  dock: [...DEFAULT_DOCK],
  fade: true,
});

const isPos = (v: unknown): v is ToolbarPos => TOOLBAR_POSITIONS.some((p) => p.id === v);

/**
 * Her order with anything unknown or repeated dropped, and any button she has
 * never seen (added in a later version) put back next to its default neighbor.
 */
export function sanitizeOrder(raw: unknown): string[] {
  const order: string[] = [];
  if (Array.isArray(raw)) for (const id of raw) if (typeof id === "string" && INFO.has(id) && !order.includes(id)) order.push(id);
  TOOLBAR_IDS.forEach((id, i) => {
    if (order.includes(id)) return;
    // after the nearest earlier default item that is already placed, else at the front
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const k = order.indexOf(TOOLBAR_IDS[j]);
      if (k >= 0) {
        at = k + 1;
        break;
      }
    }
    order.splice(at, 0, id);
  });
  return order;
}

export function sanitizeDock(raw: unknown): string[] {
  const ok = new Set(DOCK_CHOICES.map((c) => c.id));
  const dock: string[] = [];
  if (Array.isArray(raw)) for (const id of raw) if (typeof id === "string" && ok.has(id) && !dock.includes(id) && dock.length < DOCK_MAX) dock.push(id);
  return dock.length ? dock : [...DEFAULT_DOCK];
}

export function sanitizeToolbar(raw: unknown): ToolbarLayout {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const hidden: string[] = [];
  if (Array.isArray(r.hidden))
    for (const id of r.hidden) if (typeof id === "string" && INFO.get(id)?.hideable && !hidden.includes(id)) hidden.push(id);
  return {
    pos: isPos(r.pos) ? r.pos : "top",
    order: sanitizeOrder(r.order),
    hidden,
    dock: sanitizeDock(r.dock),
    fade: typeof r.fade === "boolean" ? r.fade : true,
  };
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Only what differs from the default, for settings.json; undefined when nothing does. */
export function toolbarSettings(t: ToolbarLayout): Record<string, unknown> | undefined {
  const d = defaultToolbar();
  const out: Record<string, unknown> = {};
  if (t.pos !== d.pos) out.pos = t.pos;
  if (!same(t.order, d.order)) out.order = [...t.order];
  if (t.hidden.length) out.hidden = [...t.hidden];
  if (!same(t.dock, d.dock)) out.dock = [...t.dock];
  if (t.fade !== d.fade) out.fade = t.fade;
  return Object.keys(out).length ? out : undefined;
}

export const isDefaultToolbar = (t: ToolbarLayout): boolean => toolbarSettings(t) === undefined;

/** Move one item to a new place in the order (index counted in the list without it). */
export function moveItem(order: readonly string[], id: string, to: number): string[] {
  const rest = order.filter((x) => x !== id);
  if (rest.length === order.length) return [...order];
  const at = Math.max(0, Math.min(rest.length, Math.round(to)));
  rest.splice(at, 0, id);
  return rest;
}

/** Move one item a step toward the start (-1) or the end (+1). */
export function nudgeItem(order: readonly string[], id: string, step: -1 | 1): string[] {
  const i = order.indexOf(id);
  if (i < 0) return [...order];
  return moveItem(order, id, i + step);
}

export function setHidden(t: ToolbarLayout, id: string, hide: boolean): ToolbarLayout {
  if (!INFO.get(id)?.hideable) return t;
  const hidden = t.hidden.filter((x) => x !== id);
  if (hide) hidden.push(id);
  return { ...t, hidden };
}

/** Put a tool in the phone dock or take it out. The dock keeps at least one and at most five. */
export function setInDock(dock: readonly string[], id: string, on: boolean): { dock: string[]; full?: true } {
  if (!DOCK_CHOICES.some((c) => c.id === id)) return { dock: [...dock] };
  if (!on) return { dock: dock.length > 1 ? dock.filter((x) => x !== id) : [...dock] };
  if (dock.includes(id)) return { dock: [...dock] };
  if (dock.length >= DOCK_MAX) return { dock: [...dock], full: true };
  return { dock: [...dock, id] };
}

/**
 * The visible run of the desktop toolbar: items in her order, without hidden ones
 * (unless she is customizing), with a "sep" wherever the kind of button changes.
 */
export function toolbarRun(t: ToolbarLayout, opts: { customizing?: boolean; skip?: readonly string[] } = {}): string[] {
  const out: string[] = [];
  let last: ToolbarSection | undefined;
  for (const id of t.order) {
    if (opts.skip?.includes(id)) continue;
    if (!opts.customizing && t.hidden.includes(id)) continue;
    const s = sectionOf(id);
    if (last && s !== last) out.push("sep");
    out.push(id);
    last = s;
  }
  return out;
}

/** Tools that aren't in the phone dock, in toolbar order, for the More sheet. */
export function moreTools(t: ToolbarLayout): string[] {
  return t.order.filter((id) => (sectionOf(id) === "tools" || sectionOf(id) === "board") && !t.dock.includes(id));
}
