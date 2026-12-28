// Habits Whitey learns by counting, on this device only: which menu commands she opens
// often, when she likes to be reminded, and whether she wants the offer. Pure: no DOM.

/** Days before the date, and minutes after midnight. */
export interface ReminderHabit { before: number; minutes: number }

export interface Habits {
  /** Times each menu command was used, by its label. */
  menu: Readonly<Record<string, number>>;
  reminder?: ReminderHabit;
  /** Offers to set a reminder that she let pass, in a row. */
  passed: number;
}

export const NO_HABITS: Habits = { menu: {}, passed: 0 };

const OFTEN = 3;
const SHOWN = 3;
/** Then all counts are halved, so what she did long ago fades. */
const FULL = 24;

const wholeIn = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

export function cleanHabits(raw: any): Habits {
  if (!raw || typeof raw !== "object") return NO_HABITS;
  const menu = Object.fromEntries(Object.entries(raw.menu ?? {}).filter((e): e is [string, number] => wholeIn(e[1], FULL)));
  const r = raw.reminder;
  return {
    menu,
    ...(r && wholeIn(r.before, 365) && wholeIn(r.minutes, 1439) ? { reminder: { before: r.before, minutes: r.minutes } } : {}),
    passed: wholeIn(raw.passed, 99) ? raw.passed : 0,
  };
}

export function countCommand(h: Habits, label: string): Habits {
  const menu: Record<string, number> = { ...h.menu, [label]: (h.menu[label] ?? 0) + 1 };
  if (menu[label] >= FULL) for (const k of Object.keys(menu)) {
    menu[k] = Math.floor(menu[k] / 2);
    if (!menu[k]) delete menu[k];
  }
  return { ...h, menu };
}

/** The commands to show first, in the menu's own order so they don't jump around. */
export function oftenUsed(h: Habits, labels: readonly string[]): string[] {
  const top = labels.filter((l) => (h.menu[l] ?? 0) >= OFTEN).sort((a, b) => h.menu[b] - h.menu[a]).slice(0, SHOWN);
  return labels.filter((l) => top.includes(l));
}

/** After three offers in a row that she let pass, Whitey stops asking. Setting a reminder brings them back. */
export const wantsOffer = (h: Habits): boolean => h.passed < 3;

export const hasHabits = (h: Habits): boolean => Object.keys(h.menu).length > 0 || !!h.reminder || h.passed > 0;
