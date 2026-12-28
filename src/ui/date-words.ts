import { addDays, dayFirstIn, daysBetween, startOfDay } from "../model/dates";

let byDevice = (() => {
  const parts = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(2027, 0, 25));
  return dayFirstIn(parts.map((p) => (p.type === "literal" ? "/" : p.type[0])).join(""));
})();

/** Does this device write 5/1/2027 for 5 January? */
export const dayFirst = (): boolean => byDevice;

/** Windows has a date setting of its own, such as "dd/MM/yyyy", that the web view doesn't follow. */
export function useShortDate(pattern: string | null | undefined): void {
  if (pattern) byDevice = dayFirstIn(pattern);
}

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Jan 5", with the year when it isn't this one. In English like the rest of Whitey, and in a form Whitey reads back. */
export function dayName(d: Date): string {
  const year = d.getFullYear();
  return `${SHORT[d.getMonth()]} ${d.getDate()}${year === new Date().getFullYear() ? "" : `, ${year}`}`;
}

export function timeName(minutes: number): string {
  return new Date(2027, 0, 1, 0, minutes).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** "Tue, Jan 5 · in 8 days" */
export function whenIs(day: Date, minutes?: number): string {
  const n = daysBetween(startOfDay(Date.now()), day);
  const away = n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "yesterday" : n > 0 ? `in ${n} days` : `${-n} days ago`;
  return `${DAYS[day.getDay()]}, ${dayName(day)}${minutes === undefined ? "" : `, ${timeName(minutes)}`} · ${away}`;
}

/** For a reminder: "today at 7:00 PM", "Tue, Jan 5 at 9:00 AM" */
export function momentName(at: number): string {
  const t = new Date(at), day = startOfDay(t), today = startOfDay(Date.now());
  const name = daysBetween(today, day) === 0 ? "today" : daysBetween(addDays(today, 1), day) === 0 ? "tomorrow" : `${DAYS[day.getDay()]}, ${dayName(day)}`;
  return `${name} at ${timeName(t.getHours() * 60 + t.getMinutes())}`;
}
