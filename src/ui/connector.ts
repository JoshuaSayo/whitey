import { cleanConnector, connectShape, detachLine, LABEL_LIMIT } from "../model/connectors";
import type { Connector, ShapeItem } from "../model/types";
import type { Editor } from "../editor/editor";

const routes = [
  ["straight", "Straight", "M3 17 39 3"],
  ["curved", "Curved", "M3 17 Q8 -1 39 4"],
  ["elbow", "Elbow", "M3 17 H21 V3 H39"],
] as const;
const heads = [
  ["none", "None", ""], ["start", "Start", "M11 4 3 10 11 16"],
  ["end", "End", "M31 4 39 10 31 16"], ["both", "Both", "M11 4 3 10 11 16 M31 4 39 10 31 16"],
] as const;

/** Options are staged until Apply, so editing style and label makes one undo step. */
export function connectorMenu(p: HTMLElement, ed: Editor, item: ShapeItem, close: () => void): void {
  p.classList.add("connector-menu");
  const wire = item.connector ? item : connectShape(item, ed.interactionItems, 14 / ed.view.zoom, true);
  const initial = wire.connector!;
  let route = initial.route, ends = initial.heads;
  const title = document.createElement("strong");
  const count = Number(!!initial.from) + Number(!!initial.to);
  title.textContent = item.connector ? ["Free ends", "One end attached", "Both ends attached"][count]
    : ["Make a connector", "Attach one end", "Attach both ends"][count];
  const hint = document.createElement("span");
  hint.textContent = item.connector ? "Drag either end onto an item to attach it." : "Choose Make connector to let the ends snap to items.";
  const input = document.createElement("input");
  input.type = "text";
  input.value = initial.label ?? "";
  input.maxLength = LABEL_LIMIT;
  input.placeholder = "Add a label";
  input.setAttribute("aria-label", "Connector label");
  // Dragging the label does the same.
  const place = document.createElement("label");
  place.className = "shift-row";
  const spot = document.createElement("input");
  spot.type = "range";
  spot.min = "5";
  spot.max = "95";
  spot.value = String(Math.round((initial.at ?? 0.5) * 100));
  spot.dataset.shift = "corners";
  spot.setAttribute("aria-label", "Label position along the line");
  place.append("Label position", spot);
  const choices = <T extends Connector["heads"] | Connector["route"]>(
    name: string, options: readonly (readonly [T, string, string])[], current: T, pick: (value: T) => void,
  ) => {
    const row = document.createElement("div");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", name);
    for (const [key, label, d] of options) {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-pressed", String(current === key));
      button.innerHTML = `<svg aria-hidden="true" width="38" height="19" viewBox="0 0 42 20" fill="none"
        stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
        <path d="${name === "Arrowheads" ? "M3 10H39 " : ""}${d}"/></svg>${label}`;
      button.onclick = () => {
        pick(key);
        for (const el of row.children) el.setAttribute("aria-pressed", String(el === button));
      };
      row.append(button);
    }
    return row;
  };
  const actions = document.createElement("div");
  const apply = document.createElement("button");
  apply.textContent = item.connector ? "Apply" : "Make connector";
  apply.className = "primary";
  const save = (detach: boolean) => {
    const connector = cleanConnector({
      ...(detach ? {} : initial), route, heads: ends, label: input.value, at: spot.value === "50" ? undefined : Number(spot.value) / 100,
    });
    close();
    ed.patchItem(item.id, it => {
      if (it.type !== "shape") return it;
      const changed = { ...it, connector };
      return detach ? detachLine(changed) : changed;
    }, detach ? "Detach" : "Edit connector");
  };
  if (item.connector && count) {
    const detach = document.createElement("button");
    detach.textContent = "Detach";
    detach.onclick = () => save(true);
    actions.append(detach);
  }
  apply.onclick = () => save(false);
  actions.append(apply);
  p.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Escape") close();
    if (e.key === "Enter" && e.target === input) {
      e.preventDefault();
      save(false);
    }
    e.stopPropagation();
  });
  p.append(title, hint, choices("Route", routes, route, v => route = v),
    choices("Arrowheads", heads, ends, v => ends = v), input, ...(initial.label ? [place] : []), actions);
}
