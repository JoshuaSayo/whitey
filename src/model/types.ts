// Core document types. Items are treated as immutable values: every edit
// produces new item objects, which keeps undo/redo and render caching simple.

export interface Vec {
  x: number;
  y: number;
}

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface BaseItem {
  id: string;
  /** Items sharing a groupId are selected and transformed together. */
  groupId?: string;
}

/** Freehand ink. `points` is a flat list of [x, y, pressure] triplets in world units. */
export interface StrokeItem extends BaseItem {
  type: "stroke";
  color: string;
  /** Nominal diameter in world units at full pressure. */
  width: number;
  /** True when the points carry real pen pressure (otherwise rendered with uniform width). */
  pressure: boolean;
  points: number[];
}

export type ShapeKind = "rect" | "ellipse" | "line" | "arrow";

/** Geometric organizer. Rect/ellipse use the two corners; line/arrow go from (x1,y1) to (x2,y2). */
export interface ShapeItem extends BaseItem {
  type: "shape";
  kind: ShapeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  /** Soft translucent fill (rect/ellipse only). */
  fill: boolean;
}

export type NoteColor = "lemon" | "peach" | "mint" | "sky" | "lilac";

export interface NoteItem extends BaseItem {
  type: "note";
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: NoteColor;
  fontSize: number;
}

export type Item = StrokeItem | ShapeItem | NoteItem;

/** Camera: (x, y) is the world point at the top-left of the viewport. */
export interface View {
  x: number;
  y: number;
  zoom: number;
}

export const DOC_FORMAT = "whitey";
export const DOC_VERSION = 1;

export interface WhiteyDocument {
  format: typeof DOC_FORMAT;
  version: typeof DOC_VERSION;
  items: Item[];
  view: View;
  meta: {
    created: string;
    modified: string;
    /** App version that last wrote the file. */
    app: string;
  };
}
