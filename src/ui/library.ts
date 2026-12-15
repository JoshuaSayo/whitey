import {
  boardLabels,
  boardRows,
  collectionName,
  filterIncoming,
  incoming,
  places,
  type Labels,
  type Incoming,
} from "../model/library";
import type { Reference } from "../model/connected";
import type { BoardAccess } from "./connected";
import type { WhiteyUI } from "./ui";
import { ICONS } from "./icons";
import { action } from "./reference";
import "./library.css";

export interface LibraryPrefs {
  labels?: Labels;
  save(next: Labels): void;
  thumb(): string | undefined;
}

export function showLibrary(
  ui: WhiteyUI,
  access: BoardAccess,
  prefs: LibraryPrefs,
  visit: (ref: Reference) => void,
  listen: (refresh: () => void) => () => void,
) {
  const origin = access.tabs().active;
  const preview = prefs.thumb();
  let labels = boardLabels(access.tabs(), prefs.labels);
  ui.openDialog((root, close) => {
    root.classList.add("connected", "library");
    root.innerHTML = `<header><h2>Organize boards</h2></header>
    <div class="lib-mode"></div>
    <div class="lib-tools"><input type="search" aria-label="Filter boards" placeholder="Board or collection" autocomplete="off"><select aria-label="Collection filter"></select></div>
    <div class="scope-status" role="status"></div>
    <div class="scope-list"></div>`;
    root.querySelector("header")!.append(action("Close", close));
    const modes = root.querySelector<HTMLElement>(".lib-mode")!,
      query = root.querySelector("input")!,
      filter = root.querySelector("select")!,
      list = root.querySelector<HTMLElement>(".scope-list")!,
      status = root.querySelector<HTMLElement>(".scope-status")!;
    const open = () => root.isConnected && ui.dialog.open && origin === access.tabs().active;
    let generation = 0,
      backlinks = false,
      starred = false,
      loading = false,
      skipped = 0,
      max = 60,
      editing = "",
      links: Incoming[] = [];
    const mode = action("Boards", () => changeMode(false)),
      back = action("Backlinks", () => changeMode(true));
    const stars = action("Starred", () => {
      starred = !starred;
      editing = "";
      list.scrollTop = 0;
      render();
    });
    modes.append(mode, back, stars);
    function changeMode(show: boolean) {
      if (show === backlinks) return;
      backlinks = show;
      query.value = "";
      query.placeholder = show ? "Source or destination" : "Board or collection";
      query.setAttribute("aria-label", show ? "Filter backlinks" : "Filter boards");
      editing = "";
      max = 60;
      list.scrollTop = 0;
      refresh();
    }
    function update(id: string, collection: string, star: boolean) {
      if (!open()) return;
      labels = boardLabels(access.tabs(), { ...labels, [id]: { collection, star } });
      prefs.save(labels);
      editing = "";
      render();
    }
    function editRow(id: string, collection: string, star: boolean, groups: string[]) {
      const form = document.createElement("form");
      form.className = "lib-edit";
      const field = document.createElement("input");
      field.type = "text";
      field.placeholder = "New or existing collection";
      field.maxLength = 40;
      field.value = collection;
      field.setAttribute("aria-label", "Collection name");
      const cancel = action("Cancel", () => {
        editing = "";
        render();
        focusCard(id);
      });
      const save = document.createElement("button");
      save.type = "submit";
      save.textContent = "Done";
      form.append(field, cancel, save);
      const set = (name: string) => {
        update(id, name, star);
        if (filter.value && filter.value !== name) {
          filter.value = "";
          render();
        }
        focusCard(id);
      };
      if (groups.length) {
        const choices = document.createElement("div");
        choices.className = "lib-groups";
        for (const g of groups) choices.append(action(g, () => set(g)));
        if (collection) choices.prepend(action("Remove from collection", () => set("")));
        form.append(choices);
      }
      form.onsubmit = (e) => {
        e.preventDefault();
        const value = collectionName(field.value);
        set(groups.find((g) => g.toLocaleLowerCase() === value.toLocaleLowerCase()) ?? value);
      };
      list.append(form);
      field.focus({ preventScroll: true });
      field.select();
      form.scrollIntoView({ block: "nearest" });
    }
    function focusCard(id: string) {
      const b = list.querySelector<HTMLButtonElement>('[data-edit="' + id + '"]');
      (b ?? query).focus({ preventScroll: true });
    }
    function renderBoards() {
      const tabs = access.tabs();
      const groups = Array.from(
        new Set(boardRows(tabs, labels, "", false, "").flatMap((t) => (t.collection ? [t.collection] : []))),
      ).sort((a, b) => a.localeCompare(b));
      const prev = filter.value;
      filter.replaceChildren(new Option("All collections", ""), ...groups.map((s) => new Option(s, s)));
      if (groups.includes(prev)) filter.value = prev;
      filter.hidden = !groups.length;
      const rows = boardRows(tabs, labels, query.value, starred, filter.value);
      status.textContent = rows.length
        ? rows.length + (rows.length === 1 ? " open board" : " open boards") + " · Collections stay on this device."
        : "No matching boards. Clear a filter to see more.";
      for (const t of rows) {
        const active = t.id === origin;
        const card = document.createElement("div");
        card.className = "lib-row";
        const go = action(
          "",
          () => {
            close();
            if (!active) visit({ board: t.id, entry: { id: t.id, kind: "board", label: t.name } });
          },
          t.title,
        );
        go.className = "lib-go";
        const thumb = active ? preview : t.thumb;
        const picture = document.createElement("span");
        picture.className = "lib-thumb";
        if (thumb) {
          const img = document.createElement("img");
          img.alt = "";
          img.src = thumb;
          picture.append(img);
        } else picture.innerHTML = ICONS.boards;
        const title = document.createElement("strong"),
          meta = document.createElement("small");
        title.textContent = t.title;
        meta.textContent = [active ? "Current board" : "", t.collection].filter(Boolean).join(" · ") || "Open board";
        go.append(picture, title, meta);
        const edit = action(
          "",
          () => {
            editing = editing === t.id ? "" : t.id;
            render();
            if (!editing) focusCard(t.id);
          },
          "Set collection for " + t.title,
        );
        edit.innerHTML = ICONS.open;
        edit.dataset.edit = t.id;
        edit.setAttribute("aria-label", edit.title);
        edit.setAttribute("aria-expanded", String(editing === t.id));
        const star = action(
          "",
          () => {
            update(t.id, t.collection ?? "", !t.star);
            (list.querySelector<HTMLButtonElement>('[data-star="' + t.id + '"]') ?? stars).focus();
          },
          "Star " + t.title,
        );
        star.dataset.star = t.id;
        star.className = "lib-star";
        star.setAttribute("aria-pressed", String(!!t.star));
        star.setAttribute("aria-label", star.title);
        star.innerHTML =
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3 6.4 7 1-5.1 5 1.2 7-6.1-3.3-6.1 3.3 1.2-7L2 9.4l7-1z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
        card.append(go, edit, star);
        list.append(card);
        if (editing === t.id) editRow(t.id, t.collection ?? "", !!t.star, groups);
      }
    }
    function renderLinks() {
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
            max += 60;
            render();
          }),
        );
    }
    function render() {
      mode.setAttribute("aria-pressed", String(!backlinks));
      back.setAttribute("aria-pressed", String(backlinks));
      stars.setAttribute("aria-pressed", String(starred));
      stars.hidden = filter.hidden = backlinks;
      list.replaceChildren();
      if (backlinks) renderLinks();
      else renderBoards();
    }
    async function refresh() {
      const seq = ++generation;
      if (!open()) return;
      if (!backlinks) {
        render();
        return;
      }
      skipped = 0;
      links = [];
      loading = true;
      render();
      const current = () => open() && generation === seq;
      try {
        const targets = places(await access.load(origin));
        for (const t of boardRows(access.tabs(), labels, "", false, "")) {
          if (!current()) return;
          if (!targets.size) break;
          try {
            const source = await access.load(t.id);
            if (!current()) return;
            links.push(...incoming(source, t.id, t.title, origin, targets));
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
    query.oninput = filter.onchange = () => {
      editing = "";
      max = 60;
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
    render();
  });
}
