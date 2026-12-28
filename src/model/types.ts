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

/** Derived during map reconciliation. Negative hides a descendant, positive counts folded topics.
 * A symbol keeps this cache off disk and separate from the Layers eye switch. */
export const branchState = Symbol("branchState");

/** Editable source window in normalized, unflipped bitmap coordinates. */
export interface Crop {
  kind: "box" | "circle" | "free";
  x: number; y: number; w: number; h: number;
  /** Alternating x and y in the unit crop rectangle. */
  path?: number[];
}
export interface PanelStyle {
  name?: string;
  radius: number;
  /** Clockwise convex vertices in normalized frame coordinates. */
  outline?: Vec[];
}
/** A box over part of a picture, from 0 to 1 across the whole, unflipped picture. */
export interface Cover { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export type Panel = ShapeItem & { panel: PanelStyle };
/** Resolved like branchState. Never written to a board or recording. */
export const frameState = Symbol("frameState");

export function isHidden(item: Item): boolean {
  return !!item.hidden || item[branchState] === -1 || !!item[frameState]?.hidden;
}

export interface BoardJump { kind: "frame" | "spot"; id: string; board?: string }

/** Closed outlines as flat [x, y, x, y, …] lists in board units. Where they overlap, the inner one is a hole. */
export type Cut = readonly (readonly number[])[];

interface BaseItem {
  /** Parts that aren't drawn, because a smudge has taken their place (format 28). */
  cut?: readonly Cut[];
  frameId?: string;
  jump?: BoardJump;
  panelId?: string;
  bleed?: true;
  [frameState]?: Panel;
  [branchState]?: number;
  id: string;
  /** Items sharing a groupId are selected and transformed together. */
  groupId?: string;
  /** Hidden from the board (eye button in Layers): not drawn, picked, erased or exported. */
  hidden?: true;
  /** Locked (lock button in Layers): drawn, but can't be picked, moved or erased on the board. */
  locked?: true;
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
  /** Highlighter ink: see-through, even width, drawn so ink under it stays readable. */
  highlight?: true;
  /** Drawn as dashes (pen ink only, never the highlighter). */
  dash?: true;
  /** How solid the ink is, 0.1 to 0.99; left out when fully solid (pen ink only). */
  opacity?: number;
  /** Drawn with a brush instead of the plain pen (pen ink only; never dashed). */
  brush?: import("./brushes").StrokeBrush;
}

export type ShapeKind = "rect" | "ellipse" | "diamond" | "triangle" | "line" | "arrow";

/** A closed outline of any form (format 23). Read-only: drawings and hit tests are cached by it. */
export interface Outline {
  /** Corners as [x, y, x, y, …], from 0 to 1 across the shape's box. The last one joins the first. */
  readonly points: readonly number[];
  /** A curve through the corners instead of straight sides. */
  readonly smooth?: true;
  /** Openings inside, each a list like `points` (format 30). */
  readonly holes?: readonly (readonly number[])[];
}

/** A connector stores target item IDs and keeps the last endpoints if a target goes away. */
export const routeHint = Symbol("routeHint");
export interface Connector {
  [routeHint]?: { bends?: Vec[]; center?: Vec };
  from?: string;
  to?: string;
  route: "straight" | "curved" | "elbow";
  /** Recomputed from target centers, before shortening the line to their outlines. */
  elbowAxis?: "x" | "y";
  heads: "none" | "start" | "end" | "both";
  label?: string;
  /** Where along the line the label sits, 0 to 1 (format 30). Left out: the middle, or beside it if something is in the way. */
  at?: number;
}

/** Geometric organizer. Rect/ellipse use the two corners; line/arrow go from (x1,y1) to (x2,y2). */
export interface ShapeItem extends BaseItem {
  /** Named, non-clipping board area. */
  frame?: string;
  /** Presentation position independent of paint order. */
  frameOrder?: number;
  panel?: PanelStyle;
  type: "shape";
  /** "free" has the form in `outline` (format 23). From the fill bucket, imported drawings and combined shapes. */
  kind: ShapeKind | "free";
  outline?: Outline;
  /** Editable text centered inside an ordinary closed shape. */
  label?: string;
  /** Only lines and arrows can be sticky (format 8). */
  connector?: Connector;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  /** 0 draws no line, for a shape that is only its fill color. */
  width: number;
  /** Soft translucent fill (rect/ellipse only). */
  fill: boolean;
  /** The color inside a closed shape, "#rrggbb" (format 23). Solid, or soft (shaded when hand-drawn) together with `fill`. */
  paint?: string;
  /** Turn in radians around the box center (rect/ellipse only; lines and arrows turn their end points). */
  rot?: number;
  /** How round the corners are, from 0 (sharp) to 1 (as round as fits) (format 30). Left out: the kind's usual corners. */
  round?: number;
  /** A soft shadow around a closed shape (format 30). */
  shadow?: true;
  /** Hand-drawn look: the random number that decides this shape's wobble (src/model/hand-drawn.ts). Left out for clean shapes. */
  sketch?: number;
  /** Dashed outline or line. */
  dash?: true;
  /** How solid the shape is, 0.1 to 0.99; left out when fully solid. */
  opacity?: number;
  /** A web address the shape opens (format 7). */
  link?: string;
}

export type MapLayout = "balanced" | "right" | "down" | "free";
export interface Topic {
  parent?: string;
  order: number;
  folded?: true;
  layout?: MapLayout;
}

export type EdgeSide = "left" | "right";
export type EdgeSticker = "cat" | "fuji" | "ramen" | "heart" | "flower";

export interface NoteItem extends BaseItem {
  edge?: EdgeSide;
  sticker?: EdgeSticker;
  photo?: string;
  /** A mind map is a tree of editable sticky notes. Only the root chooses layout. */
  topic?: Topic;
  type: "note";
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  /** The paper color, "#rrggbb" (format 4 and older kept one of five names). */
  color: string;
  fontSize: number;
  /** Turn in radians around the center. */
  rot?: number;
  /** A web address the note opens (format 7). */
  link?: string;
}

/**
 * A pasted or dropped picture. `src` names a file in the board's asset store
 * (content-addressed, e.g. "3f9a…c1.png"); the pixels are not kept in the board file.
 */
export interface ImageItem extends BaseItem {
  edge?: EdgeSide;
  sticker?: EdgeSticker;
  crop?: Crop;
  type: "image";
  x: number;
  y: number;
  w: number;
  h: number;
  src: string;
  /** Made by the smudge tool: the part of the board this picture took over from the drawing (format 28). */
  smudge?: Cut;
  /** Turn in radians around the center. */
  rot?: number;
  /** Mirrored left to right / upside down (format 7). Applied before the turn. */
  flipX?: true;
  flipY?: true;
  /** How solid the picture is, 0.1 to 0.99; left out when fully solid (format 7). */
  opacity?: number;
  /** Parts hidden until they are tapped, to quiz yourself (format 31). Which ones are open is never saved. */
  covers?: readonly Cover[];
  /** A GIF that stays on its first picture (format 31). */
  still?: true;
  /** A web address the picture opens (format 7). */
  link?: string;
}

/**
 * A link card (format 7): a web address shown as a card with its title, the site's
 * name and a preview picture. Open shows it in the browser; nothing plays on the board.
 */
export interface LinkItem extends BaseItem {
  type: "link";
  x: number;
  y: number;
  w: number;
  h: number;
  /** The http(s) address. */
  url: string;
  /** The page's title (the address itself until a title is found). */
  title: string;
  /** Who made it (a channel or artist), when the site says. */
  by?: string;
  /** The preview picture, a file in the board's asset store like a picture's `src`. */
  preview?: string;
  /** Turn in radians around the center. */
  rot?: number;
}

export type TextAlign = "left" | "center" | "right";

/** Plain text without a paper background (a "text layer"). Wraps within `w`; `h` fits the text. */
export type LetterKind =
  | "speech" | "rounded" | "double" | "thought" | "fluffy" | "flash" | "shout" | "scream" | "impact" | "whisper"
  | "shaky" | "sad" | "phone" | "message" | "system" | "dark" | "glow" | "heart" | "narration" | "ribbon" | "effect";
export interface Letter {
  kind: LetterKind;
  /** Tail tip relative to the local text box. May extend beyond it. */
  tx:number; ty:number;
  join?:string;
  /** A placement id, never the unpublished script. */
  cue?:string;
  paper:string; edge:string;
  padding:number; border:number; opacity:number;
  shadow:string; offset:number; curve:number; stretch:number;
  gradient:boolean; rays:"none"|"burst"|"speed"|"wind"|"pulse"|"slash";
}
/** The random look of text in a handwriting font. Saved, so it only changes when she asks. */
export interface HandLook {
  readonly seed: number;
  /** 0 (neat, every letter alike) to 10. */
  readonly messy: number;
  /** One number per word once words were added or removed, so the others keep their look. Left out: worked out from `seed`. */
  readonly words?: readonly number[];
}
/** What part of a text box can have of its own. A field left out follows the box. */
export interface MarkStyle {
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly color?: string;
  /** The highlight behind the words, "#rrggbb". */
  readonly back?: string;
}
/** Characters `from` up to `to` of a text box in a style of their own. */
export interface TextMark extends MarkStyle {
  readonly from: number;
  readonly to: number;
}
export interface TextItem extends BaseItem {
  letter?: Letter;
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
  /**
   * One of Whitey's fonts ("lora", "inter", "jetbrains-mono", "caveat") or one of her
   * font files (a content-hash name, see src/model/fonts.ts). Left out: Classic.
   */
  font?: string;
  /** Her font's name, so a board opened where the font is missing can say which one (and find it again by name). */
  fontName?: string;
  /** How a handwriting font varies in this text (format 24). */
  hand?: HandLook;
  /** Parts with a style of their own (format 26), in order and not overlapping. Never on a speech bubble. */
  marks?: readonly TextMark[];
  /** Turn in radians around the center. */
  rot?: number;
  /** A web address the text opens (format 7). */
  link?: string;
  /** `text` is LaTeX, shown as an equation (format 27). Never with a font, alignment or other text styles. */
  tex?: true;
}

/** One cell of a table. The words are kept exactly as typed, also a formula: formula.ts works out what it shows. */
export interface TableCell {
  readonly text: string;
  /** Paper color, "#rrggbb". Left out: the table's own paper. */
  readonly fill?: string;
  readonly align?: "center" | "right";
  readonly bold?: true;
}

/** A table (format 22). `w` and `h` are always the sums of `cols` and `rows`. */
export interface TableItem extends BaseItem {
  type: "table";
  x: number;
  y: number;
  w: number;
  h: number;
  /** Column widths and row heights. A row is never shorter than its words. */
  cols: readonly number[];
  rows: readonly number[];
  /** One list per row, one cell per column. */
  cells: readonly (readonly TableCell[])[];
  /** The lines. */
  color: string;
  width: number;
  fontSize: number;
  /** The first row is a bold, tinted header. */
  header?: true;
  /** Hand-drawn look, like a shape's. */
  sketch?: number;
  /** Turn in radians around the center. */
  rot?: number;
  /** A web address the table opens. */
  link?: string;
}

export interface PoseItem extends BaseItem {
  type:"pose";
  pose: import("./pose").Pose;
  x:number;y:number;w:number;h:number;
  rot?:number;
  flipX?:true;flipY?:true;
  link?: never;
}

/** Tracing guides belong in the editable document. Rendered exports require opt-in. */
export function forOutput(it:Item){
  return !isHidden(it)&&(it.type!=="pose"||it.pose.include);
}

export type Item = TableItem | PoseItem | StrokeItem | ShapeItem | NoteItem | ImageItem | TextItem | LinkItem;

/** Camera: (x, y) is the world point at the top-left of the viewport. */
export interface View {
  x: number;
  y: number;
  zoom: number;
}

/** The dotted paper the board has always had, or another pattern. */
export type Pattern = "dots" | "grid" | "lines" | "plain";
export type PaperColor = "cream" | "white" | "blush" | "mint" | "sky" | "night";

/** How the board's paper looks (Menu > Board background). */
export interface BoardLook {
  pattern: Pattern;
  paper: PaperColor;
}

export const DEFAULT_LOOK: BoardLook = { pattern: "dots", paper: "cream" };

/** A saved place on the board (Spots): the world point at the middle of the screen, and the zoom. */
export interface Spot {
  id: string;
  name: string;
  x: number;
  y: number;
  zoom: number;
}

export const DOC_FORMAT = "whitey";
/**
 * 2 added image and text layers (v0.1.3). 3 added bold, italic and alignment for text (v0.1.5).
 * 4 added highlighter ink, hidden/locked layers, turned items, the board background and Spots (v0.1.12).
 * 5 added dashed lines and opacity for ink and shapes, and any color for sticky notes (v0.1.14).
 * 6 added fonts for text boxes, and font files inside board copies (v0.1.18).
 * 7 added link cards, links on notes, text, pictures and shapes, flipped pictures and see-through pictures (v0.1.22).
 * 8 added sticky connectors and labels (v0.1.23).
 * 9 added optional mind-map membership to notes (v0.1.24).
 */
// Format 10 adds optional source crops and panel membership.
// Format 11 adds optional comic lettering on text layers.
// Format 12 adds original, articulated references.
// Format 14 adds board frames, explicit member IDs and same-board navigation.
// Format 15 stores frame presentation order independently of layer order.
// Format 16 adds editable labels, triangles and diamonds.
// Format 17 adds edge stickers and pictures on sticky notes.
// 18 adds device-local destinations in another board.
/** 19 adds brushes for pen ink. */
/** 21 adds hand-drawn shapes. */
/** 22 adds tables. */
/** 23 adds fill colors and free-form shapes. */
/** 24 adds the look of text in a handwriting font. */
/** 25 adds more speech bubbles. */
/** 26 adds styles on part of a text box. */
/** 28 adds smudges, and the parts they cut out of a drawing. */
/** 31 adds covers on pictures, and GIFs that hold still. */
export const DOC_VERSION = 31;

export interface WhiteyDocument {
  format: typeof DOC_FORMAT;
  version: typeof DOC_VERSION;
  items: Item[];
  view: View;
  /** Paper pattern and color. Left out when it is the default dotted cream paper. */
  look?: BoardLook;
  /** Saved places, in her order. Left out when there are none. */
  spots?: Spot[];
  /**
   * Picture files embedded as base64, keyed by asset name. Saving a copy or a handoff
   * writes this, so a copied board file carries its pictures; the workspace does not.
   */
  assets?: Record<string, string>;
  /** Her font files the board's text uses, embedded as base64 in portable copies (like `assets`). */
  fonts?: Record<string, string>;
  meta: {
    created: string;
    modified: string;
    /** App version that last wrote the file. */
    app: string;
  };
}
