import { redrawn } from "./hand-drawn";
import { captureNew, isBoardFrame } from "./board-frames";
import { followTargets, isConnector, type Connected } from "./connectors";
import { bboxIntersects, inflate, itemBBox, itemsBBox, localBox, translateItem } from "./geometry";
import { newId } from "./ids";
import { connectorPath } from "./connector-path";
import { planMakeRoom, type RoomAxis } from "./make-room";
import { isHidden, type BBox, type Item, type NoteItem, type ShapeItem, type Vec } from "./types";

type Step = ShapeItem | NoteItem;
interface InsertPreview {
  items: readonly Item[];
  step?: Step;
  error: string;
  needsRoom: boolean;
  moved: number;
  axis?: RoomAxis;
  gap?: number;
}

function centered(target: Step, line: Connected, frameId?: string): Step {
  const { cx, cy } = localBox(target);
  const x = (line.x1 + line.x2) / 2, y = (line.y1 + line.y2) / 2;
  return { ...translateItem(target, x - cx, y - cy) as Step, frameId };
}

// Match connector attachment to the outer edge of a group.
function bounds(board: readonly Item[], anchor: Item) {
  return anchor.groupId
    ? itemsBBox(board.filter(it => it.groupId === anchor.groupId && !isConnector(it)))
    : itemBBox(anchor);
}

// A diagonal or elbow can have a huge empty bounding box. Test the actual
// segments and arrowheads used by the painter, including their stroke width.
function touches(line: Connected, box: BBox) {
  if (!bboxIntersects(itemBBox(line), box)) return false;
  const path = connectorPath(line);
  if (path.label && bboxIntersects(path.label, box)) return true;
  const { minX, maxX, minY, maxY } = inflate(box, line.width / 2);
  const intersects = (points: Vec[]) => points.some((p, i) => {
    if (!i) return false;
    const q = points[i - 1];
    if (Math.max(p.x, q.x) < minX || Math.min(p.x, q.x) > maxX ||
        Math.max(p.y, q.y) < minY || Math.min(p.y, q.y) > maxY) return false;
    // The remaining separating axis is perpendicular to the segment.
    const dx = q.x - p.x, dy = q.y - p.y;
    const offset = dx * (minY + maxY - 2 * p.y) - dy * (minX + maxX - 2 * p.x);
    return Math.abs(offset) <= Math.abs(dx) * (maxY - minY) + Math.abs(dy) * (maxX - minX);
  });
  return intersects(path.points) || path.heads.some(intersects);
}

/** Preview from a fixed board. Only the caller can commit the split and optional gap. */
export function planInsertStep(items: readonly Item[], id: string, target: Step, makeRoom = false): InsertPreview {
  const stop = (error: string, needsRoom = false): InsertPreview => ({ items, error, needsRoom, moved: 0 });
  const index = items.findIndex(it => it.id === id);
  const line = items[index];
  if (!isConnector(line) || line.locked || isHidden(line)) return stop("Select an unlocked connector.");
  const { from, to, heads, route, label } = line.connector;
  const a = items.find(it => it.id === from), b = items.find(it => it.id === to);
  if (!a || !b || a === b || isConnector(a) || isConnector(b) || isHidden(a) || isHidden(b) ||
      isBoardFrame(a) || isBoardFrame(b)) return stop("Attach both ends to different visible items first.");
  if (line.groupId || (a.groupId && a.groupId === b.groupId)) return stop("Ungroup this connection before inserting a step.");
  if (line.panelId || a.panelId || b.panelId) return stop("Choose a connection outside a clipped panel.");
  if (items.some(it => it.id === target.id)) return stop("Pick a new step.");
  const frameId = line.frameId ?? a.frameId;
  if (a.frameId !== b.frameId || (a.frameId && a.frameId !== frameId)) return stop("Choose two items in the same frame.");
  if (frameId) {
    const frame = items.find(it => it.id === frameId);
    if (!isBoardFrame(frame) || frame.locked || isHidden(frame)) return stop("Choose a visible, unlocked frame.");
  }

  let board = items, step = centered(target, line, frameId);
  let moved = 0, gap: number | undefined, axis: RoomAxis | undefined;
  const left = bounds(items, a), right = bounds(items, b);
  const pad = Math.max(24, line.width * 3);
  const space = inflate(itemBBox(step), pad);
  if (bboxIntersects(space, left) || bboxIntersects(space, right)) {
    if (!makeRoom) return stop("This step needs more space. Preview a gap before inserting.", true);
    // Use the same protected units and collision checks as Make Room. Move
    // towards positive coordinates even for upward or leftward arrows.
    const dx = right.minX + right.maxX - left.minX - left.maxX;
    const dy = right.minY + right.maxY - left.minY - left.maxY;
    axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
    const min = axis === "x" ? "minX" : "minY", max = axis === "x" ? "maxX" : "maxY";
    const forward = (axis === "x" ? dx : dy) > 0;
    const [near, far] = forward ? [left, right] : [right, left];
    gap = Math.ceil(space[max] - space[min] + 2 - (far[min] - near[max]));
    const room = planMakeRoom(items, frameId).preview(axis, far[min], gap);
    if (room.error) return stop(room.error, true);
    board = room.items;
    const stretched = board[index];
    if (!isConnector(stretched) || stretched === line) return stop("The gap is blocked by locked or grouped items.", true);
    step = centered(target, stretched, frameId);
    moved = room.moved;
  }

  // Keep the original link, identity and label on the first segment only.
  // Recompute elbows and label positions for the new endpoints.
  const { link: _link, jump: _jump, ...style } = line;
  const first: Connected = { ...line, frameId, connector: { route, heads, from, to: step.id, label } };
  const second: Connected = { ...redrawn(style), frameId, id: newId("s"), connector: { route, heads, from: step.id, to } };
  const split = [...board.slice(0, index), first, second, step, ...board.slice(index + 1)];
  const next = followTargets(captureNew(items, split));
  // Editor.commit captures new marks against the original frame positions.
  // A gap can move an unrelated frame away from the insertion point.
  if (next[index + 1].frameId !== frameId || next[index + 2].frameId !== frameId)
    return stop("This would put part of the step in a different frame.", !!moved);
  const box = inflate(itemBBox(step), 4);
  for (const [i, original] of items.entries()) {
    if (i === index) continue;
    const after = next[i < index ? i : i + 2];
    // Introducing a box can divert an existing elbow, even without a move.
    if ((original.locked || original.hidden) && after !== original)
      return stop("This step would change a locked or hidden item.", !!moved);
    if (after.id === frameId || (after.panelId && !after.bleed)) continue;
    const obstacle = itemBBox(after);
    if (isConnector(after) ? touches(after, box) : bboxIntersects(box, obstacle))
      return stop("The step would overlap other work. Clear the gap first.", !!moved);
    if (after.id === from || after.id === to || isConnector(after) ||
        (after.groupId && (after.groupId === a.groupId || after.groupId === b.groupId))) continue;
    if (touches(next[index] as Connected, obstacle) || touches(next[index + 1] as Connected, obstacle))
      return stop("A new connection would overlap other work. Clear the path first.", !!moved);
  }
  return { items: next, step, error: "", needsRoom: !!moved, moved, axis, gap };
}
