// Reminders for dates on the board. Whitey has no background service: they show while
// it is open, and missed ones the next time it starts. Pure: no DOM.

import { addDays, type DateMatch } from "./dates";
import type { ReminderHabit } from "./habits";

export interface Reminder {
  id: string;
  /** The board (tab id) and the item on it to come back to. */
  board: string;
  item: string;
  /** The line as it was when the reminder was set. */
  text: string;
  /** When to remind, in ms. */
  at: number;
}

export function cleanReminders(raw: unknown): Reminder[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r) =>
    r && [r.id, r.board, r.item, r.text].every((v) => typeof v === "string") && Number.isFinite(r.at)
      ? [{ id: r.id, board: r.board, item: r.item, text: r.text, at: r.at }] : []);
}

export const dueReminders = (all: readonly Reminder[], now: number): Reminder[] => all.filter((r) => r.at <= now).sort((a, b) => a.at - b.at);

/** The reminder set for this line of the board. */
export const reminderFor = (all: readonly Reminder[], board: string, m: DateMatch): Reminder | undefined =>
  all.find((r) => r.board === board && r.item === m.item && r.text === m.snippet);

const HOUR = 3_600_000;

/** The time to suggest: as written, or as she chose the last time, or 9 in the morning. In an hour when that has passed. */
export function suggestedTime(m: Pick<DateMatch, "day" | "minutes">, habit: ReminderHabit | undefined, now: number): Date {
  const day = m.minutes === undefined ? addDays(m.day, -(habit?.before ?? 0)) : m.day;
  const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, m.minutes ?? habit?.minutes ?? 9 * 60);
  if (at.getTime() > now) return at;
  return new Date(Math.ceil((now + HOUR) / 300_000) * 300_000);
}
