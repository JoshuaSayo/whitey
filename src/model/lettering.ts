import { isHidden, type Item, type Letter, type LetterKind, type TextItem, type Vec } from "./types";

export const styles: Record<LetterKind, string> = {
  speech: "Dialogue",
  thought: "Thought",
  shout: "Shout",
  whisper: "Whisper",
  narration: "Narration",
  impact: "Impact",
  effect: "Sound effect",
};
export type Balloon = TextItem & { letter: Letter };
export function lettered(i?: Item): i is Balloon {
  return i?.type === "text" && !!i.letter;
}
export const hasTail = (l: Letter) => l.kind !== "narration" && l.kind !== "effect";
export function lettering(kind: LetterKind = "speech"): Letter {
  const sfx = kind === "effect";
  return {
    kind,
    tx: 0.22,
    ty: 1.32,
    paper: sfx ? "#759fbc" : "#ffffff",
    edge: sfx ? "#ffffff" : "#28233b",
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
export function areaFactor(kind: LetterKind) {
  return kind === "narration" || kind === "effect" ? 1 : kind === "impact" || kind === "shout" ? 0.61 : 0.72;
}
export function insideWidth(t: Balloon) {
  return Math.max(
    1,
    (t.w * areaFactor(t.letter.kind) - 2 * margin(t)) / (t.letter.kind === "effect" ? t.letter.stretch / 100 : 1),
  );
}
export function letterHeight(t: Balloon, linesHeight: number) {
  const l = t.letter;
  return (
    (linesHeight + margin(t) * 2 + (l.kind === "effect" ? (Math.abs(l.curve) * t.fontSize) / 100 : 0)) / areaFactor(l.kind)
  );
}

export interface Cue {
  speaker: string;
  kind: LetterKind;
  text: string;
  id: string;
}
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
    const kind = Object.hasOwn(tags, role.toLowerCase()) ? tags[role.toLowerCase()] : m ? "speech" : "narration";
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
