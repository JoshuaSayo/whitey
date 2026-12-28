import { cleanHabits, NO_HABITS, type Habits } from "../model/habits";
import { cleanReminders, type Reminder } from "../model/reminders";

// Kept on this device only, like the words she corrected: not in boards or backups.

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/** False when the device has no room for it. */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const habits = {
  load: (): Habits => cleanHabits(read("whitey.habits") ?? NO_HABITS),
  change(edit: (h: Habits) => Habits): void {
    write("whitey.habits", edit(habits.load()));
  },
  forget(): void {
    localStorage.removeItem("whitey.habits");
  },
};

export const reminders = {
  load: (): Reminder[] => cleanReminders(read("whitey.reminders")),
  save: (all: readonly Reminder[]): boolean => write("whitey.reminders", all),
};
