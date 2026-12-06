// Spots: saved places on the board (like bookmarks for chapters), and the steps
// of a presentation. Pure helpers, no DOM.

import type { Spot, View } from "./types";

export const MAX_SPOT_NAME = 60;

/** The first "Spot N" name not taken yet. */
export function nextSpotName(spots: readonly Spot[]): string {
  const taken = new Set(spots.map((s) => s.name.toLowerCase()));
  let n = spots.length + 1;
  for (let i = 1; i <= spots.length + 1; i++) {
    if (!taken.has(`spot ${i}`)) {
      n = i;
      break;
    }
  }
  return `Spot ${n}`;
}

/** A spot for what is on screen now: the world point in the middle, and the zoom. */
export function spotFromView(view: View, viewportW: number, viewportH: number, name: string, id: string): Spot {
  return { id, name: cleanSpotName(name) || "Spot", x: view.x + viewportW / 2 / view.zoom, y: view.y + viewportH / 2 / view.zoom, zoom: view.zoom };
}

/** The view that puts a spot's middle in the middle of a viewport this size, at its zoom. */
export function viewForSpot(spot: Spot, viewportW: number, viewportH: number): View {
  return { x: spot.x - viewportW / 2 / spot.zoom, y: spot.y - viewportH / 2 / spot.zoom, zoom: spot.zoom };
}

export function cleanSpotName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, MAX_SPOT_NAME);
}

export function renameSpot(spots: readonly Spot[], id: string, name: string): Spot[] {
  const clean = cleanSpotName(name);
  return spots.map((s) => (s.id === id && clean && clean !== s.name ? { ...s, name: clean } : s));
}

export function removeSpot(spots: readonly Spot[], id: string): Spot[] {
  return spots.filter((s) => s.id !== id);
}

/** Move a spot one place up (-1) or down (+1) in the list. */
export function moveSpot(spots: readonly Spot[], id: string, dir: -1 | 1): Spot[] {
  const i = spots.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= spots.length) return spots.slice();
  const out = spots.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/**
 * The spot she is looking at: the one whose middle is closest to the middle of the
 * screen, if it is on screen and the zoom is about the same. -1 when none is.
 */
export function currentSpotIndex(spots: readonly Spot[], view: View, viewportW: number, viewportH: number): number {
  const cx = view.x + viewportW / 2 / view.zoom;
  const cy = view.y + viewportH / 2 / view.zoom;
  let best = -1;
  let bestD = Infinity;
  spots.forEach((s, i) => {
    const d = Math.hypot(s.x - cx, s.y - cy) * view.zoom;
    const sameZoom = Math.abs(Math.log(s.zoom / view.zoom)) < Math.log(1.5);
    if (sameZoom && d < Math.min(viewportW, viewportH) / 4 && d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}
