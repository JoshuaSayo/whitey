import { describe, expect, it } from "vitest";
import { changeFolder, cleanFolders, directory, folderNames, matchFolder, setLabel } from "./directory";
import type { Labels } from "./library";
import type { TabList } from "./tabs";

const tabs: TabList = {
  version: 1,
  active: "main",
  tabs: [
    { id: "main", name: "Chapter 10" },
    { id: "b222", name: "Chapter 2" },
  ],
  closed: [
    { id: "b333", name: "Café sketch", closedAt: 5 },
    { id: "b444", name: "Old try", closedAt: 1, away: true },
  ],
};
const labels: Labels = { main: { collection: "Novel" }, b222: { collection: "Novel", star: true }, b444: { star: true, collection: "Novel" } };
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe("the Boards list", () => {
  it("has open and closed boards by name, in folders, and boards put away apart", () => {
    const d = directory(tabs, labels, ["Empty"]);
    expect(d.folders.map((f) => [f.name, names(f.rows)])).toEqual([["Empty", []], ["Novel", ["Chapter 2", "Chapter 10"]]]);
    expect(names(d.starred)).toEqual(["Chapter 2"]);
    expect(d.loose).toEqual([{ id: "b333", name: "Café sketch", open: false, away: false, star: false, folder: "" }]);
    expect(names(d.away)).toEqual(["Old try"]);
  });
  it("finds by board or folder name, whatever the accents and capitals", () => {
    expect(names(directory(tabs, labels, [], "cafe").loose)).toEqual(["Café sketch"]);
    const d = directory(tabs, labels, ["Empty"], "NOVEL");
    expect(d.folders.map((f) => f.name)).toEqual(["Novel"]);
    expect(names(d.away)).toEqual(["Old try"]);
  });
  it("keeps empty folders and joins names that differ only in capitals", () => {
    expect(cleanFolders([" Short   comics ", "short comics", "", 4, "A"])).toEqual(["Short comics", "A"]);
    expect(cleanFolders("x")).toEqual([]);
    expect(folderNames(labels, ["Comics", "Novel"])).toEqual(["Comics", "Novel"]);
    expect(matchFolder(labels, ["Comics"], " novel ")).toBe("Novel");
    expect(matchFolder(labels, [], "New")).toBe("New");
  });
  it("sets stars and folders without changing the old labels", () => {
    expect(setLabel(labels, "b333", { folder: "Novel" }).b333).toEqual({ collection: "Novel" });
    expect(setLabel(labels, "b222", { folder: "" }).b222).toEqual({ star: true });
    expect(Object.hasOwn(setLabel(labels, "main", { folder: "" }), "main")).toBe(false);
    expect(labels.main).toEqual({ collection: "Novel" });
  });
  it("renames a folder everywhere and removes one without losing its boards", () => {
    const renamed = changeFolder(labels, ["Novel", "Comics"], "Novel", "Comics");
    expect(renamed.folders).toEqual(["Comics"]);
    expect(renamed.labels.b222).toEqual({ star: true, collection: "Comics" });
    const gone = changeFolder(labels, ["Novel"], "Novel", "");
    expect(gone.folders).toEqual([]);
    expect(names(directory(tabs, gone.labels, gone.folders).loose)).toEqual(["Café sketch", "Chapter 2", "Chapter 10"]);
  });
});
