import { describe, expect, it } from "vitest";
import { archiveManifest, archiveName, boardContent, isArchiveName, parseArchiveManifest, planRestore, relinkItems, restoreRoom } from "./archive";
import { createDocument } from "./document";
import { MAX_CLOSED, MAX_TABS, defaultTabs, sanitizeTabs, type TabList } from "./tabs";
import type { Item } from "./types";

const list = (tabs: string[], closed: string[] = []): TabList => ({
  version: 1,
  tabs: tabs.map((id) => ({ id, name: "Name " + id })),
  active: tabs[0],
  closed: closed.map((id) => ({ id, name: "Name " + id, closedAt: 5 })),
});
const all = (t: TabList) => new Set([...t.tabs, ...t.closed].map((b) => b.id));
const backup = (t: TabList, labels: unknown = {}) => parseArchiveManifest(JSON.stringify(archiveManifest(t, labels, all(t))));
const note = (jump?: object) => ({ id: "n", type: "note", x: 0, y: 0, w: 9, h: 9, text: "hi", color: "#ffffff", fontSize: 12, ...(jump ? { jump } : {}) }) as unknown as Item;

describe("backup list", () => {
  it("keeps order, names, pictures, stars and which boards were closed", () => {
    const t = list(["main", "b111"], ["b222"]);
    t.tabs[1].thumb = "data:image/jpeg;base64,AA";
    t.active = "b111";
    const m = backup(t, { b222: { star: true, collection: "Comics" }, gone1: { star: true } });
    expect(m.active).toBe("b111");
    expect(m.boards).toEqual([
      { id: "main", name: "Name main" },
      { id: "b111", name: "Name b111", thumb: "data:image/jpeg;base64,AA" },
      { id: "b222", name: "Name b222", closed: true, star: true, collection: "Comics" },
    ]);
  });
  it("leaves out boards that have no file yet", () => {
    expect(archiveManifest(list(["main", "b111"]), {}, new Set(["b111"])).boards.map((b) => b.id)).toEqual(["b111"]);
  });
  it("refuses other files, newer backups and bad entries", () => {
    for (const bad of ["", "{}", "null", '{"format":"whitey","items":[]}']) expect(() => parseArchiveManifest(bad)).toThrow("not a Whitey backup");
    expect(() => parseArchiveManifest('{"format":"whitey-backup","version":2,"boards":[]}')).toThrow("newer Whitey");
    const raw = { format: "whitey-backup", version: 1, boards: [{ id: "../x", name: "a" }, { id: "b111", name: " A \n b " }, { id: "b111", name: "again" }, null] };
    expect(parseArchiveManifest(JSON.stringify(raw)).boards).toEqual([{ id: "b111", name: "A b" }]);
  });
  it("names the file by local day", () => {
    const name = archiveName(new Date(2026, 0, 5, 23, 59));
    expect(name).toBe("Whitey backup 2026-01-05.whiteybackup");
    expect(isArchiveName(name) && !isArchiveName("Board.whitey")).toBe(true);
  });
});

describe("restore plan", () => {
  it("rebuilds the tabs on a fresh install and drops its empty board", () => {
    const m = backup({ ...list(["main", "b111"], ["b222"]), active: "b111" }, { main: { star: true } });
    const p = planRestore(defaultTabs(), {}, m, new Set(["main", "b111", "b222"]), new Set(["main"]), true, 1000);
    const main = p.ids.get("main")!;
    expect(main).not.toBe("main");
    expect(p.tabs.tabs.map((t) => [t.id, t.name])).toEqual([[main, "Name main"], ["b111", "Name b111"]]);
    expect(p.tabs.active).toBe("b111");
    expect(p.tabs.closed).toEqual([{ id: "b222", name: "Name b222", closedAt: 1000 }]);
    expect(p.labels).toEqual({ [main]: { star: true } });
    expect(sanitizeTabs(p.tabs)).toEqual(p.tabs);
  });
  it("never replaces a board that is here, and names the copy apart", () => {
    const now = list(["main", "b111"]);
    const p = planRestore(now, { b111: { star: true } }, backup(now), new Set(["b111"]), new Set(["main", "b111"]), false);
    expect(p.tabs.tabs.slice(0, 2)).toEqual(now.tabs);
    expect(p.tabs.active).toBe("main");
    expect(p.tabs.tabs[2].id).not.toBe("b111");
    expect(p.tabs.tabs[2].name).toBe("Name b111 2");
    expect(p.labels).toEqual({ b111: { star: true } });
  });
  it("avoids ids of files that are in no list", () => {
    const p = planRestore(list(["main"]), {}, backup(list(["b111"])), new Set(["b111"]), new Set(["b111"]), false);
    expect(p.ids.get("b111")).not.toBe("b111");
  });
  it("keeps the blank board when only closed boards come back", () => {
    const p = planRestore(defaultTabs(), {}, backup(list(["main"], ["b222"])), new Set(["b222"]), new Set(), true);
    expect(p.tabs.tabs).toHaveLength(1);
    expect(p.closed).toBe(1);
  });
  it("fits a full backup on a fresh install and stops before losing a closed board", () => {
    const ids = (n: number, k: string) => Array.from({ length: n }, (_, i) => k + String(i).padStart(4, "0"));
    const m = backup(list(ids(MAX_TABS, "o"), ids(MAX_CLOSED, "c")));
    const every = new Set(m.boards.map((b) => b.id));
    const full = planRestore(defaultTabs(), {}, m, every, new Set(), true);
    expect([full.tabs.tabs.length, full.tabs.closed.length]).toEqual([MAX_TABS, MAX_CLOSED]);
    expect(restoreRoom(defaultTabs(), false)).toBe(MAX_TABS + MAX_CLOSED - 1);
    expect(() => planRestore(defaultTabs(), {}, m, every, new Set(), false)).toThrow(`room for ${MAX_TABS + MAX_CLOSED - 1} more`);
    // 29 open tabs here: one more fits, the rest come back closed.
    const some = planRestore(list(ids(MAX_TABS - 1, "h")), {}, m, new Set(ids(3, "o")), new Set(), false);
    expect([some.tabs.tabs.length, some.closed]).toEqual([MAX_TABS, 2]);
    // The list of closed boards is full: a closed board opens in a tab.
    const other = planRestore(list(["main"], ids(MAX_CLOSED, "x")), {}, m, new Set(ids(2, "c")), new Set(), false);
    expect([other.tabs.tabs.length, other.tabs.closed.length]).toEqual([3, MAX_CLOSED]);
  });
});

it("links between boards follow them, and never point at another device's first board", () => {
  const jump = (board?: string) => note({ kind: "spot", id: "s", ...(board ? { board } : {}) });
  const own = jump(), moved = jump("main"), here = jump("b333");
  const ids = new Map([["main", "b999"]]);
  const out = relinkItems([own, moved, here, jump("b404")], ids, new Set(["main", "b333"]));
  expect(out[0]).toBe(own);
  expect(out[1].jump?.board).toBe("b999");
  expect(out[2]).toBe(here);
  expect(out[3].jump).toBeUndefined();
  expect(moved.jump?.board).toBe("main");
  expect(relinkItems([moved], new Map(), new Set(["main"]))[0].jump).toBeUndefined();
});

it("compares what is drawn, not where links lead or where she was looking", () => {
  const doc = (items: Item[], x = 0) => ({ ...createDocument(), items, view: { x, y: 0, zoom: 1 } });
  const jump = (board: string) => note({ kind: "spot", id: "s", board });
  expect(boardContent(doc([jump("main")]))).toBe(boardContent(doc([jump("b999")], 50)));
  expect(boardContent(doc([note()]))).not.toBe(boardContent(doc([{ ...note(), text: "ho" } as Item])));
});
