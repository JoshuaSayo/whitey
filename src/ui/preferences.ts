import {
  KEY_ACTIONS,
  KEY_GROUPS,
  FIXED_KEYS,
  MAX_KEYS,
  assignKey,
  changedCount,
  comboFromEvent,
  comboLabel,
  isChanged,
  keyAction,
  removeKey,
  resetAction,
  resolveBindings,
  type KeyGroup,
  type KeyOverrides,
} from "../model/keybinds";
import { AUTOSAVE_CHOICES, BACKUP_CHOICES, DEFAULT_AUTOSAVE, DEFAULT_BACKUP_MINUTES, type AutosaveMode, type BackupMinutes } from "../model/prefs";
import { ICONS, type IconName } from "./icons";
import { keymap } from "./keymap";

export type PrefsSection = "general" | "saving" | "keys";

/** What the Preferences page reads and changes; the app keeps and saves the values. */
export interface PrefsHooks {
  mobile: boolean;
  fingerDraws(): boolean;
  setFingerDraws(on: boolean): void;
  straighten(): boolean;
  setStraighten(on: boolean): void;
  canAutoUpdate(): boolean;
  autoUpdate(): boolean;
  setAutoUpdate(on: boolean): void;
  canAutostart(): boolean;
  autostartOn(): boolean;
  setAutostart(on: boolean): Promise<void>;
  autosave(): AutosaveMode;
  setAutosave(m: AutosaveMode): void;
  backupMinutes(): BackupMinutes;
  setBackupMinutes(n: BackupMinutes): void;
  keyOverrides(): KeyOverrides;
  setKeyOverrides(o: KeyOverrides): void;
  /** Every preference on this page back to how Whitey came. */
  resetEverything(): Promise<void>;
}

const SECTIONS: { id: PrefsSection; label: string; icon: IconName; desktopOnly?: true }[] = [
  { id: "general", label: "General", icon: "settings" },
  { id: "saving", label: "Saving", icon: "saveClock" },
  { id: "keys", label: "Keyboard shortcuts", icon: "keyboard", desktopOnly: true },
];

/** A soft color per group of shortcuts, from the sticky-note colors. */
const GROUP_TINT: Record<KeyGroup, string> = {
  tools: "#e6defc",
  drawing: "#ffe0cc",
  edit: "#d6f2e0",
  view: "#d7ebfb",
  file: "#fff1b8",
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function switchRow(label: string, hint: string, on: boolean, change: (on: boolean) => void | Promise<void>, id: string): HTMLElement {
  const row = el("div", "pref-row");
  const words = el("div", "pref-words");
  words.append(el("div", "pref-label", label));
  if (hint) words.append(el("div", "pref-hint", hint));
  const sw = el("button", "pref-switch");
  sw.type = "button";
  sw.setAttribute("role", "switch");
  sw.setAttribute("aria-checked", String(on));
  sw.setAttribute("aria-label", label);
  sw.dataset.pref = id;
  sw.innerHTML = "<span></span>";
  sw.addEventListener("click", async () => {
    const next = sw.getAttribute("aria-checked") !== "true";
    sw.setAttribute("aria-checked", String(next));
    await change(next);
  });
  row.append(words, sw);
  return row;
}

/**
 * Menu > Preferences: General switches, Saving (how often it saves and backs up)
 * and, on the desktop, the keyboard shortcuts editor.
 */
export function buildPreferences(root: HTMLElement, close: () => void, hooks: PrefsHooks, start: PrefsSection = "general"): void {
  root.classList.add("prefs-dlg");
  const sections = SECTIONS.filter((s) => !(s.desktopOnly && hooks.mobile));
  let current: PrefsSection = sections.some((s) => s.id === start) ? start : "general";

  const head = el("div", "prefs-head");
  head.innerHTML = `<h2>${ICONS.settings}<span>Preferences</span></h2>`;
  const x = el("button", "prefs-close");
  x.type = "button";
  x.setAttribute("aria-label", "Close preferences");
  x.innerHTML = ICONS.close;
  x.addEventListener("click", close);
  head.append(x);

  const nav = el("nav", "prefs-nav");
  nav.setAttribute("role", "tablist");
  const pane = el("section", "prefs-pane");
  pane.setAttribute("role", "tabpanel");
  const body = el("div", "prefs-body");
  body.append(nav, pane);
  root.append(head, body);

  // The shortcuts editor listens for keys while a key cap is waiting.
  let stopKeys: (() => void) | null = null;

  const show = (id: PrefsSection) => {
    stopKeys?.();
    stopKeys = null;
    current = id;
    for (const b of nav.querySelectorAll<HTMLButtonElement>("button")) {
      b.setAttribute("aria-selected", String(b.dataset.section === id));
    }
    pane.replaceChildren();
    pane.scrollTop = 0;
    pane.dataset.section = id;
    if (id === "general") general(pane, hooks, show);
    else if (id === "saving") saving(pane, hooks);
    else stopKeys = shortcuts(pane, hooks, root);
  };

  for (const s of sections) {
    const b = el("button");
    b.type = "button";
    b.dataset.section = s.id;
    b.setAttribute("role", "tab");
    b.innerHTML = `${ICONS[s.icon]}<span>${s.label}</span>`;
    b.addEventListener("click", () => show(s.id));
    nav.append(b);
  }
  show(current);
  // Start with the keyboard on the section list, not the close button.
  nav.querySelector<HTMLButtonElement>(`[data-section="${current}"]`)?.setAttribute("autofocus", "");
  root.closest("dialog")?.addEventListener("close", () => stopKeys?.(), { once: true });
}

// ------------------------------------------------------------------ general

function general(pane: HTMLElement, hooks: PrefsHooks, reopen: (id: PrefsSection) => void): void {
  pane.append(el("h3", "", "General"));
  const card = el("div", "pref-card");
  if (hooks.mobile) {
    card.append(
      switchRow(
        "Draw with finger",
        "Off: one finger moves the board and you draw with a pen.",
        hooks.fingerDraws(),
        (on) => hooks.setFingerDraws(on),
        "finger",
      ),
    );
  }
  card.append(
    switchRow(
      "Hold to straighten",
      "Hold the pen still at the end of a line or shape to make it neat.",
      hooks.straighten(),
      (on) => hooks.setStraighten(on),
      "straighten",
    ),
  );
  if (hooks.canAutoUpdate()) {
    card.append(
      switchRow(
        "Look for updates by itself",
        "Whitey only asks; nothing installs without you.",
        hooks.autoUpdate(),
        (on) => hooks.setAutoUpdate(on),
        "autoUpdate",
      ),
    );
  }
  if (hooks.canAutostart()) {
    card.append(
      switchRow(
        "Open when Windows starts",
        "Whitey opens by itself, just as you left it.",
        hooks.autostartOn(),
        (on) => hooks.setAutostart(on),
        "autostart",
      ),
    );
  }
  pane.append(card);

  // Two taps, so a stray click can't undo all her choices.
  const reset = el("div", "pref-reset-all");
  const btn = el("button", "pref-ghost", "Reset all preferences");
  btn.type = "button";
  btn.dataset.pref = "resetAll";
  let armed = false;
  btn.addEventListener("click", async () => {
    if (!armed) {
      armed = true;
      btn.textContent = "Sure? Tap again to reset everything";
      btn.classList.add("armed");
      setTimeout(() => {
        armed = false;
        btn.textContent = "Reset all preferences";
        btn.classList.remove("armed");
      }, 4000);
      return;
    }
    await hooks.resetEverything();
    reopen("general");
  });
  reset.append(btn, el("span", "pref-hint", "Shortcuts, saving and these switches go back to how Whitey came. Your boards stay as they are."));
  pane.append(reset);
}

// ------------------------------------------------------------------- saving

function saving(pane: HTMLElement, hooks: PrefsHooks): void {
  pane.append(el("h3", "", "Saving"));

  const card = el("div", "pref-card");
  card.append(el("div", "pref-label", "Save my board"));
  const choices = el("div", "pref-choices");
  choices.setAttribute("role", "radiogroup");
  choices.setAttribute("aria-label", "Save my board");
  const warn = el("p", "pref-warn");
  const saveKey = keymap.label("save", " or ");
  warn.innerHTML = `${ICONS.info}<span>Whitey still saves when it closes or goes to the background. While you work, press ${saveKey ? "<kbd></kbd> or " : ""}Menu &gt; Save now.</span>`;
  const k = warn.querySelector("kbd");
  if (k) k.textContent = saveKey;
  const paint = () => {
    const m = hooks.autosave();
    for (const b of choices.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-checked", String(b.dataset.value === m));
    warn.hidden = m !== "manual";
  };
  for (const c of AUTOSAVE_CHOICES) {
    const b = el("button", "pref-choice");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.value = c.id;
    b.dataset.pref = `autosave-${c.id}`;
    b.innerHTML = `<span class="dot"></span><span class="pref-choice-words"><b></b><small></small></span>`;
    b.querySelector("b")!.textContent = c.label;
    b.querySelector("small")!.textContent = c.hint;
    b.addEventListener("click", () => {
      hooks.setAutosave(c.id);
      paint();
    });
    choices.append(b);
  }
  card.append(choices, warn);

  const backups = el("div", "pref-card");
  backups.append(el("div", "pref-label", "Make a backup copy"));
  backups.append(el("div", "pref-hint", "While the board keeps changing. Menu > Restore from a backup brings one back."));
  const seg = el("div", "pref-seg");
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", "Make a backup copy");
  const paintSeg = () => {
    for (const b of seg.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-checked", String(Number(b.dataset.value) === hooks.backupMinutes()));
  };
  for (const n of BACKUP_CHOICES) {
    const b = el("button", "", `Every ${n} min`);
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.value = String(n);
    b.dataset.pref = `backup-${n}`;
    b.addEventListener("click", () => {
      hooks.setBackupMinutes(n);
      paintSeg();
    });
    seg.append(b);
  }
  backups.append(seg);

  const reset = el("button", "pref-ghost", "Reset to default");
  reset.type = "button";
  reset.innerHTML = `${ICONS.reset}<span>Reset to default</span>`;
  reset.addEventListener("click", () => {
    hooks.setAutosave(DEFAULT_AUTOSAVE);
    hooks.setBackupMinutes(DEFAULT_BACKUP_MINUTES);
    paint();
    paintSeg();
  });

  pane.append(card, backups, reset);
  paint();
  paintSeg();
}

// ---------------------------------------------------------------- shortcuts

interface Waiting {
  id: string;
  slot: number;
}
interface Clash {
  id: string;
  slot: number;
  combo: string;
  other: string;
  canSwap: boolean;
}

/** The cute keyboard shortcuts editor. Returns a function that stops listening. */
function shortcuts(pane: HTMLElement, hooks: PrefsHooks, dialogRoot: HTMLElement): () => void {
  let waiting: Waiting | null = null;
  let clash: Clash | null = null;
  let oops: { id: string; text: string } | null = null;
  let justSet: { id: string; combo: string } | null = null;
  let query = "";

  const top = el("div", "keys-top");
  const title = el("h3", "", "Keyboard shortcuts");
  const sub = el("p", "keys-sub", "Click a key to change it, then press the new keys. Esc cancels.");
  const tools = el("div", "keys-tools");
  const search = el("input", "keys-search");
  search.type = "search";
  search.placeholder = "Find a shortcut…";
  search.setAttribute("aria-label", "Find a shortcut");
  const count = el("span", "keys-count");
  const resetAll = el("button", "pref-ghost");
  resetAll.type = "button";
  resetAll.dataset.pref = "resetKeys";
  resetAll.innerHTML = `${ICONS.reset}<span>Reset all shortcuts</span>`;
  tools.append(search, count, resetAll);
  // A little row of key caps that says hi, for fun.
  const sticker = el("div", "keys-sticker");
  sticker.setAttribute("aria-hidden", "true");
  for (const ch of ["H", "I", "♥"]) sticker.append(el("span", "", ch));
  const titleRow = el("div", "keys-title-row");
  titleRow.append(title, sticker);
  top.append(titleRow, sub, tools);
  const list = el("div", "keys-list");
  pane.append(top, list);

  const save = (o: KeyOverrides) => hooks.setKeyOverrides(o);

  const render = () => {
    const overrides = hooks.keyOverrides();
    const bindings = resolveBindings(overrides);
    const n = changedCount(overrides);
    count.textContent = n ? `${n} changed` : "";
    resetAll.disabled = n === 0;
    const scroll = list.scrollTop;
    list.replaceChildren();
    const q = query.trim().toLowerCase();
    let shown = 0;

    for (const g of KEY_GROUPS) {
      const defs = KEY_ACTIONS.filter((a) => a.group === g.id).filter((a) => {
        if (!q) return true;
        const keys = (bindings[a.id] ?? []).map(comboLabel).join(" ").toLowerCase();
        return a.label.toLowerCase().includes(q) || keys.includes(q);
      });
      if (!defs.length) continue;
      const card = el("div", "keys-group");
      card.style.setProperty("--tint", GROUP_TINT[g.id]);
      card.append(el("div", "keys-group-title", g.label));
      for (const def of defs) {
        shown++;
        const row = el("div", "key-row");
        row.dataset.action = def.id;
        if (isChanged(bindings, def.id)) row.classList.add("changed");
        if (clash?.other === def.id) row.classList.add("is-other");
        const name = el("span", "key-name", def.label);
        const caps = el("span", "key-caps");
        const keys = bindings[def.id] ?? [];
        keys.forEach((combo, slot) => caps.append(keycap(def.id, def.label, slot, combo)));
        if (waiting?.id === def.id && waiting.slot >= keys.length) caps.append(keycap(def.id, def.label, waiting.slot, null));
        else if (keys.length < MAX_KEYS) {
          const add = el("button", "key-add");
          add.type = "button";
          add.innerHTML = ICONS.plus;
          add.setAttribute("aria-label", keys.length ? `Add another key for ${def.label}` : `Add a key for ${def.label}`);
          add.dataset.tip = keys.length ? "Add another key" : "Add a key";
          add.addEventListener("click", () => listen(def.id, keys.length));
          caps.append(add);
        }
        const reset = el("button", "key-reset");
        reset.type = "button";
        reset.innerHTML = ICONS.reset;
        reset.setAttribute("aria-label", `Put ${def.label} back to ${def.defaults.map(comboLabel).join(" or ") || "no key"}`);
        reset.dataset.tip = `Back to ${def.defaults.map(comboLabel).join(" or ")}`;
        reset.hidden = !isChanged(bindings, def.id);
        reset.addEventListener("click", () => {
          save(resetAction(hooks.keyOverrides(), def.id));
          justSet = { id: def.id, combo: def.defaults[0] ?? "" };
          clear();
          render();
        });
        row.append(name, caps, reset);
        card.append(row);
        if (clash?.id === def.id) card.append(clashBubble(clash));
        else if (oops?.id === def.id) card.append(oopsBubble(oops.text));
      }
      list.append(card);
    }

    if (!q) {
      const fixed = el("div", "keys-group keys-fixed");
      fixed.style.setProperty("--tint", "#efe9df");
      fixed.append(el("div", "keys-group-title", "Always the same"));
      for (const f of FIXED_KEYS) {
        const row = el("div", "key-row locked");
        const caps = el("span", "key-caps");
        caps.append(el("kbd", "keycap fixed", f.keys));
        row.append(el("span", "key-name", f.label), caps, lockMark());
        fixed.append(row);
      }
      list.append(fixed);
    } else if (!shown) {
      const empty = el("div", "keys-empty");
      empty.textContent = `No shortcut matches “${query.trim()}”.`;
      list.append(empty);
    }
    list.scrollTop = scroll;
    justSet = null;
  };

  const lockMark = () => {
    const s = el("span", "key-lock");
    s.innerHTML = ICONS.lock;
    s.dataset.tip = "Whitey needs this one";
    return s;
  };

  const keycap = (id: string, label: string, slot: number, combo: string | null): HTMLElement => {
    const b = el("button", "keycap");
    b.type = "button";
    const isWaiting = waiting?.id === id && waiting.slot === slot;
    if (isWaiting) {
      b.classList.add("listening");
      b.innerHTML = `<span class="keycap-hint">Press keys…</span>`;
      b.setAttribute("aria-label", `${label}: press the new keys, or Esc to cancel`);
    } else {
      b.textContent = comboLabel(combo!);
      b.setAttribute("aria-label", `${label}: ${comboLabel(combo!)}. Click to change`);
      if (justSet && justSet.id === id && justSet.combo === combo) b.classList.add("pop");
    }
    b.dataset.slot = String(slot);
    b.addEventListener("click", () => {
      if (isWaiting) stopWaiting();
      else listen(id, slot);
    });
    if (combo && !isWaiting) {
      // Right-click (or the little x on hover) takes a key away.
      const rm = el("span", "keycap-x");
      rm.innerHTML = "×";
      rm.setAttribute("role", "button");
      rm.setAttribute("aria-label", `Remove ${comboLabel(combo)} from ${label}`);
      rm.addEventListener("click", (e) => {
        e.stopPropagation();
        save(removeKey(hooks.keyOverrides(), id, slot));
        clear();
        render();
      });
      b.append(rm);
      b.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        save(removeKey(hooks.keyOverrides(), id, slot));
        clear();
        render();
      });
    }
    return b;
  };

  const clashBubble = (c: Clash): HTMLElement => {
    const box = el("div", "key-bubble clash");
    box.setAttribute("role", "alert");
    const otherLabel = keyAction(c.other)?.label ?? c.other;
    const words = el("p");
    words.innerHTML = `<b class="face">o_o</b> <span></span>`;
    words.querySelector("span")!.textContent = `${comboLabel(c.combo)} is already the key for ${otherLabel}.`;
    const acts = el("div", "key-bubble-actions");
    const mk = (text: string, cls: string, fn: () => void, pref: string) => {
      const b = el("button", cls, text);
      b.type = "button";
      b.dataset.pref = pref;
      b.addEventListener("click", fn);
      acts.append(b);
    };
    if (c.canSwap) mk("Swap them", "bubble-main", () => settle("swap"), "swap");
    mk(`Use it here`, c.canSwap ? "bubble-soft" : "bubble-main", () => settle("steal"), "steal");
    mk("Cancel", "bubble-soft", () => {
      clear();
      render();
    }, "cancelClash");
    box.append(words, acts);
    return box;
  };

  const oopsBubble = (text: string): HTMLElement => {
    const box = el("div", "key-bubble oops");
    box.setAttribute("role", "alert");
    const p = el("p");
    p.innerHTML = `<b class="face">&gt;_&lt;</b> <span></span>`;
    p.querySelector("span")!.textContent = text;
    box.append(p);
    return box;
  };

  const settle = (how: "swap" | "steal") => {
    if (!clash) return;
    const r = assignKey(hooks.keyOverrides(), clash.id, clash.slot, clash.combo, how);
    if (r.ok) {
      save(r.overrides);
      justSet = { id: clash.id, combo: clash.combo };
    }
    clear();
    render();
  };

  const clear = () => {
    waiting = null;
    clash = null;
    oops = null;
  };

  const listen = (id: string, slot: number) => {
    clear();
    waiting = { id, slot };
    render();
    list.querySelector<HTMLElement>(".keycap.listening")?.focus({ preventScroll: true });
  };

  const stopWaiting = () => {
    waiting = null;
    render();
  };

  const onKey = (e: KeyboardEvent) => {
    if (!waiting) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
      stopWaiting();
      return;
    }
    const combo = comboFromEvent(e);
    const cap = list.querySelector<HTMLElement>(".keycap.listening .keycap-hint");
    if (!combo) {
      // Only modifiers so far: show them while she finds the rest.
      const mods = [e.ctrlKey || e.metaKey ? "Ctrl" : "", e.altKey ? "Alt" : "", e.shiftKey ? "Shift" : ""].filter(Boolean);
      if (cap) cap.textContent = mods.length ? `${mods.join("+")}+…` : "Press keys…";
      return;
    }
    const w = waiting;
    const r = assignKey(hooks.keyOverrides(), w.id, w.slot, combo);
    if (r.ok) {
      save(r.overrides);
      justSet = { id: w.id, combo };
      clear();
    } else if (r.reason === "reserved") {
      waiting = { ...w };
      oops = { id: w.id, text: r.message };
    } else {
      const mine = resolveBindings(hooks.keyOverrides())[w.id] ?? [];
      clash = { id: w.id, slot: w.slot, combo, other: r.other, canSwap: w.slot < mine.length };
      waiting = null;
    }
    render();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (waiting) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  // Esc would close the whole dialog while a key cap is waiting or a question is open.
  const dialog = dialogRoot.closest("dialog");
  const onCancel = (e: Event) => {
    if (waiting || clash || oops) {
      e.preventDefault();
      if (!waiting) {
        clear();
        render();
      }
    }
  };
  // A click anywhere else stops waiting.
  const onDown = (e: PointerEvent) => {
    if (!waiting) return;
    const t = e.target as HTMLElement;
    if (!t.closest(".keycap.listening")) stopWaiting();
  };
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("keyup", onKeyUp, true);
  dialog?.addEventListener("cancel", onCancel);
  dialogRoot.addEventListener("pointerdown", onDown, true);

  search.addEventListener("input", () => {
    query = search.value;
    clear();
    render();
  });
  resetAll.addEventListener("click", () => {
    save({});
    clear();
    render();
    list.classList.remove("all-reset");
    void list.offsetWidth;
    list.classList.add("all-reset");
  });

  render();
  return () => {
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("keyup", onKeyUp, true);
    dialog?.removeEventListener("cancel", onCancel);
    dialogRoot.removeEventListener("pointerdown", onDown, true);
  };
}
