// The painting in the Brushes video: Whitey watching the sun set behind Mt. Fuji.
// Every mark is an ordinary pen stroke on a 1280 x 800 screen, listed in the order it is painted.
// A step is one brush. `size` is the slider in the picker, `press` the pen pressure from 0 to 1 along
// the stroke, and `frames` how long the stroke takes in the video at 30 fps.
const INK = "#2f2a3d", INDIGO = "#6277bd", TEAL = "#3f8f8c", CORAL = "#ee7650", PINK = "#ee86a8", PEACH = "#f6b98d", WHITE = "#fffdf8", GRAPHITE = "#8d8897";
const COLORS = [INK, INDIGO, TEAL, CORAL, PINK, PEACH, WHITE, GRAPHITE];

/** A smooth line through the points, as [x, y] every few pixels. */
function curve(pts, closed = false, step = 5) {
  const at = (i) => (closed ? pts[(i + pts.length) % pts.length] : pts[Math.max(0, Math.min(pts.length - 1, i))]);
  const out = [];
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const k = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      out.push([0, 1].map((m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t ** 3)));
    }
  }
  out.push(closed ? pts[0] : pts[pts.length - 1]);
  return out;
}
/** Back and forth between two edges, like filling an area without lifting the brush. */
function fill(left, right, top, bottom, gap) {
  const pts = [];
  let flip = false;
  for (let y = top; y <= bottom + 0.1; y += gap, flip = !flip) {
    const ends = [[left(y), y], [(left(y) + right(y)) / 2, y + gap * 0.25], [right(y), y + gap * 0.4]];
    pts.push(...(flip ? ends.reverse() : ends));
  }
  return curve(pts, false, 9);
}
const ring = (x, y, r, turns = 1, wobble = 0) => curve(Array.from({ length: Math.round(10 * turns) + 1 }, (_, i) => {
  const a = -1.9 + (i / 10) * Math.PI * 2, q = r + wobble * Math.sin(i * 2.3);
  return [x + Math.cos(a) * q, y + Math.sin(a) * q];
}), false, 3);

/** Pressure along a stroke: even, or easing off towards the end. */
const even = (p) => () => p;
const thinOut = (p) => (t) => p * (1 - 0.75 * t);

const PEAK = [[352, 566], [470, 502], [566, 414], [640, 312], [672, 268], [700, 262], [730, 270], [762, 268], [796, 316], [872, 418], [970, 506], [1096, 566]];
/** The edge of Fuji's slope at a height, brought in by half a brush. */
const slope = (side) => (y) => {
  const line = side < 0 ? [[262, 672], [312, 640], [414, 566], [502, 470], [566, 352]] : [[262, 762], [316, 796], [418, 872], [506, 970], [566, 1096]];
  let i = 0;
  while (i < line.length - 2 && y > line[i + 1][0]) i++;
  const [[y0, x0], [y1, x1]] = [line[i], line[i + 1]];
  return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0) - side * (22 + (y - 262) * 0.07);
};
/** Paint around the edge first, then fill the middle, all in one stroke. */
const FUJI = [...curve([[790, 380], [764, 366], [742, 388], [714, 366], [690, 392], [664, 364], [640, 378], [598, 420], [496, 508], [410, 552], [560, 556], [720, 558], [880, 556], [1040, 552], [944, 508], [842, 420], [800, 384]]),
  ...fill((y) => slope(-1)(y) + 18, (y) => slope(1)(y) - 18, 404, 540, 26)];
const MEADOW = [...curve([[380, 604], [560, 594], [740, 602], [940, 592], [1120, 602], [1144, 634], [1090, 664], [900, 676], [700, 672], [480, 680], [350, 664], [334, 630], [384, 606]]),
  ...fill(() => 384, () => 1096, 622, 656, 24)];
const CAT = [[468, 664], [440, 636], [436, 590], [452, 548], [462, 528], [452, 502], [455, 470], [474, 486], [495, 481], [516, 486], [535, 470], [538, 502], [528, 528], [540, 550], [556, 592], [550, 638], [522, 664], [495, 668]];
const TAIL = [[540, 650], [578, 652], [600, 630], [592, 604], [606, 588]];
const TAIL_EDGE = [[548, 636], [572, 638], [585, 625], [579, 602], [592, 580], [612, 574], [620, 588], [608, 602], [616, 632], [592, 662], [552, 666], [520, 662]];
const BRANCH = [[1196, 176], [1130, 196], [1072, 188], [1016, 214], [962, 212], [916, 236]];
const TWIGS = [[[1080, 189], [1050, 226], [1006, 252]], [[1022, 212], [990, 178], [958, 168]], [[1140, 194], [1128, 236], [1096, 268]]];
const BLOOMS = [[918, 236], [958, 168], [1004, 254], [1096, 270], [992, 206], [1058, 194], [1128, 218], [1166, 178], [1040, 238], [944, 212], [1108, 172], [1078, 226]];

const STEPS = [
  { brush: "pencil", tab: "Sketch", size: 0.75, strokes: [
    { color: GRAPHITE, points: curve(PEAK), press: even(0.7), frames: 14 },
    { color: GRAPHITE, points: curve([[618, 344], [646, 360], [664, 338], [690, 372], [714, 342], [744, 368], [766, 340], [790, 358], [818, 344]]), press: even(0.6), frames: 6 },
    { color: GRAPHITE, points: ring(880, 268, 46), press: even(0.6), frames: 6 },
    { color: GRAPHITE, points: curve(CAT, true), press: even(0.7), frames: 12 },
    { color: GRAPHITE, points: curve(TAIL_EDGE), press: even(0.7), frames: 6 },
  ] },
  { brush: "wash", tab: "Paint", size: 2, strokes: [
    { color: PEACH, points: fill(() => 420, () => 1120, 250, 430, 60), press: even(0.8), frames: 19 },
    { color: PINK, points: fill(() => 440, () => 1080, 190, 230, 40), press: even(0.7), frames: 10 },
  ] },
  { brush: "watercolor", tab: "Paint", size: 1.25, strokes: [
    { color: CORAL, points: ring(880, 268, 25, 1.25), press: even(0.85), frames: 10 },
    { color: INDIGO, points: FUJI, press: even(0.75), frames: 35 },
    { color: TEAL, points: MEADOW, press: even(0.8), frames: 20 },
  ] },
  { brush: "gouache", tab: "Paint", size: 1, strokes: [
    { color: WHITE, points: curve([[464, 488], [474, 508], [518, 508], [526, 488], [520, 516], [470, 520], [474, 546], [520, 546], [530, 574], [462, 572], [456, 600], [536, 602], [536, 628], [458, 626], [476, 648], [520, 648]]), press: even(0.7), frames: 16 },
    { color: WHITE, points: curve(TAIL), press: even(0.45), frames: 6 },
  ] },
  { brush: "brush-pen", tab: "Ink", size: 1.25, strokes: [
    { color: INK, points: curve(CAT.slice(5).concat(CAT.slice(0, 6))), press: (t) => 0.17 + 0.08 * Math.sin(t * 19), frames: 17 },
    { color: INK, points: curve(TAIL_EDGE), press: (t) => 0.17 + 0.07 * Math.sin(t * 9), frames: 10 },
    ...[[404, 700, 58], [416, 702, 40], [660, 704, 46], [674, 706, 66], [688, 704, 40], [880, 702, 60], [894, 704, 42], [1030, 694, 50], [1042, 696, 34]].map(([x, y, h], i) => ({ color: TEAL, points: curve([[x, y], [x + 3 - i, y - h * 0.6], [x + 12 - i * 3, y - h]]), press: thinOut(0.3), frames: 2 })),
    { color: INK, points: curve(BRANCH), press: thinOut(1), frames: 10 },
    ...TWIGS.map((t) => ({ color: INK, points: curve(t), press: thinOut(0.5), frames: 4 })),
  ] },
  { brush: "splatter", tab: "Effects", size: 1.25, strokes: [
    ...BLOOMS.map(([x, y], i) => ({ color: PINK, points: curve([[x - 9 - (i % 3) * 3, y + 4], [x + 2, y - 5 - (i % 4) * 2], [x + 9 + (i % 5), y + 5]]), press: even(0.65 + (i % 3) * 0.15), frames: 2 })),
    { color: PINK, points: curve([[1000, 330], [930, 400], [840, 640], [770, 660]], false, 9), press: even(0.12), frames: 9 },
  ] },
];
for (const step of STEPS) for (const s of step.strokes) s.points = s.points.map(([x, y]) => [x + 40, y + 25]);
module.exports = { COLORS, STEPS };
