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

/**
 * A pasted or dropped picture. `src` names a file in the board's asset store
 * (content-addressed, e.g. "3f9a…c1.png"); the pixels are not kept in the board file.
 */
export interface ImageItem extends BaseItem {
  type: "image";
  x: number;
  y: number;
  w: number;
  h: number;
  src: string;
}

export type TextAlign = "left" | "center" | "right";

/** Plain text without a paper background (a "text layer"). Wraps within `w`; `h` fits the text. */
export interface TextItem extends BaseItem {
  type: "text";
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  fontSize: number;
  /** Styles are left out of the item when they are off (left-aligned, regular weight, upright). */
  bold?: true;
  italic?: true;
  align?: "center" | "right";
}

export type Item = StrokeItem | ShapeItem | NoteItem | ImageItem | TextItem;

/** Camera: (x, y) is the world point at the top-left of the viewport. */
export interface View {
  x: number;
  y: number;
  zoom: number;
}

export const DOC_FORMAT = "whitey";
/** 2 added image and text layers (v0.1.3). 3 added bold, italic and alignment for text (v0.1.5). */
export const DOC_VERSION = 3;

export interface WhiteyDocument {
  format: typeof DOC_FORMAT;
  version: typeof DOC_VERSION;
  items: Item[];
  view: View;
  /**
   * Picture files embedded as base64, keyed by asset name. Only "Save a copy as…"
   * writes this, so a copied board file carries its pictures; the workspace does not.
   */
  assets?: Record<string, string>;
  meta: {
    created: string;
    modified: string;
    /** App version that last wrote the file. */
    app: string;
  };
}
