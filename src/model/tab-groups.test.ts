import { describe, expect, it } from "vitest";
import { gatherTabs, groupColors, orderTabs, stepTab } from "./tab-groups";
import type { TabList } from "./tabs";

const list = (ids: string): TabList => ({ version: 1, tabs: [...ids].map((id) => ({ id, name: id })), active: ids[0], closed: [] });
const ids = (l: TabList) => l.tabs.map((t) => t.id).join("");
/** A, C and E are in "one", B and D in "two", the rest in no folder. */
const folderOf = (id: string) => ("ACE".includes(id) ? "one" : "BD".includes(id) ? "two" : "");

describe("tab groups", () => {
  it("gathers a folder's tabs where its first one is", () => {
    expect(ids(gatherTabs(list("xAyBCzD"), folderOf))).toBe("xACyBDz");
    const tidy = list("xACyBD");
    expect(gatherTabs(tidy, folderOf)).toBe(tidy);
  });

  it("orders tabs by id and loses none", () => {
    expect(ids(orderTabs(list("xyz"), ["z", "gone", "x"]))).toBe("zxy");
  });

  it("steps past a whole group, and keeps a grouped tab inside its group", () => {
    expect(ids(stepTab(list("xACEy"), "x", 1, folderOf))).toBe("ACExy");
    expect(ids(stepTab(list("xACEy"), "y", -1, folderOf))).toBe("xyACE");
    expect(ids(stepTab(list("xyA"), "x", 1, folderOf))).toBe("yxA");
    expect(ids(stepTab(list("xACE"), "A", 1, folderOf))).toBe("xCAE");
    expect(ids(stepTab(list("xACE"), "A", -1, folderOf))).toBe("xACE");
    expect(ids(stepTab(list("ACBD"), "C", 1, folderOf))).toBe("ACBD");
    expect(ids(stepTab(list("xy"), "x", -1, folderOf))).toBe("xy");
  });

  it("gives groups shown together different colors", () => {
    const colors = groupColors(["a", "b", "c", "d", "e", "f"]);
    expect(new Set([...colors.values()].map((c) => c.line)).size).toBe(6);
    expect(groupColors(["a", "b", "c", "d", "e", "f", "g"]).size).toBe(7);
    expect(groupColors(["Story"])).toEqual(groupColors(["Story", "Story"]));
  });
});
