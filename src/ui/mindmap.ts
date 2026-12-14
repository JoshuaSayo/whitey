import type { Editor } from "../editor/editor";
import { arrangeMap, isIdea, layouts, newMap, topicIndex, type Idea } from "../model/mindmap";
import { asOutline, importOutline, insertIdea, looksLikeOutline } from "../model/outline";
import { branchState, type NoteItem, type Vec } from "../model/types";
import { copyText } from "../platform/clipboard";
import { noteLines, NOTE_PAD } from "../render/renderer";
import { colors } from "./colors";
import { ICONS } from "./icons";
import type { WhiteyUI } from "./ui";

const ADD = "Add idea";
const names = { balanced: "Balanced", right: "Right", down: "Down", free: "Free" };

export class MapTools {
  private readonly measure = document.createElement("canvas").getContext("2d")!;
  constructor(private readonly ed: Editor, private readonly ui: WhiteyUI) {}

  private current(): Idea | undefined {
    const ed = this.ed;
    if (ed.readOnly || ed.inTransient || ed.presenting || ed.tool !== "lasso" || ed.selection.size !== 1) return;
    const n = ed.selectedItems()[0];
    return isIdea(n) && !n.locked ? n : undefined;
  }

  start(at: Vec): void {
    const ed = this.ed;
    if (ed.readOnly) return;
    const n = newMap(at, ed.view.zoom, ed.noteColor);
    this.ui.pickSelect(ed.lassoRect);
    ed.commit([...ed.items, n], ADD, [n.id]);
    this.ui.editNote(n.id);
  }

  grow(note: NoteItem): void {
    this.ui.commitNoteEdit();
    this.ed.patchItem(note.id, i => i.type === "note" ? { ...i, topic: { order: 0 } } : i, "Grow mind map");
  }

  /** After looking at the whole tree, bring typing back to a readable scale. */
  revealForTyping(n: Idea): void {
    const ed = this.ed;
    const zoom = Math.min(10, Math.max(ed.view.zoom, 17 / n.fontSize));
    if (zoom <= ed.view.zoom) return;
    ed.setView({ zoom, x: n.x + n.w / 2 - ed.viewportW / 2 / zoom,
      y: n.y + n.h / 2 - ed.viewportH / 2 / zoom });
  }

  private fit(n: Idea): Idea {
    const height = NOTE_PAD * 2 + noteLines(this.measure, n).length * n.fontSize * 1.3;
    return height > n.h ? { ...n, h: height } : n;
  }

  finish(n: Idea, text: string): void {
    const ed = this.ed;
    const fitted = this.fit({ ...n, text });
    // The first title belongs to the creation step. Further edits undo independently.
    if (fitted.h === n.h) ed.patchItem(n.id, () => fitted, "Edit idea", ADD);
    else {
      const next = ed.items.map(i => i.id === n.id ? fitted : i);
      const created = ed.dropLastStep(ADD, n.id);
      ed.commit(arrangeMap(next, fitted), created ? ADD : "Edit idea", [n.id]);
    }
  }

  add(sibling: boolean): void {
    this.ui.commitNoteEdit();
    const n = this.current();
    if (!n) return;
    const { items, added } = insertIdea(this.ed.items, n, sibling, colors.active.colors);
    this.ed.commit(arrangeMap(items, n), ADD, [added.id]);
    this.ed.revealItems([added.id]);
    this.ui.editNote(added.id);
  }

  fold(): void {
    this.ui.commitNoteEdit();
    const n = this.current();
    if (!n || !this.hasChildren(n)) return;
    const folded = n.topic.folded ? undefined : true as const;
    const next = this.ed.items.map(i => i.id === n.id ? { ...n, topic: { ...n.topic, folded } } : i);
    this.ed.commit(arrangeMap(next, n), folded ? "Fold branch" : "Expand branch", [n.id]);
    this.ed.revealItems([n.id]);
  }

  hasChildren(n: Idea): boolean {
    return this.ed.items.some(i => isIdea(i) && i.topic.parent === n.id);
  }

  key(e: KeyboardEvent, editing?: string | null): boolean {
    if (e.isComposing || e.altKey || e.shiftKey || e.defaultPrevented) return false;
    const n = this.current();
    if (!n || (editing && n.id !== editing)) return false;
    const command = e.ctrlKey || e.metaKey;
    if (command && e.key === "/") this.fold();
    else if (command) return false;
    else if (e.key === "Tab" || e.key === "Enter") this.add(e.key === "Enter");
    else if (!editing && e.key === "F2") this.ui.editNote(n.id);
    else if (!editing && e.key.startsWith("Arrow")) {
      const { topics, children } = topicIndex(this.ed.items);
      const p = n.topic.parent;
      const siblings = p ? children.get(p)! : [n];
      const index = siblings.findIndex(i => i.id === n.id);
      const target = e.key === "ArrowLeft" ? p && topics.get(p)
        : e.key === "ArrowRight" ? children.get(n.id)?.[0]
        : siblings[index + (e.key === "ArrowUp" ? -1 : 1)];
      if (target && !target.hidden && !target.locked && target[branchState] !== -1) {
        this.ed.selectExact([target.id]);
        this.ed.revealItems([target.id]);
      }
    } else return false;
    e.preventDefault();
    return true;
  }

  paste(text: string, editing?: string | null): boolean {
    const n = this.current();
    if (!n || (editing && editing !== n.id) || !looksLikeOutline(text)) return false;
    this.applyOutline(text);
    return true;
  }

  private applyOutline(text: string): void {
    this.ui.commitNoteEdit();
    const n = this.current();
    if (!n) return;
    const ed = this.ed;
    try {
      const previous = new Set(ed.items.map(i => i.id));
      const pasted = importOutline(ed.items, n, text, colors.active.colors);
      const next = pasted.map(i => isIdea(i) && (!previous.has(i.id) || i.id === n.id) ? this.fit(i) : i);
      const count = next.length - ed.items.length;
      ed.commit(arrangeMap(next, n), "Paste outline", [n.id]);
      this.showMap();
      this.ui.toast(count ? `Added ${count} ${count === 1 ? "idea" : "ideas"}` : "Updated topic", 1200).classList.add("map-feedback");
    } catch (error) {
      this.ui.toast((error as Error).message, 4000);
    }
  }

  private showMap(): void {
    const n = this.current();
    if (!n) return;
    const ed = this.ed;
    const { root, children } = topicIndex(ed.items);
    const nodes = [root(n)];
    let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity;
    for (const node of nodes) {
      if (!node.hidden) {
        x = Math.min(x, node.x);
        y = Math.min(y, node.y);
        right = Math.max(right, node.x + node.w);
        bottom = Math.max(bottom, node.y + node.h);
      }
      if (!node.topic.folded) for (const child of children.get(node.id) ?? []) nodes.push(child);
    }
    if (!Number.isFinite(x)) return;
    const pad = this.ui.chromeInsets();
    const w = ed.viewportW - pad.left - pad.right, h = ed.viewportH - pad.top - pad.bottom;
    const zoom = Math.max(0.05, Math.min(ed.view.zoom, (w - 44) / (right - x), (h - 100) / (bottom - y)));
    ed.setView({ zoom, x: (x + right) / 2 - (pad.left + w / 2) / zoom,
      y: (y + bottom) / 2 - (pad.top + h / 2 + 20) / zoom });
  }

  private outlineDialog(value?: string): void {
    this.ui.openDialog((root, close) => {
      root.classList.add("map-outline");
      const copy = value !== undefined;
      root.innerHTML = `<h2>${ICONS.mindMap} ${copy ? "Copy as list" : "Add an outline"}</h2>
        <p>${copy ? "This list includes folded ideas. Select the text to copy it." : "One idea per line. Indent with spaces or tabs to add a child."}</p>
        <textarea aria-label="Outline" rows="7"></textarea>
        <div class="actions"><button class="secondary">Cancel</button><button class="primary">${copy ? "Copy" : "Add ideas"}</button></div>`;
      const area = root.querySelector("textarea")!;
      area.value = value ?? "";
      area.readOnly = copy;
      area.placeholder = "Chapter one\n  - Arrival\n  - A missing letter";
      area.autofocus = true;
      const action = root.querySelector<HTMLButtonElement>(".primary")!;
      root.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;
      area.oninput = () => action.disabled = !area.value.trim();
      action.disabled = !copy;
      action.onclick = async () => {
        if (!copy) {
          close();
          this.applyOutline(area.value);
        } else if (await copyText(area.value)) {
          close();
          this.ui.toast("Outline copied");
        } else {
          area.select();
          root.querySelector("p")!.textContent = "Use your device’s Copy command on the selected list.";
        }
      };
    });
  }

  menu(panel: HTMLElement, close: () => void): void {
    const n = this.current();
    if (!n) return;
    const ed = this.ed;
    const center = topicIndex(ed.items).root(n);
    document.querySelectorAll(".map-feedback").forEach(t => t.remove());
    panel.classList.add("map-menu");
    panel.innerHTML = '<div class="map-title">Arrange mind map</div><div class="map-layouts"></div>';
    const choices = panel.querySelector(".map-layouts")!;
    for (const mode of layouts) {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-pressed", String((center.topic.layout ?? "balanced") === mode));
      b.innerHTML = ICONS[(mode + 'Map') as 'balancedMap' | 'rightMap' | 'downMap' | 'freeMap'] + "<span>" + names[mode] + "</span>";
      b.onclick = () => {
        close();
        ed.commit(arrangeMap(ed.items, n, mode), "Arrange map", [n.id]);
        this.showMap();
      };
      choices.append(b);
    }
    const option = (label: string, icon: string, run: () => void) => {
      const b = document.createElement("button");
      b.className = "menu-item";
      b.innerHTML = icon + "<span>" + label + "</span>";
      b.onclick = () => { close(); run(); };
      panel.append(b);
    };
    option("Show whole map", ICONS.spot, () => this.showMap());
    option("Paste outline…", ICONS.listMap, () => this.outlineDialog());
    option("Copy as list", ICONS.duplicate, async () => {
      const text = asOutline(ed.items, n);
      if (await copyText(text)) this.ui.toast("Outline copied");
      else this.outlineDialog(text);
    });
    const hint = document.createElement("div");
    hint.className = "map-hint";
    hint.textContent = this.ui.isPhone() ? "Drag a topic to move its branch. Free keeps your placement."
      : "Tab adds a child · Enter adds a sibling · Shift+Enter starts a new line";
    panel.append(hint);
  }
}
