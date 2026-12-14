import { describe, expect, it } from "vitest";
import { Editor } from "./editor";
import type { ImageItem, Item, LinkItem, NoteItem, StrokeItem } from "../model/types";

const PIC = `${"a".repeat(64)}.png`;
const pic: ImageItem = { id: "i", type: "image", x: 0, y: 0, w: 100, h: 50, src: PIC };
const ink: StrokeItem = { id: "s", type: "stroke", color: "#26262e", width: 4, pressure: false, points: [0, 0, 0.5, 9, 9, 0.5] };
const note: NoteItem = { id: "n", type: "note", x: 0, y: 0, w: 10, h: 10, text: "", color: "#fff1a6", fontSize: 18 };
const card: LinkItem = { id: "k", type: "link", x: 0, y: 0, w: 320, h: 84, url: "https://example.com/", title: "example.com" };

function editorWith(items: Item[], selected: string[]): Editor {
  const ed = new Editor();
  ed.load(items, { x: 0, y: 0, zoom: 1 });
  ed.setTool("lasso");
  ed.selectExact(selected);
  return ed;
}
const byId = (ed: Editor, id: string) => ed.items.find((i) => i.id === id)!;

describe("pictures: flip and see-through", () => {
  it("flips the selection as one undo step, and refuses a lone note", () => {
    const ed = editorWith([pic, note], ["i"]);
    expect(ed.flipSelection("x")).toBe(true);
    expect(byId(ed, "i")).toMatchObject({ flipX: true });
    expect(ed.history.peek()?.label).toBe("Flip left to right");
    ed.undo();
    expect(byId(ed, "i")).toBe(pic);
    ed.selectExact(["n"]);
    expect(ed.flipSelection("y")).toBe(false);
  });

  it("makes pictures see-through with the same slider as ink", () => {
    const ed = editorWith([pic, ink], ["i", "s"]);
    expect(ed.selectedSeeThrough().map((i) => i.id)).toEqual(["i", "s"]);
    ed.setOpacity(0.35);
    expect(byId(ed, "i")).toMatchObject({ opacity: 0.35 });
    expect(byId(ed, "s")).toMatchObject({ opacity: 0.35 });
    ed.setOpacity(1);
    expect(byId(ed, "i")).not.toHaveProperty("opacity");
    // Dashes are for lines, never pictures.
    ed.toggleDash();
    expect(byId(ed, "i")).not.toHaveProperty("dash");
    expect(byId(ed, "s")).toMatchObject({ dash: true });
  });
});

describe("links", () => {
  it("puts a link on items and takes it off, never on drawings", () => {
    const ed = editorWith([note, ink, card], []);
    ed.setLink(["n", "s"], "https://example.com/n");
    expect(byId(ed, "n")).toMatchObject({ link: "https://example.com/n" });
    expect(byId(ed, "s")).not.toHaveProperty("link");
    ed.setLink(["n"], null);
    expect(byId(ed, "n")).not.toHaveProperty("link");
    ed.setLink(["k"], "https://example.org/");
    expect(byId(ed, "k")).toMatchObject({ url: "https://example.org/" });
  });

  it("folds a card's late title into the step that added it", () => {
    const ed = editorWith([note], []);
    ed.commit([...ed.items, card], "Add link", ["k"]);
    expect(ed.patchItem("k", (it) => ({ ...it, title: "Real title" }) as Item, "Link preview", "Add link")).toBe(true);
    expect((byId(ed, "k") as LinkItem).title).toBe("Real title");
    ed.undo();
    expect(ed.items.map((i) => i.id)).toEqual(["n"]);
    ed.redo();
    expect((byId(ed, "k") as LinkItem).title).toBe("Real title");
  });

  it("makes its own step when she did something in between", () => {
    const ed = editorWith([note], []);
    ed.commit([...ed.items, card], "Add link", ["k"]);
    ed.setLink(["n"], "https://example.com/");
    ed.patchItem("k", (it) => ({ ...it, title: "Real title" }) as Item, "Link preview", "Add link");
    expect(ed.history.peek()?.label).toBe("Link preview");
    ed.undo();
    expect((byId(ed, "k") as LinkItem).title).toBe("example.com");
  });
});
