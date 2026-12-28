import { expect, it } from "vitest";
import { cleanHabits, countCommand, NO_HABITS, oftenUsed, wantsOffer, type Habits } from "./habits";
import { cleanReminders, dueReminders, suggestedTime } from "./reminders";

it("shows the most used commands in the menu's order, and lets old ones fade", () => {
  const use = (h: Habits, label: string, n: number) => Array.from({ length: n }).reduce<Habits>((all) => countCommand(all, label), h);
  let h = use(use(use(use(NO_HABITS, "A", 3), "B", 2), "C", 9), "D", 4);
  h = use(h, "E", 5);
  expect(oftenUsed(h, ["A", "B", "C", "D", "E"])).toEqual(["C", "D", "E"]);
  expect(oftenUsed(use(h, "B", 24), ["A", "B", "C", "D", "E"])).toEqual(["B", "C"]);
});

it("survives damaged storage", () => {
  for (const bad of [null, 3, "x", [], { menu: 4 }, { menu: { a: -1, b: "2" }, reminder: { before: -3, minutes: 1 }, passed: "9" }]) expect(cleanHabits(bad)).toEqual(NO_HABITS);
  expect(wantsOffer(cleanHabits({ passed: 3 }))).toBe(false);
  const good = { id: "r", board: "main", item: "n", text: "Jan 5", at: 5 };
  expect(cleanReminders([null, {}, { ...good, at: "5" }, good])).toEqual([good]);
  expect(cleanReminders({})).toEqual([]);
  expect(dueReminders([{ ...good, at: 9 }, good, { ...good, at: 2 }], 5).map((r) => r.at)).toEqual([2, 5]);
});

it("suggests the written time, then her usual one, and never a time that passed", () => {
  const now = new Date(2026, 11, 28, 14, 2).getTime(), day = new Date(2027, 0, 5);
  const usual = { before: 1, minutes: 19 * 60 };
  expect(suggestedTime({ day }, undefined, now)).toEqual(new Date(2027, 0, 5, 9));
  expect(suggestedTime({ day }, usual, now)).toEqual(new Date(2027, 0, 4, 19));
  expect(suggestedTime({ day, minutes: 930 }, usual, now)).toEqual(new Date(2027, 0, 5, 15, 30));
  expect(suggestedTime({ day: new Date(2026, 11, 28) }, undefined, now)).toEqual(new Date(2026, 11, 28, 15, 5));
});
