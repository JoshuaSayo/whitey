import { describe, expect, it } from "vitest";
import { MIN_STEP_PX, STEADY_MAX, Steadier, sanitizeSteady, stringLength, type SteadyPoint } from "./steady";

/** A repeatable random number source. */
function rng(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

/** A shaky line from (0, 0) to the right, as a mouse (125 Hz) or a pen (240 Hz) reports it. */
function shakyLine(level: number, hz = 125, jitter = 2, speed = 400): { out: SteadyPoint[]; raw: SteadyPoint[] } {
  const r = rng(7);
  const dt = 1000 / hz;
  const s = new Steadier(level, 0, 0, 0.5, 0);
  const out: SteadyPoint[] = [{ x: 0, y: 0, p: 0.5 }];
  const raw: SteadyPoint[] = [{ x: 0, y: 0, p: 0.5 }];
  let t = 0;
  for (let x = 0; x < 400; ) {
    t += dt;
    x += (speed * dt) / 1000;
    const y = (r() - 0.5) * 2 * jitter;
    raw.push({ x, y, p: 0.5 });
    out.push(...s.push(x, y, 0.5, t));
  }
  out.push(...s.finish());
  return { out, raw };
}

/** How much the line wobbles up and down per pixel along it (its middle part). */
function wobble(pts: readonly SteadyPoint[]): number {
  const mid = pts.filter((p) => p.x > 40 && p.x < 360);
  let sum = 0;
  for (let i = 1; i < mid.length; i++) sum += Math.abs(mid[i].y - mid[i - 1].y);
  return sum / 320;
}

describe("steady lines", () => {
  it("keeps levels to whole numbers from 0 to 10", () => {
    expect(sanitizeSteady(4)).toBe(4);
    expect(sanitizeSteady(3.6)).toBe(4);
    expect(sanitizeSteady(-2)).toBe(0);
    expect(sanitizeSteady(99)).toBe(STEADY_MAX);
    expect(sanitizeSteady("5")).toBe(0);
    expect(sanitizeSteady(NaN)).toBe(0);
    expect(sanitizeSteady(undefined)).toBe(0);
  });

  it("level 0 hands every sample straight through, as Whitey always drew", () => {
    const { out, raw } = shakyLine(0);
    expect(out).toEqual(raw);
    const s = new Steadier(0, 0, 0, 0.5, 0);
    s.push(10, 5, 0.7, 8);
    expect(s.tick(500)).toEqual([]);
    expect(s.finish()).toEqual([]);
  });

  it("higher levels make a shaky line steadier, with a mouse and with a pen", () => {
    for (const hz of [125, 240]) {
      const w = [0, 3, 6, 10].map((level) => wobble(shakyLine(level, hz).out));
      expect(w[1]).toBeLessThan(w[0] * 0.7);
      expect(w[2]).toBeLessThan(w[1]);
      expect(w[3]).toBeLessThan(w[2]);
      expect(w[3]).toBeLessThan(w[0] * 0.1);
    }
  });

  it("always ends exactly where the pen lifted", () => {
    for (const level of [1, 5, 10]) {
      const s = new Steadier(level, 0, 0, 0.5, 0);
      let pts: SteadyPoint[] = [];
      for (let i = 1; i <= 30; i++) pts = pts.concat(s.push(i * 6, 0, 0.5, i * 8));
      const tail = s.finish();
      expect(tail.length).toBeGreaterThan(0);
      expect(tail[tail.length - 1]).toMatchObject({ x: 180, y: 0 });
      expect(s.tip).toEqual({ x: 180, y: 0 });
    }
  });

  it("trails the pointer while drawing, by about the string at the top level", () => {
    const s = new Steadier(10, 0, 0, 0.5, 0);
    for (let i = 1; i <= 50; i++) s.push(i * 4, 0, 0.5, i * 8);
    const gap = 200 - s.tip.x;
    expect(gap).toBeGreaterThan(stringLength(10));
    // Held still, the ink eases up to the string's end and waits there.
    s.tick(400 + 50 * 8);
    expect(200 - s.tip.x).toBeCloseTo(stringLength(10), 0);
  });

  it("cuts a corner by no more than a few pixels", () => {
    for (const [level, most] of [
      [3, 3],
      [6, 6],
      [10, 14],
    ] as const) {
      const s = new Steadier(level, 0, 0, 0.5, 0);
      const out: SteadyPoint[] = [];
      let t = 0;
      for (let x = 4; x <= 200; x += 4) out.push(...s.push(x, 0, 0.5, (t += 10)));
      for (let y = 4; y <= 200; y += 4) out.push(...s.push(200, y, 0.5, (t += 10)));
      out.push(...s.finish());
      const nearest = Math.min(...out.map((p) => Math.hypot(p.x - 200, p.y)));
      expect(nearest).toBeLessThan(most);
    }
  });

  it("smooths pen pressure too, so the width doesn't jump", () => {
    const s = new Steadier(6, 0, 0, 0.2, 0);
    const out: SteadyPoint[] = [];
    for (let i = 1; i <= 40; i++) out.push(...s.push(i * 5, 0, i === 20 ? 1 : 0.2, i * 8));
    const top = Math.max(...out.map((p) => p.p));
    expect(top).toBeLessThan(0.6);
  });

  it("stores no points closer together than before", () => {
    const { out } = shakyLine(8, 240, 0.2, 60);
    for (let i = 1; i < out.length - 1; i++) {
      expect(Math.hypot(out[i].x - out[i - 1].x, out[i].y - out[i - 1].y)).toBeGreaterThanOrEqual(MIN_STEP_PX - 1e-9);
    }
  });

  it("a copy can look ahead without moving the original", () => {
    const s = new Steadier(8, 0, 0, 0.5, 0);
    for (let i = 1; i <= 20; i++) s.push(i * 5, 0, 0.5, i * 8);
    const before = s.tip;
    const ahead = s.clone().finish();
    expect(ahead[ahead.length - 1]).toMatchObject({ x: 100, y: 0 });
    expect(s.tip).toEqual(before);
  });

  it("ignores samples that arrive out of order in time", () => {
    const s = new Steadier(5, 0, 0, 0.5, 100);
    expect(s.push(20, 0, 0.5, 90)).toEqual([]);
    expect(s.push(20, 0, 0.5, 140).length).toBeGreaterThan(0);
  });
});

describe("saved pens keep their Steady lines", () => {
  it("reads and compares the level", async () => {
    const { sanitizeFavorites, samePreset } = await import("./pens");
    const [a, b, c] = sanitizeFavorites([
      { tool: "pen", color: "#26262e", widthIndex: 0, steady: 6 },
      { tool: "highlighter", color: "#d9a514", widthIndex: 1, steady: 14 },
      { tool: "pen", color: "#d9435a", widthIndex: 1, steady: 0 },
    ]);
    expect(a.steady).toBe(6);
    expect(b.steady).toBe(10);
    expect("steady" in c).toBe(false);
    expect(samePreset(a, { ...a, steady: 5 })).toBe(false);
    expect(samePreset(c, { ...c })).toBe(true);
  });
});
