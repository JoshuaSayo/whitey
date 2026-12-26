import type { EdgeSide, EdgeSticker, ImageItem, Item, NoteItem, Vec } from "./types";
import { isHidden } from "./types";
import { isAssetName } from "./assets";

export type Card = ImageItem | NoteItem;
export const stickers: readonly EdgeSticker[] = ["cat", "fuji", "ramen", "heart", "flower"];

export function isCard(it: Item): it is Card {
  return (it.type === "image" && !it.smudge) || (it.type === "note" && !it.topic);
}

export function canTuck(it: Item): it is Card {
  return isCard(it) && !isHidden(it) && !it.locked && !it.groupId && !it.panelId;
}

export function isTucked(it: Item): it is Card & { edge: EdgeSide } {
  return isCard(it) && !!it.edge && !!it.hidden;
}

// Only hidden, independent layers can be on a rail. Never let malformed
// metadata hide a visible layer or reach the file system as a path.
export function cardFields(raw: Record<string, unknown>) {
  const edge = raw.edge;
  return {
    ...(raw.hidden === true && !raw.groupId && !raw.panelId && (edge === "left" || edge === "right")
      ? {edge:edge as EdgeSide} : {}),
    ...(stickers.includes(raw.sticker as EdgeSticker) ? {sticker:raw.sticker as EdgeSticker} : {}),
    ...(raw.type === "note" && isAssetName(raw.photo) ? {photo:raw.photo} : {}),
  };
}

export function tucked(card: Card, side: EdgeSide): Card {
  return { ...card, edge:side, hidden:true };
}

export function returned(card: Card, at?: Vec): Card {
  const {edge: _side, hidden: _hidden, ...rest} = card;
  return at ? {...rest, x:at.x-card.w/2, y:at.y-card.h/2} : rest;
}

// A narrow release target leaves room for ordinary moves near a screen edge.
// Starting at the edge, tiny moves, and Alt-drag are always ordinary moves.
export function dropSide(start: number, x: number, width: number): EdgeSide | undefined {
  const zone = Math.min(36, width * .07);
  if (start - x >= 48 && x <= zone && x >= 0) return "left";
  if (x - start >= 48 && x >= width-zone && x <= width) return "right";
  return;
}

export function photoHeight(n: NoteItem, pad: number) {
  return n.photo ? Math.max(0, Math.min((n.w - 2*pad)*.62, n.fontSize*7)) : 0;
}

export function photoSpace(n: NoteItem, pad: number) {
  return n.photo ? photoHeight(n,pad) + pad : 0;
}
