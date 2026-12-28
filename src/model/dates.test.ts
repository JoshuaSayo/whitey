import { describe, expect, it } from "vitest";
import { addDays, boardDates, datesIn, withDay, dayFirstIn } from "./dates";
import { taskColumns } from "./task-board";
import type { Item, NoteItem } from "./types";

const today = new Date(2026, 11, 28); // a Monday
const show = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const read = (line: string, dayFirst = false) => datesIn(line, today, dayFirst).map((d) => show(d.day) + (d.minutes === undefined ? "" : ` ${Math.floor(d.minutes / 60)}:${String(d.minutes % 60).padStart(2, "0")}`));

describe("dates in a line", () => {
  it.each([
    ["Finish ch. 3 by Jan 9", "2027-1-9"],
    ["january 9th, 2028", "2028-1-9"],
    ["9 January", "2027-1-9"],
    ["the 3rd of May", "2027-5-3"],
    ["Sept. 4", "2027-9-4"],
    ["Due 2027-02-03.", "2027-2-3"],
    ["1/5/2027", "2027-1-5"],
    ["1/5/27", "2027-1-5"],
    ["25/12/2026", "2026-12-25"],
    ["25.12.2026", "2026-12-25"],
    ["Dec 20", "2026-12-20"], // a few days ago, not next year
    ["Oct 1", "2027-10-1"],
    ["Feb 29", "2028-2-29"],
    ["Jan 5-7", "2027-1-5"],
  ])("%s", (line, day) => expect(read(line)).toEqual([day]));

  it("reads 5/1/2027 the way the device writes dates", () => {
    expect(read("5/1/2027")).toEqual(["2027-5-1"]);
    expect(read("5/1/2027", true)).toEqual(["2027-1-5"]);
    expect(read("1/25/2027", true)).toEqual(["2027-1-25"]);
  });

  it.each([
    "You may 5 times", "march 5 miles", "1/2 cup", "Whitey v0.2.26", "version 1.12.2026.4", "Jan 32", "2027-13-01", "31 April",
    "Jan 2027", "Chapter 12", "Dec 5%", "10-12-13", "Marco 5", "Decide 4 things", "555-01-2027-1",
  ])("leaves %s alone", (line) => expect(read(line)).toEqual([]));

  it("finds several, and a time on the same line", () => {
    expect(read("Jan 5 and Feb 6")).toEqual(["2027-1-5", "2027-2-6"]);
    expect(read("Dentist Jan 5, 3pm")).toEqual(["2027-1-5 15:00"]);
    expect(read("3:30 pm on Jan 5")).toEqual(["2027-1-5 15:30"]);
    expect(read("Jan 5 3:30")).toEqual(["2027-1-5 15:30"]);
    expect(read("Jan 5 15:00")).toEqual(["2027-1-5 15:00"]);
    expect(read("Jan 5 03:30")).toEqual(["2027-1-5 3:30"]);
    expect(read("Jan 5, 11-2pm")).toEqual(["2027-1-5 11:00"]);
    expect(read("Jan 5 12 am")).toEqual(["2027-1-5 0:00"]);
    expect(read("party 5 pm Jan 6")).toEqual(["2027-1-6 17:00"]);
  });

  it("writes the day behind tomorrow and weekdays, once", () => {
    const add = (line: string) => withDay(line, today, show);
    expect(add("Call Bea tomorrow")).toBe("Call Bea tomorrow (2026-12-29)");
    expect(add("Friday: laundry")).toBe("Friday: laundry (2027-1-1)");
    expect(add("Monday")).toBe("Monday (2027-1-4)");
    for (const same of ["Tomorrow, Dec 29", "every Friday", "next Friday", "Friday's episode", "tomorrowland", "Buy milk"]) expect(add(same)).toBe(same);
  });
});

describe("dates on the board", () => {
  const note = (id: string, text: string, x = 5000, y = 0): NoteItem => ({ id, type: "note", x, y, w: 100, h: 50, text, color: "#fff1a6", fontSize: 18 });
  it("puts the soonest first and passed ones last, without finished ones", () => {
    const [, , , , doneBox] = taskColumns(0, 0, false);
    const items: Item[] = [
      ...taskColumns(0, 0, false),
      note("late", "Jan 20"), note("two", "Plan\n☐ Dec 30 9:00\n☑ Jan 2\nJan 1"), note("old", "Dec 20"), note("older", "Dec 1"),
      note("today", "Dec 28"), { ...note("hidden", "Jan 3"), hidden: true },
      note("finished", "Jan 4", (doneBox as any).x1 + 20, 200), note("doing", "Jan 6", 350, 200),
    ];
    const found = boardDates(items, "", [], addDays(today, 0));
    expect(found.map((m) => m.snippet)).toEqual(["Dec 28", "Dec 30 9:00", "Jan 1", "Jan 6", "Jan 20", "Dec 20", "Dec 1"]);
    expect(new Set(found.map((m) => m.id)).size).toBe(found.length);
    expect(boardDates(items, "dec 3", [], today).map((m) => m.item)).toEqual(["two"]);
  });

  it("reads tables by row and handwriting by its first reading with a date", () => {
    const cells = [["Exam", "Jan 9"], ["", ""]].map((r) => r.map((text) => ({ text })));
    const table = { id: "t", type: "table", x: 0, y: 0, w: 200, h: 60, cols: [100, 100], rows: [30, 30], cells, color: "#000000", fontSize: 14, width: 1 } as unknown as Item;
    const stroke: Item = { id: "s", type: "stroke", color: "#000000", width: 2, pressure: false, points: [900, 0, 0.5, 950, 20, 0.5] };
    const found = boardDates([table, stroke], "", [{ ids: ["s"], texts: ["Bea Ian 7", "Bea Jan 7", "Bea Jan 1"] } as any], today);
    expect(found.map((m) => [m.kind, m.item, m.snippet])).toEqual([["ink", "s", "Bea Jan 7"], ["table", "t", "Exam · Jan 9"]]);
  });

  it("knows the order of the day and the month from how a device writes dates", () => {
    expect(["dd/MM/yyyy", "d.M.yy", "M/d/yyyy", "yyyy-MM-dd", "ddd, d MMM yyyy"].map(dayFirstIn)).toEqual([true, true, false, false, true]);
  });
});
