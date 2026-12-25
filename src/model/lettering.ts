import { isHidden, type Item, type Letter, type LetterKind, type TextItem, type Vec } from "./types";

export const styles: Record<LetterKind, string> = {
  speech: "Dialogue",
  rounded: "Rounded",
  thought: "Thought",
  shout: "Shout",
  whisper: "Whisper",
  shaky: "Shaky",
  phone: "Phone",
  heart: "Heart",
  flash: "Flash",
  narration: "Narration",
  ribbon: "Ribbon",
  impact: "Impact",
  effect: "Sound effect",
};
export type Balloon = TextItem & { letter: Letter };
export function lettered(i?: Item): i is Balloon {
  return i?.type === "text" && !!i.letter;
}
const TAILLESS = new Set<LetterKind>(["narration", "ribbon", "flash", "effect"]);
export const hasTail = (l: Letter) => !TAILLESS.has(l.kind);
export function lettering(kind: LetterKind = "speech"): Letter {
  const sfx = kind === "effect";
  return {
    kind,
    tx: 0.22,
    ty: 1.32,
    paper: sfx ? "#759fbc" : kind === "heart" ? "#ffe4ec" : kind === "ribbon" ? "#ffe08a" : "#ffffff",
    edge: sfx ? "#ffffff" : kind === "heart" ? "#c8446f" : "#28233b",
    padding: 18,
    border: sfx ? 5 : 3,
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
  const l = lettering(raw.kind);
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
  speech: 0.72, rounded: 0.88, thought: 0.72, shout: 0.61, whisper: 0.72, shaky: 0.66, phone: 0.8,
  heart: 0.56, flash: 0.55, narration: 1, ribbon: 0.74, impact: 0.61, effect: 1,
};
export const areaFactor = (kind: LetterKind) => AREA[kind];
/** How far above the middle the words sit, in half heights: a heart and a ribbon have their room higher up. */
export const wordLift = (kind: LetterKind) => (kind === "ribbon" ? 0.19 : kind === "heart" ? 0.12 : 0);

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
 * where 1 is the ellipse that fills the box. Narration, ribbons and spiky balloons draw their own.
 */
export function balloonEdge(kind: LetterKind, a: number): number {
  const x = Math.abs(Math.cos(a)), y = Math.abs(Math.sin(a));
  switch (kind) {
    case "rounded": return (x ** 5 + y ** 5) ** -0.2;
    case "phone": return 1 / Math.max(x, y, (x + y) / 1.7);
    case "shaky": return 0.93 + 0.045 * Math.sin(9 * a + 0.6) + 0.02 * Math.sin(16 * a);
    case "heart": return heartEdge(a);
    case "thought": return 0.925 + 0.074 * Math.cos(12 * a);
    case "flash": return 0.8;
    default: return 1;
  }
}
export function insideWidth(t: Balloon) {
  return Math.max(
    1,
    (t.w * areaFactor(t.letter.kind) - 2 * margin(t)) / (t.letter.kind === "effect" ? t.letter.stretch / 100 : 1),
  );
}
export function letterHeight(t: Balloon, linesHeight: number) {
  const l = t.letter;
  const h =
    (linesHeight + margin(t) * 2 + (l.kind === "effect" ? (Math.abs(l.curve) * t.fontSize) / 100 : 0)) / areaFactor(l.kind);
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
