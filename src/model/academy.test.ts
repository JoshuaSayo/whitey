import { describe, expect, it } from "vitest";
import { academyInk, academyProgress, course, nextLesson } from "./academy";
import type { StrokeItem } from "./types";

describe("Drawing Academy", () => {
  it("gives each choice a distinct saved identity and a multi-step drawing", () => {
    const ids = new Set<string>();
    const samples = new Set<string>();
    for (const level of course) {
      expect(level.lessons.length).toBeGreaterThanOrEqual(2);
      for (const lesson of level.lessons) {
        expect(ids.has(lesson.id)).toBe(false);
        ids.add(lesson.id);
        expect(lesson.steps.length).toBeGreaterThanOrEqual(3);
        for (const step of lesson.steps) {
          expect(step.strokes.length).toBeGreaterThan(0);
          for (const path of step.strokes) expect(path).toMatch(/^M[-\d]/);
        }
        const drawing = lesson.steps.flatMap((s) => s.strokes).join(" ");
        expect(samples.has(drawing)).toBe(false);
        samples.add(drawing);
      }
    }
    expect(course.length).toBe(6);
  });

  it("restores only known lessons and counts repeated practice once", () => {
    expect(academyProgress({ current: "cube", done: ["lines", "lines", "unknown", 1, "smile"] }))
      .toEqual({ current: "cube", done: ["lines", "smile"] });
    expect(academyProgress({ current: "deleted", done: ["lines"] })).toEqual({ current: "curves", done: ["lines"] });
    for (const bad of [null, 0, "bad", { done: "lines" }]) {
      expect(academyProgress(bad)).toEqual({ current: "lines", done: [] });
    }
  });

  it("moves between levels and returns to unfinished lessons after the final pose", () => {
    expect(nextLesson({ current: "circles", done: ["circles"] })?.id).toBe("cube");
    const ids = course.flatMap((l) => l.lessons.map((x) => x.id));
    const current = ids[ids.length - 1];
    expect(nextLesson({ current, done: ["lines", current] })?.id).toBe("curves");
    expect(nextLesson({ current, done: ids })).toBeUndefined();
  });

  it("centers the practice sheet at the current zoom, preserving pressure, aspect and source samples", () => {
    const input: StrokeItem = {
      id: "sample", type: "stroke", width: 4, color: "#223344", pressure: true, points: [230, 170, 0.2, 250, 190, 0.8],
    };
    Object.freeze(input.points);
    const [placed] = academyInk([input], { x: 10, y: -20, zoom: 2 }, 1000, 800);
    expect(placed).toMatchObject({ type: "stroke", width: 2, pressure: true, color: "#223344", points: [260, 180, 0.2, 270, 190, 0.8] });
    expect(placed.id).not.toBe(input.id);
    expect(placed.points).not.toBe(input.points);
    expect(academyInk([], { x: 0, y: 0, zoom: 1 }, 1000, 800)).toEqual([]);
  });

  it("fits an entire sheet on a narrow screen, even when zoomed in", () => {
    const input: StrokeItem = { id: "a", type: "stroke", color: "#555555", width: 3, pressure: false, points: [0, 0, 0.5, 460, 340, 0.5] };
    const [a, b] = academyInk([input, input], { x: 0, y: 0, zoom: 4 }, 320, 640);
    expect(a.id).not.toBe(b.id);
    const [x, y, , right, bottom] = a.points;
    expect(x).toBeGreaterThan(0);
    expect(right).toBeLessThan(80);
    expect((right - x) / (bottom - y)).toBeCloseTo(460 / 340);
  });
});
