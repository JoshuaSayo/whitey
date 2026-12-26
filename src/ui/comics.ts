import { isBoardFrame } from "../model/board-frames";
import { clampZoom, screenToWorld, visibleWorldRect, worldToScreen } from "../editor/camera";
import { suggestPlacement } from "../model/placement";
import { planSection } from "../model/section";
import { reviewSection } from "./section-review";
import { placeSection } from "./place-section";
import { referencedAssets } from "../model/assets";
import { itemBBox, itemsBBox, isPickable } from "../model/geometry";
import { lettered, lettering, parseScript, styles } from "../model/lettering";
import { captureInPanel, isPanel } from "../model/masks";
import { newId } from "../model/ids";
import { parseClip, serializeClip, translateAll, withNewIds } from "../model/paste";
import { addRow, PANEL_ROWS, ROW_WIDTH, rowHeight, type PanelRow } from "../model/panel-rows";
import { isHidden, type Item, type Vec } from "../model/types";
import { shelf, type LibraryEntry, type ScriptDraft } from "../platform/comics";
import { thumbnailDataUrl } from "./preview";
import type { StudioDeps } from "./export";
import { destination, editLetter, fontMenu, placeCue } from "./lettering";
import { packsIn } from "../model/packs";
import { addPack, hidePack, removePack } from "./packs";
import { drawBalloon } from "./draw-balloon";
import { ICONS } from "./icons";
import { LIBRARIES_URL, openLibraryFile, pickLibrary } from "./excalidraw";
import "./comics.css";

export type Page = "panels" | "draw" | "script" | "library";
function button(body: string, action: () => void, name?: string) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = body;
  b.onclick = action;
  if (name) {
    b.setAttribute("aria-label", name);
    b.title = name;
  }
  return b;
}

/** Cards My Stuff shows at once. Packs can have a thousand. */
const SHELF_PAGE = 60;

/** Holding a card this long lifts it. A swipe before that scrolls the list. */
const HOLD_MS = 300;

// Pointer capture lets touch and pen users place a card without HTML drag-and-drop.
function draggable(d: StudioDeps, b: HTMLButtonElement, place: (world: Vec) => void) {
  let suppress = false,
    lifted = false;
  // The browser owns up-and-down swipes in the list, unless the card was lifted first.
  b.addEventListener("touchmove", (e) => lifted && e.cancelable && e.preventDefault(), { passive: false });
  b.addEventListener("contextmenu", (e) => e.preventDefault());
  b.onpointerdown = (e) => {
    if (e.button || !e.isPrimary) return;
    suppress = false;
    const startX = e.clientX,
      startY = e.clientY;
    let ghost: HTMLElement | undefined,
      moved = false;
    const lift = (x: number, y: number) => {
      lifted = true;
      if (!ghost) {
        ghost = document.createElement("div");
        ghost.className = "comic-ghost";
        ghost.textContent = b.textContent?.slice(0, 48) ?? "Place";
        document.body.append(ghost);
      }
      ghost.style.left = x + "px";
      ghost.style.top = y + "px";
    };
    lifted = false;
    b.setPointerCapture(e.pointerId);
    const hold = e.pointerType === "mouse" ? 0 : window.setTimeout(() => b.hasPointerCapture(e.pointerId) && lift(startX, startY), HOLD_MS);
    b.onpointermove = (ev) => {
      if (!b.hasPointerCapture(ev.pointerId)) return;
      const dx = Math.abs(ev.clientX - startX),
        dy = Math.abs(ev.clientY - startY);
      if (!moved && Math.hypot(dx, dy) < 8) return;
      // Going sideways can't be a scroll, so that drags at once.
      if (!ghost && hold && dy >= dx) return;
      moved = true;
      lift(ev.clientX, ev.clientY);
    };
    b.onlostpointercapture =
      b.onpointercancel =
      b.onpointerup =
        (ev) => {
          clearTimeout(hold);
          lifted = false;
          if (!ghost) return;
          suppress = moved;
          ghost.remove();
          ghost = undefined;
          if (moved && ev.type === "pointerup" && document.elementFromPoint(ev.clientX, ev.clientY)?.closest("#stage"))
            place(screenToWorld(d.editor.view, ev.clientX, ev.clientY));
        };
  };
  b.addEventListener(
    "click",
    (e) => {
      if (suppress && e.detail) {
        e.stopImmediatePropagation();
        suppress = false;
      }
    },
    true,
  );
}

export function openComics(d: StudioDeps, board: string, page: Page, showFolder = "") {
  const { editor: ed } = d;
  d.fonts?.state("caveat");
  if (ed.readOnly || ed.presenting) return;
  document.querySelector<HTMLButtonElement>(".comic-shelf .close-shelf")?.click();
  const root = document.createElement("aside");
  root.className = "comic-shelf";
  root.setAttribute("aria-label", "Comic tools");
  root.innerHTML = `<header>${ICONS.dialogue}<strong>Comic tools</strong><button class="close-shelf" aria-label="Close comic tools">${ICONS.close}</button></header>
 <nav aria-label="Comic pages"><button>Panels</button><button>Lettering</button><button>Script</button><button>My Stuff</button></nav>
 <section></section><small class="shelf-status" role="status"></small>`;
  const area = root.querySelector("section")!,
    message = root.querySelector<HTMLElement>(".shelf-status")!;
  let revision = 0,
    refresh = () => {};
  const active = (n: number) => root.isConnected && revision === n;
  const fail = () => {
    if (root.isConnected) message.textContent = "Couldn’t save or load local data. Check this device’s storage.";
  };
  const close = () => {
    revision++;
    off();
    root.remove();
  };
  const off = ed.onChange((k) => {
    if (k.has("load") || ed.presenting || ed.readOnly) return close();
    if (k.has("history") || k.has("selection")) refresh();
  });
  root.querySelector<HTMLButtonElement>(".close-shelf")!.onclick = close;
  root.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Escape") close();
  };
  root.onpaste = root.oncopy = root.oncut = (e) => e.stopPropagation();
  document.body.append(root);
  /** Slide the board so the row sits in the part the shelf and the toolbar leave free. */
  function showRow(row: readonly Item[], first: boolean) {
    const inset = d.ui.chromeInsets();
    const shelfBox = root.getBoundingClientRect();
    const free = { left: inset.left, top: inset.top, right: ed.viewportW - inset.right, bottom: ed.viewportH - inset.bottom };
    if (shelfBox.width > ed.viewportW * 0.8) free.bottom = Math.min(free.bottom, shelfBox.top - 8);
    else free.right = Math.min(free.right, shelfBox.left - 8);
    const w = Math.max(1, free.right - free.left),
      h = Math.max(1, free.bottom - free.top);
    const b = itemsBBox(row),
      bw = b.maxX - b.minX,
      bh = b.maxY - b.minY;
    // Fit the width only. Fitting a tall row would leave the rows after it tiny.
    const zoom = clampZoom(Math.min(first ? 1 : ed.view.zoom, (w * 0.94) / bw));
    const start = worldToScreen(ed.view, b.minX, b.minY),
      end = worldToScreen(ed.view, b.maxX, b.maxY);
    if (zoom === ed.view.zoom && start.x >= free.left && start.y >= free.top && end.x <= free.right && end.y <= free.bottom) return;
    // A row taller than the free space starts at its top.
    const top = free.top + Math.max(h * 0.03, (h - bh * zoom) / 2);
    ed.glideTo({ zoom, x: (b.minX + b.maxX) / 2 - (free.left + free.right) / 2 / zoom, y: b.minY - top / zoom }, 350);
  }
  function rows() {
    area.innerHTML = '<p>Tap to add below your last panel, or hold and drag it.</p><div class="row-picks"></div>';
    const picks = area.querySelector(".row-picks")!;
    const put = (row: PanelRow, at?: Vec) => {
      if (ed.readOnly) return;
      const view = visibleWorldRect(ed.view, ed.viewportW, ed.viewportH);
      const { items, added, first } = addRow(ed.interactionItems, row, view, { selected: ed.selection, at });
      // In a focused frame the rest of the board is left out of that list.
      const changed = new Map(items.map((i) => [i.id, i]));
      ed.commit([...ed.items.map((i) => changed.get(i.id) ?? i), ...added], "Add panels");
      if (!at) showRow(added, first);
      message.textContent = "Added. Tap another row to keep going.";
    };
    for (const row of PANEL_ROWS) {
      const b = button(row.name, () => put(row));
      const shapes = row.panels.map((c) => `<polygon points="${c.join(" ")}"/>`).join("");
      b.insertAdjacentHTML("afterbegin", `<svg viewBox="-12 -12 ${ROW_WIDTH + 24} ${rowHeight(row) + 24}" aria-hidden="true">${shapes}</svg>`);
      draggable(d, b, (p) => put(row, p));
      picks.append(b);
    }
    message.textContent = "Lines you start inside a panel stay inside it.";
  }
  function draw() {
    area.innerHTML = '<p>Choose a balloon, or give a sound its own lettering.</p><div class="bubble-picks"></div>';
    const picks = area.querySelector(".bubble-picks")!;
    const paths = {
      speech: "M7 3H27Q35 3 35 11T27 19H18L10 24L12 19H7Q1 19 1 11T7 3Z",
      rounded: "M9 3H27Q35 3 35 9V13Q35 19 27 19H18L10 24L12 19H9Q1 19 1 13V9Q1 3 9 3Z",
      double: "M12 2C19 2 22 6 21 10C30 9 36 12 36 17C36 22 31 24 26 24C19 24 16 21 17 17C8 18 2 15 2 10C2 5 6 2 12 2ZM27 24L31 26Z",
      fluffy: "M9 6Q12 0 18 4Q25 0 28 6Q36 6 34 13Q35 20 27 18Q23 23 18 19L11 25L12 19Q4 21 4 14Q0 7 9 6Z",
      scream: "M1 2Q9 6 13 5Q15 4 16 0Q19 5 23 5Q29 4 36 1Q32 7 33 10Q35 13 38 14Q31 15 30 18Q31 21 33 25Q26 20 22 19Q18 20 15 25Q14 20 11 18Q6 18 0 21Q5 15 5 12Q4 7 1 2Z",
      sad: "M12 4Q18 9 24 4Q34 4 34 12Q34 21 30 17Q27 23 24 18L20 20L12 25L14 19Q11 23 8 18Q3 20 3 12Q3 4 12 4Z",
      message: "M7 4H31Q35 4 35 8V17Q35 21 31 21H2V8Q2 4 7 4ZM9 10H28M9 15H21",
      system: "M2 3H36V23H2ZM5 6H33V20H5ZM10 11H28M10 15H22",
      dark: "M6 5L9 6Q13 1 17 4L22 2L24 5Q31 3 32 8L36 10L33 13Q34 18 28 18L25 20L20 18L10 25L12 19L7 19L6 16Q1 15 4 11L1 8L5 8Z",
      glow: "M19 6C27 6 31 9 31 13S27 20 19 20S7 17 7 13S11 6 19 6ZM19 1V2M19 24V25M4 5L5 6M34 5L33 6M4 21L5 20M34 21L33 20M1 13H2M36 13H37",
      thought:
        "M7 17Q0 17 3 10Q0 4 9 5Q13 0 18 4Q25 0 29 5Q38 5 34 13Q35 18 25 17Q21 21 15 17Q12 20 7 17M10 21a1 1 0 1 0 2 0a1 1 0 1 0-2 0Z",
      shout: "M2 3L11 6L14 1L20 5L27 1L27 6L35 4L32 11L36 16L27 16L26 22L18 18L12 24L10 18L1 19L4 12Z",
      whisper: "M7 3H27Q35 3 35 11T27 19H18L10 24L12 19H7Q1 19 1 11T7 3Z",
      shaky: "M6 4Q9 1 13 3Q17 1 21 3Q26 1 29 4Q35 5 34 9Q37 13 33 15Q32 19 27 18Q23 21 18 19L10 24L12 19Q8 20 6 17Q1 17 3 12Q0 8 4 7Q3 4 6 4Z",
      phone: "M6 3H30L35 7V15L30 19H20L16 22L17 20L9 25L12 21L11 22L13 19H6L1 15V7Z",
      heart: "M18 24C4 15 3 9 5 5C8 0 15 1 18 6C21 1 28 0 31 5C33 9 32 15 18 24Z",
      flash: "M18 1V6M18 20V25M2 13H8M28 13H34M6 4L11 8M30 4L25 8M6 22L11 18M30 22L25 18M12 2L14 6M24 2L22 6M12 24L14 20M24 24L22 20M3 8L9 10M33 8L27 10M3 18L9 16M33 18L27 16",
      narration: "M2 3H34V21H2ZM8 9H28M8 14H21",
      ribbon: "M7 7H1L4 14L1 21H9V17M29 7H35L32 14L35 21H27V17M7 3H29V17H7Z",
      impact: "M18 1L21 8L34 2L28 12L36 17L23 16L20 24L14 17L1 22L8 12L1 5L14 8Z",
      effect: "M2 17L8 5L15 13L22 2L28 11L36 5M4 23L32 16",
      own: "M5 9C8 1 18 7 24 3S37 6 34 13S26 20 20 18L12 24L13 18C4 20 1 15 5 9Z",
    };
    for (const key of Object.keys(styles) as (keyof typeof styles)[]) {
      const { paper, edge } = lettering(key);
      const own = key === "own";
      const b = button(own ? "Draw your own" : styles[key], () => {
        close();
        if (own) drawBalloon(d);
        else editLetter(d, key);
      });
      b.insertAdjacentHTML(
        "afterbegin",
        `<svg viewBox="0 0 38 26" aria-hidden="true"><path d="${paths[key]}" ${key === "whisper" ? 'stroke-dasharray="2 3"' : key === "system" || key === "dark" ? `style="fill:${paper};stroke:${edge}"` : ""}/></svg>`,
      );
      if (own) picks.prepend(b);
      else picks.append(b);
    }
    message.textContent = "Select a panel first to place the lettering inside it.";
  }
  async function script(n: number) {
    const draft: ScriptDraft = (await shelf.loadDraft(board)) ?? { source: "", actors: [] };
    if (!active(n)) return;
    area.innerHTML = `<label>Episode script<textarea aria-label="Episode script" rows="5" maxlength="60000" placeholder="Yuna: Still here?&#10;Haru: I waited.&#10;Yuna (thought): He remembered…&#10;SFX: THUD"></textarea></label>
   <details><summary>Character styles</summary><div class="actors"></div></details>
   <p class="cue-count"></p><div class="cues"></div>`;
    const textarea = area.querySelector("textarea")!;
    textarea.value = draft.source;
    const save = () => {
      message.textContent = "Saving on this device…";
      void shelf
        .saveDraft(board, draft)
        .then(() => {
          if (active(n)) message.textContent = "Saved on this device for this board tab.";
        })
        .catch(fail);
    };
    const actor = (name: string) => draft.actors.find((a) => a.name === name);
    let cues = parseScript(draft.source);
    let shown = 60;
    function lines() {
      const cards = area.querySelector(".cues")!;
      cards.replaceChildren();
      const placed = new Map(
        ed.items
          .filter(lettered)
          .filter((i) => i.letter.cue)
          .map((i) => [i.letter.cue, i]),
      );
      const count = area.querySelector(".cue-count")!;
      count.textContent = cues.length
        ? cues.filter((c) => placed.has(c.id)).length + " of " + cues.length + " placed · Tap, or hold and drag onto a panel."
        : "One line per balloon. Use Name (thought), SFX or a plain line for narration.";
      for (const cue of cues.slice(0, shown)) {
        const existing = placed.get(cue.id);
        const put = (at?: Vec) => {
          if (!active(n) || ed.readOnly) return;
          if (existing) {
            ed.setTool("lasso");
            ed.lassoFilter = "all";
            ed.select([existing.id]);
            ed.revealItems([existing.id]);
            return;
          }
          placeCue(d, cue, actor(cue.speaker), at);
        };
        const b = button("", () => put());
        b.dataset.placed = String(!!existing);
        const title = document.createElement("strong");
        title.textContent = (existing ? "✓ " : "") + (cue.speaker ? cue.speaker + " · " : "") + styles[cue.kind];
        title.style.color = actor(cue.speaker)?.color ?? "";
        b.append(title, document.createTextNode(cue.text));
        if (!existing) draggable(d, b, (p) => put(p));
        cards.append(b);
      }
      if (shown < cues.length)
        cards.append(
          button("More lines", () => {
            shown += 60;
            lines();
          }),
        );
    }
    function actors() {
      const actors = area.querySelector(".actors")!;
      actors.replaceChildren();
      for (const name of new Set(cues.map((c) => c.speaker).filter(Boolean))) {
        const label = document.createElement("label");
        label.textContent = name;
        const select = document.createElement("select"),
          ink = document.createElement("input");
        select.setAttribute("aria-label", name + " font");
        ink.type = "color";
        ink.setAttribute("aria-label", name + " ink");
        fontMenu(d, select, actor(name)?.font);
        ink.value = actor(name)?.color ?? "#29243d";
        select.onchange = ink.onchange = () => {
          d.fonts?.state(select.value);
          draft.actors = [...draft.actors.filter((a) => a.name !== name), { name, font: select.value, color: ink.value }];
          save();
          lines();
        };
        label.append(select, ink);
        actors.append(label);
      }
      if (!actors.childNodes.length) actors.textContent = "Type a character’s name followed by a colon.";
    }
    textarea.oninput = () => {
      draft.source = textarea.value;
      cues = parseScript(draft.source);
      if (area.querySelector("details")!.open) actors();
      lines();
      save();
    };
    area.querySelector("details")!.ontoggle = (e) => {
      if ((e.target as HTMLDetailsElement).open) actors();
    };
    message.textContent = "Draft stays on this device. Only placed lines travel with the board.";
    refresh = lines;
    lines();
  }
  async function library(n: number) {
    let list = await shelf.list();
    if (!active(n)) return;
    area.innerHTML = `<div class="store"><input aria-label="Item name" maxlength="64" placeholder="Item name"><input aria-label="Folder" maxlength="40" placeholder="Folder (optional)"><button class="save-entry">Save selection</button></div>
   <input type="search" aria-label="Search My Stuff" placeholder="Search My Stuff"><div class="filter-shelf"><select aria-label="Filter by folder"></select><button aria-pressed="false" aria-label="Favorites only">☆ Favorites</button></div><div class="pack-tools" hidden></div><div class="stash"></div>`;
    const [name, folder, search] = area.querySelectorAll("input"),
      filter = area.querySelector("select")!;
    const favorite = area.querySelector<HTMLButtonElement>(".filter-shelf button")!,
      store = area.querySelector<HTMLButtonElement>(".save-entry")!;
    const stash = area.querySelector<HTMLElement>(".stash")!,
      tools = area.querySelector<HTMLElement>(".pack-tools")!;
    let shown = SHELF_PAGE,
      group = "";
    let saving = false;
    const update = () => {
      store.disabled = saving || !ed.selection.size;
    };
    refresh = update;
    update();
    const packs = document.createElement("div");
    packs.className = "add-library";
    const find = document.createElement("a");
    find.href = LIBRARIES_URL;
    find.textContent = "Find libraries";
    find.onclick = (e) => {
      e.preventDefault();
      void d.platform.openUrl(LIBRARIES_URL);
    };
    packs.append(button("Add a pack of pictures…", () => addPack(d, (f) => openComics(d, board, "library", f))), button("Add an Excalidraw library…", async () => {
      const file = await pickLibrary(d.platform.mobile);
      if (file) await openLibraryFile(d, file, (f) => openComics(d, board, "library", f));
    }), find);
    stash.before(packs);
    /** Run it, then show what is stored now. */
    async function changePack(work: Promise<void>, done: string) {
      try {
        await work;
        list = await shelf.list();
        if (!active(n)) return;
        show();
        message.textContent = done;
      } catch {
        fail();
      }
    }
    function packCard(name: string, entries: readonly LibraryEntry[]) {
      const card = document.createElement("article");
      const open = button("", () => {
        filter.value = name;
        look();
      }, `Open the pack ${name}`);
      open.className = "place-entry open-pack";
      const image = document.createElement("img"), words = document.createElement("strong"), size = document.createElement("small");
      image.alt = "";
      image.src = entries.find((e) => e.thumb)?.thumb ?? "";
      words.textContent = name;
      size.textContent = `Pack · ${entries.length}`;
      open.append(image, words, size);
      card.append(open);
      return card;
    }
    function packTools(pack?: ReturnType<typeof packsIn>[number]) {
      tools.replaceChildren();
      tools.hidden = !pack;
      // Inside a folder its things come first, also on a small phone.
      packs.hidden = !!filter.value;
      if (!pack) return;
      if (pack.groups.length > 1) {
        const groups = document.createElement("select");
        groups.setAttribute("aria-label", "Group");
        groups.add(new Option("All groups", ""));
        for (const g of pack.groups) if (g) groups.add(new Option(g, g));
        groups.value = group;
        groups.onchange = () => {
          group = groups.value;
          look();
          tools.querySelector("select")?.focus();
        };
        tools.append(groups);
      }
      const remove = button("Remove pack", () => {
        const sure = `Remove all ${pack.entries.length}?`;
        if (remove.textContent !== sure) {
          remove.textContent = sure;
          message.textContent = "Drawings that already use it stay as they are.";
          remove.onblur = () => (remove.textContent = "Remove pack");
          return;
        }
        remove.disabled = true;
        void changePack(removePack(pack.name), `${pack.name} is removed. Your boards keep the pictures they use.`);
      });
      tools.append(
        button("Hide pack", () => void changePack(hidePack(pack.name, true), `${pack.name} is hidden. Find it at the end of My Stuff.`)),
        remove,
      );
    }
    function look() {
      shown = SHELF_PAGE;
      show();
    }
    function show() {
      const selected = showFolder || filter.value;
      showFolder = "";
      filter.replaceChildren(new Option("All folders", ""));
      const packs = packsIn(list), open = packs.filter((p) => !p.hidden);
      const visible = [...list.filter((a) => a.group === undefined), ...open.flatMap((p) => p.entries)];
      for (const f of new Set(visible.map((a) => a.folder).filter(Boolean))) filter.add(new Option(f, f));
      filter.value = selected;
      if (filter.selectedIndex < 0) filter.selectedIndex = 0;
      stash.replaceChildren();
      const query = search.value.trim().toLowerCase();
      const pack = open.find((p) => p.name === filter.value);
      if (!pack?.groups.includes(group)) group = "";
      packTools(pack);
      // Until she looks for something, a pack is one card, however many pictures it has.
      const folded = !filter.value && !query && favorite.ariaPressed !== "true";
      const found = visible.filter(
        (a) =>
          (!filter.value || a.folder === filter.value) &&
          (!group || a.group === group) &&
          (!folded || a.group === undefined) &&
          (favorite.ariaPressed !== "true" || a.favorite) &&
          [a.name, a.folder, a.group].join(" ").toLowerCase().includes(query),
      );
      for (const entry of found.slice(0, shown)) {
        const card = document.createElement("article");
        const put = async (at?: Vec) => {
          const clip = parseClip(entry.clip);
          if (!clip?.length || !active(n) || ed.readOnly) return;
          // Legacy entries can have hidden descendants absent from the thumbnail.
          const { items, hidden } = planSection(clip, new Set(clip.map(i => i.id)));
          if (hidden) d.ui.toast(items.length ? "Left hidden items out of this copy." : "This entry has no visible items.");
          if (!items.length) return;
          const board = ed.items;
          const current = () => active(n) && !ed.readOnly && ed.items === board;
          if (items.length > 1 || isBoardFrame(items[0])) {
            const [loaded, missing] = await Promise.all([
              d.assets.preview(referencedAssets(items), current),
              d.fonts?.missingIn(items),
            ]);
            if (!current()) return;
            if (!loaded || missing?.length) {
              message.textContent = "Restore missing pictures or fonts before placing this section.";
              return;
            }
            close();
            placeSection(d.ui, ed, d.renderer, items, { at, label: "Place from My Stuff" });
            return;
          }
          // A single sticker still takes one tap. Honor a deliberate drop or a selected comic panel.
          const b = itemsBBox(items);
          const panel = ed.selectedItems().some(i => isPanel(i) || i.panelId);
          const p = (!at && !panel && suggestPlacement(b, board.filter(i => !isHidden(i)).map(itemBBox),
            visibleWorldRect(ed.view, ed.viewportW, ed.viewportH))) || destination(d, at);
          const copy = translateAll(withNewIds(items), p.x - (b.minX + b.maxX) / 2, p.y - (b.minY + b.maxY) / 2);
          const attached = copy.map((i) => (i.panelId || isPanel(i) ? i : captureInPanel(ed.interactionItems, i, p)));
          ed.setTool("lasso");
          ed.lassoFilter = "all";
          ed.commit(
            [...ed.items, ...attached],
            "Place from My Stuff",
            attached.filter(isPickable).map((i) => i.id),
          );
          if (!at) ed.revealItems(attached.map((i) => i.id));
        };
        const add = button(entry.name, () => void put().catch(fail), "Place " + entry.name);
        add.className = "place-entry";
        if (entry.thumb) {
          const image = document.createElement("img");
          image.alt = "";
          image.draggable = false;
          image.loading = "lazy";
          image.src = entry.thumb;
          add.prepend(image);
        }
        draggable(d, add, (p) => void put(p).catch(fail));
        const star = button(
          entry.favorite ? "★" : "☆",
          () => {
            const next = { ...entry, favorite: !entry.favorite };
            void shelf
              .save(next)
              .then(() => {
                list = list.map((i) => (i.id === entry.id ? next : i));
                show();
              })
              .catch(fail);
          },
          "Favorite " + entry.name,
        );
        star.ariaPressed = String(entry.favorite);
        const remove = button(
          "×",
          () => {
            if (remove.textContent !== "Delete?") {
              remove.textContent = "Delete?";
              remove.onblur = () => {
                remove.textContent = "×";
              };
              return;
            }
            void shelf
              .remove(entry.id)
              .then(() => {
                list = list.filter((i) => i.id !== entry.id);
                show();
              })
              .catch(fail);
          },
          "Remove " + entry.name,
        );
        const foot = document.createElement("div");
        foot.append(star, remove);
        card.append(add, foot);
        stash.append(card);
      }
      if (found.length > shown) {
        const more = button(`Show more (${found.length - shown} left)`, () => {
          shown += SHELF_PAGE;
          show();
        });
        more.className = "wide";
        stash.append(more);
      }
      if (folded) for (const p of open) stash.append(packCard(p.name, p.entries));
      const away = folded ? packs.filter((p) => p.hidden) : [];
      if (away.length) {
        const box = document.createElement("details");
        box.className = "wide";
        const title = document.createElement("summary");
        title.textContent = `Hidden packs (${away.length})`;
        box.append(title, ...away.map((p) => button("Show " + p.name, () => void changePack(hidePack(p.name, false), `${p.name} is back.`))));
        stash.append(box);
      }
      if (!stash.childNodes.length)
        stash.textContent = list.length ? "No matching items." : "Select artwork on the board to save it here.";
    }
    store.onclick = () => {
      if (!ed.selection.size || saving) return;
      reviewSection(d, ed.items, new Set(ed.selection), {
        title: "Save to My Stuff",
        confirm: "Save to My Stuff",
        quick: true,
        accept: plan => void saveSelection(plan.items),
      });
    };
    async function saveSelection(items: Item[]) {
      if (saving || !active(n)) return;
      const entry: LibraryEntry = {
        id: newId("asset"),
        name: name.value.trim() || "Artwork " + (list.length + 1),
        folder: folder.value.trim(),
        favorite: false,
        clip: serializeClip(items),
      };
      saving = true;
      update();
      try {
        const loaded = await d.assets.preview(referencedAssets(items), () => active(n));
        const missing = await d.fonts?.missingIn(items);
        if (!active(n)) return;
        if (!loaded || missing?.length) {
          message.textContent = "Restore missing pictures or fonts before saving.";
          return;
        }
        entry.thumb = thumbnailDataUrl(d.renderer, items, 180, 105, "#fff");
        await shelf.save(entry);
        list.unshift(entry);
        name.value = search.value = filter.value = "";
        shown = SHELF_PAGE;
        favorite.ariaPressed = "false";
        show();
        message.textContent = "Saved on this device. Tap, or hold and drag to reuse.";
      } catch {
        fail();
      } finally {
        saving = false;
        update();
      }
    }
    favorite.onclick = () => {
      favorite.ariaPressed = String(favorite.ariaPressed !== "true");
      look();
    };
    filter.onchange = search.oninput = look;
    message.textContent = "Saved locally across boards. Tap, or hold and drag to reuse.";
    const fresh = !!showFolder;
    show();
    // On a phone the new drawings would start below the fold.
    if (fresh) filter.scrollIntoView({ block: "start" });
  }
  const pages: readonly Page[] = ["panels", "draw", "script", "library"];
  const tabs = root.querySelectorAll<HTMLButtonElement>("nav button");
  function switchPage(next: Page) {
    const n = ++revision;
    refresh = () => {};
    message.textContent = "";
    area.replaceChildren();
    area.scrollTop = 0;
    tabs.forEach((b, i) => (b.ariaPressed = String(pages[i] === next)));
    if (next === "panels") rows();
    else if (next === "draw") draw();
    else void (next === "script" ? script(n) : library(n)).catch(fail);
  }
  tabs.forEach((b, i) => (b.onclick = () => switchPage(pages[i])));
  switchPage(page);
}
