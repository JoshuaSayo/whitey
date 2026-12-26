import { describe, expect, it } from "vitest";
import {
  DEFAULT_DOCK,
  DOCK_MAX,
  TOOLBAR_IDS,
  defaultToolbar,
  isDefaultToolbar,
  moreTools,
  moveItem,
  nudgeItem,
  sanitizeDock,
  sanitizeOrder,
  sanitizeToolbar,
  setHidden,
  setInDock,
  toolbarRun,
  toolbarSettings,
} from "./toolbar";

describe("toolbar layout", () => {
  it("starts with every button in the default order, on top, with the default phone dock", () => {
    const t = sanitizeToolbar(undefined);
    expect(t).toEqual(defaultToolbar());
    expect(t.order).toEqual(TOOLBAR_IDS);
    expect(t.dock).toEqual(DEFAULT_DOCK);
    expect(isDefaultToolbar(t)).toBe(true);
    expect(toolbarSettings(t)).toBeUndefined();
  });

  it("keeps her order, drops unknown and repeated ids, and slots in buttons she has never seen next to their neighbors", () => {
    const order = sanitizeOrder(["menu", "pen", "pen", "rocket", "undo", 7]);
    // the Background button (new in 0.1.17) has no earlier neighbor, so it goes first
    expect(order.slice(0, 4)).toEqual(["background", "menu", "pen", "highlighter"]);
    expect(order.indexOf("picture")).toBe(order.indexOf("text") + 1);
    expect(order).toHaveLength(TOOLBAR_IDS.length);
    expect(new Set(order).size).toBe(TOOLBAR_IDS.length);
    // redo and fit follow undo, as they do by default
    expect(order.indexOf("redo")).toBe(order.indexOf("undo") + 1);
    expect(order.indexOf("fit")).toBe(order.indexOf("undo") + 2);
  });

  it("cleans a broken saved value", () => {
    const t = sanitizeToolbar({ pos: "diagonal", order: "nope", hidden: ["menu", "pen", "pen", "ghost"], dock: [], fade: "yes" });
    expect(t.pos).toBe("top");
    expect(t.order).toEqual(TOOLBAR_IDS);
    expect(t.hidden).toEqual(["pen"]); // the Menu can never be hidden
    expect(t.dock).toEqual(DEFAULT_DOCK);
    expect(t.fade).toBe(true);
  });

  it("saves only what she changed", () => {
    let t = defaultToolbar();
    t = { ...t, pos: "left", order: moveItem(t.order, "undo", 0) };
    t = setHidden(t, "fit", true);
    expect(toolbarSettings(t)).toEqual({ pos: "left", order: t.order, hidden: ["fit"] });
    expect(sanitizeToolbar(toolbarSettings(t))).toEqual(t);
    t = setHidden({ ...t, pos: "top", order: [...TOOLBAR_IDS] }, "fit", false);
    expect(toolbarSettings(t)).toBeUndefined();
  });

  it("moves a button to any place, or a step at a time", () => {
    const o = ["a", "b", "c", "d"];
    expect(moveItem(o, "a", 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(o, "d", 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveItem(o, "b", 99)).toEqual(["a", "c", "d", "b"]);
    expect(moveItem(o, "zz", 1)).toEqual(o);
    expect(nudgeItem(o, "c", -1)).toEqual(["a", "c", "b", "d"]);
    expect(nudgeItem(o, "a", -1)).toEqual(o);
    expect(nudgeItem(o, "d", 1)).toEqual(o);
  });

  it("hides and shows buttons, but never the Menu", () => {
    const t = setHidden(defaultToolbar(), "spots", true);
    expect(t.hidden).toEqual(["spots"]);
    expect(setHidden(t, "menu", true).hidden).toEqual(["spots"]);
    expect(setHidden(t, "spots", false).hidden).toEqual([]);
  });

  it("lays out the toolbar with a divider wherever the kind of button changes", () => {
    const t = defaultToolbar();
    const run = toolbarRun(t);
    expect(run.filter((x) => x === "sep")).toHaveLength(4);
    expect(run.slice(0, 3)).toEqual(["background", "sep", "pen"]);
    expect(run.indexOf("sep", 2)).toBe(run.indexOf("picture") + 1);
    // a hidden button leaves no gap, but shows while she customizes
    const h = setHidden(t, "colors", true);
    expect(toolbarRun(h)).not.toContain("colors");
    expect(toolbarRun(h, { customizing: true })).toContain("colors");
    // moving Undo between the tools gives it dividers on both sides
    const m = { ...t, order: moveItem(t.order, "undo", 2) };
    expect(toolbarRun(m).slice(2, 7)).toEqual(["pen", "sep", "undo", "sep", "highlighter"]);
    // Android has no window to pin
    expect(toolbarRun(t, { skip: ["pin"] })).not.toContain("pin");
  });

  it("keeps the phone dock between one and five tools", () => {
    expect(sanitizeDock(["note", "note", "text", "bogus", "add", "pen", "lasso", "hand"])).toEqual(["note", "text", "add", "pen", "lasso"]);
    expect(sanitizeDock("x")).toEqual(DEFAULT_DOCK);
    const full = [...DEFAULT_DOCK];
    expect(full).toHaveLength(DOCK_MAX);
    expect(setInDock(full, "note", true)).toEqual({ dock: full, full: true });
    const less = setInDock(full, "eraser", false).dock;
    expect(less).toEqual(["pen", "highlighter", "lasso", "add"]);
    expect(setInDock(less, "note", true).dock).toEqual(["pen", "highlighter", "lasso", "add", "note"]);
    expect(setInDock(["pen"], "pen", false).dock).toEqual(["pen"]);
    expect(setInDock(["pen"], "colors", true).dock).toEqual(["pen"]);
  });

  it("lists the tools that aren't in the dock for More", () => {
    expect(moreTools(defaultToolbar())).toEqual(["background", "fill", "smudge", "hand", "shape", "note", "text", "picture"]);
    expect(moreTools({ ...defaultToolbar(), dock: ["note", "add"] })).toEqual(["background", "pen", "highlighter", "eraser", "fill", "smudge", "lasso", "hand", "shape", "text", "picture"]);
  });
});
