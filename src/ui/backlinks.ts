import { filterIncoming, incoming, places, type Incoming } from "../model/library";
import type { Reference } from "../model/connected";
import type { BoardAccess } from "./connected";
import type { WhiteyUI } from "./ui";
import { action } from "./reference";

const PAGE = 60;

/** Menu > Boards & backups > Backlinks: what in the open boards links to a frame or Spot here. */
export function showBacklinks(
  ui: WhiteyUI,
  access: BoardAccess,
  visit: (ref: Reference) => void,
  listen: (refresh: () => void) => () => void,
) {
  const origin = access.tabs().active;
  ui.openDialog((root, close) => {
    root.classList.add("connected", "backlinks");
    root.innerHTML = `<header><h2>Backlinks</h2></header>
    <div class="scope"><input type="search" aria-label="Filter backlinks" placeholder="Source or destination" autocomplete="off"></div>
    <div class="scope-status" role="status"></div>
    <div class="scope-list"></div>`;
    root.querySelector("header")!.append(action("Close", close));
    const query = root.querySelector("input")!,
      list = root.querySelector<HTMLElement>(".scope-list")!,
      status = root.querySelector<HTMLElement>(".scope-status")!;
    const open = () => root.isConnected && ui.dialog.open && origin === access.tabs().active;
    let generation = 0,
      loading = false,
      skipped = 0,
      max = PAGE,
      links: Incoming[] = [];

    function render() {
      list.replaceChildren();
      const hits = filterIncoming(links, query.value);
      const name = access.tabs().tabs.find((t) => t.id === origin)?.name ?? "this board";
      status.textContent =
        (loading
          ? "Checking open boards…"
          : hits.length
            ? hits.length + (hits.length === 1 ? " link" : " links") + " to " + name
            : query.value
              ? "No matching backlinks."
              : "No links to " + name + ". Link to one of its frames or saved Spots from an open board.") +
        (skipped ? " Some boards could not be read." : "");
      let key = "";
      const groups = new Map<string, Incoming[]>();
      for (const hit of hits) {
        const group = groups.get(hit.target) ?? [];
        group.push(hit);
        groups.set(hit.target, group);
      }
      for (const row of [...groups.values()].flat().slice(0, max)) {
        if (row.target !== key) {
          key = row.target;
          const title = document.createElement("h3");
          title.textContent = (row.kind === "frame" ? "Frame" : "Spot") + " · " + row.place;
          list.append(title);
        }
        const hit = action(
          "",
          () => {
            close();
            visit(row);
          },
          "Go to the source in " + row.name,
        );
        hit.className = "scope-hit";
        const name = document.createElement("small"),
          text = document.createElement("span");
        name.textContent = row.name;
        text.textContent = row.entry.label;
        hit.append(text, name);
        list.append(hit);
      }
      if (hits.length > max)
        list.append(
          action("Show more", () => {
            max += PAGE;
            render();
          }),
        );
    }

    async function refresh() {
      const seq = ++generation;
      if (!open()) return;
      skipped = 0;
      links = [];
      loading = true;
      render();
      const current = () => open() && generation === seq;
      try {
        const targets = places(await access.load(origin));
        for (const t of access.tabs().tabs) {
          if (!current()) return;
          if (!targets.size) break;
          try {
            const source = await access.load(t.id);
            if (!current()) return;
            links.push(...incoming(source, t.id, t.name, origin, targets));
          } catch {
            if (current()) skipped++;
          }
          await new Promise((r) => setTimeout(r, 0));
        }
      } catch {
        if (current()) skipped++;
      }
      if (current()) {
        loading = false;
        render();
      }
    }

    query.oninput = () => {
      max = PAGE;
      render();
      list.scrollTop = 0;
    };
    const stop = listen(() => void refresh());
    const cleanup = () => {
      if (root.isConnected && ui.dialog.open) return;
      generation++;
      stop();
      links = [];
      ui.dialog.removeEventListener("close", cleanup);
    };
    ui.dialog.addEventListener("close", cleanup);
    // Once the dialog is on screen.
    queueMicrotask(() => void refresh());
  });
}
