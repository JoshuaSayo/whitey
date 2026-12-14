import { newId } from "./ids";
import { course } from "./academy-lessons";
import type { StrokeItem, View } from "./types";

export const SHEET = { width: 460, height: 340 } as const;

export interface AcademyStep {
  instruction: string;
  /** One SVG path per pen stroke, in sheet coordinates. */
  strokes: string[];
  construction?: true;
}
export interface Lesson {
  id: string;
  title: string;
  steps: AcademyStep[];
  challenge: string;
}
export interface Level {
  title: string;
  lessons: Lesson[];
}
export interface Progress {
  current: string;
  done: string[];
}

export { course };

export const lessons = course.flatMap((level) => level.lessons);
const ids = lessons.map((lesson) => lesson.id);

export function academyProgress(raw: unknown): Progress {
  const data = raw as Partial<Progress> | null;
  const done = Array.isArray(data?.done) ? [...new Set(data.done.filter((id) => ids.includes(id)))] : [];
  const current = data?.current && ids.includes(data.current)
    ? data.current
    : ids.find((id) => !done.includes(id)) ?? ids[0];
  return { current, done };
}

export function nextLesson(progress: Progress): Lesson | undefined {
  const start = ids.indexOf(progress.current) + 1;
  return [...lessons.slice(start), ...lessons.slice(0, start)].find((lesson) => !progress.done.includes(lesson.id));
}

/** Place the whole practice sheet at the center of the viewport, with a little margin. */
export function academyInk(strokes: readonly StrokeItem[], view: View, w: number, h: number): StrokeItem[] {
  const k = Math.min(1, (w * 0.8) / SHEET.width, (h * 0.8) / SHEET.height) / view.zoom;
  const x = view.x + w / (2 * view.zoom) - SHEET.width * k / 2;
  const y = view.y + h / (2 * view.zoom) - SHEET.height * k / 2;
  return strokes.map((stroke) => ({
    ...stroke,
    id: newId(),
    width: stroke.width * k,
    points: stroke.points.map((value, i) => (i % 3 === 2 ? value : (i % 3 ? y : x) + value * k)),
  }));
}
