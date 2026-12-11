import { describe, expect, it } from "vitest";
import {
  KEY_ACTIONS,
  actionForCombo,
  assignKey,
  changedCount,
  comboFromEvent,
  comboFromMouse,
  comboLabel,
  findConflicts,
  isFunctionKey,
  isMouseCombo,
  parseCombo,
  removeKey,
  reservedReason,
  resetAction,
  resolveBindings,
  sanitizeKeyOverrides,
  withKeys,
  type KeyOverrides,
} from "./keybinds";

const ev = (key: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean; meta?: boolean; code?: string } = {}) => ({
  key,
  code: mods.code,
  ctrlKey: mods.ctrl,
  shiftKey: mods.shift,
  altKey: mods.alt,
  metaKey: mods.meta,
});

describe("key combos", () => {
  it("reads key presses the same way however they are typed", () => {
    expect(comboFromEvent(ev("p"))).toBe("P");
    expect(comboFromEvent(ev("P"))).toBe("P"); // caps lock
    expect(comboFromEvent(ev("P", { shift: true }))).toBe("Shift+P");
    expect(comboFromEvent(ev("G", { ctrl: true, shift: true }))).toBe("Ctrl+Shift+G");
    expect(comboFromEvent(ev("z", { meta: true }))).toBe("Ctrl+Z");
    expect(comboFromEvent(ev("!", { shift: true, code: "Digit1" }))).toBe("Shift+1");
    expect(comboFromEvent(ev("1", { code: "Digit1" }))).toBe("1");
    expect(comboFromEvent(ev("?", { shift: true, code: "Slash" }))).toBe("?");
    expect(comboFromEvent(ev("+", { ctrl: true, shift: true, code: "Equal" }))).toBe("Ctrl++");
    expect(comboFromEvent(ev("=", { ctrl: true, code: "Equal" }))).toBe("Ctrl+=");
    expect(comboFromEvent(ev(" "))).toBe("Space");
    expect(comboFromEvent(ev("F3", { shift: true }))).toBe("Shift+F3");
    expect(comboFromEvent(ev("Esc"))).toBe("Escape");
  });

  it("ignores lone modifiers and unusable keys", () => {
    for (const k of ["Control", "Shift", "Alt", "Meta", "Dead", "Unidentified", "Process", ""]) expect(comboFromEvent(ev(k))).toBeNull();
  });

  it("parses only well-formed combos in the usual order", () => {
    expect(parseCombo("Ctrl+Shift+G")).toEqual({ ctrl: true, alt: false, shift: true, key: "G" });
    expect(parseCombo("Ctrl++")).toEqual({ ctrl: true, alt: false, shift: false, key: "+" });
    expect(parseCombo("Shift+Ctrl+G")).toBeNull();
    expect(parseCombo("Ctrl+g")).toBeNull();
    expect(parseCombo("Ctrl+Ctrl+G")).toBeNull();
    expect(parseCombo("Ctrl+")).toBeNull();
    expect(parseCombo("Ctrl+Control")).toBeNull();
    expect(parseCombo("<img>")).toBeNull();
    expect(parseCombo(42 as unknown as string)).toBeNull();
  });

  it("every default is well formed and not reserved", () => {
    for (const a of KEY_ACTIONS) for (const k of a.defaults) {
      expect(parseCombo(k), `${a.id} ${k}`).not.toBeNull();
      expect(reservedReason(k)).toBeNull();
    }
    expect(findConflicts(resolveBindings())).toEqual(new Map());
  });

  it("shows keys in friendly words", () => {
    expect(comboLabel("Escape")).toBe("Esc");
    expect(comboLabel("Ctrl+ArrowLeft")).toBe("Ctrl+←");
    expect(isFunctionKey("Shift+F3")).toBe(true);
    expect(isFunctionKey("F")).toBe(false);
  });
});

describe("bindings", () => {
  it("uses the defaults until she changes something", () => {
    const b = resolveBindings();
    expect(actionForCombo(b, "P")).toBe("pen");
    expect(actionForCombo(b, "L")).toBe("lasso");
    expect(actionForCombo(b, "S")).toBe("rectSelect");
    expect(actionForCombo(b, "U")).toBe("picture");
    expect(actionForCombo(b, "Ctrl+Shift+Z")).toBe("redo");
    expect(actionForCombo(b, "Q")).toBeNull();
  });

  it("gives a key to an action, and refuses one another action has", () => {
    let o: KeyOverrides = {};
    const r = assignKey(o, "pen", 0, "Q");
    expect(r.ok).toBe(true);
    o = r.ok ? r.overrides : o;
    expect(resolveBindings(o).pen).toEqual(["Q"]);
    const clash = assignKey(o, "pen", 0, "E");
    expect(clash).toEqual({ ok: false, reason: "conflict", other: "eraser" });
  });

  it("swaps keys between two actions", () => {
    const r = assignKey({}, "pen", 0, "E", "swap");
    if (!r.ok) throw new Error("refused");
    const b = resolveBindings(r.overrides);
    expect(b.pen).toEqual(["E"]);
    expect(b.eraser).toEqual(["P"]);
    expect(findConflicts(b).size).toBe(0);
  });

  it("takes a key from another action without doubling it", () => {
    const r = assignKey({}, "pen", 1, "E", "steal");
    if (!r.ok) throw new Error("refused");
    const b = resolveBindings(r.overrides);
    expect(b.pen).toEqual(["P", "E"]);
    expect(b.eraser).toEqual([]);
    expect(findConflicts(b).size).toBe(0);
  });

  it("refuses keys Whitey needs", () => {
    for (const k of ["Escape", "Space", "Ctrl+C", "Ctrl+V", "Tab"]) {
      const r = assignKey({}, "pen", 0, k);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe("reserved");
    }
  });

  it("adds a second key, and moving a key within an action never doubles it", () => {
    let r = assignKey({}, "pen", 1, "Q");
    if (!r.ok) throw new Error("refused");
    expect(resolveBindings(r.overrides).pen).toEqual(["P", "Q"]);
    r = assignKey(r.overrides, "pen", 1, "P");
    if (!r.ok) throw new Error("refused");
    expect(resolveBindings(r.overrides).pen).toEqual(["P"]);
  });

  it("removes and resets keys, and forgets changes that match the defaults", () => {
    let o = removeKey({}, "redo", 1);
    expect(resolveBindings(o).redo).toEqual(["Ctrl+Y"]);
    expect(changedCount(o)).toBe(1);
    o = resetAction(o, "redo");
    expect(o).toEqual({});
    expect(withKeys({}, "pen", ["P"])).toEqual({});
  });

  it("resetting an action takes its keys back from whoever has them", () => {
    const r = assignKey({}, "eraser", 0, "P", "steal");
    if (!r.ok) throw new Error("refused");
    expect(resolveBindings(r.overrides).pen).toEqual([]);
    const o = resetAction(r.overrides, "pen");
    const b = resolveBindings(o);
    expect(b.pen).toEqual(["P"]);
    expect(b.eraser).toEqual([]);
    expect(findConflicts(b).size).toBe(0);
  });

  it("her key wins over a default that would clash with it", () => {
    // As if a later version made "D" a default for some action while she uses D for the pen.
    const b = resolveBindings({ pen: ["D"], eraser: ["P"] });
    expect(b.pen).toEqual(["D"]);
    expect(b.eraser).toEqual(["P"]);
    expect(findConflicts(b).size).toBe(0);
  });

  it("cleans up whatever settings.json holds", () => {
    expect(sanitizeKeyOverrides(null)).toEqual({});
    expect(sanitizeKeyOverrides([1, 2])).toEqual({});
    expect(
      sanitizeKeyOverrides({
        pen: ["Q", "Q", "nope", "Escape", "W", "X"],
        eraser: ["Q"],
        unknown: ["Z"],
        lasso: "L",
        hand: [],
      }),
    ).toEqual({ pen: ["Q", "W"], hand: [] });
  });
});

describe("mouse side buttons", () => {
  it("turns the back and forward buttons into combos, with held keys", () => {
    expect(comboFromMouse({ button: 3 })).toBe("Mouse4");
    expect(comboFromMouse({ button: 4 })).toBe("Mouse5");
    expect(comboFromMouse({ button: 3, ctrlKey: true, shiftKey: true })).toBe("Ctrl+Shift+Mouse4");
    expect(comboFromMouse({ button: 4, metaKey: true, altKey: true })).toBe("Ctrl+Alt+Mouse5");
  });

  it("leaves the left, middle and right buttons and the pen eraser alone", () => {
    for (const button of [0, 1, 2, 5]) expect(comboFromMouse({ button })).toBeNull();
  });

  it("shows them in words and keeps them like any key", () => {
    expect(comboLabel("Mouse4")).toBe("Mouse back");
    expect(comboLabel("Ctrl+Mouse5")).toBe("Ctrl+Mouse forward");
    expect(isMouseCombo("Shift+Mouse4")).toBe(true);
    expect(isMouseCombo("M")).toBe(false);
    expect(sanitizeKeyOverrides({ undo: ["Mouse4", "Ctrl+Z"], redo: ["Mouse5"] })).toEqual({ undo: ["Mouse4", "Ctrl+Z"], redo: ["Mouse5"] });
    const r = assignKey({}, "undo", 1, "Mouse4");
    expect(r.ok && resolveBindings(r.overrides).undo).toEqual(["Ctrl+Z", "Mouse4"]);
    expect(actionForCombo(resolveBindings({ eraser: ["E", "Mouse5"] }), "Mouse5")).toBe("eraser");
  });
});
