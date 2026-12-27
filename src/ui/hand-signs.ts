import type { FontStore } from "../editor/fonts";
import type { Handwriting } from "../model/handwriting";
import { madeSigns, shapeOf, unpackSamples, type Path, type Sample } from "../model/sum-match";
import { sumSamples } from "../platform/sum-samples";

/** The signs of a handwriting font that a sum can have. */
const FROM_FONT: Record<string, string> = { "+": "+", "-": "-", "×": "×", "/": "/", "=": "=", "(": "(", ")": ")" };
for (const d of "0123456789") FROM_FONT[d] = d;

/** The samples that sums and numbers in tables are read with. Both learn from what she accepts. */
export class HandSigns {
  private samples: Promise<Sample[]> | null = null;
  private readonly fromFonts = new WeakMap<Handwriting, Sample[]>();

  constructor(private readonly fonts: () => FontStore) {}

  /** Whitey's samples of other people's writing. */
  private load(): Promise<Sample[]> {
    this.samples ??= import("../assets/sums/samples.json").then((file) => [...unpackSamples(file.default), ...madeSigns()]);
    this.samples.catch(() => { this.samples = null; });
    return this.samples;
  }

  /** Load them ahead of time. */
  prepare(): void {
    void this.load();
  }

  async all(): Promise<Sample[]> {
    const samples = await this.load();
    return [...sumSamples.load(), ...this.written(), ...samples];
  }

  /** How she writes, from her handwriting fonts. */
  private written(): Sample[] {
    const fonts = this.fonts();
    return fonts.library.filter((f) => f.hand).flatMap((f) => {
      const hand = fonts.handOf({ font: f.file });
      if (!hand) return [];
      let list = this.fromFonts.get(hand);
      if (!list) {
        list = Object.entries(FROM_FONT).flatMap(([ch, sign]) => (hand.chars.get(ch) ?? []).map((version) =>
          ({ sign, own: true as const, shape: shapeOf(version.map((s) => s.points.filter((_v, i) => i % 3 !== 2))) })));
        this.fromFonts.set(hand, list);
      }
      return list;
    });
  }

  /** Remember which strokes were which sign. A dot and a ÷ are read by rules. */
  learn(paths: readonly Path[], signs: readonly { sign: string; strokes: readonly number[] }[]): void {
    sumSamples.add(signs.filter((s) => s.sign !== "." && s.sign !== "÷")
      .map((s) => ({ sign: s.sign, own: true as const, shape: shapeOf(s.strokes.map((i) => paths[i])) })));
  }
}
