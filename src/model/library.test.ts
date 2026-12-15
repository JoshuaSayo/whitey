import { it, expect } from "vitest";
import { boardLabels, boardRows, collectionName, incoming, places, filterIncoming } from "./library";
import type { TabList } from "./tabs";
import type { NoteItem, ShapeItem } from "./types";
const tabs: TabList = {
  version: 1,
  active: "main",
  tabs: [
    { id: "main", name: "Train" },
    { id: "ref1", name: "Train" },
    { id: "ref2", name: "Lake" },
  ],
  closed: [{ id: "past", name: "Old", closedAt: 10 }],
};
it("stars stable tab ids without moving or relabeling the document tabs", () => {
  const labels = boardLabels(tabs, {
    past: { star: true },
    gone: { star: true },
    main: { collection: "  Field   guide  " },
    ref1: { star: true, collection: "field trip" },
    ref2: { star: 1, collection: [] },
  });
  expect(labels).toEqual({
    past: { star: true },
    main: { collection: "Field guide" },
    ref1: { star: true, collection: "field trip" },
  });
  const rows = boardRows(tabs, labels, "FIELD", false, "");
  expect(rows.map((t) => t.title)).toEqual(["Train · tab 2", "Train · tab 1"]);
  expect(boardRows(tabs, labels, "", true, "Field guide")).toEqual([]);
  expect(boardRows(tabs, labels, "", true, "").map((t) => t.id)).toEqual(["ref1"]);
  expect(tabs.tabs[0].id).toBe("main");
  expect(collectionName("a".repeat(50))).toHaveLength(40);
});
const f: ShapeItem = {
  type: "shape",
  kind: "rect",
  x1: 0,
  y1: 0,
  x2: 400,
  y2: 300,
  width: 3,
  id: "f",
  frame: "Tokyo",
  color: "#000",
  fill: false,
};
const a: NoteItem = {
  type: "note",
  id: "a",
  x: 30,
  y: 60,
  w: 130,
  h: 120,
  text: "see the map",
  fontSize: 17,
  color: "#fff",
  jump: { kind: "frame", id: "f", board: "main" },
};
it("matches links by board, kind and id and excludes hidden, masked and unlinked sources", () => {
  const targets = places({ items: [f], spots: [] });
  const rows = incoming(
    {
      spots: [],
      items: [
        a,
        { ...a, id: "b", hidden: true },
        { ...a, id: "c", panelId: "panel" },
        { ...a, id: "d", frameId: "gone" },
        { ...a, id: "e", jump: { kind: "frame", id: "f" } },
        { ...a, id: "g", jump: { kind: "spot", id: "f", board: "main" } },
      ],
    },
    "ref1",
    "Source",
    "main",
    targets,
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ entry: { label: "see the map", id: "a" }, place: "Tokyo", board: "ref1" });
  for (const q of ["tokyo", "MAP", "source"]) expect(filterIncoming(rows, q)).toHaveLength(1);
  expect(
    incoming(
      { spots: [], items: [a] },
      "ref1",
      "Source",
      "main",
      places({ items: [{ ...f, hidden: true }], spots: [] }),
    ),
  ).toEqual([]);
  expect(
    incoming({ spots: [], items: [{ ...a, jump: { kind: "frame", id: "f" } }] }, "main", "Here", "main", targets),
  ).toHaveLength(1);
});
