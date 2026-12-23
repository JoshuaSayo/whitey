import type { ArchiveContents, ArchiveFound } from "../editor/archive";
import type { PickedArchive, SavedArchive } from "../platform/platform";
import { ICONS } from "./icons";
import { action } from "./reference";
import type { WhiteyUI } from "./ui";
import "./handoff.css";
import "./archive.css";

type Say = (text: string) => void;

const count = (n: number, name: string) => `${n} ${name}${n === 1 ? "" : "s"}`;
const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The frame both dialogs share: a title, content, a status line and buttons. */
function sheet(ui: WhiteyUI, title: string, build: (parts: ReturnType<typeof frame>) => void, closed?: () => void) {
  ui.openDialog((root, close) => {
    const parts = frame(ui, root, close, title);
    if (closed) {
      // Opened over another dialog, that one's close event still arrives here first.
      const gone = () => {
        if (parts.mounted()) return;
        ui.dialog.removeEventListener("close", gone);
        closed();
      };
      ui.dialog.addEventListener("close", gone);
    }
    build(parts);
  });
}

function frame(ui: WhiteyUI, root: HTMLElement, close: () => void, title: string) {
  root.classList.add("handoff", "archive");
  root.innerHTML = `<header><h2></h2></header><div class="handoff-content"></div><div role="status"></div><div class="actions"></div>`;
  root.querySelector("h2")!.textContent = title;
  const main = root.querySelector<HTMLElement>(".handoff-content")!;
  const status = root.querySelector<HTMLElement>('[role="status"]')!;
  const buttons = root.querySelector<HTMLElement>(".actions")!;
  const x = action("Close", close);
  x.className = "secondary";
  x.setAttribute("aria-label", "Close");
  x.innerHTML = ICONS.close;
  root.querySelector("header")!.append(x);
  const mounted = () => root.isConnected && ui.dialog.open;
  let busy = false;
  return {
    main,
    buttons,
    close,
    mounted,
    line(text: string, tag = "p") {
      const el = document.createElement(tag);
      el.textContent = text;
      main.append(el);
      return el;
    },
    message(text: string, problem = false) {
      status.textContent = text;
      status.classList.toggle("problem", problem);
    },
    button(label: string, kind: "primary" | "secondary", run: () => void) {
      const b = action(label, run);
      b.className = kind;
      return b;
    },
    /** One job at a time. If she closed the dialog meanwhile, a problem still reaches her. */
    async run(job: () => Promise<void>) {
      if (busy) return;
      busy = true;
      main.inert = buttons.inert = true;
      root.setAttribute("aria-busy", "true");
      try {
        await job();
      } catch (err) {
        if (mounted()) this.message(reason(err), true);
        else ui.toast(reason(err), 6000);
      } finally {
        busy = false;
        main.inert = buttons.inert = false;
        root.setAttribute("aria-busy", "false");
      }
    },
  };
}

export interface BackupAll {
  open: number;
  closed: number;
  mobile: boolean;
  /** Save what is pending and check every board. */
  gather(say: Say): Promise<ArchiveContents>;
  save(contents: ArchiveContents): Promise<SavedArchive | null>;
}

export function openBackupAll(ui: WhiteyUI, request: BackupAll) {
  sheet(ui, "Back up all boards", (d) => {
    const row = d.line("", "div");
    row.className = "handoff-board";
    row.innerHTML = ICONS.backup;
    const what = document.createElement("strong");
    what.textContent = count(request.open + request.closed, "board");
    const more = document.createElement("span");
    more.textContent = "With their pictures and fonts, My Stuff, scripts and preferences" + (request.closed ? ` · ${request.closed} from Recently closed` : "");
    row.append(what, more);
    d.line(
      request.mobile
        ? "Uninstalling Whitey deletes the boards on this device. This saves them all in one file. Keep it somewhere else, such as Google Drive or your computer."
        : "This saves them all in one file. Keep it somewhere else, such as another drive or an online folder.",
    );
    d.line("Not in the file: time-lapse recordings and the automatic backups of each board.", "small");
    const save = d.button("Save backup", "primary", () =>
      void d.run(async () => {
        const contents = await request.gather((t) => d.message(t));
        if (!d.mounted()) return;
        d.message("Choose where to save it. A big backup can take a minute.");
        const done = await request.save(contents);
        if (!done) return d.message("Save cancelled.");
        const boards = count(contents.boards.length, "board");
        if (!d.mounted()) {
          ui.toast(`Saved ${boards} in ${done.name}`, 5000);
          return;
        }
        d.message("");
        d.main.replaceChildren();
        d.line(done.checked ? "Saved and checked" : "Saved", "h3");
        d.line(done.name, "strong");
        d.line([boards, done.pictures ? count(done.pictures, "picture") : "", done.fonts ? count(done.fonts, "font") : ""].filter(Boolean).join(" · "));
        if (!done.checked) d.line("Whitey could not read the file back from that place. Open it once with Restore all boards before you rely on it.");
        if (contents.damaged.length)
          d.line(`The latest save of ${contents.damaged.map((n) => `“${n}”`).join(", ")} is damaged. The backup has the best copy there is.`).className = "problem";
        if (contents.noStuff) d.line("My Stuff and scripts could not be read, so they aren't in this file. Restart Whitey and back up again to include them.").className = "problem";
        if (done.missing) d.line(`${count(done.missing, "picture or font file")} used on your boards or in My Stuff could not be found on this device, so the backup doesn't have ${done.missing === 1 ? "it" : "them"}.`).className = "problem";
        d.line("To bring your boards back, choose Menu > Boards & backups > Restore all boards and pick this file.");
        d.buttons.replaceChildren(d.button("Done", "primary", d.close));
        d.buttons.querySelector("button")!.focus();
      }));
    d.buttons.append(save);
  });
}

type Found = ArchiveFound & { picked: PickedArchive; freshInstall: boolean };
/** What to bring back besides boards. */
export interface AlsoRestore {
  stuff: boolean;
  settings: boolean;
}

export interface RestoreAll {
  pick(say: Say): Promise<Found | null>;
  /** Put the chosen boards back, then say what happened. */
  restore(found: Found, chosen: ReadonlySet<string>, also: AlsoRestore, say: Say): Promise<string>;
  /** The dialog is gone: let go of the file. */
  done(): void;
}

export function openRestoreAll(ui: WhiteyUI, request: RestoreAll) {
  let restoring = false;
  sheet(
    ui,
    "Restore all boards",
    (d) => {
      const choose = () =>
        void d.run(async () => {
          d.message("Choose your backup file.");
          const found = await request.pick((t) => d.message(t));
          if (!d.mounted()) return request.done();
          if (!found) return d.message("Open cancelled.");
          show(found);
        });
      const show = (found: Found) => {
        const { rows, manifest, picked, extras, newStuff } = found;
        d.main.replaceChildren();
        const made = new Date(manifest.created);
        d.line(picked.name, "strong");
        if (!Number.isNaN(+made)) d.line("Made " + made.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }), "small");
        const list = d.line("", "div");
        list.className = "archive-list";
        const chosen = new Set(rows.filter((r) => !r.problem && !r.here).map((r) => r.board.id));
        // On a device already in use, her choices here stay unless she asks.
        const also: AlsoRestore = { stuff: newStuff > 0, settings: found.freshInstall && !!extras };
        const go = d.button("", "primary", () =>
          void d.run(async () => {
            restoring = true;
            try {
              const result = await request.restore(found, chosen, also, (t) => d.message(t));
              if (d.mounted()) d.close();
              ui.toast(result, 6000);
            } finally {
              restoring = false;
              if (!d.mounted()) request.done();
            }
          }));
        const update = () => {
          go.textContent = chosen.size ? `Restore ${count(chosen.size, "board")}` : "Restore";
          go.disabled = !chosen.size && !also.stuff && !also.settings;
        };
        const extra = (key: keyof AlsoRestore, icon: string, name: string, about: string) => {
          const label = document.createElement("label");
          label.className = "archive-extra";
          label.innerHTML = `<input type="checkbox"><span class="archive-thumb"></span><span class="archive-text"><strong></strong><small></small></span>`;
          label.querySelector(".archive-thumb")!.innerHTML = icon;
          label.querySelector("strong")!.textContent = name;
          label.querySelector("small")!.textContent = about;
          const box = label.querySelector("input")!;
          box.checked = also[key];
          box.onchange = () => {
            also[key] = box.checked;
            update();
          };
          list.append(label);
        };
        for (const { board, about, problem, here } of rows) {
          const label = document.createElement("label");
          const box = document.createElement("input");
          box.type = "checkbox";
          box.checked = chosen.has(board.id);
          box.disabled = !!problem;
          box.onchange = () => {
            if (box.checked) chosen.add(board.id);
            else chosen.delete(board.id);
            update();
          };
          const pic = document.createElement(board.thumb ? "img" : "span");
          pic.className = "archive-thumb";
          if (pic instanceof HTMLImageElement) {
            pic.src = board.thumb!;
            pic.alt = "";
          }
          const text = document.createElement("span");
          text.className = "archive-text";
          const name = document.createElement("strong");
          name.textContent = board.name;
          const info = document.createElement("small");
          info.textContent = problem ?? [here ? "Already on this device" : "", about, board.closed ? "was in Recently closed" : ""].filter(Boolean).join(" · ");
          info.classList.toggle("problem", !!problem);
          text.append(name, info);
          label.append(box, pic, text);
          list.append(label);
        }
        if (extras?.stuff.length)
          extra("stuff", ICONS.dialogue, "My Stuff", `${count(extras.stuff.length, "saved thing")} · ${newStuff ? `${newStuff} not here yet` : "all here already"}`);
        if (extras) extra("settings", ICONS.settings, "Preferences", "Colors, shortcuts, toolbar, saved pens, fonts and brushes. They replace the ones here.");
        d.line("Boards open as separate boards. No board that is here now is changed or replaced.");
        d.message(chosen.size ? "" : rows.some((r) => r.here) ? "These boards are already on this device." : "");
        update();
        d.buttons.replaceChildren(d.button("Choose another file", "secondary", choose), go);
        (chosen.size ? go : d.buttons.querySelector("button")!).focus();
      };
      d.line("Choose a backup you made with Back up all boards. You'll see what's in it before anything is added.");
      d.line("Your boards here stay as they are.", "small");
      d.buttons.append(d.button("Choose a file", "primary", choose));
    },
    () => {
      // A restore under way still needs the file.
      if (!restoring) request.done();
    },
  );
}
