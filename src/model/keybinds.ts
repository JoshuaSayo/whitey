/**
 * Keyboard shortcuts she can change (Preferences > Keyboard shortcuts).
 *
 * A key combo is kept as a short string such as "P", "Ctrl+Shift+G", "Shift+1",
 * "F5" or "?". Modifiers always come in the order Ctrl, Alt, Shift. Letters are
 * upper case; digits are the physical number keys (so Shift+1 stays "Shift+1");
 * other symbols are what the key types (Shift+/ is "?", Ctrl+Shift+= is "Ctrl++").
 * The mouse's side buttons count as keys too: "Mouse4" (back) and "Mouse5" (forward).
 *
 * Only her changes are saved (`KeyOverrides`), so new default shortcuts in later
 * versions still reach her. Pure: no DOM.
 */

export type KeyGroup = "tools" | "drawing" | "edit" | "view" | "boards" | "file";

export interface KeyActionDef {
  id: string;
  label: string;
  group: KeyGroup;
  defaults: string[];
  /** Also works while typing in a box such as Find (only when the key is a function key, F1-F24). */
  global?: true;
}

/** Most keys an action can have. */
export const MAX_KEYS = 2;

export const KEY_GROUPS: { id: KeyGroup; label: string }[] = [
  { id: "tools", label: "Tools" },
  { id: "drawing", label: "Drawing and text" },
  { id: "edit", label: "Edit" },
  { id: "view", label: "View" },
  { id: "boards", label: "Boards and tabs" },
  { id: "file", label: "Board and app" },
];

export const KEY_ACTIONS: readonly KeyActionDef[] = [
  { id: "pen", label: "Pen", group: "tools", defaults: ["P"] },
  { id: "highlighter", label: "Highlighter", group: "tools", defaults: ["M"] },
  { id: "pen1", label: "My pen 1", group: "tools", defaults: ["1"] },
  { id: "pen2", label: "My pen 2", group: "tools", defaults: ["2"] },
  { id: "pen3", label: "My pen 3", group: "tools", defaults: ["3"] },
  { id: "eraser", label: "Eraser", group: "tools", defaults: ["E"] },
  { id: "fill", label: "Fill bucket", group: "tools", defaults: ["G"] },
  { id: "smudge", label: "Smudge", group: "tools", defaults: ["J"] },
  { id: "lasso", label: "Lasso select (draw around)", group: "tools", defaults: ["L"] },
  { id: "rectSelect", label: "Rectangle select (drag a box)", group: "tools", defaults: ["S"] },
  { id: "hand", label: "Hand (move around)", group: "tools", defaults: ["H"] },
  { id: "rect", label: "Rectangle", group: "tools", defaults: ["R"] },
  { id: "ellipse", label: "Ellipse", group: "tools", defaults: ["O"] },
  { id: "line", label: "Line", group: "tools", defaults: ["I"] },
  { id: "connector", label: "Connector", group: "tools", defaults: ["C"] },
  { id: "arrow", label: "Arrow", group: "tools", defaults: ["A"] },
  { id: "note", label: "Sticky note", group: "tools", defaults: ["N"] },
  { id: "text", label: "Text box", group: "tools", defaults: ["T"] },
  { id: "picture", label: "Picture", group: "tools", defaults: ["U"] },
  { id: "eyedropper", label: "Pick a color from the board", group: "tools", defaults: ["K"] },

  { id: "thinner", label: "Thinner", group: "drawing", defaults: ["["] },
  { id: "thicker", label: "Thicker", group: "drawing", defaults: ["]"] },
  { id: "dashed", label: "Dashed lines", group: "drawing", defaults: ["D"] },
  { id: "bold", label: "Bold text", group: "drawing", defaults: ["Ctrl+B"] },
  { id: "italic", label: "Italic text", group: "drawing", defaults: ["Ctrl+I"] },

  { id: "undo", label: "Undo", group: "edit", defaults: ["Ctrl+Z"] },
  { id: "redo", label: "Redo", group: "edit", defaults: ["Ctrl+Y", "Ctrl+Shift+Z"] },
  { id: "selectAll", label: "Select all", group: "edit", defaults: ["Ctrl+A"] },
  { id: "delete", label: "Delete selection", group: "edit", defaults: ["Delete", "Backspace"] },
  { id: "duplicate", label: "Duplicate", group: "edit", defaults: ["Ctrl+D"] },
  { id: "group", label: "Group", group: "edit", defaults: ["Ctrl+G"] },
  { id: "ungroup", label: "Ungroup", group: "edit", defaults: ["Ctrl+Shift+G"] },
  { id: "front", label: "Bring to front", group: "edit", defaults: ["Ctrl+]"] },
  { id: "back", label: "Send to back", group: "edit", defaults: ["Ctrl+["] },
  { id: "flipX", label: "Flip left to right", group: "edit", defaults: ["Shift+H"] },
  { id: "flipY", label: "Flip upside down", group: "edit", defaults: ["Shift+V"] },
  { id: "link", label: "Add or change a link", group: "edit", defaults: ["Ctrl+K"] },
  { id: "copyStyle", label: "Copy style", group: "edit", defaults: ["Ctrl+Alt+C"] },
  { id: "pasteStyle", label: "Paste style", group: "edit", defaults: ["Ctrl+Alt+V"] },

  { id: "zoomIn", label: "Zoom in", group: "view", defaults: ["Ctrl+=", "Ctrl++"] },
  { id: "zoomOut", label: "Zoom out", group: "view", defaults: ["Ctrl+-"] },
  { id: "zoom100", label: "Zoom to 100%", group: "view", defaults: ["Ctrl+0"] },
  { id: "fit", label: "Fit everything in view", group: "view", defaults: ["Shift+1"] },
  { id: "minimap", label: "Show or hide mini-map", group: "view", defaults: ["Shift+M"] },
  { id: "present", label: "Present", group: "view", defaults: ["F5"], global: true },
  { id: "pin", label: "Keep on top (pin)", group: "view", defaults: ["Ctrl+T"] },
  { id: "focus", label: "Hide or show the toolbar", group: "view", defaults: ["Ctrl+\\"] },

  { id: "boards", label: "Show or hide Boards", group: "boards", defaults: ["B"] },
  { id: "newBoard", label: "New board", group: "boards", defaults: ["Ctrl+N"] },
  { id: "closeTab", label: "Close this tab", group: "boards", defaults: ["Ctrl+W"] },
  { id: "nextTab", label: "Next tab", group: "boards", defaults: ["Ctrl+Tab", "Ctrl+PageDown"] },
  { id: "prevTab", label: "Previous tab", group: "boards", defaults: ["Ctrl+Shift+Tab", "Ctrl+PageUp"] },
  { id: "reopenTab", label: "Reopen the last closed tab", group: "boards", defaults: ["Ctrl+Shift+T"] },

  { id: "save", label: "Save now", group: "file", defaults: ["Ctrl+S"] },
  { id: "open", label: "Open a board file", group: "file", defaults: ["Ctrl+O"] },
  { id: "saveCopy", label: "Save a copy", group: "file", defaults: ["Ctrl+Shift+S"] },
  { id: "export", label: "Export as picture or PDF", group: "file", defaults: ["Ctrl+Shift+E"] },
  { id: "find", label: "Find on board", group: "file", defaults: ["Ctrl+F"] },
  { id: "findNext", label: "Next match", group: "file", defaults: ["F3"], global: true },
  { id: "findPrev", label: "Previous match", group: "file", defaults: ["Shift+F3"], global: true },
  { id: "preferences", label: "Preferences", group: "file", defaults: ["Ctrl+,"] },
  { id: "help", label: "Help guide", group: "file", defaults: ["F1", "?"], global: true },
];

const BY_ID = new Map(KEY_ACTIONS.map((a) => [a.id, a]));

export function keyAction(id: string): KeyActionDef | undefined {
  return BY_ID.get(id);
}

/** Shortcuts that always stay the same, shown as locked rows. */
export const FIXED_KEYS: { label: string; keys: string }[] = [
  { label: "Copy / Cut / Paste", keys: "Ctrl+C / Ctrl+X / Ctrl+V" },
  { label: "Move around while held", keys: "Space" },
  { label: "Cancel, close, let go of a selection", keys: "Esc" },
  { label: "Move without lining up", keys: "Hold Alt while dragging" },
  { label: "Turn in 15° steps", keys: "Hold Shift on the round handle" },
  { label: "Next / previous match in the Find box", keys: "Enter / Shift+Enter" },
  { label: "Next / previous spot while presenting", keys: "Arrow keys" },
];

/** Keys Whitey needs for itself; they can't be given to an action. */
const RESERVED = new Set(["Escape", "Space", "Tab", "Shift+Tab", "Ctrl+C", "Ctrl+X", "Ctrl+V", "Ctrl+Shift+V", "Alt+F4"]);

/** Why a combo can't be used, in words, or null when it can. */
export function reservedReason(combo: string): string | null {
  if (!RESERVED.has(combo)) return null;
  if (combo === "Escape") return "Esc is how you cancel, so it can't be a shortcut.";
  if (combo === "Space") return "Space is for moving around (hold it and drag).";
  if (combo === "Tab" || combo === "Shift+Tab") return "Tab moves between buttons, so it can't be a shortcut.";
  if (combo === "Alt+F4") return "Alt+F4 closes the window.";
  return `${comboLabel(combo)} is for copy and paste.`;
}

// ------------------------------------------------------------------ combos

export interface KeyLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock", "NumLock", "ScrollLock", "OS", "Fn", "FnLock", "Hyper", "Super", "Symbol", "SymbolLock"]);

/**
 * The combo a key press stands for, or null for a lone modifier or an unusable key
 * ("Dead", "Unidentified", IME composition).
 */
export function comboFromEvent(e: KeyLike): string | null {
  let key = e.key;
  if (!key || MODIFIER_KEYS.has(key) || key === "Dead" || key === "Unidentified" || key === "Process") return null;
  let shift = !!e.shiftKey;
  const digit = e.code && /^Digit[0-9]$/.test(e.code) ? e.code.slice(5) : null;
  if (digit !== null) key = digit;
  else if (key === " ") key = "Space";
  else if (key.length === 1) {
    if (/[a-z]/i.test(key)) key = key.toUpperCase();
    // A symbol already says whether Shift was held ("?" is Shift+/).
    else if (!/[0-9]/.test(key)) shift = false;
  } else if (key === "Esc") key = "Escape";
  else if (key === "Del") key = "Delete";
  return joinCombo(!!(e.ctrlKey || e.metaKey), !!e.altKey, shift, key);
}

export interface MouseLike {
  button: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

/**
 * The combo a mouse side button stands for ("Mouse4" back, "Mouse5" forward, with
 * any held modifiers), or null for the left, middle and right buttons, which
 * draw and move the board. Browsers only report these five buttons: extra ones
 * on a gaming mouse reach Whitey only if the mouse's own app turns them into keys.
 */
export function comboFromMouse(e: MouseLike): string | null {
  const key = e.button === 3 ? "Mouse4" : e.button === 4 ? "Mouse5" : null;
  if (!key) return null;
  return joinCombo(!!(e.ctrlKey || e.metaKey), !!e.altKey, !!e.shiftKey, key);
}

/** True when a combo is a mouse side button rather than a key. */
export function isMouseCombo(combo: string): boolean {
  const p = parseCombo(combo);
  return !!p && (p.key === "Mouse4" || p.key === "Mouse5");
}

function joinCombo(ctrl: boolean, alt: boolean, shift: boolean, key: string): string {
  return `${ctrl ? "Ctrl+" : ""}${alt ? "Alt+" : ""}${shift ? "Shift+" : ""}${key}`;
}

/** Split a combo string; null when it is not well formed. */
export function parseCombo(s: string): { ctrl: boolean; alt: boolean; shift: boolean; key: string } | null {
  if (typeof s !== "string" || !s || s.length > 32) return null;
  let rest = s;
  const mods = { ctrl: false, alt: false, shift: false };
  for (;;) {
    const m = /^(Ctrl|Alt|Shift)\+(.+)$/.exec(rest);
    if (!m) break;
    const mod = m[1].toLowerCase() as "ctrl" | "alt" | "shift";
    if (mods[mod]) return null;
    mods[mod] = true;
    rest = m[2];
  }
  const key = rest;
  if (!key || MODIFIER_KEYS.has(key)) return null;
  if (key.length === 1) {
    if (/[a-z]/.test(key) || key.trim() === "") return null;
  } else if (!/^[A-Z][A-Za-z0-9]*$/.test(key)) return null;
  // Canonical order only, so the same keys can't be written two ways.
  if (joinCombo(mods.ctrl, mods.alt, mods.shift, key) !== s) return null;
  return { ...mods, key };
}

const KEY_NAMES: Record<string, string> = {
  Escape: "Esc",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  PageUp: "Page Up",
  PageDown: "Page Down",
  Backspace: "Backspace",
  Delete: "Delete",
  Enter: "Enter",
  Space: "Space",
  Mouse4: "Mouse back",
  Mouse5: "Mouse forward",
};

/** How a combo is shown on a key cap: "Ctrl+Shift+G", "Esc", "←". */
export function comboLabel(combo: string): string {
  const p = parseCombo(combo);
  if (!p) return combo;
  return joinCombo(p.ctrl, p.alt, p.shift, KEY_NAMES[p.key] ?? p.key);
}

/** True for F1 to F24, with or without modifiers. */
export function isFunctionKey(combo: string): boolean {
  const p = parseCombo(combo);
  return !!p && /^F([1-9]|1[0-9]|2[0-4])$/.test(p.key);
}

// ------------------------------------------------------------ bindings

/** Her changes only: action id -> its keys (an empty list means "no key"). */
export type KeyOverrides = Record<string, string[]>;
/** Every action's keys after her changes. */
export type KeyBindings = Record<string, string[]>;

/** Clean up overrides read from settings.json: known actions, well-formed combos, no doubles. */
export function sanitizeKeyOverrides(raw: unknown): KeyOverrides {
  const out: KeyOverrides = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const taken = new Set<string>();
  for (const def of KEY_ACTIONS) {
    const v = (raw as Record<string, unknown>)[def.id];
    if (!Array.isArray(v)) continue;
    const keys: string[] = [];
    for (const k of v) {
      if (typeof k !== "string" || !parseCombo(k) || reservedReason(k) || taken.has(k) || keys.length >= MAX_KEYS) continue;
      keys.push(k);
      taken.add(k);
    }
    // A list she emptied on purpose is kept; one with nothing usable left falls back to the defaults.
    if (keys.length || v.length === 0) out[def.id] = keys;
  }
  return out;
}

/**
 * Every action's keys. Her keys win: a default key she gave to another action
 * is dropped from its old action, so a new default can never steal her key.
 */
export function resolveBindings(overrides: KeyOverrides = {}): KeyBindings {
  const hers = new Set<string>();
  for (const id of Object.keys(overrides)) if (BY_ID.has(id)) for (const k of overrides[id]) hers.add(k);
  const out: KeyBindings = {};
  for (const def of KEY_ACTIONS) {
    out[def.id] = overrides[def.id] ? [...overrides[def.id]] : def.defaults.filter((k) => !hers.has(k));
  }
  return out;
}

/** Which action a combo runs (the first in list order, if two ever share one). */
export function actionForCombo(bindings: KeyBindings, combo: string): string | null {
  for (const def of KEY_ACTIONS) if (bindings[def.id]?.includes(combo)) return def.id;
  return null;
}

/** Combos used by more than one action, with the actions that share them. */
export function findConflicts(bindings: KeyBindings): Map<string, string[]> {
  const users = new Map<string, string[]>();
  for (const def of KEY_ACTIONS) {
    for (const k of bindings[def.id] ?? []) users.set(k, [...(users.get(k) ?? []), def.id]);
  }
  for (const [k, ids] of users) if (ids.length < 2) users.delete(k);
  return users;
}

/** The keys of one action for a tooltip or menu: "Ctrl+Y or Ctrl+Shift+Z", or "" when it has none. */
export function keysLabel(bindings: KeyBindings, id: string, sep = " or "): string {
  return (bindings[id] ?? []).map(comboLabel).join(sep);
}

/** The overrides to save after an action got new keys: an action back at its defaults is left out. */
export function withKeys(overrides: KeyOverrides, id: string, keys: string[]): KeyOverrides {
  const def = BY_ID.get(id);
  if (!def) return overrides;
  const next = { ...overrides };
  if (sameKeys(keys, def.defaults)) delete next[id];
  else next[id] = [...keys];
  return next;
}

function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((k, i) => k === b[i]);
}

export type AssignResult =
  | { ok: true; overrides: KeyOverrides }
  | { ok: false; reason: "reserved"; message: string }
  | { ok: false; reason: "conflict"; other: string };

/**
 * Give `combo` to action `id`, replacing its key at `slot` (or adding one when
 * `slot` is past its last key). With `onConflict` unset, a key that already belongs
 * to another action is refused with `conflict`. "steal" takes it from the other
 * action; "swap" also gives the other action the key being replaced.
 */
export function assignKey(
  overrides: KeyOverrides,
  id: string,
  slot: number,
  combo: string,
  onConflict?: "steal" | "swap",
): AssignResult {
  const reserved = reservedReason(combo);
  if (reserved) return { ok: false, reason: "reserved", message: reserved };
  const bindings = resolveBindings(overrides);
  const mine = [...(bindings[id] ?? [])];
  const old = slot < mine.length ? mine[slot] : null;
  const other = actionForCombo(bindings, combo);
  let next = overrides;
  if (other && other !== id) {
    if (!onConflict) return { ok: false, reason: "conflict", other };
    let theirs = bindings[other].filter((k) => k !== combo);
    if (onConflict === "swap" && old && !theirs.includes(old)) {
      const at = bindings[other].indexOf(combo);
      theirs = [...theirs];
      theirs.splice(Math.min(at, theirs.length), 0, old);
    }
    next = withKeys(next, other, theirs);
  }
  // A key already on this action moves to the slot instead of appearing twice.
  const without = mine.filter((k) => k !== combo);
  if (old && old !== combo) {
    const at = without.indexOf(old);
    without.splice(at, 1, combo);
  } else if (!old) {
    without.push(combo);
  } else {
    without.splice(Math.min(slot, without.length), 0, combo);
  }
  next = withKeys(next, id, without.slice(0, MAX_KEYS));
  // Pin every action's keys whose defaults now collide, so nothing ends up doubled.
  return { ok: true, overrides: settle(next) };
}

/** Remove one key from an action. */
export function removeKey(overrides: KeyOverrides, id: string, slot: number): KeyOverrides {
  const keys = [...(resolveBindings(overrides)[id] ?? [])];
  keys.splice(slot, 1);
  return withKeys(overrides, id, keys);
}

/** Put one action back to its default keys, taking them back from any action she gave them to. */
export function resetAction(overrides: KeyOverrides, id: string): KeyOverrides {
  const def = BY_ID.get(id);
  if (!def) return overrides;
  let next: KeyOverrides = { ...overrides };
  delete next[id];
  for (const k of def.defaults) {
    const owner = Object.keys(next).find((o) => next[o].includes(k));
    if (owner) next = withKeys(next, owner, next[owner].filter((x) => x !== k));
  }
  return settle(next);
}

/** Make the saved overrides match what is in effect, so no key is listed on two actions. */
function settle(overrides: KeyOverrides): KeyOverrides {
  const bindings = resolveBindings(overrides);
  let next = overrides;
  for (const def of KEY_ACTIONS) {
    if (!overrides[def.id] && !sameKeys(bindings[def.id], def.defaults)) next = { ...next, [def.id]: bindings[def.id] };
  }
  return next;
}

/** Number of actions whose keys differ from the defaults. */
export function changedCount(overrides: KeyOverrides): number {
  const b = resolveBindings(overrides);
  return KEY_ACTIONS.filter((d) => !sameKeys(b[d.id], d.defaults)).length;
}

export function isChanged(bindings: KeyBindings, id: string): boolean {
  const def = BY_ID.get(id);
  return !!def && !sameKeys(bindings[id] ?? [], def.defaults);
}
