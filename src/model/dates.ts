// Dates written on the board, for the Dates list in Find. Fixed rules, no guessing at
// what a line is about. Pure: no DOM.

import { inkTextMatches, type InkEntry } from "./ink";
import { normalizeForFind, type FindMatch } from "./find";
import { shownCells } from "./formula";
import { itemsBBox } from "./geometry";
import { inDoneColumn } from "./task-board";
import { isHidden, type Item } from "./types";

export interface WrittenDate {
  /** Midnight on that day, on this device's clock. */
  day: Date;
  /** Minutes after midnight, when a time stands on the same line. */
  minutes?: number;
  /** Where in the line the date is. */
  from: number;
  to: number;
}

const NAMES = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE = new RegExp(
  [
    `\\b(?<m1>${NAMES})\\.?\\s+(?<d1>\\d{1,2})(?:st|nd|rd|th)?(?![\\d:%]|[.,]\\d|\\s?[ap]\\.?m\\b)(?:,?\\s+(?<y1>\\d{4})\\b)?`,
    `(?<![\\d.,:/-])(?<d2>\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?<m2>${NAMES})\\b\\.?(?:,?\\s+(?<y2>\\d{4})\\b)?`,
    `(?<![\\w.-])(?<y3>\\d{4})-(?<m3>\\d{1,2})-(?<d3>\\d{1,2})(?!\\d|-)`,
    `(?<![\\w./-])(?<a>\\d{1,2})(?:/(?<b1>\\d{1,2})/(?<y4>\\d{4}|\\d{2})|[.-](?<b2>\\d{1,2})[.-](?<y5>\\d{4}))(?![\\d/]|\\.\\d)`,
  ].join("|"),
  "gi",
);
const TIME = /\b(\d{1,2})(?::([0-5]\d))?(?:\s?[-–]\s?(\d{1,2})(?::[0-5]\d)?)?\s?([ap])\.?m\b|\b([01]?\d|2[0-3]):([0-5]\d)\b/i;

/** A date without a year stays "passed" for this long before it means next year. */
const PASSED_DAYS = 60;
const FAR_YEARS = 20;

export const startOfDay = (t: Date | number): Date => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
export const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Calendar days from `a` to `b`, also across a clock change. */
export const daysBetween = (a: Date, b: Date): number =>
  Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);

/** That day, or null when the calendar has none, such as 31 April. */
function dayOf(y: number, m: number, d: number): Date | null {
  const day = new Date(y, m, d);
  return day.getFullYear() === y && day.getMonth() === m && day.getDate() === d ? day : null;
}

/** Without a year: the first one from `PASSED_DAYS` ago on. */
function nearest(m: number, d: number, today: Date): Date | null {
  const from = addDays(today, -PASSED_DAYS);
  for (let y = from.getFullYear(); y <= today.getFullYear() + 8; y++) {
    const day = dayOf(y, m, d);
    if (day && day >= from) return day;
  }
  return null;
}

function timeIn(line: string): number | undefined {
  const t = TIME.exec(line);
  if (!t) return;
  const [, h12, min12, end, half, h24, min24] = t;
  if (half) {
    const h = Number(h12);
    if (h < 1 || h > 12) return;
    // "11-2pm" starts in the morning.
    const pm = (half.toLowerCase() === "p") !== (end !== undefined && h % 12 > Number(end) % 12);
    return ((h % 12) + (pm ? 12 : 0)) * 60 + Number(min12 ?? 0);
  }
  const h = Number(h24);
  // A bare 3:30 is in the afternoon. 03:30 is as written.
  return (h >= 1 && h <= 6 && h24.length === 1 ? h + 12 : h) * 60 + Number(min24);
}

/** Does "dd/MM/yyyy" put the day before the month? With the year in front, 3/4/2027 is month first. */
export function dayFirstIn(pattern: string): boolean {
  const [first] = /[dmy]/i.exec(pattern) ?? [];
  return first?.toLowerCase() === "d";
}

/** The dates in one line. `dayFirst`: 5/1/2027 is 5 January. */
export function datesIn(line: string, today: Date, dayFirst = false): WrittenDate[] {
  const out: WrittenDate[] = [];
  let rest = line;
  for (const hit of line.matchAll(DATE)) {
    const g = hit.groups!;
    const name = g.m1 ?? g.m2;
    let day: Date | null;
    if (name) {
      // "You may 5" and "march 5 miles" are words, "May 5" and "March 5" are dates.
      if (/^(may|mar)/.test(name)) continue;
      const m = MONTHS.indexOf(name.slice(0, 3).toLowerCase()), d = Number(g.d1 ?? g.d2);
      const y = Number(g.y1 ?? g.y2);
      day = y && Math.abs(y - today.getFullYear()) <= FAR_YEARS ? dayOf(y, m, d) : nearest(m, d, today);
    } else if (g.y3) day = dayOf(Number(g.y3), Number(g.m3) - 1, Number(g.d3));
    else {
      const a = Number(g.a), b = Number(g.b1 ?? g.b2), y = Number(g.y4 ?? g.y5);
      const first = a > 12 || (dayFirst && b <= 12);
      day = dayOf(y < 100 ? 2000 + y : y, (first ? b : a) - 1, first ? a : b);
    }
    if (!day || Math.abs(day.getFullYear() - today.getFullYear()) > FAR_YEARS) continue;
    const from = hit.index, to = from + hit[0].length;
    out.push({ day, from, to });
    rest = rest.slice(0, from) + "·".repeat(to - from) + rest.slice(to);
  }
  const minutes = out.length ? timeIn(rest) : undefined;
  return minutes === undefined ? out : out.map((d) => ({ ...d, minutes }));
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const SOON = new RegExp(`(?<!\\b(?:every|each|last|next|this|not)\\s)\\b(today|tonight|tomorrow|${WEEKDAYS.join("|")})\\b(?!['’]s?\\w)`, "i");

/**
 * "Call Bea tomorrow" with the day it means behind it, because tomorrow the word
 * would mean another day. Lines with a date of their own stay as they are.
 */
export function withDay(line: string, today: Date, format: (d: Date) => string): string {
  const word = SOON.exec(line)?.[1].toLowerCase();
  if (!word || datesIn(line, today).length) return line;
  const weekday = WEEKDAYS.indexOf(word);
  const ahead = weekday >= 0 ? (weekday - today.getDay() + 7) % 7 || 7 : word === "tomorrow" ? 1 : 0;
  return `${line} (${format(addDays(today, ahead))})`;
}

export interface DateMatch extends FindMatch {
  day: Date;
  minutes?: number;
  /** The item to come back to: `ids[0]`. */
  item: string;
}

/**
 * Every date on the board, soonest first and passed ones last. Ticked lines and cards
 * in a Done column are finished, so they are left out.
 */
export function boardDates(items: readonly Item[], query: string, ink: readonly InkEntry[], now: Date, dayFirst = false): DateMatch[] {
  const today = startOfDay(now), q = normalizeForFind(query).trim();
  const out: DateMatch[] = [];
  const done = inDoneColumn(items);
  const add = (id: string, kind: FindMatch["kind"], from: readonly Item[], line: string, shown = line) => {
    if (line.startsWith("☑ ") || (q && !(kind === "ink" ? inkTextMatches : (a: string, b: string) => a.includes(b))(normalizeForFind(shown), q))) return;
    datesIn(line, today, dayFirst).forEach(({ day, minutes }, i) => out.push({
      id: `${id}:${i}`, kind, ids: from.map((it) => it.id), item: from[0].id, day, minutes,
      bbox: itemsBBox(from), snippet: shown.replace(/^☐ /, "").replace(/\s+/g, " ").trim(),
    }));
  };
  for (const it of items) {
    if (it.hidden || done(it)) continue;
    const words = it.type === "note" || (it.type === "text" && !it.tex) ? it.text : it.type === "shape" ? it.frame ?? it.label ?? it.connector?.label : undefined;
    if (words) words.split("\n").forEach((line, i) => add(`${it.id}:${i}`, it.type === "shape" ? "shape" : it.type as "note" | "text", [it], line));
    else if (it.type === "table") {
      shownCells(it.cells).forEach((row, r) => {
        // A date alone in its cell says little. The row says what it is for.
        const whole = row.map((c) => c.text.trim()).filter(Boolean).join(" · ");
        row.forEach((c, i) => add(`${it.id}:${r}:${i}`, "table", [it], c.text, whole));
      });
    }
  }
  const strokes = ink.length ? new Map(items.filter((it) => it.type === "stroke" && !isHidden(it) && !done(it)).map((it) => [it.id, it])) : null;
  // "Jan 5" is easily read as "Ian 5", so a later reading counts when the first has no date.
  for (const line of ink) {
    const from = line.ids.flatMap((id) => strokes!.get(id) ?? []);
    if (from.length && line.texts.length) add(`ink:${line.ids[0]}`, "ink", from, line.texts.find((t) => datesIn(t, today, dayFirst).length) ?? line.texts[0]);
  }
  const at = (m: DateMatch) => m.day.getTime() + (m.minutes ?? 0) * 60_000;
  const passed = (m: DateMatch) => m.day < today;
  return out.sort((a, b) => Number(passed(a)) - Number(passed(b)) || (passed(a) ? at(b) - at(a) : at(a) - at(b)) || a.bbox.minY - b.bbox.minY);
}

