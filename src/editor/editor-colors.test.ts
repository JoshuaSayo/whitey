import { describe, expect, it } from "vitest";
import { Editor } from "./editor";
import { CHALK, NIGHT, inkFor } from "../model/night";
import { noteTint } from "../model/palettes";
import type { Item, NoteItem, ShapeItem, StrokeItem, TextItem } from "../model/types";

const ink: StrokeItem = { id: "s", type: "stroke", color: "#26262e", width: 4, pressure: false, points: [0, 0, 0.5, 9, 9, 0.5] };
const hl: StrokeItem = { ...ink, id: "h", highlight: true, color: "#d9a514" };
const box: ShapeItem = { id: "r", type: "shape", kind: "rect", x1: 0, y1: 0, x2: 9, y2: 9, color: "#26262e", width: 2, fill: false };
const note: NoteItem = { id: "n", type: "note", x: 0, y: 0, w: 10, h: 10, text: "", color: "#fff1a6", fontSize: 18 };
const text: TextItem = { id: "t", type: "text", x: 0, y: 0, w: 10, h: 10, text: "hi", color: "#26262e", fontSize: 20 };

function editorWith(items: Item[], selected: string[]): Editor {
  const ed = new Editor();
  ed.load(items, { x: 0, y: 0, zoom: 1 });
  ed.setTool("lasso");
  ed.selectExact(selected);
  return ed;
}

const byId = (ed: Editor, id: string) => ed.items.find((i) => i.id === id)!;

describe("editor colors", () => {
  it("recolors ink, shapes and text, and gives notes a soft version, as one undo step", () => {
    const ed = editorWith([ink, box, note, text], ["s", "r", "n", "t"]);
    ed.recolorSelection("#d9435a");
    expect((byId(ed, "s") as StrokeItem).color).toBe("#d9435a");
    expect((byId(ed, "r") as ShapeItem).color).toBe("#d9435a");
    expect((byId(ed, "t") as TextItem).color).toBe("#d9435a");
    expect((byId(ed, "n") as NoteItem).color).toBe(noteTint("#d9435a"));
    ed.undo();
    expect(ed.items).toEqual([ink, box, note, text]);
  });

  it("a classic paper goes onto notes exactly, and doesn't change the color for new notes", () => {
    const ed = editorWith([note], ["n"]);
    ed.recolorSelection("#cdeedb", "#cdeedb");
    expect((byId(ed, "n") as NoteItem).color).toBe("#cdeedb");
    expect(ed.noteColor).toBe("#fff1a6");
  });

  it("D dashes the selected ink and shapes (and undashes when all are dashed), never highlighter", () => {
    const ed = editorWith([ink, hl, box, note], ["s", "h", "r", "n"]);
    expect(ed.toggleDash()).toBe(true);
    expect(byId(ed, "s")).toMatchObject({ dash: true });
    expect(byId(ed, "r")).toMatchObject({ dash: true });
    expect(byId(ed, "h")).not.toHaveProperty("dash");
    expect(ed.dash).toBe(false);
    expect(ed.toggleDash()).toBe(false);
    expect(byId(ed, "s")).not.toHaveProperty("dash");
    expect(ed.history.canUndo).toBe(true);
  });

  it("with nothing selected, D and opacity change new lines instead", () => {
    const ed = editorWith([ink], []);
    ed.setTool("pen");
    expect(ed.toggleDash()).toBe(true);
    expect(ed.dash).toBe(true);
    ed.setOpacity(0.456);
    expect(ed.opacity).toBe(0.46);
    expect(ed.items).toEqual([ink]);
  });

  it("sets the opacity of the selected ink and shapes, dropping it at 100%", () => {
    const ed = editorWith([ink, box, text], ["s", "r", "t"]);
    ed.setOpacity(0.5);
    expect(byId(ed, "s")).toMatchObject({ opacity: 0.5 });
    expect(byId(ed, "r")).toMatchObject({ opacity: 0.5 });
    expect(byId(ed, "t")).not.toHaveProperty("opacity");
    ed.setOpacity(1);
    expect(byId(ed, "s")).not.toHaveProperty("opacity");
    ed.setOpacity(0.01);
    expect(byId(ed, "s")).toMatchObject({ opacity: 0.1 });
  });

  it("a color tapped with the Note tool out picks the paper for new notes", () => {
    const ed = editorWith([], []);
    ed.setTool("note");
    ed.setColor("#2e7bd6");
    expect(ed.noteColor).toBe(noteTint("#2e7bd6"));
    expect(ed.tool).toBe("note");
    expect(ed.activeColor).toBe(ed.noteColor);
  });

  it("favorite pens remember dashes and opacity", () => {
    const ed = editorWith([], []);
    ed.setTool("pen");
    ed.dash = true;
    ed.opacity = 0.5;
    ed.saveFavorite(0);
    expect(ed.favorites[0]).toMatchObject({ tool: "pen", dash: true, opacity: 0.5 });
    ed.dash = false;
    ed.opacity = 1;
    ed.useFavorite(0);
    expect(ed.dash).toBe(true);
    expect(ed.opacity).toBe(0.5);
    ed.useFavorite(1);
    expect(ed.dash).toBe(false);
    expect(ed.opacity).toBe(1);
  });
});

describe("editor colors on Night paper", () => {
  const night = (items: Item[] = [], selected: string[] = []) => {
    const ed = editorWith(items, selected);
    ed.setLook({ paper: "night" });
    return ed;
  };

  it("draws light where Ink would vanish, and remembers the color that was picked", () => {
    const ed = night([note]);
    ed.setColor("#26262e");
    expect(ed.color).toBe(CHALK);
    expect(ed.inkAt({ x: 100, y: 100 })).toBe(CHALK);
    expect(ed.inkAt({ x: 5, y: 5 })).toBe("#26262e");
    ed.setLook({ paper: "cream" });
    expect(ed.color).toBe("#26262e");
    expect(ed.inkAt({ x: 100, y: 100 })).toBe("#26262e");
  });

  it("goes by what a picture looks like, and by the paper when the picture is mostly see-through", () => {
    const picture: Item = { id: "p", type: "image", x: 0, y: 0, w: 10, h: 10, src: "a.png" };
    const ed = night([picture]);
    expect(ed.inkAt({ x: 5, y: 5 })).toBe(CHALK);
    ed.toneOf = () => "#fafafa";
    expect(ed.inkAt({ x: 5, y: 5 })).toBe("#26262e");
  });

  it("a color from the eyedropper is used exactly", () => {
    const ed = night();
    ed.setColor("#26262e", true);
    expect(ed.color).toBe("#26262e");
  });

  it("recoloring follows what each thing lies on", () => {
    const onNote: StrokeItem = { ...ink, id: "on", points: [2, 2, 0.5, 8, 8, 0.5] };
    const away: StrokeItem = { ...ink, id: "off", points: [100, 100, 0.5, 109, 109, 0.5] };
    const ed = night([note, onNote, away], ["on", "off"]);
    ed.recolorSelection("#26262e");
    expect((byId(ed, "on") as StrokeItem).color).toBe("#26262e");
    expect((byId(ed, "off") as StrokeItem).color).toBe(CHALK);
  });

  it("the paper and the ink change together, as one undo step", () => {
    const ed = editorWith([ink], []);
    ed.setLook({ paper: "night" }, inkFor(ed.items, NIGHT));
    expect((byId(ed, "s") as StrokeItem).color).toBe(CHALK);
    ed.undo();
    expect(ed.look.paper).toBe("cream");
    expect(ed.items).toEqual([ink]);
  });
});
