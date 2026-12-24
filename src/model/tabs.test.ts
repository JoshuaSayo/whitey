import { describe, expect, it } from "vitest";
import { backupReason } from "./summary";
import {
  MAX_CLOSED_THUMBS,
  RECENT_CLOSED_MS,
  addFound,
  recentlyClosed,
  setAway,
  MAIN_BOARD,
  MAX_CLOSED,
  addTab,
  backupBoard,
  cleanName,
  closeTab,
  defaultTabs,
  isBoardId,
  moveTab,
  neighborTab,
  newBoardId,
  parseTabs,
  recoverTabs,
  renameTab,
  reopenTab,
  sanitizeTabs,
  serializeTabs,
  setThumb,
  uniqueName,
  type TabList,
} from "./tabs";

const three = (): TabList => ({
  version: 1,
  tabs: [
    { id: MAIN_BOARD, name: "My board" },
    { id: "b1111", name: "Chapter 2" },
    { id: "b2222", name: "Characters" },
  ],
  active: "b1111",
  closed: [],
});
const ids = (l: TabList) => l.tabs.map((t) => t.id);

describe("board tabs", () => {
  it("starts with her board from before tabs as tab 1", () => {
    expect(defaultTabs()).toEqual({ version: 1, tabs: [{ id: "main", name: "My board" }], active: "main", closed: [] });
  });

  it("makes ids that are safe file names and unique", () => {
    const a = newBoardId(1765000000000, () => 0.5);
    expect(isBoardId(a)).toBe(true);
    expect(a.startsWith("b")).toBe(true);
    expect(newBoardId()).not.toBe(newBoardId(Date.now() + 1));
    for (const bad of ["", "abc", "../x", "B1234", "b12 34", "a".repeat(33), 5, null]) expect(isBoardId(bad)).toBe(false);
    expect(isBoardId(MAIN_BOARD)).toBe(true);
  });

  it("reads a tab list safely: drops bad and repeated tabs, keeps the active one among them, keeps every closed board", () => {
    const now = 2_000_000_000_000;
    const raw = {
      tabs: [{ id: "main", name: "  My   board " }, { id: "../evil", name: "x" }, { id: "b1111", name: "" }, { id: "main", name: "again" }, "junk"],
      active: "nope",
      closed: [
        { id: "b3333", name: "Old", closedAt: now - RECENT_CLOSED_MS - 1 },
        { id: "b4444", name: "Lately", closedAt: now - 1000 },
        { id: "b1111", name: "open again", closedAt: now },
      ],
    };
    const l = sanitizeTabs(raw)!;
    expect(l.tabs).toEqual([{ id: "main", name: "My board" }, { id: "b1111", name: "Board" }]);
    expect(l.active).toBe("main");
    expect(l.closed.map((c) => c.id)).toEqual(["b4444", "b3333"]);
    expect(recentlyClosed(l, now).map((c) => c.id)).toEqual(["b4444"]);
    expect(sanitizeTabs({ tabs: [] })).toBeNull();
    expect(parseTabs("{broken")).toBeNull();
    expect(parseTabs(serializeTabs(three()))).toEqual(three());
  });

  it("rebuilds the list from the board files when tabs.json is lost", () => {
    const l = recoverTabs([
      { id: "b2222", modified: 20 },
      { id: "b1111", modified: 10 },
      { id: "main", modified: 30 },
    ]);
    expect(ids(l)).toEqual(["main", "b1111", "b2222"]);
    expect(l.tabs[0].name).toBe("My board");
    expect(recoverTabs([])).toEqual(defaultTabs());
  });

  it("opens a new tab right after the one on screen and shows it", () => {
    const l = addTab(three(), { id: "b9999", name: "New" });
    expect(ids(l)).toEqual(["main", "b1111", "b9999", "b2222"]);
    expect(l.active).toBe("b9999");
  });

  it("closing a tab keeps the board in Recently closed and shows the neighbor; the last tab stays", () => {
    const now = 1000;
    let l = closeTab(three(), "b1111", now);
    expect(ids(l)).toEqual(["main", "b2222"]);
    expect(l.active).toBe("b2222");
    expect(l.closed).toEqual([{ id: "b1111", name: "Chapter 2", closedAt: now }]);
    l = closeTab({ ...l, active: "b2222" }, "b2222", now + 1);
    expect(l.active).toBe("main");
    expect(closeTab(l, "main")).toBe(l);
    // Ctrl+Shift+T brings back the newest, right after the one on screen
    l = reopenTab({ ...l, closed: l.closed.map((c, i) => ({ ...c, closedAt: Date.now() - i })) });
    expect(ids(l)).toEqual(["main", "b2222"]);
    expect(l.active).toBe("b2222");
    expect(l.closed.map((c) => c.id)).toEqual(["b1111"]);
    l = reopenTab(l, "b1111");
    expect(ids(l)).toEqual(["main", "b2222", "b1111"]);
    expect(l.tabs[2]).toEqual({ id: "b1111", name: "Chapter 2" });
    // the list of closed tabs has a limit
    let many = defaultTabs();
    for (let i = 0; i < MAX_CLOSED + 5; i++) many = closeTab(addTab(many, { id: `b${1000 + i}`, name: "x" }), `b${1000 + i}`, i);
    expect(many.closed).toHaveLength(MAX_CLOSED);
  });

  it("keeps pictures for the newest closed boards only", () => {
    const thumb = "data:image/jpeg;base64,AA";
    const closed = Array.from({ length: MAX_CLOSED_THUMBS + 2 }, (_, i) => ({ id: `b${1000 + i}`, name: "x", thumb, closedAt: i }));
    const l = sanitizeTabs({ ...defaultTabs(), closed })!;
    expect(l.closed).toHaveLength(MAX_CLOSED_THUMBS + 2);
    expect(l.closed.filter((c) => c.thumb)).toHaveLength(MAX_CLOSED_THUMBS);
    expect(l.closed.at(-1)).toEqual({ id: "b1000", name: "x", closedAt: 0 });
  });

  it("puts a closed board away and back, renames it, and finds board files no list knows", () => {
    const now = Date.now();
    let l = closeTab(addTab(defaultTabs(), { id: "b1111", name: "Draft" }), "b1111", now);
    l = renameTab(setAway(l, "b1111", true), "b1111", "Old draft");
    expect(l.closed).toEqual([{ id: "b1111", name: "Old draft", closedAt: now, away: true }]);
    expect(parseTabs(serializeTabs(l))).toEqual(l);
    expect(recentlyClosed(l)).toEqual([]);
    expect(reopenTab(l)).toBe(l);
    expect(reopenTab(l, "b1111").tabs[1]).toEqual({ id: "b1111", name: "Old draft" });
    expect(setAway(l, "b1111", false).closed[0].away).toBeUndefined();

    expect(addFound(l, [{ id: "main", modified: 1 }, { id: "b1111", modified: 1 }, { id: "../x", modified: 1 }])).toBe(l);
    const found = addFound(l, [{ id: "b2222", modified: Date.UTC(2026, 10, 3, 12) }, { id: "b3333", modified: 0 }]);
    expect(found.closed.map((c) => [c.id, c.away])).toEqual([["b1111", true], ["b2222", true], ["b3333", true]]);
    expect(found.closed[1].name).toMatch(/^Board from .*2026/);
    expect(found.closed[2].name).toBe("Older board");
  });

  it("renames, reorders and goes round the tabs", () => {
    let l = renameTab(three(), "b1111", "  Kabanata 2 — the market  ");
    expect(l.tabs[1].name).toBe("Kabanata 2 — the market");
    expect(renameTab(l, "b1111", "   ")).toBe(l);
    expect(cleanName("x".repeat(80))).toHaveLength(60);
    l = moveTab(l, "b2222", 0);
    expect(ids(l)).toEqual(["b2222", "main", "b1111"]);
    expect(ids(moveTab(l, "b2222", 99))).toEqual(["main", "b1111", "b2222"]);
    expect(neighborTab(three(), 1)).toBe("b2222");
    expect(neighborTab({ ...three(), active: "b2222" }, 1)).toBe("main");
    expect(neighborTab({ ...three(), active: "main" }, -1)).toBe("b2222");
  });

  it("names new boards Board, Board 2, Board 3…", () => {
    expect(uniqueName(defaultTabs())).toBe("Board");
    const l = addTab(addTab(defaultTabs(), { id: "b1111", name: "Board" }), { id: "b2222", name: "board 2" });
    expect(uniqueName(l)).toBe("Board 3");
  });

  it("knows which board a backup belongs to, and still words its reason", () => {
    expect(backupBoard("20261208-101010-000-periodic~b1111.whitey")).toBe("b1111");
    expect(backupBoard("20261208-101010-000-periodic.whitey")).toBe("main");
    expect(backupReason("20261208-101010-000-periodic~b1111.whitey")).toBe("Automatic, while you worked");
    expect(backupReason("20261208-101010-000-before-tabs.whitey")).toBe("Before boards moved into tabs");
  });
});

it("a picture drawn after its board was closed still reaches the list", () => {
  const l = setThumb(closeTab(three(), three().tabs[1].id, 5), three().tabs[1].id, "data:image/jpeg;base64,AA");
  expect(l.closed[0].thumb).toBe("data:image/jpeg;base64,AA");
});
