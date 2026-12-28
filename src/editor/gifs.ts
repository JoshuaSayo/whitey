// Plays the GIFs on screen, one picture at a time (D141). The browser reads them away from
// the drawing, so a large GIF doesn't slow the pen down. Where it can't (ImageDecoder is
// missing in some Linux versions), GIFs show their first picture, as they always did.

interface Film {
  picture?: HTMLCanvasElement;
  /** The same picture in ordinary memory, on Windows. */
  apart?: HTMLCanvasElement;
  decoder?: ImageDecoder;
  /** It has more than one picture. */
  moves?: boolean;
  stopped?: boolean;
}

/** Browsers show pictures without a real duration for this long. */
const DEFAULT_MS = 100;
/** GIFs change at shared moments, so several of them don't each have the board painted again. */
const TOGETHER_MS = 50;
/** How often to look whether a paused GIF may go on. */
const LOOK_MS = 100;

/** Windows' web view keeps gigabytes of graphics memory when lines are painted again for every picture (D141).
 * There the part around a GIF is painted in ordinary memory first. */
export const PAINT_APART = /Windows/.test(navigator.userAgent);

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export const isGif = (name: string): boolean => name.endsWith(".gif");

export class GifPlayer {
  private films = new Map<string, Film>();
  /** GIFs with a single picture, or that can't be read. */
  private plain = new Set<string>();
  /** Started by her, though the device asks for less motion. */
  private asked = new Set<string>();
  /** True while GIFs should wait, as when she is drawing. */
  busy = () => false;

  constructor(
    private readonly read: (name: string) => Promise<Uint8Array>,
    private readonly turned: (name: string) => void,
    /** A GIF turned out to move. */
    private readonly found: () => void,
  ) {}

  /** The picture a GIF is at, or null for its first one. */
  picture(name: string, apart = false): HTMLCanvasElement | null {
    const film = this.films.get(name);
    return (apart ? film?.apart : film?.picture) ?? null;
  }

  moves(name: string): boolean {
    return !!this.films.get(name)?.moves;
  }

  playing(name: string): boolean {
    return this.moves(name) && this.allowed(name);
  }

  private allowed(name: string): boolean {
    return this.asked.has(name) || !matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  /** She tapped Play. */
  ask(name: string): void {
    this.asked.add(name);
  }

  /** These GIFs are on screen. The others stop and start over when they come back. */
  watch(names: ReadonlySet<string>): void {
    for (const [name, film] of this.films) if (!names.has(name)) this.stop(name, film);
    if (typeof ImageDecoder === "undefined") return;
    for (const name of names) if (!this.films.has(name) && !this.plain.has(name)) void this.play(name);
  }

  private stop(name: string, film: Film): void {
    film.stopped = true;
    for (const c of [film.picture, film.apart]) if (c) c.width = c.height = 0; // Gives back its memory at once.
    film.decoder?.close();
    this.films.delete(name);
  }

  private async play(name: string): Promise<void> {
    const film: Film = {};
    this.films.set(name, film);
    try {
      const data = await this.read(name);
      if (film.stopped) return;
      const decoder = (film.decoder = new ImageDecoder({ data: data as BufferSource, type: "image/gif" }));
      await decoder.tracks.ready;
      await decoder.completed;
      const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
      if (count < 2) throw Error("one picture");
      film.moves = true;
      this.found();
      // Always the same canvas and pixels: Windows' web view keeps each picture drawn in any
      // other way, up to 800 MB (D141).
      const canvas = document.createElement("canvas");
      const apart = PAINT_APART ? document.createElement("canvas") : undefined;
      let pixels: ImageData | undefined;
      let due = performance.now();
      for (let i = 0; ; i = (i + 1) % count) {
        const { image } = await decoder.decode({ frameIndex: i });
        const ms = (image.duration ?? 0) / 1000;
        if (!pixels) {
          canvas.width = image.displayWidth;
          canvas.height = image.displayHeight;
          pixels = new ImageData(canvas.width, canvas.height);
        }
        await image.copyTo(pixels.data, { format: "RGBA" });
        image.close();
        await sleep(Math.ceil(due / TOGETHER_MS) * TOGETHER_MS - performance.now());
        while (!film.stopped && (this.busy() || document.hidden || !this.allowed(name))) await sleep(LOOK_MS);
        if (film.stopped) return;
        canvas.getContext("2d")!.putImageData(pixels, 0, 0);
        film.picture = canvas;
        if (apart) {
          if (apart.width !== canvas.width || apart.height !== canvas.height) {
            apart.width = canvas.width;
            apart.height = canvas.height;
          }
          apart.getContext("2d", { willReadFrequently: true })!.putImageData(pixels, 0, 0);
          film.apart = apart;
        }
        this.turned(name);
        // Its own speed is kept, unless it had to wait.
        due = Math.max(due, performance.now() - 2 * TOGETHER_MS) + (ms > 10 ? ms : DEFAULT_MS);
      }
    } catch {
      if (film.stopped) return;
      this.stop(name, film);
      this.plain.add(name);
    }
  }
}
