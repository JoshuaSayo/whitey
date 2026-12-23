// The storyboard in the Brushes video: a day out with Whitey, in four frames, using 23 of the brushes.
// Every mark is an ordinary pen stroke. Points are in the frame's own 870 x 600 space.
// A step is one brush: `press` is the pen pressure from 0 to 1 along the stroke, and `frames` how long
// the stroke takes in the video at 30 fps. SIZES are the picker's Size slider for each brush.
const INK = "#2f2a3d", INDIGO = "#6277bd", TEAL = "#3f8f8c", CORAL = "#ee7650", PINK = "#ee86a8", GOLD = "#f5b04f", WHITE = "#fffdf8", GRAPHITE = "#8d8897";
const COLORS = [INK, INDIGO, TEAL, CORAL, PINK, GOLD, WHITE, GRAPHITE];
const FRAME = { w: 870, h: 600, gap: 50 };
const SIZES = {
  graphite: 0.75, "soft-graphite": 0.5, charcoal: 1.25, pastel: 1.5, crayon: 1,
  "brush-pen": 1.25, calligraphy: 0.75, "rough-ink": 1.5, "comic-ink": 0.75, halftone: 2.5,
  marker: 2, watercolor: 1.25, wash: 2, gouache: 1, oil: 1.25,
  airbrush: 4, spray: 2.5, splatter: 1.25, glow: 0.75, stars: 1,
  clouds: 1, leaves: 1.25, grass: 1.25,
};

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
/** Straight lines with softly turned corners. */
const lines = (pts, r = 14) => curve(pts.flatMap((p, i) => {
  if (!i || i === pts.length - 1) return [p];
  return [pts[i - 1], pts[i + 1]].map((q) => {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.min(0.45, r / d);
    return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  });
}), false, 6);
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
const ring = (x, y, r, turns = 1, squash = 1) => curve(Array.from({ length: Math.round(10 * turns) + 1 }, (_, i) => {
  const a = -1.9 + (i / 10) * Math.PI * 2;
  return [x + Math.cos(a) * r, y + Math.sin(a) * r * squash];
}), false, 3);
const spiral = (x, y, r, turns) => curve(Array.from({ length: turns * 10 + 1 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2, q = r * (1 - i / (turns * 11));
  return [x + Math.cos(a) * q, y + Math.sin(a) * q];
}), false, 4);

/** Fewer points for a very wide brush, which hides them. */
const coarse = (pts, n) => pts.filter((_, i) => i % n === 0 || i === pts.length - 1);

const even = (p) => () => p;
const thinOut = (p) => (t) => p * (1 - 0.75 * t);
const wavy = (p, d, k) => (t) => p + d * Math.sin(t * k);
const s = (color, points, press, frames) => ({ color, points, press, frames });

// Whitey from behind, sitting. The base is at 0, 0 and the height is 198.
const CAT = [[-27, -4], [-55, -32], [-59, -78], [-43, -120], [-33, -140], [-43, -166], [-40, -198], [-21, -182], [0, -187], [21, -182], [40, -198], [43, -166], [33, -140], [45, -118], [61, -76], [55, -30], [27, -4], [0, 0]];
const COAT = [[-31, -180], [-21, -160], [23, -160], [31, -180], [25, -152], [-25, -148], [-21, -122], [25, -122], [35, -94], [-33, -96], [-39, -68], [41, -66], [41, -40], [-37, -42], [-19, -20], [25, -20]];
const TAIL = [[45, -18], [83, -16], [105, -38], [97, -64], [111, -80]];
const TAIL_EDGE = [[53, -32], [77, -30], [90, -43], [84, -66], [97, -88], [117, -94], [125, -80], [113, -66], [121, -36], [97, -6], [57, -2], [25, -6]];
const sit = (pts, x, y, k = 1) => pts.map(([a, b]) => [x + a * k, y + b * k]);
const catCoat = (x, y, k) => [
  s(WHITE, curve(sit(COAT, x, y - 6 * (1 - k), k * 0.55 + k * k * 0.45)), even(0.75 * k), 12),
  s(WHITE, curve(sit(TAIL, x, y, k)), even(0.4 * k ** 3), 5),
];
const catInk = (x, y, k, color = INK) => [
  s(color, curve(sit(CAT.slice(5).concat(CAT.slice(0, 6)), x, y, k)), wavy(0.17, 0.08, 19), 13),
  s(color, curve(sit(TAIL_EDGE, x, y, k)), wavy(0.17, 0.07, 9), 7),
];

// ----- 1. Setting off, with the Sketch brushes -----
const HEAD = [[-52, 34], [-58, 0], [-52, -26], [-54, -66], [-24, -46], [0, -49], [24, -46], [54, -66], [52, -26], [58, 0], [52, 34]];
const window_ = (x) => lines([[x + 20, 210], [x + 150, 210], [x + 150, 330], [x, 330], [x, 210], [x + 30, 210]], 20);
const MORNING = [
  { brush: "crayon", tab: "Sketch", strokes: [
    s(GOLD, spiral(150, 116, 52, 3), even(0.8), 9),
    s(TEAL, curve([[-10, 178], [70, 140], [170, 172], [270, 98], [380, 158], [500, 84], [640, 160], [760, 110], [880, 150], [880, 176], [760, 138], [640, 184], [500, 110], [380, 182], [270, 126], [170, 192], [60, 170], [-10, 196]]), even(0.8), 14),
  ] },
  { brush: "graphite", tab: "Sketch", strokes: [
    s(INK, lines([[890, 178], [250, 178], [120, 250], [72, 400], [96, 446], [890, 446]], 46), even(0.75), 12),
    ...[250, 440, 630].map((x) => s(INK, window_(x), even(0.65), 5)),
    s(INK, lines([[214, 214], [150, 262], [128, 330], [214, 330], [214, 220]], 16), even(0.65), 4),
    s(INK, curve(sit(HEAD, 515, 296)), even(0.8), 7),
    s(INK, ring(494, 290, 3.5, 1.2), even(0.9), 2), s(INK, ring(536, 290, 3.5, 1.2), even(0.9), 2),
    s(INK, curve([[502, 304], [508, 311], [515, 304], [522, 311], [528, 304]]), even(0.7), 3),
  ] },
  { brush: "pastel", tab: "Sketch", strokes: [
    s(CORAL, curve([[112, 372], [400, 369], [890, 372]]), even(0.85), 9),
    s(PINK, curve([[108, 418], [400, 415], [890, 418]]), even(0.6), 8),
  ] },
  { brush: "soft-graphite", tab: "Sketch", strokes: [
    s(GRAPHITE, curve([[-10, 498], [300, 494], [890, 498]]), even(0.9), 6),
    s(GRAPHITE, curve([[-10, 540], [300, 544], [890, 540]]), even(0.9), 6),
    ...[210, 330, 690, 810].map((x) => s(INK, ring(x, 466, 20, 1.15), even(0.9), 3)),
  ] },
  { brush: "charcoal", tab: "Sketch", strokes: [
    s(GRAPHITE, fill(() => -10, () => 890, 576, 600, 22), even(0.8), 9),
  ] },
];

// ----- 2. Caught in the rain, with the Ink brushes and halftone -----
const LETTERS = { // "plip", one pen line per letter
  p: [[32, 158], [95, 252], [126, 315], [95, 189], [-95, -378], [95, 189], [126, 252], [189, 284], [252, 284], [315, 252], [346, 189], [346, 126], [315, 63], [284, 32], [220, 0], [252, 0], [346, 32], [410, 63], [504, 158]],
  l: [[32, 158], [95, 252], [189, 410], [220, 472], [252, 567], [252, 630], [220, 662], [158, 630], [126, 567], [95, 441], [63, 220], [63, 32], [95, 0], [126, 0], [189, 32], [220, 63], [284, 158]],
  i: [[32, 158], [95, 284], [32, 95], [32, 32], [63, 0], [95, 0], [158, 32], [189, 63], [252, 158]],
};
const word = (x, y, k) => ["p", "l", "i", "p"].map((c, n) => {
  const from = x + [0, 472, 724, 944][n] * k;
  return s(CORAL, curve(LETTERS[c].map(([a, b]) => [from + a * k, y - b * k]), false, 4), even(0.9), 4);
});
const dot = (x, y) => s(CORAL, curve([[x, y], [x + 3, y - 2]]), even(0.9), 1);
const RAIN = [
  { brush: "halftone", tab: "Effects", strokes: [
    s(INDIGO, curve([[-20, 40], [450, 54], [900, 30], [900, 130], [450, 150], [-20, 136]], false, 9), even(0.8), 16),
  ] },
  { brush: "brush-pen", tab: "Ink", strokes: [
    s(INK, curve([[300, 330], [330, 216], [440, 150], [560, 152], [664, 222], [692, 332]]), wavy(0.45, 0.25, 6), 9),
    s(INK, curve([[300, 330], [350, 304], [398, 334], [448, 306], [496, 334], [546, 306], [596, 334], [644, 306], [692, 332]]), wavy(0.3, 0.1, 25), 9),
    s(INK, curve([[496, 330], [497, 420], [496, 520]]), even(0.3), 5),
    s(INK, curve([[496, 152], [444, 220], [398, 330]]), thinOut(0.25), 4), s(INK, curve([[496, 152], [548, 220], [596, 330]]), thinOut(0.25), 4),
    ...catInk(424, 536, 0.86),
  ] },
  { brush: "rough-ink", tab: "Ink", strokes: [
    s(INK, curve([[-10, 566], [300, 556], [890, 564]]), even(0.8), 7),
    s(INDIGO, curve([[60, 588], [420, 594], [840, 586]]), even(0.8), 6),
  ] },
  { brush: "comic-ink", tab: "Ink", strokes: [[70, 210], [150, 330], [232, 214], [40, 410], [246, 430], [130, 470], [742, 214], [820, 300], [716, 420], [800, 440], [850, 180], [590, 60], [380, 50], [200, 90], [700, 70]]
    .map(([x, y]) => s(INK, curve([[x, y], [x - 9, y + 34], [x - 18, y + 70]]), thinOut(0.8), 1)) },
  { brush: "calligraphy", tab: "Ink", strokes: [...word(690, 400, 0.105), dot(784, 352)] },
];

// ----- 3. Sunset, with the Paint brushes -----
const slope = (side) => (y) => {
  const line = side < 0 ? [[132, 362], [182, 330], [284, 256], [372, 160], [436, 42]] : [[132, 452], [186, 486], [288, 562], [376, 660], [436, 786]];
  let i = 0;
  while (i < line.length - 2 && y > line[i + 1][0]) i++;
  const [[y0, x0], [y1, x1]] = [line[i], line[i + 1]];
  return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0) - side * (22 + (y - 132) * 0.07);
};
/** Paint around the edge first, then fill the middle, all in one stroke. */
const FUJI = [...curve([[480, 250], [454, 236], [432, 258], [404, 236], [380, 262], [354, 234], [330, 248], [288, 290], [186, 378], [100, 422], [250, 426], [410, 428], [570, 426], [730, 422], [634, 378], [532, 290], [490, 254]]),
  ...fill((y) => slope(-1)(y) + 18, (y) => slope(1)(y) - 18, 274, 410, 26)];
const SUNSET = [
  { brush: "wash", tab: "Paint", strokes: [
    s(GOLD, fill(() => -20, () => 890, 180, 400, 74), even(0.8), 14),
    s(PINK, fill(() => -20, () => 890, 30, 100, 66), even(0.8), 9),
  ] },
  { brush: "oil", tab: "Paint", strokes: [s(CORAL, [...ring(610, 140, 38, 1.1), ...spiral(610, 140, 26, 2)], even(0.8), 11)] },
  { brush: "watercolor", tab: "Paint", strokes: [s(INDIGO, FUJI, even(0.75), 24)] },
  { brush: "clouds", tab: "Comic", strokes: [
    s(WHITE, curve([[40, 250], [130, 236], [230, 252]]), even(0.8), 7),
    s(WHITE, curve([[660, 286], [750, 270], [850, 284]]), even(0.7), 6),
  ] },
  { brush: "marker", tab: "Paint", strokes: [s(TEAL, fill(() => -20, () => 890, 462, 600, 34), even(0.9), 14)] },
  { brush: "gouache", tab: "Paint", strokes: [
    s(WHITE, curve([[346, 236], [378, 178], [402, 146], [436, 146], [464, 180], [492, 234], [466, 220], [444, 238], [418, 216], [392, 238], [374, 216], [400, 182], [440, 182], [420, 200], [420, 168]]), even(0.6), 8),
    ...catCoat(185, 560, 1),
  ] },
  { brush: "brush-pen", tab: "Ink", strokes: catInk(185, 560, 1) },
  { brush: "leaves", tab: "Comic", strokes: [
    s(TEAL, curve([[10, 20], [130, 36], [260, 24], [350, 44]]), even(0.9), 8),
    s(TEAL, curve([[10, 60], [70, 84], [130, 78]]), even(0.8), 4),
  ] },
];

// ----- 4. Under the stars, with the Effects brushes -----
const NIGHT = [
  { brush: "airbrush", tab: "Effects", strokes: [
    s(INK, coarse(fill(() => -50, () => 402, 0, 600, 40), 4), even(1), 13),
    s(INK, coarse(fill(() => 468, () => 920, 0, 600, 40), 4), even(1), 13),
    s(INDIGO, curve([[-40, 520], [430, 470], [910, 530]], false, 12), even(0.7), 7),
  ] },
  { brush: "spray", tab: "Effects", strokes: [
    s(PINK, curve([[-10, 330], [200, 220], [430, 180], [640, 90], [880, 40]]), even(0.8), 10),
    s(INDIGO, curve([[-10, 260], [220, 160], [450, 120], [680, 40]]), even(0.9), 8),
  ] },
  { brush: "stars", tab: "Effects", strokes: [
    s(GOLD, curve([[40, 90], [180, 60], [330, 100], [450, 50], [560, 130], [700, 190], [840, 150]]), even(0.6), 11),
  ] },
  { brush: "glow", tab: "Effects", strokes: [
    s(GOLD, curve([[770, 60], [722, 92], [716, 150], [758, 192], [812, 186], [772, 166], [754, 124], [770, 60]]), even(0.8), 9),
    s(PINK, curve(sit(CAT, 470, 330, 0.95), true), even(0.7), 14),
    s(PINK, curve(sit(TAIL, 470, 330, 0.95)), even(0.7), 6),
  ] },
  { brush: "splatter", tab: "Effects", strokes: [
    s(WHITE, curve([[60, 180], [200, 330], [330, 260], [610, 340], [820, 300]], false, 9), even(0.16), 8),
  ] },
  { brush: "gouache", tab: "Paint", strokes: [
    s(TEAL, fill(() => -20, () => 890, 540, 610, 26), even(0.9), 11),
    ...catCoat(180, 556, 0.8),
  ] },
  { brush: "brush-pen", tab: "Ink", strokes: catInk(180, 556, 0.8) },
  { brush: "grass", tab: "Comic", strokes: [s(TEAL, curve([[10, 580], [240, 588], [480, 576], [700, 584], [860, 578]]), even(0.9), 10)] },
];

const SCENES = [MORNING, RAIN, SUNSET, NIGHT];
// A frame keeps the paint of a stroke that starts inside it, so begin each one there.
for (const { points } of SCENES.flat().flatMap((step) => step.strokes))
  points[0] = [Math.max(8, Math.min(FRAME.w - 8, points[0][0])), Math.max(8, Math.min(FRAME.h - 8, points[0][1]))];
module.exports = { COLORS, FRAME, SIZES, SCENES };
