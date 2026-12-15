import { worldToScreen } from "../editor/camera";
import { continueConnector } from "../editor/continue-connector";
import type { Editor } from "../editor/editor";
import { isConnector } from "../model/connectors";
import { newId } from "../model/ids";
import type { TextItem } from "../model/types";
import { TEXT_LINE } from "../render/renderer";
import { ICONS } from "./icons";
import type { WhiteyUI } from "./ui";
import "./continue-end.css";

/** An optional action at the free end. Drawing elsewhere keeps a normal arrow. */
export function offerContinuation(ui: WhiteyUI, ed: Editor, id: string, font: () => Partial<Pick<TextItem,"font"|"fontName">>) {
  const line = ed.items.find(it => it.id === id);
  if (!line || !isConnector(line) || !line.connector.from || line.connector.to || !ed.selection.has(id)) return;
  const snapshot = ed.items;
  const row = document.createElement("div");
  row.className = "continue-end";
  row.setAttribute("role","group");
  row.setAttribute("aria-label","Continue this arrow");
  const away = (event: PointerEvent) => { if (!row.contains(event.target as Node)) close(); };
  const key = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
  const off = ed.onChange(kinds => {
    if (ed.items !== snapshot || !ed.selection.has(id) || kinds.has("view") || kinds.has("load")) close();
  });
  function close() {
    off();
    row.remove();
    document.removeEventListener("pointerdown", away, true);
    document.removeEventListener("keydown", key, true);
    window.removeEventListener("resize", close);
  }
  function add(kind: "note"|"text") {
    close();
    if (snapshot !== ed.items) return;
    const k = 1 / ed.view.zoom;
    const target = continueConnector(ed, id, kind === "note"
      ? { type:kind, id:newId("n"), x:0, y:0, w:190*k, h:126*k, fontSize:20*k, color:ed.noteColor, text:"" }
      : { type:kind, id:newId("t"), x:0, y:0, w:142*k, h:24*TEXT_LINE*k, fontSize:24*k, color:ed.color, text:"", ...font() });
    if (target) ui.editNote(target.id);
  }
  for (const [icon,title] of [["note","Sticky note"],["text","Text box"],["arrow","Keep arrow"]] as const) {
    const btn = document.createElement("button");
    btn.className = "btn wide";
    btn.innerHTML = ICONS[icon] + title;
    btn.onclick = () => icon === "arrow" ? close() : add(icon);
    row.append(btn);
  }
  document.body.append(row);
  document.addEventListener("pointerdown", away, true);
  document.addEventListener("keydown", key, true);
  window.addEventListener("resize", close);
  const p = worldToScreen(ed.view, line.x2, line.y2);
  const edge = ui.chromeInsets();
  const w = row.offsetWidth, h = row.offsetHeight;
  const top = edge.top + 6, bottom = innerHeight - edge.bottom - h - 6;
  const bar = document.getElementById("contextbar")!.getBoundingClientRect();
  const left = Math.max(6,Math.min(innerWidth-w-6,p.x-w/2));
  const choices = [p.y+26,p.y-h-26,bar.bottom+6,bar.top-h-6];
  const y = choices.find(t => t>=top && t<=bottom && (left+w<=bar.left || left>=bar.right || t+h<=bar.top || t>=bar.bottom));
  row.style.left = left+"px";
  row.style.top = (y ?? Math.max(top,Math.min(bottom,p.y+26)))+"px";
}
