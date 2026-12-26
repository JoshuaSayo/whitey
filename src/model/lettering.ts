import { cleanOwn, ownRoom, type Room } from "./own-balloon";
import { isHidden, type Item, type Letter, type LetterKind, type TextItem, type Vec } from "./types";

export const styles: Record<LetterKind, string> = {
  speech: "Dialogue",
  rounded: "Rounded",
  double: "Double",
  thought: "Thought",
  fluffy: "Fluffy",
  flash: "Flash",
  shout: "Shout",
  scream: "Scream",
  impact: "Impact",
  whisper: "Whisper",
  shaky: "Shaky",
  sad: "Sad",
  phone: "Phone",
  message: "Message",
  system: "System",
  dark: "Dark",
  glow: "Glow",
  heart: "Heart",
  narration: "Narration",
  ribbon: "Ribbon",
  effect: "Sound effect",
  own: "Your own",
};
export type Balloon = TextItem & { letter: Letter };
export function lettered(i?: Item): i is Balloon {
  return i?.type === "text" && !!i.letter;
}
const TAILLESS = new Set<LetterKind>(["narration", "ribbon", "flash", "message", "system", "glow", "effect"]);
export const hasTail = (l: Letter) => !TAILLESS.has(l.kind);
/** Colors a balloon starts with, where they aren't dark on white. */
const COLORS: Partial<Record<LetterKind, { paper: string; edge: string; ink?: string }>> = {
  heart: { paper: "#ffe4ec", edge: "#c8446f" },
  ribbon: { paper: "#ffe08a", edge: "#28233b" },
  sad: { paper: "#e9eef6", edge: "#56627d" },
  message: { paper: "#cfe5ff", edge: "#6a93c4" },
  system: { paper: "#12264a", edge: "#5cc8ff", ink: "#eaf7ff" },
  dark: { paper: "#17131f", edge: "#6d3fa0", ink: "#ffffff" },
  glow: { paper: "#ffe9a8", edge: "#ffb84d" },
  effect: { paper: "#759fbc", edge: "#ffffff" },
};
const INK = "#282339";
/** The color of the words in a new balloon. */
export const inkFor = (kind: LetterKind) => COLORS[kind]?.ink ?? INK;
export function lettering(kind: LetterKind = "speech"): Letter {
  const sfx = kind === "effect";
  return {
    kind,
    tx: 0.22,
    ty: 1.32,
    paper: COLORS[kind]?.paper ?? "#ffffff",
    edge: COLORS[kind]?.edge ?? "#28233b",
    padding: kind === "system" ? 45 : 18,
    border: sfx || kind === "scream" ? 5 : kind === "message" ? 0 : 3,
    opacity: 100,
    shadow: sfx ? "#8198ad" : "#5834a9",
    offset: 0,
    curve: sfx ? 12 : 0,
    stretch: sfx ? 112 : 100,
    gradient: sfx,
    rays: sfx ? "wind" : kind === "impact" ? "burst" : "none",
  };
}

export const soundLooks = {
  wind: { label: "Breeze", sample: "whoosh", color: "#20385b", paper: "#759fbc", curve: 12, stretch: 112, tilt: -13 },
  pulse: { label: "Heartbeat", sample: "ba-dump", color: "#883757", paper: "#ed9aa7", curve: 5, stretch: 96, tilt: -6 },
  slash: { label: "Strike", sample: "SHHK", color: "#141328", paper: "#57547e", curve: 0, stretch: 88, tilt: -24 },
} as const;
export type SoundLook = keyof typeof soundLooks;
export function soundFor(text: string): SoundLook {
  if (/^(?:ba[ -]?du[mn]p|thump|lub[ -]?dub|heartbeat|두근)/i.test(text.trim())) return "pulse";
  if (/^(?:crash|thud|shhk|slash|crack|clash|smash|snap|퍽|쾅)/i.test(text.trim())) return "slash";
  return "wind";
}
export function soundStyle(look: SoundLook) {
  const s = soundLooks[look];
  return { ...lettering("effect"), rays: look, paper: s.paper, curve: s.curve, stretch: s.stretch };
}

export function readLetter(raw: any): Letter | undefined {
  if (!raw || typeof raw.kind !== "string" || !Object.hasOwn(styles, raw.kind)) return;
  const own = raw.kind === "own" ? cleanOwn(raw.own) : undefined;
  // Without its form a drawn balloon is an ordinary one. Its words matter most.
  const l = lettering(raw.kind === "own" && !own ? "speech" : raw.kind);
  if (own) l.own = own;
  for (const key of ["paper", "edge", "shadow"] as const)
    if (typeof raw[key] === "string" && /^#[0-9a-f]{6}$/i.test(raw[key])) l[key] = raw[key];
  const ranges = {
    tx: [-12, 13],
    ty: [-12, 13],
    padding: [0, 80],
    border: [0, 30],
    opacity: [0, 100],
    offset: [0, 30],
    curve: [-60, 60],
    stretch: [50, 200],
  };
  for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
    if (Number.isFinite(raw[key])) l[key] = Math.min(ranges[key][1], Math.max(ranges[key][0], raw[key]));
  }
  if (
    raw.rays === "wind" ||
    raw.rays === "pulse" ||
    raw.rays === "slash" ||
    raw.rays === "none" ||
    raw.rays === "speed" ||
    raw.rays === "burst"
  )
    l.rays = raw.rays;
  if (typeof raw.gradient === "boolean") l.gradient = raw.gradient;
  for (const key of ["join", "cue"] as const)
    if (typeof raw[key] === "string" && raw[key] && raw[key].length <= 160) l[key] = raw[key];
  return l;
}

export function tailTip(t: Balloon): Vec {
  const a = t.rot || 0,
    x = (t.letter.tx - 0.5) * t.w,
    y = (t.letter.ty - 0.5) * t.h;
  return { x: t.x + t.w / 2 + Math.cos(a) * x - Math.sin(a) * y, y: t.y + t.h / 2 + Math.sin(a) * x + Math.cos(a) * y };
}
export function pointAt(t: Balloon, p: Vec): Balloon {
  const a = t.rot || 0,
    x = p.x - t.x - t.w / 2,
    y = p.y - t.y - t.h / 2;
  const clamp = (v: number) => Math.max(-12, Math.min(13, v));
  return {
    ...t,
    letter: {
      ...t.letter,
      join: undefined,
      tx: clamp(0.5 + (x * Math.cos(a) + y * Math.sin(a)) / t.w),
      ty: clamp(0.5 + (-x * Math.sin(a) + y * Math.cos(a)) / t.h),
    },
  };
}
/** Resolve linked tips at the other balloon's edge. No recursive constraints or item mutation. */
export function linkBalloons(items: readonly Item[]): readonly Item[] {
  if (!items.some((i) => lettered(i) && i.letter.join)) return items;
  const map = new Map(items.filter(lettered).map((i) => [i.id, i]));
  let changed = false;
  const out = items.map((t) => {
    if (!lettered(t) || !t.letter.join) return t;
    const dest = map.get(t.letter.join);
    if (!dest || dest === t || dest.panelId !== t.panelId || dest.letter.kind === "effect" || !hasTail(t.letter)) {
      changed = true;
      return { ...t, letter: { ...t.letter, join: undefined } };
    }
    const x = dest.x + dest.w / 2,
      y = dest.y + dest.h / 2,
      dx = t.x + t.w / 2 - x,
      dy = t.y + t.h / 2 - y;
    const a = dest.rot ?? 0,
      scale =
        0.47 /
        Math.max(
          1,
          Math.hypot((dx * Math.cos(a) + dy * Math.sin(a)) / dest.w, (-dx * Math.sin(a) + dy * Math.cos(a)) / dest.h),
        );
    const { tx, ty } = isHidden(dest) ? { tx: 0.5, ty: 0.5 } : pointAt(t, { x: x + dx * scale, y: y + dy * scale }).letter;
    if (t.letter.tx === tx && t.letter.ty === ty) return t;
    changed = true;
    return { ...t, letter: { ...t.letter, tx, ty } };
  });
  return changed ? out : items;
}

/** Padding is stored in hundredths of an em, so it scales with the text. */
export function margin(t: Balloon) {
  const l = t.letter;
  return t.fontSize * (l.padding / 100 + l.border / 100 + l.offset / 100 + (l.kind === "effect" ? 0.12 : 0));
}
/** How much of the box's width and height the words may use, so they stay inside the outline. */
const AREA: Record<LetterKind, number> = {
  speech: 0.72, rounded: 0.88, double: 0.45, thought: 0.72, fluffy: 0.66, flash: 0.55, shout: 0.61, scream: 0.46,
  impact: 0.61, whisper: 0.72, shaky: 0.66, sad: 0.64, phone: 0.8, message: 0.9, system: 1, dark: 0.6, glow: 0.62,
  heart: 0.56, narration: 1, ribbon: 0.74, effect: 1, own: 1,
};
export const areaFactor = (kind: LetterKind) => AREA[kind];
/** How far above the middle the words sit, in half heights: a heart and a ribbon have their room higher up. */
export const wordLift = (kind: LetterKind) => (kind === "ribbon" ? 0.19 : kind === "heart" ? 0.12 : 0);

/** Where the words go in the balloon's box, in parts of it. A drawn balloon has room of its own. */
export function wordRoom(l: Letter): Room {
  return (l.own && ownRoom(l.own)) || { x: 0, y: -wordLift(l.kind) / 2, w: areaFactor(l.kind), h: areaFactor(l.kind) };
}

/** How far a system window shines past its box, in ems. */
export const GLOW = 0.45;
/** The two round halves of a double balloon: `x`, `y` from the middle to a half's own middle, and its radii. */
export const HALVES = { x: 0.36, y: 0.42, rx: 0.64, ry: 0.58 } as const;
/** From inside an ellipse at (x, y) to its edge along a direction. */
function ellipseEdge(x: number, y: number, dx: number, dy: number): number {
  const ux = dx / HALVES.rx, uy = dy / HALVES.ry, px = x / HALVES.rx, py = y / HALVES.ry;
  const a = ux * ux + uy * uy, b = ux * px + uy * py;
  return (b + Math.sqrt(b * b - a * (px * px + py * py - 1))) / a;
}

/** A heart's edge along one direction: (x² + y² - 1)³ = x²y³, stretched to fill the box. */
function heartEdge(a: number): number {
  const c = Math.cos(a) * 1.139, s = -Math.sin(a) * 1.118;
  let near = 0, far = 2;
  for (let i = 0; i < 22; i++) {
    const r = (near + far) / 2, x = r * c, y = r * s + 0.118;
    if ((x * x + y * y - 1) ** 3 > x * x * y ** 3) far = r;
    else near = r;
  }
  return near;
}

/**
 * How far a balloon's edge is from its middle in direction `a` (radians, down is positive),
 * where 1 is the ellipse that fills the box. Narration, ribbons, messages, system windows and shouts draw their own.
 */
export function balloonEdge(kind: LetterKind, a: number): number {
  const x = Math.abs(Math.cos(a)), y = Math.abs(Math.sin(a));
  switch (kind) {
    case "rounded": return (x ** 5 + y ** 5) ** -0.2;
    case "phone": return 1 / Math.max(x, y, (x + y) / 1.7);
    case "shaky": return 0.93 + 0.045 * Math.sin(9 * a + 0.6) + 0.02 * Math.sin(16 * a);
    case "double": {
      const c = Math.cos(a), s = Math.sin(a);
      return Math.max(ellipseEdge(-HALVES.x, -HALVES.y, c, s), ellipseEdge(HALVES.x, HALVES.y, c, s));
    }
    case "fluffy": return 0.82 + 0.18 * Math.sqrt(Math.abs(Math.sin(3.5 * (a + 0.16 * Math.sin(2 * a + 1)))));
    case "scream": return 1 - (0.36 + 0.06 * Math.sin(5 * a)) * Math.sqrt(Math.abs(Math.sin(7 * (a + 0.09 * Math.sin(3 * a)))));
    // Sinks in at the top and hangs down in drops.
    case "sad": return 0.9 - 0.1 * Math.exp(-(((a + Math.PI / 2) / 0.45) ** 2)) + 0.1 * Math.max(0, Math.sin(a)) * Math.cos(9 * (a - Math.PI / 2));
    case "dark": return 0.88 + 0.07 * Math.sin(11 * a + 0.8 * Math.sin(3 * a)) + 0.05 * Math.sin(23 * a + 1);
    case "heart": return heartEdge(a);
    case "thought": return 0.925 + 0.074 * Math.cos(12 * a);
    case "flash": return 0.8;
    default: return 1;
  }
}
export function insideWidth(t: Balloon) {
  return Math.max(
    1,
    (t.w * wordRoom(t.letter).w - 2 * margin(t)) / (t.letter.kind === "effect" ? t.letter.stretch / 100 : 1),
  );
}
export function letterHeight(t: Balloon, linesHeight: number) {
  const l = t.letter;
  // Each half holds half of the lines, and one of them the odd line.
  if (l.kind === "double") return (linesHeight / 2 + t.fontSize * 0.65 + margin(t) * 2) / 0.38;
  const h =
    (linesHeight + margin(t) * 2 + (l.kind === "effect" ? (Math.abs(l.curve) * t.fontSize) / 100 : 0)) / wordRoom(l).h;
  // A drawn balloon keeps its form until the words need more.
  if (l.own) return Math.max(h, t.w * l.own.tall);
  // A long line would press a heart flat.
  return l.kind === "heart" ? Math.max(h, t.w * 0.72) : h;
}

export interface Cue {
  speaker: string;
  kind: LetterKind;
  text: string;
  id: string;
}
/** Only in brackets, as in "Yuna (phone): Hi". A character may be called Flash or Ribbon. */
const looks: Record<string, LetterKind> = {
  rounded: "rounded",
  shaky: "shaky",
  phone: "phone",
  radio: "phone",
  heart: "heart",
  love: "heart",
  flash: "flash",
  ribbon: "ribbon",
  double: "double",
  fluffy: "fluffy",
  happy: "fluffy",
  scream: "scream",
  sad: "sad",
  weak: "sad",
  message: "message",
  text: "message",
  system: "system",
  status: "system",
  dark: "dark",
  monster: "dark",
  glow: "glow",
};
const tags: Record<string, LetterKind> = {
  dialogue: "speech",
  speech: "speech",
  thought: "thought",
  shout: "shout",
  whisper: "whisper",
  narration: "narration",
  impact: "impact",
  sfx: "effect",
  effect: "effect",
};
/** Stable per matching line including repeats. Reordering doesn't duplicate a placement. */
export function parseScript(source: string): Cue[] {
  const lines: Cue[] = [];
  const seen = new Map<string, number>();
  for (const row of source.split(/\r?\n/)) {
    const s = row.trim();
    if (!s) continue;
    const m = /^([^:：]{1,64})[:：]\s*(.+)$/.exec(s);
    const tag = /\(([^()]+)\)$/.exec(m?.[1] ?? "");
    const label = (m?.[1] ?? "").slice(0, tag?.index).trim();
    const role = tag?.[1] ?? label;
    const known = tag ? { ...tags, ...looks } : tags;
    const kind = Object.hasOwn(known, role.toLowerCase()) ? known[role.toLowerCase()] : m ? "speech" : "narration";
    const text = m?.[2] ?? s;
    const speaker = !tag && Object.hasOwn(tags, label.toLowerCase()) ? "" : label;
    let hash = 2166136261;
    for (let i = 0; i < s.length; i++) hash = Math.imul(hash ^ s.charCodeAt(i), 16777619);
    const key = (hash >>> 0).toString(36),
      n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    lines.push({ kind, text, speaker, id: key + "-" + n });
  }
  return lines;
}
