import { describe, expect, it } from "vitest";
import { similarItems } from "./similar";
import type { Item, NoteItem, StrokeItem } from "./types";

const paper: NoteItem = { id: "a", type: "note", color: "#ffeaa8", x: 10, y: 20, w: 50, h: 48, text: "Idea", fontSize: 16 };
const view = { minX: 0, minY: 0, maxX: 350, maxY: 540 };

describe("Select similar", () => {
  it("matches the actual kind and color in view, including partially visible items", () => {
    const items: Item[] = [paper, { ...paper, id: "b", x: 328, color: "#FFEAA8" },
      { ...paper, id: "far", y: 900 }, { ...paper, id: "hidden", hidden: true }, { ...paper, id: "locked", locked: true },
      { ...paper, id: "topic", topic: { order: 1 } }, { ...paper, id: "pink", color: "#ffdddd" }];
    expect(similarItems(items, paper, view, true)).toEqual(["a", "b"]);
    expect(similarItems(items, paper, view, false)).toEqual(["a", "b", "pink"]);
  });

  it("can find highlights across a whole frame without pulling in pen marks or a neighboring frame", () => {
    const line: StrokeItem = { id:"highlight", type:"stroke", color:paper.color, width:12, pressure:false, highlight:true,
      points:[100,90,0.5,115,120,0.5], frameId:"one" };
    expect(similarItems([line, { ...line, id:"far", points:[800,800,.5] }, { ...line, id:"pen", highlight:undefined },
      { ...line, id:"near", frameId:"two" }, paper], line, "one", true)).toEqual(["highlight","far"]);
  });

  it("does not split a mixed or partly protected group or select masked content", () => {
    const pair = (id: string, second: Partial<NoteItem>): NoteItem[] =>
      [{ ...paper, id: id+"1", groupId:id }, { ...paper, id:id+"2", groupId:id, ...second }];
    expect(similarItems([paper, ...pair("ok",{}), ...pair("mixed",{color:"#abcd99"}), ...pair("half",{locked:true}),
      ...pair("edge",{x:450}), { ...paper, id:"masked", panelId:"missing" }], paper, view, true)).toEqual(["a","ok1","ok2"]);
  });
});
