import type { Editor, Tool } from "../editor/editor";
import type { ShapeKind } from "../model/types";
import { ICONS, type IconName } from "./icons";
import { Spotlight } from "./spotlight";
import { keymap } from "./keymap";
import { shortcutRows } from "./shortcuts-list";

export interface ManualHooks {
  replayTour(): void;
  showBackups(): void;
  backupAll(): void;
  checkForUpdates(): void;
  togglePin(): void;
  openLayers(): void;
  openFind(): void;
  showRecent(): void;
  exportBoard(): void;
  showSpots(): void;
  toggleMiniMap(): void;
  openReplay(): void;
  openReader(): void;
  openComics(page?: "panels" | "library"): void;
  openPoses():void;
  openAcademy(): void;
  openAids(): void;
  present(): void;
  showBackground(): void;
  showPens(): void;
  /** Menu > Workspace > Preferences, optionally at one section ("general", "colors", "fonts", "toolbar", "saving", "keys"). */
  openPreferences(section?: string): void;
  /** Menu > Workspace > Customize toolbar (on phones: Preferences > Toolbar). */
  customizeToolbar(): void;
  /** Hide or show the tools (focus mode). */
  toggleFocus(): void;
  /** New board…: the template picker (the board opens in a new tab). */
  newBoard(): void;
  /** + Add > Link: ask for a web address and make a link card. */
  addLink(): void;
}

interface TopicAction {
  label: string;
  run: (editor: Editor, hooks: ManualHooks) => void;
  /** Close the guide after running (so she can try the tool right away). */
  close?: boolean;
}

export interface Topic {
  id: string;
  icon: IconName;
  title: string;
  keywords: string;
  /** Short steps or tips, shown as a list. */
  steps: string[];
  showMe?: string;
  actions?: TopicAction[];
}

const tool = (t: Tool): TopicAction["run"] => (e) => e.setTool(t);
const shape = (k: ShapeKind | "connector"): TopicAction["run"] => (e) => {
  e.shapeKind = k;
  e.setTool("shape");
  e.emit("tool");
};

const desktopTopics = (linux: boolean): Topic[] => [
  {
    id: "draw",
    icon: "pen",
    title: "Drawing and writing",
    keywords: "pen pencil ink write draw color colour size thick thin pressure",
    steps: [
      "Pick the pen (P) and draw anywhere on the board.",
      "With the tablet pen, press harder for a thicker line.",
      "Tap a color dot to change ink color, and a size dot for fine, medium or bold.",
      "Lines stay sharp when you zoom in, so you can write small details zoomed in.",
      "Tap the pen again for My pens: three saved pens you can switch to in one tap (or press 1, 2 or 3).",
    ],
    showMe: '[data-tour="pen"]',
    actions: [{ label: "Try the pen", run: tool("pen"), close: true }],
  },
  {
    id: "highlighter",
    icon: "highlighter",
    title: "Highlighter and My pens",
    keywords: "highlighter highlight marker mark underline see-through transparent favorite favourite saved pens presets 1 2 3 quick switch",
    steps: [
      "Pick the highlighter (M) and drag over writing or a note. It's see-through, so the words stay readable.",
      "It keeps its own color and size, so going back to the pen doesn't mix them up.",
      "Tap the pen or highlighter again for My pens: three saved pens. Tap one (or press 1, 2 or 3) to switch to it.",
      "To change a saved pen, set up the pen or highlighter the way you like, open My pens and tap “Save here” next to it.",
      "Hold the highlighter still at the end of a stroke to make it a straight line, handy for underlining.",
    ],
    showMe: '[data-tour="highlighter"]',
    actions: [
      { label: "Try the highlighter", run: tool("highlighter"), close: true },
      { label: "Open My pens", run: (_e, h) => h.showPens(), close: true },
    ],
  },
  {
    id: "colors",
    icon: "palette",
    title: "Colors, palettes and dashed lines",
    keywords:
      "color colour palette palettes theme pastel earthy bright gray wheel hex custom saturation brightness vivid delete remove eyedropper picker pick sample dashed dash dotted line opacity transparent transparency see-through fade note paper default canva copy paste style look format painter roller",
    steps: [
      "Tap a color on the toolbar. The little arrow next to the colors switches between your palettes.",
      "Use Menu > Workspace > Preferences > Colors to make palettes of up to 8 colors. “Add new color palette” starts from a copy, a theme (Pastel, Earthy, Bright, Grays) or just one color.",
      "Tap a color in a palette to change it on the color wheel: around the wheel is the shade, the middle is softer, and the slider makes it brighter or darker. You can type a hex code like #7466e8 too.",
      "Under “The whole palette”, Saturation makes every color grayer or more vivid at once, and Brightness makes them darker or lighter. “Reset colors to how they were” puts them back.",
      "The trash on a palette's card deletes that palette (tap it twice). Whitey's own palette always stays.",
      "The eyedropper (K) picks up any color on the board, even from a picture. Alt + click with the pen does it too. A picked color can join your palette.",
      "Dashed lines (D) makes the pen, lines, arrows and shape outlines dashed. Opacity (the checkered button) makes them see-through.",
      "Select things and tap Color to recolor them from your palette. Sticky notes get a soft, light version so the writing stays easy to read; “Note papers” has the five classic ones.",
      "To change many colors at once, select everything you want, tap Color and choose Shift colors. Slide to turn, soften, brighten or darken them together. Reset puts them back.",
      "To make things match, select one and choose Style > Copy style, then select the others and choose Style > Paste style. Each takes what suits it, such as colors, line thickness, dashes, brushes or fonts. Words and places stay the same.",
      "Preferences > Colors also sets the color new sticky notes and the highlighter start with.",
    ],
    showMe: "#palette-inline .swatches, #palette-compact",
    actions: [
      { label: "Make a palette", run: (_e, h) => h.openPreferences("colors"), close: true },
      {
        label: "Try dashed lines",
        run: (e) => {
          e.setTool("pen");
          if (!e.dash) e.toggleDash();
        },
        close: true,
      },
    ],
  },
  {
    id: "straighten",
    icon: "straighten",
    title: "Neat shapes: hold to straighten",
    keywords: "straighten neat clean shape line box rectangle square circle ellipse triangle arrow hold snap perfect rough draw panel",
    steps: [
      "Draw a line, box, circle, triangle or arrow with the pen, and at the end keep the pen still for a moment (without lifting it).",
      "Your rough drawing turns into a clean one in the same color. A straight line keeps following the pen until you lift it, so you can aim it.",
      "With Hand-drawn on in Shapes, it turns into a hand-drawn shape instead of a clean one. Triangles get straight sides either way.",
      "Select a line or arrow and drag either end. Undo (Ctrl+Z) restores the last change.",
      "Don't want it? Tap the pen again (My pens) and switch “Hold to straighten” off.",
    ],
    showMe: '[data-tour="pen"]',
    actions: [{ label: "Try it with the pen", run: tool("pen"), close: true }],
  },
  {
    id: "brushes",
    icon: "pen",
    title: "Brushes: pencil, watercolor, paint and your own",
    keywords: "brush brushes pencil charcoal pastel crayon ink calligraphy marker watercolor watercolour paint gouache oil airbrush spray splatter halftone comic manga clouds leaves foliage grass hatching lace sparkle glow import photoshop abr procreate brushset clip studio texture tip",
    steps: [
      "Tap the pen again to open My pens, then tap Brush. The tabs are Sketch, Ink, Paint, Comic, Effects and Mine. Comic has clouds, leaves, grass, hatching, lace and sparkle dust.",
      "Tap a brush and draw. Size makes that brush bigger or smaller, and Whitey remembers it for each brush. The fine, medium and bold dots still work.",
      "Watercolor, Wet wash and Marker get darker where strokes cross, like real paint.",
      "Save here in My pens keeps the brush with the color and size, so you can switch with 1, 2 or 3.",
      "To add your own, open Mine and choose Import brushes. Whitey reads Photoshop (.abr) and Procreate (.brush, .brushset) files, or a picture of a brush tip. Tick only the ones you want.",
      "A Procreate brush gets the width and thin ends of its own preview. Some keep their shape inside Procreate; those get a similar one from Whitey, and the import window says so. Colors that mix while wet aren't copied. For Clip Studio, save the brush tip as a PNG first.",
      "Drawings keep their look if you remove a brush. For the plain line, pick Pen in Sketch or Ink. Dashed lines need the plain Pen.",
    ],
    showMe: '[data-tour="pen"]',
    actions: [{ label: "Draw with the pen", run: tool("pen"), close: true }],
  },
  {
    id: "steady",
    icon: "pen",
    title: "Steady lines (stabilizer)",
    keywords:
      "steady stabilizer stabilization stabilise stabilize smooth smoothing shaky wobbly jitter sensitivity lag lazy mouse pen tablet lettering line art inking clean lines streamline",
    steps: [
      "Tap the pen again to open My pens. The Steady lines slider at the top goes from Off (lines follow every wiggle, as always) to 10 (very smooth).",
      "Higher levels smooth out shaky hands, which helps lettering and clean line art. The ink trails a little behind, and a dotted line shows it catching up.",
      "Lines always end where you lift the pen, and Hold to straighten still works.",
      "The highlighter has its own level: tap the highlighter again to set it. My pens remembers the level with each saved pen.",
      "It works the same with a mouse, which is the shakiest of all, so try 4 to 6 there. The eraser always stays right under the pen.",
      "Preferences > General has both sliders and a pad to try them on.",
    ],
    showMe: '[data-tour="pen"]',
    actions: [
      { label: "Try the levels", run: (_e, h) => h.openPreferences("general"), close: true },
      { label: "Draw with the pen", run: tool("pen"), close: true },
    ],
  },
  {
    id: "erase",
    icon: "eraser",
    title: "Erasing",
    keywords: "eraser rub remove delete mistake",
    steps: [
      "Pick the eraser (E) and rub over ink to remove exactly what it touches.",
      "If your pen has an eraser end, flip the pen over to erase, then flip back to draw.",
      "Click the eraser again to switch to “Whole strokes”, which removes a whole line at once.",
      "Bigger size dots make the eraser bigger.",
      "Sticky notes are never erased by accident; remove them with the lasso and Delete.",
    ],
    showMe: '[data-tour="eraser"]',
    actions: [{ label: "Try the eraser", run: tool("eraser"), close: true }],
  },
  {
    id: "fill",
    icon: "bucket",
    title: "Fill bucket",
    keywords: "fill bucket paint color colour inside area coloring pour gap leak circle loop around all parts at once lasso character",
    steps: [
      "Pick the Fill bucket (G) and a color, then tap inside a drawing or shape to color it. On a phone, it is under More.",
      "To fill many parts at once, draw a loop around them with the bucket, like around a whole character. Every closed part that is all the way inside gets the color. Then tap single parts to give them their own.",
      "The color goes under your lines. Sticky notes, words and pictures stay on top.",
      "Tap a colored part again with another color to change it.",
      "Closed parts inside, like eyes, stay empty when you tap around them. Tap them too, or draw a loop around everything.",
      "Small openings in your lines are closed for you. If Whitey says the area is open, close the line and tap again. If the drawing is larger than the screen, zoom out first.",
      "In a comic panel, the panel's edge closes the area too.",
      "The color is a layer of its own, so select it together with the lines to move both. The eraser leaves it alone, unless it is set to “Whole strokes”.",
    ],
    showMe: '[data-tour="fill"]',
    actions: [{ label: "Try the bucket", run: tool("fill"), close: true }],
  },
  {
    id: "smudge",
    icon: "smudge",
    title: "Smudge",
    keywords: "smudge blend smear mix soften shade shading finger color colour paint",
    steps: [
      "Pick Smudge (J) and drag over your drawing, like a finger over wet paint. On a phone, it is under More.",
      "It blends pen lines, shapes and the bucket's color. Put two colors side by side, then drag across the edge between them.",
      "Bigger size dots smudge a wider part. With a pen, press harder to pull the color further.",
      "Sticky notes, words and pictures are never smudged. Lock your lines in Layers to color and blend under them.",
      "The smudged part becomes a small picture, so it gets a little soft when you zoom in a lot. Everything around it stays sharp.",
      "The smudged part is a layer of its own, so select it together with the drawing to move both. The eraser works on it too.",
    ],
    showMe: '[data-tour="smudge"]',
    actions: [{ label: "Try smudging", run: tool("smudge"), close: true }],
  },
  {
    id: "undo",
    icon: "undo",
    title: "Undo and redo",
    keywords: "undo redo oops back mistake restore ctrl z y",
    steps: [
      "Undo (Ctrl+Z) takes back the last thing you did: drawing, erasing, moving, a new background or a removed spot.",
      "Redo (Ctrl+Y) puts it back.",
    ],
    showMe: '[data-tour="undo"]',
  },
  {
    id: "select",
    icon: "lasso",
    title: "Selecting, moving and resizing",
    keywords: "lasso filter handwriting select rectangle box marquee drag move resize bigger smaller scale handle corner shift",
    steps: [
      "Pick the lasso (L) and draw a loop around what you want. Or just tap one thing.",
      "Rather drag a box? Click the lasso again and pick Rectangle (S), then drag a box around things. The lasso button shows which one you're using.",
      "Tap the lasso again to choose what it picks up. Handwriting ignores pictures and highlighter. Choose Everything to select whole groups again.",
      "Drag inside the dashed box to move the selection.",
      "Drag a side to stretch a box or oval without turning it. A group with tilted artwork scales together so its angles stay the same.",
      "Use a corner to keep the proportions. For a single sticky note, hold Shift as you drag the corner.",
      "While you drag, pink guide lines show when edges or middles line up with things nearby. Hold Alt to move freely.",
      "Hold Shift while tapping or looping to add more to the selection.",
      "Press Delete to remove the selection, or Esc to let go of it.",
    ],
    showMe: '[data-tour="lasso"]',
    actions: [{ label: "Try the lasso", run: tool("lasso"), close: true }],
  },
  {
    id: "group",
    icon: "group",
    title: "Grouping",
    keywords: "group ungroup together combine join merge separate split duplicate copy multiple objects",
    steps: [
      "Pick the lasso and draw a loop around everything you want together, like a box and your drawing.",
      "Tap the purple Group button in the little bar above them (Ctrl+G). Now they move and resize as one.",
      "Tapping any part of a group selects the whole group. Tap Ungroup to split it again (Ctrl+Shift+G).",
      "Duplicate (Ctrl+D) makes a copy next to the original.",
      "In Layers, tap Select multiple, pick the layers you want, then tap Group at the bottom.",
    ],
    showMe: '[data-tour="lasso"]',
    actions: [{ label: "Try the lasso", run: tool("lasso"), close: true }],
  },
  {
    id: "layers",
    icon: "layers",
    title: "Layers",
    keywords: "layers list stack order front back top behind above below arrange reorder canva overlapping move multiple filter locked visibility search find select hidden drawing strokes duplicate delete",
    steps: [
      "Tap the Layers button or choose Menu > View & layers > View layers for a list of everything on your board. The top of the list is on top of the board.",
      "Tap a layer to select it. Whitey brings it into view if it’s off the screen.",
      "Tap Find layers to search a name or filter by frame, type and visibility or lock state. Reset clears the filters. Hidden layers keep their text and pictures private.",
      "Tap Select multiple, then tap a row to add it or remove it. Done keeps your selection. With a keyboard, Ctrl + click also works.",
      "Swipe the list to scroll. Drag the grip on the right of a row to move that layer up or down.",
      "A group is one layer. Tap its little arrow to see what's inside, then tap one item to pick just that one. Ungroup on that item takes it out of the group.",
      "Open the arrow next to Drawing to see individual strokes. Drag the grip beside one stroke to move just that mark.",
      "To move several layers together, select them, tap Move, choose Above or Below, then tap the destination layer. Undo restores their previous order.",
      "With something selected, the bottom of the panel has Duplicate and Delete (and Group or Ungroup when they fit).",
      "The eye on a row hides that layer from the board (and from exports); tap it again to show it.",
      "The lock keeps a layer from being picked, moved or erased, so you can trace over a reference picture. Tap it again to unlock.",
      "“Overlapping” shows only the layers that touch what you selected, handy on a busy board.",
    ],
    showMe: '[data-tour="layers"]',
    actions: [{ label: "Open Layers", run: (_e, h) => h.openLayers(), close: true }],
  },
  {
    id: "rotate",
    icon: "rotate",
    title: "Turning and recoloring",
    keywords: "fill inside solid rotate turn tilt angle spin upside down sideways recolor recolour color colour change selection",
    steps: [
      "Select something with the lasso. Tap Rotate in the little bar to turn it a quarter.",
      "Or drag the round handle under the dashed box to turn it any way. It clicks into place when it's upright or at 45°; hold Shift for 15° steps.",
      "Tap Color in the little bar to change the color of selected drawings and shapes. (Notes have their own paper colors, and text has its own A button.)",
      "For a box or another closed shape, Color also has Fill. Pick a color for the inside, or No fill to empty it.",
    ],
    showMe: '[data-tour="lasso"]',
    actions: [{ label: "Try the lasso", run: tool("lasso"), close: true }],
  },
  {
    id: "board-tools",
    icon: "boardFrame",
    title: "Organize your board",
    keywords: "continue next sequence numbers repeat pattern tile fill background copies tidy up ideas sticky notes list grid row column align spacing practice frame link back chapters make room list style checklist bullets copy share image overview focus frame contents select similar matching same color loose ink",
    steps: [
      "To repeat a drawing as a pattern, select it and tap Repeat. Drag across the area to fill, or start inside a comic panel to fill only that panel. Choose Rows or Staggered, set the gap and tap Add. Ungroup it to change single pieces.",
      "To add the next one in a row, select three or more pieces with even gaps and tap Continue. Spacing, colors that take turns and numbers such as Day 1, Day 2, Day 3 carry on. Tap it again for one more. The button only shows when Whitey sees a pattern.",
      "Select notes, pictures or drawings with the lasso and open Board tools. Tidy Up previews a layout before moving anything. Undo brings the whole selection back.",
      "Choose Make Room. Drag the divider and adjust the gap to preview what will move down or right. Apply once, or cancel to leave the board alone.",
      "Select one sticky note and choose List style. Highlight lines or style the whole note. Choose Checklist, Bullets or Plain and save. Tap a box with Select or Hand to tick it off.",
      "To send a selection or frame as a PNG, choose Copy as image on desktop or Share as image on Android. Check the preview first. Save PNG also works offline.",
      "Use Frame selection to name an area, or draw a Board frame from Shapes or Add. Drag its title to move the work together. Drag a corner to change the border. Remove frame only keeps the artwork.",
      "Select a frame and open Board tools to rename, export or present it. Use Move to frame or Leave frame on the items inside.",
      "Double-tap a frame title or choose Board tools > Focus frame. Other work dims so you can draw, select and erase in this frame. New marks belong to it, even in the margin. Done, Escape or Android Back returns to your previous view and tool.",
      "Select one item and choose Board tools > Select similar. Check the count, choose the view or the frame and turn off Same color to include other colors. Locked items, hidden items and partial groups stay out.",
      "Select a frame and choose Board tools > Check frame contents. Compare With frame and PDF page. Amber dashes mark loose ink. Tap the marks you want, then Attach ink. Undo detaches them together.",
      "Select a note and tap Add a link > Link on this board. Pick a frame or a saved Spot. Go to place takes you there. Back returns to your previous view and zoom.",
      "Choose Ideas to sticky notes from Shapes or Add to paste a list. For handwriting, select the ink and open Board tools. Review the lines and make separate notes or one checklist.",
      "Select a picture or sketch and choose Board tools > Practice from this. Trace the faded copy, then hide it and try again. Add just your drawing to the board.",
    ],
  },
  {
    id: "sections",
    icon: "duplicate",
    title: "Reuse part of a board",
    keywords: "copy section frame linked notes handoff selection loose ink editable my stuff placement bring reference peek pin",
    steps: [
      "Select a frame or a few items and choose Board tools > Copy section. The preview includes attached drawings even beyond the frame border. Tap a dashed amber stroke to bring it along, or choose Include loose ink.",
      "Tick a linked frame to keep its links working in the copy. Leave it behind and the notes still come with you. Hidden layers, folded branches and links to other tabs stay on the original board.",
      "Choose Place on board. Tap a spot, drag the preview or use the arrow keys, then choose Place copy. One Undo removes the entire copy.",
      "To reuse the same section later, choose My Stuff > Save selection. To borrow from another open board, find its frame in Open boards and choose Bring editable copy.",
      "Choose Hand off to save the reviewed section as an editable .whitey file. You can also choose Selection in Device handoff. Editable crops and panels can include artwork beyond their borders. Use a PNG to share only what you see.",
    ],
  },
  {
    id: "spots",
    icon: "spot",
    title: "Spots: saved places on the board",
    keywords: "spot spots bookmark bookmarks place saved chapter character page jump fly go to navigate slides outline",
    steps: [
      "Go to a place on your board and tap the Spots bookmark. You can also use Menu > View & layers > Saved places.",
      "Tap “Save this spot” and type a name, like “Chapter 3”. Press Enter.",
      "Tap a spot in the list to fly back to it, at the same zoom.",
      "The small buttons on a spot rename it, move it up the list, or remove it (removing a spot never changes the board).",
      "Spots are saved with the board, and they are the slides when you present.",
    ],
    showMe: '[data-tour="spots"]',
    actions: [{ label: "Open Spots", run: (_e, h) => h.showSpots(), close: true }],
  },
  {
    id: "present",
    icon: "present",
    title: "Presenting your board",
    keywords: "laser pointer spotlight fading ink hidden present presentation show slides slideshow full screen fullscreen pitch share meeting f5",
    steps: [
      "Menu > View & layers > Present (F5), or “Present spots” in the Spots list.",
      "Move board pans. Use the bottom menu for Laser, Spotlight, Hidden or Fading ink. Draw a temporary highlight and it fades in two seconds. These effects stay out of the saved board.",
      "If you saved spots, Whitey shows them in order: press the arrow keys (or Next and Back at the bottom) to glide from one to the next.",
      "Press Esc (or Exit) to stop. You're back where you were.",
    ],
    actions: [{ label: "Present now", run: (_e, h) => h.present(), close: true }],
  },
  {
    id: "background",
    icon: "background",
    title: "Board background",
    keywords: "background paper pattern grid dots lines ruled plain blank color colour white cream pink blue green night black",
    steps: [
      "Tap the Background button at the start of the toolbar (the little grid), or Menu > Workspace > Board background.",
      "Pick a pattern: dots, grid, lines (like a notebook) or plain.",
      "Pick a paper color: cream, white, blush, mint, sky or night.",
      "It's saved with the board. When you export with the Paper background, the export uses this paper color (the pattern isn't exported).",
    ],
    showMe: '[data-tour="background"]',
    actions: [{ label: "Choose a background", run: (_e, h) => h.showBackground(), close: true }],
  },
  {
    id: "dark",
    icon: "background",
    title: "Dark mode and Night paper",
    keywords: "dark mode light theme night black paper eyes evening white ink chalk invert device system appearance bright",
    steps: [
      "Open Menu > Workspace > Preferences > General. Under Light or dark, pick Light, Dark or Same as device. This changes the toolbar, menus and windows.",
      "In dark mode, new boards start on Night paper. Boards you already have keep their paper. To change one, open Board background and pick Night.",
      "On Night paper, Ink draws in a soft white called Chalk. On a sticky note, picture or painted shape, Ink stays dark so you can read it. A color you added yourself is drawn exactly as you picked it, and Whitey tells you if it is hard to see.",
      "Your drawings never change color on their own. If something would be hard to see on the paper you pick, Whitey tells you and offers to make it lighter or darker. Undo brings everything back.",
      "When you export a Night board on White, light ink is made dark so it shows. Pick Keep it light to leave it, or the Paper background to export the board as you see it.",
    ],
    actions: [
      { label: "Choose light or dark", run: (_e, h) => h.openPreferences("general"), close: true },
      { label: "Choose a background", run: (_e, h) => h.showBackground(), close: true },
    ],
  },
  {
    id: "notes",
    icon: "note",
    title: "Sticky notes",
    keywords: "note sticky memo text type write color paper reference attach picture tuck edge sticker pin peek photo",
    steps: [
      "Pick the sticky note (N), then click where you want it and type.",
      "Tap outside the note (or press Esc) when you're done.",
      "To edit it later, double-tap it with the lasso, or select it and tap Edit text.",
      "Select a note and tap Color to change its paper: any palette color (a soft version of it) or one of the classic papers.",
      "Resize a note with its corner handles to give the text more room.",
      "Select a single note with the lasso. In Board tools, choose Note & sticker to change its paper or sticker and add, paste or drop a picture. For a picture layer, choose Picture sticker.",
      "Drag a single note or picture to the glowing left or right edge, or use Board tools > Tuck to edge. Alt-drag on a PC to move it without tucking. Separate it from any group, panel or mind map first.",
      "Tap the sticker to peek, tick a task, or choose Keep open while you draw and zoom. Return brings it back to its old spot. Drag the sticker onto the board to place it elsewhere.",
      "Tucked cards are hidden layers. They stay saved with the board and out of exports and presentations. The eye in Layers also returns a card.",
    ],
    showMe: '[data-tour="note"]',
    actions: [{ label: "Add a note", run: tool("note"), close: true }],
  },
  {
    id: "text",
    icon: "text",
    title: "Text boxes",
    keywords:
      "text type write words title heading label font size bigger smaller bold italic highlight some words part align center middle right left color colour canva textbox add double tap click empty",
    steps: [
      "Pick Text (T) in the toolbar, then tap where you want to type. Tap outside the text (or press Esc) when you're done.",
      "With the lasso, double-tap an empty spot to type right there.",
      "Select text to see its bar, like in Canva: the font name picks its font, − and + make it smaller or bigger (tap the number for a list of sizes), B makes it bold, I slanted, the lines button lines it up left, in the middle or right, and A changes its color.",
      "To style only some words, open the text, select them and use B, I, A or Highlight. With nothing selected, the buttons change the whole text.",
      "Double-tap text (or tap Edit text) to change the words. Ctrl + B and Ctrl + I work while you type, too.",
      "Drag a corner to change the text size. Drag a side of an upright text box to wrap the words. Tilted text scales as one piece.",
      "Delete all the words and the text box goes away.",
    ],
    showMe: '[data-tour="text"]',
    actions: [{ label: "Add a text box", run: tool("text"), close: true }],
  },
  {
    id: "fonts",
    icon: "text",
    title: "Fonts for text",
    keywords:
      "font fonts typeface lettering serif sans mono monospace cursive handwriting handwritten script lora inter jetbrains caveat ttf otf woff add import install file family style own hand write letters neat messy shuffle random export word canva other apps",
    steps: [
      "Select a text box, then tap the font name at the start of its bar. Each font shows in its own letters: Whitey's five first, then yours.",
      "Whitey's fonts work the same on your computer and your phone: Classic (the usual one), Lora (book-like), Inter (plain), JetBrains Mono (even letters, for lists) and Caveat (handwritten).",
      "To use your own font, pick Add a font file… at the bottom of that list, or in Menu > Workspace > Preferences > Fonts, and choose a .ttf or .otf file. You can also drop font files onto the board.",
      "To make a font from your own handwriting, pick Make a handwriting font… in the same places. Write each letter between the lines with your pen, finger or mouse. Do as many as you like: letters you skip show in Caveat, and your letters are kept if you close the window. Writing them two or three times makes your text look more natural.",
      "Text in your handwriting is a little different each time, like real writing. Select it and tap Handwriting to make it neater or messier, or Shuffle for another version. To change a letter later, tap the pencil beside the font in Preferences > Fonts.",
      "To use your handwriting in other apps, tap Export beside it in Preferences > Fonts and save the file. On a computer, open the file and install it, and it joins the fonts in Word and other programs. On a phone, add the file in an app that takes your own fonts. After you change letters, export and install it again.",
      "Preferences > Fonts shows every font with a sample line, picks the font new text boxes start in, and removes fonts of yours you don't want in the list (text that already uses one keeps it).",
      "Save a copy as… takes your fonts along, so the board looks the same on another computer. If a board uses a font this device doesn't have, its text shows in Classic until you add that font.",
      "Sticky notes keep their own handwriting font.",
    ],
    actions: [{ label: "Open Preferences > Fonts", run: (_e, h) => h.openPreferences("fonts"), close: true }],
  },
  {
    id: "pdf-pages",
    icon: "pdf",
    title: "Add pages from a PDF",
    keywords: "import pdf document scan file reference pages grid",
    steps: [
      "Choose Menu > Boards & backups > Add PDF pages. On a phone, tap + Add > PDF pages. On desktop, you can drop a PDF onto the board.",
      "Choose an unlocked PDF up to 40 MB. Tap page previews or type numbers like 1, 3–5. Pick up to 12 pages at a time.",
      "Choose a row, column or grid and tap Add. Each selected page becomes a picture in a frame. The original file stays separate.",
      "Drag a frame title to move its page. Zoom out to see the other pages. Undo removes the batch in one step.",
      "Choose Menu > Export > Frames to PDF. Contents shows which marks will print and which get clipped at the page edge. Mark up opens the highlighter on an unlocked frame. Write with your pen, erase ink or undo a mark. Use the arrows for another page. Tap its name to fit it, or Done to leave.",
      "Tap the PDF button and check up to 24 pages. Use the arrows beside the previews to change the order just for this file. Save PDF makes one picture per page on white paper, with typed text you can search and copy.",
    ],
  },
  {
    id: "paste",
    icon: "picture",
    title: "Pictures, and copy and paste",
    keywords:
      "picture tool image photo upload file add insert paste copy cut ctrl+v ctrl+c ctrl+x picture image photo screenshot snip text type words layer drag drop file insert add canva font bigger svg vector icon gif animated animation play stop",
    steps: [
      "Pick the Picture tool (U) on the toolbar, click where the picture should go, and choose a file. Pick a few at once and they land in a little stack, each one its own layer.",
      "Copy a picture or a screenshot anywhere, click on Whitey and press Ctrl + V. It lands in the middle of your view as its own layer.",
      "You can also drag picture files onto the board.",
      "SVG drawings work too. Whitey turns them into a picture that stays sharp when you zoom in a few times.",
      "GIFs play while they are on the screen, and wait while you draw. Select one and tap Stop to keep it on its first picture, or Play to start it again. Add the .gif file itself: a copied GIF usually arrives as a still picture.",
      "Copied text becomes a text box. You can change its words, size, bold and color like any text box (see Text boxes).",
      "Drag a corner to make a picture bigger or smaller. It keeps its shape.",
      "Ctrl + C and Ctrl + V copy and paste things on your board too, and Ctrl + X cuts. Ctrl + Z undoes any paste.",
    ],
    showMe: '[data-tour="picture"]',
    actions: [{ label: "Try the Picture tool", run: tool("picture"), close: true }],
  },
  {
    id: "study",
    icon: "study",
    title: "Study covers: quiz yourself on a picture",
    keywords: "study cards cover hide reveal quiz test memorize learn exam flashcard occlusion tape answer label diagram school review",
    steps: [
      "Select a picture and tap Study. Drag over each part you want to hide, such as the names in a diagram, then tap Done.",
      "Tap a cover to see what's under it, and tap again to hide it. It works with Select, the Hand and in Present mode. You can write your guess on a cover first.",
      "Study > Show all or Cover all does every cover at once, also for several selected pictures. To add or take off covers, choose Study > Change covers.",
      "Covers move, turn and resize with the picture. Lock the picture in Layers to keep it in place while you study. When you open the board again, everything is covered.",
      "A picture you export shows covers as they are on the board, so cover all to share a quiz.",
    ],
    showMe: '[data-tour="lasso"]',
    actions: [{ label: "Try the lasso", run: tool("lasso"), close: true }],
  },
  {
    id: "flip",
    icon: "flip",
    title: "Flip and see-through pictures",
    keywords: "flip mirror reverse backwards left right upside down opacity see-through transparent transparency fade faded ghost trace tracing picture image drawing shape",
    steps: [
      "Select a picture, a drawing, a shape or a group, and tap Flip in the little bar. Choose Flip left to right or Flip upside down (or press Shift + H or Shift + V).",
      "A group flips as one piece. Sticky notes, text and link cards in it move to the mirrored place, but their words never turn backwards.",
      "Tap See-through on a selected picture to fade it (25%, 50%, 75% or the slider). It's handy for tracing over a reference picture. The pen, lines and shapes have the same slider.",
      "Undo (Ctrl + Z) takes back a flip or a fade like anything else.",
    ],
    showMe: '[data-tour="lasso"]',
    actions: [{ label: "Try the lasso", run: tool("lasso"), close: true }],
  },
  {
    id: "links",
    icon: "link",
    title: "Links: videos, pins, fics and songs",
    keywords:
      "link links url web address website youtube video pinterest pin fic fanfic ao3 wattpad spotify song music playlist embed card open browser ctrl+k paste",
    steps: [
      "Copy a link in your browser (a YouTube video, a Pinterest pin, a fic, a song) and press Ctrl + V on the board. It becomes a link card with the title, the site and a preview picture.",
      "Or tap + Add, then Link, and paste the address there.",
      "Tap Open in the little bar, the round button on the card's corner, or double-tap the card to see it in your browser. Videos and songs play there, not on the board.",
      "Any sticky note, text box, picture or shape can carry a link too: select it and tap the link button (or press Ctrl + K), then paste the address. A round button shows on its corner.",
      "The title and picture are saved with your board, so the card still looks right when you're offline. No internet? The card shows the address, and the link button can get the title and picture again later.",
    ],
    actions: [{ label: "Add a link", run: (_e, h) => h.addLink(), close: true }],
  },
  {
    id: "mind-maps",
    icon: "mindMap",
    title: "Mind maps",
    keywords: "topic outline branches brainstorm markdown fold expand list",
    steps: [
      "Select a sticky note and tap Mind map to grow from it. To start fresh choose Mind map in Shapes or + Add.",
      "Type a topic. Tap Idea or press Tab for a child. Next or Enter adds a sibling. Shift+Enter starts a new line.",
      "Drag a topic to move its branch. Fold hides the ideas beneath it. Expand brings them back. Delete removes the branch and Undo restores it.",
      "Choose Map for Balanced, Right or Down. Free keeps your placement. Show whole map fits it on screen.",
      "Paste an indented list on a topic to add branches. Map → Copy as list includes folded ideas too.",
    ],
  },
  {
    id: "tables",
    icon: "table",
    title: "Tables",
    keywords: "table row column cell grid spreadsheet excel google sheets markdown header schedule budget list paste math formula sum total average count add up calculate multiply divide equals pen write handwritten numbers read digits",
    steps: [
      "Choose Table in Shapes, or in Add on a phone, and type. Tab goes to the next cell and adds a row after the last one. Enter starts a new line.",
      "To change words, double-tap a cell. While you type, tap any other cell to go there.",
      "For a quick total, tap a cell in the column or row and choose Table → Total. Average and Count work too. The result goes at the end and changes with the numbers.",
      "Start a cell with = to do your own math. =SUM(B2:B5) adds up B2 to B5, and AVERAGE and COUNT work the same way. COUNTA counts cells with words too. =B2*3 or =(B2+B3)/2 work as well.",
      "While you type a formula, letters and numbers around the table show which cell is which. The cell then shows the result. Double-tap it to change the formula.",
      "Write numbers in empty cells with the pen and pause. Check what Whitey read, then tap Put in table. Change shows each number beside your writing, and Keep ink leaves it as it is. Undo brings the ink back.",
      "Whitey learns how you write your numbers from the ones you put in a table, and sums learn with it. If one is wrong, fix it under Change.",
      "For numbers you wrote earlier, or in cells that already have something, select the table and tap Read numbers. It uses the same reader on your device as Find.",
      "Select the table and tap a cell. Add row and Add column add one next to it. Table moves or deletes them, and has the header row and line thickness.",
      "Cell style changes the color, alignment and bold letters of that cell, its row, its column or the whole table.",
      "Drag a line to make a column or row bigger. Drag a side of the table to change all columns together.",
      "Color changes the lines. Hand-drawn makes them wobbly and the words handwritten.",
      "Copy cells in Excel or Google Sheets, or a Markdown table, and paste them on the board. Paste while typing to fill the cells from there.",
    ],
  },
  {
    id: "sums",
    icon: "inkText",
    title: "Answers for handwritten sums",
    keywords: "sum sums math maths calculate calculator answer equals handwriting handwritten pen write add plus minus times multiply divide brackets arithmetic homework solve",
    steps: [
      "With the pen, write a sum on one line and end it with =, like 12 + 5 =. Then pause.",
      "Check what Whitey read and tap it to put the answer after the =. Undo takes the answer away. Your writing stays as it is.",
      "If it read something wrong, tap Change and fix it. Not now closes it until you write another sum.",
      "It knows the numbers, + - × ÷ /, the decimal point and brackets. Write the signs apart from each other. Fractions, powers and roots are for Equation in Shapes.",
      "Whitey compares your writing with samples on this device, without AI or internet. It learns your signs from the answers you accept and the numbers you put in tables.",
      "The answer doesn't change when you change the writing. For sums that keep up with their numbers, use a table.",
    ],
  },
  {
    id: "equations",
    icon: "equation",
    title: "Equations with LaTeX",
    keywords: "equation formula latex tex math maths mathjax katex obsidian markdown fraction root power exponent matrix sum integral greek symbol dollar",
    steps: [
      "Choose Equation in Shapes, or in Add on a phone, and type LaTeX, such as \\frac{1}{2}. The picture above shows how it will look.",
      "New to LaTeX? Tap a button for a fraction, power, root or sign. Select something first to put it inside.",
      "Enter adds the equation, and Shift+Enter starts a new line. Double-tap an equation to change it.",
      "You can give it another size or color, and move, turn, group and export it like text.",
      "Copy for Obsidian gives you the equation between $$, ready for a note. Copying the equation on the board does the same in other apps. In the Equation window you can paste one from Obsidian, $$ included.",
    ],
  },
  {
    id: "excalidraw",
    icon: "handDrawn",
    title: "Excalidraw drawings and libraries",
    keywords: "excalidraw obsidian import open file excalidrawlib library libraries sticker stickers pack shapes convert plugin markdown",
    steps: [
      "Choose Menu > Open and pick an .excalidraw file, or drop one on the board. It opens in a new tab, and the file itself stays as it is.",
      "Everything becomes normal Whitey items you can move, recolor and erase. Hand-drawn shapes keep that look, with a new wobble.",
      "Whitey lists what it couldn't bring along, such as a missing picture.",
      "Drawings from Obsidian's Excalidraw plugin (.excalidraw.md) open too. Their pictures are separate files, so add those yourself.",
      "For ready-made stickers, download a library from libraries.excalidraw.com. Then choose Menu > Comics & replay > Lettering, script & My Stuff, open My Stuff and tap Add an Excalidraw library. Tick the ones you want.",
      "Libraries are made by many people. Check with the maker before you sell something that uses one.",
    ],
    actions: [{ label: "Open My Stuff", run: (_e, h) => h.openComics("library"), close: true }],
  },
  {
    id: "connectors",
    icon: "connector",
    title: "Sticky connectors",
    keywords: "connector attach route elbow curved branch relationship label slide move position insert step make room",
    steps: [
      "Choose Connector from Shapes or + Add, or press C. Drag between two notes, pictures, shapes, text boxes, link cards or groups.",
      "Drag from an item into blank space. Choose Sticky note or Text box to add an idea and type it right away. One Undo removes both. Keep arrow leaves the end free.",
      "Filled dots follow the items when you move them. Drag a dot to a different item or into empty space to free that end.",
      "Select a connector attached at both ends. Choose Insert step, name the shape or sticky and check the preview. If space is tight, try Make Room. Undo restores the arrow and spacing together.",
      "Tap Connector on the selection bar. Choose Straight, Curved or Elbow, pick the arrowheads, type a label and tap Apply. The label appears in Layers and Find.",
      "Drag the label to slide it along the line. Near the middle it snaps back to its usual place.",
      "To move or rotate an attached line on its own, select it and choose Detach. Undo restores the connection.",
      "For automatic pen connections, open Preferences > General and turn on Connect on hold. Draw between two items and hold still to straighten the line.",
    ],
    actions: [{ label: "Draw a connector", run: shape("connector"), close: true }],
  },
  {
    id: "shapes",
    icon: "rect",
    title: "Shapes and arrows",
    keywords: "shape rectangle box square ellipse circle line arrow sketch sketchy hand-drawn wobbly rough excalidraw doodle endpoints vector detach rotate fill organize straight diamond triangle edit label ink outline alignment guides equal spacing gaps combine join union merge cut out subtract hole round corners sharp pill shadow",
    steps: [
      "Pick a shape and drag on the board. Line and Arrow keep their ends where you draw them, even over other items.",
      "Select the line. Drag a ring to move that end, drag the middle to move both, or drag the round arrow to rotate. For ends that follow other items, choose Connector.",
      "Choose a box, ellipse, diamond or triangle in Shapes or Add. Double-tap it with Select or use Edit label. Shift+Enter starts a new line.",
      "For a hand-drawn look, turn on Hand-drawn in Shapes or Add. Every shape gets its own wobble and shading. For shapes you already have, select them and tap Hand-drawn; tap it again for Draw it again or Clean lines.",
      "To make one shape out of several, select them and tap Combine. Join into one shape keeps the look of the top one. Cut out the top shape takes it away from the one below, for example to make a ring.",
      "Tap Corners to make corners sharper or rounder, and to turn on a soft shadow. Copy style takes both along.",
      "For pen marks, select one outline and choose Turn into shape. Choose a preview and tap Apply. Undo restores the original ink.",
      "Drag items to match gaps, centers or edges. Hold Alt to move freely or turn off Alignment guides in Preferences.",
      "Hold Shift to draw a square or circle, or to aim a line in 45° steps.",
      "Shapes take the current ink color. Send a box to the back to frame notes.",
      "Or draw a rough shape with the pen and hold still at the end: it turns neat (see Neat shapes).",
    ],
    showMe: '[data-tour="shape"]',
    actions: [
      { label: "Box", run: shape("rect"), close: true },
      { label: "Arrow", run: shape("arrow"), close: true },
    ],
  },
  {
    id: "navigate",
    icon: "hand",
    title: "Moving around and zooming",
    keywords: "pan scroll move around zoom in out fit view hand space wheel mouse lost",
    steps: [
      "Scroll with the mouse wheel to move up and down (Shift+wheel for sideways).",
      "Hold Space and drag, or use the hand (H), to slide the board around.",
      "Hold Ctrl and scroll to zoom in and out.",
      "Rather zoom with the wheel? Pick Zoom in and out in Menu > Workspace > Preferences > Keyboard shortcuts > Mouse wheel. Then Ctrl+wheel scrolls.",
      "Lost? The corners button (Shift+1) fits everything back into view. Click the % to go back to 100%.",
    ],
    showMe: ".zoom-box",
    actions: [{ label: "Fit everything in view", run: (e) => e.fitToContent() }],
  },
  {
    id: "pin",
    icon: "pin",
    title: "Keeping Whitey on top",
    keywords: "pin always on top window front other apps float stay",
    steps: [
      "Click the pin (Ctrl+T) to keep Whitey above your other windows.",
      "Make the window smaller and put it at the side of the screen as a notepad.",
      "Click the pin again to make it a normal window.",
      linux ? "On Wayland, use your desktop’s window menu if pinning or restoring a position is unavailable."
        : "Whitey remembers the pin, its size and its place on the screen for next time.",
      "The same switch is in Menu > Workspace > Preferences > General, under Window.",
    ],
    showMe: ".pin-btn",
    actions: [{ label: "Pin or unpin now", run: (_e, h) => h.togglePin() }],
  },
  {
    id: "startup",
    icon: "power",
    title: "Opening Whitey when the computer starts",
    keywords: "startup start up boot turn on computer pc windows login sign in open automatically autostart launch",
    steps: [
      "Whitey doesn't open by itself unless you want it to.",
      "Under Window in Menu > Workspace > Preferences > General, switch on “Open Whitey when Windows starts”. Switch it off the same way.",
      "When it's on, Whitey opens a moment after you sign in to Windows, just as you left it: same board, same window size and place, pinned if you pinned it.",
    ],
    actions: [{ label: "Open the switch", run: (_e, h) => h.openPreferences("general"), close: true }],
  },
  {
    id: "saving",
    icon: "save",
    title: "Saving and backups",
    keywords: "save saved autosave backup restore lost file open copy folder documents storage cleanup unused hidden all boards everything uninstall reinstall new computer phone",
    steps: [
      "Everything is saved by itself as you work. The bottom-left corner shows “Saved”.",
      "In Menu > Workspace > Preferences > Saving you can choose to save right away (the default), every 30 seconds, every minute, every 5 minutes or only when you press Save. Whitey always saves when it closes.",
      "Whitey also keeps backup copies: every time it starts and every 10 minutes while you draw (Preferences > Saving can make that 5 or 30).",
      "Open Menu > Boards & backups > Restore a backup to see them. Tap one to see a picture of it, what's in it and how it compares with your board now, before you restore it (and you can undo that).",
      "Choose Menu > Boards & backups > Back up all boards to save every board in one file, with its pictures and fonts, My Stuff, scripts and your preferences. Keep that file somewhere else, such as another drive or an online folder. Restore all boards shows what's in the file and adds what you choose. It never replaces a board that's already here. Whitey reminds you every two weeks if something changed (Preferences > Saving).",
      "To switch devices, choose Menu > Boards & backups > Device handoff. Save a handoff, move the .whitey file yourself, then choose To here on the other device. Compare the codes and open a new tab. The copies save independently.",
      "Choose Menu > Boards & backups > Save a copy to keep a separate file. To load the file, choose Menu > Open.",
      "Visible items only leaves hidden layers, folded branches and tucked references out of a shared copy. The original keeps everything.",
      "Preferences > Saving > Review files checks for unused pictures and fonts. Removing them is permanent.",
      "Menu > Boards & backups > Recent boards shows the last 8 board files you opened or saved, with a little picture of each.",
      linux ? "The Linux Flatpak keeps boards and backups in its private app folder. Use Back up all boards before removing app data."
        : "Your board lives in Documents > Whitey.",
    ],
    actions: [
      { label: "See backups", run: (_e, h) => h.showBackups(), close: true },
      { label: "Back up all boards", run: (_e, h) => h.backupAll(), close: true },
      { label: "Recent boards", run: (_e, h) => h.showRecent(), close: true },
      { label: "Saving choices", run: (_e, h) => h.openPreferences("saving"), close: true },
    ],
  },
  {
    id: "preferences",
    icon: "settings",
    title: "Your own keys and settings (Preferences)",
    keywords: "preferences settings options customize custom keyboard shortcuts keybinds hotkeys keys rebind change reset autosave interval mouse wheel scroll zoom side button buttons back forward macro gaming",
    steps: [
      "Menu > Workspace > Preferences (or Ctrl + comma) opens your settings.",
      "Keyboard shortcuts: click a key, then press the new keys. Esc cancels. The + gives an action a second key, and the little × on a key removes it.",
      "If the keys already belong to something else, Whitey asks: swap them, use them here, or cancel. Nothing ends up with two jobs.",
      "Side buttons on your mouse (back and forward) can be shortcuts too: click a key cap or the +, then press the side button. Hold Ctrl, Alt or Shift with it for more. A mouse with even more buttons needs its own app to make those buttons press keys, and then you set those keys here.",
      "Mouse wheel (at the top of Keyboard shortcuts): make the wheel scroll the board up and down, or zoom in and out. Ctrl+wheel does the other one.",
      "The round arrow puts one shortcut back, and Reset all shortcuts puts them all back. Tooltips, menus and this guide show your keys.",
      "Colors has your palettes and the start colors for notes and the highlighter. Fonts has your fonts and the one new text starts in. Toolbar moves and hides buttons. Saving picks how often your board is saved and backed up. General has Hold to straighten, Steady lines, Keep Whitey on top." + (linux ? "" : " You can also open Whitey when Windows starts."),
    ],
    actions: [
      { label: "Change shortcuts", run: (_e, h) => h.openPreferences("keys"), close: true },
      { label: "Open Preferences", run: (_e, h) => h.openPreferences(), close: true },
    ],
  },
  {
    id: "toolbar",
    icon: "toolbar",
    title: "Menu and toolbar buttons",
    keywords: "menu command search toolbar customize customise buttons move reorder hide show position top bottom left right side dock focus hide ui clean tools rearrange",
    steps: [
      "Open Menu for New, Open, Save and Export. Choose a category for more commands. Use the back arrow to return.",
      "Press / in the menu to search by name or shortcut. Try “layers” or “PDF”. Use the up and down arrows to move through results and Enter to choose one.",
      "Esc clears a search or takes you back from a category. Press Esc on the main list to close the menu.",
      "Menu > Workspace > Customize toolbar makes the buttons wiggle. Drag one to move it, or click it to hide it (it gets an eye with a line). Click it again to bring it back.",
      "“Where it sits” puts the toolbar at the top, at the bottom, or down the left or right side.",
      "Hidden tools still work from their keys, and things like Layers, Find and Help are always in the Menu. The Menu itself can't be hidden.",
      "Press Done (or Esc) when it looks right. Reset puts every button back where it started.",
      "Want the whole board to yourself? Menu > Workspace > Hide the toolbar (Ctrl + \\) clears it away. Press it again, Esc, or “Show the toolbar” to bring it back.",
      "Preferences > Toolbar has the same choices as a list, if you'd rather tick boxes.",
      "Commands you choose often from inside a category also show under You use often, on the first page of the Menu. Nothing else moves. Whitey counts them on this device only. Forget what it learned under Preferences > General clears them.",
    ],
    showMe: '[data-tour="menu"]',
    actions: [
      { label: "Customize toolbar", run: (_e, h) => h.customizeToolbar(), close: true },
      { label: "Hide the toolbar", run: (_e, h) => h.toggleFocus(), close: true },
    ],
  },
  {
    id: "boards",
    icon: "boards",
    title: "More than one board: tabs",
    keywords: "tabs tab group groups vertical side boards board list directory folder folders star starred sidebar side panel put away new blank template templates story planner webtoon episode character sheet mood timeline fic fanfic fanfiction planner archive ao3 ship chapters word count kudos another second switch close reopen rename move ctrl+n ctrl+w ctrl+tab recently closed",
    steps: [
      "Each board has its own tab along the top, like a web browser. Click a tab to switch boards. Your first board is called “My board”.",
      "The + at the end of the tabs (or Menu > New) starts a new board. You can start blank or choose a template such as Story planner, Webtoon episode, Character sheet, Mood board, Story timeline, Task board or Fic planner (archive style). Fic planner has space for tags, a chapter index, a ship map and word goals. Ctrl + N starts a blank one straight away.",
      "Double-click a tab to rename it. Drag a tab sideways to move it. With many tabs open, turn the mouse wheel over them to see the rest.",
      "To group tabs, right-click one and choose Add to a group. Click the group's name to fold its tabs away or show them, and right-click it to rename, ungroup or close them. A group is also a folder in Boards.",
      "Prefer a list? Right-click a tab and choose Tabs down the side. It is also in Preferences > General. A narrow window keeps the tabs along the top.",
      "Boards, to the left of the tabs, lists every board you have, open or closed. Click one to open it. Click Boards again (or press B) to hide the list. Pictures on a board are never listed.",
      "Use New folder to sort your boards, then drag a board onto a folder. Point at a board and click ⋯ to rename it, star it or move it. Starred boards are also at the top.",
      "The × on a tab (or Ctrl + W) closes it. The board stays in Boards. Ctrl + Shift + T reopens the last tab you closed.",
      "To hide a board you no longer need, close its tab, then choose ⋯ > Put away. It moves to Put away at the end of the list. Nothing is deleted.",
      "Ctrl + Tab and Ctrl + Shift + Tab go to the next and previous tab. Each board keeps its own Undo while Whitey is open.",
      "Menu > Open and Menu > Boards & backups > Recent boards open the file in a new tab. Your other boards stay as they are.",
      ...(linux ? [] : ["You can also double-click a .whitey file in Windows. Whitey keeps your changes in the board, not in that file. Double-click the same file again to go back to that board."]),
      "If you save only when you press Save, Whitey asks “Save your progress first?” before a new board. Preferences > Saving can make it ask every time.",
    ],
    showMe: '[data-tour="new-board"]',
    actions: [{ label: "New board", run: (_e, h) => h.newBoard(), close: true }],
  },
  {
    id: "ink-text",
    icon: "inkText",
    title: "Turn handwriting into text or a mind map",
    keywords: "make it text pen writing convert ink typed handwriting recognition lasso mind map topic branch learn correct misread name remember forget",
    steps: [
      "Use the lasso to circle pen writing, then choose Make it text. Start with a few clearly spaced lines.",
      "Compare each line with the pen marks. Pick a suggestion or type a correction. Clear a line to leave just that line in ink.",
      "Whitey remembers the words you correct, on this device only. The next time it reads one the same way, it fills in your word and shows what it read as a choice. To start over, use Forget what it learned under Preferences > General.",
      "Text box keeps your line breaks. Mind map turns the first filled line into a main topic and the rest into branches.",
      "Choose an existing topic to add every filled line under it. Select a topic along with the ink to choose it automatically.",
      "Tick Keep original ink to keep both versions. Otherwise Undo brings the pen marks back in one step.",
      "Reading uses the same on-device reader as Find. If it’s unavailable, you can still type in each line.",
    ],
    actions: [{ label: "Select", run: tool("lasso"), close: true }],
  },
  {
    id: "tasks",
    icon: "brainDump",
    title: "Task board and Brain dump",
    keywords: "task tasks to do todo doing done kanban columns cards plan project list brain dump thoughts mind chores homework",
    steps: [
      "Choose Task board when you start a new board. It has three columns: To do, Doing and Done. If new shapes are set to Hand-drawn, the columns are too.",
      "Cards are ordinary sticky notes. Drag one to the next column as you go.",
      "Brain dump makes many cards at once. Find it under + Add or Shapes. Write one thought per line and tap Choose cards. Untick what you don't want, then add the rest to To do.",
      "Already wrote it by hand? Select the writing, open Board tools and choose Brain dump. Check the words, and each written line becomes a thought. Your handwriting stays on the board.",
      "The columns grow when they're full. On a board without a To do column, Brain dump adds the three columns in an empty spot.",
      "Lines with a date also show in Find > Dates. Cards in Done don't.",
    ],
    actions: [{ label: "Pick a new board", run: (_e, h) => h.newBoard(), close: true }],
  },
  {
    id: "dates",
    icon: "bell",
    title: "Dates and reminders",
    keywords: "date dates reminder remind deadline due calendar tomorrow today schedule event alarm notification bell",
    steps: [
      "Open Find and choose Dates. It lists the dates written on this board, soonest first. Tap one to go there.",
      "Whitey notices dates like Jan 9, 9 January, 2027-01-09 and 1/9/2027, in notes, text, tables, shape labels and handwriting it can read. Ticked lines and cards in Done are left out.",
      "Words like tomorrow or Friday mean another day later, so Whitey writes the day behind them, like “tomorrow (Dec 29)”. It does that in Brain dump, and in a note or text box when you take the reminder it offers.",
      "Tap the bell beside a date to set a reminder. Whitey suggests a time and remembers which one you like.",
      "Whitey can only remind you while it's open. If it's closed then, you'll see the reminder the next time you open it. For something you can't miss, use your phone's alarm or calendar too.",
      "When you write a date, Whitey offers a reminder. Let it pass three times and it stops asking. The bell still works.",
      "Reminders stay on this device. They aren't in your board files or backups.",
    ],
    showMe: ".find-btn",
    actions: [{ label: "Open Find", run: (_e, h) => h.openFind(), close: true }],
  },
  {
    id: "find",
    icon: "search",
    title: "Finding an idea you wrote",
    keywords: "find search look where word idea ctrl+f locate lost text note handwriting pen written unchecked checklist task frame backlinks",
    steps: [
      "Press Ctrl+F (or the magnifier button at the top) and type a word.",
      "Choose Open boards to look across open tabs. Tap a result to preview it. Pin a frame or Spot beside your sketch. Use + and − to zoom the reference, or collapse it with the top −.",
      "Clip a detail makes a separate image. Drag a box, choose whether to dim it for tracing and tap Place copy. Undo removes it. The picture stays even if you edit or delete the source.",
      "Select a note, picture, shape or text and use Add a link > Link to another board. Pick a frame or Spot. Follow it with Go to place. Back restores your tab, view and tool. Links between tabs stay on this device.",
      "Menu > Boards & backups > Backlinks lists items in open tabs linking here. Choose a source and tap Back to return.",
      "Find also searches shape labels. Choose Unchecked to see unfinished lines by frame. Pick a line, tick its box on the sticky and tap Back to return.",
      "Matches have a yellow mark. Whitey glides to the first one.",
      "Press Enter for the next one and Shift+Enter for the one before (or the arrow buttons). The bar shows “2 of 5”.",
      "Capitals and accents don't matter: “cafe” finds “Café”.",
      ...(linux ? [
        "Handwriting is read by a small reader built into Whitey, on this computer with no internet and nothing to download. It knows English and Filipino letters. Clear writing reads best, so if a word isn't found, try just the start of it.",
      ] : [
        "Handwriting is read by Windows' own handwriting reader, on this PC with no internet. Neat print reads best; joined-up or messy writing and Tagalog words can be read wrong, so if a word isn't found, try just the start of it.",
        "If Find says handwriting can't be read, add Handwriting for English in Windows Settings > Time & language > Language & region (Language options).",
      ]),
      "Press Esc or × to close it.",
    ],
    showMe: ".find-btn",
    actions: [{ label: "Find something", run: (_e, h) => h.openFind(), close: true }],
  },
  {
    id: "export",
    icon: "exportImage",
    title: "Exporting a picture or PDF",
    keywords: "export download png jpg jpeg svg pdf picture image share print post transparent background selection search copy text",
    steps: [
      "Choose Menu > Export or press Ctrl+Shift+E.",
      "For several pages, choose Frames to PDF. Check the frames, adjust the order and save. Mark up lets you draw on the board first.",
      "Choose what: the whole board, just what you selected with the lasso, or what's on screen now.",
      "Choose the format: PNG for sharing, JPG for a smaller file, SVG to stay sharp at any size (opens in Canva), PDF for printing.",
      "In a PDF, you can search, select and copy typed text. Handwriting stays part of the picture.",
      "Pick a size (2× is sharp on most screens) and a background: white, paper, or see-through (PNG and SVG).",
      "The preview shows exactly what you'll get. Press Export and choose where to save it.",
    ],
    actions: [{ label: "Export now", run: (_e, h) => h.exportBoard(), close: true }],
  },
  {
    id: "updates",
    icon: "update",
    title: "Updates",
    keywords: "update new version install upgrade notification later changelog what's new release notes",
    ...(linux ? {
      steps: [
        "New versions come through Flatpak, with your other apps. Your software app may install them for you.",
        "To update now, close Whitey, open a terminal and run flatpak update.",
        "Installed Whitey from a downloaded file? It gets no updates until you switch it over once. The Linux guide on the Whitey website has the two commands.",
        "Your boards and backups stay in the app folder.",
      ],
    } : {
      steps: [
        "When a new version is ready, Whitey shows you what's new in a little window (and a Windows notification if Whitey is in the background).",
        "Choose “Update now” (your board is saved first and Whitey reopens by itself) or “Update later”.",
        "Later? The green “Update ready” label at the bottom stays until you update, and Whitey asks again next time it starts.",
        "Nothing is installed unless you say so. Whitey works fine offline.",
        "Choose Menu > Help & updates > Check for updates to check now. Release notes lists the changes, newest first.",
      ],
      actions: [{ label: "Check for updates", run: (_e, h) => h.checkForUpdates(), close: true }],
    }),
  },
  {
    id: "explore",
    icon: "minimap",
    title: "Explore the mini-map",
    keywords: "map minimap overview navigate lost spot jump viewport corners",
    steps: [
      "Open Menu > View & layers > Mini-map. On the desktop you can also press Shift+M or move the button in Customize toolbar.",
      "Tap anywhere to glide there. Drag the purple frame to pan. A pink dot jumps to a saved Spot at its original zoom.",
      "Zoom out until the frame names stay large. Tap a name to focus. Back returns to your last view. Close names share the space, so zoom in or open Frame overview to see them all.",
      "Open Frame overview to search by name. Tap a thumbnail to jump, then Back to return. Clear the search to drag the handles or use the arrows to change presentation order.",
      "The corners button fits the whole board. The map hides while presenting or hiding the toolbar.",
    ],
    actions: [{ label: "Toggle mini-map", run: (_e, h) => h.toggleMiniMap(), close: true }],
  },
  {
    id: "academy",
    icon: "tour",
    title: "Drawing Academy",
    keywords: "learn practice lesson beginner plane gesture manhwa first strokes simple faces shapes hands proportions",
    steps: [
      "Start in Menu > Drawing Academy. Try Paper plane, then move from shapes to faces, hands and figures. Pick any lesson. On a phone, tap All lessons.",
      "Watch the purple strokes, then try them on the pad. Replay the step as often as you like. Slide Guide to zero and see if you can draw it from memory.",
      "Undo removes a line. Retry clears your practice drawing. You can undo Retry too.",
      "Finish lesson remembers your progress on this device. Use Add to board before closing to keep your drawing as editable pen strokes. The example stays on the pad.",
    ],
    actions: [{ label: "Start practicing", run: (_e, h) => h.openAcademy(), close: true }],
  },
  {
    id: "aids",
    icon: "straighten",
    title: "Drawing aids and rulers",
    keywords: "ellipse oval perspective vanishing points mirror symmetry bend curve ruler steady snap",
    steps: [
      "Choose Menu > Drawing aids. Set Steady lines for the pen or highlighter. Pick a ruler and use Adjust ruler to move its dots. Recenter puts the guide back in view.",
      "Try Symmetry for a butterfly. Move the center dot or turn the line with either end. Undo removes both halves together.",
      "For a street, choose Perspective and aim toward either dot. Switch to one point to draw a room. Vertical edges work in both modes.",
      "Start near an Ellipse or Curve to follow its edge. Start farther away for a free line. Turn Snap off to practice by eye.",
      "Minimize keeps the ruler active. Close turns it off. Finished lines stay on the board, and rulers stay out of exports.",
    ],
    actions: [{ label: "Try drawing aids", run: (_e, h) => h.openAids(), close: true }],
  },
  {
    id: "poses",
    icon: "pose",
    title: "Draw with Whitey",
    keywords: "beginner sketch learn reference anatomy poses camera perspective trace hands fingers full body mannequin practice joints grip shape light mixer proportions nails wrist linked hands",
    steps: [
      "Pick a hand or full body and try Guided sketch. Start with the big shapes. Draw over the guide, then tap Next when you feel ready. Hide the guide to see your own lines.",
      "Drag a dot to pose the figure or pick a joint for precise angles. Drag the empty space to turn it. Camera has front, back and side views, perspective and zoom.",
      "Show me demonstrates the first line. Each step leaves your pen marks in place. Skip ahead, go back or close the lesson whenever you like.",
      "Turn on Fade as I draw to lighten the reference with each new stroke. The guide comes back at the start of the next step.",
      "In Full body, pin a wrist or foot under Hold in place. Plant feet levels both feet. Choose an arm or leg to mirror it to the other side. Release a pin if you need more reach.",
      "Undo pose and Redo pose let you experiment without changing the board. Try High five or Conversation to place two figures, then edit each separately.",
      "Use Close hand for a quick grip. Drag moves a joint. Slide bends it as you move sideways. In Ring, select a dot, choose the angle and turn the ring. Reset joint starts that part over.",
      "Use Shape to blend hand types and adjust each finger, the palm, wrist or nails. Turn the hand around to see the nails. Drag the sphere in Light to study shadows.",
      "For a figure, choose Hands and pick one or both wrists. Use a hand on this board or pose fingers up close. Apply to figure keeps the fingers linked when the body moves.",
      "Trace lets you choose shading, outlines or construction lines. Lower opacity for tracing. Lock keeps the reference in place and out of the eraser’s way.",
      "To change a placed guide, open Draw with Whitey and choose it from On this board, even when locked. You can also double-tap an unlocked pose with the lasso. Save poses in My Stuff to reuse on other boards.",
      "Editable board files keep your guides. Guides stay out of rendered exports and time-lapses by default. Turn on Include in exports if the pose is part of the finished artwork.",
    ],
    actions:[{label:"Draw with Whitey",run:(_e,h)=>h.openPoses(),close:true}],
  },
  {
    id: "dialogue",
    icon: "dialogue",
    title: "Letter a comic or reuse artwork",
    keywords: "webtoon manhwa system status window level up text message double joined fluffy scream sad dark monster glow phone radio heart love flash ribbon banner shaky rounded balloon bubble tail speech dialogue thought script sound effects sfx lettering library favorites My Stuff",
    steps: [
      "Choose Menu > Comics & replay > Lettering, script & My Stuff. Pick a balloon style and type your line. Drag the purple handle to point the tail, or connect it to a second balloon in the same panel. Double-tap the words to edit them.",
      "Double splits your lines over two joined rounds. System is a glowing game window, Message is a chat bubble (Flip moves its corner), Flash suits strong thoughts and Dark suits monsters and villains.",
      "Try Sound effect for curved words, a gradient, speed lines or a burst. Select the lettering and choose Panel to let it overflow a border.",
      "In Script, paste one line per balloon. Try Yuna (thought): Is that him? or SFX: THUD. Every newer balloon name works in brackets too, as in Rin (phone): Hello? or (system): Level up! Set character colors and fonts before placing. Drag each line onto a panel. Tap a checked line to find it again.",
      "Select artwork and choose My Stuff. Name the selection, choose a folder and save. Tap a saved design, or hold and drag it, to place a new editable copy on any board.",
      "The script draft stays with this board tab on this device. My Stuff is local too. Only artwork placed on the board travels in the Whitey file.",
    ],
    actions: [{ label: "Comic tools", run: (_e, h) => h.openComics(), close: true }],
  },
  {
    id: "panels",
    icon: "panels",
    title: "Crop pictures and draw in panels",
    keywords: "layout layouts row ready-made crop clip mask panel border split diagonal reader webtoon episode scroll export strip slice zip",
    steps: [
      "Select a picture with the lasso and choose Crop. Choose a box, a circle or a freehand outline. Drag inside to move the window, use a corner or Zoom to resize, then apply. Restore original undoes the crop at any time.",
      "Start a Webtoon episode or select a rectangle or ellipse and choose Panel. Select it with artwork and choose Clip to use the shape as a mask. Start a stroke inside to contain it. Select the border to move all its contents.",
      "For ready-made panels, open Menu > Comics & replay > Panel layouts. Tap a row and it lands below your last panel, at the same width. Tap more rows to build an episode, or hold and drag a row to start somewhere else. To add to another strip on the board, select one of its panels first.",
      "In Panel, drag across the preview to cut at any angle. Hold Shift to snap. Adjust the gap or cut one side again. Change Space above row to move that row and the panels below it together. Select artwork and choose Panel > Allow overflow to cross a border. Detach artwork or release the mask to keep the art on its own.",
      "Open Menu > Comics & replay > Panels & reader to scroll, choose a phone ratio and tap a panel to return to it. Only panel contents and attached overflow appear. Choose a single panel, an entire strip, or a slice height to download numbered PNGs together.",
      "Name panels in the panel editor. Use Panel navigator to jump by thumbnail. When exporting slices, open Preview slices & adjust cuts to review each file. Move the cut if a line crosses a balloon.",
      "Editable Whitey files contain the original pictures. Share a rendered export to keep the cropped areas out. Check the time-lapse before sharing earlier edits.",
    ],
    actions: [
      { label: "Panel layouts", run: (_e, h) => h.openComics("panels"), close: true },
      { label: "Panels & reader", run: (_e, h) => h.openReader(), close: true },
    ],
  },
  {
    id: "replay",
    icon: "movie",
    title: "Record a time-lapse",
    keywords: "replay recording video movie animation export gif webm mp4 speed resolution 1080p 1440p 4k uhd",
    steps: [
      "Open Menu > Comics & replay > Time-lapse and choose Record. Tap Whitey’s camera to pause and review. Switching boards pauses recording too.",
      "The replay keeps edits including erased marks in a separate local file, up to 16 MB per board. After a restart, open Time-lapse and choose Resume recording.",
      "Drag the slider, set the speed or choose a clip length and layout. Layers currently hidden stay out of the export. Leave out pictures to keep references private.",
      "Choose MP4 or WebM and pick a resolution. The preview shows the exported dimensions. Compatible devices offer 720p, 1080p, 1440p and 4K. GIF uses 480 pixels on the long edge.",
      "Keep the window open during export. If a size is unavailable, try a different format or layout. Delete a recording with the bin button. This leaves the drawing alone.",
      "Without a recording, Layer replay shows the surviving layers in order. It can’t recover earlier edits.",
    ],
    actions: [{ label: "Time-lapse", run: (_e, h) => h.openReplay(), close: true }],
  },
  {
    id: "quick-menu",
    icon: "pen",
    title: "QuickMenu and pen controls",
    keywords: "quickmenu radial wheel paw color favorite size button xp pen stylus tablet pressure feel hover pen gestures scratch circle erase",
    steps: [
      "Right-click the board, tap the pen side button or tap with three fingers to open QuickMenu. Menu > Workspace > QuickMenu opens it in the center. Drag with the right button to pan.",
      "Tap a tool or a saved pen. Tap the paw for palette colors. Tap outside the wheel to close it.",
      "The settings button opens Pen and buttons. Assign the eight slots clockwise from the top and choose what the pen side button and eraser end do.",
      "Pen gestures start off. Choose Stylus only or All pen input. Circle loose ink or scratch back and forth across it four times. Tap Select or Erase to accept, or keep drawing to keep the line. Undo restores erased ink. Grouped ink, highlights, rulers, page markup and panels are left alone.",
      "Draw on the test pad to check buttons and pressure. Soft needs a lighter touch than Firm. Hover shows the pen size and color when your device supports it.",
    ],
    actions: [{ label: "Pen and buttons", run: (_e, h) => h.openPreferences("pen"), close: true }],
  },
  {
    id: "tablet",
    icon: "info",
    title: "Using the drawing tablet",
    keywords: "tablet xp-pen xppen stylus pen pressure button barrel driver",
    steps: [
      "Hovering the pen over the tablet doesn't draw; touch to draw.",
      linux ? "Open Preferences > Pen and buttons and test pressure. Support depends on the tablet and desktop."
        : "If lines don't get thicker with pressure, open the XP-Pen driver settings and turn on “Windows Ink”.",
      "Tap the side button for QuickMenu or drag to pan. Change this in Preferences > Pen and buttons.",
    ],
  },
];

export const TOPICS = desktopTopics(false);

/** Android wording: touch gestures, app storage, updates through Android's installer, and no pin. */
const TOUCH_TOPICS: Record<string, Partial<Topic>> = {
  colors: {
    steps: [
      "Tap the colors button in the dock for your palette, sizes, dashed lines, opacity and the eyedropper. The names at the top switch palettes.",
      "Use Menu > Workspace > Preferences > Colors to make palettes of up to 8 colors. “Add new color palette” starts from a copy, a theme (Pastel, Earthy, Bright, Grays) or just one color.",
      "Tap a color in a palette to change it on the color wheel, with the brightness slider or a hex code like #7466e8.",
      "Under “The whole palette”, Saturation makes every color grayer or more vivid at once, and Brightness makes them darker or lighter. “Reset colors to how they were” puts them back.",
      "The trash on a palette's card deletes that palette (tap it twice). Whitey's own palette always stays.",
      "The eyedropper picks up any color on the board, even from a picture. A picked color can join your palette.",
      "Select things and tap Color to recolor them from your palette. Sticky notes get a soft, light version so the writing stays easy to read.",
      "To make things match, select one and choose Style > Copy style, then select the others and choose Style > Paste style. Each takes what suits it, such as colors, line thickness, dashes, brushes or fonts. Words and places stay the same.",
      "Preferences > Colors also sets the color new sticky notes and the highlighter start with.",
    ],
  },
  navigate: {
    keywords: "pan scroll move around zoom in out fit view hand pinch two fingers lost",
    steps: [
      "Pinch with two fingers to zoom in and out.",
      "Drag with two fingers to slide the board around. The hand tool lets one finger do it too.",
      "Lost? The corners button fits everything back into view. Tap the % to go back to 100%.",
    ],
  },
  preferences: {
    title: "Your settings (Preferences)",
    steps: [
      "Menu > Workspace > Preferences opens your settings.",
      "General has Draw with finger, Alignment guides, Hold to straighten and Steady lines.",
      "Colors: your palettes, and the start colors for sticky notes and the highlighter.",
      "Fonts: your fonts, and the one new text starts in.",
      "Toolbar: which tools sit in your dock, and whether it fades while you draw.",
      "Saving: how often your board is saved and backed up.",
    ],
    actions: [{ label: "Open Preferences", run: (_e, h) => h.openPreferences(), close: true }],
  },
  boards: {
    steps: [
      "The button under the top bar shows the name of the board you're on. Tap it to see every board you have, open or closed.",
      "Tap a board to switch to it. Tap New board for a blank board or a template: Story planner, Webtoon episode, Character sheet, Mood board, Story timeline, Task board or Fic planner (archive style).",
      "Tap ⋯ beside a board to rename it, star it, move it to a folder or close its tab. A closed board stays in the list.",
      "To hide a board you no longer need, close its tab, then tap ⋯ > Put away. It moves to Put away at the end of the list. Nothing is deleted.",
      "Android's back button closes the list of boards.",
      "Each board keeps its own Undo while Whitey is open. To load a file as a new board, tap Menu > Open.",
    ],
    showMe: '[data-tour="boards"]',
  },
  toolbar: {
    title: "Your dock: the tools at the bottom",
    keywords: "menu command search dock toolbar tools bottom more add plus customize change pick favorite hide ui focus fade options",
    steps: [
      "Tap Menu for New, Open, Save and Export. Open a category and tap the back arrow to return. Tap Search commands to find a tool by name, like “layers”.",
      "The dock at the bottom holds up to 5 tools you pick, plus colors and More.",
      "Tap a tool once to use it. Tap it again for its options (sizes, colors, dashed lines, My pens).",
      "+ Add puts in a sticky note, a text box, a picture or a shape, like Canva's Add button.",
      "More has every tool that isn't in your dock, plus Board background, Hide the toolbar and Change the dock.",
      "Menu > Workspace > Change the dock (or Preferences > Toolbar) picks which tools sit in the dock.",
      "While you draw, the dock fades so it isn't in the way. You can turn that off in Preferences > Toolbar.",
      "When something is selected, the dock turns into its options (Color, Rotate, Delete…). Tap Done to go back.",
    ],
    showMe: '[data-tour="more"]',
    actions: [
      { label: "Change the dock", run: (_e, h) => h.customizeToolbar(), close: true },
      { label: "Hide the toolbar", run: (_e, h) => h.toggleFocus(), close: true },
    ],
  },
  saving: {
    steps: [
      "Everything is saved by itself as you work, and again whenever you leave the app. The bottom-left corner shows “Saved”.",
      "In Menu > Workspace > Preferences > Saving you can choose to save right away (the default), every 30 seconds, every minute, every 5 minutes or only when you tap Menu > Save.",
      "Whitey also keeps backup copies: every time it starts and every 10 minutes while you draw (Preferences > Saving can make that 5 or 30).",
      "Open Menu > Boards & backups > Restore a backup to see them. Tap one to see what's in it before you restore it (and you can undo that).",
      "Choose Menu > Boards & backups > Back up all boards to save every board in one file, with its pictures and fonts, My Stuff, scripts and your preferences. Keep that file somewhere else, such as Google Drive or your computer. Restore all boards shows what's in the file and adds what you choose. It never replaces a board that's already here. Whitey reminds you every two weeks if something changed (Preferences > Saving).",
      "Choose Menu > Boards & backups > Save a copy to save a file on your phone or tablet. Use Menu > Open to read it.",
      "Visible items only leaves hidden layers, folded branches and tucked references out of a shared copy. The original keeps everything.",
      "Preferences > Saving > Review files checks for unused pictures and fonts. Removing them is permanent.",
      "Menu > Boards & backups > Recent boards shows the last 8 board files you opened or saved. If Android loses access, tap Choose file again to find the file.",
      "Your board lives inside the Whitey app. Installing a new version keeps it, but uninstalling Whitey deletes it. Use Back up all boards first, and Restore all boards after you install Whitey again.",
    ],
  },
  find: {
    steps: [
      "Tap the magnifier at the top (or Menu > View & layers > Find on board) and type a word.",
      "Find also searches shape labels. Choose Unchecked to see unfinished lines by frame. Pick a line, tick its box on the sticky and tap Back to return.",
      "Matches have a yellow mark. Whitey glides to the first one.",
      "Tap the arrows (or Search on the keyboard) to go to the next one. The bar shows “2 of 5”.",
      "Handwriting can be found too. The first time, Find asks to download Google's handwriting reader (English and Filipino, about 40 MB, once). After that it works with no internet.",
      "Neat print reads best; messy writing can be read wrong, so if a word isn't found, try just the start of it.",
    ],
  },
  export: {
    steps: [
      "Tap Menu > Export.",
      "For several pages, tap Frames to PDF. Mark up a frame, or check the frames and set the order for your file.",
      "Choose what: the whole board, what you selected, or what's on screen now.",
      "PNG for sharing, JPG for a smaller file, SVG to stay sharp (opens in Canva), PDF for printing. Typed text in a PDF can be searched and copied.",
      "Pick a size and a background (white, paper, or see-through), then tap Export and choose where to save it.",
    ],
  },
  updates: {
    keywords: "update new version install upgrade apk later changelog what's new allow unknown apps",
    steps: [
      "When a new version is ready, Whitey shows you what's new in a little window.",
      "Tap “Update now”: Whitey saves and backs up your board, downloads the new version and opens Android's installer. Tap Update there.",
      "The first time, Android asks you to let Whitey install apps. Turn on “Allow from this source”, come back, and tap Update now again.",
      "Whitey closes for a moment while it updates. Open it again and your board is right where you left it.",
      "Later? The green “Update ready” label at the bottom stays until you update. Nothing is installed unless you say so.",
      "Choose Menu > Help & updates > Check for updates to check now. Release notes lists the changes, newest first.",
    ],
  },
  draw: {
    steps: [
      "Pick the pen and draw anywhere on the board.",
      "With a stylus like the S Pen, press harder for a thicker line.",
      "Tap a color dot to change ink color, and a size dot for fine, medium or bold.",
      "Lines stay sharp when you zoom in, so you can write small details zoomed in.",
      "Tap the pen again for My pens: three saved pens you can switch to in one tap.",
    ],
  },
  highlighter: {
    steps: [
      "Pick the highlighter and drag over writing or a note. It's see-through, so the words stay readable.",
      "It keeps its own color and size, so going back to the pen doesn't mix them up.",
      "Tap the pen or highlighter again for My pens: three saved pens. Tap one to switch to it.",
      "To change a saved pen, set up the pen or highlighter the way you like, open My pens and tap “Save here” next to it.",
      "Hold the highlighter still at the end of a stroke to make it a straight line, handy for underlining.",
    ],
  },
  steady: {
    steps: [
      "Tap the pen again: the strip has a Steady lines slider, from Off (lines follow every wiggle, as always) to 10 (very smooth).",
      "Higher levels smooth out shaky lines, which helps lettering and clean line art. The ink trails a little behind your finger or pen, and a dotted line shows it catching up.",
      "Lines always end where you lift, and Hold to straighten still works.",
      "The highlighter has its own level, and My pens remembers the level with each saved pen. The eraser always stays right under your finger.",
      "Preferences > General has both sliders and a pad to try them on.",
    ],
  },
  straighten: {
    steps: [
      "Draw a line, box, circle, triangle or arrow, and at the end keep your finger or pen still for a moment (without lifting it).",
      "Your rough drawing turns into a clean one in the same color. A straight line keeps following you until you lift, so you can aim it.",
      "Select a line or arrow and drag either end. Undo restores the last change.",
      "Don't want it? Tap the pen again (My pens) and switch “Hold to straighten” off.",
    ],
  },
  select: {
    steps: [
      "Pick the lasso and draw a loop around what you want. Or just tap one thing.",
      "Rather drag a box? Tap the lasso again and pick Rectangle, then drag a box around things.",
      "Tap the lasso again to choose what it picks up. Handwriting ignores pictures and highlighter. Choose Everything to select whole groups again.",
      "Drag inside the dashed box to move the selection.",
      "Drag a side to stretch a box or oval without turning it. A group with tilted artwork scales together so its angles stay the same.",
      "Drag a corner to scale a drawing. On a sticky note, a corner changes the space for writing.",
      "Pink guide lines appear when edges or centres line up with nearby items.",
      "Tap Delete in the little bar to remove the selection, or tap an empty spot to let go of it.",
    ],
  },
  rotate: {
    steps: [
      "Select something with the lasso. Tap Rotate in the little bar to turn it a quarter.",
      "Or drag the round handle under the dashed box to turn it any way. It clicks into place when it's upright or at 45°.",
      "Tap Color in the little bar to change the color of selected drawings and shapes. (Notes have their own paper colors, and text has its own A button.)",
    ],
  },
  present: {
    steps: [
      "Menu > View & layers > Present, or “Present spots” in the Spots list.",
      "Use the bottom menu for Laser, Spotlight, Hidden or Fading ink. The ink fades in two seconds. Move board pans with one finger. Two fingers still move and zoom.",
      "If you saved spots, tap Next and Back at the bottom to glide from one to the next.",
      "Tap Exit to stop. You're back where you were.",
    ],
  },
  tablet: {
    title: "Fingers, stylus and S Pen",
    keywords: "finger touch stylus s pen spen pressure palm draw with finger",
    steps: [
      "One finger draws with the tool you picked. Two fingers always zoom and move the board.",
      "Using a stylus like the S Pen? Press harder for thicker lines. Your palm can rest on the screen while the pen is near.",
      "After a pen is used, one finger moves the board instead of drawing. Change this with Menu > Workspace > Preferences > General > Draw with finger.",
    ],
  },
};

export function topicsFor(mobile: boolean, linux = false): Topic[] {
  if (linux) return desktopTopics(true).filter(t => t.id !== "startup");
  if (!mobile) return TOPICS;
  return TOPICS.filter((t) => t.id !== "pin" && t.id !== "startup").map((t) => (TOUCH_TOPICS[t.id] ? { ...t, ...TOUCH_TOPICS[t.id] } : t));
}

/** Searchable, non-modal help panel with "show me" and "try it" actions. */
export class Manual {
  private panel: HTMLElement;
  private list!: HTMLElement;
  private search!: HTMLInputElement;
  private spotlight: Spotlight;
  open = false;

  constructor(
    private readonly editor: Editor,
    layer: HTMLElement,
    private readonly hooks: ManualHooks,
    private readonly topics: Topic[] = TOPICS,
  ) {
    this.spotlight = new Spotlight(layer);
    this.panel = document.createElement("aside");
    this.panel.id = "manual";
    this.panel.setAttribute("role", "dialog");
    this.panel.setAttribute("aria-label", "How to use Whitey");
    this.panel.hidden = true;
    this.build();
    document.body.append(this.panel);
    this.panel.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") this.close();
    });
    this.panel.addEventListener("pointerdown", (e) => e.stopPropagation());
  }

  private build(): void {
    const head = document.createElement("div");
    head.className = "manual-head";
    head.innerHTML = `<h2>${ICONS.help}<span>How to use Whitey</span></h2>`;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "btn";
    close.setAttribute("aria-label", "Close help");
    close.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20"><path d="M6 6l12 12M18 6L6 18" stroke="#3b3833" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    close.addEventListener("click", () => this.close());
    head.append(close);

    this.search = document.createElement("input");
    this.search.type = "search";
    this.search.placeholder = "Search, e.g. “erase”, “zoom”, “backup”";
    this.search.className = "manual-search";
    this.search.setAttribute("aria-label", "Search help");
    this.search.addEventListener("input", () => this.filter());

    this.list = document.createElement("div");
    this.list.className = "manual-list";
    for (const t of this.topics) this.list.append(this.topicEl(t));
    this.list.append(this.shortcutsEl());

    const empty = document.createElement("p");
    empty.className = "manual-empty";
    empty.hidden = true;
    empty.textContent = "Nothing found. Try another word.";
    this.list.append(empty);

    const foot = document.createElement("div");
    foot.className = "manual-foot";
    const tour = document.createElement("button");
    tour.type = "button";
    tour.className = "manual-tour";
    tour.innerHTML = `${ICONS.tour}<span>Replay the welcome tour</span>`;
    tour.addEventListener("click", () => {
      this.close();
      this.hooks.replayTour();
    });
    foot.append(tour);

    this.panel.append(head, this.search, this.list, foot);
  }

  private topicEl(t: Topic): HTMLElement {
    const d = document.createElement("details");
    d.className = "manual-topic";
    d.dataset.topic = t.id;
    d.dataset.search = `${t.title} ${t.keywords} ${t.steps.join(" ")}`.toLowerCase();
    const s = document.createElement("summary");
    s.innerHTML = `${ICONS[t.icon]}<span></span>`;
    s.querySelector("span")!.textContent = t.title;
    const ol = document.createElement("ul");
    for (const step of t.steps) {
      const li = document.createElement("li");
      li.textContent = step;
      ol.append(li);
    }
    d.append(s, ol);
    const acts = document.createElement("div");
    acts.className = "manual-actions";
    if (t.showMe) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "manual-show";
      b.textContent = "Show me where";
      b.addEventListener("click", () => this.showMe(t.showMe!));
      acts.append(b);
    }
    for (const a of t.actions ?? []) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "manual-try";
      b.textContent = a.label;
      b.addEventListener("click", () => {
        if (a.close) this.close();
        a.run(this.editor, this.hooks);
      });
      acts.append(b);
    }
    if (acts.childElementCount) d.append(acts);
    return d;
  }

  private shortcutsEl(): HTMLElement {
    const d = document.createElement("details");
    d.className = "manual-topic";
    d.dataset.topic = "shortcuts";
    d.innerHTML = `<summary>${ICONS.keyboard}<span>Keyboard shortcuts</span></summary>`;
    const grid = document.createElement("div");
    grid.className = "shortcut-grid";
    const fill = () => {
      const rows = shortcutRows();
      d.dataset.search = `keyboard shortcuts keys keybinds preferences ${rows.map((s) => s.join(" ")).join(" ")}`.toLowerCase();
      grid.replaceChildren();
      for (const [label, key] of rows) {
        const a = document.createElement("span");
        a.textContent = label;
        const k = document.createElement("kbd");
        k.textContent = key;
        grid.append(a, k);
      }
    };
    fill();
    // Her own keys, after any change in Preferences.
    keymap.onChange(fill);
    const tip = document.createElement("p");
    tip.className = "manual-note";
    tip.textContent = "Change any of these in Menu > Workspace > Preferences > Keyboard shortcuts, where the side buttons on your mouse can take a shortcut too.";
    d.append(grid, tip);
    return d;
  }

  private filter(): void {
    const words = this.search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const el of this.list.querySelectorAll<HTMLDetailsElement>(".manual-topic")) {
      const hit = words.every((w) => el.dataset.search!.includes(w));
      el.hidden = !hit;
      if (hit) shown++;
      // open matching topics when searching, so the answer is visible right away
      el.open = words.length > 0 && hit && shown <= 3;
    }
    (this.list.querySelector(".manual-empty") as HTMLElement).hidden = shown > 0;
  }

  showMe(selector: string): void {
    const visible = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel)).find((e) => e.offsetParent !== null) ?? null;
    // A button she hid (or one in the phone's More sheet) points at More, then the Menu, instead of nothing.
    const el = visible(selector) ?? visible('[data-tour="more"]') ?? visible('[data-tour="menu"]');
    this.spotlight.show(el, { autoHideMs: 2600, pad: 6 });
  }

  toggle(topic?: string): void {
    if (this.open) this.close();
    else this.show(topic);
  }

  show(topic?: string): void {
    this.open = true;
    this.panel.hidden = false;
    if (topic) {
      const el = this.list.querySelector<HTMLDetailsElement>(`[data-topic="${topic}"]`);
      if (el) {
        el.open = true;
        el.scrollIntoView({ block: "start" });
      }
    }
    // On touch screens focusing the search would pop up the keyboard over the guide.
    if (!matchMedia("(pointer: coarse)").matches) this.search.focus({ preventScroll: true });
  }

  close(): void {
    this.open = false;
    this.panel.hidden = true;
    this.spotlight.hide();
    // Hand keyboard focus back to the board so shortcuts work right away.
    const active = document.activeElement as HTMLElement | null;
    if (active && this.panel.contains(active)) active.blur();
  }
}
