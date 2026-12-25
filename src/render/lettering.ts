import { isTextProbe } from "./text-probe";
import { ASCENT, DESCENT, EM } from "../model/handwriting";
import { paintHandLine, type HandLine } from "./handwriting";
import { hasTail, insideWidth, type Balloon } from "../model/lettering";

/** The same outline and text run are used for the canvas, thumbnails, exported files and replay. */
function contour(t: Balloon) {
  const { w, h, letter: l } = t,
    path = new Path2D(),
    rx = w / 2,
    ry = h / 2;
  if (l.kind === "narration") {
    path.roundRect(-rx, -ry, w, h, Math.min(6, w / 8, h / 8));
    return path;
  }
  const tx = w * (l.tx - 0.5),
    ty = h * (l.ty - 0.5),
    start = Math.atan2(ty / ry, tx / rx);
  const dist = Math.hypot(tx / rx, ty / ry);
  const thought = l.kind === "thought",
    spiky = l.kind === "shout" || l.kind === "impact";
  const tail = hasTail(l) && dist > 1 && !thought;
  const gap = tail ? Math.min(0.26, (0.24 * Math.min(rx, ry)) / Math.hypot(Math.sin(start) * rx, Math.cos(start) * ry)) : 0;
  const n = spiky ? (l.kind === "shout" ? 38 : 24) : 160;
  for (let i = 0; i <= n; i++) {
    const a = start + gap + ((Math.PI * 2 - 2 * gap) * i) / n;
    const r = thought ? 0.925 + 0.074 * Math.cos(12 * a) : spiky ? (i % 2 ? 0.8 : 1) : 1;
    path.lineTo(rx * Math.cos(a) * r, ry * Math.sin(a) * r);
  }
  if (tail) path.lineTo(tx, ty);
  path.closePath();
  if (thought && dist > 1.05)
    for (const j of [1, 2, 3]) {
      const f = 1 / dist + ((1 - 1 / dist) * j) / 3;
      const rad =
        Math.min(t.fontSize * 0.29, Math.min(rx, ry) * 0.15, (dist - 1) * Math.min(rx, ry) * 0.13) * (1.3 - j * 0.26);
      path.moveTo(tx * f + rad, ty * f);
      path.arc(tx * f, ty * f, rad, 0, 2 * Math.PI);
    }
  return path;
}

const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

// Normalized, closed brush silhouettes. Each mark has its own taper, with
// no randomness between the preview, a replay frame and a still export.
const strokes = {
  wind: [
    "M4 53C60 8 216 22 351 13C182 31 63 16 4 53Z",
    "M24 35Q80 15 169 17Q75 19 24 35Z",
    "M53 90C157 70 355 99 398 38C360 100 139 75 53 90Z",
    "M221 95Q349 89 386 63Q349 92 221 95Z",
    "M356 26Q370 25 392 20L369 24Z",
  ],
  pulse: [
    "M3 50Q16 40 35 48Q20 44 3 50ZM12 27Q32 31 41 42Q24 33 12 27Z",
    "M356 69Q382 49 395 57Q367 61 356 69ZM362 77Q380 68 391 77Q378 72 362 77Z",
    "M315 86Q334 68 336 82Q340 97 354 73Q339 103 334 84Q331 73 315 86Z",
  ],
  slash: [
    "M4 85L151 6L33 76L49 50ZM0 73L56 43L11 71ZM336 46L398 6L353 44L398 23L258 95Z",
    "M216 86L390 43L369 51ZM38 88L108 47L56 81Z",
    "M355 24L383 3L362 22ZM23 47L75 18L57 31Z",
  ],
};
function motionInk(c: CanvasRenderingContext2D, t: Balloon, kind: keyof typeof strokes) {
  c.save();
  c.translate(-t.w / 2, -t.h / 2);
  c.scale(t.w / 400, t.h / 100);
  const wash = c.createLinearGradient(0, 0, 400, 0);
  wash.addColorStop(0, t.color);
  wash.addColorStop(0.55, t.letter.gradient ? t.letter.paper : t.color);
  wash.addColorStop(1, t.color);
  c.fillStyle = wash;
  for (const [i, shape] of strokes[kind].entries()) {
    c.save();
    c.globalAlpha *= kind === "wind" ? (i % 2 ? 0.42 : 0.82) : 0.88;
    const path = new Path2D(shape);
    if (t.letter.border) {
      c.strokeStyle = t.letter.edge;
      c.lineWidth = Math.min(3, t.letter.border * 0.32);
      c.stroke(path);
    }
    c.fill(path);
    c.restore();
  }
  c.restore();
}
function accents(c: CanvasRenderingContext2D, t: Balloon) {
  const { w, h, letter: l } = t;
  if (l.rays === "none") return;
  if (l.rays === "wind" || l.rays === "pulse" || l.rays === "slash") return motionInk(c, t, l.rays);
  c.save();
  c.fillStyle = l.edge;
  c.globalAlpha *= 0.7;
  for (let i = 0; i < 36; i++) {
    c.beginPath();
    if (l.rays === "burst") {
      const a = (i * Math.PI) / 18,
        x = w * 0.49 * Math.cos(a),
        y = h * 0.49 * Math.sin(a),
        f = 0.6 + (i % 4) * 0.065;
      c.moveTo(x * f, y * f);
      c.lineTo(x, y);
      c.lineTo(w * 0.48 * Math.cos(a + 0.027), h * 0.48 * Math.sin(a + 0.027));
    } else {
      const sign = i % 2 ? 1 : -1,
        y = (i / 36 - 0.48) * h;
      c.moveTo(sign * w * 0.5, y);
      c.lineTo(sign * w * (0.19 + (i % 5) * 0.041), y + h * 0.014);
      c.lineTo(sign * w * 0.5, y + h * 0.026);
    }
    c.fill();
  }
  c.restore();
}

export function paintLetter(c: CanvasRenderingContext2D, t: Balloon, lines: string[], lineHeight: number, hand: HandLine[] | null = null) {
  const { w, h, letter: l, fontSize: s } = t,
    effect = l.kind === "effect",
    // A PDF's hidden text needs each line once and whole, not its shadow or curved letters.
    flat = isTextProbe(c),
    offset = flat && l.kind === "effect" ? 0 : (s * l.offset) / 100;
  c.save();
  if (effect) c.globalAlpha *= l.opacity / 100;
  c.translate(t.x + w / 2, t.y + h / 2);
  c.lineJoin = "round";
  c.lineCap = "round";
  c.lineWidth = Math.max(0.01, (l.border * s) / 100);
  c.strokeStyle = l.edge;
  accents(c, t);
  if (!effect) {
    const path = contour(t);
    if (offset) {
      c.save();
      c.translate(offset, offset);
      c.fillStyle = l.shadow;
      c.fill(path);
      c.restore();
    }
    c.fillStyle = l.paper;
    c.save();
    c.globalAlpha *= l.opacity / 100;
    c.fill(path);
    c.restore();
    if (l.kind === "whisper") c.setLineDash([0.02 * s, 0.21 * s]);
    if (l.border) c.stroke(path);
  }
  c.textBaseline = "middle";
  c.textAlign = "center";
  c.fillStyle = t.color;
  if (effect && l.gradient) {
    const grad = c.createLinearGradient(0, -h * 0.36, 0, h * 0.36);
    grad.addColorStop(0, l.paper);
    grad.addColorStop(1, t.color);
    c.fillStyle = grad;
  }
  const room = insideWidth(t),
    stretch = effect ? l.stretch / 100 : 1;
  c.scale(stretch, 1);
  const arc = effect && !flat ? (l.curve * s) / 100 : 0;
  lines.forEach((line, row) => {
    const y = (row - (lines.length - 1) / 2) * lineHeight;
    const total = c.measureText(line).width;
    const x = ((!t.align ? -1 : t.align === "right" ? 1 : 0) * Math.max(0, room - total)) / 2;
    const draw = (text: string, limit: number, shift: number, edge: boolean) => {
      const written = text === line ? hand?.[row] : undefined;
      if (!written) return edge ? c.strokeText(text, shift / stretch, shift, limit) : c.fillText(text, shift / stretch, shift, limit);
      c.save();
      c.translate(shift / stretch, shift);
      c.scale(Math.min(1, limit / written.width), 1);
      paintHandLine(c, written, -written.width / 2, ((ASCENT - DESCENT) / 2 / EM) * s, t, edge);
      c.restore();
    };
    const ink = (text: string, limit: number) => {
      if (effect && offset) {
        c.save();
        c.fillStyle = c.strokeStyle = l.shadow;
        if (l.border) draw(text, limit, offset, true);
        draw(text, limit, offset, false);
        c.restore();
      }
      if (effect && l.border) draw(text, limit, 0, true);
      draw(text, limit, 0, false);
    };
    c.save();
    c.translate(x, y);
    if (effect && l.rays === "slash") c.transform(1, 0, -0.22, 1, 0, 0);
    if ((arc || (effect && !flat && l.rays === "wind")) && line.length > 1 && total > 0) {
      const letters = graphemes ? Array.from(graphemes.segment(line), (s) => s.segment) : Array.from(line),
        widths = letters.map((ch) => c.measureText(ch).width),
        run = widths.reduce((a, b) => a + b, 0) || 1;
      let pos = -run / 2;
      c.scale(Math.min(1, room / run), 1);
      letters.forEach((ch, i) => {
        const d = pos + widths[i] / 2,
          f = (2 * d) / run;
        c.save();
        c.translate(d, arc * (f * f - 0.5));
        c.rotate(Math.atan((4 * arc * f) / run));
        if (effect && l.rays === "wind") {
          // A light exit on the last few letters follows the brush direction.
          c.globalAlpha *= 1 - 0.23 * Math.max(0, f);
          c.transform(0.96, 0, -0.14, 1 - 0.21 * f, 0, 0);
        }
        ink(ch, room);
        c.restore();
        pos += widths[i];
      });
    } else ink(line, room);
    c.restore();
  });
  c.restore();
}
