import { daysBetween, startOfDay, type DateMatch } from "../model/dates";
import { wantsOffer } from "../model/habits";
import { newId } from "../model/ids";
import { dueReminders, reminderFor, suggestedTime, type Reminder } from "../model/reminders";
import { habits, reminders as store } from "../platform/habits";
import { momentName, whenIs } from "./date-words";
import { ICONS } from "./icons";
import type { WhiteyUI } from "./ui";
import "./reminders.css";

const CHECK_MS = 20_000;
const HOUR = 3_600_000;

export interface ReminderHooks {
  /** The board on screen. */
  board(): string;
  boardName(id: string): string;
  /** False when its board is closed and there is no room for another tab. She is told so. */
  canVisit(board: string): boolean;
  /** Go to an item, on another board if need be. */
  visit(board: string, item: string): void;
  /** She is not drawing, typing or in a window. */
  idle(): boolean;
  /** Whitey is not in front: say so outside it, where the device can. */
  away(): boolean;
  notify(): void;
  changed(): void;
}

/** Sets reminders for dates on the board, and shows them when Whitey is open. */
export class Reminders {
  private notified = new Set<string>();
  private retry?: ReturnType<typeof setTimeout>;

  constructor(private readonly ui: WhiteyUI, private readonly hooks: ReminderHooks) {}

  start(): void {
    setInterval(() => this.check(), CHECK_MS);
    // Timers sleep in the background on a phone, and with the computer.
    document.addEventListener("visibilitychange", () => this.check());
    this.check();
  }

  all(): Reminder[] {
    return store.load();
  }
  board(): string {
    return this.hooks.board();
  }
  boardName(id: string): string {
    return this.hooks.boardName(id);
  }
  visit(r: Reminder): void {
    this.hooks.visit(r.board, r.item);
  }

  private save(all: readonly Reminder[]): void {
    if (!store.save(all)) this.ui.toast("Whitey couldn't save the reminder. This device may be out of space.", 5000);
    this.hooks.changed();
  }

  /** The bell next to a date. */
  edit(m: DateMatch, board = this.board()): void {
    const set = reminderFor(store.load(), board, m);
    const at = set ? new Date(set.at) : suggestedTime(m, habits.load().reminder, Date.now());
    this.ask(m.snippet, whenIs(m.day, m.minutes), at, set, (time) => {
      habits.change((h) => {
        const before = daysBetween(startOfDay(time), m.day);
        const own = m.minutes === undefined && before >= 0 && before <= 365;
        return { ...h, passed: 0, ...(own ? { reminder: { before, minutes: time.getHours() * 60 + time.getMinutes() } } : {}) };
      });
      return { id: newId("r"), board, item: m.item, text: m.snippet, at: time.getTime() };
    });
  }

  /** A reminder whose line isn't in the list any more. */
  change(r: Reminder): void {
    this.ask(r.text, "", new Date(r.at), r, (time) => ({ ...r, at: time.getTime() }));
  }

  private ask(text: string, when: string, at: Date, set: Reminder | undefined, make: (time: Date) => Reminder): void {
    const pad = (n: number) => String(n).padStart(2, "0");
    this.ui.openDialog((root, close) => {
      root.classList.add("remind");
      root.innerHTML = `
        <h2>${ICONS.bell} ${set ? "Change reminder" : "Remind me"}</h2>
        <p class="remind-line"></p>
        <small class="remind-when"></small>
        <label>When <input type="datetime-local" autofocus></label>
        <p class="dlg-sub">Whitey can only remind you while it's open. If it's closed then, you'll see this the next time you open it.</p>
        <p class="remind-error" role="alert"></p>
        <div class="actions">
          <button class="secondary left">Remove</button>
          <button class="secondary cancel">Cancel</button>
          <button class="primary">${set ? "Save" : "Set reminder"}</button>
        </div>`;
      const find = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
      find(".remind-line").textContent = text;
      find(".remind-when").textContent = when;
      find(".remind-when").hidden = !when;
      const input = find<HTMLInputElement>("input"), remove = find<HTMLButtonElement>(".left");
      input.value = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`;
      remove.hidden = !set;
      remove.onclick = () => {
        close();
        this.save(store.load().filter((r) => r.id !== set!.id));
      };
      find<HTMLButtonElement>(".cancel").onclick = close;
      find<HTMLButtonElement>(".primary").onclick = () => {
        const time = new Date(input.value);
        if (!(time.getTime() > Date.now())) {
          find(".remind-error").textContent = "Pick a day and time that's still ahead.";
          return input.focus();
        }
        const next = make(time);
        close();
        this.save([...store.load().filter((r) => r.id !== set?.id), next]);
        this.ui.toast(`Whitey reminds you ${momentName(next.at)} if it's open.`, 3500);
      };
    });
  }

  /** A date was just written: offer a reminder, unless she keeps passing on it. `taken` runs first when she wants it. */
  offer(m: DateMatch, taken?: () => void): void {
    const board = this.board();
    if (!wantsOffer(habits.load()) || reminderFor(store.load(), board, m)) return;
    // Counted as passed until she takes it.
    habits.change((h) => ({ ...h, passed: h.passed + 1 }));
    this.ui.toast(`${whenIs(m.day, m.minutes)}. Want a reminder?`, 6000, { label: "Remind me", run: () => {
      habits.change((h) => ({ ...h, passed: 0 }));
      taken?.();
      this.edit(m, board);
    } });
  }

  private check(): void {
    const due = dueReminders(store.load(), Date.now());
    if (!due.length) return;
    if (this.hooks.away() && due.some((r) => !this.notified.has(r.id))) {
      for (const r of due) this.notified.add(r.id);
      this.hooks.notify();
    }
    if (document.visibilityState !== "visible") return;
    if (this.hooks.idle()) return this.show(due);
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this.check(), 1000);
  }

  private show(due: readonly Reminder[]): void {
    const ids = new Set(due.map((r) => r.id));
    this.ui.openDialog((root, close) => {
      root.classList.add("remind");
      root.innerHTML = `<h2>${ICONS.bell} ${due.length === 1 ? "Reminder" : "Reminders"}</h2><ul></ul>
        <div class="actions"><button class="secondary left">In an hour</button><button class="primary" autofocus>Done</button></div>`;
      const list = root.querySelector("ul")!;
      // Kept until she has seen them, also if Whitey closes while this is open.
      let later = 0;
      const seen = () => {
        // An earlier window can report its closing late.
        if (this.ui.dialog.open && root.isConnected) return;
        this.ui.dialog.removeEventListener("close", seen);
        const rest = store.load();
        this.save(later ? rest.map((r) => (ids.has(r.id) ? { ...r, at: later } : r)) : rest.filter((r) => !ids.has(r.id)));
        for (const id of ids) this.notified.delete(id);
      };
      this.ui.dialog.addEventListener("close", seen);
      for (const r of due) {
        const row = document.createElement("li"), words = document.createElement("span"), when = document.createElement("small"), go = document.createElement("button");
        words.textContent = r.text;
        when.textContent = [momentName(r.at), r.board === this.board() ? "" : this.boardName(r.board)].filter(Boolean).join(" · ");
        go.className = "secondary";
        go.textContent = "Show";
        go.setAttribute("aria-label", "Show " + r.text);
        go.onclick = () => {
          if (this.hooks.canVisit(r.board)) {
            close();
            return this.visit(r);
          }
          later = Date.now() + HOUR;
          close();
          this.ui.toast("Whitey reminds you again in an hour.", 5000);
        };
        const about = document.createElement("div");
        about.append(words, when);
        row.append(about, go);
        list.append(row);
      }
      root.querySelector<HTMLButtonElement>(".left")!.onclick = () => { later = Date.now() + HOUR; close(); };
      root.querySelector<HTMLButtonElement>(".primary")!.onclick = close;
    });
  }
}
