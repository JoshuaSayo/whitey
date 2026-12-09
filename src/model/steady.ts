// Steady lines: smooths a pen or highlighter stroke while it is drawn, before its
// points are stored. It works in screen pixels and milliseconds, so it feels the
// same at every zoom and with every pointer (pen, mouse, finger). Level 0 passes
// every sample straight through, which is how Whitey always drew.
//
// Two things steady the line:
// - a pulled string (levels 6-10): the ink end only moves once the pointer is
//   further away than the string, so small wobbles never reach it;
// - two smoothing stages that ease the ink toward the string's end over time.
// When the pen lifts, the ink finishes the way to the lift point.

export const STEADY_MAX = 10;

/** Total easing time at each level (ms), split over the two stages. */
const EASE_MS = [0, 5, 10, 15, 20, 25, 28, 31, 34, 37, 40] as const;
/** The pulled string's length at each level (screen pixels). */
const STRING_PX = [0, 0, 0, 0, 0, 0, 3, 5, 7, 9.5, 12] as const;

/** New ink points closer than this to the last one (screen pixels) are not stored. */
export const MIN_STEP_PX = 0.75;
/** The easing runs in steps of at most this long (ms), so a slow mouse still draws a curve. */
const STEP_MS = 8;
/** A gap between samples longer than this (ms) counts as this long. */
const MAX_GAP_MS = 120;

/** A whole level from 0 to 10; anything else is 0. */
export function sanitizeSteady(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) ? Math.min(STEADY_MAX, Math.max(0, Math.round(raw))) : 0;
}

/** The string length (screen pixels) at a level, for the help text and tests. */
export function stringLength(level: number): number {
  return STRING_PX[sanitizeSteady(level)];
}

export interface SteadyPoint {
  x: number;
  y: number;
  /** Pen pressure, 0 to 1. */
  p: number;
}

export class Steadier {
  readonly level: number;
  private readonly tau: number;
  private string: number;
  /** The latest pointer sample. */
  private px: number;
  private py: number;
  private pp: number;
  /** The pulled string's end. */
  private ax: number;
  private ay: number;
  /** The two easing stages; the second is the ink. */
  private s1x: number;
  private s1y: number;
  private s1p: number;
  private s2x: number;
  private s2y: number;
  private s2p: number;
  /** The last point handed out. */
  private ox: number;
  private oy: number;
  private t: number;

  /** Start at the first sample of a stroke (screen pixels, pressure, time in ms). */
  constructor(level: number, x: number, y: number, p: number, t: number) {
    this.level = sanitizeSteady(level);
    this.tau = EASE_MS[this.level] / 2;
    this.string = STRING_PX[this.level];
    this.px = this.ax = this.s1x = this.s2x = this.ox = x;
    this.py = this.ay = this.s1y = this.s2y = this.oy = y;
    this.pp = this.s1p = this.s2p = p;
    this.t = t;
  }

  /** A copy in the same state, to look ahead without changing this one. */
  clone(): Steadier {
    const c = Object.create(Steadier.prototype) as Steadier;
    Object.assign(c, this);
    return c;
  }

  /** Where the ink has got to (screen pixels). */
  get tip(): { x: number; y: number } {
    return { x: this.s2x, y: this.s2y };
  }

  /** The latest pointer position (screen pixels). */
  get pointer(): { x: number; y: number } {
    return { x: this.px, y: this.py };
  }

  /** A new pointer sample. Returns the ink points to add (maybe none). */
  push(x: number, y: number, p: number, t: number): SteadyPoint[] {
    this.px = x;
    this.py = y;
    this.pp = p;
    if (this.level === 0) {
      this.t = t;
      this.s2x = this.ox = x;
      this.s2y = this.oy = y;
      this.s2p = p;
      return [{ x, y, p }];
    }
    this.pull();
    return this.advance(t);
  }

  /** Time passing without a new sample: the ink keeps easing toward the string's end. */
  tick(t: number): SteadyPoint[] {
    if (this.level === 0) return [];
    return this.advance(t);
  }

  /** The pen lifted: the ink eases the rest of the way and ends where the pen lifted. */
  finish(): SteadyPoint[] {
    if (this.level === 0) return [];
    this.string = 0;
    this.ax = this.px;
    this.ay = this.py;
    const out: SteadyPoint[] = [];
    for (let i = 0; i < 200 && Math.hypot(this.s2x - this.px, this.s2y - this.py) > 0.5; i++) this.step(STEP_MS, out);
    if (this.ox !== this.px || this.oy !== this.py) {
      out.push({ x: this.px, y: this.py, p: this.s2p });
      this.ox = this.s2x = this.px;
      this.oy = this.s2y = this.py;
    }
    return out;
  }

  private pull(): void {
    const dx = this.px - this.ax;
    const dy = this.py - this.ay;
    const d = Math.hypot(dx, dy);
    if (d <= this.string) return;
    const k = (d - this.string) / d;
    this.ax += dx * k;
    this.ay += dy * k;
  }

  private advance(t: number): SteadyPoint[] {
    const dt = Math.min(t - this.t, MAX_GAP_MS);
    if (!(dt > 0)) return [];
    this.t = t;
    const out: SteadyPoint[] = [];
    const steps = Math.ceil(dt / STEP_MS);
    for (let i = 0; i < steps; i++) this.step(dt / steps, out);
    return out;
  }

  private step(ms: number, out: SteadyPoint[]): void {
    const a = 1 - Math.exp(-ms / this.tau);
    this.s1x += (this.ax - this.s1x) * a;
    this.s1y += (this.ay - this.s1y) * a;
    this.s1p += (this.pp - this.s1p) * a;
    this.s2x += (this.s1x - this.s2x) * a;
    this.s2y += (this.s1y - this.s2y) * a;
    this.s2p += (this.s1p - this.s2p) * a;
    if (Math.hypot(this.s2x - this.ox, this.s2y - this.oy) < MIN_STEP_PX) return;
    this.ox = this.s2x;
    this.oy = this.s2y;
    out.push({ x: this.s2x, y: this.s2y, p: this.s2p });
  }
}
