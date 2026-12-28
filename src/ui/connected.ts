import type { Editor, Tool } from "../editor/editor";
import type { AssetStore } from "../editor/assets";
import type { FontStore } from "../editor/fonts";
import { fitView } from "../editor/camera";
import { frameSlides, navigationTarget } from "../model/board-frames";
import { catalog, destination, matches, type Entry, type Reference, type Source } from "../model/connected";
import { itemBBox } from "../model/geometry";
import type { InkEntry } from "../model/ink";
import { viewForSpot } from "../model/spots";
import type { TabList } from "../model/tabs";
import { isHidden, type BoardLook, type Item, type View } from "../model/types";
import type { Renderer } from "../render/renderer";
import type { WhiteyUI } from "./ui";
import { ICONS } from "./icons";
import { ReferenceView, action } from "./reference";
import { showBacklinks } from "./backlinks";
import { semanticZoom } from "./semantic";
import "./connected.css";

export interface BoardAccess {
  fonts: FontStore;
  tabs(): TabList;
  busy(): boolean;
  activate(id: string): Promise<void>;
  reopen(id: string): Promise<void>;
  readings(): InkEntry[];
  load(id: string): Promise<Source & { look: BoardLook }>;
}
type ReturnPoint = { board: string; view: View; tool: Tool };

export class Connected {
  private trail: ReturnPoint[] = [];
  private back = document.createElement("button");
  private traveling = false;
  private readings = new Map<string, InkEntry[]>();
  private reference: ReferenceView;
  private invalidate?: () => void;

  constructor(
    private ed: Editor,
    private ui: WhiteyUI,
    renderer: Renderer,
    assets: AssetStore,
    private access: BoardAccess,
  ) {
    const back = this.back;
    back.type = "button";
    back.className = "btn wide labeled board-back";
    back.hidden = true;
    back.innerHTML = ICONS.left + "<span>Back</span>";
    back.title = "Return to the previous board view";
    back.onclick = () => void this.returnToView();
    document.getElementById("app")!.append(back);
    semanticZoom(ed, renderer, (id) => ui.visitFrame(id), () => ui.chromeInsets());
    this.reference = new ReferenceView(ed, ui, renderer, assets, access, (ref) => void this.visit(ref));
    ed.onChange((k) => {
      if (k.has("load")) {
        this.readings.delete(this.active);
        if (!this.traveling) {
          this.trail = [];
          back.hidden = true;
        }
      }
      if (k.has("items") || k.has("board")) this.invalidate?.();
    });
  }

  private get active() {
    return this.access.tabs().active;
  }
  hasOthers() {
    return this.access.tabs().tabs.length > 1;
  }
  leaving(id: string) {
    this.readings.set(id, this.access.readings());
  }
  tabsChanged() {
    const open = new Set(this.access.tabs().tabs.map((t) => t.id));
    for (const id of this.readings.keys()) if (!open.has(id)) this.readings.delete(id);
    this.reference.tabsChanged(open);
    this.invalidate?.();
  }
  dismissPin() {
    return this.reference.dismiss();
  }
  peekFrame(id: string) {
    const frame = catalog(this.ed).find((e) => e.kind === "frame" && e.id === id);
    if (frame) this.reference.peek({ board: this.active, entry: frame });
  }

  private snapshot(): ReturnPoint {
    return { board: this.active, view: { ...this.ed.view }, tool: this.ed.tool };
  }
  remember(from = this.snapshot()) {
    this.trail.push(from);
    if (this.trail.length > 32) this.trail.shift();
    this.back.hidden = false;
  }
  private async returnToView() {
    const point = this.trail.at(-1);
    if (!point || this.traveling || this.access.busy()) return;
    this.traveling = true;
    try {
      await this.access.activate(point.board);
      if (this.active === point.board) {
        this.ed.clearSelection();
        this.ed.setTool(point.tool);
        this.ed.setView(point.view);
      } else this.ui.toast("The previous tab has closed.");
      this.trail.pop();
      this.back.hidden = !this.trail.length;
    } finally {
      this.traveling = false;
    }
  }

  async follow(item: Item) {
    const jump = item.jump;
    if (!jump?.board || this.access.busy()) return;
    const { board, kind, id } = jump;
    const ref: Reference = { board, entry: { kind, id, label: "" } };
    const tabs = this.access.tabs();
    const closed = tabs.closed.some((t) => t.id === board);
    if (tabs.tabs.some((t) => t.id === board) && (await this.visit(ref, true))) return;
    const canEdit = !item.locked && !this.ed.readOnly;
    const result = await this.ui.choose(
      closed ? "Board closed" : "Destination unavailable",
      closed ? "Reopen the original tab to follow this link." : "The original place may have been deleted or hidden.",
      [
        { label: "Cancel", value: "cancel", kind: "secondary" },
        ...(canEdit
          ? [
              { label: "Remove link", value: "remove", kind: "secondary" as const },
              { label: "Relink", value: "link", kind: "secondary" as const },
            ]
          : []),
        ...(closed ? [{ label: "Reopen", value: "open", kind: "primary" as const }] : []),
      ],
    );
    if (result === "open") await this.visit(ref, false, true);
    if (result === "link") this.open("", false, item);
    if (result === "remove")
      this.ed.patchItem(
        item.id,
        (it) => {
          const { jump: _old, ...rest } = it;
          return rest;
        },
        "Remove board link",
      );
  }

  private async visit({ board, entry: e }: Reference, quiet = false, reopen = false) {
    if (this.traveling || this.access.busy()) return false;
    const from = this.snapshot(),
      ed = this.ed;
    this.traveling = true;
    try {
      const viewFor = (source: Source) => {
        if (e.kind === "board") return null;
        if (e.kind === "frame" || e.kind === "spot") {
          const p = navigationTarget(
            { kind: e.kind, id: e.id },
            frameSlides(source.items, ed.viewportW, ed.viewportH),
            source.spots,
          );
          if (p) return viewForSpot(p, ed.viewportW, ed.viewportH);
        } else {
          const it = source.items.find((it) => it.id === e.id && !isHidden(it));
          if (it) return fitView(e.box ?? itemBBox(it), ed.viewportW, ed.viewportH, Math.min(86, ed.viewportH / 4));
        }
        throw Error("Destination missing");
      };
      if (reopen) await this.access.reopen(board);
      else if (board !== this.active) {
        viewFor(await this.access.load(board));
        if (this.active !== from.board || this.access.busy()) return false;
        await this.access.activate(board);
      }
      if (this.active !== board) throw Error("Tab unavailable");
      if (from.board !== board || e.kind !== "board") this.remember(from);
      const view = viewFor(ed);
      if (view) {
        ed.clearSelection();
        ed.glideTo(view, 300);
      }
      return true;
    } catch {
      if (!quiet) this.ui.toast("This place is unavailable. Check the source board.");
      return false;
    } finally {
      this.traveling = false;
    }
  }

  /** Go to an item, also on another tab or a closed board. */
  async goTo(board: string, item: string) {
    const open = this.access.tabs().tabs.some((t) => t.id === board);
    await this.visit({ board, entry: { kind: "note", id: item, label: "" } }, false, !open);
  }

  backlinks() {
    if (this.access.busy()) return;
    showBacklinks(this.ui, this.access, ref => void this.visit(ref), refresh => {
      this.invalidate = refresh;
      return () => { if (this.invalidate === refresh) this.invalidate = undefined; };
    });
  }

  /** Keep just this dialog's text index. Yield between tabs and abandon stale reads. */
  open(query = "", tasks = false, link?: Item) {
    const { ui, access } = this;
    const origin = this.active;
    ui.openDialog((root, close) => {
      root.classList.add("connected");
      root.innerHTML = `<header><h2></h2></header>
        <div class="scope"><input type="search" placeholder="Find words or a place" aria-label="Find in open boards" autocomplete="off"></div>
        <div class="scope-status" role="status"></div><div class="scope-list"></div>`;
      root.querySelector("h2")!.textContent = link ? "Choose a destination" : "Open boards";
      root.querySelector("header")!.append(action("Close", close));
      const input = root.querySelector("input")!,
        list = root.querySelector<HTMLElement>(".scope-list")!;
      const status = root.querySelector<HTMLElement>(".scope-status")!;
      input.value = query;
      const filter = action("Unchecked", () => {
        tasks = !tasks;
        render();
      });
      if (!link) root.querySelector(".scope")!.append(filter);
      const index = new Map<string, Entry[]>();
      const limits = new Map<string, number>();
      let generation = 0,
        errors = 0,
        pending = true;
      const current = () => root.isConnected && ui.dialog.open && origin === this.active;
      const render = () => {
        filter.setAttribute("aria-pressed", String(tasks));
        const frag = document.createDocumentFragment();
        let count = 0;
        for (const [board, rows] of index) {
          const limit = limits.get(board) ?? 24;
          const hits = matches(rows, input.value, tasks, !!link, limit + 1);
          if (!hits.length) continue;
          const heading = document.createElement("h3");
          const tabs = access.tabs().tabs;
          const name = rows[0].label;
          const number = tabs.some((t) => t.name === name && t.id !== board)
            ? " · tab " + (1 + tabs.findIndex((t) => t.id === board))
            : "";
          heading.textContent = name + number + (origin === board ? " · here" : "");
          frag.append(heading);
          const frames = new Map(rows.filter((r) => r.kind === "frame").map((r) => [r.id, r.label]));
          for (const entry of hits.slice(0, limit)) {
            const ref = { board, entry };
            const row = action("", () => {
              if (link) {
                if (origin !== this.active || this.ed.readOnly || link.locked) return;
                const jump = destination(ref, origin);
                this.ed.patchItem(
                  link.id,
                  (it) => {
                    if (it.type === "link" || it.type === "pose" || it.type === "stroke") return it;
                    const { link: _url, ...rest } = it;
                    return { ...rest, jump };
                  },
                  "Link to another board",
                );
                close();
                ui.toast("Linked to " + entry.label);
              } else {
                const q = input.value;
                this.reference.peek(ref, () => this.open(q, tasks));
              }
            });
            const label = document.createElement("span"),
              meta = document.createElement("small");
            label.textContent = entry.label || "Untitled";
            meta.textContent = [entry.kind, entry.frame && frames.get(entry.frame)].filter(Boolean).join(" · ");
            row.append(label, meta);
            row.className = "scope-hit";
            frag.append(row);
            count++;
          }
          if (hits.length > limit)
            frag.append(
              action("Show more", () => {
                limits.set(board, limit + 40);
                render();
              }),
            );
        }
        const focused = list.contains(document.activeElement)
          ? Array.from(list.querySelectorAll("button")).indexOf(document.activeElement as HTMLButtonElement)
          : -1;
        list.replaceChildren(frag);
        if (focused >= 0) list.querySelectorAll("button")[focused]?.focus({ preventScroll: true });
        status.textContent =
          (pending
            ? "Checking open tabs…"
            : !count
              ? link
                ? "No matching frames or Spots."
                : "No matches in open boards."
              : link
                ? "Local links stay on this device."
                : "Preview a result before switching tabs.") + (errors ? " Some tabs could not be read." : "");
      };
      // A new query filters the current text index. No second round of disk reads.
      input.oninput = () => {
        limits.clear();
        render();
        list.scrollTop = 0;
      };
      input.onkeydown = (ev) => {
        // Search inputs consume Escape to clear a query before the dialog sees it.
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          close();
          return;
        }
        if (ev.key === "ArrowDown" || ev.key === "Enter") {
          ev.preventDefault();
          list.querySelector("button")?.focus();
        }
      };
      const scan = async () => {
        const n = ++generation;
        if (!current()) return;
        index.clear();
        pending = true;
        errors = 0;
        render();
        const tabs = [...access.tabs().tabs].sort((a, b) => Number(b.id === origin) - Number(a.id === origin));
        let lastPaint = 0;
        for (const { id, name } of tabs) {
          if (link && !link.jump && id === origin) continue;
          if (!current() || generation !== n) return;
          try {
            const source = await access.load(id);
            if (!current() || generation !== n) return;
            const ink = id === origin ? access.readings() : this.readings.get(id);
            index.set(id, [{ kind: "board", label: name, id }, ...catalog(source, ink)]);
          } catch {
            errors++;
          }
          if (id === origin || performance.now() - lastPaint > 65) {
            render();
            lastPaint = performance.now();
          }
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        if (current() && generation === n) {
          pending = false;
          render();
        }
      };
      const refresh = () => void scan();
      this.invalidate = refresh;
      const clear = () => {
        if (current()) return;
        generation++;
        index.clear();
        if (this.invalidate === refresh) this.invalidate = undefined;
        ui.dialog.removeEventListener("close", clear);
      };
      ui.dialog.addEventListener("close", clear);
      queueMicrotask(() => {
        if (current()) {
          input.focus();
          refresh();
        }
      });
    });
  }
}
