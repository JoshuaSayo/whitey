import type { Editor } from "./editor";
import { isConnector } from "../model/connectors";
import { captureInPanel } from "../model/masks";
import type { NoteItem, TextItem } from "../model/types";

/** Complete just the newly drawn free end. Preserve a normal free arrow if dismissed. */
export function continueConnector(ed: Editor, id: string, target: NoteItem | TextItem) {
  const line = ed.items.find(it => it.id === id);
  if (!line || !isConnector(line) || !line.connector.from || line.connector.to ||
      line.locked || ed.readOnly || ed.inTransient || ed.presenting) return;
  const dx = line.x2 - line.x1, dy = line.y2 - line.y1;
  const alongX = Math.abs(dx) >= Math.abs(dy);
  const pad = 8 / ed.view.zoom;
  const x = line.x2 - (alongX ? dx >= 0 ? -pad : target.w + pad : target.w/2);
  const y = line.y2 - (alongX ? target.h/2 : dy >= 0 ? -pad : target.h + pad);
  const placed = captureInPanel(ed.interactionItems, { ...target, x, y }, { x: x + target.w/2, y: y + target.h/2 });
  const linked = { ...line, connector: { ...line.connector, to: placed.id } };
  // Only fold the immediately preceding draw. Never replace an intervening edit.
  if (!ed.dropLastStep("Connect", line.id)) return;
  ed.commit([...ed.items, linked, placed], "Connect and continue", [placed.id]);
  ed.revealItems([placed.id]);
  return placed;
}
