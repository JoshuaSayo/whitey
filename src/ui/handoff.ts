import { inspectHandoff, prepareHandoff, type CheckedBoard } from "../editor/handoff";
import { boardTitle, expectedCode, handoffCopy, manifest, transferName, transferSize } from "../model/handoff";
import type { WhiteyDocument } from "../model/types";
import type { BoardFileRef, Platform } from "../platform/platform";
import { ICONS } from "./icons";
import { action } from "./reference";
import type { WhiteyUI } from "./ui";
import "./handoff.css";

export type PickedCopy = BoardFileRef & { json: string };
export interface Handoff {
  title: string;
  doc: WhiteyDocument;
  section?: WhiteyDocument;
  review?(done: (section: WhiteyDocument) => void, cancel: () => void): void;
  current(): boolean;
  saved(file: BoardFileRef, doc: WhiteyDocument): void;
  receive(file: BoardFileRef, checked: CheckedBoard, current: () => boolean): Promise<void>;
}
function count(n: number, name: string) {
  return n + " " + name + (n === 1 ? "" : "s");
}
export function openHandoff(ui: WhiteyUI, platform: Platform, request: Handoff, received?: PickedCopy) {
  const source = request.section ?? request.doc;
  const title = request.section ? "Board section" : request.title;
  const data = manifest(source);
  ui.openDialog((root, close) => {
    root.classList.add("handoff");
    root.innerHTML = `<header><h2>Device handoff</h2></header>
  <div class="handoff-modes"></div><div class="handoff-content"></div>
  <div role="status"></div><div class="actions"></div>`;
    const main = root.querySelector<HTMLElement>(".handoff-content")!,
      modes = root.querySelector<HTMLElement>(".handoff-modes")!,
      status = root.querySelector<HTMLElement>('[role="status"]')!,
      buttons = root.querySelector<HTMLElement>(".actions")!;
    const cancel = action("Close", close);
    cancel.className = "secondary";
    cancel.setAttribute("aria-label", "Close");
    cancel.innerHTML = ICONS.close;
    root.querySelector("header")!.append(cancel);
    const save = action("Save a handoff", () => void send()),
      pick = action("Choose a file", () => void receive());
    save.className = pick.className = "primary";
    let busy = false,
      all = data.hidden === 0;
    let revision = 0;
    let verified: Awaited<ReturnType<typeof prepareHandoff>> | undefined;
    const mounted = () => root.isConnected && ui.dialog.open;
    const current = () => mounted() && request.current();
    const check = () => {
      if (!current()) throw Error("The board changed. Open Device handoff again.");
    };
    const modeSend = action("From here", () => start(false)),
      modeReceive = action("To here", () => start(true));
    modeSend.className = modeReceive.className = "secondary";
    modeSend.insertAdjacentHTML("afterbegin", ICONS.save);
    modeReceive.insertAdjacentHTML("afterbegin", ICONS.open);
    modes.append(modeSend, modeReceive);

    function lock(on: boolean) {
      busy = on;
      buttons.inert = modes.inert = main.inert = on;
      root.setAttribute("aria-busy", String(on));
    }
    function message(text: string, issue = false) {
      status.textContent = text;
      status.classList.toggle("problem", issue);
    }
    function line(text: string, tag = "p") {
      const el = document.createElement(tag);
      el.textContent = text;
      main.append(el);
      return el;
    }
    function details(title: string, doc: WhiteyDocument) {
      const info = manifest(doc);
      const row = line("", "div");
      row.className = "handoff-board";
      row.innerHTML = ICONS.boards;
      const heading = document.createElement("strong");
      heading.textContent = title;
      const stats = document.createElement("span");
      stats.textContent = [
        count(info.count, "item"),
        count(info.images.length, "picture"),
        info.fonts.length ? count(info.fonts.length, "custom font") : "",
      ]
        .filter(Boolean)
        .join(" · ");
      row.append(heading, stats);
    }
    function receipt(code: string, size: number) {
      const row = line("", "div");
      row.className = "handoff-receipt";
      const desc = document.createElement("span");
      desc.textContent = "File code · " + transferSize(size);
      const id = document.createElement("strong");
      id.textContent = code;
      row.append(desc, id);
    }
    function start(incoming: boolean) {
      if (busy) return;
      const token = ++revision;
      verified = undefined;
      status.textContent = "";
      modes.hidden = false;
      main.replaceChildren();
      modeSend.setAttribute("aria-pressed", String(!incoming));
      modeReceive.setAttribute("aria-pressed", String(incoming));
      if (incoming) {
        line(
          "Choose the .whitey file from your other device. Compare the file codes before opening it in a new tab.",
        );
        line("Your current board stays open. Changes to the two copies are independent.");
        buttons.replaceChildren(pick);
      } else {
        if (request.review) {
          const scope = line("", "div");
          scope.className = "handoff-modes";
          const board = action("Whole board", () => {
            if (request.section && current()) openHandoff(ui, platform, { ...request, section: undefined });
          });
          const selected = action("Selection", () => {
            if (!current()) return message("The board changed. Open Device handoff again.", true);
            request.review!(
              section => openHandoff(ui, platform, { ...request, section }),
              () => openHandoff(ui, platform, request),
            );
          }, "Review selected items");
          board.className = selected.className = "secondary";
          board.setAttribute("aria-pressed", String(!request.section));
          selected.setAttribute("aria-pressed", String(!!request.section));
          scope.append(board, selected);
        }
        const doc = handoffCopy(source, all);
        details(title, doc);
        if (data.hidden) {
          const label = line("", "label"),
            include = document.createElement("input");
          include.type = "checkbox";
          include.checked = all;
          label.append(include, "Include hidden items (" + data.hidden + "), such as tucked notes");
          include.onchange = () => {
            all = include.checked;
            start(false);
            root.querySelector("input")?.focus();
          };
        }
        line(
          "Save an editable .whitey file, then move it by USB or a file app you use. Whitey checks pictures and custom fonts first.",
        );
        line(request.section
          ? "Only the reviewed selection and its pictures and fonts travel. Saved places stay here. Up to 32 MB."
          : "Up to 32 MB. Saved places travel with the board. Stars, collections and links to other tabs stay here.", "small");
        if (data.localLinks) line(count(data.localLinks, "link") + " to other tabs will be left out.", "small");
        buttons.replaceChildren(save);
        save.disabled = !doc.items.length && !!data.hidden;
        if (save.disabled) message("Include the hidden items to transfer this board.");
        else if (request.section) {
          // Use the exact checked bytes for saving. A previous view cannot enable this button.
          save.disabled = true;
          message("Checking the selection…");
          const active = () => token === revision && current();
          queueMicrotask(() => {
            void prepareHandoff(doc, platform, active).then(file => {
              if (!active()) return;
              verified = file;
              save.disabled = false;
              message("Checked · " + transferSize(file.size));
            }).catch(error => {
              if (token === revision && mounted()) message(
                error instanceof Error ? error.message : "Couldn’t check this selection.", true);
            });
          });
        }
      }
    }
    async function send() {
      if (busy) return;
      lock(true);
      message("Checking this copy…");
      const copy = handoffCopy(source, all);
      try {
        check();
        const file = verified ?? await prepareHandoff(copy, platform, current);
        check();
        message("Choose where to save the copy.");
        const ref = await platform.saveBoardFileAs(file.json, transferName(title, file.code));
        if (!mounted()) return;
        if (!ref) {
          message("Save cancelled.");
          return;
        }
        let confirmed = false;
        if (!ref.downloadOnly)
          try {
            const read = await platform.readBoardFile(ref.path);
            if (read !== file.json) {
              message("The saved file differs from the board. Keep the original and save a fresh copy.", true);
              return;
            }
            confirmed = true;
          } catch {
            /* Some file providers grant write access only. Show a comparison code without claiming readback. */
          }
        if (!mounted()) return;
        request.saved(ref, copy);
        modes.hidden = true;
        main.replaceChildren();
        message("");
        line(
          confirmed ? "Saved and checked" : ref.downloadOnly ? "Download started" : "Saved · check on arrival",
          "h3",
        );
        line(ref.name, "strong");
        receipt(file.code, file.size);
        if (!confirmed && !ref.downloadOnly)
          line(
            "This location didn’t allow Whitey to read the file back. Keep your original until you compare the codes.",
          );
        line(
          "Move this file to your other device. In Device handoff, choose To here and compare this code. Each copy saves separately.",
        );
        const done = action("Done", close);
        done.className = "primary";
        buttons.replaceChildren(done);
      } catch (err) {
        if (mounted())
          message(
            err instanceof Error ? err.message : "Could not save this copy. Check the destination and try again.",
            true,
          );
      } finally {
        lock(false);
      }
    }
    async function receive(file?: PickedCopy) {
      if (busy) return;
      lock(true);
      message("Choose your .whitey file.");
      try {
        check();
        const ref = file ?? (await platform.openBoardFile());
        if (!ref) {
          message("Open cancelled.");
          return;
        }
        check();
        message("Checking file and attachments…");
        const result = await inspectHandoff(ref.name, ref.json, current);
        check();
        main.replaceChildren();
        details(boardTitle(ref.name), result.doc);
        receipt(result.code, result.size);
        line(
          expectedCode(ref.name)
            ? "The code matches the file name. Is it the same code you see on your other device?"
            : "This name has no code. Compare the code with the sending device.",
        );
        const info = manifest(result.doc);
        if (info.hidden) line("Includes " + count(info.hidden, "hidden item") + ".", "small");
        if (info.localLinks) line("Links to other tabs will stay on the original device.", "small");
        message("This copy opens separately. Your original stays as it is.");
        const accept = action("Open in new tab", async () => {
          if (busy) return;
          lock(true);
          try {
            check();
            message("Opening copy…");
            await request.receive(ref, result, current);
            if (mounted()) close();
          } catch (err) {
            if (mounted()) message(err instanceof Error ? err.message : "Could not open this copy.", true);
          } finally {
            lock(false);
          }
        });
        accept.className = "primary";
        const again = action("Choose another", () => {
          start(true);
          void receive();
        });
        again.className = "secondary";
        buttons.replaceChildren(again, accept);
      } catch (err) {
        if (mounted())
          message(err instanceof Error ? err.message : "Could not read this file. Please choose a fresh copy.", true);
      } finally {
        lock(false);
      }
    }
    start(!!received);
    if (received) queueMicrotask(() => void receive(received));
  });
}
