// The Spots list (toolbar bookmark button): save the place on screen with a name,
// fly back to a saved place, rename, reorder or remove spots, and present them.

import type { Editor } from "../editor/editor";
import { newId } from "../model/ids";
import { moveSpot, nextSpotName, removeSpot, renameSpot, spotFromView, viewForSpot } from "../model/spots";
import type { Spot } from "../model/types";
import { ICONS } from "./icons";

export interface SpotsMenuHooks {
  /** Draw what a spot shows into a small canvas. */
  drawSpot(canvas: HTMLCanvasElement, spot: Spot, cssW: number, cssH: number): void;
  /** Start presenting (from the first spot). */
  present(): void;
}

const THUMB_W = 72;
const THUMB_H = 46;

function iconButton(icon: keyof typeof ICONS, label: string, run: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn spot-tool";
  b.innerHTML = ICONS[icon];
  b.dataset.tip = label;
  b.setAttribute("aria-label", label);
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    run();
  });
  return b;
}

/** Fill popover `p` with the Spots list. `close` closes the popover. */
export function buildSpotsMenu(p: HTMLElement, ed: Editor, hooks: SpotsMenuHooks, close: () => void): void {
  p.classList.add("spots-menu");
  let renaming: string | null = null;
  let added: string | null = null;
  let shown = ed.spots;

  const render = () => {
    shown = ed.spots;
    p.replaceChildren();
    const head = document.createElement("div");
    head.className = "menu-title";
    head.textContent = "Spots";
    p.append(head);

    const add = document.createElement("button");
    add.type = "button";
    add.className = "btn wide labeled primary spot-add";
    add.innerHTML = `${ICONS.addSpot}<span>Save this spot</span>`;
    add.disabled = ed.readOnly;
    add.addEventListener("click", () => {
      const spot = spotFromView(ed.view, ed.viewportW, ed.viewportH, nextSpotName(ed.spots), newId("p"));
      ed.setSpots([...ed.spots, spot]);
      renaming = added = spot.id;
      render();
    });
    p.append(add);

    if (ed.spots.length === 0) {
      const empty = document.createElement("p");
      empty.className = "menu-hint";
      empty.textContent =
        "Save the place you are looking at, like a chapter, a character page or a mood board, with a name. Tap a spot to fly back to it. When you present, your spots are the slides.";
      p.append(empty);
      return;
    }

    const list = document.createElement("div");
    list.className = "spot-list";
    list.setAttribute("role", "list");
    ed.spots.forEach((spot, i) => {
      const row = document.createElement("div");
      row.className = "spot-row";
      row.setAttribute("role", "listitem");
      row.dataset.spot = spot.id;

      const canvas = document.createElement("canvas");
      canvas.className = "spot-thumb";
      canvas.style.width = `${THUMB_W}px`;
      canvas.style.height = `${THUMB_H}px`;
      hooks.drawSpot(canvas, spot, THUMB_W, THUMB_H);

      if (renaming === spot.id) {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "spot-name-input";
        input.value = spot.name;
        input.maxLength = 60;
        input.setAttribute("aria-label", "Spot name");
        let done = false;
        const finish = (keep: boolean) => {
          if (done) return;
          done = true;
          renaming = null;
          if (keep) ed.setSpots(renameSpot(ed.spots, spot.id, input.value), added === spot.id);
          added = null;
          render();
        };
        input.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") finish(true);
          else if (e.key === "Escape") finish(false);
        });
        input.addEventListener("blur", () => finish(true));
        row.append(canvas, input);
        list.append(row);
        queueMicrotask(() => {
          input.focus();
          input.select();
        });
        return;
      }

      const go = document.createElement("button");
      go.type = "button";
      go.className = "spot-go";
      go.dataset.tip = `Fly to “${spot.name}”`;
      go.innerHTML = `<span class="spot-num">${i + 1}</span><span class="spot-name"></span>`;
      (go.lastElementChild as HTMLElement).textContent = spot.name;
      go.addEventListener("click", () => {
        close();
        ed.glideTo(viewForSpot(spot, ed.viewportW, ed.viewportH), 620);
      });
      row.append(canvas, go);
      if (!ed.readOnly) {
        const tools = document.createElement("span");
        tools.className = "spot-tools";
        tools.append(
          iconButton("rename", "Rename", () => {
            renaming = spot.id;
            render();
          }),
          iconButton("up", "Move up", () => {
            ed.setSpots(moveSpot(ed.spots, spot.id, -1));
            render();
          }),
          iconButton("trash", "Remove this spot (the board stays as it is)", () => {
            ed.setSpots(removeSpot(ed.spots, spot.id));
            render();
          }),
        );
        if (i === 0) (tools.children[1] as HTMLButtonElement).disabled = true;
        row.append(tools);
      }
      list.append(row);
    });
    p.append(list);

    const present = document.createElement("button");
    present.type = "button";
    present.className = "btn wide labeled spot-present";
    present.innerHTML = `${ICONS.present}<span>Present spots</span>`;
    present.dataset.tip = "Show your spots one by one, full screen (F5). Arrow keys go to the next or previous spot.";
    present.addEventListener("click", () => {
      close();
      hooks.present();
    });
    p.append(present);
  };

  render();
  // Undo can bring a spot back while the list is open.
  const stop = ed.onChange(() => {
    if (!p.isConnected) stop();
    else if (ed.spots !== shown && !renaming) render();
  });
  p.style.width = "min(380px, calc(100vw - 16px))";
}
