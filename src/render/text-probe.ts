/** Contexts that only look for text. Lettering draws its words flat on these: no shadow, no curve. */
const probes = new WeakSet<CanvasRenderingContext2D>();

export const isTextProbe = (ctx: CanvasRenderingContext2D) => probes.has(ctx);

/** Hand every piece of text drawn on `ctx` to `onText` instead of painting it. */
export function textProbe(ctx: CanvasRenderingContext2D, onText: (text: string, x: number, y: number, maxWidth?: number) => void): void {
  probes.add(ctx);
  ctx.fillText = onText;
}
