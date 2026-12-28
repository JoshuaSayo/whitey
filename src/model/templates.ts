import { lettering } from "./lettering";
import { resolvePanels } from "./masks";
// Ready-made boards for "New board…" (v0.1.16): a blank board, or a start for
// planning a story, a webtoon episode, a character, a mood board or a timeline,
// and (v0.1.21) a fic planner laid out like a fanfiction archive's work page.
// Everything on them is ordinary notes, text and shapes she can change or delete.
// Pure: no DOM. Text sizes are a close guess here; the app fits them on arrival.

import { newId } from "./ids";
import { COLUMN, taskColumns } from "./task-board";
import { DEFAULT_LOOK, type BBox, type BoardLook, type Item, type NoteItem, type ShapeItem, type Spot, type TextItem } from "./types";

export type TemplateId = "blank" | "story" | "webtoon" | "character" | "mood" | "timeline" | "tasks" | "fic";

export interface BoardTemplate {
  id: TemplateId;
  /** On the picker. */
  name: string;
  /** One line under the name. */
  blurb: string;
  /** What the new tab is called. */
  tabName: string;
}

export interface TemplateBoard {
  items: Item[];
  look: BoardLook;
  spots: Spot[];
  /** The part to show first (null = the middle of an empty board). */
  focus: BBox | null;
}

export const TEMPLATES: readonly BoardTemplate[] = [
  { id: "blank", name: "Blank board", blurb: "Plain dotted paper, nothing on it.", tabName: "Board" },
  { id: "story", name: "Story planner", blurb: "Characters, world, plot and chapters in four columns.", tabName: "Story plan" },
  { id: "tasks", name: "Task board", blurb: "To do, Doing and Done. Drag sticky notes across as you go.", tabName: "Tasks" },
  { id: "webtoon", name: "Webtoon episode", blurb: "An 800-wide manhwa strip with staggered panels and a tall reveal.", tabName: "Episode" },
  { id: "character", name: "Character sheet", blurb: "Full body, six expressions and notes about them.", tabName: "Character" },
  { id: "mood", name: "Mood board", blurb: "Spaces for pictures, colors and feelings.", tabName: "Mood board" },
  { id: "timeline", name: "Story timeline", blurb: "Three acts along an arrow, one note per chapter.", tabName: "Timeline" },
  { id: "fic", name: "Fic planner (archive style)", blurb: "Like a fic's work page: tags, summary, chapters, ship map, plot and word goals.", tabName: "Fic plan" },
];

export function templateById(id: string): BoardTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

// Whitey's own colors (src/model/palettes.ts), by name, so the boards match the toolbar.
const INK = "#26262e";
const BERRY = "#d9435a";
const TANGERINE = "#ee8427";
const LEAF = "#3b9a5e";
const OCEAN = "#2e7bd6";
const GRAPE = "#7b5bd5";
const PEBBLE = "#8a8f99";
const LEMON = "#fff1a6";
const PEACH = "#ffd8c4";
const MINT = "#cdeedb";
const SKY = "#cfe5fb";
const LILAC = "#e4dafb";

const LINE = 1.3;

type TextStyle = { bold?: boolean; italic?: boolean; align?: "center" | "right"; font?: string; groupId?: string };

function text(x: number, y: number, w: number, body: string, fontSize: number, color = INK, style: TextStyle = {}): TextItem {
  const t: TextItem = { id: newId("t"), type: "text", x, y, w, h: body.split("\n").length * fontSize * LINE, text: body, color, fontSize };
  if (style.bold) t.bold = true;
  if (style.italic) t.italic = true;
  if (style.align) t.align = style.align;
  if (style.font) t.font = style.font;
  if (style.groupId) t.groupId = style.groupId;
  return t;
}

function note(x: number, y: number, w: number, h: number, body: string, color: string, fontSize = 18): NoteItem {
  return { id: newId("n"), type: "note", x, y, w, h, text: body, color, fontSize };
}

function rect(x1: number, y1: number, x2: number, y2: number, color: string, opts: { width?: number; fill?: boolean; dash?: boolean } = {}): ShapeItem {
  const s: ShapeItem = { id: newId("h"), type: "shape", kind: "rect", x1, y1, x2, y2, color, width: opts.width ?? 2, fill: opts.fill ?? false };
  if (opts.dash) s.dash = true;
  return s;
}

function shape(kind: "ellipse" | "line" | "arrow", x1: number, y1: number, x2: number, y2: number, color: string, opts: { width?: number; fill?: boolean; dash?: boolean } = {}): ShapeItem {
  return { ...rect(x1, y1, x2, y2, color, opts), kind };
}

function spot(name: string, x: number, y: number, zoom = 1): Spot {
  return { id: newId("p"), name, x, y, zoom };
}

function bboxOf(items: readonly Item[]): BBox {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const it of items) {
    const [x1, y1, x2, y2] = it.type === "shape" ? [Math.min(it.x1, it.x2), Math.min(it.y1, it.y2), Math.max(it.x1, it.x2), Math.max(it.y1, it.y2)] : it.type === "stroke" ? [0, 0, 0, 0] : [it.x, it.y, it.x + it.w, it.y + it.h];
    b.minX = Math.min(b.minX, x1);
    b.minY = Math.min(b.minY, y1);
    b.maxX = Math.max(b.maxX, x2);
    b.maxY = Math.max(b.maxY, y2);
  }
  return b;
}

function story(): TemplateBoard {
  const items: Item[] = [
    text(-640, -400, 700, "My story", 44, INK, { bold: true }),
    text(-640, -338, 900, "Title, genre, and the story in one line:", 20, PEBBLE, { italic: true }),
  ];
  const cols: { title: string; color: string; paper: string; notes: string[] }[] = [
    { title: "Characters", color: BERRY, paper: PEACH, notes: ["Main character\nName, age, what they want", "Rival or love interest", "Side characters"] },
    { title: "World", color: LEAF, paper: MINT, notes: ["Where it happens", "Rules of this world", "Places to remember"] },
    { title: "Plot", color: OCEAN, paper: SKY, notes: ["Beginning: the hook", "Middle: the big problem", "Ending: how it turns out"] },
    { title: "Chapters", color: GRAPE, paper: LILAC, notes: ["Chapter 1", "Chapter 2", "Chapter 3"] },
  ];
  const spots: Spot[] = [];
  cols.forEach((c, i) => {
    const x = -640 + i * 330;
    items.push(rect(x, -280, x + 300, 360, c.color, { fill: true }));
    items.push(text(x + 20, -262, 260, c.title, 26, c.color, { bold: true }));
    c.notes.forEach((n, j) => items.push(note(x + 20, -200 + j * 140, 260, 120, n, c.paper)));
    spots.push(spot(c.title, x + 150, 40, 1));
  });
  return { items, look: { ...DEFAULT_LOOK }, spots, focus: bboxOf(items) };
}

function tasks(hand: boolean): TemplateBoard {
  const x = -480, y = -280;
  const items = taskColumns(x, y, hand);
  const cards: [number, string, string][] = [
    [0, "Drag a card to the next column", LEMON],
    [0, "Add many at once: + Add or Shapes, then Brain dump", LEMON],
    [1, "What you're working on now", PEACH],
    [2, "Finished!", MINT],
  ];
  cards.forEach(([col, words, color], i) => {
    const row = cards.slice(0, i).filter(([c]) => c === col).length;
    items.push(note(x + col * COLUMN.step + 20, y + 76 + row * 114, 260, 100, words, color));
  });
  return { items, look: { ...DEFAULT_LOOK }, spots: [], focus: bboxOf(items) };
}

function webtoon(): TemplateBoard {
  const L = -400;
  const R = 400;
  // Wide establishing shot, staggered reactions, a slanted action pair,
  // a quiet close-up, a long pause and a full-width vertical reveal.
  const frame=(x:number,y:number,right:number,bottom:number,edge?:number[]):ShapeItem=>({
    ...rect(x,y,right,bottom,INK,{width:3}) as ShapeItem,
    panel:{radius:0,...(edge?{outline:edge.map((v,i)=>({x:i===1||i===2?1:0,y:v}))}:{})},
  });
  const bottom=5430;
  const frames=[
    frame(L,-480,R,-60),
    frame(-340,115,140,455),
    frame(-115,575,340,935),
    frame(L,1120,R,1720,[0,0,.68,1]),
    frame(L,1570,R,2210,[.30,0,1,1]),
    frame(-260,2480,260,2770),
    frame(L,3290,R,4580),
    frame(-315,4980,315,bottom),
  ];
  const items: Item[] = [
    text(L - 40, -640, 600, "Episode 1", 40, INK, { bold: true }),
    text(L - 40, -584, 900, "Draw inside a frame. Select its edge to change the cut or the space before a reveal.", 18, PEBBLE, { italic: true }),
    rect(L - 40, -520, R + 40, bottom + 40, PEBBLE, { width: 2, dash: true }),
    ...frames,
    {...text(60,-440,250,"…!",30,INK,{bold:true,align:"center"}),h:104,panelId:frames[0].id,letter:lettering()},
  ];
  const spots = [spot("Top of the episode", 0, -260, 1), spot("End of the episode", 0, bottom - 240, 1)];
  return { items: [...resolvePanels(items)], look: { pattern: "plain", paper: "white" }, spots, focus: { minX: L - 60, minY: -660, maxX: R + 60, maxY: 480 } };
}

function character(): TemplateBoard {
  const items: Item[] = [
    text(-620, -420, 700, "Character name", 40, INK, { bold: true }),
    rect(-620, -340, -260, 420, PEBBLE, { dash: true }),
    text(-604, -330, 300, "Full body", 18, PEBBLE),
    text(-220, -372, 400, "Expressions", 22, INK, { bold: true }),
  ];
  const faces = ["Happy", "Sad", "Angry", "Surprised", "Shy", "Smug"];
  faces.forEach((f, i) => {
    const x = -220 + (i % 3) * 165;
    const y = -340 + Math.floor(i / 3) * 175;
    items.push(rect(x, y, x + 150, y + 150, PEBBLE), text(x + 10, y + 8, 130, f, 15, PEBBLE));
  });
  items.push(rect(-220, 40, 260, 420, PEBBLE, { dash: true }), text(-204, 50, 400, "Outfit and details", 18, PEBBLE));
  const facts: [string, string][] = [
    ["Name, age, birthday", LEMON],
    ["Personality", PEACH],
    ["Likes and dislikes", MINT],
    ["Backstory", SKY],
    ["Hair, eyes and colors", LILAC],
  ];
  facts.forEach(([t, c], i) => items.push(note(310, -340 + i * 155, 320, 135, t, c)));
  return { items, look: { pattern: "grid", paper: "white" }, spots: [], focus: bboxOf(items) };
}

function mood(): TemplateBoard {
  const boxes: [number, number, number, number][] = [
    [-560, -300, -180, -20],
    [-150, -300, 190, -120],
    [220, -300, 560, 40],
    [-150, -90, 190, 180],
    [-560, 10, -180, 300],
    [220, 70, 560, 300],
  ];
  const items: Item[] = [
    text(-560, -420, 600, "Mood board", 44, INK, { bold: true }),
    text(-560, -360, 900, "Paste pictures here (Ctrl+V), or drag them in from a folder.", 18, PEBBLE, { italic: true }),
  ];
  for (const [x1, y1, x2, y2] of boxes) items.push(rect(x1, y1, x2, y2, PEBBLE, { dash: true }), text(x1 + 12, y1 + 10, 200, "Picture", 16, PEBBLE));
  items.push(note(-150, 210, 340, 90, "Feeling: ", LEMON, 20), note(-560, 330, 380, 90, "Colors: ", LILAC, 20), note(220, 330, 340, 90, "Music: ", MINT, 20));
  return { items, look: { pattern: "plain", paper: "blush" }, spots: [], focus: bboxOf(items) };
}

function timeline(): TemplateBoard {
  const items: Item[] = [
    text(-700, -330, 700, "Story timeline", 44, INK, { bold: true }),
    shape("arrow", -700, 0, 720, 0, INK, { width: 4 }),
    shape("line", -230, -200, -230, 200, PEBBLE, { dash: true }),
    shape("line", 250, -200, 250, 200, PEBBLE, { dash: true }),
    text(-690, -220, 420, "Act 1 · Setup", 24, BERRY, { bold: true }),
    text(-210, -220, 420, "Act 2 · Trouble", 24, TANGERINE, { bold: true }),
    text(270, -220, 420, "Act 3 · Ending", 24, LEAF, { bold: true }),
  ];
  const chapters: [number, boolean, string, string][] = [
    [-680, true, "Chapter 1\nThe hook", LEMON],
    [-450, false, "Chapter 2", PEACH],
    [-210, true, "Chapter 3\nThings get worse", MINT],
    [30, false, "Chapter 4", SKY],
    [270, true, "Chapter 5\nThe big fight", LILAC],
    [500, false, "Chapter 6\nAfter", LEMON],
  ];
  for (const [x, above, t, c] of chapters) items.push(note(x, above ? -150 : 40, 200, 110, t, c));
  return { items, look: { ...DEFAULT_LOOK }, spots: [], focus: bboxOf(items) };
}

// ----- Fic planner (archive style) -----------------------------------------
// Laid out like a fic's work page on a fanfiction archive: a dark red bar on top,
// the tag block (Rating, Archive Warnings, Category, Fandom, Relationships,
// Characters, Additional Tags), title, summary and notes, then a chapter index.
// Beside it: a ship map and a plot timeline. An original look in that style: no
// archive's name, logo or artwork. Serif text (Lora) like a book page.

/** The archive-style colors: the header's dark red, tag links, and the meta block's gray. */
const ARCHIVE_RED = "#8e1b1f";
const TAG_RED = "#9b2226";
const BODY = "#2a2a2a";
const META = "#a8a19a";
const SERIF = "lora";

function fic(): TemplateBoard {
  const L = -720;
  const R = 320;
  const serif = (style: TextStyle = {}): TextStyle => ({ font: SERIF, ...style });
  const header = newId("g");
  const headerBar: NoteItem = { ...note(L, -900, R - L, 72, "", ARCHIVE_RED), groupId: header };
  const items: Item[] = [
    // The red bar along the top, with the planner's name in it (one group, so it moves as one).
    headerBar,
    text(L + 28, -880, 560, "✦ my fic archive", 30, "#ffffff", serif({ bold: true, groupId: header })),
    text(R - 330, -872, 300, "Fic planner", 17, "#f6dede", serif({ italic: true, align: "right", groupId: header })),
  ];

  // A row of buttons under the bar, like on a work page.
  const buttons = ["Entire Work", "Next Chapter →", "Chapter Index", "Comments", "♥ Kudos"];
  buttons.forEach((b, i) => {
    const x = L + i * 175;
    items.push(rect(x, -808, x + 160, -770, META, { width: 1.5, fill: true }), text(x, -800, 160, b, 15, BODY, serif({ align: "center" })));
  });

  // The tag block: bold names on the left, red "tags" on the right.
  const tags: [string, string][] = [
    ["Rating:", "Teen And Up Audiences"],
    ["Archive Warnings:", "No Archive Warnings Apply"],
    ["Category:", "F/M, Gen"],
    ["Fandom:", "Your fandom (or Original Work)"],
    ["Relationships:", "Character A/Character B, Character A & Character C"],
    ["Characters:", "Character A, Character B, Character C, Character D"],
    ["Additional Tags:", "Slow Burn, Enemies to Lovers, Fluff and Angst, Happy Ending"],
    ["Language:", "English"],
    ["Stats:", "Words: 0   ·   Chapters: 0/6   ·   Kudos: ♥   ·   Updates: Fridays"],
  ];
  const ROW = 40;
  const top = -744;
  items.push(rect(L, top, R, top + 24 + tags.length * ROW, META, { width: 1.5, fill: true }));
  tags.forEach(([name, value], i) => {
    const y = top + 18 + i * ROW;
    items.push(text(L + 16, y, 230, name, 17, BODY, serif({ bold: true, align: "right" })), text(L + 268, y, R - L - 290, value, 17, i === tags.length - 1 ? BODY : TAG_RED, serif()));
  });

  // Title, author, summary and notes.
  let y = top + 24 + tags.length * ROW + 40;
  items.push(
    text(L, y, R - L, "Your Fic Title", 40, BODY, serif({ align: "center" })),
    text(L, y + 58, R - L, "by you", 20, TAG_RED, serif({ align: "center" })),
    text(L + 40, y + 120, 300, "Summary:", 20, BODY, serif({ bold: true })),
    text(L + 80, y + 156, R - L - 140, "The blurb readers see first. Who is it about, what do they want, and what stands in their way?", 18, BODY, serif()),
    text(L + 40, y + 236, 300, "Notes:", 20, BODY, serif({ bold: true })),
    text(L + 80, y + 272, R - L - 140, "Thank-yous, inspiration, trigger warnings, and when the next chapter comes out.", 18, BODY, serif({ italic: true })),
  );
  y += 340;
  items.push(shape("line", L, y, R, y, META, { width: 1.5 }));

  // Chapter index: one card per chapter, each with a word goal.
  const chapterTop = y + 30;
  items.push(text(L, chapterTop, 600, "Chapter Index", 28, BODY, serif({ bold: true })));
  const chapters = ["The Meeting", "Forced to Team Up", "Almost", "Everything Falls Apart", "The Confession", "Epilogue"];
  chapters.forEach((c, i) => {
    const x = L + (i % 3) * 360;
    const cy = chapterTop + 60 + Math.floor(i / 3) * 200;
    items.push(
      rect(x, cy, x + 320, cy + 176, META, { width: 1.5 }),
      text(x + 16, cy + 14, 288, `Chapter ${i + 1}: ${c}`, 18, TAG_RED, serif({ bold: true })),
      text(x + 16, cy + 46, 288, "Goal: 2,500 words · Not started", 14, PEBBLE, serif({ italic: true })),
      text(x + 16, cy + 76, 288, "What happens:", 15, BODY, serif()),
    );
  });

  // Word count goal: a bar to stretch as the words come in.
  const goalTop = chapterTop + 60 + 2 * 200 + 20;
  items.push(
    text(L, goalTop, 600, "Word count goal", 28, BODY, serif({ bold: true })),
    rect(L, goalTop + 56, R, goalTop + 96, META, { width: 2 }),
    rect(L, goalTop + 56, L + 160, goalTop + 96, TAG_RED, { width: 2, fill: true }),
    text(L, goalTop + 108, R - L, "0 / 15,000 words. Stretch the red bar as you write. Daily goal: 500 words.", 15, PEBBLE, serif({ italic: true })),
  );

  // Kudos and comments: a pat on the back, and room for ideas.
  const kudosTop = goalTop + 170;
  items.push(
    rect(L, kudosTop, L + 170, kudosTop + 46, TAG_RED, { width: 2, fill: true }),
    text(L, kudosTop + 11, 170, "♥ Kudos", 18, TAG_RED, serif({ bold: true, align: "center" })),
    text(L + 190, kudosTop + 12, 700, "Give yourself kudos when a chapter is done!", 17, PEBBLE, serif({ italic: true })),
    text(L, kudosTop + 80, 600, "Comments and ideas", 22, BODY, serif({ bold: true })),
    note(L, kudosTop + 124, 320, 120, "Scene ideas", LEMON),
    note(L + 360, kudosTop + 124, 320, 120, "Lines of dialogue", PEACH),
    note(L + 720, kudosTop + 124, 320, 120, "Things readers asked for", MINT),
  );

  // Ship map, to the right of the work page.
  const M = 440;
  items.push(
    text(M, -900, 800, "Ship map", 32, BODY, serif({ bold: true })),
    text(M, -850, 860, "Who is with whom. A/B is a romance, A & B is friends or family, like archive tags.", 16, PEBBLE, serif({ italic: true })),
  );
  const people: [string, number, number, string][] = [
    ["Character A", 640, -660, BERRY],
    ["Character B", 1080, -660, OCEAN],
    ["Character C", 640, -340, LEAF],
    ["Character D", 1080, -340, GRAPE],
  ];
  for (const [name, cx, cy, color] of people) {
    items.push(shape("ellipse", cx - 110, cy - 55, cx + 110, cy + 55, color, { width: 3, fill: true }), text(cx - 100, cy - 12, 200, name, 18, color, serif({ bold: true, align: "center" })));
  }
  items.push(
    shape("line", 750, -660, 970, -660, BERRY, { width: 3 }),
    text(750, -706, 220, "A/B ♥ main ship", 16, BERRY, serif({ bold: true, align: "center" })),
    shape("line", 640, -605, 640, -395, PEBBLE, { width: 2, dash: true }),
    text(652, -514, 200, "A & C\nbest friends", 15, PEBBLE, serif()),
    shape("line", 1080, -605, 1080, -395, PEBBLE, { width: 2, dash: true }),
    text(1092, -514, 200, "B & D\nrivals", 15, PEBBLE, serif()),
    shape("line", 750, -340, 970, -340, TANGERINE, { width: 2 }),
    text(750, -386, 220, "C/D side ship", 16, TANGERINE, serif({ bold: true, align: "center" })),
    note(M, -230, 860, 110, "Ship notes: how they meet, the slow burn, the moment it changes…", LILAC),
  );

  // Plot timeline: the big moments along an arrow, one per chapter.
  const T = chapterTop;
  items.push(
    text(M, T, 800, "Plot timeline", 32, BODY, serif({ bold: true })),
    text(M, T + 50, 860, "The big moments in order. Write which chapter each one lands in.", 16, PEBBLE, serif({ italic: true })),
    shape("arrow", M, T + 260, M + 880, T + 260, BODY, { width: 4 }),
  );
  const beats: [string, string][] = [
    ["Ch. 1\nThey meet", LEMON],
    ["Ch. 2\nForced together", PEACH],
    ["Ch. 3\nAlmost a kiss", LILAC],
    ["Ch. 4\nIt all falls apart", SKY],
    ["Ch. 5\nConfession", MINT],
  ];
  beats.forEach(([b, c], i) => {
    const x = M + i * 170;
    const above = i % 2 === 0;
    items.push(shape("ellipse", x + 72, T + 252, x + 88, T + 268, TAG_RED, { width: 4, fill: true }), note(x, above ? T + 120 : T + 290, 160, 110, b, c, 16));
  });

  const spots = [
    spot("Work page", (L + R) / 2, -560, 1),
    spot("Chapter Index", (L + R) / 2, chapterTop + 240, 1),
    spot("Ship map", 860, -560, 1),
    spot("Plot timeline", M + 440, T + 260, 1),
  ];
  return { items, look: { pattern: "plain", paper: "white" }, spots, focus: { minX: L - 20, minY: -920, maxX: R + 20, maxY: top + 24 + tags.length * ROW + 130 } };
}

/** A fresh board from a template (new ids every time). `hand`: new shapes are hand-drawn. */
export function buildTemplate(id: TemplateId, hand = false): TemplateBoard {
  switch (id) {
    case "story":
      return story();
    case "tasks":
      return tasks(hand);
    case "webtoon":
      return webtoon();
    case "character":
      return character();
    case "mood":
      return mood();
    case "timeline":
      return timeline();
    case "fic":
      return fic();
    default:
      return { items: [], look: { ...DEFAULT_LOOK }, spots: [], focus: null };
  }
}
