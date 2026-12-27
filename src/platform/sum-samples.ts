import { POINTS, packShape, unpackShape, type Sample } from "../model/sum-match";

// How she writes numbers and signs, learned from the sums and table numbers she accepted. Kept on this device only.

const KEY = "whitey.sums";
/** The newest ones per sign: enough for a few ways to write it. */
const PER_SIGN = 6;

export const sumSamples = {
  load(): Sample[] {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      if (!Array.isArray(saved)) return [];
      return saved.flatMap((s) => typeof s?.sign === "string" && s.sign.length === 1 && Array.isArray(s.shape) && s.shape.length === POINTS * 2 &&
        s.shape.every((v: unknown) => typeof v === "number" && Math.abs(v) <= 127) ? [{ sign: s.sign, shape: unpackShape(s.shape), own: true as const }] : []);
    } catch {
      return [];
    }
  },
  /** Keep these with the ones from before. */
  add(more: readonly Sample[]): void {
    const seen = new Map<string, number>();
    const kept = [...more, ...sumSamples.load()].filter((s) => {
      const n = (seen.get(s.sign) ?? 0) + 1;
      seen.set(s.sign, n);
      return n <= PER_SIGN;
    });
    try {
      localStorage.setItem(KEY, JSON.stringify(kept.map((s) => ({ sign: s.sign, shape: packShape(s.shape) }))));
    } catch { /* Without room she only has to correct more often. */ }
  },
  forget(): void {
    localStorage.removeItem(KEY);
  },
};
