import { isWriting } from "./brushes";
import type { Item } from "./types";

export const quickNames = {
  pen: "Pen", eraser: "Eraser", highlighter: "Highlighter", lasso: "Lasso", hand: "Hand",
  previous: "Previous tool", next: "Next favorite", undo: "Undo", redo: "Redo",
  favorite1: "Favorite 1", favorite2: "Favorite 2", favorite3: "Favorite 3",
  note: "Sticky note", text: "Text", fit: "Fit board", settings: "Pen settings",
};
export type QuickAction = keyof typeof quickNames;
export const penNames = {
  auto: "Tap for QuickMenu, drag to pan", pan: "Pan", quick: "QuickMenu",
  erase: "Erase while held", previous: "Previous tool", next: "Next favorite",
  highlighter: "Switch to highlighter", lasso: "Switch to lasso", undo: "Undo", redo: "Redo", none: "Do nothing",
};
export type PenButton = keyof typeof penNames;
export type Feel = "soft" | "normal" | "firm";
export interface PenControls {
  side: PenButton;
  end: PenButton;
  feel: Feel;
  gestures: "off" | "stylus" | "all";
  hover: boolean;
  touchMenu: boolean;
  slots: QuickAction[];
}

const defaults: QuickAction[] = ["pen", "favorite1", "favorite2", "favorite3", "eraser", "lasso", "undo", "redo"];
const own = (obj: object, key: unknown): key is string => typeof key === "string" && Object.prototype.hasOwnProperty.call(obj, key);

export function penControls(raw?: Partial<PenControls> | null): PenControls {
  const slots = Array.isArray(raw?.slots) ? raw.slots : [];
  return {
    side: own(penNames, raw?.side) ? raw.side : "auto",
    end: own(penNames, raw?.end) ? raw.end : "erase",
    feel: raw?.feel === "soft" || raw?.feel === "firm" ? raw.feel : "normal",
    gestures: raw?.gestures === "stylus" || raw?.gestures === "all" ? raw.gestures : "off",
    hover: raw?.hover !== false,
    touchMenu: raw?.touchMenu !== false,
    slots: defaults.map((action, i) => own(quickNames, slots[i]) ? slots[i] : action),
  };
}

export function pressure(value: number, feel: Feel): number {
  if (!Number.isFinite(value) || value <= 0) return 0.15;
  const p = Math.min(1, value);
  return feel === "soft" ? Math.sqrt(p) : feel === "firm" ? p * p : p;
}

export function penButton(button: number, buttons: number) {
  if (button === 5 || (buttons & 32)) return "end";
  if (button === 2 || (buttons & 2)) return "side";
}

export const filters = {
  all: "Everything", ink: "Handwriting", pictures: "Pictures",
  words: "Text, notes and tables", shapes: "Shapes and connectors", balloons:"Balloons", effects:"Sound effects", panels:"Panels", poses:"Poses",
};
export type LassoFilter = keyof typeof filters;

export function matchesFilter(i: Item, filter: LassoFilter): boolean {
  switch (filter) {
    case "all": return true;
    case "ink": return (i.type === "stroke" && isWriting(i)) || (i.type === "image" && !!i.smudge);
    case "pictures": return i.type === "image" && !i.smudge;
    case "words": return (i.type === "text" && !i.letter) || i.type === "note" || i.type === "table";
    case "balloons": return i.type==="text" && !!i.letter && i.letter.kind!=="effect";
    case "effects": return i.type==="text" && i.letter?.kind==="effect";
    case "poses": return i.type==="pose";
    case "panels": return i.type==="shape" && !!i.panel;
    case "shapes": return i.type === "shape" && !i.panel;
  }
}
