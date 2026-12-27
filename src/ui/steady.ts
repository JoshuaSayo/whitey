// Steady lines controls: the 0-10 slider (My pens, the phone strip, Preferences)
// and the small pad in Preferences where she can feel a level before drawing.

import { Steadier, STEADY_MAX } from "../model/steady";
import type { StrokeItem } from "../model/types";
import { DEFAULT_HIGHLIGHTER_COLOR, DEFAULT_INK } from "../model/palettes";
import { penColor } from "../model/night";
import { drawOn } from "../render/on-paper";
import { paintStroke } from "../render/renderer";
import { theme } from "./theme";

export type SteadyTool = "pen" | "highlighter";

export const STEADY_HINT = "0 draws exactly as you move. Higher makes smoother lines that trail a little behind the pointer.";

/** "Off" at 0, otherwise the number. */
export function steadyText(level: number): string {
  return level === 0 ? "Off" : String(level);
}

/** A labeled 0-10 slider. `change` runs when she lets go (and on each arrow-key step). */
export function steadySlider(
  tool: SteadyTool,
  level: number,
  change: (level: number) => void,
  label = tool === "highlighter" ? "Steady lines (highlighter)" : "Steady lines (pen)",
): HTMLElement {
  const row = document.createElement("label");
  row.className = "steady-row";
  row.dataset.steadyRow = tool;
  const name = document.createElement("span");
  name.className = "steady-name";
  name.textContent = label;
  const range = document.createElement("input");
  range.type = "range";
  range.min = "0";
  range.max = String(STEADY_MAX);
  range.step = "1";
  range.value = String(level);
  range.dataset.steady = tool;
  range.setAttribute("aria-label", label);
  const value = document.createElement("output");
  value.className = "steady-value";
  const show = () => {
    value.textContent = steadyText(Number(range.value));
    range.style.setProperty("--v", `${(Number(range.value) / STEADY_MAX) * 100}%`);
    range.setAttribute("aria-valuetext", Number(range.value) === 0 ? "Off" : `${range.value} of ${STEADY_MAX}`);
  };
  show();
  range.addEventListener("input", show);
  range.addEventListener("change", () => change(Number(range.value)));
  const ends = document.createElement("span");
  ends.className = "steady-ends";
  ends.innerHTML = "<span>As drawn</span><span>Very steady</span>";
  row.append(name, range, value, ends);
  return row;
}

/** A small pad to draw on with a level, so she can feel it. Strokes stay only on the pad. */
export function steadyPad(level: () => number, tool: () => SteadyTool): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "steady-pad";
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", "Try Steady lines here");
  canvas.dataset.steadyPad = "";
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "btn wide steady-clear";
  clear.textContent = "Clear";
  const hint = document.createElement("span");
  hint.className = "steady-pad-hint";
  hint.textContent = "Try it here";
  wrap.append(canvas, hint, clear);

  let strokes: StrokeItem[] = [];
  let live: { stroke: StrokeItem; steady: Steadier; id: number; frame: number } | null = null;

  const paint = () => {
    const ratio = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    drawOn(theme.paper);
    for (const s of live ? [...strokes, live.stroke] : strokes) paintStroke(ctx, s, s !== live?.stroke);
    if (live) {
      const a = live.steady.tip;
      const b = live.steady.pointer;
      if (Math.hypot(b.x - a.x, b.y - a.y) >= 3) {
        ctx.setLineDash([2, 4]);
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = theme.dark ? "rgba(241, 237, 228, 0.6)" : "rgba(60, 50, 40, 0.6)";
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(b.x, b.y, 5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  };
  hint.hidden = false;
  const add = (pts: { x: number; y: number; p: number }[]) => {
    if (!live || pts.length === 0) return;
    const next = live.stroke.points.slice();
    for (const p of pts) next.push(p.x, p.y, p.p);
    live.stroke = { ...live.stroke, points: next };
  };
  const ease = () => {
    if (!live) return;
    live.frame = requestAnimationFrame(() => {
      if (!live) return;
      add(live.steady.tick(performance.now()));
      paint();
      ease();
    });
  };
  const at = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5 };
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (live) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    hint.hidden = true;
    const p = at(e);
    const hl = tool() === "highlighter";
    const stroke: StrokeItem = {
      id: "pad",
      type: "stroke",
      color: hl ? DEFAULT_HIGHLIGHTER_COLOR : penColor(DEFAULT_INK, theme.paper),
      width: hl ? 16 : 3,
      pressure: !hl && e.pointerType === "pen",
      points: [p.x, p.y, p.p],
      ...(hl ? { highlight: true as const } : {}),
    };
    live = { stroke, steady: new Steadier(level(), p.x, p.y, p.p, e.timeStamp), id: e.pointerId, frame: 0 };
    ease();
    paint();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!live || e.pointerId !== live.id) return;
    const samples = typeof e.getCoalescedEvents === "function" && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e];
    for (const ce of samples) {
      const p = at(ce);
      add(live.steady.push(p.x, p.y, p.p, ce.timeStamp));
    }
    paint();
  });
  const end = (e: PointerEvent) => {
    if (!live || e.pointerId !== live.id) return;
    cancelAnimationFrame(live.frame);
    add(live.steady.finish());
    strokes = [...strokes.slice(-11), live.stroke];
    live = null;
    paint();
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  clear.addEventListener("click", () => {
    strokes = [];
    hint.hidden = false;
    paint();
  });
  requestAnimationFrame(paint);
  return wrap;
}
