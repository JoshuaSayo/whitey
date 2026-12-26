import { shownCells } from "./formula";
import { pointBounds } from "./ink";
import type { ReadSign } from "./sum-match";
import type { BBox, Item, StrokeItem } from "./types";

// Sums written with the pen, like 12 + 5 = : which strokes belong to one, and what it comes to. Pure.

const width = (b: BBox) => b.maxX - b.minX;
const height = (b: BBox) => b.maxY - b.minY;
const middle = (b: BBox) => (b.minY + b.maxY) / 2;

/** Two short lines above each other. */
function isEquals(a: BBox, b: BBox): boolean {
  const w = Math.max(width(a), width(b));
  const flat = (c: BBox) => height(c) <= 0.4 * w && width(c) >= 0.5 * w;
  const over = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const gap = Math.abs(middle(a) - middle(b));
  return w > 0 && flat(a) && flat(b) && over >= 0.5 * w && gap >= 0.08 * w && gap <= 1.1 * w;
}

const isPen = (i: Item): i is StrokeItem => i.type === "stroke" && !i.highlight && !i.hidden && !i.locked;

/** The strokes of the sum that the last two strokes close with "=", in the order they were drawn, or null. */
export function sumInk(items: readonly Item[]): StrokeItem[] | null {
  const b = items.at(-1), a = items.at(-2);
  if (!a || !b || !isPen(a) || !isPen(b)) return null;
  const boxA = pointBounds(a), boxB = pointBounds(b);
  if (!isEquals(boxA, boxB)) return null;
  // A table's cells have formulas of their own.
  const at = { x: (boxB.minX + boxB.maxX) / 2, y: middle(boxB) };
  if (items.some((t) => t.type === "table" && !t.hidden && at.x >= t.x && at.x <= t.x + t.w && at.y >= t.y && at.y <= t.y + t.h)) return null;
  const line = (middle(boxA) + middle(boxB)) / 2, wide = Math.max(width(boxA), width(boxB));
  let left = Math.min(boxA.minX, boxB.minX);
  let rest = items.slice(0, -2).filter(isPen).map((stroke) => ({ stroke, box: pointBounds(stroke) }))
    .filter(({ box }) => box.minX < left + wide / 2 && Math.abs(middle(box) - line) <= 4 * wide && height(box) <= 8 * wide);
  const found = new Set<StrokeItem>();
  // How tall her numbers are, better known with each one found.
  let tall = 0;
  for (;;) {
    const reach = 1.2 * (tall || 1.8 * wide), near = 0.75 * (tall || 3 * wide);
    let next: (typeof rest)[number] | undefined;
    for (const r of rest) {
      // Before the first number is known, only ink beside the "=" counts, not the end of the line above.
      if (!tall && (r.box.minY > line + 0.15 * wide || r.box.maxY < line - 0.15 * wide)) continue;
      if (r.box.maxX < left - reach || Math.abs(middle(r.box) - line) > near) continue;
      if (tall && (height(r.box) > 3 * tall || width(r.box) > 2.5 * tall)) continue;
      if (!next || r.box.maxX > next.box.maxX) next = r;
    }
    if (!next) break;
    found.add(next.stroke);
    if (found.size > 60) return null;
    rest = rest.filter((r) => r !== next);
    left = Math.min(left, next.box.minX);
    // A long / says nothing about the numbers.
    const h = height(next.box);
    if (h > 0.8 * wide && !(tall && h > 2.2 * tall)) tall = Math.max(tall, h);
  }
  return found.size ? [...items.filter((i): i is StrokeItem => found.has(i as StrokeItem)), a, b] : null;
}

/** A stroke's places without its pressure. */
export function pathOf(s: StrokeItem): number[] {
  return s.points.filter((_v, i) => i % 3 !== 2);
}

const PRETTY: Record<string, string> = { "-": "−", "*": "×", "/": "÷", x: "×", X: "×", ":": "÷", "·": "×" };
/** What was read or typed, as a sum without its "=": one kind of sign for each thing, no spaces. */
export function plainSum(text: string): string {
  return text.replace(/\s+/g, "").replace(/=+$/, "").replace(/(\d),(?=\d{3}(?!\d))/g, "$1").replace(/[-*/xX:·]/g, (c) => PRETTY[c]);
}
/** The same with spaces around the signs, to read. A minus in front of a number stays with it. */
export function showSum(sum: string): string {
  return sum.replace(/([\d.)])([+−×÷])/g, "$1 $2 ");
}
export const textOf = (signs: readonly ReadSign[]) => plainSum(signs.map((s) => s.sign).join(""));

/** What a sum comes to, or what is wrong with it. Null when it isn't one. */
export function workOut(sum: string): { text: string; error?: true } | null {
  const src = plainSum(sum);
  if (!/^[\d.()+−×÷^]+$/.test(src) || !/[\d)][+−×÷^(]/.test(src)) return null;
  // 2(3+4) and (1+2)(3+4) multiply.
  const text = "=" + src.replace(/([\d.)])\(/g, "$1×(").replace(/\)(?=[\d.])/g, ")×");
  const [[cell]] = shownCells([[{ text }]]);
  return cell.text === text ? null : { text: cell.text.replace("-", "−"), ...(cell.error ? { error: true as const } : {}) };
}

/** What each sign should have been, when the corrected sum has as many as were read. Whitey learns from these. */
export function corrected(signs: readonly ReadSign[], sum: string): { sign: string; strokes: readonly number[] }[] {
  const right = [...plainSum(sum), "="];
  if (right.length !== signs.length) return [];
  // ÷ and / look different but mean the same.
  const same = (read: string, want: string) => (plainSum(read) === want ? read : want === "−" ? "-" : want === "÷" ? "/" : want);
  return signs.map((s, i) => ({ strokes: s.strokes, sign: right[i] === "=" ? "=" : same(s.sign, right[i]) }));
}
