// Dashed lines: the dash and gap lengths for a line of a given width, and cutting
// a freehand stroke into dashes along its length (each dash keeps its pen pressure
// and is drawn with the same pen shape). Pure: no DOM.

/**
 * Dash and gap lengths along the middle of a line `width` wide. Round ends add half
 * the width at each end of a dash, so what she sees is a dash about 3 widths long
 * with a gap about 2 widths, and never tiny ones on fine pens.
 */
export function dashPattern(width: number): { on: number; off: number } {
  const w = Number.isFinite(width) && width > 0 ? width : 1;
  const seenOn = w * 3 + 4;
  const seenOff = w * 2 + 4;
  return { on: seenOn - w, off: seenOff + w };
}

/**
 * Cut a stroke's points (flat [x, y, pressure] triplets) into dashes. Each dash is
 * its own run of points, cut exactly at the dash ends (pressure blended there).
 * A stroke shorter than one dash stays whole.
 */
export function dashRuns(points: readonly number[], width: number): number[][] {
  const n = Math.floor(points.length / 3);
  if (n < 2) return [points.slice(0, n * 3)];
  const { on, off } = dashPattern(width);
  let total = 0;
  for (let i = 1; i < n; i++) total += Math.hypot(points[i * 3] - points[i * 3 - 3], points[i * 3 + 1] - points[i * 3 - 2]);
  if (total <= on) return [points.slice(0, n * 3)];

  const runs: number[][] = [];
  let drawing = true;
  let left = on; // length left in the current dash or gap
  let run: number[] = [points[0], points[1], points[2]];
  for (let i = 1; i < n; i++) {
    let ax = points[i * 3 - 3];
    let ay = points[i * 3 - 2];
    let ap = points[i * 3 - 1];
    const bx = points[i * 3];
    const by = points[i * 3 + 1];
    const bp = points[i * 3 + 2];
    let seg = Math.hypot(bx - ax, by - ay);
    while (seg > left) {
      // The dash (or gap) ends inside this piece of the line.
      const t = left / seg;
      const cx = ax + (bx - ax) * t;
      const cy = ay + (by - ay) * t;
      const cp = ap + (bp - ap) * t;
      if (drawing) {
        run.push(cx, cy, cp);
        runs.push(run);
        run = [];
      } else run = [cx, cy, cp];
      drawing = !drawing;
      seg -= left;
      ax = cx;
      ay = cy;
      ap = cp;
      left = drawing ? on : off;
    }
    left -= seg;
    if (drawing) run.push(bx, by, bp);
  }
  if (drawing && run.length >= 6) runs.push(run);
  return runs;
}
